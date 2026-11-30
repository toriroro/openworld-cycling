// 長距離の取り合い（業態の草案 4 章、B-1）: 便の申し込みを業者で取り合う。申し込みは世界に 1 日 HAUL.offers 件。
// 荷主は入札から 1 社を選ぶ（運賃の割合・信頼・定時の率・空いたトラック）。大口の申し込み（荷 HAUL.bigTons トン以上）は、
// 信頼と定時の率が高い業者にしか来ない。NPC の便は日ごとにまとめて進める（行き先の地理は持たず、片道 HAUL.nominalMin 分とみなす）。
// プレイヤーを特に狙う規則は置かない（経営と縄張り争いの草案 R4）。DOM に依存しない純粋な関数。
// 乱数はハッシュで、分岐に関わる計算は加減乗除と floor・min・max だけ（モック 4.2）。
// economy.ts との循環を避けるため、economy.ts からは型だけを読み、数値は HaulCtx で受け取る。

import type { Company, EconomyState, Fleet, TruckKind } from "./economy.ts";
import type { Temper } from "./rivals.ts";
import { hash, hashString, hashUnit } from "./world/hash.ts";
import { L } from "./i18n.ts";

/** 荷主（架空）と荷 */
export const SHIPPERS: [string, string][] = [
  ["あかしあ製菓", "菓子"],
  ["ポプラ乳業", "乳製品"],
  ["つばめ精機", "機械の部品"],
  ["雪原ファーム", "野菜"],
  ["みずなら木材", "建材"],
  ["くるみ書房", "本・雑誌"],
  ["北斗冷凍食品", "冷凍食品"],
  ["はるにれ薬品", "医薬品"],
  ["ひばり印刷", "印刷物"],
  ["こまどり衣料", "衣料"],
  ["いしかり水産加工", "水産加工品"],
  ["やまぶどう酒造", "酒"],
];
/** 荷の量（トン）の候補。運賃は 2 トンを 1 倍として 0.5 + 0.25 × 量 倍（配達の草案 22.6 の 51）【初期値】 */
export const TONS = [0.5, 1, 1.5, 2, 2, 3, 3, 5, 8];
export const tonsFactor = (tons: number) => 0.5 + 0.25 * tons;
/** 運賃 (円/分。1 往復の分数に掛ける。2 トン分の荷の時。試算の道具から上書きできる。業態の草案 B-4）、積み・降ろし（分） */
export const FREIGHT_RATE = { perMin: 180 };
export const LOAD_MIN = 20;

/** 取り合いの数値【初期値】（試算で直す。試算の道具から上書きできる） */
export const HAUL = {
  /** 世界の 1 日の申し込みの数 */
  offers: 3,
  /** NPC の便の片道（分・km）。行き先の地理は持たない */
  nominalMin: 65,
  nominalKm: 40,
  /** 入札の点: 信頼 × 定時の率 × (1 + bidWeight × (1 − 運賃の割合)) × 空いたトラックがあれば idleBonus × 荷主の好み（0.95〜1.05） */
  bidWeight: 2,
  /** 入札の点の信頼の効き（信頼 → 1 + trustWeight × (信頼 − 1)。1 で信頼そのまま。業態の草案 B-4） */
  trustWeight: 0.5,
  idleBonus: 1.1,
  /** 記録が無い時の定時の率 */
  ontime0: 0.95,
  /** 大口: 荷の量、要る信頼・定時の率・直近 1 か月の便の数 */
  bigTons: 5,
  bigTrust: 1.1,
  bigOntime: 0.9,
  bigTrips: 10,
  /** NPC の便の遅れの割合と、遅れた時の運賃の割合 */
  late: 0.06,
  latePay: 0.7,
  /** 信頼: 期限内 +、遅れ −（プレイヤーの便と同じ） */
  trustOnTime: 0.001,
  trustLate: -0.005,
  /** 長距離が得意の NPC が申し込みに手を挙げる確率（ほかは気質の確率。業態の草案 B-3） */
  longWant: 0.9,
  /** NPC が便を始める資金の余裕（トラックを買った後に残す額） */
  npcBuffer: 300_000,
  /** 空いたトラックをこの日数抱えたら 1 台売る（半値） */
  sellIdleDays: 14,
};
/** プレイヤーが選べる入札の運賃の割合 */
export const BID_RATIOS = [1, 0.95, 0.9];

/** 気質ごとの入札: 申し込みに手を挙げる確率と、運賃の割合【初期値】 */
export const HAUL_TEMPER: Record<Temper, { p: number; ratio: number }> = {
  attack: { p: 0.6, ratio: 0.95 },
  defend: { p: 0.3, ratio: 1 },
  cheap: { p: 0.6, ratio: 0.9 },
  steady: { p: 0.4, ratio: 1 },
};

/** NPC の便（日ごとにまとめて進める） */
export interface Haul {
  /** 申し込みの id（k<日>-<番号>） */
  id: string;
  shipper: string;
  cargo: string;
  loads: number;
  tons: number;
  /** 1 便の運賃（入札の割合を掛けた後） */
  rate: number;
  truck: TruckKind;
  trucks: number;
  /** 荷が出る最初と最後の日 */
  from: number;
  until: number;
}

/** 便の 1 日の記録（NPC。定時の率と順位の運賃に使う） */
export interface HaulDay {
  day: number;
  sales: number;
  trips: number;
  late: number;
}

/** 取った申し込み（世界の 2 日残す） */
export interface Award {
  id: string;
  day: number;
  /** 取った業者の id */
  co: string;
  /** プレイヤーが入札して負けた */
  lost?: boolean;
}

/** economy.ts から渡す数値（循環を避けるため） */
export interface HaulCtx {
  /** NPC が便を持てる数（得意と大きさ。lines.ts の lineCap）。プレイヤーは 0 */
  max: (c: Company) => number;
  /** NPC の得意（lines.ts の focusOf） */
  focus: (c: Company) => string;
  /** 入札の運賃の割合（気質の値 base から、負けると下げた値。lines.ts の bidRatioOf） */
  ratio: (c: Company, base: number) => number;
  /** 売らずに持っておく空いたトラックの数（長距離が得意の NPC は 1） */
  spare: (c: Company) => number;
  /** 荷を積めるいちばん小さいトラックの段 */
  truckFor: (tons: number) => TruckKind;
  /** トラックの値段・1 日の費用・燃料 (円/km) */
  spec: (v: TruckKind) => { price: number; daily: number; fuel: number };
  wage: number;
  month: number;
  /** 世界の 1 日 (ms) */
  dayMs: number;
}

/** 申し込みの、行き先に依らない分（荷主・荷・便数・量・運賃の揺れ）。freight.ts の申し込みと同じ値 */
export interface OfferBase {
  id: string;
  i: number;
  shipper: string;
  cargo: string;
  loads: number;
  tons: number;
  /** 運賃の揺れ（0〜1） */
  u: number;
  big: boolean;
}

export function offerBase(seed: number, day: number, i: number): OfferBase {
  const [shipper, cargo] = SHIPPERS[hash(seed ^ 0xf50, day, i) % SHIPPERS.length];
  const loads = 1 + Math.floor(hashUnit(seed ^ 0xf4e, day, i, 1) * 3);
  const tons = TONS[hash(seed ^ 0xf51, day, i) % TONS.length];
  return { id: `k${day}-${i}`, i, shipper, cargo, loads, tons, u: hashUnit(seed ^ 0xf4e, day, i, 2), big: tons >= HAUL.bigTons };
}

/** 1 便の運賃（片道 min 分の時） */
export const rateOf = (b: { tons: number; u: number }, min: number) => Math.round((FREIGHT_RATE.perMin * (2 * min + 2 * LOAD_MIN) * tonsFactor(b.tons) * (0.85 + 0.3 * b.u)) / 100) * 100;
/** 1 日 loads 便を運ぶのに要るトラックの数（片道 min 分） */
export const trucksFor = (loads: number, min: number, dayMs: number) => Math.ceil((loads * (2 * min + 2 * LOAD_MIN) * 60_000) / dayMs - 1e-9);

const TRUCKS: TruckKind[] = ["truck", "t3", "t10"];

/** 業者のトラックのうち、便に付けていない台数（NPC） */
export function idleTrucks(c: Company, v: TruckKind): number {
  const used = (c.hauls ?? []).filter((h) => h.truck === v).reduce((a, h) => a + h.trucks, 0);
  return Math.max(0, (c.fleet?.[v] ?? 0) - used);
}

/** 定時の率と便の数（直近 1 か月。rows は日ごとの便と遅れ） */
export function ontimeOf(rows: { day: number; trips: number; late: number }[], day: number, month: number): { rate: number; trips: number } {
  let trips = 0;
  let late = 0;
  for (const r of rows) {
    if (r.day > day || r.day <= day - month) continue;
    trips += r.trips;
    late += r.late;
  }
  return { rate: trips ? (trips - late) / trips : HAUL.ontime0, trips };
}

/** 大口の申し込みに入札できるか（できなければ理由） */
export function bigCheck(trust: number, ot: { rate: number; trips: number }): string | null {
  if (trust >= HAUL.bigTrust && ot.trips >= HAUL.bigTrips && ot.rate >= HAUL.bigOntime) return null;
  return L(
    `大口は信頼 ${HAUL.bigTrust.toFixed(2)} 以上・直近 1 か月に ${HAUL.bigTrips} 便以上・定時 ${Math.round(HAUL.bigOntime * 100)}% 以上（今 信頼 ${trust.toFixed(2)}・${ot.trips} 便・定時 ${Math.round(ot.rate * 100)}%）`,
    `Large jobs need trust ${HAUL.bigTrust.toFixed(2)}+, ${HAUL.bigTrips}+ trips in the last month, ${Math.round(HAUL.bigOntime * 100)}%+ on time (now: trust ${trust.toFixed(2)}, ${ot.trips} trips, ${Math.round(ot.rate * 100)}% on time)`,
  );
}

export interface Bid {
  id: string;
  name: string;
  ratio: number;
  score: number;
}

/** 入札の点（荷主の好みは申し込みと業者のハッシュ） */
export function bidScore(seed: number, offerId: string, co: string, trust: number, ontime: number, ratio: number, idle: boolean): number {
  const like = 0.95 + 0.1 * hashUnit(seed ^ 0xb1d, hashString(offerId), hashString(co));
  return (1 + HAUL.trustWeight * (trust - 1)) * ontime * (1 + HAUL.bidWeight * (1 - ratio)) * (idle ? HAUL.idleBonus : 1) * like;
}

/** NPC が 1 日に手を挙げる申し込みの番号（1 日に 1 件まで） */
const pickOf = (seed: number, c: Company, day: number) => hash(seed ^ 0xb1e, hashString(c.id), day) % HAUL.offers;

/** NPC の入札（点の高い順。同じ点は id の順）。気質・便の数・資金・大口の条件で手を挙げる */
export function npcBids(s: EconomyState, day: number, b: OfferBase, ctx: HaulCtx, temperOf: (c: Company) => Temper): Bid[] {
  const out: Bid[] = [];
  const v = ctx.truckFor(b.tons);
  const price = ctx.spec(v).price;
  const need = trucksFor(b.loads, HAUL.nominalMin, ctx.dayMs);
  for (const c of s.companies) {
    if (c.closed !== null || c.player || !c.depots.length) continue;
    if ((c.hauls ?? []).length >= ctx.max(c) || pickOf(s.seed, c, day) !== b.i) continue;
    const rule = HAUL_TEMPER[temperOf(c)];
    if (hashUnit(s.seed ^ 0xb1f, hashString(c.id), day) >= (ctx.focus(c) === "long" ? HAUL.longWant : rule.p)) continue;
    const ratio = ctx.ratio(c, rule.ratio);
    const idle = idleTrucks(c, v);
    if (c.cash < Math.max(0, need - idle) * price + HAUL.npcBuffer) continue;
    const ot = ontimeOf(c.hauled ?? [], day, ctx.month);
    if (b.big && bigCheck(c.trust, ot)) continue;
    out.push({ id: c.id, name: c.name, ratio, score: bidScore(s.seed, b.id, c.id, c.trust, ot.rate, ratio, idle >= need) });
  }
  return out.sort((x, y) => y.score - x.score || (x.id < y.id ? -1 : 1));
}

/** NPC が申し込みを取る: 便を作り、足りないトラックを買う（荷は次の日から世界の 1 か月） */
export function npcTake(c: Company, day: number, b: OfferBase, ratio: number, ctx: HaulCtx): Haul {
  const v = ctx.truckFor(b.tons);
  const need = trucksFor(b.loads, HAUL.nominalMin, ctx.dayMs);
  const buy = Math.max(0, need - idleTrucks(c, v));
  c.cash -= buy * ctx.spec(v).price;
  if (buy > 0) c.fleet = { ...(c.fleet ?? {}), [v]: (c.fleet?.[v] ?? 0) + buy } as Fleet;
  const h: Haul = { id: b.id, shipper: b.shipper, cargo: b.cargo, loads: b.loads, tons: b.tons, rate: Math.round((rateOf(b, HAUL.nominalMin) * ratio) / 100) * 100, truck: v, trucks: need, from: day + 1, until: day + ctx.month };
  c.hauls = [...(c.hauls ?? []), h];
  c.idle = 0;
  return h;
}

/**
 * NPC の便の 1 日: 荷を運んで運賃が入る（まれに遅れる）。燃料・トラック・運転手を払う。
 * 終わった便を外し、空いたトラックを HAUL.sellIdleDays 日抱えたら 1 台売る。この日の差し引き（円）を返す
 */
export function haulDay(seed: number, c: Company, day: number, ctx: HaulCtx): number {
  let sales = 0;
  let cost = 0;
  let trips = 0;
  let late = 0;
  for (const h of c.hauls ?? []) {
    if (day < h.from || day > h.until) continue;
    const fuel = ctx.spec(h.truck).fuel;
    for (let n = 0; n < h.loads; n++) {
      const isLate = hashUnit(seed ^ 0xb20, hashString(h.id), day, n) < HAUL.late;
      sales += Math.round(h.rate * (isLate ? HAUL.latePay : 1));
      cost += Math.round(fuel * HAUL.nominalKm * 2);
      trips++;
      if (isLate) late++;
      c.trust = Math.min(1.5, Math.max(0.5, c.trust + (isLate ? HAUL.trustLate : HAUL.trustOnTime)));
    }
    cost += h.trucks * ctx.wage;
  }
  // トラックは空いていても毎日の費用がかかる
  for (const v of TRUCKS) cost += (c.fleet?.[v] ?? 0) * ctx.spec(v).daily;
  c.hauls = (c.hauls ?? []).filter((h) => h.until > day);
  if (!c.hauls.length) delete c.hauls;
  // 長距離が得意の NPC は空いた 2 トンを 1 台持っておく（入札の点が上がる）
  const keep = ctx.spare(c);
  const idle = TRUCKS.find((v) => idleTrucks(c, v) > (v === "truck" ? keep : 0));
  c.idle = idle ? (c.idle ?? 0) + 1 : 0;
  if (idle && (c.idle ?? 0) >= HAUL.sellIdleDays) {
    const fl: Fleet = { ...(c.fleet ?? {}), [idle]: (c.fleet?.[idle] ?? 0) - 1 };
    if (!fl[idle]) delete fl[idle];
    c.fleet = fl;
    c.cash += Math.round(ctx.spec(idle).price / 2);
    c.idle = 0;
  }
  if (!c.idle) delete c.idle;
  if (trips || sales) c.hauled = [...(c.hauled ?? []).filter((r) => r.day > day - ctx.month), { day, sales, trips, late }];
  else if (c.hauled) c.hauled = c.hauled.filter((r) => r.day > day - ctx.month);
  if (c.hauled && !c.hauled.length) delete c.hauled;
  return sales - cost;
}

/** 取った申し込みを記録する（世界の 2 日残す） */
export function pushAward(s: EconomyState, a: Award) {
  if (!a.lost) delete a.lost;
  s.awarded = [...(s.awarded ?? []).filter((x) => x.day > a.day - 2 && x.id !== a.id), a];
}

/** その日の申し込みの取り手（無ければ undefined） */
export const awardOf = (s: EconomyState, id: string) => (s.awarded ?? []).find((x) => x.id === id);
