// 配達アプリの注文の取り合い（2026-12-03 のユーザーの指定）: 一覧に出た注文の一部は、受けないでいると
// ほかの配達員（NPC。オンラインになったら他のプレイヤーも）が先に受けて一覧から消える。
// 取られる分だけ注文の届く間隔を縮め、一覧に残す最低の件数を決めて、受けられる注文が足りなくならないようにする。
// DOM に依存しない純粋な関数。乱数は注文の番号のハッシュ、分岐に関わる計算は加減乗除だけ（モック 4.2）。

import { hash } from "./world/hash.ts";

/** 取り合いの数値【初期値】（試して直す） */
export const ORDER_RACE = {
  /** 一覧に出た注文のうち、ほかの配達員に取られる割合 */
  share: 0.35,
  /** 取られるのは、載っている長さのこの割合より後（出てすぐには取られない） */
  from: 0.25,
  /** 取られない注文がこの件数以下なら、取られない（一覧が空にならないように） */
  keep: 3,
  /** 届けた件数がこれ未満の間は取られない（慣れるまで） */
  after: 5,
  /** 取られた注文を「ほかの配達員が受けた」と見せておく長さ (s) */
  showS: 2,
} as const;

/** 番号 no と種 k のハッシュを 0〜1 未満に */
const unit = (no: number, k: number) => (hash(k, no) % 10000) / 10000;

/**
 * この注文がほかの配達員に取られる時刻 (s)。取られないなら null。
 * at・until は一覧に載った時刻と消える時刻。share は取られる割合（0 で取り合い無し）
 */
export function raceTakeAt(no: number, at: number, until: number, share: number = ORDER_RACE.share): number | null {
  if (share <= 0 || unit(no, 0x7ace) >= share) return null;
  const f = ORDER_RACE.from + (1 - ORDER_RACE.from) * unit(no, 0x7acf);
  return at + f * (until - at);
}

/**
 * 取られる分を補う、注文の届く間隔の倍率（1 より小さい）。
 * 取られた注文は、載っている長さの平均 (from + 1) / 2 しか見えないので、見える長さの減り = share × (1 − from) / 2 を、届く数で補う
 */
export const raceGapFactor = (share: number = ORDER_RACE.share) => 1 - (share * (1 - ORDER_RACE.from)) / 2;

/** 取り合いの割合: 届けた件数が少ない間は 0 */
export const raceShare = (delivered: number) => (delivered < ORDER_RACE.after ? 0 : ORDER_RACE.share);
