// はまなす島の碁盤の外（島の草案 3 章、I-b・I-c）: 島を回る道、碁盤から外へ延びる道、丘を回る道と展望台への道、森の林道、港の岸壁の道、岬の道。
// 沿道に敷地を置き（向きのある長方形）、敷地の中に建物を置く。敷地は路面の端から歩道の幅より外、ほかの道・敷地と重ならない所だけ。
// 住所は「○○町 12 番地」（島の草案 4 章）。道に沿って 120m ほどの家のまとまりごとに番地を振る。

import { hash } from "../../src/shared/world/hash.ts";
import type { RawBuilding } from "../hokkaido/buildings.ts";
import type { Tags } from "../hokkaido/osm.ts";
import { BEACH, contour, FOREST, heightAt, HILL, HILL_LOOP, landValue, PORT } from "./shape.ts";
import { HALF, PITCH, type Town, WALK } from "./town.ts";

type P = [number, number];

export interface Road {
  pts: P[];
  tags: Tags;
  /** 路面の半幅 */
  hw: number;
  /** 沿道の使い方 */
  kind: "spoke" | "ring" | "hill" | "lookout" | "forest" | "port" | "cape" | "coast" | "coastlink" | "edge" | "industry";
}

export interface OutLot {
  /** 敷地の角（反時計回りとは限らない 4 点） */
  poly: P[];
  /** 建物の角 */
  bld: P[] | null;
  town: string;
  /** 番地（同じ町の中で道に沿ったまとまりごと） */
  no: number;
  use: "house" | "shop" | "warehouse" | "factory";
}

export interface Outskirts {
  roads: Road[];
  lots: OutLot[];
  buildings: RawBuilding[];
  /** 番地の点（町名 + 番地） */
  addresses: { name: string; x: number; z: number }[];
  cafes: { x: number; z: number }[];
  /** 名所に使う点（道の上） */
  spots: { shrine: P; lookout: P; lighthouse: P; ferry: P };
}

const L = HALF * PITCH;
const len = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** 線分 ab と cd の交わる点（無ければ null） */
function cross(a: P, b: P, c: P, d: P): { p: P; t: number } | null {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { p: [a[0] + rx * t, a[1] + rz * t], t };
}

/** 閉じた折れ線 ring と、from から to への線分の交わる点。ring に点を入れて、その点を返す */
function meetRing(ring: P[], from: P, to: P): P | null {
  let best: { p: P; t: number; i: number } | null = null;
  for (let i = 0; i < ring.length; i++) {
    const c = cross(from, to, ring[i], ring[(i + 1) % ring.length]);
    if (c && (!best || c.t < best.t)) best = { ...c, i };
  }
  if (!best) return null;
  const p: P = [Math.round(best.p[0] * 10) / 10, Math.round(best.p[1] * 10) / 10];
  ring.splice(best.i + 1, 0, p);
  return p;
}

/** 町名（位置から） */
export function townOf(x: number, z: number): string {
  // 南西の砂浜の内側（島を回る道より海側）
  const th = (Math.atan2(z, x) * 180) / Math.PI;
  if (th > BEACH.th0 && th < BEACH.th1 && Math.hypot(x, z) > 1876) return "なぎさ町";
  if (z > PORT.quay - 540 && x > PORT.x0 - 400 && x < PORT.x1 + 200) return "港町";
  if (Math.hypot(x - HILL.x, z - HILL.z) < 380) return "緑ヶ丘";
  if (x > 1620) return "岬町";
  if (z < -L) return "北山町";
  if (x > L) return "東町";
  if (x < -L) return "西町";
  return "南町";
}

/** 点 p が閉じた折れ線 poly の中か */
function inPoly(poly: P[], p: P): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** 点 p から閉じた折れ線 poly までの距離 */
function polyDist(poly: P[], p: P): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]));
  }
  return best;
}

/**
 * 碁盤から外へ延びる道のうち引かない物（ユーザーの指定 2026-11-30、地図に × で。島の草案 15.22）: 向き（n・e・s・w）と線の番号。
 * 北西の北へ延びる道、西の 2 本（北4条の線と中央通）、本町通の東・中央通の南
 */
const NO_SPOKE = new Set(["n-8", "w-4", "w0", "e0", "s0"]);
/** 南東の曲がった道の端（東10丁目・南5条の角）から、島を回る道へ斜めに下りる道の向き（地図の赤線） */
const SE_LINK = { from: [1250, 500] as P, dir: [370, 610] as P };
/**
 * 沿道の家のまとまり（ユーザーの指定 2026-11-30「郊外は沿道沿いに家が建ちすぎで不自然」）【初期値】: 道に沿って wave m ごとの揺らぎで、
 * 家の集まる所（揺らぎが gather より上）と、まばらな所（家の出る割合に sparse を掛ける）を分ける
 */
const HAMLET = { wave: 320, gather: 0.5, sparse: 0.12 } as const;
/** 東の工業地帯の南北の道の x（碁盤の東の端 1,250m と島を回る道の間）【初期値】 */
const INDUSTRY_X = 1450;
/** 東の工業地帯に足す東西の道（碁盤の東西の線の番号。北6条・北2条・南3条の線。外へ延びる 4・8 本目と合わせて 250m ごと。中央通の先（0）は × で消したので引かない）【初期値】 */
const INDUSTRY_LINES = [-6, -2, 2];

export function buildOutskirts(seed: number, town: Pick<Town, "outline" | "ends" | "curves">): Outskirts {
  const u = (a: number, b = 0, c = 0) => hash(seed ^ 0x5bd1e995, a, b, c) / 4294967296;
  const roads: Road[] = [];
  const SUB: Tags = { highway: "tertiary", lanes: "2", maxspeed: "40" };
  const RING: Tags = { highway: "tertiary", lanes: "2", maxspeed: "50" };
  const STREET: Tags = { highway: "residential", maxspeed: "30" };
  /** 林道（砂利。住宅街の道と同じ走る道にする） */
  const TRACK: Tags = { highway: "unclassified", surface: "gravel", maxspeed: "30" };

  // ---- 島を回る道（海沿いの道）: 岸から 300m ほど内。港では岸壁の道（z = 港の岸壁 − 60m）にする ----
  const ring: P[] = contour(0.62, seed, 180).map(([x, z]): P => (x > PORT.x0 - 150 && x < PORT.x1 + 150 && z > PORT.quay - 60 ? [x, PORT.quay - 60] : [x, z]));
  // ---- 碁盤から外へ延びる道（4・8 本目と基準線）。森・丘へ向かう物は別に作る ----
  const spokes: { from: P; dir: P; tags: Tags; hw: number; to?: "ring" | "hill"; straight?: boolean }[] = [];
  // 碁盤の外枠の点（ゆがめた後）。碁盤の線の k 本目の端
  const outer = town.outline;
  /** 碁盤の線 k 本目の、side の向きの端（縁を不揃いにした後） */
  const edgeAt = (side: "n" | "e" | "s" | "w", k: number): P => town.ends[side].get(k)!;
  for (const k of [-8, -4, 0, 4, 8]) {
    const main = k === 0;
    const tags = main ? { highway: "primary", lanes: "4", maxspeed: "50" } : SUB;
    const hw = main ? 6.5 : 3.25;
    const add = (side: "n" | "e" | "s" | "w", dir: P, to: "ring" | "hill" = "ring") => {
      if (!NO_SPOKE.has(`${side}${k}`)) spokes.push({ from: edgeAt(side, k), dir, tags, hw, to });
    };
    // 北（中央通の北は森の林道にする）
    if (k !== 0) add("n", [0, -1]);
    add("s", [0, 1]);
    // 東は工業地帯の区画の道なので真っ直ぐ
    if (!NO_SPOKE.has(`e${k}`)) spokes.push({ from: edgeAt("e", k), dir: [1, 0], tags, hw, straight: true });
    add("w", [-1, 0]);
  }
  // 東の工業地帯の区画（ユーザーの指定 2026-12-01「1 本道ではなく、ある程度区画となるように」。島の草案 15.24）:
  // 碁盤の東の端から島を回る道まで、250m ごとに真っ直ぐな東西の道（INDUSTRY_LINES の線。碁盤の東の端に点のある線だけ）。南北の道（INDUSTRY_X）と合わせて区画にする
  for (const m of INDUSTRY_LINES) {
    const p = town.ends.e.get(m);
    if (p && p[0] === HALF * PITCH) spokes.push({ from: p, dir: [1, 0], tags: SUB, hw: 3.25, straight: true });
  }
  // 丘へ: 碁盤の西の端（北2条の線）から丘を回る道まで（15.23 で丘を西へ移した）
  spokes.push({ from: edgeAt("w", -2), dir: [-1, 0], tags: SUB, hw: 3.25, to: "hill" });
  {
    const l = Math.hypot(SE_LINK.dir[0], SE_LINK.dir[1]);
    spokes.push({ from: SE_LINK.from, dir: [SE_LINK.dir[0] / l, SE_LINK.dir[1] / l], tags: SUB, hw: 3.25 });
  }
  // 丘を回る道（展望台の丘の中腹、半径 300m で高さがそろう）
  const loop: P[] = [...Array(40).keys()].map((i): P => [Math.round((HILL.x + HILL_LOOP * Math.cos((i / 40) * Math.PI * 2)) * 10) / 10, Math.round((HILL.z + HILL_LOOP * Math.sin((i / 40) * Math.PI * 2)) * 10) / 10]);
  const spokeLines: Road[] = [];
  let si = 0;
  for (const s of spokes) {
    si++;
    const far: P = [s.from[0] + s.dir[0] * 4000, s.from[1] + s.dir[1] * 4000];
    const end = s.to === "hill" ? meetRing(loop, s.from, far) : meetRing(ring, s.from, far);
    if (!end) continue;
    // 真っ直ぐにしない（ユーザーの指定 2026-11-30）: 弓なり＋S 字の横ずれ【初期値】。両端は横ずれ 0
    const total = len(s.from, end);
    const n = Math.max(2, Math.ceil(total / 40));
    const tx = (end[0] - s.from[0]) / total, tz = (end[1] - s.from[1]) / total;
    const bow = s.straight ? 0 : (u(si, 1) * 2 - 1) * Math.min(70, total * 0.08);
    const wig = s.straight ? 0 : (u(si, 2) * 2 - 1) * Math.min(35, total * 0.04);
    const pts: P[] = [s.from];
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const off = bow * 4 * t * (1 - t) + wig * Math.sin(2 * Math.PI * t);
      pts.push([Math.round((s.from[0] + (end[0] - s.from[0]) * t - tz * off) * 10) / 10, Math.round((s.from[1] + (end[1] - s.from[1]) * t + tx * off) * 10) / 10]);
    }
    pts.push(end);
    spokeLines.push({ pts, tags: s.tags, hw: s.hw, kind: "spoke" });
  }
  // 東の工業地帯の南北の道（15.23）: 東へ延びる道を x = INDUSTRY_X で南北につなぐ。端は、いちばん北と南で交わる道（下で交わる点を入れる）
  {
    const pts: P[] = [];
    for (let z = -1400; z <= 1400; z += 40) pts.push([INDUSTRY_X, z]);
    spokeLines.push({ pts, tags: SUB, hw: 3.25, kind: "industry" });
  }
  // 外へ延びる道どうしが交わる所（南東の斜めの道と東へ延びる道、工業地帯の道）に、両方へ同じ点を入れる（交わる点が無いと変換が別々の道にする）
  for (let a = 0; a < spokeLines.length; a++)
    for (let b = a + 1; b < spokeLines.length; b++) {
      const A = spokeLines[a].pts, B = spokeLines[b].pts;
      for (let i = 0; i + 1 < A.length; i++)
        for (let j = 0; j + 1 < B.length; j++) {
          const c = cross(A[i], A[i + 1], B[j], B[j + 1]);
          if (!c) continue;
          const p: P = [Math.round(c.p[0] * 10) / 10, Math.round(c.p[1] * 10) / 10];
          // 端を共にする道（同じ点から出る道）は交わりに数えない
          if ([A[i], A[i + 1], B[j], B[j + 1]].some((q) => len(q, p) < 0.5)) continue;
          A.splice(i + 1, 0, p);
          B.splice(j + 1, 0, p);
          i++;
          break;
        }
    }
  {
    // 工業地帯の道は、いちばん北と南の交わる点で切る（その先を行き止まりにしない）
    const ind = spokeLines.find((r) => r.kind === "industry")!;
    const hits = ind.pts.map((p, i) => ({ p, i })).filter(({ p }) => spokeLines.some((r) => r !== ind && r.pts.some((q) => q[0] === p[0] && q[1] === p[1])));
    ind.pts = ind.pts.slice(hits[0].i, hits[hits.length - 1].i + 1);
  }
  roads.push(...spokeLines);
  // 縁の角の曲がった道（town.ts の EDGE_CURVES）。住宅街の道
  for (const c of town.curves) roads.push({ pts: c, tags: STREET, hw: 3, kind: "edge" });
  // 丘を回る道から島を回る道へ（西）と、展望台への道（丘の頂へ。東の点から）
  {
    const w = meetRing(loop, [HILL.x - 10, HILL.z + 0.5], [HILL.x - 4000, HILL.z + 0.5]);
    const wr = w && meetRing(ring, w, [w[0] - 4000, w[1]]);
    if (w && wr) roads.push({ pts: [w, wr], tags: SUB, hw: 3.25, kind: "hill" });
  }
  const lookoutFrom = meetRing(loop, [HILL.x + 0.5, HILL.z - 10], [HILL.x + 0.5, HILL.z - 4000])!;
  const lookout: P = [HILL.x + 0.5, HILL.z - 40];
  roads.push({ pts: [lookoutFrom, [HILL.x + 0.5, HILL.z - HILL_LOOP * 0.6], lookout], tags: STREET, hw: 3, kind: "lookout" });
  // 森の林道: 中央通の北の端から緩く曲がって神社へ（折り返すと、町の縁に近い所で歩道が切れた。15.21）
  const shrine: P = [180, -1400];
  const forestFrom = edgeAt("n", 0);
  roads.push({ pts: [forestFrom, [forestFrom[0] + 90, Math.min(-1300, forestFrom[1] - 50)], [150, -1350], [shrine[0], shrine[1]]], tags: TRACK, hw: 1.75, kind: "forest" });
  // 港: 浜町の工場の道（東西）
  // 東の端は南へ延びる道（x = −500 から出て曲がる）と交わる所で切る（下）。交わるように少し長く作る
  const factoryZ = PORT.quay - 200;
  roads.push({ pts: [[-1350, factoryZ], [-1000, factoryZ], [-380, factoryZ]], tags: SUB, hw: 3.25, kind: "port" });
  // 岬の灯台への道: 岬の付け根で島を回る道から東へ。灯台は岸の 150m ほど手前
  const capeStart = meetRing(ring, [1400, -150], [6000, -150])!;
  let tip = capeStart[0];
  while (landValue(tip + 10, -150, seed) < 1) tip += 10;
  const lighthouse: P = [Math.round(tip - 150), -150];
  roads.push({ pts: [capeStart, [(capeStart[0] + lighthouse[0]) / 2, -150], lighthouse], tags: STREET, hw: 3, kind: "cape" });
  // 海沿いの道（南西の砂浜の内側。ユーザーの指定 2026-11-29）: 岸から約 105m 内の線。両端と真ん中から島を回る道へつなぐ
  {
    const line = contour(BEACH.roadV, seed, 360).filter(([x, z]) => {
      const th = (Math.atan2(z, x) * 180) / Math.PI;
      return th > BEACH.th0 + 1 && th < BEACH.th1 - 1;
    });
    // 西から東へ（向きは関係ないが、並びをそろえる）
    line.sort((a, b) => Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]));
    const coastPts: P[] = line.map(([x, z]): P => [x, z]);
    roads.push({ pts: coastPts, tags: STREET, hw: 3, kind: "coast" });
    for (const i of [0, Math.floor(coastPts.length / 2), coastPts.length - 1]) {
      const p0 = coastPts[i];
      const end = meetRing(ring, p0, [p0[0] * 0.7, p0[1] * 0.7]);
      if (end) roads.push({ pts: [p0, end], tags: STREET, hw: 3, kind: "coastlink" });
    }
  }
  // 島を回る道・丘を回る道（交わる点を入れた後で）
  roads.push({ pts: [...ring, ring[0]], tags: RING, hw: 3.25, kind: "ring" });
  roads.push({ pts: [...loop, loop[0]], tags: STREET, hw: 3, kind: "hill" });
  // 工場の道は南へ延びる道（x = −1000、−500 から出る物）と交わる。交わる点を両方に入れる
  for (const r of roads.filter((r) => r.kind === "port")) {
    const crossed: number[] = [];
    for (const sp of spokeLines) {
      for (let i = 0; i + 1 < sp.pts.length; i++) {
        const c = cross(sp.pts[i], sp.pts[i + 1], r.pts[0], r.pts[r.pts.length - 1]);
        if (!c) continue;
        const p: P = [Math.round(c.p[0] * 10) / 10, Math.round(c.p[1] * 10) / 10];
        sp.pts.splice(i + 1, 0, p);
        // 工場の道にも同じ点を入れる（x の順）
        const k = r.pts.findIndex((q) => q[0] > p[0]);
        r.pts.splice(k < 0 ? r.pts.length : k, 0, p);
        crossed.push(p[0]);
        break;
      }
    }
    // 東の端は、いちばん東で交わった所（その先を行き止まりにしない）
    const east = Math.max(...crossed);
    r.pts = r.pts.filter((q) => q[0] <= east);
  }

  // ---- 沿道の敷地 ----
  // 道の線分の索引（敷地が道から離れているか）
  const segs: { a: P; b: P; hw: number }[] = [];
  for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) segs.push({ a: r.pts[i], b: r.pts[i + 1], hw: r.hw });
  // 碁盤の道（敷地は碁盤の外だけに置くが、外枠の道からの距離は見る）
  for (let i = 0; i < outer.length; i++) segs.push({ a: outer[i], b: outer[(i + 1) % outer.length], hw: 3.25 });
  const CELL = 60;
  const segGrid = new Map<string, number[]>();
  segs.forEach((s, i) => {
    const x0 = Math.floor((Math.min(s.a[0], s.b[0]) - 40) / CELL), x1 = Math.floor((Math.max(s.a[0], s.b[0]) + 40) / CELL);
    const z0 = Math.floor((Math.min(s.a[1], s.b[1]) - 40) / CELL), z1 = Math.floor((Math.max(s.a[1], s.b[1]) + 40) / CELL);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) (segGrid.get(`${gx},${gz}`) ?? segGrid.set(`${gx},${gz}`, []).get(`${gx},${gz}`)!).push(i);
  });
  const roadClear = (p: P) => {
    for (const i of segGrid.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`) ?? []) {
      const s = segs[i];
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1];
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dz) / l2));
      if (Math.hypot(s.a[0] + dx * t - p[0], s.a[1] + dz * t - p[1]) < s.hw + WALK - 0.01) return false;
    }
    return true;
  };
  // 敷地どうしの重なり（凸四角形の分離軸）
  const lotGrid = new Map<string, number[]>();
  const lots: OutLot[] = [];
  const sat = (A: P[], B: P[]) => {
    for (const poly of [A, B])
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        const nx = -(q[1] - p[1]), nz = q[0] - p[0];
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (const v of A) {
          const d = v[0] * nx + v[1] * nz;
          a0 = Math.min(a0, d);
          a1 = Math.max(a1, d);
        }
        for (const v of B) {
          const d = v[0] * nx + v[1] * nz;
          b0 = Math.min(b0, d);
          b1 = Math.max(b1, d);
        }
        if (a1 <= b0 + 1e-6 || b1 <= a0 + 1e-6) return false;
      }
    return true;
  };
  const free = (poly: P[]) => {
    const cx = poly.reduce((a, p) => a + p[0], 0) / 4, cz = poly.reduce((a, p) => a + p[1], 0) / 4;
    const gx = Math.floor(cx / CELL), gz = Math.floor(cz / CELL);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const i of lotGrid.get(`${gx + a},${gz + b}`) ?? []) if (sat(poly, lots[i].poly)) return false;
    return true;
  };
  const addLot = (l: OutLot) => {
    const cx = l.poly.reduce((a, p) => a + p[0], 0) / 4, cz = l.poly.reduce((a, p) => a + p[1], 0) / 4;
    const k = `${Math.floor(cx / CELL)},${Math.floor(cz / CELL)}`;
    (lotGrid.get(k) ?? lotGrid.set(k, []).get(k)!).push(lots.length);
    lots.push(l);
  };
  /** 名所の周りは空ける */
  const reserved: { p: P; r: number }[] = [
    { p: shrine, r: 70 },
    { p: [HILL.x, HILL.z], r: 100 },
    { p: lighthouse, r: 90 },
  ];
  /** れんが倉庫とフェリー乗り場（岸壁の道の南） */
  const reservedRects = [{ x0: -720, x1: 60, z0: PORT.quay - 70, z1: PORT.quay + 50 }];
  const okPoint = (p: P, maxV: number) =>
    landValue(p[0], p[1], seed) < maxV &&
    !inPoly(outer, p) &&
    !reserved.some((r) => len(r.p, p) < r.r) &&
    !reservedRects.some((r) => p[0] > r.x0 && p[0] < r.x1 && p[1] > r.z0 && p[1] < r.z1);

  // 道ごとに、沿道の家の出る割合・間口・奥行き・使い方
  const profile = (r: Road, x: number, z: number) => {
    const town = townOf(x, z);
    const nearGrid = inPoly(outer, [x, z]) ? 0 : polyDist(outer, [x, z]);
    if (town === "港町") return { p: 0.95, f: [32, 52] as P, d: [34, 42] as P, use: (v: number) => (v < 0.75 ? "warehouse" : "factory") as OutLot["use"] };
    if (r.kind === "forest" || r.kind === "lookout") return null;
    // 丘へ上る短い道（碁盤の西の端から丘を回る道まで）の、丘の坂の所には家を置かない（道の脇の地面を路面に合わせるので、坂の家の土台が浮いた。15.24）
    if (r.kind === "spoke" && Math.hypot(x - HILL.x, z - HILL.z) < HILL.r * 1.2) return null;
    // 東の工業地帯（東町。15.23）: 道に沿って工場・倉庫が並ぶ
    if (town === "東町")
      return {
        p: 0.85,
        f: [30, 46] as P,
        d: [32, 40] as P,
        use: (v: number) => (v < 0.55 ? "warehouse" : "factory") as OutLot["use"],
        dense: true,
        // 4 つに 1 つほどは物流倉庫・大きな工場（間口 80〜130m、奥行き 55〜75m）
        big: { p: 0.25, f: [80, 130] as P, d: [55, 75] as P },
      };
    // 海沿いの道: 家が並ぶ（海側は砂浜なので置かない。下の side の判定）。つなぎの道も家
    // 家の出る割合は 2026-11-30 に下げた（郊外の沿道に家が建ちすぎ。島の草案 15.22）。さらに HAMLET で集まる所とまばらな所に分ける
    if (r.kind === "coast") return { p: 0.7, f: [11, 15] as P, d: [18, 22] as P, use: (v: number) => (v < 0.9 ? "house" : "shop") as OutLot["use"] };
    if (r.kind === "coastlink") return { p: 0.45, f: [11, 15] as P, d: [18, 22] as P, use: (v: number) => (v < 0.92 ? "house" : "shop") as OutLot["use"] };
    if (r.kind === "cape" || town === "岬町") return { p: 0.45, f: [11, 15] as P, d: [18, 22] as P, use: (v: number) => (v < 0.92 ? "house" : "shop") as OutLot["use"] };
    if (town === "緑ヶ丘") return { p: 0.5, f: [12, 16] as P, d: [20, 24] as P, use: (v: number) => (v < 0.95 ? "house" : "shop") as OutLot["use"] };
    // 島を回る道は碁盤に近い所だけ家が並ぶ（離れた所は家を置かない。まばらな家で歩道が切れ切れにならないように）
    if (r.kind === "ring") return nearGrid < 700 ? { p: 0.35, f: [12, 16] as P, d: [20, 24] as P, use: (v: number) => (v < 0.85 ? "house" : "shop") as OutLot["use"] } : null;
    // 碁盤から外へ延びる道・縁の曲がった道: 碁盤に近いほど家が多い
    const p = nearGrid < 450 ? 0.55 : nearGrid < 900 ? 0.3 : 0.12;
    return { p, f: [11, 15] as P, d: [20, 24] as P, use: (v: number) => (v < 0.88 ? "house" : "shop") as OutLot["use"] };
  };

  /** 道のり s の所の家の集まり具合の倍率（1 か HAMLET.sparse。道ごとに滑らかな揺らぎ。三角関数を使わない） */
  const hamlet = (rs: number, s: number) => {
    const x = s / HAMLET.wave;
    const i = Math.floor(x);
    const t = x - i;
    const v = (n: number) => u(rs, n, 977);
    const w = v(i) + (v(i + 1) - v(i)) * t * t * (3 - 2 * t);
    return w > HAMLET.gather ? 1 : HAMLET.sparse;
  };
  /** 揺らぎを掛けない道（港の倉庫・工場は並べる） */
  const town0 = (r: Road) => r.kind === "port";
  let salt = 0;
  for (const r of roads) {
    salt++;
    // 道のりの点
    const cum = [0];
    for (let i = 1; i < r.pts.length; i++) cum.push(cum[i - 1] + len(r.pts[i - 1], r.pts[i]));
    const total = cum[cum.length - 1];
    const at = (s: number): P => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      return [r.pts[i - 1][0] + (r.pts[i][0] - r.pts[i - 1][0]) * t, r.pts[i - 1][1] + (r.pts[i][1] - r.pts[i - 1][1]) * t];
    };
    for (const side of [1, -1]) {
      let s = 8;
      let k = 0;
      while (s < total - 8) {
        const a = at(s);
        const pr = profile(r, a[0], a[1]);
        // 大きな施設（工業地帯の物流倉庫・工場。15.25）: big の割合で、間口・奥行きを big の範囲にする
        const huge = !!pr && "big" in pr && !!pr.big && u(salt, side, k * 3 + 9) < pr.big.p;
        const fr = huge && pr && "big" in pr && pr.big ? pr.big.f : pr ? pr.f : ([12, 12] as P);
        const f = fr[0] + (fr[1] - fr[0]) * u(salt, side, k * 3);
        const b = at(Math.min(total, s + f));
        k++;
        s += f;
        if (!pr || u(salt, side, k * 3 + 1) > pr.p * (town0(r) || ("dense" in pr && pr.dense) ? 1 : hamlet(salt, s))) continue;
        const tx = (b[0] - a[0]) / (len(a, b) || 1), tz = (b[1] - a[1]) / (len(a, b) || 1);
        // 外向きの法線（進む向きの右が side = 1）
        const nx = -tz * side, nz = tx * side;
        const dr = huge && "big" in pr && pr.big ? pr.big.d : pr.d;
        const d = dr[0] + (dr[1] - dr[0]) * u(salt, side, k * 3 + 2);
        // 海沿いの道の海側（中心から離れる向き）は砂浜にする
        if (r.kind === "coast" && nx * a[0] + nz * a[1] > 0) continue;
        const o0 = r.hw + WALK;
        const poly: P[] = [
          [a[0] + nx * o0, a[1] + nz * o0],
          [b[0] + nx * o0, b[1] + nz * o0],
          [b[0] + nx * (o0 + d), b[1] + nz * (o0 + d)],
          [a[0] + nx * (o0 + d), a[1] + nz * (o0 + d)],
        ];
        // 曲がった所で敷地の前が道に寄りすぎないよう、角・辺の中点・中心を見る
        const probes: P[] = [...poly, ...poly.map((p, i): P => [(p[0] + poly[(i + 1) % 4][0]) / 2, (p[1] + poly[(i + 1) % 4][1]) / 2]), [(poly[0][0] + poly[2][0]) / 2, (poly[0][1] + poly[2][1]) / 2]];
        if (!probes.every((p) => okPoint(p, 0.9) && roadClear(p))) continue;
        const hs = poly.map((p) => heightAt(p[0], p[1], seed));
        if (hs.some(Number.isNaN) || Math.max(...hs) - Math.min(...hs) > 5) continue;
        if (!free(poly)) continue;
        const use = pr.use(u(salt, side, k * 3 + 5));
        // 建物: 前の下がり・横の空き・奥行き（家 8〜11m、店 10〜13m、倉庫・工場は敷地の 8 割）
        const fw = len(a, b);
        const big = use === "warehouse" || use === "factory";
        const front = big ? 3 : use === "shop" ? 1.6 : 2 + 2.5 * u(salt, side, k * 3 + 6);
        const sideGap = big ? 2.5 : use === "shop" ? 0.6 : 1 + 0.6 * u(salt, side, k * 3 + 7);
        const bd = Math.min(d - front - 1.5, big ? d * 0.8 : use === "shop" ? 10 + 3 * u(salt, side, k * 3 + 8) : 8 + 3 * u(salt, side, k * 3 + 8));
        const bw = Math.min(fw - 2 * sideGap, big ? fw - 5 : 11);
        let bld: P[] | null = null;
        if (bw >= 5 && bd >= 5) {
          const m = (fw - bw) / 2;
          const q = (t: number, off: number): P => [a[0] + tx * t + nx * (o0 + off), a[1] + tz * t + nz * (o0 + off)];
          bld = [q(m, front), q(m + bw, front), q(m + bw, front + bd), q(m, front + bd)].map(([x, z]): P => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
          // 丸めた後も敷地の中か（敷地の辺から 0.05m 内）
          const inside = (p: P) =>
            poly.every((v, i) => {
              const w2 = poly[(i + 1) % 4];
              const c = (w2[0] - v[0]) * (p[1] - v[1]) - (w2[1] - v[1]) * (p[0] - v[0]);
              const sgn = (poly[1][0] - poly[0][0]) * (poly[2][1] - poly[0][1]) - (poly[1][1] - poly[0][1]) * (poly[2][0] - poly[0][0]);
              return c * Math.sign(sgn) >= -0.05 * len(v, w2);
            });
          if (!bld.every(inside)) bld = null;
        }
        addLot({ poly, bld, town: townOf((poly[0][0] + poly[2][0]) / 2, (poly[0][1] + poly[2][1]) / 2), no: 0, use });
      }
    }
  }

  // ---- 番地: 町ごとに、道に沿った順（作った順）で 120m ほどのまとまり ----
  const addresses: Outskirts["addresses"] = [];
  {
    const count = new Map<string, number>();
    const groups = new Map<string, { town: string; pts: P[] }>();
    let last: { town: string; p: P; key: string } | null = null;
    for (const l of lots) {
      const c: P = [(l.poly[0][0] + l.poly[2][0]) / 2, (l.poly[0][1] + l.poly[2][1]) / 2];
      let key: string;
      if (last && last.town === l.town && len(last.p, c) < 120) key = last.key;
      else {
        const n = (count.get(l.town) ?? 0) + 1;
        count.set(l.town, n);
        key = `${l.town}${n}番地`;
        last = { town: l.town, p: c, key };
      }
      l.no = Number(key.slice(l.town.length, -2));
      (groups.get(key) ?? groups.set(key, { town: l.town, pts: [] }).get(key)!).pts.push(c);
    }
    for (const [name, g] of groups) {
      const x = g.pts.reduce((a, p) => a + p[0], 0) / g.pts.length;
      const z = g.pts.reduce((a, p) => a + p[1], 0) / g.pts.length;
      addresses.push({ name, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
    }
  }

  // ---- 家の無い道沿いの番地: 走る道のどこからでも 200m 以内に番地の点があるようにする（住所の引き当ては 250m まで。
  // 神社・展望台・灯台など家の無い所で、今いる所の住所が無くなり、地区が開いていないことになって注文が来なかった） ----
  {
    const count = new Map<string, number>();
    for (const a2 of addresses) {
      const m = /^(.+?)(\d+)番地$/.exec(a2.name);
      if (m) count.set(m[1], Math.max(count.get(m[1]) ?? 0, Number(m[2])));
    }
    const near = (p: P, r: number) => addresses.some((q) => (q.x - p[0]) ** 2 + (q.z - p[1]) ** 2 < r * r) || inPoly(outer, p) || polyDist(outer, p) < 60;
    for (const r of roads) {
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const [a2, b2] = [r.pts[i], r.pts[i + 1]];
        const n = Math.max(1, Math.ceil(len(a2, b2) / 50));
        for (let k = 0; k <= n; k++) {
          const p: P = [a2[0] + ((b2[0] - a2[0]) * k) / n, a2[1] + ((b2[1] - a2[1]) * k) / n];
          if (near(p, 200)) continue;
          const t = townOf(p[0], p[1]);
          const no = (count.get(t) ?? 0) + 1;
          count.set(t, no);
          addresses.push({ name: `${t}${no}番地`, x: Math.round(p[0] * 10) / 10, z: Math.round(p[1] * 10) / 10 });
        }
      }
    }
  }

  // ---- 建物の札 ----
  const buildings: RawBuilding[] = [];
  lots.forEach((l, i) => {
    if (!l.bld) return;
    const v = u(i, 91);
    const tags: Tags = {};
    if (l.use === "house") {
      tags.building = "house";
      tags["island:style"] = (l.town === "岬町" ? v < 0.45 : v < 0.2) ? "oldhouse" : "house";
      tags["building:levels"] = u(i, 92) < 0.8 ? "2" : "1";
    } else if (l.use === "shop") {
      tags.building = "retail";
      tags.shop = "yes";
      tags["island:style"] = v < 0.35 ? "oldshop" : "shop";
      tags["island:shop"] = "yes";
      tags["building:levels"] = "2";
    } else {
      tags.building = l.use === "warehouse" ? "warehouse" : "industrial";
      tags["island:style"] = "strip";
      tags["building:levels"] = l.use === "factory" && u(i, 93) < 0.5 ? "2" : "1";
    }
    // 敷地（町並みの草案 2 章）。辺 0（poly[0] → poly[1]）が道に面する
    tags["island:lot"] = l.poly.flat().map((v) => Math.round(v * 10) / 10).join(",");
    tags["island:streets"] = "0";
    tags["island:zone"] = l.use === "house" ? "home" : l.use === "shop" ? "shop" : "industry";
    buildings.push({ id: `o${i}`, ring: l.bld.flat(), tags });
  });

  // ---- 喫茶店: 碁盤の外の町（港町・緑ヶ丘・岬町・北山町・東町・西町・なぎさ町）の店か家の敷地に 1 軒ずつ ----
  const cafes: Outskirts["cafes"] = [];
  for (const t of ["港町", "緑ヶ丘", "岬町", "北山町", "東町", "西町", "なぎさ町"]) {
    const l = lots.find((x) => x.town === t && (x.use === "shop" || x.use === "house"));
    if (l) cafes.push({ x: (l.poly[0][0] + l.poly[1][0]) / 2, z: (l.poly[0][1] + l.poly[1][1]) / 2 });
  }

  const ferry: P = [0, PORT.quay - 60];
  return { roads, lots, buildings, addresses, cafes, spots: { shrine, lookout, lighthouse, ferry } };
}

export { FOREST };
