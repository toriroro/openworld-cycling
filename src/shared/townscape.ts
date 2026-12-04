// 町並みの移り変わり（町並みの草案 3 章）: 島の敷地ごとに、世界の日から「今そこに建っている物」を決める。
// - 敷地ごとに「代」の長さ（世界の 112〜336 日）と始まりのずれを種から決める。代の替わり目で、建て替えるかどうかを決める。
// - 建て替える代は、はじめの何日かが工事中（仮囲いと足場、高い物はクレーン）。その後に新しい建物が建つ。
// - 新しい建物の段（家 → アパート → マンション、店 → テナントビル → 高いビル など）は、その代の始まりの日の
//   「町の勢い」（中心への近さ・地区の景気の波・島の発展）で決まる。勢いの強い所ほど建て替えが多く、段が上がる。弱い所では空き地にもなる。
// - 決め方は世界の日と敷地の種だけ（遊ぶ人の保存に依らない）。同じ日に同じ所を見れば、誰でも同じ町並みになる（後で共有の世界にした時もそのまま）。
// 加減乗除と floor・hash だけで計算する（モック仕様 4.2。sin・cos・exp・pow を通さない）。DOM・Three.js に依存しない。

import { hashUnit } from "./world/hash.ts";
import { BUILDING_REC, BUILDING_ROOFS, BUILDING_STYLES, LOT_REC, LOT_ZONES, type LotZone } from "./world/hokkaido.ts";

export type TownStyle = (typeof BUILDING_STYLES)[number];

/**
 * 決め事【初期値】
 * - epoch: この日（世界の日の通し番号）より前に始まった代は、生成したままの建物（2026-11-01 0 時 = 145306）
 * - period: 代の長さの範囲（世界の日）。現実の 16〜48 日
 * - grow: 島の発展が上がりきるまでの日数（世界の日。現実の 1 年）
 * - wave: 地区の景気の波の 1 区切り（世界の日。現実の 12 日）と、波の届く範囲（m の格子）
 * - center: 町の中心（勢いの強い所）と、勢いが 0 になる距離 (m)
 * - rebuild: 代の替わり目に建て替える割合（勢い 0 → 1）
 * - site: 工事の日数（基本 + 1 階あたり、上限）
 */
export const TOWN = {
  epoch: 145306,
  period: [112, 336] as [number, number],
  grow: 7 * 365,
  wave: { days: 84, cell: 250 },
  center: { x: 0, z: -150, r: 1500 },
  rebuild: [0.12, 0.42] as [number, number],
  site: { base: 8, perFloor: 1.6, max: 40 },
} as const;

/** 島の生成した建物（記録）と敷地 */
export interface LotBase {
  /** 記録の種 */
  seed: number;
  x: number;
  z: number;
  style: TownStyle;
  floors: number;
  w: number;
  d: number;
  /** 屋根（BUILDING_ROOFS の名前） */
  roof: "gable" | "hip" | "shed" | "flat";
  /** 1 階が店 */
  shop: boolean;
  zone: LotZone;
  /** 敷地の広がり: 幅の向きの負の側・正の側・正面・裏（建物の辺から m） */
  ext: [number, number, number, number];
}

/** 今の敷地 */
export interface LotNow {
  /** 最後に建て替えた代の番号（生成したままなら −1、会社の自社ビルは −2。company-office.ts） */
  gen: number;
  /** 空き地（建物が無い） */
  vacant: boolean;
  style: TownStyle;
  floors: number;
  /** 壁の高さ (m) */
  h: number;
  w: number;
  d: number;
  /** 元の建物の中心からのずれ（幅の向き・正面の向き、m） */
  du: number;
  dv: number;
  roof: LotBase["roof"];
  shop: boolean;
  /** 見た目の種（建て替えると変わる） */
  seed: number;
  /** 工事中なら進み具合（0〜1） */
  site?: number;
  /** 段（LADDERS の番号） */
  rung: number;
}

/** 段の並び（用途ごと）。各段は [型, 階の下限, 階の上限] */
type Rung = readonly [TownStyle, number, number];
const LADDERS: Record<LotZone, readonly Rung[]> = {
  "": [],
  home: [
    ["oldhouse", 1, 2],
    ["house", 1, 2],
    ["apartment", 2, 2],
    ["mansion", 3, 4],
  ],
  shop: [
    ["oldshop", 2, 2],
    ["shop", 2, 2],
    ["tenant", 3, 4],
    ["tenant", 5, 7],
    ["mansion", 8, 10],
  ],
  commercial: [
    ["tenant", 3, 4],
    ["tenant", 5, 7],
    ["mansion", 7, 10],
    ["tower", 12, 18],
  ],
  flats: [
    ["apartment", 2, 2],
    ["mansion", 3, 4],
    ["mansion", 5, 6],
    ["mansion", 7, 9],
  ],
  office: [
    ["office", 6, 9],
    ["office", 10, 14],
    ["office", 15, 20],
    ["office", 21, 28],
  ],
  store: [["strip", 1, 1]],
  industry: [["strip", 1, 2]],
};

/** 型ごとの敷地からの下がり（横・正面・裏、m）と、奥行き・幅の上限、幅の下限 */
const FIT: Partial<Record<TownStyle, { side: number; front: number; back: number; maxD: number; maxW: number; minW: number }>> = {
  house: { side: 1.0, front: 2.6, back: 1.2, maxD: 10.5, maxW: 11, minW: 6 },
  oldhouse: { side: 1.0, front: 2.6, back: 1.2, maxD: 10.5, maxW: 11, minW: 6 },
  apartment: { side: 1.2, front: 2.4, back: 1.5, maxD: 11, maxW: 24, minW: 10 },
  mansion: { side: 1.5, front: 2.5, back: 1.5, maxD: 16, maxW: 40, minW: 10 },
  tower: { side: 3, front: 5, back: 3, maxD: 28, maxW: 34, minW: 16 },
  shop: { side: 0.4, front: 1.5, back: 1.5, maxD: 14, maxW: 16, minW: 5 },
  oldshop: { side: 0.4, front: 1.5, back: 1.5, maxD: 14, maxW: 16, minW: 5 },
  tenant: { side: 0.35, front: 1.4, back: 1.2, maxD: 22, maxW: 30, minW: 6 },
  office: { side: 3, front: 5, back: 3, maxD: 40, maxW: 60, minW: 14 },
};

/** 壁の高さ（scripts/hokkaido/buildings.ts の決め方と同じ） */
export function wallHeight(style: TownStyle, floors: number): number {
  if (style === "house" || style === "oldhouse") return floors === 2 ? 6.2 : 3.9;
  if (style === "shop" || style === "oldshop") return floors === 2 ? 6.6 : 4.0;
  if (style === "strip") return floors === 1 ? 4.2 : 3.6 + (floors - 1) * 3.4;
  if (style === "office") return 4.4 + (floors - 1) * 3.6;
  if (style === "apartment" || style === "mansion") return floors * 2.95;
  if (style === "tower") return 4.2 + (floors - 1) * 3.0;
  return 3.6 + (floors - 1) * 3.2;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 生成した建物がどの段か（同じ型の段のうち、階数がいちばん近い段） */
export function baseRung(b: Pick<LotBase, "zone" | "style" | "floors">): number {
  const L = LADDERS[b.zone];
  let best = -1;
  let gap = Infinity;
  L.forEach(([s, f0, f1], i) => {
    const sameKind = s === b.style || (s === "mansion" && b.style === "apartment") || (s === "apartment" && b.style === "mansion") || (s === "tower" && b.style === "mansion");
    if (!sameKind) return;
    const g = b.floors < f0 ? f0 - b.floors : b.floors > f1 ? b.floors - f1 : 0;
    if (g < gap) {
      gap = g;
      best = i;
    }
  });
  return best < 0 ? 0 : best;
}

/**
 * 町の勢い（0〜1）: 中心への近さ（4 割）、地区の景気の波（3 割）、島の発展（3 割）。
 * 景気の波は TOWN.wave.cell m 四方の地区ごとに、TOWN.wave.days 日ごとの値を直線でつなぐ
 */
export function townVigor(x: number, z: number, day: number): number {
  const dx = x - TOWN.center.x, dz = z - TOWN.center.z;
  const near = clamp01(1 - Math.sqrt(dx * dx + dz * dz) / TOWN.center.r);
  const gx = Math.floor(x / TOWN.wave.cell), gz = Math.floor(z / TOWN.wave.cell);
  const q = Math.floor(day / TOWN.wave.days);
  const t = (day - q * TOWN.wave.days) / TOWN.wave.days;
  const a = hashUnit(0x70e1, gx, gz, q), b = hashUnit(0x70e1, gx, gz, q + 1);
  const wave = a + (b - a) * t;
  const grow = clamp01((day - TOWN.epoch) / TOWN.grow);
  return 0.4 * near + 0.3 * wave + 0.3 * grow;
}

/** 敷地の代の長さとずれ */
function eraOf(seed: number): { P: number; phi: number } {
  const P = TOWN.period[0] + Math.floor(hashUnit(seed, 0x7a1) * (TOWN.period[1] - TOWN.period[0]));
  return { P, phi: Math.floor(hashUnit(seed, 0x7a2) * P) };
}

/** 代 e で建て替えるか、建て替えるなら段と空き地か */
function eraPlan(b: LotBase, e: number, start: number, base: number): { rebuild: boolean; rung: number; vacant: boolean } {
  const L = LADDERS[b.zone];
  const g = townVigor(b.x, b.z, start);
  const rebuild = hashUnit(b.seed, 0x7a3, e) < TOWN.rebuild[0] + (TOWN.rebuild[1] - TOWN.rebuild[0]) * g;
  if (!rebuild || L.length === 0) return { rebuild, rung: base, vacant: false };
  const r = hashUnit(b.seed, 0x7a4, e);
  // 勢いの弱い所の家・店は、しばらく空き地になることがある
  if ((b.zone === "home" || b.zone === "shop") && r > 1 - 0.16 * (1 - g) * (1 - g)) return { rebuild, rung: base, vacant: true };
  // 段: 勢いの強いほど上がる。古い家・古い店は建て替えると新しい物になる（段 0 → 1）
  let rung = base;
  if (r < g * 0.55) rung += 1;
  if (r < g * g * 0.22) rung += 1;
  if ((b.zone === "home" || b.zone === "shop") && rung === 0) rung = 1;
  // 勢いのとても弱い所は、高い物を低く建て直すこともある
  if (g < 0.25 && r > 0.9 && rung > 1) rung -= 1;
  return { rebuild, rung: Math.min(L.length - 1, rung), vacant: false };
}

/** 段の建物を敷地に収める（収まらなければ null） */
function fitRung(b: LotBase, rung: number, seed: number): Omit<LotNow, "gen" | "vacant" | "seed" | "site" | "rung"> | null {
  const [style, f0, f1] = LADDERS[b.zone][rung];
  return fitStyle(b, style, f0 + Math.floor(hashUnit(seed, 0x7b1) * (f1 - f0 + 1)), seed);
}

/** 型と階数の建物を敷地に収める（収まらなければ null。会社の自社ビルにも使う。company-office.ts） */
export function fitStyle(b: LotBase, style: TownStyle, floors: number, seed: number): Omit<LotNow, "gen" | "vacant" | "seed" | "site" | "rung"> | null {
  const fit = FIT[style];
  const [el, er, ef, eb] = b.ext;
  const roofOf = (): LotNow["roof"] => {
    if (style === "house") {
      const v = hashUnit(seed, 0x7b2);
      return v < 0.55 ? "flat" : v < 0.8 ? "gable" : v < 0.92 ? "shed" : "hip";
    }
    if (style === "oldhouse" || style === "oldshop") return "gable";
    if (style === "shop") return hashUnit(seed, 0x7b2) < 0.4 ? "gable" : "flat";
    return "flat";
  };
  const shop = style === "shop" || style === "oldshop" || ((style === "tenant" || style === "office" || style === "mansion" || style === "tower") && (b.zone === "shop" || (b.zone === "commercial" && b.shop)));
  if (!fit) return { style, floors, h: wallHeight(style, floors), w: b.w, d: b.d, du: 0, dv: 0, roof: roofOf(), shop };
  // 敷地（元の建物の中心から）: 幅 [u0, u1]、奥行き [v0, v1]（正面が +）
  const u0 = -b.w / 2 - el + fit.side, u1 = b.w / 2 + er - fit.side;
  const v1 = b.d / 2 + ef - fit.front, v0 = -b.d / 2 - eb + fit.back;
  let w = Math.min(u1 - u0, fit.maxW);
  const d = Math.min(v1 - v0, fit.maxD);
  if (w < fit.minW || d < 5) return null;
  // 家は幅を少し揺らす（並びが揃いすぎないように）
  if (style === "house" || style === "oldhouse") w = Math.max(fit.minW, w - 2 * hashUnit(seed, 0x7b3));
  return { style, floors, h: wallHeight(style, floors), w, d, du: (u0 + u1) / 2, dv: v1 - d / 2, roof: roofOf(), shop };
}

/** 生成したままの建物 */
function asBuilt(b: LotBase, rung: number): LotNow {
  return { gen: -1, vacant: false, style: b.style, floors: b.floors, h: wallHeight(b.style, b.floors), w: b.w, d: b.d, du: 0, dv: 0, roof: b.roof, shop: b.shop, seed: b.seed, rung };
}

/** 遡って見る代の数の上限（建て替えない代が続くと、その前の建物のまま） */
const LOOK_BACK = 24;

/** 敷地の今（世界の日 day）。h は元の記録の値を使わず、型と階数から決め直す（生成したままの時は呼ぶ側が元の値を使ってよい） */
export function lotNow(b: LotBase, day: number): LotNow {
  const base = baseRung(b);
  if (LADDERS[b.zone].length === 0) return asBuilt(b, base);
  const { P, phi } = eraOf(b.seed);
  const e0 = Math.floor((day + phi) / P);
  for (let e = e0; e > e0 - LOOK_BACK; e--) {
    const start = e * P - phi;
    if (start < TOWN.epoch) break;
    const plan = eraPlan(b, e, start, base);
    if (!plan.rebuild) continue;
    const seed = (b.seed ^ Math.floor(hashUnit(b.seed, 0x7a5, e) * 0x7fffffff)) >>> 0;
    // 工事の日数（高い物ほど長い）。空き地は工事が無い
    let now: LotNow;
    if (plan.vacant) now = { ...asBuilt(b, plan.rung), gen: e, vacant: true, seed };
    else {
      let rung = plan.rung;
      let f = fitRung(b, rung, seed);
      // 敷地に収まらなければ段を下げる（元の段まで）
      while (!f && rung > base) f = fitRung(b, --rung, seed);
      now = f ? { ...f, gen: e, vacant: false, seed, rung } : { ...asBuilt(b, base), gen: e, seed };
    }
    const siteDays = plan.vacant ? 0 : Math.min(TOWN.site.max, TOWN.site.base + TOWN.site.perFloor * now.floors);
    const t = (day - start) / siteDays;
    if (t < 1) now.site = t < 0 ? 0 : t;
    return now;
  }
  return asBuilt(b, base);
}

/** 工事中・空き地か（店の受け取り・家の発送を出さない。work-places.ts） */
export function lotClosed(b: LotBase, day: number): boolean {
  const n = lotNow(b, day);
  return n.vacant || n.site !== undefined;
}

/** 建物の記録 k と敷地の記録から LotBase（敷地の記録の無い建物は null） */
export function lotBaseAt(data: Float32Array, lots: Float32Array, k: number): LotBase | null {
  const q = k * LOT_REC;
  if (q + LOT_REC > lots.length || Number.isNaN(lots[q])) return null;
  const o = k * BUILDING_REC;
  return {
    seed: data[o + 15] >>> 0,
    x: data[o],
    z: data[o + 1],
    w: data[o + 2],
    d: data[o + 3],
    floors: data[o + 11],
    style: BUILDING_STYLES[data[o + 12]],
    roof: BUILDING_ROOFS[data[o + 13]],
    shop: (data[o + 14] & 4) !== 0,
    zone: LOT_ZONES[lots[q + 4]] ?? "",
    ext: [lots[q], lots[q + 1], lots[q + 2], lots[q + 3]],
  };
}
