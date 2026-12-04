// 整備工場・中古車の店で買う自分の車（自転車・車を店で買う草案 S2、2026-12-04）。
// 燃料店の建物を種で燃料店と整備工場に分ける決め事、中古の車の値段・買える段・買えない理由を置く（お金の計算は src/shared の純粋な関数。配達の草案 7.1）。
// DOM・Three.js に依存しない。分岐に関わる計算は加減乗除と floor だけ（モック 4.2）。

import { USED_KEI } from "./car-care.ts";
import type { Company, DriveKind } from "./economy.ts";
import { STAGE } from "./unlock.ts";
import { hashUnit } from "./world/hash.ts";

/** 看板が燃料店の建物のうち、整備工場・中古車の店にする割合【初期値】（草案 3.1。燃料店の 3 割ほど） */
export const GARAGE_SHARE = 0.3;

/** 看板が燃料店の建物が、整備工場・中古車の店か（種で決める。看板は燃料店のまま、置き看板と地図の印で分ける） */
export function isGarage(seed: number): boolean {
  return hashUnit(0x6a7a, seed) < GARAGE_SHARE;
}

export interface UsedCar {
  kind: DriveKind;
  name: string;
  nameEn: string;
  /** 値段 (円)。経営していれば業者の資金から払う */
  price: number;
  note: string;
  noteEn: string;
}

/**
 * 中古の車【初期値】（草案 3.2。2026-12-04 にユーザーが決めた）。
 * 軽: 開業の前に 1 台だけ、整備工場の人が乗らなくなった軽を譲ってくれる（島の配達の補助金で 1 万円）。
 * 軽バン・2 トン: 開業の後に、経営者が自分で乗る車として買う（業者の乗り物とは別。配達員・便には回さない）。2 トンは業態の段から
 */
export const USED_CARS: Record<DriveKind, UsedCar> = {
  kei: { kind: "kei", name: "中古の軽自動車（譲ってもらう）", nameEn: "Used kei car (hand-me-down)", price: USED_KEI.price, note: `同時に ${USED_KEI.carry} 件・車の注文`, noteEn: `${USED_KEI.carry} orders at once, car orders` },
  van: { kind: "van", name: "中古の軽バン", nameEn: "Used kei van", price: 300_000, note: "同時に 5 件・車の注文", noteEn: "5 orders at once, car orders" },
  truck: { kind: "truck", name: "中古の 2 トン", nameEn: "Used 2-ton truck", price: 400_000, note: "同時に 10 件・大きい荷だけ", noteEn: "10 orders at once, large loads only" },
};
export const USED_CAR_KINDS: readonly DriveKind[] = ["kei", "van", "truck"];

export interface CarShopState {
  /** 段（unlock.ts の STAGE） */
  stage: number;
  /** 経営している業者（していなければ null） */
  company: Pick<Company, "mine"> | null;
  /** 開業の前に個人で持っている中古の軽 */
  ownKei: boolean;
  /** 払えるお金（経営していれば業者の資金、していなければ所持金） */
  money: number;
}

/** 整備工場に並べるか（開業の前は軽だけ、開業の後は軽バン・2 トン） */
export function usedCarShown(s: CarShopState, k: DriveKind): boolean {
  return s.company ? k !== "kei" : k === "kei";
}

/** 中古の車を買えるか。買えなければ理由 */
export function usedCarBlock(s: CarShopState, k: DriveKind): string | null {
  if (!usedCarShown(s, k)) return s.company ? "経営している（業者の軽は経営の画面で買う）" : "開業してから";
  if (k === "kei") {
    if (s.stage < STAGE.rise) return "運送業の段から";
    if (s.ownKei) return "持っている";
  } else {
    if (k === "truck" && s.stage < STAGE.lines) return "業態の段から";
    if (s.company?.mine?.includes(k)) return "持っている";
  }
  if (s.money < USED_CARS[k].price) return s.company ? "資金が足りない" : "所持金が足りない";
  return null;
}

/** 経営者が中古で買った車を、自分の車に足す（同じ種類は 1 台だけ） */
export function addMine(c: Company, k: DriveKind): void {
  const mine = new Set(c.mine ?? []);
  mine.add(k);
  c.mine = USED_CAR_KINDS.filter((x) => mine.has(x));
}

/** 畳む・廃業の時に、自分の車を半値で売った額 */
export function mineResale(c: Pick<Company, "mine">): number {
  return (c.mine ?? []).reduce((a, k) => a + Math.floor(USED_CARS[k].price / 2), 0);
}
