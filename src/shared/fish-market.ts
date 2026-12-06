// 南の港の魚市場の周りの魚の注文（ユーザーの指定 2026-12-06「南の漁港も競りとかやってそうな建物の近くまでは入れて、
// その周辺にはおさかな関連の配達注文が多く出るといいね」。島の草案 15.27）。
// 魚市場から near m 内にいる時、配達アプリの注文の share を魚の注文にする。受け取りは魚市場か鮮魚店（種類は鮮魚）、
// または寿司の店（出前）。届け先はほかの注文と同じ開いた地区の丁目・番地。

import { type DeliveryOrder, makeOrder, type Place } from "./delivery.ts";
import { hash } from "./world/hash.ts";

/** 【初期値】near: 魚の注文の出る範囲 (m)、share: その中のアプリの注文のうち魚の注文の割合、market: 魚の受け取りのうち魚市場の割合、shopR: 寿司・鮮魚店を探す範囲 (m)、pickup・drop: 受け取り・届け先の直線距離 (m) */
export const FISH_ORDERS = { near: 900, share: 0.5, market: 0.6, sushi: 0.3, shopR: 1100, pickup: [0, 1300] as [number, number], drop: [300, 1800] as [number, number] };
/** 寿司・鮮魚店（src/shared/work-places.ts の SHOP_SIGNS の番号） */
export const SUSHI_SIGN = 13;
export const FISHMONGER_SIGN = 23;

const roll = (seed: number, no: number, k: number) => (hash(seed, no, k) % 1000) / 1000;

/** (x, z) で受ける no 件目の注文を魚の注文にするか */
export function fishTurn(market: { x: number; z: number } | null | undefined, x: number, z: number, no: number, seed: number): boolean {
  if (!market) return false;
  const dx = x - market.x, dz = z - market.z;
  if (dx * dx + dz * dz > FISH_ORDERS.near * FISH_ORDERS.near) return false;
  return roll(seed, no, 0xf15) < FISH_ORDERS.share;
}

/**
 * 魚の注文。market は魚市場（開いた地区でなければ null）、fishmongers・sushi は近くの鮮魚店・寿司の店、candidates は届け先にしてよい丁目・番地。
 * 寿司は sushi の割合で出前に、ほかは魚市場（market の割合）か鮮魚店から鮮魚を届ける。作れなければ null
 */
export function fishOrder(market: Place | null, fishmongers: Place[], sushi: Place[], candidates: Place[], x: number, z: number, no: number, seed: number): DeliveryOrder | null {
  const range = { pickupRange: FISH_ORDERS.pickup, dropRange: FISH_ORDERS.drop };
  const fromSushi = () => (sushi.length ? makeOrder(candidates, x, z, no, seed, { pickups: sushi, ...range, kind: "meal" }) : null);
  if (roll(seed, no, 0xf16) < FISH_ORDERS.sushi) {
    const o = fromSushi();
    if (o) return o;
  }
  const useMarket = market && (!fishmongers.length || roll(seed, no, 0xf17) < FISH_ORDERS.market);
  const pickups = useMarket ? [market] : fishmongers.length ? fishmongers : market ? [market] : [];
  return (pickups.length ? makeOrder(candidates, x, z, no, seed, { pickups, ...range, kind: "fish" }) : null) ?? fromSushi();
}
