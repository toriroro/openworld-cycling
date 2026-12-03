// 島でほかの人と走る: 影の記録（島でほかの人と走る草案 3 章）。端末とサーバーで共通の純粋な関数。
// 走っている間、0.5 秒ごとに世界の座標（10cm 刻み）と速さを溜め、数分ごとにまとめて送る。受け取った側は、その時と同じ速さで再生する。
// 道路 ID（文字列）と交差点の曲がりの線を持たずに済むよう、道の上の位置ではなく世界の座標で持つ（草案 3.1 を改めた。7 章）。
// ほかの人に見える物は、装い（選んだ色と形）・遊び方・乗り物・造語の業者名と色だけ。自由に入力した文字は入れない（草案 3.6）。

import { COMPANY_COLORS } from "./economy.ts";
import { COMPANY_NAMES_EN } from "./names-en.ts";
import { type Outfit, sanitizeOutfit } from "./outfit.ts";

export const TRACK_VERSION = 1;
/** 点の間隔 (s) */
export const TRACK_STEP = 0.5;
/** 1 つの記録の点の上限（6 分） */
export const TRACK_MAX_POINTS = 720;
/** 1 つの記録の切れ目（区間）の上限 */
export const TRACK_MAX_SEGS = 24;
/** 記録の長さの上限 (s) */
export const TRACK_MAX_SPAN = 420;
/** 送る記録の文字数の上限 */
export const TRACK_MAX_CHARS = 16000;
/** 速さの上限 (m/s)。これを超える点がある記録は捨てる（草案 3.5）。左右に寄る・曲がる分の余裕を 1.3 倍で見る */
export const TRACK_SPEED_MAX = { bike: 25, car: 33 } as const;
/** 座標の範囲 (m)。島の変換の範囲（7.4 × 6.0km）を含む */
export const TRACK_SPAN_M = 6000;
/** 区間を切る: この秒数より長く点が来なかった時（一時停止・ホーム・ワープ） */
const GAP_S = 1.5;

export type TrackMode = "delivery" | "cycling";
export type TrackVehicle = "bike" | "car";

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
  /** 速さ (m/s) */
  v: number;
}

/** 区間: 記録の始めからの秒 t と、TRACK_STEP ごとの点 */
export interface TrackSeg {
  t: number;
  points: TrackPoint[];
}

export interface RiderTrack {
  v: typeof TRACK_VERSION;
  /** 世界（島だけ）と島の変換の版（版が違うと道が合わない） */
  world: "island";
  gen: number;
  mode: TrackMode;
  vehicle: TrackVehicle;
  outfit: Outfit;
  /** 自分の業者（デリバリーライバルズで開業している時。造語の名前と色） */
  company: { name: string; color: string } | null;
  /** 最初の点の時刻（UNIX ミリ秒） */
  start: number;
  segs: TrackSeg[];
}

// ---- 詰める・戻す ----
// 区間の最初の点: x・z は 32 ビット、y は 16 ビット（10cm 刻み）、速さ 8 ビット（0.2m/s 刻み）。
// 続く点: 前の点からの差 x・z は 16 ビット、y は 8 ビット、速さ 8 ビット（6 バイト）

const toB64 = (u: Uint8Array) => {
  let s = "";
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
};
const fromB64 = (s: string): Uint8Array | null => {
  try {
    const b = atob(s);
    const u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  } catch {
    return null;
  }
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dm = (m: number) => Math.round(m * 10);

export function packSeg(points: TrackPoint[]): string {
  const buf = new ArrayBuffer(points.length ? 11 + (points.length - 1) * 6 : 0);
  const d = new DataView(buf);
  let o = 0;
  let px = 0, py = 0, pz = 0;
  points.forEach((p, i) => {
    const x = dm(p.x), y = clamp(dm(p.y), -32768, 32767), z = dm(p.z);
    const v = clamp(Math.round(p.v * 5), 0, 255);
    if (i === 0) {
      d.setInt32(o, x);
      d.setInt16(o + 4, y);
      d.setInt32(o + 6, z);
      d.setUint8(o + 10, v);
      o += 11;
      px = x;
      py = y;
      pz = z;
      return;
    }
    // 差は詰められる幅に収める（収まらない点は、受け取った側の検査で速さの上限を超えて捨てられる）
    const ddx = clamp(x - px, -32768, 32767), ddy = clamp(y - py, -128, 127), ddz = clamp(z - pz, -32768, 32767);
    d.setInt16(o, ddx);
    d.setInt8(o + 2, ddy);
    d.setInt16(o + 3, ddz);
    d.setUint8(o + 5, v);
    o += 6;
    px += ddx;
    py += ddy;
    pz += ddz;
  });
  return toB64(new Uint8Array(buf));
}

export function unpackSeg(s: string): TrackPoint[] | null {
  const u = fromB64(s);
  if (!u || (u.length !== 0 && (u.length < 11 || (u.length - 11) % 6 !== 0))) return null;
  const d = new DataView(u.buffer);
  const out: TrackPoint[] = [];
  if (!u.length) return out;
  let x = d.getInt32(0), y = d.getInt16(4), z = d.getInt32(6);
  out.push({ x: x / 10, y: y / 10, z: z / 10, v: d.getUint8(10) / 5 });
  for (let o = 11; o < u.length; o += 6) {
    x += d.getInt16(o);
    y += d.getInt8(o + 2);
    z += d.getInt16(o + 3);
    out.push({ x: x / 10, y: y / 10, z: z / 10, v: d.getUint8(o + 5) / 5 });
  }
  return out;
}

/** 送る形（区間は詰めた文字列） */
export interface TrackWire extends Omit<RiderTrack, "segs"> {
  segs: { t: number; d: string }[];
}

export function encodeTrack(t: RiderTrack): TrackWire {
  return { ...t, segs: t.segs.map((s) => ({ t: Math.round(s.t * 10) / 10, d: packSeg(s.points) })) };
}

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** 受け取った記録を読んで確かめる。形が違う・上限を超える物は null（理由は problem に） */
export function decodeTrack(value: unknown, problem?: (why: string) => void): RiderTrack | null {
  const fail = (why: string) => {
    problem?.(why);
    return null;
  };
  const w = rec(value);
  if (w.v !== TRACK_VERSION) return fail("version");
  if (w.world !== "island") return fail("world");
  if (typeof w.gen !== "number" || !Number.isInteger(w.gen)) return fail("gen");
  if (w.mode !== "delivery" && w.mode !== "cycling") return fail("mode");
  if (w.vehicle !== "bike" && w.vehicle !== "car") return fail("vehicle");
  if (typeof w.start !== "number" || !Number.isFinite(w.start)) return fail("start");
  let company: RiderTrack["company"] = null;
  if (w.company !== null && w.company !== undefined) {
    const c = rec(w.company);
    // 業者の名前と色は決まった候補の中だけ（自由に入力した文字を通さない）
    if (typeof c.name !== "string" || !Object.hasOwn(COMPANY_NAMES_EN, c.name)) return fail("company");
    if (typeof c.color !== "string" || !COMPANY_COLORS.includes(c.color)) return fail("company");
    company = { name: c.name, color: c.color };
  }
  if (!Array.isArray(w.segs) || w.segs.length === 0 || w.segs.length > TRACK_MAX_SEGS) return fail("segs");
  const segs: TrackSeg[] = [];
  let count = 0;
  let last = -Infinity;
  const vmax = TRACK_SPEED_MAX[w.vehicle] * 1.3;
  for (const raw of w.segs) {
    const r = rec(raw);
    if (typeof r.t !== "number" || !Number.isFinite(r.t) || r.t < 0 || r.t <= last) return fail("seg time");
    if (typeof r.d !== "string") return fail("seg data");
    const points = unpackSeg(r.d);
    if (!points || !points.length) return fail("seg data");
    count += points.length;
    if (count > TRACK_MAX_POINTS) return fail("too many points");
    const end = r.t + (points.length - 1) * TRACK_STEP;
    if (end > TRACK_MAX_SPAN) return fail("too long");
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (Math.abs(p.x) > TRACK_SPAN_M || Math.abs(p.z) > TRACK_SPAN_M) return fail("out of island");
      if (p.v > vmax) return fail("speed");
      if (i > 0) {
        const q = points[i - 1];
        if (Math.hypot(p.x - q.x, p.z - q.z) / TRACK_STEP > vmax) return fail("speed");
      }
    }
    segs.push({ t: r.t, points });
    last = end;
  }
  return { v: TRACK_VERSION, world: "island", gen: w.gen, mode: w.mode, vehicle: w.vehicle, outfit: sanitizeOutfit(w.outfit), company, start: w.start, segs };
}

// ---- 溜める ----

/** 走っている間の点を溜める。push は TRACK_STEP ごとに呼ぶ（間が空いたら区間を切る）。take で溜めた分を取り出して空にする */
export class TrackRecorder {
  private start = 0;
  private segs: TrackSeg[] = [];
  private lastT = -Infinity;
  private count = 0;

  /** t は UNIX ミリ秒 */
  push(t: number, p: TrackPoint) {
    if (this.count >= TRACK_MAX_POINTS) return;
    if (!this.segs.length) this.start = t;
    const rel = (t - this.start) / 1000;
    if (rel > TRACK_MAX_SPAN) return;
    const seg = this.segs[this.segs.length - 1];
    const prev = seg?.points[seg.points.length - 1];
    // 間が空いた・大きく飛んだ（ワープ）時は区間を切る
    const jump = prev ? Math.hypot(p.x - prev.x, p.z - prev.z) > TRACK_SPEED_MAX.car * TRACK_STEP * 1.2 : false;
    if (!seg || rel - this.lastT > GAP_S || jump) {
      if (this.segs.length >= TRACK_MAX_SEGS) return;
      this.segs.push({ t: Math.round(rel * 10) / 10, points: [{ ...p }] });
    } else seg.points.push({ ...p });
    this.lastT = rel;
    this.count++;
  }

  /** 溜めた点の数 */
  get size() {
    return this.count;
  }

  /** 溜めた点（の始めの時刻）からの経った時間 (ms)。空なら 0 */
  age(now: number) {
    return this.segs.length ? now - this.start : 0;
  }

  take(): { start: number; segs: TrackSeg[] } | null {
    if (!this.segs.length) return null;
    // 1 点だけの区間は再生できないので除く
    const segs = this.segs.filter((s) => s.points.length >= 2);
    const out = { start: this.start, segs };
    this.segs = [];
    this.count = 0;
    this.lastT = -Infinity;
    return segs.length ? out : null;
  }
}

// ---- 再生 ----

export interface TrackPose {
  x: number;
  y: number;
  z: number;
  /** 進む向き（単位ベクトル） */
  dx: number;
  dz: number;
  v: number;
}

/** 記録の時刻 at（UNIX ミリ秒）の位置。記録の外・区間の切れ目では null */
export function trackPoseAt(t: RiderTrack, at: number): TrackPose | null {
  const rel = (at - t.start) / 1000;
  for (const s of t.segs) {
    const k = (rel - s.t) / TRACK_STEP;
    if (k < 0 || k > s.points.length - 1) continue;
    const i = Math.min(s.points.length - 2, Math.floor(k));
    const f = k - i;
    const a = s.points[i], b = s.points[i + 1];
    let dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len > 1e-3) {
      dx /= len;
      dz /= len;
    } else {
      // 止まっている: 前の動いた向きを探す
      dx = 0;
      dz = -1;
      for (let j = i; j > 0; j--) {
        const p = s.points[j], q = s.points[j - 1];
        const l = Math.hypot(p.x - q.x, p.z - q.z);
        if (l > 1e-3) {
          dx = (p.x - q.x) / l;
          dz = (p.z - q.z) / l;
          break;
        }
      }
    }
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, dx, dz, v: a.v + (b.v - a.v) * f };
  }
  return null;
}

/** 記録の終わりの時刻（UNIX ミリ秒） */
export function trackEnd(t: RiderTrack): number {
  const s = t.segs[t.segs.length - 1];
  return t.start + (s.t + (s.points.length - 1) * TRACK_STEP) * 1000;
}
