// 実績（島の草案 6 章、I5 a）: 島で「慣れる」「実績を作る」ための、取った・取っていないの一覧。
// マイページの段の道筋（配達の草案 36.9）とは別。判定は今ある記録から決める純粋な関数（後でサーバーでも同じ判定をするため）。
// 文言は事実だけ（何をしたら取れるか）。DOM・Three.js に依存しない。
// 題と条件の文は今の言語で作る（L。判定と id は言語に関わらない）。

import { L } from "./i18n.ts";

export type AchievementGroup = "delivered" | "speed" | "town" | "landmark" | "regular" | "stage" | "territory" | "mainland";

export interface Achievement {
  id: string;
  group: AchievementGroup;
  title: string;
  /** 取る条件 */
  detail: string;
  done: boolean;
  /** 進み具合（数で数える物だけ） */
  now?: number;
  goal?: number;
}

export interface AchievementInput {
  delivered: number;
  /** 期限の半分以内で届けた件数 */
  fast: number;
  /** 遅れ 0 で 5 件以上届けた日の数 */
  perfectDays: number;
  /** 届けたことのある丁目・番地の数と、配達の範囲の丁目・番地の数 */
  places: { done: number; total: number };
  /** 寄った名所の数と全部の数 */
  landmarks: { done: number; total: number };
  /** 常連になった店の数 */
  regulars: number;
  carrier: boolean;
  ownCar: boolean;
  /** 開業した（自分の業者がある） */
  opened: boolean;
  /** 自分の業者が中堅以上 */
  mid: boolean;
  /** 自分の業者がシェア 1 位の地区の数と、地区の数 */
  areasTop: { top: number; total: number };
}

/** 遅れ 0 の日に数える届けた件数の下限【初期値】 */
export const PERFECT_DAY_MIN = 5;
/** 町を覚えた: 届けたことのある丁目・番地の割合【初期値】 */
const TOWN_STEPS = [25, 50, 75, 100] as const;
/** 届けた数【初期値】 */
const DELIVERED_STEPS = [1, 10, 50, 100, 500] as const;
/** 常連の店の数【初期値】 */
const REGULAR_STEPS = [1, 5, 10] as const;

/** 実績の一覧（並びは画面に出す順） */
export function achievements(i: AchievementInput): Achievement[] {
  const out: Achievement[] = [];
  for (const n of DELIVERED_STEPS)
    out.push({ id: `delivered-${n}`, group: "delivered", title: n === 1 ? L("はじめての配達", "First delivery") : L(`${n} 件届けた`, `${n} deliveries`), detail: L(`通算 ${n} 件届ける`, `Deliver ${n} ${n === 1 ? "order" : "orders"} in total`), done: i.delivered >= n, now: Math.min(i.delivered, n), goal: n });
  out.push({ id: "fast-1", group: "speed", title: L("期限の半分で届けた", "Half-time delivery"), detail: L("期限の半分の時間で届ける", "Deliver within half the time limit"), done: i.fast >= 1 });
  out.push({ id: "perfect-day", group: "speed", title: L("遅れ 0 の 1 日", "A day with no delays"), detail: L(`1 日に ${PERFECT_DAY_MIN} 件以上、遅れ 0 で届ける`, `Deliver ${PERFECT_DAY_MIN}+ orders in a day, none late`), done: i.perfectDays >= 1 });
  // 割合は整数で比べる（done·100 ≥ 割合·total）
  for (const p of TOWN_STEPS) {
    const need = Math.ceil((p * i.places.total) / 100);
    out.push({ id: `town-${p}`, group: "town", title: L(`町の ${p}% に届けた`, `Delivered to ${p}% of town`), detail: L(`届けたことのある丁目・番地が島の ${p}%`, `Deliver to ${p}% of the island's blocks`), done: i.places.total > 0 && i.places.done * 100 >= p * i.places.total, now: Math.min(i.places.done, need), goal: need });
  }
  out.push({ id: "landmarks-all", group: "landmark", title: L("名所をすべて回った", "Every landmark"), detail: L(`名所 ${i.landmarks.total} か所すべてに寄る`, `Visit all ${i.landmarks.total} landmarks`), done: i.landmarks.total > 0 && i.landmarks.done >= i.landmarks.total, now: i.landmarks.done, goal: i.landmarks.total });
  for (const n of REGULAR_STEPS) out.push({ id: `regular-${n}`, group: "regular", title: L(`常連の店 ${n} 軒`, n === 1 ? "1 regular shop" : `${n} regular shops`), detail: L(`常連の店を ${n} 軒にする`, n === 1 ? "Become a regular at 1 shop" : `Become a regular at ${n} shops`), done: i.regulars >= n, now: Math.min(i.regulars, n), goal: n });
  out.push({ id: "stage-carrier", group: "stage", title: L("リアキャリア", "Rear rack"), detail: L("リアキャリアを付ける", "Fit a rear rack"), done: i.carrier });
  out.push({ id: "stage-car", group: "stage", title: L("自分の車", "Your own car"), detail: L("中古の軽自動車を買う", "Buy a used kei car"), done: i.ownCar });
  out.push({ id: "stage-open", group: "stage", title: L("開業", "Open for business"), detail: L("自分の業者を開く", "Start your own company"), done: i.opened });
  out.push({ id: "stage-mid", group: "stage", title: L("中堅", "Mid-size"), detail: L("自分の業者を中堅にする", "Grow your company to mid-size"), done: i.mid });
  out.push({ id: "territory-1", group: "territory", title: L("地区で 1 位", "No. 1 in a district"), detail: L("1 つの地区で配達のシェア 1 位", "Top delivery share in 1 district"), done: i.areasTop.top >= 1 });
  out.push({ id: "territory-all", group: "territory", title: L("全地区で 1 位", "No. 1 everywhere"), detail: L(`${i.areasTop.total} 地区すべてで配達のシェア 1 位`, `Top delivery share in all ${i.areasTop.total} districts`), done: i.areasTop.total > 0 && i.areasTop.top >= i.areasTop.total, now: i.areasTop.top, goal: i.areasTop.total });
  out.push({ id: "mainland", group: "mainland", title: L("本土へ渡れる", "Mainland open"), detail: L("全地区でシェア 1 位になると、本土へ渡れるようになる（本土は準備中）", "Top share in every district opens the mainland (coming soon)"), done: mainlandOpen(i) });
  return out;
}

/** 本土へ渡れるか（I4 a: 島の全地区でシェア 1 位） */
export const mainlandOpen = (i: Pick<AchievementInput, "areasTop">) => i.areasTop.total > 0 && i.areasTop.top >= i.areasTop.total;

/** 遅れ 0 の日を数える: その日に届けた件数と期限内の件数から、その日が遅れ 0 の日になったか */
export const isPerfectDay = (day: { delivered: number; onTime: number }) => day.delivered >= PERFECT_DAY_MIN && day.onTime === day.delivered;

/** 期限の半分以内か（整数の秒で比べる） */
export const isFast = (elapsed: number, limit: number) => elapsed * 2 <= limit;
