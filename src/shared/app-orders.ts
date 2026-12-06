// 出前アプリごとの注文（アプリの奪い合いの草案 19 章。2026-12-04 のユーザーの決定「A で進める」）:
// 配達アプリに届くのは、所属・独立した自分のアプリの注文だけ。注文ごとに、届け先の丁目での自分のアプリの取り分（直近 BALANCE.turfDays 日の件数。
// economy.ts の Territory.mine）から、自分のアプリの注文になるかを決める。取り分の多い丁目（商圏）ほど注文が来やすく、
// ほかのアプリの商圏では来にくい。個人（どのアプリにも入っていない）の時は今までどおり全部が届く。
// DOM・Three.js に依存しない純粋な関数（後でサーバーでも同じ計算をするため。配達の草案 7.1）。分岐に sin・pow などは通さない。

import { hash } from "./world/hash.ts";

/**
 * 割合の決め方【初期値】:
 * - 届け先の丁目の取り分が、自分のアプリの丁目のならしと同じなら base。ならしの 2 倍なら base × (1 + lift)、0 なら base × (1 − lift)
 * - floor より下げない。1 より上げない
 * - 直近 BALANCE.turfDays 日に件数の無い丁目（どのアプリの物でもない）は empty
 * - gap: アプリに入っている間、注文の届く間隔に掛ける倍率（自分のアプリの分だけが残るので、候補を多めに作る。base の逆数ほど）
 */
export const APP_ORDERS = { base: 0.7, lift: 0.6, floor: 0.3, empty: 0.7, gap: 0.7 } as const;

/** 届け先の丁目の注文が、自分のアプリの注文になる割合（share はその丁目の取り分。NaN・null は件数の無い丁目。avg はならし） */
export function appOrderChance(share: number | null, avg: number): number {
  if (share === null || Number.isNaN(share)) return APP_ORDERS.empty;
  const r = avg > 0 ? share / avg : 1;
  const p = APP_ORDERS.base * (1 + APP_ORDERS.lift * (r - 1));
  return Math.max(APP_ORDERS.floor, Math.min(1, p));
}

/** 注文の番号 no の注文が、自分のアプリの注文か（同じ番号・種なら同じ） */
export function isMyAppOrder(share: number | null, avg: number, seed: number, no: number): boolean {
  return (hash(seed, no, 0xa990) % 1000) / 1000 < appOrderChance(share, avg);
}

/** 注文の多さの目安（アプリの画面の札。割合を 3 段に分ける）: 多い・ふつう・少ない */
export function appOrderLevel(share: number | null, avg: number): "many" | "normal" | "few" {
  const p = appOrderChance(share, avg);
  return p >= 0.85 ? "many" : p <= 0.5 ? "few" : "normal";
}
