// 今日の目当て（App Store の草案 3.1 の 2）: 1 回遊ぶ単位（10〜20 分）の目当てを 3 つ。世界の日が変わると入れ替わる。
// 済むと少しの手当（1 つにつき DAILY_BONUS 円、1 日 1 回）。純粋な関数（後でサーバーでも同じ計算をするため）。
// 選び方は世界の日の数だけで決める（乱数・三角関数を使わない）。

import { L, yen } from "./i18n.ts";

export type DailyKind = "deliver" | "onTime" | "earn" | "newPlace";
export const DAILY_KINDS: readonly DailyKind[] = ["deliver", "onTime", "earn", "newPlace"];

/** 目当て 1 つの手当【初期値】 */
export const DAILY_BONUS = 300;

/** その日の数（`Game.dayStats` と同じ形。newPlaces は届けたことの無かった所へ届けた数） */
export interface DailyStats {
  delivered: number;
  earned: number;
  onTime: number;
  newPlaces?: number;
}

export interface DailyGoal {
  kind: DailyKind;
  title: string;
  now: number;
  goal: number;
  unit: "count" | "yen";
  done: boolean;
}

/** 段で目当ての大きさを決める: 0 はじめ（通算 20 件まで）、1 開業の前、2 開業した後 */
export function dailyTier(delivered: number, opened: boolean): 0 | 1 | 2 {
  if (opened) return 2;
  return delivered < 20 ? 0 : 1;
}

const DELIVER = [3, 5, 8] as const;
/** 稼ぎの目当ては件数 × 1 件の見込み（はじめの近い注文は安い）【初期値】 */
const PER_ORDER = [300, 380, 420] as const;
const NEW_PLACE = [1, 2, 3] as const;

/** 世界の日（day）で、4 種から 1 つを外した 3 つ。日ごとに外す物が替わる */
export function dailyKinds(day: number): DailyKind[] {
  const skip = ((Math.floor(day) % 4) + 4) % 4;
  return DAILY_KINDS.filter((_, i) => i !== skip);
}

export function dailyGoals(day: number, tier: 0 | 1 | 2, s: DailyStats): DailyGoal[] {
  return dailyKinds(day).map((kind) => {
    const n = DELIVER[tier];
    switch (kind) {
      case "deliver":
        return { kind, title: L(`${n} 件届ける`, `Deliver ${n}`), now: s.delivered, goal: n, unit: "count", done: s.delivered >= n };
      case "onTime": {
        const g = Math.max(2, n - 1);
        return { kind, title: L(`期限内に ${g} 件`, `${g} on time`), now: s.onTime, goal: g, unit: "count", done: s.onTime >= g };
      }
      case "earn": {
        const g = Math.round((n * PER_ORDER[tier]) / 100) * 100;
        return { kind, title: L(`${yen(g)}稼ぐ`, `Earn ${yen(g)}`), now: s.earned, goal: g, unit: "yen", done: s.earned >= g };
      }
      case "newPlace": {
        const g = NEW_PLACE[tier];
        const now = s.newPlaces ?? 0;
        return { kind, title: L(`初めての届け先 ${g} か所`, `${g} new drop-off${g === 1 ? "" : "s"}`), now, goal: g, unit: "count", done: now >= g };
      }
    }
  });
}

/** 済んだのにまだ手当を払っていない目当て（paid は払った kind の一覧） */
export const unpaidGoals = (goals: readonly DailyGoal[], paid: readonly DailyKind[]): DailyGoal[] => goals.filter((g) => g.done && !paid.includes(g.kind));
