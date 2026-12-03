// 受けた注文をやめた時の罰金（2026-12-03。src/shared/delivery.ts の cancelFee）
import { describe, expect, it } from "vitest";
import { cancelFee } from "../src/shared/delivery.ts";

describe("注文をやめた時の罰金", () => {
  it("報酬の 2 割を 10 円単位で", () => {
    expect(cancelFee(1000)).toBe(200);
    expect(cancelFee(1260)).toBe(250);
  });
  it("少なくとも 100 円", () => {
    expect(cancelFee(460)).toBe(100);
    expect(cancelFee(0)).toBe(100);
  });
});
