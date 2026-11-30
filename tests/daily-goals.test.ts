// 今日の目当て（src/shared/daily-goals.ts）と、段の道筋の最後の目標（career.ts の mainland）。
import { describe, expect, it } from "vitest";
import { careerSteps } from "../src/shared/career.ts";
import { DAILY_KINDS, dailyGoals, dailyKinds, dailyTier, unpaidGoals } from "../src/shared/daily-goals.ts";

describe("今日の目当て", () => {
  it("日ごとに 3 つ、4 日で外す物が一巡する", () => {
    const skipped = new Set<string>();
    for (let d = 0; d < 4; d++) {
      const k = dailyKinds(d);
      expect(k).toHaveLength(3);
      skipped.add(DAILY_KINDS.find((x) => !k.includes(x))!);
    }
    expect(skipped.size).toBe(4);
    expect(dailyKinds(5)).toEqual(dailyKinds(1));
    expect(dailyKinds(-1)).toHaveLength(3);
  });

  it("段で大きさが変わる", () => {
    expect(dailyTier(0, false)).toBe(0);
    expect(dailyTier(20, false)).toBe(1);
    expect(dailyTier(3, true)).toBe(2);
    const goal = (tier: 0 | 1 | 2) => dailyGoals(1, tier, { delivered: 0, earned: 0, onTime: 0 }).find((g) => g.kind === "deliver")!.goal;
    expect(goal(0)).toBeLessThan(goal(1));
    expect(goal(1)).toBeLessThan(goal(2));
  });

  it("数が届くと済み、払っていない物だけが残る", () => {
    const s = { delivered: 3, earned: 900, onTime: 2, newPlaces: 1 };
    const goals = dailyGoals(0, 0, s); // 0 日目は deliver を外す
    expect(goals.map((g) => g.kind)).toEqual(["onTime", "earn", "newPlace"]);
    expect(goals.every((g) => g.done)).toBe(true);
    expect(unpaidGoals(goals, ["earn"]).map((g) => g.kind)).toEqual(["onTime", "newPlace"]);
    expect(dailyGoals(0, 0, { delivered: 0, earned: 0, onTime: 0 }).some((g) => g.done)).toBe(false);
  });
});

describe("段の道筋の最後の目標", () => {
  const base = { delivered: 0, money: 0, gear: "bag" as const, company: null };
  it("全地区でシェア 1 位で済む。数が無ければ出さない", () => {
    expect(careerSteps(base).some((s) => s.id === "mainland")).toBe(false);
    const steps = careerSteps({ ...base, areasTop: { top: 2, total: 5 } });
    const last = steps[steps.length - 1];
    expect(last.id).toBe("mainland");
    expect(last.done).toBe(false);
    expect(last.rows[0]).toMatchObject({ now: 2, goal: 5 });
    expect(careerSteps({ ...base, areasTop: { top: 5, total: 5 } }).at(-1)!.done).toBe(true);
  });
});
