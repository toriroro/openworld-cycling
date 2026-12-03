// 島で一緒に走る（島で一緒に走る草案 4・5 章）: 端末の側。部屋へつなぎ、自分の動きを送り、ほかの人の今の位置を出す。
// - つなぐのは、ログインしていて、「ほかの人」を表示する設定で、島にいて、画面が表に出ている間だけ（O6・O12）。
// - 切れたら 2・4・8…60 秒で入り直す。その間は一人で遊ぶ。
// - 送るのは、送った動きとずれた時・行く道を変えた時・8 秒ごと（needSend）。止まって見せない時（一時停止・ホーム）は stop。
// - 受けた動きは遅らせずに今の時刻まで進めて描き、新しい動きが来たら 0.4 秒かけて寄せる。

import { platform } from "../platform/index.ts";
import { ClockSync, decodeMotion, encodeMotion, type Look, type Motion, needSend, type PathPoint, predict, type ServerMsg, thinPath, TOGETHER, TOGETHER_VERSION, togetherProtocol, TOKEN_PROTOCOL } from "../shared/together.ts";
import { authToken } from "./account.ts";

export type TogetherStatus = "off" | "connecting" | "on" | "retry" | "old" | "elsewhere";

/** ほかの人（描く物） */
export interface TogetherPeer {
  id: number;
  reg: number;
  look: Look;
  motion: Motion | null;
  /** 寄せる分（描いている位置 − 予測）と、寄せ終わる端末の時刻 */
  ox: number;
  oy: number;
  oz: number;
  blendUntil: number;
  /** 最後に描いた位置（寄せの始まりを出す） */
  shown: { x: number; y: number; z: number } | null;
}

export interface TogetherPose {
  id: number;
  reg: number;
  look: Look;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  v: number;
}

/** 自分の今（走っていない時は null） */
export interface TogetherSelf {
  x: number;
  y: number;
  z: number;
  v: number;
  /** 今の位置から先の道の線（Ride.pathAhead） */
  ahead: PathPoint[];
}

const PING_MS = 60_000;
const RETRY_MIN_MS = 2000;
const RETRY_MAX_MS = 60_000;

export class TogetherLink {
  status: TogetherStatus = "off";
  readonly peers = new Map<number, TogetherPeer>();
  readonly clock = new ClockSync();
  /** 確かめ用: 送った数（理由ごと）と受けた数 */
  readonly stats = { sent: 0, why: {} as Record<string, number>, got: 0, error: "" };
  private ws: WebSocket | null = null;
  /** 確かめ用: 部屋の中の自分の番号 */
  get id() {
    return this.myId;
  }
  private myId = 0;
  private retryAt = 0;
  private retryMs = RETRY_MIN_MS;
  private lastPing = -Infinity;
  private pings = 0;
  private lookSent = "";
  private last: Motion | null = null;
  private lastSentAt = 0;
  private stopped = true;
  private helloSent = false;

  /** 部屋の URL（ウェブ版は同じサイト、アプリは公開サイト） */
  private url(): string {
    const u = new URL(`${platform.apiBase}/api/together?island=main`, location.href);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    return u.toString();
  }

  /** 部屋にいる人数（自分を含む）。つないでいなければ 0 */
  count(): number {
    return this.status === "on" ? this.peers.size + 1 : 0;
  }

  /**
   * 毎フレーム。nowLocal は performance.now()。active はつないでよいか（ログイン・設定・島・表に出ている）。
   * me は走っている時の自分、look は見た目
   */
  tick(nowLocal: number, active: boolean, look: Look, me: TogetherSelf | null) {
    const token = authToken();
    if (!active || !token) {
      if (this.ws) this.close("off");
      return;
    }
    if (this.status === "old") return;
    if (!this.ws) {
      if (nowLocal >= this.retryAt) this.connect(token);
      return;
    }
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const lk = JSON.stringify(look);
    if (!this.helloSent) {
      this.helloSent = true;
      this.lookSent = lk;
      this.send({ t: "hello", v: TOGETHER_VERSION, look });
      return;
    }
    if (this.status !== "on") return;
    // 時刻合わせ: 入った時に 3 回、以後 1 分ごと
    if ((this.pings < 3 && nowLocal - this.lastPing > 400) || nowLocal - this.lastPing > PING_MS) {
      this.lastPing = nowLocal;
      this.pings++;
      this.send({ t: "ping", c: nowLocal });
    }
    if (lk !== this.lookSent) {
      this.lookSent = lk;
      this.send({ t: "look", look });
    }
    const now = this.clock.now(nowLocal);
    if (!me) {
      if (!this.stopped) {
        this.stopped = true;
        this.last = null;
        this.send({ t: "stop" });
      }
      return;
    }
    if (this.clock.samples === 0) return;
    const why = needSend(this.stopped ? null : this.last, this.lastSentAt, now, me.x, me.z, me.v, me.ahead);
    if (!why) return;
    const path = thinPath([{ x: me.x, y: me.y, z: me.z }, ...me.ahead.filter((p, i) => i > 0 || Math.hypot(p.x - me.x, p.z - me.z) > 0.5)]);
    const m: Motion = { at: now, v: me.v, path };
    // 詰めた形と同じ物を予測に使う（受ける側と同じ計算にする）
    const wire = encodeMotion(m);
    this.last = decodeMotion(wire);
    this.lastSentAt = now;
    this.stopped = false;
    this.stats.sent++;
    this.stats.why[why] = (this.stats.why[why] ?? 0) + 1;
    this.send({ t: "go", m: wire });
  }

  /** ほかの人の今の位置（nowLocal は端末の時刻） */
  poses(nowLocal: number): TogetherPose[] {
    const now = this.clock.now(nowLocal);
    const out: TogetherPose[] = [];
    for (const p of this.peers.values()) {
      if (!p.motion) continue;
      const q = predict(p.motion, now);
      const k = p.blendUntil > nowLocal ? (p.blendUntil - nowLocal) / (TOGETHER.blendS * 1000) : 0;
      const x = q.x + p.ox * k, y = q.y + p.oy * k, z = q.z + p.oz * k;
      p.shown = { x, y, z };
      out.push({ id: p.id, reg: p.reg, look: p.look, x, y, z, dx: q.dx, dz: q.dz, v: q.v });
    }
    return out;
  }

  private send(m: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private connect(token: string) {
    this.status = "connecting";
    this.helloSent = false;
    this.lookSent = "";
    this.pings = 0;
    this.lastPing = -Infinity;
    this.stopped = true;
    this.last = null;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url(), [togetherProtocol(), TOKEN_PROTOCOL + token]);
    } catch (e) {
      this.stats.error = String(e);
      this.fail();
      return;
    }
    this.ws = ws;
    ws.onmessage = (ev) => {
      if (this.ws !== ws || typeof ev.data !== "string") return;
      let m: ServerMsg;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.stats.got++;
      this.receive(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.peers.clear();
      if (this.status === "old" || this.status === "elsewhere") return;
      this.fail();
    };
  }

  /** 入り直しを遅らせる */
  private fail() {
    this.ws = null;
    this.status = "retry";
    this.retryAt = performance.now() + this.retryMs;
    this.retryMs = Math.min(RETRY_MAX_MS, this.retryMs * 2);
  }

  private close(status: TogetherStatus) {
    const ws = this.ws;
    this.ws = null;
    this.peers.clear();
    this.status = status;
    this.retryAt = 0;
    try {
      ws?.close(1000, status);
    } catch {
      // 閉じ済み
    }
  }

  private setMotion(p: TogetherPeer, m: Motion | null, nowLocal: number) {
    if (m && p.shown) {
      const q = predict(m, this.clock.now(nowLocal));
      const ox = p.shown.x - q.x, oy = p.shown.y - q.y, oz = p.shown.z - q.z;
      if (Math.hypot(ox, oz) < TOGETHER.snapM) {
        p.ox = ox;
        p.oy = oy;
        p.oz = oz;
        p.blendUntil = nowLocal + TOGETHER.blendS * 1000;
      } else p.blendUntil = 0;
    } else p.blendUntil = 0;
    if (!m) p.shown = null;
    p.motion = m;
  }

  private receive(m: ServerMsg) {
    const nowLocal = performance.now();
    switch (m.t) {
      case "welcome":
        this.status = "on";
        this.retryMs = RETRY_MIN_MS;
        this.myId = m.id;
        this.peers.clear();
        // 部屋の時刻をひとまず入れておく（ping で詰める）
        if (this.clock.samples === 0) this.clock.offset = m.now - nowLocal;
        for (const p of m.peers) this.peers.set(p.id, { id: p.id, reg: p.reg, look: p.look, motion: p.m ? decodeMotion(p.m) : null, ox: 0, oy: 0, oz: 0, blendUntil: 0, shown: null });
        return;
      case "join":
        if (m.peer.id === this.myId) return;
        this.peers.set(m.peer.id, { id: m.peer.id, reg: m.peer.reg, look: m.peer.look, motion: m.peer.m ? decodeMotion(m.peer.m) : null, ox: 0, oy: 0, oz: 0, blendUntil: 0, shown: null });
        return;
      case "look": {
        const p = this.peers.get(m.id);
        if (p) p.look = m.look;
        return;
      }
      case "go": {
        const p = this.peers.get(m.id);
        if (p) this.setMotion(p, decodeMotion(m.m), nowLocal);
        return;
      }
      case "stop": {
        const p = this.peers.get(m.id);
        if (p) this.setMotion(p, null, nowLocal);
        return;
      }
      case "leave":
        this.peers.delete(m.id);
        return;
      case "pong":
        this.clock.add(m.c, nowLocal, m.now);
        return;
      case "bye":
        if (m.why === "old") this.status = "old";
        else if (m.why === "elsewhere") {
          this.status = "elsewhere";
          // ほかの端末で入った。しばらく入り直さない（取り合いにならないように）
          this.retryAt = nowLocal + RETRY_MAX_MS * 5;
        } else this.stats.error = m.why;
        return;
    }
  }
}
