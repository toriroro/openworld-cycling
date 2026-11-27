import { describe, expect, it } from "vitest";
import { careerSteps, newlyDone, pushDay } from "../src/shared/career.ts";
import { OPEN_MONEY } from "../src/shared/economy.ts";
import { parseSave, SAVE_VERSION } from "../src/shared/save.ts";

const base = { delivered: 0, money: 1000, gear: "bag" as const, company: null };

describe("段の道筋（配達の草案 36 章 D8b）", () => {
  it("はじめは自転車だけ済み、次はリアキャリア。開業の条件は所持金と件数", () => {
    const s = careerSteps(base);
    expect(s.map((x) => x.id)).toEqual(["start", "carrier", "car", "open", "mid", "freight", "large", "t10"]);
    expect(s.filter((x) => x.done).map((x) => x.id)).toEqual(["start"]);
    const open = s.find((x) => x.id === "open")!;
    expect(open.rows.map((r) => [r.label, r.goal])).toEqual([
      ["所持金", OPEN_MONEY],
      ["届けた件数", 30],
    ]);
  });

  it("業者の人数・車・便で済む", () => {
    const s = careerSteps({ ...base, gear: "carrier", company: { cash: 2_000_000, staff: 8, fleet: { kei: 1 }, contracts: 1 } });
    expect(s.filter((x) => !x.done).map((x) => x.id)).toEqual(["large", "t10"]);
    const t10 = careerSteps({ ...base, company: { cash: 0, staff: 30, fleet: { t10: 1 }, contracts: 0 } });
    expect(t10.find((x) => x.id === "large")!.done).toBe(true);
    expect(t10.find((x) => x.id === "t10")!.done).toBe(true);
  });

  it("新しく済んだ段だけを返す", () => {
    const before = new Set(careerSteps(base).filter((x) => x.done).map((x) => x.id));
    const after = careerSteps({ ...base, gear: "carrier" });
    expect(newlyDone(before, after).map((x) => x.id)).toEqual(["carrier"]);
  });

  it("日ごとの稼ぎは 14 日まで、同じ日は置き換え、-1 の日は足さない", () => {
    let days: ReturnType<typeof pushDay> = [];
    for (let d = 1; d <= 20; d++) days = pushDay(days, { day: d, delivered: d, earned: d * 100 });
    expect(days).toHaveLength(14);
    expect(days[0].day).toBe(7);
    days = pushDay(days, { day: 20, delivered: 1, earned: 5 });
    expect(days[days.length - 1]).toEqual({ day: 20, delivered: 1, earned: 5 });
    expect(pushDay(days, { day: -1, delivered: 0, earned: 0 })).toEqual(days);
  });

  it("保存して読むと日ごとの稼ぎが戻る", () => {
    const days = [
      { day: 100, delivered: 3, earned: 1500 },
      { day: 101, delivered: 5, earned: 2600 },
    ];
    const p = parseSave(JSON.stringify({ version: SAVE_VERSION, work: { days: [...days, { day: "x" }] } }))!;
    expect(p.work!.days).toEqual(days);
  });
});
