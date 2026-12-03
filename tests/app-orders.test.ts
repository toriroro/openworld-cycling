import { describe, expect, it } from "vitest";
import { APP_ORDERS, appOrderChance, appOrderLevel, isMyAppOrder } from "../src/shared/app-orders.ts";

describe("出前アプリごとの注文", () => {
  it("取り分がならしと同じならふつう、多いほど来やすく、少ないほど来にくい", () => {
    expect(appOrderChance(0.25, 0.25)).toBeCloseTo(APP_ORDERS.base);
    expect(appOrderChance(0.5, 0.25)).toBeGreaterThan(appOrderChance(0.3, 0.25));
    expect(appOrderChance(0.5, 0.25)).toBeLessThanOrEqual(1);
    expect(appOrderChance(0, 0.25)).toBeCloseTo(Math.max(APP_ORDERS.floor, APP_ORDERS.base * (1 - APP_ORDERS.lift)));
    expect(appOrderChance(0.9, 0.2)).toBe(1);
  });
  it("件数の無い丁目は決まった割合", () => {
    expect(appOrderChance(NaN, 0.3)).toBe(APP_ORDERS.empty);
    expect(appOrderChance(null, 0.3)).toBe(APP_ORDERS.empty);
  });
  it("同じ番号なら同じ答え。多い丁目ほど自分の注文の数が多い", () => {
    expect(isMyAppOrder(0.3, 0.3, 7, 42)).toBe(isMyAppOrder(0.3, 0.3, 7, 42));
    const count = (share: number) => Array.from({ length: 2000 }, (_, i) => isMyAppOrder(share, 0.25, 11, i)).filter(Boolean).length;
    const home = count(0.6);
    const rival = count(0.02);
    expect(home).toBeGreaterThan(1900);
    expect(rival).toBeLessThan(900);
    expect(rival).toBeGreaterThan(400);
  });
  it("多さの目安", () => {
    expect(appOrderLevel(0.6, 0.25)).toBe("many");
    expect(appOrderLevel(0.25, 0.25)).toBe("normal");
    expect(appOrderLevel(0, 0.25)).toBe("few");
  });
});
