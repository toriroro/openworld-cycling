// 初期の島の中心の町（島の草案 2・3・4 章）。I-a 試作: 碁盤の 1km 四方。
// 道（基準線 2 本・一般道・住宅街の道）→ 区画 → 敷地 → 建物 の順に決める。建物は必ず敷地の中に置き、
// 敷地の境は路面の端から歩道の幅より外にするので、建物が区画・歩道へはみ出さない（App Store の草案 3.5）。
// 敷地の間口・奥行きの決め方は生成の町（src/render/district/blocks.ts の buildLots）の値を写して、碁盤に合わせて簡単にした。
// 住所: 基準線の交わる所の周りの 4 区画が 北1条東1丁目・北1条西1丁目・南1条東1丁目・南1条西1丁目（I2 a。0 番目の列は置かない）。

import { hash } from "../../src/shared/world/hash.ts";
import type { RawBuilding } from "../hokkaido/buildings.ts";
import type { Tags } from "../hokkaido/osm.ts";
import type { Rect } from "./shape.ts";

/** 碁盤の 1 本の間隔 (m)。札幌の中心（東西 約 124m・南北 約 139m）に近い【初期値】 */
export const PITCH = 125;
/** 中心から外へ数える区画の数（10。約 2.5km 四方、北10条〜南10条・西10丁目〜東10丁目） */
export const HALF = 10;
/** 商店街（本町通の東、東5〜8丁目の両側）。入口の門（名所）は東5丁目の西の端 */
export const ARCADE = { i0: 4, i1: 7 } as const;
/** 路面の端から敷地の境まで (m)。歩道は込み具合で 2.4m か 3m（sidewalks.ts）。その外に 0.3m 余す */
export const WALK = 3.3;

/**
 * 碁盤の外側のゆがみ（ユーザーの指定 2026-11-30「中心は碁盤でよいが、周囲は整然としすぎ」）【初期値】。
 * 中心から東西・南北の大きい方で CORE m までは碁盤のまま。その外は交わる点を滑らかな揺らぎでずらし（外へ行くほど大きく）、
 * 縁の区画は 0〜3 列除いて不揃いにする（角に近いほど深い。EDGE）。区画・敷地・建物は碁盤の形で決めてから、区画ごとにずれた四角へ写す。
 */
export const WARP = { core: 5 * PITCH, big: 60, bigWave: 1100, small: 14, smallWave: 400 } as const;
/** 縁の区画を除く列の数: 辺の真ん中 12 区画は notch の割合で 1 列、そこから角へ向かって深く（最大 max 列）【初期値】 */
export const EDGE = { flat: 5.5, notch: 0.12, max: 3 } as const;

type P2 = [number, number];
const sstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
/** 格子の値の揺らぎ（-1〜1、滑らか。三角関数を使わない） */
function noise(seed: number, x: number, z: number, salt: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const v = (a: number, b: number) => (hash(seed, a, b, salt) / 4294967296) * 2 - 1;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const top = v(ix, iz) + (v(ix + 1, iz) - v(ix, iz)) * sx;
  const bot = v(ix, iz + 1) + (v(ix + 1, iz + 1) - v(ix, iz + 1)) * sx;
  return top + (bot - top) * sz;
}

/** 碁盤の上の点 (x, z) のずれた位置 */
export function warpAt(seed: number, x: number, z: number): P2 {
  const L = HALF * PITCH;
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const w = sstep((Math.max(ax, az) - WARP.core) / (L - WARP.core));
  if (w === 0) return [x, z];
  const dx = WARP.big * noise(seed, x / WARP.bigWave, z / WARP.bigWave, 71) + WARP.small * noise(seed, x / WARP.smallWave, z / WARP.smallWave, 73);
  const dz = WARP.big * noise(seed, x / WARP.bigWave, z / WARP.bigWave, 72) + WARP.small * noise(seed, x / WARP.smallWave, z / WARP.smallWave, 74);
  return [x + w * dx, z + w * dz];
}

/** 四角 q（北西・北東・南東・南西の角）の上の点。u, v は 0〜1 */
export function bilinear(q: P2[], u: number, v: number): P2 {
  const top: P2 = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u];
  const bot: P2 = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u];
  return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
}

/** 2 本の線（点 p と向き d）の交わる点 */
function meet(p: P2, d: P2, q: P2, e: P2): P2 {
  const den = d[0] * e[1] - d[1] * e[0];
  const t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den;
  return [p[0] + d[0] * t, p[1] + d[1] * t];
}

/** 中心線の四角 c（北西・北東・南東・南西）の各辺を内へ off[北, 東, 南, 西] m ずらした四角 */
function insetQuad(c: P2[], off: number[]): P2[] {
  const lines = [0, 1, 2, 3].map((s) => {
    const a = c[s];
    const b = c[(s + 1) % 4];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    // 角の順（北西 → 北東 → 南東 → 南西。x 東・z 南）では、内向きは (−dz, dx)
    const n: P2 = [-d[1], d[0]];
    return { p: [a[0] + n[0] * off[s], a[1] + n[1] * off[s]] as P2, d };
  });
  return [0, 1, 2, 3].map((k) => meet(lines[(k + 3) % 4].p, lines[(k + 3) % 4].d, lines[k].p, lines[k].d));
}

/** 凸四角形 q の中か（辺から tol m の外までは中に数える） */
export function insideQuad(q: P2[], p: P2, tol = 0): boolean {
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // 時計回り（画面で）: 中は進む向きの右 = 外積が正
    const c = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
    if (c < -tol) return false;
  }
  return true;
}

export type LineKind = "main" | "sub" | "street";

/**
 * k 本目の線の種類（ns = 南北の線）: 0 本目は基準線（4 車線の幹線）、偶数本目は一般道、ほかは住宅街の道【初期値】。
 * いちばん外の南北の線は住宅街の道にする（外枠の角で東西の線と性質を分け、角を接続点にする。同じ性質だと変換が 1 本につないで角を丸める）
 */
export const lineKind = (k: number, ns: boolean): LineKind => (k === 0 ? "main" : ns && Math.abs(k) === HALF ? "street" : k % 2 === 0 ? "sub" : "street");
/** 路面の半幅（roads.ts の classify・classifyStreet と同じ値になるように） */
export const HALF_WIDTH: Record<LineKind, number> = { main: 6.5, sub: 3.25, street: 3 };
const LINE_TAGS: Record<LineKind, Tags> = {
  main: { highway: "primary", lanes: "4", maxspeed: "50" },
  sub: { highway: "tertiary", lanes: "2", maxspeed: "40" },
  street: { highway: "residential", maxspeed: "30" },
};

export type Zone = "civic" | "arcade" | "commercial" | "residential";
type Side = "n" | "s" | "w" | "e";

export interface Block {
  /** 区画の番号（x は i·PITCH〜(i+1)·PITCH、z は j·PITCH〜(j+1)·PITCH） */
  i: number;
  j: number;
  /** 住所（「北3条西2丁目」） */
  name: string;
  /** 敷地の境（路面の端から WALK 外）。碁盤のままの形（敷地を決める時に使う） */
  rect: Rect;
  /** 敷地の境の、ゆがめた後の四角（北西・北東・南東・南西） */
  quad: P2[];
  zone: Zone;
  /** 縁を不揃いにするために除いた区画（敷地の乱数の並びを変えないよう、配列には残す。住所・建物・番地は無い） */
  gone: boolean;
}

export type LotUse = "house" | "shop" | "tenant" | "apartment" | "civic" | "store" | "parking" | "green" | "vacant";

export interface Lot {
  block: number;
  rect: Rect;
  /** 通りに面した辺（中の敷地は null） */
  front: Side | null;
  /** 角の敷地で、もう 1 つ通りに面した辺 */
  corner: Side | null;
  use: LotUse;
  /** 番地（区画の中で、中心にいちばん近い角から時計回り。I3 a）。0 は未定 */
  no: number;
  /** ゆがめた後の敷地の角（北西・北東・南東・南西）。rect は碁盤のままの形 */
  poly: P2[];
}

export interface Town {
  roads: { nodes: { id: number; x: number; z: number }[]; ways: { id: number; nodes: number[]; tags: Tags }[] };
  blocks: Block[];
  lots: Lot[];
  buildings: RawBuilding[];
  /** 丁目の点（区画の真ん中） */
  addresses: { name: string; x: number; z: number }[];
  /** 喫茶店の点 */
  cafes: { x: number; z: number }[];
  /** 町の外枠（いちばん外の道の中心線。碁盤のまま） */
  bounds: Rect;
  /** ゆがめた後の外枠（いちばん外の道の中心線。時計回り、閉じない） */
  outline: P2[];
  /** 碁盤の線の端（ゆがめた後）。n[k] は南北の線 k 本目の北の端、e[m] は東西の線 m 本目の東の端… */
  ends: Record<"n" | "e" | "s" | "w", Map<number, P2>>;
}

/** 住所の名前（I2 a）。x が東、z が南 */
export function blockName(i: number, j: number): string {
  const ns = j < 0 ? `北${-j}条` : `南${j + 1}条`;
  const ew = i < 0 ? `西${-i}丁目` : `東${i + 1}丁目`;
  return ns + ew;
}

export function buildTown(seed: number): Town {
  const u = (a: number, b = 0, c = 0) => hash(seed, a, b, c) / 4294967296;
  const range = (lo: number, hi: number, a: number, b = 0, c = 0) => lo + (hi - lo) * u(a, b, c);
  const L = HALF * PITCH;

  // ---- 縁を不揃いにする: 4 辺それぞれ、端から t 番目の区画の並びで除く列の数（角に近いほど深い） ----
  const N = 2 * HALF;
  const depth = (side: number, t: number) => {
    const c = Math.max(0, (Math.abs(t - (N - 1) / 2) - EDGE.flat) / ((N - 1) / 2 - EDGE.flat));
    const r = u(side, t, 201);
    if (c === 0) return r < EDGE.notch ? 1 : 0;
    return Math.min(EDGE.max, Math.floor(c * 2.6 + r * 1.4));
  };
  const keep = new Set<string>();
  const kb = (i: number, j: number) => keep.has(`${i},${j}`);
  for (let j = -HALF; j < HALF; j++)
    for (let i = -HALF; i < HALF; i++) {
      const gone = j + HALF < depth(0, i + HALF) || HALF - 1 - i < depth(1, j + HALF) || HALF - 1 - j < depth(2, i + HALF) || i + HALF < depth(3, j + HALF);
      if (!gone) keep.add(`${i},${j}`);
    }
  // 突き出た区画（隣が 1 つ以下）と、角だけで接する区画（縁の近く）を除く。中心からつながらない区画も除く
  for (let pass = 0; pass < 20; pass++) {
    let changed = false;
    for (const key of [...keep]) {
      const [i, j] = key.split(",").map(Number);
      const nb = [kb(i - 1, j), kb(i + 1, j), kb(i, j - 1), kb(i, j + 1)];
      const pinch = [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ].some(([a, b]) => kb(i + a, j + b) && !kb(i + a, j) && !kb(i, j + b));
      if (nb.filter(Boolean).length <= 1 || (pinch && Math.max(Math.abs(i + 0.5), Math.abs(j + 0.5)) >= HALF - 4)) {
        keep.delete(key);
        changed = true;
      }
    }
    if (!changed) break;
  }
  {
    const seen = new Set<string>(["0,0"]);
    const queue = [[0, 0]];
    while (queue.length) {
      const [i, j] = queue.pop()!;
      for (const [a, b] of [
        [i + 1, j],
        [i - 1, j],
        [i, j + 1],
        [i, j - 1],
      ])
        if (kb(a, b) && !seen.has(`${a},${b}`)) {
          seen.add(`${a},${b}`);
          queue.push([a, b]);
        }
    }
    for (const key of [...keep]) if (!seen.has(key)) keep.delete(key);
  }

  // ---- 道: 南北の線 x = k·PITCH と東西の線 z = m·PITCH。残した区画に面する区間だけ。交わる所に点 ----
  const nodeId = (k: number, m: number) => 1 + (k + HALF) * (2 * HALF + 1) + (m + HALF);
  /** 交わる点の位置（ゆがめて 0.1m に丸める） */
  const at = (k: number, m: number): P2 => warpAt(seed, k * PITCH, m * PITCH).map((v) => Math.round(v * 10) / 10) as P2;
  /** 区間: 南北の線 k の m〜m+1（ns）、東西の線 m の k〜k+1。残した区画に面していれば有る */
  const segOn = (ns: boolean, line: number, s0: number) => (ns ? kb(line - 1, s0) || kb(line, s0) : kb(s0, line - 1) || kb(s0, line));
  /** 区間ごとの道の種類（線の種類。下で縁の角の所だけ替える） */
  const kindOver = new Map<string, LineKind>();
  const segKind = (ns: boolean, line: number, s0: number): LineKind => kindOver.get(`${ns ? "n" : "e"}${line},${s0}`) ?? lineKind(line, ns);
  // 腕が 2 本で直角に曲がる点（縁の角）で 2 本の種類が同じだと、変換が 1 本につないで角を丸め、歩道が切れる（I-a の外枠の角と同じ）。
  // 東西の区間の種類を替える（住宅街の道 ↔ 一般道）。替えた先でまた同じになれば、もう一度
  for (let pass = 0; pass < 10; pass++) {
    let fixed = 0;
    for (let k = -HALF; k <= HALF; k++)
      for (let m = -HALF; m <= HALF; m++) {
        const arms: { ns: boolean; line: number; s0: number }[] = [];
        if (segOn(true, k, m - 1)) arms.push({ ns: true, line: k, s0: m - 1 });
        if (segOn(true, k, m)) arms.push({ ns: true, line: k, s0: m });
        if (segOn(false, m, k - 1)) arms.push({ ns: false, line: m, s0: k - 1 });
        if (segOn(false, m, k)) arms.push({ ns: false, line: m, s0: k });
        if (arms.length !== 2 || arms[0].ns === arms[1].ns) continue;
        const [a, b] = arms;
        if (segKind(a.ns, a.line, a.s0) !== segKind(b.ns, b.line, b.s0)) continue;
        const ew = a.ns ? b : a;
        const cur = segKind(ew.ns, ew.line, ew.s0);
        kindOver.set(`e${ew.line},${ew.s0}`, cur === "street" ? "sub" : "street");
        fixed++;
      }
    if (!fixed) break;
  }
  const nodes: Town["roads"]["nodes"] = [];
  const usedNode = new Set<number>();
  const ways: Town["roads"]["ways"] = [];
  let wayId = 1000;
  for (const ns of [true, false])
    for (let line = -HALF; line <= HALF; line++) {
      // 有る区間の続き（種類が同じ間）を 1 本の道に
      let run: number[] = [];
      let runKind: LineKind | null = null;
      const flush = () => {
        if (run.length >= 2 && runKind) {
          ways.push({ id: wayId++, nodes: run, tags: { ...LINE_TAGS[runKind] } });
          for (const n of run) usedNode.add(n);
        }
        run = [];
        runKind = null;
      };
      for (let s0 = -HALF; s0 < HALF; s0++) {
        if (!segOn(ns, line, s0)) {
          flush();
          continue;
        }
        const kind = segKind(ns, line, s0);
        const a = ns ? nodeId(line, s0) : nodeId(s0, line);
        const b = ns ? nodeId(line, s0 + 1) : nodeId(s0 + 1, line);
        if (runKind !== kind) {
          flush();
          run = [a];
          runKind = kind;
        }
        run.push(b);
      }
      flush();
    }
  for (let k = -HALF; k <= HALF; k++)
    for (let m = -HALF; m <= HALF; m++) {
      if (!usedNode.has(nodeId(k, m))) continue;
      const [x, z] = at(k, m);
      nodes.push({ id: nodeId(k, m), x, z });
    }

  // ---- 区画（除いた区画も、乱数の並びを保つために配列には入れる） ----
  const blocks: Block[] = [];
  for (let j = -HALF; j < HALF; j++)
    for (let i = -HALF; i < HALF; i++) {
      const hN = HALF_WIDTH[segKind(false, j, i)];
      const hE = HALF_WIDTH[segKind(true, i + 1, j)];
      const hS = HALF_WIDTH[segKind(false, j + 1, i)];
      const hW = HALF_WIDTH[segKind(true, i, j)];
      const rect = {
        x0: i * PITCH + hW + WALK,
        x1: (i + 1) * PITCH - hE - WALK,
        z0: j * PITCH + hN + WALK,
        z1: (j + 1) * PITCH - hS - WALK,
      };
      // 基準線に面した区画と中心の周りは店とビル。北1条西1丁目は旧役場（名所）の区画。本町通の東 5〜8 丁目は商店街
      const central = Math.abs(i + 0.5) <= 2.5 && Math.abs(j + 0.5) <= 2.5;
      const zone: Zone =
        i === -1 && j === -1
          ? "civic"
          : (j === -1 || j === 0) && i >= ARCADE.i0 && i <= ARCADE.i1
            ? "arcade"
            : i === -1 || i === 0 || j === -1 || j === 0 || central
              ? "commercial"
              : "residential";
      const quad = insetQuad([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], [hN, hE, hS, hW].map((h) => h + WALK));
      blocks.push({ i, j, name: blockName(i, j), rect, quad, zone, gone: !kb(i, j) });
    }

  // ---- 敷地 ----
  const lots: Lot[] = [];
  /** 辺の向かいの道の種類 */
  const sideKind = (b: Block, s: Side): LineKind => (s === "n" ? segKind(false, b.j, b.i) : s === "s" ? segKind(false, b.j + 1, b.i) : s === "w" ? segKind(true, b.i, b.j) : segKind(true, b.i + 1, b.j));
  /** 間口の幅の範囲（blocks.ts の FRONT_MAIN・FRONT_HOUSE。ビルの並ぶ所は広め） */
  const frontRange = (b: Block, s: Side): [number, number] => {
    if (b.zone === "arcade" && sideKind(b, s) === "main") return [6.5, 9.5];
    if ((b.zone === "commercial" || b.zone === "arcade") && sideKind(b, s) !== "street") return [7, 15];
    if (b.zone === "commercial") return [8, 12];
    return [10.5, 14.5];
  };
  /** 軸に沿って a0〜a1 を間口で切る（blocks.ts の slice と同じ考え） */
  const cuts = (a0: number, a1: number, [f0, f1]: [number, number], salt: number) => {
    const out = [a0];
    for (let k = 0; ; k++) {
      const next = out[out.length - 1] + range(f0, f1, salt, k, 13);
      if (a1 - next < f0 * 0.7) break;
      out.push(next);
    }
    out.push(a1);
    return out;
  };
  blocks.forEach((b, bi) => {
    const r = b.rect;
    if (b.zone === "civic") {
      lots.push({ block: bi, rect: r, front: null, corner: null, use: "civic", no: 1, poly: [] });
      return;
    }
    const shopZone = b.zone === "commercial" || b.zone === "arcade";
    const depth = (s: Side) => (shopZone && sideKind(b, s) !== "street" ? range(19, 23, bi, s.charCodeAt(0), 1) : range(21, 25, bi, s.charCodeAt(0), 2));
    const dN = depth("n");
    const dS = depth("s");
    const dW = depth("w");
    const dE = depth("e");
    const useOf = (s: Side, w: number, k: number): LotUse => {
      const v = u(bi, k, 17 + s.charCodeAt(0));
      // 商店街: 本町通の側は店だけ。入口の門の所（東5丁目の西の角）は空ける
      if (b.zone === "arcade" && sideKind(b, s) === "main") return b.i === ARCADE.i0 && k === 0 ? "green" : v < 0.85 ? "shop" : "tenant";
      if (shopZone) {
        if (sideKind(b, s) !== "street") return w >= 12 ? "tenant" : "shop";
        return v < 0.5 ? "shop" : v < 0.92 ? "house" : "parking";
      }
      if (sideKind(b, s) === "sub" && v < 0.12) return "shop";
      return v < 0.9 ? "house" : v < 0.96 ? "parking" : "vacant";
    };
    // 北と南の列は区画の幅いっぱい（両端が角の敷地）。西と東の列はその間
    const rows: { s: Side; rect: Rect; along: "x" | "z" }[] = [
      { s: "n", rect: { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z0 + dN }, along: "x" },
      { s: "s", rect: { x0: r.x0, x1: r.x1, z0: r.z1 - dS, z1: r.z1 }, along: "x" },
      { s: "w", rect: { x0: r.x0, x1: r.x0 + dW, z0: r.z0 + dN, z1: r.z1 - dS }, along: "z" },
      { s: "e", rect: { x0: r.x1 - dE, x1: r.x1, z0: r.z0 + dN, z1: r.z1 - dS }, along: "z" },
    ];
    for (const row of rows) {
      const [a0, a1] = row.along === "x" ? [row.rect.x0, row.rect.x1] : [row.rect.z0, row.rect.z1];
      const cs = cuts(a0, a1, frontRange(b, row.s), bi * 8 + row.s.charCodeAt(0));
      for (let k = 0; k + 1 < cs.length; k++) {
        const rect = row.along === "x" ? { ...row.rect, x0: cs[k], x1: cs[k + 1] } : { ...row.rect, z0: cs[k], z1: cs[k + 1] };
        const corner: Side | null = row.along === "x" ? (k === 0 ? "w" : k === cs.length - 2 ? "e" : null) : null;
        lots.push({ block: bi, rect, front: row.s, corner, use: useOf(row.s, cs[k + 1] - cs[k], k), no: 0, poly: [] });
      }
    }
    // 中の敷地: 長い向きに 1〜3 つ。住宅の区画では、そのうち家の並ぶ所は奥の家の敷地（札幌の旗竿地にあたる）に切る
    const core = { x0: r.x0 + dW, x1: r.x1 - dE, z0: r.z0 + dN, z1: r.z1 - dS };
    const cw = core.x1 - core.x0;
    const ch = core.z1 - core.z0;
    const n = 1 + Math.floor(u(bi, 31) * 3);
    for (let k = 0; k < n; k++) {
      const rect = { ...core, x0: core.x0 + (cw * k) / n, x1: core.x0 + (cw * (k + 1)) / n };
      const v = u(bi, k, 33);
      const use: LotUse | "houses" =
        shopZone ? (v < 0.45 ? "tenant" : v < 0.7 ? "apartment" : v < 0.85 ? "store" : "parking") : v < 0.55 ? "houses" : v < 0.8 ? "apartment" : v < 0.9 ? "parking" : "green";
      if (use !== "houses") {
        lots.push({ block: bi, rect, front: null, corner: null, use, no: 0, poly: [] });
        continue;
      }
      const rowsN = ch > 36 ? 2 : 1;
      for (let row = 0; row < rowsN; row++) {
        const z0 = rect.z0 + (ch * row) / rowsN;
        const z1 = rect.z0 + (ch * (row + 1)) / rowsN;
        const cs = cuts(rect.x0, rect.x1, [12, 16], bi * 8 + 100 + k * 4 + row);
        for (let q = 0; q + 1 < cs.length; q++) lots.push({ block: bi, rect: { x0: cs[q], x1: cs[q + 1], z0, z1 }, front: null, corner: null, use: u(bi, k * 16 + q, 35 + row) < 0.88 ? "house" : "green", no: 0, poly: [] });
      }
    }
  });

  // ---- 番地（I3 a）: 通りに面した敷地を、区画の中心にいちばん近い角から時計回り（北の辺は西→東、東の辺は北→南…）に 1, 2, …。
  // 中の敷地はその後に続ける ----
  {
    const byBlock = new Map<number, number[]>();
    lots.forEach((l, li) => (byBlock.get(l.block) ?? byBlock.set(l.block, []).get(l.block)!).push(li));
    for (const [bi, list] of byBlock) {
      const b = blocks[bi];
      if (b.zone === "civic") continue;
      const r = b.rect;
      // 周りを時計回りに一周する道のり（北西の角から）
      const W = r.x1 - r.x0;
      const D = r.z1 - r.z0;
      const perim = (l: Lot) => {
        const mx = (l.rect.x0 + l.rect.x1) / 2;
        const mz = (l.rect.z0 + l.rect.z1) / 2;
        if (l.front === "n") return mx - r.x0;
        if (l.front === "e") return W + (mz - r.z0);
        if (l.front === "s") return W + D + (r.x1 - mx);
        return 2 * W + D + (r.z1 - mz);
      };
      // 中心（基準線の交わる所）にいちばん近い角の道のり
      const corners = [
        { x: r.x0, z: r.z0, p: 0 },
        { x: r.x1, z: r.z0, p: W },
        { x: r.x1, z: r.z1, p: W + D },
        { x: r.x0, z: r.z1, p: 2 * W + D },
      ];
      const start = corners.reduce((a, c) => (c.x * c.x + c.z * c.z < a.x * a.x + a.z * a.z ? c : a)).p;
      const L = 2 * (W + D);
      const outer = list.filter((li) => lots[li].front).sort((a, b2) => ((perim(lots[a]) - start + L) % L) - ((perim(lots[b2]) - start + L) % L));
      const inner = list.filter((li) => !lots[li].front).sort((a, b2) => {
        const la = lots[a].rect;
        const lb = lots[b2].rect;
        return (la.z0 + la.z1) / 2 - (lb.z0 + lb.z1) / 2 || (la.x0 + la.x1) / 2 - (lb.x0 + lb.x1) / 2;
      });
      [...outer, ...inner].forEach((li, k) => (lots[li].no = k + 1));
    }
  }

  // ---- 敷地を、区画のゆがめた四角へ写す（碁盤の中心では元のまま） ----
  /** 碁盤のままの点を、区画 b のゆがめた四角の上へ */
  const mapIn = (b: Block, x: number, z: number): P2 => bilinear(b.quad, (x - b.rect.x0) / (b.rect.x1 - b.rect.x0), (z - b.rect.z0) / (b.rect.z1 - b.rect.z0));
  for (const lot of lots) {
    const b = blocks[lot.block];
    const r = lot.rect;
    lot.poly = [mapIn(b, r.x0, r.z0), mapIn(b, r.x1, r.z0), mapIn(b, r.x1, r.z1), mapIn(b, r.x0, r.z1)];
  }

  // ---- 建物（敷地の中。通りの側は下がりを取る） ----
  const buildings: RawBuilding[] = [];
  lots.forEach((lot, li) => {
    if (blocks[lot.block].gone) return;
    const r = lot.rect;
    const t = (a: number) => u(li, a, 51);
    /** 敷地の各辺からの下がり */
    let inset: Record<Side, number>;
    let maxAlong = Infinity;
    let maxDepth = Infinity;
    const tags: Tags = {};
    const style = (s: string, levels: number, shop = false) => {
      tags["island:style"] = s;
      tags["building:levels"] = String(levels);
      if (shop) tags["island:shop"] = "yes";
    };
    switch (lot.use) {
      case "house": {
        const side = 0.9 + 0.7 * t(1);
        inset = { n: side, s: side, w: side, e: side };
        maxDepth = 8 + 3 * t(2);
        maxAlong = 11;
        tags.building = "house";
        style(t(3) < 0.2 ? "oldhouse" : "house", t(4) < 0.85 ? 2 : 1);
        break;
      }
      case "shop": {
        const side = 0.4 + 0.4 * t(1);
        inset = { n: side, s: side, w: side, e: side };
        maxDepth = 10 + 4 * t(2);
        tags.building = "retail";
        tags.shop = "yes";
        style(t(3) < 0.25 ? "oldshop" : "shop", 2, true);
        break;
      }
      case "tenant": {
        const side = 0.5 + 0.5 * t(1);
        inset = { n: side, s: side, w: side, e: side };
        maxDepth = 14 + 8 * t(2);
        tags.building = "commercial";
        const b = blocks[lot.block];
        const central = Math.abs(b.i + 0.5) + Math.abs(b.j + 0.5) <= 2;
        style("tenant", (central ? 4 : 3) + Math.floor(t(3) * (central ? 6 : 3)), lot.front !== null);
        break;
      }
      case "apartment": {
        inset = { n: 3 + 2 * t(1), s: 3 + 2 * t(2), w: 3 + 2 * t(3), e: 3 + 2 * t(4) };
        maxDepth = 12 + 2 * t(5);
        maxAlong = 42;
        tags.building = "apartments";
        const lv = blocks[lot.block].zone === "commercial" ? 4 + Math.floor(t(6) * 6) : 3 + Math.floor(t(6) * 3);
        style(lv >= 4 ? "mansion" : "apartment", lv);
        break;
      }
      case "store": {
        inset = { n: 4, s: 4, w: 4, e: 4 };
        maxAlong = 50;
        maxDepth = 30;
        tags.building = "retail";
        style("strip", 1);
        break;
      }
      default:
        // 旧役場の区画（civic）は名所の模型が建てる
        return;
    }
    // 通りに面した辺は下がりを取る（家は前庭、店は軒先）。角の敷地の横の辺は 2m 以上
    if (lot.front) inset[lot.front] = lot.use === "house" ? 2 + 2.5 * t(7) : 1.4 + 0.6 * t(7);
    if (lot.corner) inset[lot.corner] = Math.max(inset[lot.corner], 2 + t(8));
    let x0 = r.x0 + inset.w;
    let x1 = r.x1 - inset.e;
    let z0 = r.z0 + inset.n;
    let z1 = r.z1 - inset.s;
    // 奥行き・幅の上限（通りの側に寄せる。中の敷地は真ん中）
    const alongX = lot.front === "n" || lot.front === "s" || (lot.front === null && x1 - x0 >= z1 - z0);
    const clampSpan = (a0: number, a1: number, max: number, keep: "lo" | "hi" | "mid"): [number, number] => {
      if (a1 - a0 <= max) return [a0, a1];
      if (keep === "lo") return [a0, a0 + max];
      if (keep === "hi") return [a1 - max, a1];
      const m = (a0 + a1) / 2;
      return [m - max / 2, m + max / 2];
    };
    const depthKeep = (s: Side | null): "lo" | "hi" | "mid" => (s === "n" || s === "w" ? "lo" : s === "s" || s === "e" ? "hi" : "mid");
    if (alongX) {
      [z0, z1] = clampSpan(z0, z1, maxDepth, depthKeep(lot.front));
      [x0, x1] = clampSpan(x0, x1, maxAlong, "mid");
    } else {
      [x0, x1] = clampSpan(x0, x1, maxDepth, depthKeep(lot.front));
      [z0, z1] = clampSpan(z0, z1, maxAlong, "mid");
    }
    if (x1 - x0 < 5 || z1 - z0 < 5) return;
    // ゆがめた区画へ写す: 中心を写し、向きは通りに面した辺に平行（中の敷地は長い向き）。長方形のまま、敷地からはみ出すなら縮める
    const b = blocks[lot.block];
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const c = mapIn(b, cx, cz);
    const ex = mapIn(b, x1, cz);
    const ez = mapIn(b, cx, z1);
    const sx = Math.hypot(ex[0] - c[0], ex[1] - c[1]) / ((x1 - x0) / 2);
    const sz = Math.hypot(ez[0] - c[0], ez[1] - c[1]) / ((z1 - z0) / 2);
    const byX = lot.front === "n" || lot.front === "s" || (lot.front === null && x1 - x0 >= z1 - z0);
    const axis = byX ? ex : ez;
    const al = Math.hypot(axis[0] - c[0], axis[1] - c[1]);
    // a: x の向き（東）にあたる単位、bv: z の向き（南）にあたる単位（a を時計回りに 90°）
    let a: P2;
    let bv: P2;
    if (byX) {
      a = [(ex[0] - c[0]) / al, (ex[1] - c[1]) / al];
      bv = [-a[1], a[0]];
    } else {
      bv = [(ez[0] - c[0]) / al, (ez[1] - c[1]) / al];
      a = [bv[1], -bv[0]];
    }
    // 中心の碁盤（ゆがみ無し）では元の値のまま。ほかは 0.1m に丸めてから敷地の中かを見る
    const r0 = b.rect;
    const plain = [r0.x0, r0.z0, r0.x1, r0.z0, r0.x1, r0.z1, r0.x0, r0.z1].every((v, k) => Math.abs(b.quad[k >> 1][k & 1] - v) < 1e-6);
    let hx = ((x1 - x0) / 2) * Math.min(1, sx);
    let hz = ((z1 - z0) / 2) * Math.min(1, sz);
    let ring: number[] | null = null;
    for (let tries = 0; tries < 8 && hx >= 2.5 && hz >= 2.5; tries++) {
      const pts: P2[] = plain
        ? [
            [Math.ceil(x0 * 10) / 10, Math.ceil(z0 * 10) / 10],
            [Math.floor(x1 * 10) / 10, Math.ceil(z0 * 10) / 10],
            [Math.floor(x1 * 10) / 10, Math.floor(z1 * 10) / 10],
            [Math.ceil(x0 * 10) / 10, Math.floor(z1 * 10) / 10],
          ]
        : ([
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ] as P2[]).map(([p, q]): P2 => [Math.round((c[0] + a[0] * hx * p + bv[0] * hz * q) * 10) / 10, Math.round((c[1] + a[1] * hx * p + bv[1] * hz * q) * 10) / 10]);
      if (pts.every((p) => insideQuad(lot.poly, p, -0.05))) {
        ring = pts.flat();
        break;
      }
      if (plain) break;
      hx *= 0.93;
      hz *= 0.93;
    }
    if (!ring) return;
    buildings.push({ id: `g${li}`, ring, tags });
  });

  const addresses = blocks.filter((b) => !b.gone).map((b) => {
    const [x, z] = bilinear(b.quad, 0.5, 0.5);
    return { name: b.name, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 };
  });
  // 喫茶店【初期値】: 変換は 1.5km 四方に 1 軒だけ残すので、別の升目の区画に 1 軒ずつ（南1条東1丁目・北7条西6丁目・南6条西6丁目・北7条東7丁目）。
  // 通りに面した店の敷地（無ければ通りに面した敷地）の真ん中
  const cafes: { x: number; z: number }[] = [];
  for (const [ci, cj] of [
    [0, 0],
    [-6, -7],
    [-6, 5],
    [6, -7],
  ]) {
    const inBlock = lots.filter((l) => blocks[l.block].i === ci && blocks[l.block].j === cj && !blocks[l.block].gone && l.front);
    // 南の辺の店を選ぶ（南1条東1丁目では、起点のある本町通から離す。起点で止まった時に喫茶店の画面が開かないように）
    const lot = inBlock.find((l) => l.use === "shop" && l.front === "s") ?? inBlock.find((l) => l.use === "shop") ?? inBlock[0];
    if (lot) {
      const [x, z] = bilinear(lot.poly, 0.5, 0.5);
      cafes.push({ x, z });
    }
  }
  // ---- 外枠: 残した区画の外周の辺を時計回り（区画の右が中）につなぐ ----
  const next = new Map<string, string>();
  for (const key of keep) {
    const [i, j] = key.split(",").map(Number);
    if (!kb(i, j - 1)) next.set(`${i},${j}`, `${i + 1},${j}`);
    if (!kb(i + 1, j)) next.set(`${i + 1},${j}`, `${i + 1},${j + 1}`);
    if (!kb(i, j + 1)) next.set(`${i + 1},${j + 1}`, `${i},${j + 1}`);
    if (!kb(i - 1, j)) next.set(`${i},${j + 1}`, `${i},${j}`);
  }
  const start = [...next.keys()].sort((a, b) => {
    const [ai, aj] = a.split(",").map(Number);
    const [bi2, bj] = b.split(",").map(Number);
    return aj - bj || ai - bi2;
  })[0];
  const outline: P2[] = [];
  for (let p = start, n = 0; n === 0 || p !== start; p = next.get(p)!, n++) {
    if (n > 4 * N * N) throw new Error("outline did not close");
    const [k, m] = p.split(",").map(Number);
    outline.push(at(k, m));
  }
  if (outline.length !== next.size) throw new Error(`outline has ${outline.length} of ${next.size} edges (holes or pinches)`);
  // 線の端（外へ延びる道の起点）
  const ends: Town["ends"] = { n: new Map(), e: new Map(), s: new Map(), w: new Map() };
  for (let line = -HALF; line <= HALF; line++) {
    const nsSegs = [...Array(N).keys()].map((q) => q - HALF).filter((q) => segOn(true, line, q));
    const ewSegs = [...Array(N).keys()].map((q) => q - HALF).filter((q) => segOn(false, line, q));
    if (nsSegs.length) {
      ends.n.set(line, at(line, nsSegs[0]));
      ends.s.set(line, at(line, nsSegs[nsSegs.length - 1] + 1));
    }
    if (ewSegs.length) {
      ends.w.set(line, at(ewSegs[0], line));
      ends.e.set(line, at(ewSegs[ewSegs.length - 1] + 1, line));
    }
  }
  return { roads: { nodes, ways }, blocks, lots, buildings, addresses, cafes, bounds: { x0: -L, z0: -L, x1: L, z1: L }, outline, ends };
}
