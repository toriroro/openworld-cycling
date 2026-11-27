// 配達の地区（配達の草案 36.7、【要判断】77〜80 → 推奨どおり）: 配達の範囲を 6 つの地区に分け、はじめは大通だけで注文が来る。
// 届けた件数が決まった数になるたびに地区を 1 つ開けられるようになり、その地区の名所（無ければ喫茶店）に寄ると開く。
// 純粋な関数（DOM・Three.js なし。後でサーバーでも同じ計算をするため）。

import { type AddressPoint, gridIndex } from "./world/address.ts";

export type AreaId = "odori" | "eki" | "hokudai" | "susukino" | "east" | "west";

export interface AreaDef {
  id: AreaId;
  name: string;
  /** 寄る所: 名所の id か、喫茶店の名前。はじめから開いている地区は null */
  stop: { landmark: string } | { cafe: string } | null;
  /** 寄る所の短い名前（画面用） */
  stopName: string;
}

export const AREAS: readonly AreaDef[] = [
  { id: "odori", name: "大通", stop: null, stopName: "" },
  { id: "eki", name: "札幌駅・道庁", stop: { landmark: "akarenga" }, stopName: "北海道庁旧本庁舎" },
  { id: "hokudai", name: "北大", stop: { landmark: "hokudai" }, stopName: "北海道大学" },
  { id: "susukino", name: "すすきの・中島公園", stop: { landmark: "nakajima" }, stopName: "中島公園" },
  { id: "east", name: "創成川の東", stop: { cafe: "喫茶店（北3条東3丁目）" }, stopName: "喫茶店（北3条東3丁目）" },
  { id: "west", name: "西 11 丁目の辺り", stop: { cafe: "喫茶店（南2条西11丁目）" }, stopName: "喫茶店（南2条西11丁目）" },
];

export const START_AREA: AreaId = "odori";

/**
 * 丁目の地区【初期値】。碁盤の位置（北・東が正。gridIndex）で分ける:
 * 東 3 丁目より東 → 創成川の東、西 10 丁目より西 → 西 11 丁目の辺り、残り（西 9〜東 2 丁目）を条で
 * 北 8 条より北 → 北大、北 2〜7 条 → 札幌駅・道庁、南 3 条より南 → すすきの・中島公園、北 1 条〜南 2 条 → 大通。碁盤でない住所は大通
 */
export function areaOf(p: AddressPoint): AreaId {
  const g = gridIndex(p);
  if (!g) return "odori";
  if (g.e >= 3) return "east";
  if (g.e <= -10) return "west";
  if (g.n >= 8) return "hokudai";
  if (g.n >= 2) return "eki";
  if (g.n <= -3) return "susukino";
  return "odori";
}

/** 地区を開けられるようになる届けた件数【初期値】（1 件目で 1 つ目、3 件で 2 つ目…） */
export const AREA_AT = [1, 3, 6, 10, 15] as const;
/** 地区を開いた時の手当（円、地区ごとに 1 回）【初期値】 */
export const AREA_BONUS = 1000;
/** 寄ったことにする距離 (m): 喫茶店は止まる所から。名所は landmarks.ts の着いた判定を使う */
export const CAFE_REACH = 40;
/** 寄ったことにする速さの上限 (m/s)。通り過ぎるだけでは開かない */
export const VISIT_SPEED = 2;

/** 今いくつの地区を（はじめの地区のほかに）開けてよいか */
export const areasAllowed = (delivered: number) => AREA_AT.filter((n) => delivered >= n).length;

/** 開けられる地区（届けた件数が足りていれば、まだ開いていない地区のどれでも。足りなければ無い） */
export function openableAreas(opened: ReadonlySet<AreaId>, delivered: number): AreaDef[] {
  const extra = [...opened].filter((a) => a !== START_AREA).length;
  if (extra >= areasAllowed(delivered)) return [];
  return AREAS.filter((a) => !opened.has(a.id));
}

/** 次の地区を開けられるようになる件数（全部開いた・今開けられるなら null） */
export function nextAreaAt(opened: ReadonlySet<AreaId>, delivered: number): number | null {
  const extra = [...opened].filter((a) => a !== START_AREA).length;
  if (opened.size >= AREAS.length) return null;
  if (extra < areasAllowed(delivered)) return null;
  return AREA_AT[extra] ?? null;
}

/** 前からの保存（地区の無かった版）: 届けた件数の分だけ、近い順（AREAS の並び）に開いていることにする */
export function areasFromJSON(v: unknown, delivered: number): AreaId[] {
  const ids = new Set(AREAS.map((a) => a.id));
  if (Array.isArray(v)) {
    const out = v.filter((x): x is AreaId => typeof x === "string" && ids.has(x as AreaId));
    return [...new Set<AreaId>([START_AREA, ...out])];
  }
  return AREAS.slice(0, 1 + areasAllowed(delivered)).map((a) => a.id);
}

/** 配達アプリの注文の間隔に掛ける倍率: はじめ（1 地区）1.5 倍、全部開くと 1 倍【初期値】 */
export const feedGapFactor = (openCount: number) => 1 + (0.5 * (AREAS.length - Math.min(AREAS.length, openCount))) / (AREAS.length - 1);

/** はじめの 3 件は近い注文だけ（受け取り・届け先の距離の範囲 m）【初期値】 */
export const FIRST_ORDERS = 3;
export const FIRST_PICKUP: [number, number] = [0, 400];
export const FIRST_DROP: [number, number] = [300, 900];
