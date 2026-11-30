// お金の数が増えていく見せ方（src/ui/count-up.ts）: 数の進み方と長さ。
import { describe, expect, it } from "vitest";
import { countDuration, countValue } from "../src/ui/count-up.ts";

describe("数え上げ", () => {
  it("始めと終わりは from と to、途中は増え続ける整数", () => {
    expect(countValue(1000, 1850, 0)).toBe(1000);
    expect(countValue(1000, 1850, 1)).toBe(1850);
    expect(countValue(1000, 1850, 2)).toBe(1850);
    let prev = 1000;
    for (let i = 1; i <= 20; i++) {
      const v = countValue(1000, 1850, i / 20);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    // はじめ速く: 半分の時間で 8 割を超える
    expect(countValue(0, 1000, 0.5)).toBeGreaterThan(800);
  });

  it("長さは 0.5〜1.2 秒、差が無ければ 0", () => {
    expect(countDuration(0)).toBe(0);
    expect(countDuration(50)).toBeGreaterThanOrEqual(500);
    expect(countDuration(10_000_000)).toBe(1200);
    expect(countDuration(850)).toBeLessThan(countDuration(85_000));
  });
});
