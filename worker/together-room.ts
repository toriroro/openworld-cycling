// 島で一緒に走る部屋（島で一緒に走る草案 4 章）。島ごと（混んだら 2 つ目から）の Durable Object。
// - 部屋は時計で回さない。届いた動きをほかの人へすぐ配るだけにして、静かな間は寝る（WebSocket の hibernation。費用のため）。
// - 1 人ごとの状態（番号・登録番号・見た目・最後の動き・受ける数の桶）は WebSocket の添え物に入れる。寝て起きても残る。
// - 後で経済を載せる時（草案 6 章）は、この部屋が島の時刻・注文の取り合い・縄張りの持ち主になる。
// 型は使う所だけを書く（@cloudflare/workers-types は入れていない）。

import { type ByeReason, type ClientMsg, type Look, newBucket, parseClientMsg, type Peer, type ServerMsg, takeToken, TOGETHER, TOGETHER_ACCEPTS, type Bucket, type MotionWire } from "../src/shared/together.ts";

/** 1 人ごとの状態（添え物。2KB まで） */
export interface Seat {
  id: number;
  /** アカウントの内部の番号（部屋の外へは出さない。同じ人の 2 つ目の接続を見つける） */
  uid: number;
  reg: number;
  look: Look | null;
  m: MotionWire | null;
  bucket: Bucket;
}

/** 部屋が扱う接続（Durable Object の WebSocket と、検査の写し） */
export interface Sock {
  send(text: string): void;
  close(code: number, reason: string): void;
  seat(): Seat | null;
  setSeat(s: Seat): void;
}

const send = (s: Sock, m: ServerMsg) => {
  try {
    s.send(JSON.stringify(m));
  } catch {
    // 切れかけの接続には送れない（閉じる知らせが後で来る）
  }
};

const peerOf = (s: Seat): Peer | null => (s.look ? { id: s.id, reg: s.reg, look: s.look, m: s.m } : null);

/** 部屋の中身。DO から呼ぶ。検査ではこれを直接使う */
export class RoomCore {
  constructor(private socks: () => Sock[]) {}

  private seats(except?: Sock): { sock: Sock; seat: Seat }[] {
    const out: { sock: Sock; seat: Seat }[] = [];
    for (const sock of this.socks()) {
      if (sock === except) continue;
      const seat = sock.seat();
      if (seat) out.push({ sock, seat });
    }
    return out;
  }

  /** 入っている人数（見た目を送ってきた人） */
  count(): number {
    return this.seats().filter((x) => x.seat.look).length;
  }

  /** 入れられるか（新しい接続を受ける前。同じ人の前の接続は数えない） */
  hasRoom(uid: number): boolean {
    return this.seats().filter((x) => x.seat.uid !== uid).length < TOGETHER.cap;
  }

  /** 新しい接続。同じ人の前の接続は切る（ほかの端末で入った） */
  open(sock: Sock, uid: number, reg: number, now: number) {
    let id = 1;
    for (const { sock: other, seat } of this.seats(sock)) {
      id = Math.max(id, seat.id + 1);
      if (seat.uid === uid) this.bye(other, "elsewhere");
    }
    sock.setSeat({ id, uid, reg, look: null, m: null, bucket: newBucket(now) });
  }

  /** 切って、ほかの人に知らせる */
  bye(sock: Sock, why: ByeReason) {
    send(sock, { t: "bye", why });
    this.closed(sock);
    try {
      sock.close(4000, why);
    } catch {
      // 閉じ済み
    }
  }

  /** 切れた（閉じた・誤り） */
  closed(sock: Sock) {
    const seat = sock.seat();
    if (!seat || !seat.look) return;
    const id = seat.id;
    // 二度知らせないよう、見た目を外しておく
    sock.setSeat({ ...seat, look: null, m: null });
    for (const x of this.seats(sock)) send(x.sock, { t: "leave", id });
  }

  private broadcast(from: Sock, m: ServerMsg) {
    for (const x of this.seats(from)) if (x.seat.look) send(x.sock, m);
  }

  /** 1 通受けた */
  message(sock: Sock, text: string, now: number) {
    const seat = sock.seat();
    if (!seat) return;
    if (!takeToken(seat.bucket, now)) {
      sock.setSeat(seat);
      if (seat.bucket.dropped > 200) this.bye(sock, "flood");
      return;
    }
    const msg: ClientMsg | null = parseClientMsg(text, seat.look?.vehicle ?? "car", now);
    if (!msg) {
      sock.setSeat(seat);
      return;
    }
    switch (msg.t) {
      case "hello": {
        if (!TOGETHER_ACCEPTS.includes(msg.v)) return this.bye(sock, "old");
        const first = !seat.look;
        seat.look = msg.look;
        sock.setSeat(seat);
        const peers: Peer[] = [];
        for (const x of this.seats(sock)) {
          const p = peerOf(x.seat);
          if (p) peers.push(p);
        }
        send(sock, { t: "welcome", id: seat.id, now, peers });
        const me = peerOf(seat)!;
        this.broadcast(sock, first ? { t: "join", peer: me } : { t: "look", id: seat.id, look: me.look });
        return;
      }
      case "look":
        if (!seat.look) return;
        seat.look = msg.look;
        sock.setSeat(seat);
        return this.broadcast(sock, { t: "look", id: seat.id, look: msg.look });
      case "go":
        if (!seat.look) return;
        seat.m = msg.m;
        sock.setSeat(seat);
        return this.broadcast(sock, { t: "go", id: seat.id, m: msg.m });
      case "stop":
        if (!seat.look) return;
        seat.m = null;
        sock.setSeat(seat);
        return this.broadcast(sock, { t: "stop", id: seat.id });
      case "ping":
        sock.setSeat(seat);
        return send(sock, { t: "pong", c: msg.c, now });
    }
  }
}

// ---- Durable Object ----

interface CfWebSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(v: unknown): void;
  deserializeAttachment(): unknown;
}

interface DoState {
  acceptWebSocket(ws: CfWebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): CfWebSocket[];
}

declare const WebSocketPair: { new (): { 0: CfWebSocket; 1: CfWebSocket } };

/** DO の WebSocket を Sock に包む（同じ WebSocket には同じ包みを返す） */
const wrapped = new WeakMap<CfWebSocket, Sock>();
function wrap(ws: CfWebSocket): Sock {
  let s = wrapped.get(ws);
  if (!s) {
    s = {
      send: (t) => ws.send(t),
      close: (c, r) => ws.close(c, r),
      seat: () => (ws.deserializeAttachment() as Seat | null) ?? null,
      setSeat: (seat) => ws.serializeAttachment(seat),
    };
    wrapped.set(ws, s);
  }
  return s;
}

/** 入口（worker/together.ts）から回ってくる要求のヘッダー */
export const SEAT_HEADERS = { uid: "x-together-uid", reg: "x-together-reg", protocol: "x-together-protocol" } as const;

export class TogetherRoom {
  private core: RoomCore;

  constructor(private ctx: DoState) {
    this.core = new RoomCore(() => this.ctx.getWebSockets().map(wrap));
  }

  async fetch(req: Request): Promise<Response> {
    const uid = Number(req.headers.get(SEAT_HEADERS.uid));
    const reg = Number(req.headers.get(SEAT_HEADERS.reg));
    const protocol = req.headers.get(SEAT_HEADERS.protocol) ?? "";
    if (!Number.isInteger(uid) || !Number.isInteger(reg) || req.headers.get("Upgrade") !== "websocket") return new Response("bad", { status: 400 });
    if (!this.core.hasRoom(uid)) return new Response("full", { status: 503 });
    const pair = new WebSocketPair();
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    this.core.open(wrap(server), uid, reg, Date.now());
    return new Response(null, { status: 101, webSocket: pair[0], headers: { "Sec-WebSocket-Protocol": protocol } } as ResponseInit);
  }

  webSocketMessage(ws: CfWebSocket, message: string | ArrayBuffer) {
    if (typeof message !== "string") return;
    this.core.message(wrap(ws), message, Date.now());
  }

  webSocketClose(ws: CfWebSocket) {
    this.core.closed(wrap(ws));
  }

  webSocketError(ws: CfWebSocket) {
    this.core.closed(wrap(ws));
  }
}
