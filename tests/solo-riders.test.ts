import { describe, expect, it } from "vitest";
import { SOLO_IDS, SOLO_PREFIX, soloDay, soloRiders } from "../src/shared/solo-riders.ts";

describe("順位の NPC の個人配達員（配達の草案 46 章）", () => {
  it("同じ種と日からは同じ物が出る", () => {
    expect(soloRiders(7, 40)).toEqual(soloRiders(7, 40));
    expect(soloRiders(7, 40)).not.toEqual(soloRiders(8, 40));
  });

  it("英字の ID で、町の配達の売上だけを持ち、縄張りは持たない", () => {
    const rs = soloRiders(12345, 30);
    expect(rs.length).toBeGreaterThan(5);
    for (const r of rs) {
      expect(r.name).toMatch(/^[a-z0-9_.]+$/);
      expect(r.id).toBe(SOLO_PREFIX + r.name);
      expect(r.kind).toBe("player");
      expect(r.area).toBe(0);
      expect(r.chomes).toBe(0);
      expect(r.salesMonth).toBe(r.byLine.town.month);
      expect(r.salesWeek).toBeLessThanOrEqual(r.salesMonth);
      expect(r.byLine.island.month + r.byLine.long.month).toBe(0);
    }
  });

  it("1 日の稼ぎは 0 か 900〜14,700 円で、来ない日がある", () => {
    let zero = 0;
    for (let i = 0; i < SOLO_IDS.length; i++)
      for (let d = 30; d < 60; d++) {
        const y = soloDay(99, i, d);
        if (y === 0) zero++;
        else {
          expect(y).toBeGreaterThanOrEqual(900);
          expect(y).toBeLessThanOrEqual(14700);
        }
      }
    expect(zero).toBeGreaterThan(0);
  });

  it("後から来る人がいる（初めの日は並ぶ人が少ない）", () => {
    const counts = [-40, 0, 40].map((d) => soloRiders(5, d).length);
    expect(counts[0]).toBeLessThanOrEqual(counts[2]);
  });
});
