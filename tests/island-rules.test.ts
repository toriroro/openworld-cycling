// はまなす島の地区・番地・実績（島の草案 5・6 章、src/shared の純粋な関数）。

import { describe, expect, it } from "vitest";
import { achievements, type AchievementInput, isFast, isPerfectDay, mainlandOpen } from "../src/shared/achievements.ts";
import { islandCrowd } from "../src/shared/world/island.ts";
import { areasFromJSON, ISLAND_AREA_RULES, islandAreaOf, nextAreaAt, openableAreas } from "../src/shared/areas.ts";
import { banchiAt, parseAddressName } from "../src/shared/world/address.ts";

const pt = (name: string) => ({ name, x: 0, z: 0, ...(parseAddressName(name) ?? {}) });

describe("島の地区", () => {
  it("碁盤の中心は北4条〜南4条・西4〜東4丁目、外は向きで分ける", () => {
    expect(islandAreaOf(pt("北1条東1丁目"))).toBe("center");
    expect(islandAreaOf(pt("南4条西4丁目"))).toBe("center");
    expect(islandAreaOf(pt("北1条東6丁目"))).toBe("arcade");
    expect(islandAreaOf(pt("南2条西9丁目"))).toBe("hill");
    expect(islandAreaOf(pt("北8条東3丁目"))).toBe("forest");
    expect(islandAreaOf(pt("南7条西5丁目"))).toBe("port");
    // 東西と南北が同じ数なら東西
    expect(islandAreaOf(pt("北6条東6丁目"))).toBe("arcade");
  });
  it("碁盤の外は町名で", () => {
    expect(islandAreaOf(pt("港町3番地"))).toBe("port");
    expect(islandAreaOf(pt("なぎさ町6番地"))).toBe("port");
    expect(islandAreaOf(pt("緑ヶ丘12番地"))).toBe("hill");
    expect(islandAreaOf(pt("北山町1番地"))).toBe("forest");
    expect(islandAreaOf(pt("岬町5番地"))).toBe("cape");
    expect(islandAreaOf(pt("東町2番地"))).toBe("cape");
  });
  it("開ける順と保存の読み方は札幌と同じ決め方", () => {
    const opened = new Set(areasFromJSON(undefined, 0, ISLAND_AREA_RULES));
    expect([...opened]).toEqual(["center"]);
    expect(openableAreas(opened, 0, ISLAND_AREA_RULES)).toEqual([]);
    expect(openableAreas(opened, 1, ISLAND_AREA_RULES).map((a) => a.id)).toEqual(["arcade", "port", "hill", "forest", "cape"]);
    expect(nextAreaAt(opened, 0, ISLAND_AREA_RULES)).toBe(1);
    expect(areasFromJSON(["port", "odori", "x"], 3, ISLAND_AREA_RULES)).toEqual(["center", "port"]);
  });
});

describe("番地", () => {
  it("いちばん近い敷地の番地。遠ければ無し", () => {
    const list = [10, 10, 1, 30, 10, 2, 50, 10, 3];
    expect(banchiAt(list, 32, 14)).toBe(2);
    expect(banchiAt(list, 200, 200)).toBeNull();
    expect(banchiAt(undefined, 0, 0)).toBeNull();
  });
});

describe("実績", () => {
  const base: AchievementInput = {
    delivered: 0,
    fast: 0,
    perfectDays: 0,
    places: { done: 0, total: 100 },
    landmarks: { done: 0, total: 6 },
    regulars: 0,
    carrier: false,
    ownCar: false,
    opened: false,
    mid: false,
    areasTop: { top: 0, total: 6 },
  };
  const done = (i: AchievementInput) => new Set(achievements(i).filter((a) => a.done).map((a) => a.id));
  it("はじめは何も取っていない", () => {
    expect(done(base).size).toBe(0);
  });
  it("数で決まる物は境目で取れる", () => {
    const d = done({ ...base, delivered: 10, places: { done: 25, total: 100 }, regulars: 5 });
    expect(d.has("delivered-1") && d.has("delivered-10") && !d.has("delivered-50")).toBe(true);
    expect(d.has("town-25") && !d.has("town-50")).toBe(true);
    expect(d.has("regular-5") && !d.has("regular-10")).toBe(true);
  });
  it("名所・縄張り・本土", () => {
    expect(done({ ...base, landmarks: { done: 6, total: 6 } }).has("landmarks-all")).toBe(true);
    const all = { ...base, areasTop: { top: 6, total: 6 } };
    expect(done(all).has("territory-all") && done(all).has("mainland")).toBe(true);
    expect(mainlandOpen({ areasTop: { top: 5, total: 6 } })).toBe(false);
  });
  it("早さと遅れ 0 の日", () => {
    expect(isFast(120, 240)).toBe(true);
    expect(isFast(121, 240)).toBe(false);
    expect(isPerfectDay({ delivered: 5, onTime: 5 })).toBe(true);
    expect(isPerfectDay({ delivered: 6, onTime: 5 })).toBe(false);
    expect(isPerfectDay({ delivered: 4, onTime: 4 })).toBe(false);
  });
});

describe("島の歩く人の多さ（中心に集める）", () => {
  it("中心で多く、碁盤の縁へ減り、碁盤の外は少ない", () => {
    expect(islandCrowd(0, 0)).toBe(1.5);
    expect(islandCrowd(300, -350)).toBe(1.5);
    expect(islandCrowd(1250, 0)).toBeCloseTo(0.6);
    expect(islandCrowd(0, 2100)).toBe(0.35);
    expect(islandCrowd(-2000, -1100)).toBe(0.35);
    // 離れるほど増えない
    let last = Infinity;
    for (let d = 0; d <= 3000; d += 50) {
      const f = islandCrowd(d, d / 2);
      expect(f).toBeLessThanOrEqual(last + 1e-9);
      last = f;
    }
  });
});
