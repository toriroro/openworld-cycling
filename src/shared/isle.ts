// 島内の運輸（業態の草案 3 章、B-2）: 地区ごとの荷主（店の仕入れ・会社・施設）から、別の地区への大きめの荷。
// 世界の 1 日に荷主ごとの荷の数が決まり、運輸に車を回している業者で取り合う（町の配達とは別の場。商圏は持たない）。
// 取り分は、運輸に回した車の数 × 信頼 × 荷主への近さ × 取引の深さ（取引先）で分ける。運べる数を超えた分はあふれる。
// 同じ荷主の荷を続けて運ぶと取引が深まり（取引先）、遅れると浅くなる。運ばないと少しずつ浅くなる。
// DOM に依存しない純粋な関数。乱数はハッシュで、分岐に関わる計算は加減乗除と sqrt・min・max だけ（モック 4.2）。
// economy.ts との循環を避けるため、economy.ts からは型だけを読み、数値は IsleCtx で受け取る。

import type { Arena, Company, EconomyState } from "./economy.ts";
import { lang, tr } from "./i18n.ts";
import type { Temper } from "./rivals.ts";
import { hash, hashString, hashUnit } from "./world/hash.ts";

/** 運輸に回せる車 */
export type IsleCar = "kei" | "van";
export const ISLE_CARS: IsleCar[] = ["van", "kei"];

/** 島内の運輸の数値【初期値】（試算で直す。試算の道具から上書きできる） */
export const ISLE = {
  /** 地区ごとの荷主の数と、荷主の 1 日の荷の数（min + span × 揺れ） */
  shippers: 3,
  loadsMin: 6,
  loadsSpan: 8,
  /** 1 件の運賃 = base + perKm × 届け先の地区までの km（配達アプリの大きい荷と同じ形） */
  base: 1200,
  perKm: 400,
  /** 車 1 台の 1 日に運べる荷の数 */
  perCar: { kei: 14, van: 20 } as Record<IsleCar, number>,
  /** 近さ: 1 / (1 + 営業所からの距離 / nearM) */
  nearM: 1000,
  /** 取引の深さの効き（取りやすさ × (1 + tieBonus × 深さ)）と、取引先とみなす深さ */
  tieBonus: 1,
  tieAt: 0.5,
  /** 取引の深まり = tieGain × 運んだ割合 × (1 − lateHit × 遅れの割合)。運ばない日は tieDecay 浅くなる */
  tieGain: 0.03,
  lateHit: 4,
  tieDecay: 0.02,
  /** 遅れの割合（運べる数を超えた分は荷主がほかへ回すか流れるので、遅れには数えない） */
  late: 0.05,
  /** 自分で運んだ 1 件の取引の深まり */
  ownTie: 0.03,
  /** NPC: 車を足す資金の余裕と 1 日の確率（総合の NPC）。運輸が得意の NPC は運べる数を超えた日が fullDays 続くと足す（業態の草案 B-3） */
  npcBuffer: 300_000,
  npcBuy: 0.1,
  fullDays: 2,
};

/** 気質ごとの NPC の運輸の車の足しやすさ（ISLE.npcBuy に掛ける）【初期値】 */
export const ISLE_TEMPER: Record<Temper, number> = { attack: 1.5, defend: 0.5, cheap: 1, steady: 1 };

/** 荷主の業種（架空の名前に使う） */
const TRADES = ["青果の卸", "建材店", "役場の出張所", "病院", "ホームセンター", "酒の卸", "印刷所", "製パン所", "クリーニング工場", "家具店", "水産の卸", "薬の卸"];

/** 荷主の名前を画面に出す形にする（英語なら「業種 (地区)」。保存・比べるのは日本語の name のまま） */
export function shipperLabel(name: string): string {
  if (lang() !== "en") return name;
  const t = TRADES.find((x) => name.endsWith(`の${x}`));
  if (!t) return tr(name);
  return `${tr(t)} (${tr(name.slice(0, name.length - t.length - 1))})`;
}

export interface IsleShipper {
  /** 地区の id と番号（<地区>-<番号>） */
  id: string;
  name: string;
  zone: string;
  /** 荷主のいる丁目と位置 */
  chome: string;
  x: number;
  z: number;
  /** 1 日の荷の数と 1 件の運賃 (円) */
  loads: number;
  rate: number;
}

/** 業者の運輸の 1 日の記録（直近 1 か月） */
export interface IsleDay {
  day: number;
  sales: number;
  loads: number;
  late: number;
}

/** economy.ts から渡す数値（循環を避けるため） */
export interface IsleCtx {
  month: number;
  wage: number;
  /** 車の値段と 1 日の費用 */
  spec: (v: IsleCar) => { price: number; daily: number };
  /** NPC の運輸の車の上限（得意と大きさ。lines.ts の lineCap） */
  npcMax: (c: Company) => number;
  /** NPC の得意（lines.ts の focusOf） */
  focus: (c: Company) => string;
  temperOf: (c: Company) => Temper;
  /** プレイヤーの業者の、運転手に回せる配達員の数（便のトラックの運転手を除く） */
  freeCrew: (c: Company) => number;
}

const cache = new WeakMap<Arena, IsleShipper[]>();

/** 場の荷主（地区ごとに ISLE.shippers 社。丁目の数が足りない地区は少ない）。場ごとに 1 度だけ作る */
export function isleShippers(arena: Arena, seed: number): IsleShipper[] {
  const got = cache.get(arena);
  if (got) return got;
  const zones = new Map<string, number[]>();
  arena.chomes.forEach((_, i) => {
    const z = arena.zone[i];
    zones.set(z, [...(zones.get(z) ?? []), i]);
  });
  // 地区の中心（丁目の平均）
  const center = new Map<string, { x: number; z: number }>();
  for (const [z, list] of zones) center.set(z, { x: list.reduce((a, i) => a + arena.chomes[i].x, 0) / list.length, z: list.reduce((a, i) => a + arena.chomes[i].z, 0) / list.length });
  const out: IsleShipper[] = [];
  const ids = [...zones.keys()].sort();
  if (ids.length < 2) {
    cache.set(arena, out);
    return out;
  }
  for (const z of ids) {
    const list = [...zones.get(z)!].sort((a, b) => arena.chomes[b].base - arena.chomes[a].base || a - b);
    // 注文の多い丁目の上半分から選ぶ（同じ丁目に 2 社置かない）
    const pool = list.slice(0, Math.max(1, Math.ceil(list.length / 2)));
    const used = new Set<number>();
    for (let k = 0; k < ISLE.shippers && used.size < pool.length; k++) {
      let i = pool[hash(seed ^ 0x15e, hashString(z), k) % pool.length];
      for (let t = 0; used.has(i) && t < pool.length; t++) i = pool[(pool.indexOf(i) + 1) % pool.length];
      used.add(i);
      const ch = arena.chomes[i];
      // 届け先はほかの地区の中心（平均の km で運賃を決める）
      let km = 0;
      for (const o of ids) if (o !== z) km += Math.sqrt((center.get(o)!.x - ch.x) * (center.get(o)!.x - ch.x) + (center.get(o)!.z - ch.z) * (center.get(o)!.z - ch.z)) / 1000;
      km /= ids.length - 1;
      const trade = TRADES[hash(seed ^ 0x15f, hashString(z), k) % TRADES.length];
      out.push({
        id: `${z}-${k}`,
        name: `${arena.zoneName(z)}の${trade}`,
        zone: z,
        chome: ch.name,
        x: ch.x,
        z: ch.z,
        loads: ISLE.loadsMin + Math.floor(ISLE.loadsSpan * hashUnit(seed ^ 0x160, hashString(z), k)),
        rate: Math.round((ISLE.base + ISLE.perKm * km) / 10) * 10,
      });
    }
  }
  // 同じ名前（同じ地区に同じ業種）は番号を付けて分ける
  const seen = new Map<string, number>();
  for (const s of out) {
    const n = (seen.get(s.name) ?? 0) + 1;
    seen.set(s.name, n);
    if (n > 1) s.name = `${s.name}（${n}）`;
  }
  cache.set(arena, out);
  return out;
}

/** 運輸に回している車の数 */
export const isleCarsOf = (c: Company) => (c.isleCars?.kei ?? 0) + (c.isleCars?.van ?? 0);
/** 運輸の 1 日に運べる荷の数（プレイヤーは運転手に回せる配達員の数まで） */
export function isleCap(c: Company, ctx: IsleCtx): number {
  let n = 0;
  let drivers = c.player ? ctx.freeCrew(c) : Infinity;
  for (const v of ISLE_CARS) {
    // プレイヤーは持っている車（自分で乗る 1 台を除く）まで。NPC は車の数をそのまま持つ
    const own = c.player ? (c.fleet?.[v] ?? 0) - (c.drive === v && !c.mine?.includes(v) ? 1 : 0) : Infinity;
    const k = Math.max(0, Math.min(c.isleCars?.[v] ?? 0, own, drivers));
    drivers -= k;
    n += k * ISLE.perCar[v];
  }
  return n;
}

const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);

/** 荷主への近さ（いちばん近い営業所から） */
function nearOf(arena: Arena, c: Company, sh: IsleShipper): number {
  let best = Infinity;
  for (const d of c.depots) {
    const i = arena.index.get(d);
    if (i !== undefined) best = Math.min(best, d2(arena.chomes[i], sh));
  }
  return best === Infinity ? 0 : 1 / (1 + Math.sqrt(best) / ISLE.nearM);
}

export interface IsleAlloc {
  /** 業者の id → その日の運輸の売上・運んだ数・遅れ（期待値）・費用（NPC の車と運転手。プレイヤーは収支の費用に入っている） */
  by: Map<string, { sales: number; loads: number; late: number; cost: number }>;
  /** 荷主の id → 業者の id → 運んだ数 */
  served: Map<string, Map<string, number>>;
  /** 荷の数の合計とあふれた数 */
  total: number;
  lost: number;
  /** 運べる数を超えた業者の id */
  full: Set<string>;
}

/** その日の取り分を求める（業者の形は変えない） */
export function isleAllocate(arena: Arena, s: EconomyState, ctx: IsleCtx): IsleAlloc {
  const ships = isleShippers(arena, s.seed);
  const live = s.companies.filter((c) => c.closed === null && isleCarsOf(c) > 0 && c.depots.length);
  const by = new Map<string, { sales: number; loads: number; late: number; cost: number }>();
  const served = new Map<string, Map<string, number>>();
  let total = 0;
  let lost = 0;
  // 1 回目: 取りやすさの比で分ける。2 回目: 運べる数を超えた業者を縮める（あふれた分は流れる）
  const want = new Map<string, Map<string, number>>();
  const sum = new Map<string, number>();
  for (const sh of ships) {
    total += sh.loads;
    const w = live.map((c) => isleCarsOf(c) * c.trust * nearOf(arena, c, sh) * (1 + ISLE.tieBonus * (c.ties?.[sh.id] ?? 0)));
    const all = w.reduce((a, x) => a + x, 0);
    const m = new Map<string, number>();
    if (all > 0)
      live.forEach((c, k) => {
        if (w[k] <= 0) return;
        const n = (sh.loads * w[k]) / all;
        m.set(c.id, n);
        sum.set(c.id, (sum.get(c.id) ?? 0) + n);
      });
    want.set(sh.id, m);
  }
  const scale = new Map<string, number>();
  const full = new Set<string>();
  for (const c of live) {
    const cap = isleCap(c, ctx);
    const n = sum.get(c.id) ?? 0;
    scale.set(c.id, n > cap ? cap / n : 1);
    if (n > cap) full.add(c.id);
  }
  for (const sh of ships) {
    const m = new Map<string, number>();
    let got = 0;
    for (const [id, n] of want.get(sh.id)!) {
      const v = n * scale.get(id)!;
      m.set(id, v);
      got += v;
      const b = by.get(id) ?? { sales: 0, loads: 0, late: 0, cost: 0 };
      b.loads += v;
      b.sales += v * sh.rate;
      by.set(id, b);
    }
    lost += sh.loads - got;
    served.set(sh.id, m);
  }
  for (const c of live) {
    const b = by.get(c.id) ?? { sales: 0, loads: 0, late: 0, cost: 0 };
    b.late = b.loads * ISLE.late;
    if (!c.player) for (const v of ISLE_CARS) b.cost += (c.isleCars?.[v] ?? 0) * (ctx.spec(v).daily + ctx.wage);
    by.set(c.id, b);
  }
  return { by, served, total, lost, full };
}

/**
 * 日の締めの運輸（stepDay から）: 取り分を求めて、取引の深さと記録を更新する。frozen でなければ NPC が車を足す。
 * 業者の id → その日の差し引き（売上 − NPC の費用）を返す（資金にはここで入れない）
 */
export function isleDay(arena: Arena, s: EconomyState, day: number, ctx: IsleCtx, frozen: boolean): Map<string, { sales: number; cost: number }> {
  const a = isleAllocate(arena, s, ctx);
  const ships = isleShippers(arena, s.seed);
  const out = new Map<string, { sales: number; cost: number }>();
  for (const c of s.companies) {
    if (c.closed !== null) continue;
    const b = a.by.get(c.id);
    // 取引の深さ: 運んだ割合で深まり、遅れの割合で浅くなる。運ばない荷主とは少しずつ浅くなる
    if (b || c.ties) {
      const ties = { ...(c.ties ?? {}) };
      const lateShare = b && b.loads > 0 ? b.late / b.loads : 0;
      // 場に無い荷主（前の場の分）は外す
      for (const k of Object.keys(ties)) if (!ships.some((sh) => sh.id === k)) delete ties[k];
      for (const sh of ships) {
        const n = a.served.get(sh.id)?.get(c.id) ?? 0;
        const t0 = ties[sh.id] ?? 0;
        const t1 = n > 0 ? t0 + ((ISLE.tieGain * n) / sh.loads) * (1 - ISLE.lateHit * lateShare) : t0 - ISLE.tieDecay;
        const t = Math.round(Math.min(1, Math.max(0, t1)) * 1000) / 1000;
        if (t > 0) ties[sh.id] = t;
        else delete ties[sh.id];
      }
      if (Object.keys(ties).length) c.ties = ties;
      else delete c.ties;
    }
    if (b) {
      out.set(c.id, { sales: Math.round(b.sales), cost: Math.round(b.cost) });
      if (b.loads > 0) c.isled = [...(c.isled ?? []).filter((r) => r.day > day - ctx.month), { day, sales: Math.round(b.sales), loads: Math.round(b.loads * 10) / 10, late: Math.round(b.late * 10) / 10 }];
    }
    if (c.isled) {
      c.isled = c.isled.filter((r) => r.day > day - ctx.month);
      if (!c.isled.length) delete c.isled;
    }
    // 運べる数を超えた日の続き（運輸が得意の NPC が車を足す）
    if (!c.player) {
      if (a.full.has(c.id)) c.isleFull = (c.isleFull ?? 0) + 1;
      else delete c.isleFull;
    }
  }
  if (!frozen) npcCars(s, day, ctx);
  return out;
}

/**
 * NPC が運輸の車（軽バン）を足す。上限は得意と大きさ（ctx.npcMax）。運輸が得意の NPC は、車が無いか運べる数を超えた日が続いたら足す。
 * 総合の NPC は利益が出ていれば確率で足す。プレイヤーを特に狙う規則は無い
 */
function npcCars(s: EconomyState, day: number, ctx: IsleCtx) {
  const price = ctx.spec("van").price;
  for (const c of s.companies) {
    if (c.closed !== null || c.player || !c.depots.length) continue;
    const max = ctx.npcMax(c);
    // 上限が下がった（人が減った）時は 1 台手放す（半値）
    if (isleCarsOf(c) > max) {
      const v: IsleCar = (c.isleCars?.kei ?? 0) > 0 ? "kei" : "van";
      c.isleCars = { ...c.isleCars, [v]: (c.isleCars?.[v] ?? 0) - 1 };
      c.cash += Math.round(ctx.spec(v).price / 2);
      if (!isleCarsOf(c)) delete c.isleCars;
      continue;
    }
    if (isleCarsOf(c) >= max || c.cash < price + ISLE.npcBuffer) continue;
    if (ctx.focus(c) === "island") {
      if (isleCarsOf(c) > 0 && (c.isleFull ?? 0) < ISLE.fullDays) continue;
    } else if (c.profit <= 0 || hashUnit(s.seed ^ 0x161, hashString(c.id), day) >= ISLE.npcBuy * ISLE_TEMPER[ctx.temperOf(c)]) continue;
    delete c.isleFull;
    c.cash -= price;
    c.isleCars = { ...(c.isleCars ?? {}), van: (c.isleCars?.van ?? 0) + 1 };
  }
}

/** 取引先（深さが ISLE.tieAt 以上の荷主）の数 */
export const tiesOf = (c: Company) => Object.values(c.ties ?? {}).filter((t) => t >= ISLE.tieAt).length;

/** 自分で運んだ運輸の荷（配達アプリの大きい荷）の受け取りに近い荷主（同じ地区の中でいちばん近い。無ければ場でいちばん近い） */
export function shipperNear(arena: Arena, seed: number, p: { x: number; z: number }, zone?: string): IsleShipper | null {
  const ships = isleShippers(arena, seed);
  const pool = zone ? ships.filter((s) => s.zone === zone) : [];
  let best: IsleShipper | null = null;
  let bd = Infinity;
  for (const s of pool.length ? pool : ships) {
    const d = d2(s, p);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}
