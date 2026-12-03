// 段の道筋（配達の草案 36 章 D8b）: 自転車の配達から大手・10 トンまでの段を並べ、済んだか・条件の進み具合・その段で使えるようになる物を出す。
// 画面（マイページ）と、段が済んだ時の知らせ（カットイン）が使う。純粋な関数（後でサーバーでも同じ計算をするため）。

import { USED_KEI } from "./car-care.ts";
import { L, tr, yen } from "./i18n.ts";
import { CARRIER_COST, type Gear } from "./delivery.ts";
import { BALANCE, type Fleet, OPEN_DELIVERED, OPEN_MONEY, VEHICLES } from "./economy.ts";

export type CareerId = "start" | "areas" | "carrier" | "open" | "mid" | "car" | "freight" | "large" | "t10" | "mainland";

export interface CareerRow {
  label: string;
  now: number;
  goal: number;
  unit: "yen" | "count" | "person" | "area";
}

export interface CareerStep {
  id: CareerId;
  title: string;
  /** その段で使えるようになる物 */
  unlocks: string;
  done: boolean;
  /** 条件（済んでいない時の進み具合） */
  rows: CareerRow[];
}

export interface CareerInput {
  /** 届けた件数（通算） */
  delivered: number;
  /** 個人の所持金 */
  money: number;
  gear: Gear;
  /** 経営している業者（していなければ null） */
  company: { cash: number; staff: number; fleet: Fleet; contracts: number } | null;
  /** 開業の前に個人で買った中古の軽自動車を持っているか（配達の草案 36.8 の 74） */
  ownCar?: boolean;
  /** 開いた地区の数と全部の数（配達の草案 36.7。無ければ段に出さない） */
  areas?: { open: number; total: number };
  /** 自分の業者がシェア 1 位の地区の数と全部の数（島の I4 a。無ければ最後の目標を段に出さない） */
  areasTop?: { top: number; total: number };
}

/** 段の並び（ふつうに進めた時に届く順。36.12: 自転車 → 中古の軽自動車 → 開業 → 中堅 → 便 → 大手 → 10 トン） */
export function careerSteps(i: CareerInput): CareerStep[] {
  const c = i.company;
  const cash = c?.cash ?? 0;
  const staff = c?.staff ?? 0;
  const has = (k: keyof Fleet) => (c?.fleet?.[k] ?? 0) > 0;
  const steps: CareerStep[] = [
    { id: "start", title: tr("自転車で配達"), unlocks: tr("背負い鞄で 1 件ずつ。配達アプリで注文を受ける"), done: true, rows: [] },
    {
      id: "carrier",
      title: tr("リアキャリア"),
      unlocks: tr("同時に 2 件。大きめの小包"),
      done: i.gear === "carrier",
      rows: [{ label: tr(c ? "業者の資金" : "所持金"), now: c ? cash : i.money, goal: CARRIER_COST, unit: "yen" }],
    },
    {
      id: "car",
      title: tr("自分の車"),
      // 開業の前は個人の中古の軽自動車（同時に 3 件）、開業の後は業者の軽自動車・軽バン（36.8 の 74）
      unlocks: c ? tr("業者の軽自動車・軽バンに自分で乗る。同時に 3〜5 件。車の注文") : L(`中古の軽自動車（${USED_KEI.price / 10_000} 万円）。同時に ${USED_KEI.carry} 件。車の注文`, `Used kei car (${yen(USED_KEI.price)}). ${USED_KEI.carry} orders at once. Car orders`),
      done: has("kei") || has("van") || !!i.ownCar,
      rows: [c ? { label: tr("業者の資金"), now: cash, goal: VEHICLES.kei.price, unit: "yen" } : { label: tr("所持金"), now: i.money, goal: USED_KEI.price, unit: "yen" }],
    },
    {
      id: "open",
      title: tr("開業"),
      unlocks: tr("営業所を開き、配達員を雇う"),
      done: c !== null,
      rows: [
        { label: tr("所持金"), now: i.money, goal: OPEN_MONEY, unit: "yen" },
        { label: tr("届けた件数"), now: i.delivered, goal: OPEN_DELIVERED, unit: "count" },
      ],
    },
    {
      id: "mid",
      title: tr("中堅"),
      unlocks: L(`営業所 ${BALANCE.playerDepotMax[1]} か所まで。長距離の便 ${BALANCE.contractMax[1]} 本まで（運転手も配達員の数に入る）`, `Up to ${BALANCE.playerDepotMax[1]} depots. Up to ${BALANCE.contractMax[1]} long-haul contracts (drivers count as couriers)`),
      done: c !== null && staff >= BALANCE.kindStaff[0],
      rows: [{ label: L("配達員", "Couriers"), now: staff, goal: BALANCE.kindStaff[0], unit: "person" }],
    },
    {
      id: "freight",
      title: tr("長距離の便"),
      unlocks: L(`トラックで町と町を結ぶ便（2 トン ${VEHICLES.truck.price / 10_000} 万円）。便に付けていない 2 トンには自分で乗れる`, `Truck runs between towns (2-ton truck ${yen(VEHICLES.truck.price)}). You can drive a 2-ton truck not on a run`),
      done: (c?.contracts ?? 0) > 0,
      rows: [
        { label: L("配達員", "Couriers"), now: staff, goal: BALANCE.kindStaff[0], unit: "person" },
        { label: tr("業者の資金"), now: cash, goal: VEHICLES.truck.price, unit: "yen" },
      ],
    },
    {
      id: "large",
      title: tr("大手"),
      unlocks: L(`営業所 ${BALANCE.playerDepotMax[2]} か所まで。便 ${BALANCE.contractMax[2]} 本まで。10 トン`, `Up to ${BALANCE.playerDepotMax[2]} depots. Up to ${BALANCE.contractMax[2]} contracts. 10-ton trucks`),
      done: c !== null && staff >= BALANCE.kindStaff[1],
      rows: [{ label: L("配達員", "Couriers"), now: staff, goal: BALANCE.kindStaff[1], unit: "person" }],
    },
    {
      id: "t10",
      title: tr("10 トン"),
      unlocks: tr("8 トンまでの荷の便"),
      done: has("t10"),
      rows: [
        { label: L("配達員", "Couriers"), now: staff, goal: BALANCE.kindStaff[1], unit: "person" },
        { label: tr("業者の資金"), now: cash, goal: VEHICLES.t10.price, unit: "yen" },
      ],
    },
  ];
  // 地区（はじめの 1 時間で開いていく。配達の草案 36.7）は自転車の次に置く
  if (i.areas)
    steps.splice(1, 0, {
      id: "areas",
      title: tr("地区を開く"),
      unlocks: tr("配達の範囲の全部で注文が来る"),
      done: i.areas.open >= i.areas.total,
      rows: [{ label: tr("開いた地区"), now: i.areas.open, goal: i.areas.total, unit: "area" }],
    });
  // 最後の目標（App Store の草案 3.1 の 1・S8、島の I4 a）: 全地区でシェア 1 位で本土へ渡れる（本土は準備中）
  if (i.areasTop && i.areasTop.total > 0)
    steps.push({
      id: "mainland",
      title: tr("本土へ渡れる"),
      unlocks: tr("島の全地区でシェア 1 位。本土は準備中"),
      done: i.areasTop.top >= i.areasTop.total,
      rows: [{ label: tr("シェア 1 位の地区"), now: i.areasTop.top, goal: i.areasTop.total, unit: "area" }],
    });
  return steps;
}

/** 前に済んでいた段（ids）から見て、新しく済んだ段 */
export const newlyDone = (before: ReadonlySet<CareerId>, steps: readonly CareerStep[]): CareerStep[] => steps.filter((s) => s.done && !before.has(s.id));

/** 直近の日ごとの稼ぎ（マイページの棒）。並びは古い順、最大 DAYS_KEPT 日 */
export const DAYS_KEPT = 14;
export interface DayRecord {
  day: number;
  delivered: number;
  earned: number;
}

/** 日が変わった時に、前の日の記録を足す（同じ日は置き換え、古い物は落とす） */
export function pushDay(days: readonly DayRecord[], d: DayRecord): DayRecord[] {
  if (d.day < 0) return [...days];
  const out = days.filter((x) => x.day !== d.day && x.day < d.day);
  out.push({ day: d.day, delivered: d.delivered, earned: d.earned });
  return out.slice(-DAYS_KEPT);
}
