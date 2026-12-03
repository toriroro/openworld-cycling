// 配達の地区（配達の草案 36.7、【要判断】77〜80 → 推奨どおり）: 配達の範囲を 6 つの地区に分け、はじめは大通だけで注文が来る。
// 届けた件数が決まった数になるたびに地区を 1 つ開けられるようになり、その地区の名所（無ければ喫茶店）に寄ると開く。
// 純粋な関数（DOM・Three.js なし。後でサーバーでも同じ計算をするため）。

import { type AddressPoint, gridIndex } from "./world/address.ts";

/** 札幌の 6 地区と、はまなす島の 6 地区（島の草案 5 章） */
export type AreaId = "odori" | "eki" | "hokudai" | "susukino" | "east" | "west" | "center" | "arcade" | "port" | "hill" | "forest" | "cape";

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

/** 地区を開けられるようになる届けた件数【初期値】（6 件で 1 つ目、8 件で 2 つ目…）。1 つ目は開放の草案の配達圏の段（UNLOCK_AT.areas）と同じ。2026-12-02 に [1, 3, 6, 10, 15] から改めた */
export const AREA_AT = [6, 8, 11, 15, 20] as const;
/** 地区を開いた時の手当（円、地区ごとに 1 回）【初期値】 */
export const AREA_BONUS = 1000;
/** 寄ったことにする距離 (m): 喫茶店は止まる所から。名所は landmarks.ts の着いた判定を使う */
export const CAFE_REACH = 40;
/** 寄ったことにする速さの上限 (m/s)。通り過ぎるだけでは開かない */
export const VISIT_SPEED = 2;

/** 今いくつの地区を（はじめの地区のほかに）開けてよいか */
export const areasAllowed = (delivered: number) => AREA_AT.filter((n) => delivered >= n).length;

/** 世界ごとの地区の決め事（札幌・はまなす島） */
export interface AreaRules {
  areas: readonly AreaDef[];
  start: AreaId;
  areaOf(p: AddressPoint): AreaId;
}

export const SAPPORO_AREA_RULES: AreaRules = { areas: AREAS, start: START_AREA, areaOf };

/** 開けられる地区（届けた件数が足りていれば、まだ開いていない地区のどれでも。足りなければ無い） */
export function openableAreas(opened: ReadonlySet<AreaId>, delivered: number, rules: AreaRules = SAPPORO_AREA_RULES): AreaDef[] {
  const extra = [...opened].filter((a) => a !== rules.start).length;
  if (extra >= areasAllowed(delivered)) return [];
  return rules.areas.filter((a) => !opened.has(a.id));
}

/**
 * 届けた件数で自動で開く地区（地区の開放の草案。2026-12-02 ユーザーの指定「配達をこなすと行けるようになる」）。
 * 開けてよい数に足りない分を、決め事の並び（rules.areas）の順に、まだ開いていない地区から返す。寄る所に寄るのは手当をもらうためだけになった
 */
export function autoOpenAreas(opened: ReadonlySet<AreaId>, delivered: number, rules: AreaRules = SAPPORO_AREA_RULES): AreaDef[] {
  const extra = [...opened].filter((a) => a !== rules.start).length;
  const n = areasAllowed(delivered) - extra;
  return n > 0 ? rules.areas.filter((a) => !opened.has(a.id)).slice(0, n) : [];
}

/** 次に開く地区（全部開いていれば null） */
export function nextArea(opened: ReadonlySet<AreaId>, rules: AreaRules = SAPPORO_AREA_RULES): AreaDef | null {
  return rules.areas.find((a) => !opened.has(a.id)) ?? null;
}

/** 次の地区を開けられるようになる件数（全部開いた・今開けられるなら null） */
export function nextAreaAt(opened: ReadonlySet<AreaId>, delivered: number, rules: AreaRules = SAPPORO_AREA_RULES): number | null {
  const extra = [...opened].filter((a) => a !== rules.start).length;
  if (opened.size >= rules.areas.length) return null;
  if (extra < areasAllowed(delivered)) return null;
  return AREA_AT[extra] ?? null;
}

/** 前からの保存（地区の無かった版）: 届けた件数の分だけ、近い順（areas の並び）に開いていることにする */
export function areasFromJSON(v: unknown, delivered: number, rules: AreaRules = SAPPORO_AREA_RULES): AreaId[] {
  const ids = new Set(rules.areas.map((a) => a.id));
  if (Array.isArray(v)) {
    const out = v.filter((x): x is AreaId => typeof x === "string" && ids.has(x as AreaId));
    return [...new Set<AreaId>([rules.start, ...out])];
  }
  return rules.areas.slice(0, 1 + areasAllowed(delivered)).map((a) => a.id);
}

/**
 * サイクリングで走れる地区（App Store の草案 6.6。2026-12-02 ユーザーの指定「メインモードで開放したエリアだけサイクリングできる」）:
 * デリバリーライバルズの保存で開いた地区に、届けた件数でもう開いてよい地区（配達でまだ見張りが開けていない分）を足したもの。並びは rules.areas の順
 */
export function cyclingAreas(v: unknown, delivered: number, rules: AreaRules = SAPPORO_AREA_RULES): AreaId[] {
  const open = new Set(areasFromJSON(v, delivered, rules));
  for (const a of autoOpenAreas(open, delivered, rules)) open.add(a.id);
  return rules.areas.filter((a) => open.has(a.id)).map((a) => a.id);
}

/**
 * 配達の丁目に数える住所か（届け先・地区の決め方に使う）。範囲の長方形の縁から margin m より内で、
 * gridOnly（札幌）なら碁盤の丁目（条のある住所）だけ。碁盤でない川向こうの住所（豊平など）は範囲の外（島の草案 15.17）
 */
export function deliveryAddress(p: AddressPoint, box: { x0: number; z0: number; x1: number; z1: number }, gridOnly: boolean, margin: number): boolean {
  if (gridOnly && p.jo === undefined) return false;
  return p.x > box.x0 + margin && p.x < box.x1 - margin && p.z > box.z0 + margin && p.z < box.z1 - margin;
}

/** 配達アプリの注文の間隔に掛ける倍率: はじめ（1 地区）1.5 倍、全部開くと 1 倍【初期値】 */
export const feedGapFactor = (openCount: number, total: number = AREAS.length) => 1 + (0.5 * (total - Math.min(total, openCount))) / (total - 1);

// ---- はまなす島（島の草案 5 章・14 章） ----

/** 島の 6 地区。寄る所は島の名所（scripts/island/landmarks.ts の識別子） */
export const ISLAND_AREAS: readonly AreaDef[] = [
  { id: "center", name: "中心", stop: null, stopName: "" },
  { id: "arcade", name: "商店街", stop: { landmark: "isl-gate" }, stopName: "すずらん横丁の門" },
  { id: "port", name: "港", stop: { landmark: "isl-harbor" }, stopName: "浜風れんが倉庫" },
  { id: "hill", name: "丘", stop: { landmark: "isl-lookout" }, stopName: "潮見ヶ丘展望台" },
  { id: "forest", name: "森", stop: { landmark: "isl-shrine" }, stopName: "浜梨神社" },
  { id: "cape", name: "岬", stop: { landmark: "isl-lighthouse" }, stopName: "凪ヶ岬灯台" },
];

/**
 * 島の丁目・番地の地区【初期値】。碁盤（北・東が正）: 北4条〜南4条・西4〜東4丁目が中心、その外は向きで
 * 東 → 商店街、西 → 丘、北 → 森、南 → 港（東西と南北の数の大きい方。同じなら東西）。
 * 碁盤の外は町名で: 港町・南町 → 港、緑ヶ丘・西町 → 丘、北山町 → 森、岬町・東町 → 岬
 */
export function islandAreaOf(p: AddressPoint): AreaId {
  const g = gridIndex(p);
  if (!g) {
    if (p.name.startsWith("港町") || p.name.startsWith("南町") || p.name.startsWith("なぎさ町")) return "port";
    if (p.name.startsWith("緑ヶ丘") || p.name.startsWith("西町")) return "hill";
    if (p.name.startsWith("北山町")) return "forest";
    if (p.name.startsWith("岬町") || p.name.startsWith("東町")) return "cape";
    return "center";
  }
  const an = g.n < 0 ? -g.n : g.n;
  const ae = g.e < 0 ? -g.e : g.e;
  if (an <= 4 && ae <= 4) return "center";
  if (ae >= an) return g.e > 0 ? "arcade" : "hill";
  return g.n > 0 ? "forest" : "port";
}

export const ISLAND_AREA_RULES: AreaRules = { areas: ISLAND_AREAS, start: "center", areaOf: islandAreaOf };

/**
 * 慣れるまでの注文の距離（2026-12-01 ユーザーの指定）: はじめは近くで終わる注文で配達の流れをつかみ、
 * 届けた件数に合わせて受け取り・届け先の距離を段々に伸ばす。報酬は距離で決まる（orderReward）ので、距離と一緒に上がる。
 * until 件未満の間その段を使う。最後の段を過ぎたら、ふつうの範囲（PICKUP_RANGE・DROP_RANGE）【初期値】
 */
export const ORDER_RAMP: readonly { until: number; pickup: [number, number]; drop: [number, number] }[] = [
  { until: 3, pickup: [0, 300], drop: [200, 600] },
  { until: 6, pickup: [0, 450], drop: [300, 900] },
  { until: 10, pickup: [100, 600], drop: [400, 1300] },
];
/** 慣れるまでの段が終わる件数（車の大きい荷などは、ここから混ぜる） */
export const RAMP_END = ORDER_RAMP[ORDER_RAMP.length - 1].until;
/** はじめの段（scripts/order-spot-check.mjs が、作れない所が無いかを確かめる） */
export const FIRST_ORDERS = ORDER_RAMP[0].until;
export const FIRST_PICKUP = ORDER_RAMP[0].pickup;
export const FIRST_DROP = ORDER_RAMP[0].drop;

/**
 * 届けた件数 delivered の時に試す距離の範囲を、狭い順に返す。今の段で作れない所（店・丁目が範囲に無い）では、次の段で作り直せるように、
 * 今の段から後の段を全部並べ、最後に空の範囲（ふつうの範囲）を付ける。段を過ぎていれば空の範囲だけ
 */
export function orderRanges(delivered: number): { pickupRange?: [number, number]; dropRange?: [number, number] }[] {
  const i = ORDER_RAMP.findIndex((r) => delivered < r.until);
  if (i < 0) return [{}];
  return [...ORDER_RAMP.slice(i).map((r) => ({ pickupRange: r.pickup, dropRange: r.drop })), {}];
}
