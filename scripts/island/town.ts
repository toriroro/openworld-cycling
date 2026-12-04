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

/** 中心（東西・南北の大きい方で CORE m まで）は 125m の碁盤のまま（2026-11-30。島の草案 15.21） */
export const CORE = 5 * PITCH;
/**
 * 外側ほど道と建物を少なくする（ユーザーの指定 2026-11-30「碁盤の目は直角のまま、外側に行くに従って道路と建物の密度を下げる」）【初期値】。
 * - 中心から東西・南北の大きい方で merge m より外の 2×2 区画（偶数番目の線で区切った 250m 四方）は 1 つの区画にまとめ、間の住宅街の道を無くす。
 *   基準線（中央通・本町通）に面した区画（店の並ぶ所）はまとめない。まとめた区画の中は畑にする。
 * - 家の敷地のうち空き地・畑にする割合を、from m から縁へ向かって 0 → vacant に上げる。
 * 2026-11-30 の 2 回目: 「中心部の道路と家の密度が下がったように見える。中心部は高く戻して」で merge 750 → 1000、空きの始まり 625 → 875（島の草案 15.22）
 */
export const SPARSE = { merge: 1000, from: 875, vacant: 0.45 } as const;
/**
 * 縁の階段の角を曲がった道にする所（ユーザーの指定 2026-11-30、地図に赤線で。島の草案 15.22）。碁盤の線の番号（k, m）で外枠の道をたどる。
 * この区間の碁盤の道を消し、両端を結ぶ弧の道を引く。削った角の敷地には建てない
 */
export const EDGE_CURVES: { path: [number, number][]; bow: number }[] = [
  // 北西: 西6丁目〜西4丁目の北10条・北9条の区画の北西の角を斜めに
  {
    path: [
      [-6, -8],
      [-6, -10],
      [-4, -10],
    ],
    bow: 0.7,
  },
  // 北: 東3丁目の北の欠けから東5丁目までを斜めに
  {
    path: [
      [2, -9],
      [2, -10],
      [4, -10],
    ],
    bow: 0.7,
  },
  // 南東: 東9・10丁目の南5・6条の区画の南東の角を斜めに
  {
    path: [
      [8, 6],
      [10, 6],
      [10, 4],
    ],
    bow: 0.7,
  },
  // 南: 西6丁目〜西3丁目の南9・10条の区画の南西の角から、西2丁目の欠けまで。間の南北の道（西4丁目の線。港へ延びる）の端で 2 つに分ける
  {
    path: [
      [-6, 8],
      [-6, 10],
      [-4, 10],
    ],
    bow: 0.6,
  },
  {
    path: [
      [-4, 10],
      [-2, 10],
      [-2, 9],
    ],
    bow: 0.6,
  },
];
/** 縁の区画を除く列の数: 辺の真ん中 12 区画は notch の割合で 1 列、そこから角へ向かって深く（最大 max 列）【初期値】 */
export const EDGE = { flat: 5.5, notch: 0.12, max: 3 } as const;

type P2 = [number, number];

/** 長方形の角（北西・北東・南東・南西） */
const corners = (r: Rect): P2[] => [
  [r.x0, r.z0],
  [r.x1, r.z0],
  [r.x1, r.z1],
  [r.x0, r.z1],
];

/** 四角 q（北西・北東・南東・南西の角）の上の点。u, v は 0〜1 */
export function bilinear(q: P2[], u: number, v: number): P2 {
  const top: P2 = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u];
  const bot: P2 = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u];
  return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
}

/** 凸四角形 q の中か（辺から tol m の外までは中に数える） */
/** 点 p が閉じた折れ線 poly の中か */
function inPoly(poly: P2[], p: P2): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** 点 p から折れ線 line までの距離 */
function lineDist(line: P2[], p: P2): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]));
  }
  return best;
}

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

export type Zone = "civic" | "arcade" | "commercial" | "residential" | "industrial" | "office";
/**
 * オフィス街（ユーザーの指定 2026-12-01「市街部にオフィス街も追加したい」。島の草案 15.25）【初期値】: 中央通の両側の北2条〜北5条・西3丁目〜東3丁目の区画。
 * 区画を 2〜4 つの大きな敷地に分け、8〜20 階のオフィスビル（中心に近いほど高い）。一部は広場
 */
export const OFFICE = { i0: -3, i1: 2, j0: -5, j1: -2, floors: [8, 20] as [number, number], plaza: 0.15 } as const;
/** 工業地帯の大きな施設: まとめた区画のうち、この割合を 1 つの大きな工場（敷地の 7 割ほどの建物と構内）にする【初期値】 */
export const BIG_PLANT = 0.45;
/** 工業地帯（ユーザーの指定 2026-11-30「東側のエリアを工業地帯に」。島の草案 15.23）: この番号より東のまとめた区画（東9・10丁目）は工場と倉庫 */
export const INDUSTRY_I0 = 8;
type Side = "n" | "s" | "w" | "e";

export interface Block {
  /** 区画の番号（x は i·PITCH〜(i+1)·PITCH、z は j·PITCH〜(j+1)·PITCH）。まとめた区画は名前にした升 */
  i: number;
  j: number;
  /** 升の数（1 か、まとめた区画は 2）と、北西の升 */
  span: number;
  i0: number;
  j0: number;
  /** 4 辺の道の種類 */
  sides: Record<Side, LineKind>;
  /** 住所（「北3条西2丁目」） */
  name: string;
  /** 敷地の境（路面の端から WALK 外） */
  rect: Rect;
  /** rect の角（北西・北東・南東・南西） */
  quad: P2[];
  zone: Zone;
  /** 縁を不揃いにするために除いた升と、まとめた区画の名前にしなかった升（敷地の乱数の並びを変えないよう、配列には残す。住所・建物・番地は無い） */
  gone: boolean;
}

export type LotUse = "house" | "shop" | "tenant" | "apartment" | "civic" | "store" | "parking" | "green" | "vacant" | "field" | "factory" | "plant" | "office";

/** 敷地の用途 → 建て替えの段の並び（src/shared/townscape.ts の LOT_ZONES の名前） */
export function lotZone(use: LotUse, zone: Zone): string {
  if (use === "house") return "home";
  if (use === "shop") return "shop";
  if (use === "tenant") return "commercial";
  if (use === "apartment") return zone === "commercial" ? "commercial" : "flats";
  if (use === "office") return "office";
  if (use === "store") return "store";
  if (use === "factory" || use === "plant") return "industry";
  return "";
}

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
  /** rect の角（北西・北東・南東・南西） */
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
  /** 碁盤の範囲（いちばん外の線の中心線。除く前） */
  bounds: Rect;
  /** 外枠（残した区画の外周の道の中心線。時計回り、閉じない） */
  outline: P2[];
  /** 市街地（道を含む）の長方形と、畑の長方形（土地利用。まとめた区画の中は畑） */
  urban: Rect[];
  fields: Rect[];
  /** 縁の角の曲がった道（EDGE_CURVES。外の道として引く） */
  curves: P2[][];
  /** 碁盤の線の端。n[k] は南北の線 k 本目の北の端、e[m] は東西の線 m 本目の東の端… */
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
  // ---- 外側の 2×2 の升をまとめる（偶数番目の線で区切る。基準線に面した升を含む組はまとめない）。まとめる組は 4 升とも残すか、4 升とも除く ----
  const even = (v: number) => Math.floor(v / 2) * 2;
  const merged = new Set<string>();
  for (let j0 = -HALF; j0 < HALF; j0 += 2)
    for (let i0 = -HALF; i0 < HALF; i0 += 2) {
      // 組のいちばん中心寄りの所の、東西・南北の大きい方
      const near = (a: number) => Math.min(Math.abs(a * PITCH), Math.abs((a + 2) * PITCH));
      if (Math.max(near(i0), near(j0)) < SPARSE.merge) continue;
      if ([i0, i0 + 1].some((i) => i === -1 || i === 0) || [j0, j0 + 1].some((j) => j === -1 || j === 0)) continue;
      const cells = [
        [i0, j0],
        [i0 + 1, j0],
        [i0, j0 + 1],
        [i0 + 1, j0 + 1],
      ];
      const n = cells.filter(([i, j]) => kb(i, j)).length;
      for (const [i, j] of cells) n >= 2 ? keep.add(`${i},${j}`) : keep.delete(`${i},${j}`);
      if (n >= 2) merged.add(`${i0},${j0}`);
    }
  /** 升の属する組（まとめた組なら北西の升、ほかは自分） */
  const tileOf = (i: number, j: number) => (merged.has(`${even(i)},${even(j)}`) ? `${even(i)},${even(j)}` : `${i},${j}`);

  // ---- 道: 南北の線 x = k·PITCH と東西の線 z = m·PITCH。残した区画に面する区間だけ。交わる所に点 ----
  const nodeId = (k: number, m: number) => 1 + (k + HALF) * (2 * HALF + 1) + (m + HALF);
  const at = (k: number, m: number): P2 => [k * PITCH, m * PITCH];
  const segKey = (ns: boolean, line: number, s0: number) => `${ns ? "n" : "e"}${line},${s0}`;
  /** 区間の両側の升 */
  const cellsOf = (ns: boolean, line: number, s0: number): [number, number][] =>
    ns
      ? [
          [line - 1, s0],
          [line, s0],
        ]
      : [
          [s0, line - 1],
          [s0, line],
        ];
  // ---- 縁の角を曲がった道にする: 外枠の階段の区間を消し、角を削った道を引く ----
  const cutSeg = new Set<string>();
  const curves: P2[][] = [];
  /** 使った曲がった道の EDGE_CURVES の番号（ほかの種の町では、外枠に合わない物を使わない） */
  const curveOf: number[] = [];
  EDGE_CURVES.forEach(({ path, bow }, ci) => {
    const segs: string[] = [];
    for (let q = 0; q + 1 < path.length; q++) {
      const [a, b] = [path[q], path[q + 1]];
      const ns = a[0] === b[0];
      const line = ns ? a[0] : a[1];
      const [lo, hi] = ns ? [Math.min(a[1], b[1]), Math.max(a[1], b[1])] : [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
      for (let s0 = lo; s0 < hi; s0++) {
        // 外枠の区間（片側だけ残した区画）でなければ使わない（島の種 1128 では全部使う。tests/island-town.test.ts）
        const [c1, c2] = cellsOf(ns, line, s0);
        if (kb(c1[0], c1[1]) === kb(c2[0], c2[1])) return;
        segs.push(segKey(ns, line, s0));
      }
    }
    for (const k of segs) cutSeg.add(k);
    curveOf.push(ci);
    // 両端を結ぶ弧（2 次のベジェ）。制御点は、両端の中点から階段の角（中の点の平均）へ bow 倍（0 で真っ直ぐ、1 で角の平均）
    const w = path.map(([k, m]): P2 => [k * PITCH, m * PITCH]);
    const [p0, p2] = [w[0], w[w.length - 1]];
    const mid: P2 = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
    const inner = w.slice(1, -1);
    const avg: P2 = [inner.reduce((a, p) => a + p[0], 0) / inner.length, inner.reduce((a, p) => a + p[1], 0) / inner.length];
    const c: P2 = [mid[0] + (avg[0] - mid[0]) * bow, mid[1] + (avg[1] - mid[1]) * bow];
    const n = Math.max(8, Math.ceil(Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) / 15));
    curves.push(
      [...Array(n + 1).keys()].map((q): P2 => {
        const t = q / n;
        const x = (1 - t) * (1 - t) * p0[0] + 2 * t * (1 - t) * c[0] + t * t * p2[0];
        const z = (1 - t) * (1 - t) * p0[1] + 2 * t * (1 - t) * c[1] + t * t * p2[1];
        return [Math.round(x * 10) / 10, Math.round(z * 10) / 10];
      }),
    );
  });
  /** 区間: 南北の線 k の m〜m+1（ns）、東西の線 m の k〜k+1。残した区画に面していれば有る。まとめた区画の中と、曲がった道にした所は無い */
  const segOn = (ns: boolean, line: number, s0: number) => {
    if (cutSeg.has(segKey(ns, line, s0))) return false;
    const [c1, c2] = cellsOf(ns, line, s0);
    return (kb(c1[0], c1[1]) || kb(c2[0], c2[1])) && tileOf(c1[0], c1[1]) !== tileOf(c2[0], c2[1]);
  };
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

  // ---- 区画 ----
  // 乱数の並び（敷地の番号）を中心の町で前と同じにするため、まず 400 升を今までの決め方（線の種類だけ）で並べる。
  // 除いた升・まとめた組の升・縁の角で道の種類を替えた升は、その升を gone にし、本当の形の区画を後ろに足す
  const RANK: Record<LineKind, number> = { street: 0, sub: 1, main: 2 };
  /** 辺の道の種類（まとめた組の辺は 2 区間。広い方） */
  const sideOf = (ns: boolean, line: number, s0: number, n: number): LineKind => {
    let best: LineKind = "street";
    for (let q = 0; q < n; q++) {
      const k = segKind(ns, line, s0 + q);
      if (RANK[k] > RANK[best]) best = k;
    }
    return best;
  };
  const zoneOf = (i: number, j: number): Zone => {
    // 基準線に面した区画と中心の周りは店とビル。北1条西1丁目は旧役場（名所）の区画。本町通の東 5〜8 丁目は商店街
    const central = Math.abs(i + 0.5) <= 2.5 && Math.abs(j + 0.5) <= 2.5;
    return i === -1 && j === -1
      ? "civic"
      : (j === -1 || j === 0) && i >= ARCADE.i0 && i <= ARCADE.i1
        ? "arcade"
        : i === -1 || i === 0 || j === -1 || j === 0 || central
          ? "commercial"
          : "residential";
  };
  const makeBlock = (i: number, j: number, i0: number, j0: number, span: number, sides: Record<Side, LineKind>, gone: boolean): Block => {
    const rect = {
      x0: i0 * PITCH + HALF_WIDTH[sides.w] + WALK,
      x1: (i0 + span) * PITCH - HALF_WIDTH[sides.e] - WALK,
      z0: j0 * PITCH + HALF_WIDTH[sides.n] + WALK,
      z1: (j0 + span) * PITCH - HALF_WIDTH[sides.s] - WALK,
    };
    return { i, j, span, i0, j0, sides, name: blockName(i, j), rect, quad: corners(rect), zone: zoneOf(i, j), gone };
  };
  const blocks: Block[] = [];
  const extra: Block[] = [];
  for (let j = -HALF; j < HALF; j++)
    for (let i = -HALF; i < HALF; i++) {
      const plain: Record<Side, LineKind> = { n: lineKind(j, false), s: lineKind(j + 1, false), w: lineKind(i, true), e: lineKind(i + 1, true) };
      const isMerged = merged.has(`${even(i)},${even(j)}`);
      if (!kb(i, j) || isMerged) {
        blocks.push(makeBlock(i, j, i, j, 1, plain, true));
        continue;
      }
      const sides = { n: sideOf(false, j, i, 1), s: sideOf(false, j + 1, i, 1), w: sideOf(true, i, j, 1), e: sideOf(true, i + 1, j, 1) };
      const changed = (Object.keys(sides) as Side[]).some((k) => sides[k] !== plain[k]);
      const office = i >= OFFICE.i0 && i <= OFFICE.i1 && j >= OFFICE.j0 && j <= OFFICE.j1;
      blocks.push(makeBlock(i, j, i, j, 1, plain, changed || office));
      if (office) {
        const ob = makeBlock(i, j, i, j, 1, sides, false);
        ob.zone = "office";
        extra.push(ob);
      } else if (changed) extra.push(makeBlock(i, j, i, j, 1, sides, false));
    }
  // まとめた組: 名前は組の中でいちばん中心に近い升
  for (const key of merged) {
    const [i0, j0] = key.split(",").map(Number);
    const cells = [
      [i0, j0],
      [i0 + 1, j0],
      [i0, j0 + 1],
      [i0 + 1, j0 + 1],
    ];
    const [li, lj] = cells.reduce((a, c) => (Math.abs(c[0] + 0.5) + Math.abs(c[1] + 0.5) < Math.abs(a[0] + 0.5) + Math.abs(a[1] + 0.5) ? c : a));
    const mb = makeBlock(li, lj, i0, j0, 2, { n: sideOf(false, j0, i0, 2), s: sideOf(false, j0 + 2, i0, 2), w: sideOf(true, i0, j0, 2), e: sideOf(true, i0 + 2, j0, 2) }, false);
    if (i0 >= INDUSTRY_I0) mb.zone = "industrial";
    extra.push(mb);
  }
  blocks.push(...extra);

  // ---- 敷地 ----
  const lots: Lot[] = [];
  /** 辺の向かいの道の種類 */
  const sideKind = (b: Block, s: Side): LineKind => b.sides[s];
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
  /** 家の敷地を空き地・畑にする割合（中心からの東西・南北の大きい方で、SPARSE.from から縁まで 0 → SPARSE.vacant） */
  const vacancy = (b: Block) => {
    const r = Math.max(Math.abs((b.i0 + b.span / 2) * PITCH), Math.abs((b.j0 + b.span / 2) * PITCH));
    return SPARSE.vacant * Math.min(1, Math.max(0, (r - SPARSE.from) / (L - SPARSE.from)));
  };
  blocks.forEach((b, bi) => {
    const r = b.rect;
    const vac = vacancy(b);
    /** 家を空き地（畑）にするか。中心では乱数を引かない（中心の町を前と同じにする） */
    const empty = (k: number, salt: number) => vac > 0 && u(bi, k, salt) < vac;
    if (b.zone === "civic") {
      lots.push({ block: bi, rect: r, front: null, corner: null, use: "civic", no: 1, poly: [] });
      return;
    }
    if (b.zone === "office") {
      // オフィス街: 区画を 2×2（ときどき 1×2）の大きな敷地に分ける。敷地の間に 8m の通り抜け
      const gap = 8;
      const halves = (a0: number, a1: number, n: number) => [...Array(n).keys()].map((k): [number, number] => [a0 + ((a1 - a0 + gap) * k) / n, a0 + ((a1 - a0 + gap) * (k + 1)) / n - gap]);
      const nx = u(bi, 401) < 0.3 ? 1 : 2;
      for (const [z0, z1] of halves(r.z0, r.z1, 2))
        for (const [x0, x1] of halves(r.x0, r.x1, nx)) {
          const front: Side = z0 === r.z0 ? "n" : "s";
          const corner: Side | null = x0 === r.x0 ? "w" : x1 === r.x1 ? "e" : null;
          const k = lots.length;
          lots.push({ block: bi, rect: { x0, x1, z0, z1 }, front, corner, use: u(bi, k, 403) < OFFICE.plaza ? "green" : "office", no: 0, poly: [] });
        }
      return;
    }
    if (b.zone === "industrial" && u(bi, 501) < BIG_PLANT) {
      // 大きな工場: 区画の全部を 1 つの構内に（建物は下の plant。周りは構内の空き地）
      lots.push({ block: bi, rect: r, front: null, corner: null, use: "plant", no: 0, poly: [] });
      return;
    }
    if (b.zone === "industrial") {
      // 工場・倉庫: 通りに面した間口の広い敷地（30〜46m、奥行き 34〜44m）。中は資材置き場（建物なし）
      const d = (s: Side) => range(34, 44, bi, s.charCodeAt(0), 3);
      const [iN, iS, iW, iE] = [d("n"), d("s"), d("w"), d("e")];
      const rows: { s: Side; rect: Rect; along: "x" | "z" }[] = [
        { s: "n", rect: { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z0 + iN }, along: "x" },
        { s: "s", rect: { x0: r.x0, x1: r.x1, z0: r.z1 - iS, z1: r.z1 }, along: "x" },
        { s: "w", rect: { x0: r.x0, x1: r.x0 + iW, z0: r.z0 + iN, z1: r.z1 - iS }, along: "z" },
        { s: "e", rect: { x0: r.x1 - iE, x1: r.x1, z0: r.z0 + iN, z1: r.z1 - iS }, along: "z" },
      ];
      for (const row of rows) {
        const [a0, a1] = row.along === "x" ? [row.rect.x0, row.rect.x1] : [row.rect.z0, row.rect.z1];
        const cs = cuts(a0, a1, [30, 46], bi * 8 + row.s.charCodeAt(0) + 500);
        for (let k = 0; k + 1 < cs.length; k++) {
          const rect = row.along === "x" ? { ...row.rect, x0: cs[k], x1: cs[k + 1] } : { ...row.rect, z0: cs[k], z1: cs[k + 1] };
          const corner: Side | null = row.along === "x" ? (k === 0 ? "w" : k === cs.length - 2 ? "e" : null) : null;
          lots.push({ block: bi, rect, front: row.s, corner, use: u(bi, k, 81 + row.s.charCodeAt(0)) < 0.9 ? "factory" : "parking", no: 0, poly: [] });
        }
      }
      lots.push({ block: bi, rect: { x0: r.x0 + iW, x1: r.x1 - iE, z0: r.z0 + iN, z1: r.z1 - iS }, front: null, corner: null, use: "parking", no: 0, poly: [] });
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
      const use: LotUse = v < 0.9 ? "house" : v < 0.96 ? "parking" : "vacant";
      return use === "house" && empty(k, 61 + s.charCodeAt(0)) ? "vacant" : use;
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
    // まとめた区画の中は畑（建物なし）
    if (b.span > 1) {
      lots.push({ block: bi, rect: core, front: null, corner: null, use: "field", no: 0, poly: [] });
      return;
    }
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
        for (let q = 0; q + 1 < cs.length; q++) lots.push({ block: bi, rect: { x0: cs[q], x1: cs[q + 1], z0, z1 }, front: null, corner: null, use: u(bi, k * 16 + q, 35 + row) < 0.88 && !empty(k * 16 + q, 71 + row) ? "house" : "green", no: 0, poly: [] });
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

  for (const lot of lots) lot.poly = corners(lot.rect);
  // 曲がった道で削った角（階段と道の間）の敷地と、道に近すぎる敷地には建てない
  curves.forEach((c, ci) => {
    const region = [...EDGE_CURVES[curveOf[ci]].path.map(([k, m]): P2 => [k * PITCH, m * PITCH]), ...c.slice().reverse()];
    for (const lot of lots) {
      if (blocks[lot.block].gone) continue;
      if (lot.poly.some((p) => inPoly(region, p) || lineDist(c, p) < HALF_WIDTH.street + WALK - 0.05)) lot.use = "green";
    }
  });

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
      case "plant": {
        // 大きな工場: 構内の真ん中に、構内の 6〜7 割の長さの建物（平屋か 2〜3 階）
        inset = { n: 12, s: 12, w: 12, e: 12 };
        maxAlong = (r.x1 - r.x0) * (0.6 + 0.12 * t(1));
        maxDepth = (r.z1 - r.z0) * (0.45 + 0.15 * t(2));
        tags.building = "industrial";
        style("strip", 1 + Math.floor(t(3) * 3));
        break;
      }
      case "office": {
        // オフィスビル: 敷地いっぱいに近く（通りの側は 5m 下がる）。中心に近いほど高い
        inset = { n: 3, s: 3, w: 3, e: 3 };
        const b = blocks[lot.block];
        const near = Math.max(Math.abs(b.i + 0.5), Math.abs(b.j + 0.5)) * PITCH;
        const tall = 1 - Math.min(1, Math.max(0, (near - 2 * PITCH) / (3.5 * PITCH)));
        tags.building = "office";
        style("tenant", Math.round(OFFICE.floors[0] + (OFFICE.floors[1] - OFFICE.floors[0]) * (0.35 * tall + 0.65 * t(1) * (0.5 + 0.5 * tall))), t(2) < 0.4);
        break;
      }
      case "factory": {
        // 工業地帯の工場・倉庫（外の港町と同じ形）
        inset = { n: 3, s: 3, w: 3, e: 3 };
        maxAlong = 42;
        maxDepth = 28;
        tags.building = t(1) < 0.5 ? "warehouse" : "industrial";
        style("strip", t(2) < 0.35 ? 2 : 1);
        break;
      }
      default:
        // 旧役場の区画（civic）は名所の模型が建てる
        return;
    }
    // 通りに面した辺は下がりを取る（家は前庭、店は軒先）。角の敷地の横の辺は 2m 以上
    if (lot.front) inset[lot.front] = lot.use === "house" ? 2 + 2.5 * t(7) : lot.use === "office" ? 5 : 1.4 + 0.6 * t(7);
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
    // 0.1m に丸める（内側へ）
    x0 = Math.ceil(x0 * 10) / 10;
    z0 = Math.ceil(z0 * 10) / 10;
    x1 = Math.floor(x1 * 10) / 10;
    z1 = Math.floor(z1 * 10) / 10;
    // 敷地（町並みの草案 2 章）: 敷地の地面を敷地いっぱいに敷き、建て替えでは敷地の中で建物の大きさを変える。
    // 角の順は北西・北東・南東・南西で、辺の番号は 0 北・1 東・2 南・3 西。通りに面した辺は歩道の下まで地面を延ばす
    const edge: Record<Side, number> = { n: 0, e: 1, s: 2, w: 3 };
    tags["island:lot"] = [r.x0, r.z0, r.x1, r.z0, r.x1, r.z1, r.x0, r.z1].map((v) => Math.round(v * 10) / 10).join(",");
    tags["island:streets"] = [lot.front, lot.corner].filter((s): s is Side => !!s).map((s) => edge[s]).join(",");
    tags["island:zone"] = lotZone(lot.use, blocks[lot.block].zone);
    buildings.push({ id: `g${li}`, ring: [x0, z0, x1, z0, x1, z1, x0, z1], tags });
  });

  // 丁目の点は区画（まとめた区画は組）の真ん中
  const addresses = blocks.filter((b) => !b.gone).map((b) => ({ name: b.name, x: (b.i0 + b.span / 2) * PITCH, z: (b.j0 + b.span / 2) * PITCH }));
  // 喫茶店【初期値】: 変換は 1.5km 四方に 1 軒だけ残すので、別の升目の区画に 1 軒ずつ（南1条東1丁目・北7条西6丁目・南6条西6丁目・北7条東7丁目）。
  // 通りに面した店の敷地（無ければ通りに面した敷地）の真ん中
  const cafes: { x: number; z: number }[] = [];
  for (const [ci, cj] of [
    [0, 0],
    [-6, -7],
    [-6, 5],
    [6, -7],
  ]) {
    // その升を含む区画（まとめた区画も）
    const has = (b: Block) => !b.gone && ci >= b.i0 && ci < b.i0 + b.span && cj >= b.j0 && cj < b.j0 + b.span;
    const inBlock = lots.filter((l) => has(blocks[l.block]) && l.front);
    // 南の辺の店を選ぶ（南1条東1丁目では、起点のある本町通から離す。起点で止まった時に喫茶店の画面が開かないように）
    const lot = inBlock.find((l) => l.use === "shop" && l.front === "s") ?? inBlock.find((l) => l.use === "shop") ?? inBlock[0];
    if (lot) {
      const [x, z] = bilinear(lot.poly, 0.5, 0.5);
      cafes.push({ x, z });
    }
  }
  // ---- 土地利用: 残した区画は道の中心線まで市街地。まとめた区画は通りに面した帯だけ市街地で、中は畑 ----
  const urban: Rect[] = [];
  const fields: Rect[] = [];
  blocks.forEach((b, bi) => {
    if (b.gone) return;
    const c = { x0: b.i0 * PITCH, x1: (b.i0 + b.span) * PITCH, z0: b.j0 * PITCH, z1: (b.j0 + b.span) * PITCH };
    const f = lots.find((l) => l.block === bi && l.use === "field");
    if (!f) {
      urban.push(c);
      return;
    }
    const r = f.rect;
    urban.push({ ...c, z1: r.z0 }, { ...c, z0: r.z1 }, { x0: c.x0, x1: r.x0, z0: r.z0, z1: r.z1 }, { x0: r.x1, x1: c.x1, z0: r.z0, z1: r.z1 });
    fields.push(r);
  });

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
  // 外枠の階段を曲がった道に置き換える（外枠は時計回り。道の向きを合わせる）
  curves.forEach((c, ci) => {
    const path = EDGE_CURVES[curveOf[ci]].path.map(([k, m]) => at(k, m));
    const idx = (p: P2) => outline.findIndex((q) => q[0] === p[0] && q[1] === p[1]);
    const i0 = idx(path[0]);
    const forward = outline[(i0 + 1) % outline.length][0] === path[1][0] && outline[(i0 + 1) % outline.length][1] === path[1][1];
    const [a, b, pts] = forward ? [path[0], path[path.length - 1], c] : [path[path.length - 1], path[0], c.slice().reverse()];
    const ia = idx(a);
    const rot = [...outline.slice(ia), ...outline.slice(0, ia)];
    const ib = rot.findIndex((q) => q[0] === b[0] && q[1] === b[1]);
    outline.splice(0, outline.length, ...pts, ...rot.slice(ib + 1));
  });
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
  return { roads: { nodes, ways }, blocks, lots, buildings, addresses, cafes, bounds: { x0: -L, z0: -L, x1: L, z1: L }, outline, urban, fields, curves, ends };
}
