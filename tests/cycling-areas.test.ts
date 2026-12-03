import { describe, expect, it } from "vitest";
import { AREA_AT, cyclingAreas, ISLAND_AREA_RULES } from "../src/shared/areas.ts";

// サイクリングはデリバリーライバルズで開いた地区だけ走れる（App Store の草案 6.6、2026-12-02 ユーザーの指定）
describe("cyclingAreas", () => {
  const R = ISLAND_AREA_RULES;
  const order = R.areas.map((a) => a.id);

  it("配達の保存が無ければ、はじめの地区だけ", () => {
    expect(cyclingAreas(undefined, 0, R)).toEqual([R.start]);
    expect(cyclingAreas([], 0, R)).toEqual([R.start]);
  });

  it("保存で開いた地区を、決め事の並びで返す", () => {
    const later = order.slice(1, 3).reverse();
    expect(cyclingAreas([R.start, ...later], AREA_AT[1], R)).toEqual(order.slice(0, 3));
  });

  it("届けた件数で開いてよいのに、まだ開いていない地区を足す", () => {
    expect(cyclingAreas([R.start], AREA_AT[0], R)).toEqual(order.slice(0, 2));
    expect(cyclingAreas([R.start], AREA_AT[0] - 1, R)).toEqual([R.start]);
    expect(cyclingAreas([R.start], AREA_AT[AREA_AT.length - 1], R)).toEqual(order);
  });

  it("知らない地区の名前は捨てる", () => {
    expect(cyclingAreas([R.start, "nowhere"], 0, R)).toEqual([R.start]);
  });
});
