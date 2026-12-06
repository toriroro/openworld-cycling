// 順位に並べる NPC の個人配達員（配達の草案 46 章）。業者に入らずに一人で配達している人を、英字の ID で並べる。
// 一人用の間の賑やかしで、縄張り（丁目の件数）・注文の割り振りには入れない。数は世界の種と日から決まる（サーバーでも同じ物が出る）。
// D6 では、個人で配達しているプレイヤーもここに ID で並ぶ（59 の決め直し）。

import type { Company, Crew, EconomyState, Entity } from "./economy.ts";
import { MONTH, partCheck, partSeat, WEEK } from "./economy.ts";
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

/** end の日までの直近 1 週・1 か月の売上で、NPC の個人配達員を順位の行にする。1 か月に 1 日も来ていない人と、雇われている人（hired の id）は出さない */
export function soloRiders(seed: number, end: number, hired: ReadonlySet<string> = new Set()): Entity[] {
  const out: Entity[] = [];
  SOLO_IDS.forEach((name, i) => {
    if (hired.has(SOLO_PREFIX + name)) return;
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

/**
 * スカウト（2026-12-04 のユーザーの指定「順位表からスカウトできるように。成績だけで能力を判断（能力値は付けない）。
 * 今後オンラインで経営を共有するようになったら、ほかのプレイヤーもスカウトできるようにしたい」）。
 * 見せるのは成績（1 週・1 か月の売上、1 か月に来た日の数）だけ。雇った時の速さは、その人の稼ぎの基（soloDay の base）から決まり、画面には出さない
 * （よく稼ぐ人ほど速い。成績が手がかりになる）。日給は、来た日の稼ぎのならしの 1.1 倍（SCOUT.wageMin より下げない）。
 * 前から一人で走っていたので土地勘がある（勤めて 2 週の扱い。廃業した業者の配達員と同じ）。名前は ID のまま。辞めてもらうと順位に戻る。
 * 【初期値】
 */
export const SCOUT = { wageMin: 7000, wageRate: 1.1, speedMin: 0.85, speedSpan: 0.4 } as const;

/** 直近 1 か月の成績（来た日の数・1 か月の売上） */
export function soloRecord(seed: number, i: number, end: number): { days: number; month: number } {
  let days = 0;
  let month = 0;
  for (let d = end - MONTH + 1; d <= end; d++) {
    const y = soloDay(seed, i, d);
    if (y > 0) days++;
    month += y;
  }
  return { days, month };
}

/** 名前（ID）で直近 1 か月の成績（知らない名前は null） */
export function soloRecordOf(seed: number, name: string, end: number): { days: number; month: number } | null {
  const i = (SOLO_IDS as readonly string[]).indexOf(name);
  return i < 0 ? null : soloRecord(seed, i, end);
}

/** スカウトした時の配達員（id は SOLO_PREFIX + 名前）。知らない名前・1 か月に来ていない人は null */
export function scoutOffer(seed: number, name: string, end: number): Crew | null {
  const i = (SOLO_IDS as readonly string[]).indexOf(name);
  if (i < 0) return null;
  const r = soloRecord(seed, i, end);
  if (!r.days) return null;
  const speed = Math.round((SCOUT.speedMin + SCOUT.speedSpan * hashUnit(seed ^ 0x5014, i)) * 100) / 100;
  const wage = Math.max(SCOUT.wageMin, Math.round((SCOUT.wageRate * r.month) / r.days / 100) * 100);
  return { id: SOLO_PREFIX + name, no: 0, speed, wage, since: end - 2 * WEEK };
}

/** スカウトできるか（できなければ理由） */
export function scoutCheck(c: Company, offer: Crew): string | null {
  if ((c.crew ?? []).some((m) => m.id === offer.id)) return "雇っている";
  // 雇用の草案: スカウトした人もアルバイト（直下か空きのある組に入る）
  return partCheck(c);
}

/** スカウトして雇う */
export function scout(s: EconomyState, c: Company, day: number, name: string): boolean {
  const offer = scoutOffer(s.seed, name, day);
  if (!offer || scoutCheck(c, offer)) return false;
  const no = c.nextNo ?? 1;
  c.nextNo = no + 1;
  const seat = partSeat(c);
  c.crew = [...(c.crew ?? []), { ...offer, no, role: "part", ...(seat ? { lead: seat } : {}) }];
  c.staff = c.crew.length;
  return true;
}
