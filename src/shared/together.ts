// 島で一緒に走る（島で一緒に走る草案 4・5 章）: 端末と部屋（Durable Object）で共通の通信の形と、動きの予測。
// DOM に依存しない純粋な関数。後で経済を載せる（草案 6 章）時は、種類（t）を足す。
//
// ラグを見せない仕組み（草案 5 章）: 位置を一定の間隔で送らず、「この先に進む道の線と速さ」を送る。
// 受けた側は部屋の時刻で経った秒を出し、線の上を速さ × 秒だけ進めた所に描く（遅らせない）。
// 送る側は受ける側と同じ予測を自分でもして、ずれた時・行く道を変えた時・8 秒ごとにだけ送る。

import { COMPANY_COLORS } from "./economy.ts";
import { COMPANY_NAMES_EN } from "./names-en.ts";
import { type Outfit, sanitizeOutfit } from "./outfit.ts";
import { TRACK_SPAN_M, TRACK_SPEED_MAX } from "./rider-track.ts";

/** 通信の版。部屋は今と 1 つ前を受ける（草案 O11） */
export const TOGETHER_VERSION = 1;
export const TOGETHER_ACCEPTS: readonly number[] = [TOGETHER_VERSION];
/** WebSocket の副プロトコルの名前（版を含む） */
export const togetherProtocol = (v: number = TOGETHER_VERSION) => `dr-together.${v}`;
/** トークンを載せる副プロトコルの頭 */
export const TOKEN_PROTOCOL = "tok.";

/** 数値【初期値】（試して直す） */
export const TOGETHER = {
  /** 1 部屋の人数の上限（O3） */
  cap: 50,
  /** 部屋の数の上限（草案 3 章） */
  rooms: 4,
  /** 送り直す: 予測と実際の位置のずれ (m) */
  sendErrM: 1.5,
  /** 送り直す: 速さの差 (m/s)。漕ぐ・坂・曲がる所の小さな揺れでは送らない（位置のずれで足りる） */
  sendSpeedDiff: 3,
  /** 送り直す: 先の道の線のずれ (m) */
  sendPathM: 3,
  /** 何も無くても送る間隔 (ms) */
  heartbeatMs: 8000,
  /** 送る間隔の下限 (ms) */
  minGapMs: 250,
  /** 先の道の線の長さ: 速さ × この秒、下限と上限 (m) */
  aheadS: 8,
  aheadMinM: 40,
  aheadMaxM: 160,
  /** 線の点の間隔 (m) */
  stepM: 5,
  /** 線の点の数の上限 */
  maxPoints: 48,
  /** 新しい動きへ寄せる長さ (s) */
  blendS: 0.4,
  /** これより離れていたら寄せずに跳ぶ (m)（ワープ・出直し） */
  snapM: 30,
  /** 部屋が受ける通信: 1 秒あたりの数と、ためておける数 */
  ratePerS: 8,
  rateBurst: 16,
  /** 1 通の文字数の上限 */
  maxChars: 2400,
  /** 動きの時刻のずれの許し (ms)。部屋の時刻からこれ以上ずれた動きは捨てる */
  skewMs: 15_000,
} as const;

export type TogetherVehicle = "bike" | "car";
export type TogetherMode = "delivery" | "cycling";

/** 見た目（ほかの人に見える物。自由に入力した文字は入れない。草案 O5） */
export interface Look {
  outfit: Outfit;
  vehicle: TogetherVehicle;
  mode: TogetherMode;
  /** 所属・経営の業者（造語の名前と色）。個人は null */
  company: { name: string; color: string } | null;
  /** 乗っている車の形と色（vehicle が car の時だけ） */
  car?: { kind: "kei" | "van" | "truck"; color: string } | null;
}

/** 先の道の線の点 */
export interface PathPoint {
  x: number;
  y: number;
  z: number;
}

/** 動き: 部屋の時刻 at (ms) に、線の最初の点にいて、速さ v で線の上を進む */
export interface Motion {
  at: number;
  v: number;
  path: PathPoint[];
}

/** 送る形の動き: 線は 10cm 刻みの整数で [x, y, z, 差 x, 差 y, 差 z, …] */
export interface MotionWire {
  at: number;
  v: number;
  p: number[];
}

// ---- 通信 ----

export type ClientMsg = { t: "hello"; v: number; look: Look } | { t: "look"; look: Look } | { t: "go"; m: MotionWire } | { t: "stop" } | { t: "ping"; c: number };

export interface Peer {
  id: number;
  /** 登録番号（札に出す） */
  reg: number;
  look: Look;
  m: MotionWire | null;
}

export type ByeReason = "old" | "full" | "stopped" | "elsewhere" | "flood" | "bad";

export type ServerMsg =
  | { t: "welcome"; id: number; now: number; peers: Peer[] }
  | { t: "join"; peer: Peer }
  | { t: "look"; id: number; look: Look }
  | { t: "go"; id: number; m: MotionWire }
  | { t: "stop"; id: number }
  | { t: "leave"; id: number }
  | { t: "pong"; c: number; now: number }
  | { t: "bye"; why: ByeReason };

const dm = (m: number) => Math.round(m * 10);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function encodeMotion(m: Motion): MotionWire {
  const p: number[] = [];
  let px = 0, py = 0, pz = 0;
  m.path.forEach((q, i) => {
    const x = dm(q.x), y = dm(q.y), z = dm(q.z);
    if (i === 0) p.push(x, y, z);
    else p.push(x - px, y - py, z - pz);
    px = x;
    py = y;
    pz = z;
  });
  return { at: Math.round(m.at), v: Math.round(m.v * 10) / 10, p };
}

export function decodeMotion(w: MotionWire): Motion {
  const path: PathPoint[] = [];
  let x = 0, y = 0, z = 0;
  for (let i = 0; i + 2 < w.p.length; i += 3) {
    x += w.p[i];
    y += w.p[i + 1];
    z += w.p[i + 2];
    path.push({ x: x / 10, y: y / 10, z: z / 10 });
  }
  return { at: w.at, v: w.v, path };
}

/** 動きの形と範囲を確かめる（部屋と端末の両方）。おかしければ null */
export function checkMotion(raw: unknown, vehicle: TogetherVehicle, now: number): MotionWire | null {
  const r = rec(raw);
  if (!r || !isNum(r.at) || !isNum(r.v) || !Array.isArray(r.p)) return null;
  const p = r.p;
  if (p.length < 3 || p.length % 3 !== 0 || p.length > TOGETHER.maxPoints * 3) return null;
  if (!p.every((n) => Number.isInteger(n))) return null;
  if (r.v < 0 || r.v > TRACK_SPEED_MAX[vehicle]) return null;
  if (Math.abs(r.at - now) > TOGETHER.skewMs) return null;
  const w: MotionWire = { at: r.at, v: r.v, p: p as number[] };
  const span = dm(TRACK_SPAN_M);
  if (Math.abs(w.p[0]) > span || Math.abs(w.p[2]) > span || Math.abs(w.p[1]) > 20000) return null;
  // 点の間は 1 歩 30m まで（線を遠くへ伸ばして飛ばない）
  for (let i = 3; i < p.length; i += 3) if (Math.abs(w.p[i]) > 300 || Math.abs(w.p[i + 2]) > 300 || Math.abs(w.p[i + 1]) > 100) return null;
  return w;
}

/** 見た目を確かめる。おかしければ null */
export function checkLook(raw: unknown): Look | null {
  const r = rec(raw);
  if (!r) return null;
  if (r.vehicle !== "bike" && r.vehicle !== "car") return null;
  if (r.mode !== "delivery" && r.mode !== "cycling") return null;
  let company: Look["company"] = null;
  if (r.company !== null && r.company !== undefined) {
    const c = rec(r.company);
    if (!c || typeof c.name !== "string" || !Object.hasOwn(COMPANY_NAMES_EN, c.name)) return null;
    if (typeof c.color !== "string" || !COMPANY_COLORS.includes(c.color)) return null;
    company = { name: c.name, color: c.color };
  }
  let car: Look["car"] = null;
  if (r.vehicle === "car") {
    const c = rec(r.car);
    if (!c || (c.kind !== "kei" && c.kind !== "van" && c.kind !== "truck") || typeof c.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(c.color)) return null;
    car = { kind: c.kind, color: c.color };
  }
  return { outfit: sanitizeOutfit(r.outfit), vehicle: r.vehicle, mode: r.mode, company, car };
}

/** 端末から来た 1 通を読む（部屋）。おかしければ null */
export function parseClientMsg(text: string, vehicle: TogetherVehicle, now: number): ClientMsg | null {
  if (text.length > TOGETHER.maxChars) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const r = rec(raw);
  if (!r) return null;
  switch (r.t) {
    case "hello": {
      const look = checkLook(r.look);
      return isNum(r.v) && look ? { t: "hello", v: r.v, look } : null;
    }
    case "look": {
      const look = checkLook(r.look);
      return look ? { t: "look", look } : null;
    }
    case "go": {
      const m = checkMotion(r.m, vehicle, now);
      return m ? { t: "go", m } : null;
    }
    case "stop":
      return { t: "stop" };
    case "ping":
      return isNum(r.c) ? { t: "ping", c: r.c } : null;
  }
  return null;
}

// ---- 予測 ----

export interface Predicted {
  x: number;
  y: number;
  z: number;
  /** 進む向き（長さ 1。止まっている時は線の向き） */
  dx: number;
  dz: number;
  v: number;
  /** 線の終わりに着いた */
  end: boolean;
}

/** 線の上を始めから d (m) 進んだ所 */
export function pointAlong(path: readonly PathPoint[], d: number): Predicted {
  const first = path[0];
  if (path.length < 2) return { x: first.x, y: first.y, z: first.z, dx: 0, dz: 1, v: 0, end: true };
  let left = Math.max(0, d);
  let dx = 0, dz = 1;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const sx = b.x - a.x, sz = b.z - a.z;
    const len = Math.hypot(sx, sz);
    if (len < 1e-6) continue;
    dx = sx / len;
    dz = sz / len;
    if (left <= len) {
      const k = left / len;
      return { x: a.x + sx * k, y: a.y + (b.y - a.y) * k, z: a.z + sz * k, dx, dz, v: 0, end: false };
    }
    left -= len;
  }
  const last = path[path.length - 1];
  return { x: last.x, y: last.y, z: last.z, dx, dz, v: 0, end: true };
}

/** 動きを部屋の時刻 now に進めた所 */
export function predict(m: Motion, now: number): Predicted {
  const d = (m.v * Math.max(0, now - m.at)) / 1000;
  const p = pointAlong(m.path, d);
  return { ...p, v: p.end ? 0 : m.v };
}

/** 線の長さ (m) */
export function pathLength(path: readonly PathPoint[]): number {
  let l = 0;
  for (let i = 1; i < path.length; i++) l += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  return l;
}

/** 送る線の長さ (m) */
export const aheadLength = (v: number) => Math.min(TOGETHER.aheadMaxM, Math.max(TOGETHER.aheadMinM, v * TOGETHER.aheadS));

/** 線を間隔 step (m) ほどに間引く（曲がる所の細かい点を詰める）。最初と最後の点は残す */
export function thinPath(path: readonly PathPoint[], step: number = TOGETHER.stepM, max: number = TOGETHER.maxPoints): PathPoint[] {
  if (path.length <= 2) return path.slice();
  const out: PathPoint[] = [path[0]];
  let acc = 0;
  for (let i = 1; i < path.length - 1; i++) {
    acc += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    if (acc >= step) {
      out.push(path[i]);
      acc = 0;
    }
  }
  out.push(path[path.length - 1]);
  return out.slice(0, max);
}

/** 送り直す理由（送らなくてよければ null） */
export type SendWhy = "first" | "beat" | "drift" | "speed" | "path" | null;

/**
 * 今の動きを送り直すか（送る側。受ける側と同じ予測をして比べる）。
 * last は最後に送った動き、sentAt はそれを送った部屋の時刻、now は部屋の時刻。
 * x, z, v は今の実際の位置と速さ、ahead は今の位置から先の道の線
 */
export function needSend(last: Motion | null, sentAt: number, now: number, x: number, z: number, v: number, ahead: readonly PathPoint[]): SendWhy {
  if (!last) return "first";
  if (now - sentAt < TOGETHER.minGapMs) return null;
  if (now - sentAt >= TOGETHER.heartbeatMs) return "beat";
  const p = predict(last, now);
  if (Math.hypot(p.x - x, p.z - z) > TOGETHER.sendErrM) return "drift";
  if (Math.abs(p.v - v) > TOGETHER.sendSpeedDiff) return "speed";
  // 行く道を変えた: 今の線の先の点と、送った線のその先の点を比べる
  const went = (last.v * Math.max(0, now - last.at)) / 1000;
  const room = pathLength(last.path) - went;
  for (const k of [15, 35]) {
    if (k > room) break;
    const a = pointAlong(ahead, k);
    if (a.end) break;
    const b = pointAlong(last.path, went + k);
    if (Math.hypot(a.x - b.x, a.z - b.z) > TOGETHER.sendPathM) return "path";
  }
  // 送った線の終わりが近い（届く前に次の線を送る）
  if (room < Math.max(10, v * 3)) return "path";
  return null;
}

// ---- 時刻合わせ ----

/** 部屋の時刻との差を測る（往復の短かった時の差を使う。草案 5 章） */
export class ClockSync {
  private bestRtt = Infinity;
  /** 部屋の時刻 − 端末の時刻 (ms) */
  offset = 0;
  samples = 0;

  /** sent・got は端末の時刻、server は部屋の時刻 */
  add(sent: number, got: number, server: number) {
    const rtt = got - sent;
    if (rtt < 0) return;
    this.samples++;
    // 古い測りは少しずつ信用を落とす（端末の時計の進みの違い）
    this.bestRtt += 20;
    if (rtt <= this.bestRtt) {
      this.bestRtt = rtt;
      this.offset = server + rtt / 2 - got;
    }
  }

  now(local: number) {
    return local + this.offset;
  }
}

// ---- 部屋の受ける数 ----

/** 受ける通信の数を抑える（ためておける数のある桶）。中身は WebSocket の添え物に入れて、部屋が寝ても残す */
export interface Bucket {
  tokens: number;
  at: number;
  dropped: number;
}

export const newBucket = (now: number): Bucket => ({ tokens: TOGETHER.rateBurst, at: now, dropped: 0 });

/** 1 通受けてよいか（桶を進める） */
export function takeToken(b: Bucket, now: number): boolean {
  b.tokens = Math.min(TOGETHER.rateBurst, b.tokens + ((now - b.at) / 1000) * TOGETHER.ratePerS);
  b.at = now;
  if (b.tokens >= 1) {
    b.tokens -= 1;
    return true;
  }
  b.dropped++;
  return false;
}
