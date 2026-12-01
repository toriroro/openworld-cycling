// 順位に並べる NPC の個人配達員（配達の草案 46 章）。業者に入らずに一人で配達している人を、英字の ID で並べる。
// 一人用の間の賑やかしで、縄張り（丁目の件数）・注文の割り振りには入れない。数は世界の種と日から決まる（サーバーでも同じ物が出る）。
// D6 では、個人で配達しているプレイヤーもここに ID で並ぶ（59 の決め直し）。

import type { Entity } from "./economy.ts";
import { MONTH, WEEK } from "./economy.ts";
import { hashUnit } from "./world/hash.ts";

/** 架空の ID（ローマ字の名・言葉と数字。実在の人・業者・商標に寄せない） */
export const SOLO_IDS = ["kaito_88", "minori.k", "yuzu_ride", "haruto07", "sora_bento", "pedal_nao", "riku_hakobu", "mei_m", "takumi_3", "hinata_go", "kotone_r", "shun_cargo"] as const;

/** ID の頭に付ける印（業者の id と分ける） */
export const SOLO_PREFIX = "solo:";

/** 1 人の 1 日の稼ぎ (円)。来ない日は 0。join より前の日も 0 */
export function soloDay(seed: number, i: number, day: number): number {
  const join = Math.floor(-60 + 80 * hashUnit(seed ^ 0x5011, i));
  if (day < join) return 0;
  // 来る日の割合 45〜90%、来た日の稼ぎ 1,500〜10,500 円（日ごとに ±40%）
  const come = 0.45 + 0.45 * hashUnit(seed ^ 0x5012, i);
  if (hashUnit(seed ^ 0x5013, i, day) >= come) return 0;
  const base = 1500 + 9000 * hashUnit(seed ^ 0x5014, i);
  return Math.round((base * (0.6 + 0.8 * hashUnit(seed ^ 0x5015, i, day))) / 10) * 10;
}

/** end の日までの直近 1 週・1 か月の売上で、NPC の個人配達員を順位の行にする。1 か月に 1 日も来ていない人は出さない */
export function soloRiders(seed: number, end: number): Entity[] {
  const out: Entity[] = [];
  SOLO_IDS.forEach((name, i) => {
    let week = 0;
    let month = 0;
    for (let d = end - MONTH + 1; d <= end; d++) {
      const y = soloDay(seed, i, d);
      month += y;
      if (d > end - WEEK) week += y;
    }
    if (month <= 0) return;
    out.push({
      id: SOLO_PREFIX + name,
      name,
      color: "#9aa3ad",
      kind: "player",
      staff: 0,
      salesWeek: week,
      salesMonth: month,
      byLine: { town: { week, month }, island: { week: 0, month: 0 }, long: { week: 0, month: 0 } },
      line: "town",
      chomes: 0,
      area: 0,
    });
  });
  return out;
}
