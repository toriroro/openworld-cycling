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
  /** 敷地の境（路面の端から WALK 外） */
  rect: Rect;
  zone: Zone;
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
  /** 町の外枠（いちばん外の道の中心線） */
  bounds: Rect;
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

  // ---- 道: 南北の線 x = k·PITCH と東西の線 z = m·PITCH。交わる所に点 ----
  const nodeId = (k: number, m: number) => 1 + (k + HALF) * (2 * HALF + 1) + (m + HALF);
  const nodes: Town["roads"]["nodes"] = [];
  for (let k = -HALF; k <= HALF; k++) for (let m = -HALF; m <= HALF; m++) nodes.push({ id: nodeId(k, m), x: k * PITCH, z: m * PITCH });
  const ways: Town["roads"]["ways"] = [];
  for (let k = -HALF; k <= HALF; k++) {
    const ns: number[] = [];
    const ew: number[] = [];
    for (let m = -HALF; m <= HALF; m++) {
      ns.push(nodeId(k, m));
      ew.push(nodeId(m, k));
    }
    ways.push({ id: 1000 + k + HALF, nodes: ns, tags: { ...LINE_TAGS[lineKind(k, true)] } });
    ways.push({ id: 2000 + k + HALF, nodes: ew, tags: { ...LINE_TAGS[lineKind(k, false)] } });
  }

  // ---- 区画 ----
  const blocks: Block[] = [];
  for (let j = -HALF; j < HALF; j++)
    for (let i = -HALF; i < HALF; i++) {
      const rect = {
        x0: i * PITCH + HALF_WIDTH[lineKind(i, true)] + WALK,
        x1: (i + 1) * PITCH - HALF_WIDTH[lineKind(i + 1, true)] - WALK,
        z0: j * PITCH + HALF_WIDTH[lineKind(j, false)] + WALK,
        z1: (j + 1) * PITCH - HALF_WIDTH[lineKind(j + 1, false)] - WALK,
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
      blocks.push({ i, j, name: blockName(i, j), rect, zone });
    }

  // ---- 敷地 ----
  const lots: Lot[] = [];
  /** 辺の向かいの道の種類 */
  const sideKind = (b: Block, s: Side): LineKind => (s === "n" ? lineKind(b.j, false) : s === "s" ? lineKind(b.j + 1, false) : s === "w" ? lineKind(b.i, true) : lineKind(b.i + 1, true));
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
      lots.push({ block: bi, rect: r, front: null, corner: null, use: "civic", no: 1 });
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
        lots.push({ block: bi, rect, front: row.s, corner, use: useOf(row.s, cs[k + 1] - cs[k], k), no: 0 });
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
        lots.push({ block: bi, rect, front: null, corner: null, use, no: 0 });
        continue;
      }
      const rowsN = ch > 36 ? 2 : 1;
      for (let row = 0; row < rowsN; row++) {
        const z0 = rect.z0 + (ch * row) / rowsN;
        const z1 = rect.z0 + (ch * (row + 1)) / rowsN;
        const cs = cuts(rect.x0, rect.x1, [12, 16], bi * 8 + 100 + k * 4 + row);
        for (let q = 0; q + 1 < cs.length; q++) lots.push({ block: bi, rect: { x0: cs[q], x1: cs[q + 1], z0, z1 }, front: null, corner: null, use: u(bi, k * 16 + q, 35 + row) < 0.88 ? "house" : "green", no: 0 });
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

  // ---- 建物（敷地の中。通りの側は下がりを取る） ----
  const buildings: RawBuilding[] = [];
  lots.forEach((lot, li) => {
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
    // 0.1m に丸める（内側へ）
    x0 = Math.ceil(x0 * 10) / 10;
    z0 = Math.ceil(z0 * 10) / 10;
    x1 = Math.floor(x1 * 10) / 10;
    z1 = Math.floor(z1 * 10) / 10;
    buildings.push({ id: `g${li}`, ring: [x0, z0, x1, z0, x1, z1, x0, z1], tags });
  });

  const addresses = blocks.map((b) => ({ name: b.name, x: (b.i + 0.5) * PITCH, z: (b.j + 0.5) * PITCH }));
  // 喫茶店【初期値】: 変換は 1.5km 四方に 1 軒だけ残すので、別の升目の区画に 1 軒ずつ（南1条東1丁目・北7条西6丁目・南6条西6丁目・北7条東7丁目）。
  // 通りに面した店の敷地（無ければ通りに面した敷地）の真ん中
  const cafes: { x: number; z: number }[] = [];
  for (const [ci, cj] of [
    [0, 0],
    [-6, -7],
    [-6, 5],
    [6, -7],
  ]) {
    const inBlock = lots.filter((l) => blocks[l.block].i === ci && blocks[l.block].j === cj && l.front);
    // 南の辺の店を選ぶ（南1条東1丁目では、起点のある本町通から離す。起点で止まった時に喫茶店の画面が開かないように）
    const lot = inBlock.find((l) => l.use === "shop" && l.front === "s") ?? inBlock.find((l) => l.use === "shop") ?? inBlock[0];
    if (lot) cafes.push({ x: (lot.rect.x0 + lot.rect.x1) / 2, z: (lot.rect.z0 + lot.rect.z1) / 2 });
  }
  return { roads: { nodes, ways }, blocks, lots, buildings, addresses, cafes, bounds: { x0: -L, z0: -L, x1: L, z1: L } };
}
