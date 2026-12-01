// NPC 業者の争い方（経営と縄張り争いの草案 3 章、R-2）: 気質ごとに、日の締めで周りを見て手を 1 つ打つ。
// 規則と数値はこの表に集める（足す時は表に 1 行と、rivalStep の中に 1 か所）。DOM に依存しない純粋な関数。
// 乱数はハッシュ（業者・日・番号）で、分岐に関わる計算は加減乗除と sqrt だけ（モック 4.2）。
// 7 日より前の分（閉じていた間の古い分）は呼ばない（economy.ts の frozen と同じ）。

import type { Arena, Company, DayAlloc, EconomyState } from "./economy.ts";
import { L } from "./i18n.ts";
import { pushNews } from "./news.ts";
import { hashString, hashUnit } from "./world/hash.ts";

export type Temper = "attack" | "defend" | "cheap" | "steady";
export const TEMPER_LABELS: Record<Temper, string> = { attack: "攻め", defend: "守り", cheap: "安売り", steady: "堅実" };
const TEMPERS: Temper[] = ["attack", "defend", "cheap", "steady"];

/** 気質ごとの手の確率と値段の動かし方【初期値】。押されている日に 1 つ選ぶ（cut → hire → raid → flyer の順に引く）。下限はプレイヤーの下限（PRICE_MIN 460 円）より下げない（R-4） */
export const TEMPER_RULES: Record<Temper, { cut: number; hire: number; raid: number; flyer: number; invade: number; step: number; floor: number; weakDays: number }> = {
  attack: { cut: 0.3, hire: 0.25, raid: 0.25, flyer: 0.15, invade: 0.08, step: 20, floor: 460, weakDays: 14 },
  defend: { cut: 0.2, hire: 0.45, raid: 0.05, flyer: 0.2, invade: 0, step: 20, floor: 480, weakDays: 21 },
  cheap: { cut: 0.55, hire: 0.2, raid: 0.1, flyer: 0.05, invade: 0.03, step: 40, floor: 460, weakDays: 14 },
  steady: { cut: 0, hire: 0.35, raid: 0.05, flyer: 0.1, invade: 0, step: 20, floor: 500, weakDays: 7 },
};

/** 争いの数値【初期値】（試算で直す。BALANCE と同じく、試算の道具から上書きできる） */
export const RIVAL = {
  /** 地元: 営業所からこの距離（m）の内の丁目 */
  homeM: 600,
  /** 押されている: 地元の取り分が 7 日前のこの割合を下回った */
  press: 0.9,
  /** ゆっくり削られた時も押されているとみなす: longDays 日前のこの割合を下回った（R-4。0 で無し） */
  longDays: 21,
  pressLong: 0.85,
  /** 値段を戻す: 押されなくなってこの日数 */
  calmDays: 7,
  /** 値段を動かしてから次に動かすまでの日数 */
  priceGap: 5,
  /** 値下げしない資金（日の費用の何日分） */
  cutCashDays: 10,
  /** 営業所の周り（m）と、退く取り分（周りの件数のうち自分の割合） */
  depotM: 400,
  weakShare: 0.15,
  /** 最後の営業所は weakDays のこの倍で退き、廃業する（R7） */
  lastFactor: 2,
  /** 営業所を足す費用（NPC）と、空き営業所の費用の割合 */
  depotPrice: 200_000,
  vacantFactor: 0.5,
  /** 空き営業所を残す日数 */
  vacantDays: 7,
  /** 身売り: 廃業までの残りの日数がこれ以下 */
  sellLeft: 7,
  /** 値下げ合戦: 押している相手の近くの値段が、自分の押されている営業所よりこれ以上安ければ、確率によらず値下げする（堅実は除く。0 で無し。R-4） */
  matchGap: 40,
};

/** プレイヤーの手（草案 5 章）の数値【初期値】。NPC のチラシも同じ数値 */
export const HANDS = {
  /** チラシ: 費用、効く日数、範囲（m）、取りやすさの倍率 */
  flyerPrice: 10_000,
  flyerDays: 3,
  flyerM: 600,
  flyerFactor: 1.3,
  /** 地元の評判: 期限内の 1 件の上乗せ、効く日数、丁目ごとの上限（R9 で 5%・7 日・30% → 10%・14 日・50%） */
  famePer: 0.1,
  fameDays: 14,
  fameMax: 0.5,
  /** 地元の強み: 前の日に締めた縄張りで持っていた丁目の取りやすさの倍率（経営と縄張り争いの草案 19.2、R11 a。1 で無し） */
  homeFactor: 1.1,
  /** 営業所を買う: 営業所の費用に足す、移る配達員の日給の日数 */
  buyWageDays: 10,
  /** 買える営業所: 業者が赤字の日がこの日数以上か、営業所の周りの取り分が低い日がこの日数以上 */
  buyWeakDays: 5,
  /** 廃業した業者の配達員のうち、応募に出る割合（7 日に分けて 1 日 1 人まで。3.4） */
  veteranShare: 0.3,
};

/** 営業所の値段（営業所ごとの値段が無ければ業者の値段） */
export const priceOf = (c: Company, depot: string) => c.prices?.[depot] ?? c.price;

/** 値段の表示（営業所ごとに違えば「460〜520 円」） */
export function priceLabel(c: Company): string {
  const ps = c.depots.map((d) => priceOf(c, d));
  if (!ps.length) return L(`${c.price} 円`, `¥${c.price}`);
  const lo = Math.min(...ps);
  const hi = Math.max(...ps);
  return lo === hi ? L(`${lo} 円`, `¥${lo}`) : L(`${lo}〜${hi} 円`, `¥${lo}–${hi}`);
}

/** 業者の気質（無い業者は id から決める。前の保存の業者も同じ気質になる） */
export function temperOf(c: Company): Temper {
  return c.temper ?? TEMPERS[Math.floor(hashUnit(0x7e3, hashString(c.id)) * 4)];
}

/** 新しい業者の気質: 始めの大手 2 社は攻めと守り。ほかは番号から */
export function newTemper(serial: number): Temper {
  if (serial === 0) return "attack";
  if (serial === 1) return "defend";
  return TEMPERS[Math.floor(hashUnit(0x7e4, serial) * 4)];
}

const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);

/** 丁目ごとに、業者の運んだ件数（業者の id → 件数）を足す範囲を求める */
function shareIn(a: DayAlloc, chomes: number[], id: string): { own: number; all: number; by: Map<string, number> } {
  const K = a.ids.length;
  const k = a.ids.indexOf(id);
  let own = 0;
  let all = 0;
  const by = new Map<string, number>();
  for (const c of chomes)
    for (let j = 0; j < K; j++) {
      const v = a.served[c * K + j];
      if (v <= 0) continue;
      all += v;
      if (j === k) own += v;
      else by.set(a.ids[j], (by.get(a.ids[j]) ?? 0) + v);
    }
  return { own, all, by };
}

/** 空き営業所（倒れた業者の跡。3.4）の丁目か */
export const isVacant = (s: EconomyState, chome: string, day: number) => (s.vacant ?? []).some((v) => v.chome === chome && v.until >= day);

/** 廃業した業者の営業所を空き営業所にする */
export function leaveVacant(s: EconomyState, c: Company, day: number) {
  const list = (s.vacant ?? []).filter((v) => v.until >= day && !c.depots.includes(v.chome));
  for (const d of c.depots) list.push({ chome: d, until: day + RIVAL.vacantDays, from: c.name });
  s.vacant = list;
}

export interface RivalCtx {
  /** 営業所を置ける丁目か（ほかの業者の営業所からの間など。economy.ts の pickDepot と同じ） */
  depotOk: (c: Company, chome: string) => boolean;
  /** 営業所の上限 */
  depotMax: (c: Company) => number;
  /** 廃業までの日数（BALANCE.closeDays） */
  closeDays: number;
  /** RIVAL.longDays 日前の割り振り（無ければ null。ゆっくり削られたかを見る） */
  pastLong?: DayAlloc | null;
}

/**
 * 日の締めの後に、NPC 業者ごとに手を 1 つまで打つ。a は今日の割り振り、past は 7 日前の割り振り（無ければ null）。
 * プレイヤーの業者には手を打たせない（プレイヤーが決める）。プレイヤーを特に狙う規則は置かない（R4）
 */
export function rivalStep(arena: Arena, s: EconomyState, a: DayAlloc, past: DayAlloc | null, day: number, ctx: RivalCtx) {
  const live = s.companies.filter((c) => c.closed === null);
  const byId = new Map(live.map((c) => [c.id, c]));
  const at = (n: string) => arena.chomes[arena.index.get(n) ?? -1];
  const mineIds = new Set([s.player.company ?? ""]);
  const near = (center: { x: number; z: number }[], m: number) => {
    const out: number[] = [];
    arena.chomes.forEach((ch, i) => {
      for (const p of center) if (d2(p, ch) <= m * m) return void out.push(i);
    });
    return out;
  };
  for (const c of live) {
    if (c.player || a.ids.indexOf(c.id) < 0) continue;
    const t = temperOf(c);
    const rule = TEMPER_RULES[t];
    const u = (salt: number) => hashUnit(s.seed ^ 0x51a, hashString(c.id), day, salt);
    const pts = c.depots.map(at).filter(Boolean);
    if (!pts.length) continue;
    const daily = (c.staff * 7000 + c.depots.length * 4000) | 0;

    // 退く: 営業所の周りの取り分が低い日が続いたら、その営業所を閉じる。最後の 1 つなら廃業（R7）
    const weak = (c.weak ??= {});
    for (const d of [...c.depots]) {
      const p = at(d);
      if (!p) continue;
      const sh = shareIn(a, near([p], RIVAL.depotM), c.id);
      if (sh.all > 0 && sh.own / sh.all < RIVAL.weakShare) weak[d] = (weak[d] ?? 0) + 1;
      else delete weak[d];
    }
    for (const k of Object.keys(weak)) if (!c.depots.includes(k)) delete weak[k];
    const worst = c.depots.reduce<string | null>((w, d) => ((weak[d] ?? 0) > (w ? (weak[w] ?? 0) : -1) ? d : w), null);
    if (worst && c.depots.length > 1 && (weak[worst] ?? 0) >= rule.weakDays) {
      c.depots = c.depots.filter((d) => d !== worst);
      delete weak[worst];
      if (c.prices) delete c.prices[worst];
      c.staff = Math.max(1, c.staff - Math.max(1, Math.round(c.staff / (c.depots.length + 1) / 2)));
      pushNews(s, { day, kind: "retreat", co: c.id, chomes: [worst], text: `${c.name}が${worst}の営業所を閉じた（周りの取り分 ${Math.round(RIVAL.weakShare * 100)}% 未満が ${rule.weakDays} 日）` });
      continue;
    }
    if (worst && c.depots.length === 1 && (weak[worst] ?? 0) >= rule.weakDays * RIVAL.lastFactor) {
      c.reason = `営業所の周りの取り分 ${Math.round(RIVAL.weakShare * 100)}% 未満が ${rule.weakDays * RIVAL.lastFactor} 日`;
      continue;
    }

    // 身売り: 廃業が近ければ、営業所 1 か所を近くの業者に売る（買う業者の資金から、配達員の半分も移る）
    if ((c.negDays >= ctx.closeDays - RIVAL.sellLeft || c.lowDays >= ctx.closeDays - RIVAL.sellLeft) && c.depots.length) {
      const d = c.depots[c.depots.length - 1];
      const p = at(d)!;
      const buyer = live
        .filter((o) => o !== c && !o.player && o.cash > RIVAL.depotPrice * 2 && o.depots.length < ctx.depotMax(o))
        .sort((x, y) => Math.min(...x.depots.map((n) => d2(at(n) ?? p, p))) - Math.min(...y.depots.map((n) => d2(at(n) ?? p, p))) || (x.id < y.id ? -1 : 1))[0];
      if (buyer) {
        const move = Math.max(1, Math.floor(c.staff / 2));
        c.depots = c.depots.filter((x) => x !== d);
        buyer.depots = [...buyer.depots, d];
        if (c.prices) delete c.prices[d];
        buyer.cash -= RIVAL.depotPrice;
        c.cash += RIVAL.depotPrice;
        c.staff = Math.max(0, c.staff - move);
        buyer.staff += move;
        pushNews(s, { day, kind: "sold", co: buyer.id, chomes: [d], text: `${c.name}が${d}の営業所を${buyer.name}に売った（配達員 ${move} 人も移る）` });
        if (!c.depots.length) c.reason = "営業所をすべて売った";
        continue;
      }
    }

    // 押されているか: 地元の取り分が 7 日前より下がった（または 21 日前からゆっくり削られた）。相手は取り分を増やした業者
    const home = near(pts, RIVAL.homeM);
    const now = shareIn(a, home, c.id);
    let rival: Company | null = null;
    let ref: DayAlloc | null = null;
    for (const [pa, press] of [
      [past, RIVAL.press],
      [ctx.pastLong ?? null, RIVAL.pressLong],
    ] as [DayAlloc | null, number][]) {
      if (rival || !pa || now.all <= 0 || press <= 0) continue;
      const was = shareIn(pa, home, c.id);
      if (was.all > 0 && now.own / now.all < press * (was.own / was.all)) {
        let best = 0;
        for (const [id, v] of now.by) {
          const g = v / now.all - (was.by.get(id) ?? 0) / was.all;
          const o = byId.get(id);
          if (o && g > best) {
            best = g;
            rival = o;
            ref = pa;
          }
        }
      }
    }
    if (!rival) {
      c.calm = (c.calm ?? 0) + 1;
      // 値段を戻す（値下げした営業所を 20 円ずつ。前の保存の、業者の値段ごと下げた分も）
      const low = c.depots.filter((d) => priceOf(c, d) < c.price);
      const base = c.basePrice ?? c.price;
      if ((low.length || c.price < base) && c.calm >= RIVAL.calmDays && day - (c.priced ?? -1e9) >= RIVAL.priceGap && u(9) < 0.5) {
        if (c.price < base) {
          const p0 = c.price;
          c.price = Math.min(base, c.price + 20);
          pushNews(s, { day, kind: "price", co: c.id, text: `${c.name}が値段を戻した（${p0} → ${c.price} 円）` });
        } else {
          const prices = (c.prices ??= {});
          const p0 = priceOf(c, low[0]);
          for (const d of low) {
            prices[d] = Math.min(c.price, priceOf(c, d) + 20);
            if (prices[d] >= c.price) delete prices[d];
          }
          pushNews(s, { day, kind: "price", co: c.id, chomes: low, text: `${c.name}が${low[0]}${low.length > 1 ? `ほか ${low.length - 1} か所` : ""}の値段を戻した（${p0} → ${priceOf(c, low[0])} 円）` });
        }
        c.priced = day;
        c.calm = RIVAL.calmDays - 3;
        continue;
      }
      // 攻め込む: 近くに弱っている業者がいれば、その地元の近くへ出る
      if (rule.invade > 0 && u(5) < rule.invade && c.cash > RIVAL.depotPrice * 4 && c.depots.length < ctx.depotMax(c)) {
        const prey = live.filter((o) => o !== c && (o.cash < 0 || o.profit < 0) && o.depots.length).sort((x, y) => x.cash - y.cash || (x.id < y.id ? -1 : 1))[0];
        if (prey) {
          const pp = prey.depots.map(at).filter(Boolean);
          const spot = pickNear(arena, pp, (n) => ctx.depotOk(c, n), 300, 900);
          if (spot) {
            openAt(s, c, spot, day);
            pushNews(s, { day, kind: "invade", co: c.id, chomes: [spot], mine: mineIds.has(prey.id), text: `${c.name}が${prey.name}の地元の${spot}に営業所（${prey.name}は赤字）` });
            continue;
          }
        }
      }
      continue;
    }
    c.calm = 0;
    const mine = mineIds.has(rival.id);
    const r = u(1);
    // 押されている営業所: 周りの取り分が 7 日前からいちばん下がった所（値下げ・チラシはそこだけ。5.1）
    let hit = c.depots[0];
    if (ref && c.depots.length > 1) {
      let drop = -Infinity;
      for (const d of c.depots) {
        const p = at(d);
        if (!p) continue;
        const ring = near([p], RIVAL.homeM);
        const n1 = shareIn(a, ring, c.id);
        const n0 = shareIn(ref, ring, c.id);
        const g = (n0.all > 0 ? n0.own / n0.all : 0) - (n1.all > 0 ? n1.own / n1.all : 0);
        if (g > drop) {
          drop = g;
          hit = d;
        }
      }
    }
    // 値下げ（相手が近くでずっと安ければ、確率によらず合わせに行く）
    const hp = at(hit);
    const rivalPrice = hp && rival.depots.length ? priceOf(rival, rival.depots.reduce((b, d) => (d2(at(d) ?? hp, hp) < d2(at(b) ?? hp, hp) ? d : b))) : priceOf(c, hit);
    const match = RIVAL.matchGap > 0 && t !== "steady" && priceOf(c, hit) - rivalPrice >= RIVAL.matchGap;
    if (r < rule.cut || match) {
      const p0 = priceOf(c, hit);
      if (p0 - rule.step >= rule.floor && c.cash > daily * RIVAL.cutCashDays && day - (c.priced ?? -1e9) >= RIVAL.priceGap) {
        (c.prices ??= {})[hit] = p0 - rule.step;
        c.priced = day;
        pushNews(s, { day, kind: "price", co: c.id, mine, chomes: [hit], text: `${c.name}が${hit}の営業所で値下げ（${p0} → ${p0 - rule.step} 円。${rival.name}に押されて）` });
      }
      continue;
    }
    // 人を足す
    if (r < rule.cut + rule.hire) {
      if (c.profit > 0 || t === "attack") {
        const n = t === "defend" ? 2 : 1;
        c.staff += n;
        pushNews(s, { day, kind: "hire", co: c.id, mine, text: `${c.name}が配達員を ${n} 人足した（${rival.name}に押されて、${c.staff} 人）` });
      }
      continue;
    }
    // 寄せて出店: 相手が多く運んでいる丁目の近くへ
    if (r < rule.cut + rule.hire + rule.raid && c.cash > RIVAL.depotPrice * 3 && c.depots.length < ctx.depotMax(c)) {
      const k = a.ids.indexOf(rival.id);
      const K = a.ids.length;
      let spot: string | null = null;
      let bv = 0;
      arena.chomes.forEach((ch, i) => {
        const v = a.served[i * K + k];
        if (v > bv && pts.every((p) => d2(p, ch) >= 800 * 800) && ctx.depotOk(c, ch.name)) {
          bv = v;
          spot = ch.name;
        }
      });
      if (spot) {
        openAt(s, c, spot, day);
        pushNews(s, { day, kind: "raid", co: c.id, chomes: [spot], mine, text: `${c.name}が${rival.name}の多く運ぶ${spot}に営業所` });
      }
      continue;
    }
    // チラシ（押されている営業所に。同じ営業所に同時に 1 つ）
    if (r < rule.cut + rule.hire + rule.raid + rule.flyer && c.cash > daily * RIVAL.cutCashDays && !(c.flyers ?? []).some((f) => f.depot === hit && f.until >= day)) {
      c.cash -= HANDS.flyerPrice;
      c.flyers = [...(c.flyers ?? []).filter((f) => f.until >= day), { depot: hit, from: day + 1, until: day + HANDS.flyerDays }];
      pushNews(s, { day, kind: "flyer", co: c.id, mine, chomes: [hit], text: `${c.name}が${hit}の周りにチラシ（${HANDS.flyerDays} 日。${rival.name}に押されて）` });
    }
  }
  // 空き営業所の期限
  if (s.vacant) s.vacant = s.vacant.filter((v) => v.until >= day && !live.some((c) => c.depots.includes(v.chome)));
}

/** 営業所を開く（空き営業所なら安い） */
function openAt(s: EconomyState, c: Company, chome: string, day: number) {
  c.cash -= isVacant(s, chome, day) ? RIVAL.depotPrice * RIVAL.vacantFactor : RIVAL.depotPrice;
  c.depots = [...c.depots, chome];
  if (s.vacant) s.vacant = s.vacant.filter((v) => v.chome !== chome);
}

/** pts の近く（min〜max m）で、置ける丁目のうち注文の多い所 */
function pickNear(arena: Arena, pts: { x: number; z: number }[], ok: (n: string) => boolean, min: number, max: number): string | null {
  let best: string | null = null;
  let bs = -1;
  for (const ch of arena.chomes) {
    let dmin = Infinity;
    for (const p of pts) dmin = Math.min(dmin, d2(p, ch));
    if (dmin < min * min || dmin > max * max || !ok(ch.name)) continue;
    if (ch.base > bs) {
      bs = ch.base;
      best = ch.name;
    }
  }
  return best;
}
