import { describe, expect, it } from "vitest";
import { POLICE, policeSees, ranRed } from "../src/shared/police.ts";
import { CAR } from "../src/shared/world/signal.ts";

describe("パトカーと信号無視（2026-12-03 のユーザーの指定）", () => {
  it("赤になって間もない時・黄・青・信号の無い所は信号無視にしない", () => {
    expect(ranRed(CAR.red, CAR.red)).toBe(true);
    expect(ranRed(CAR.red, CAR.yellow)).toBe(false);
    expect(ranRed(CAR.yellow, CAR.yellow)).toBe(false);
    expect(ranRed(CAR.green, CAR.green)).toBe(false);
    expect(ranRed(null, null)).toBe(false);
  });

  it("見られるのは接続点から sight の中のパトカーだけ", () => {
    const cars = [
      { type: "sedan", x: 0, z: 10 },
      { type: "police", x: POLICE.sight + 5, z: 0 },
    ];
    expect(policeSees(0, 0, cars)).toBe(false);
    expect(policeSees(10, 0, cars)).toBe(true);
  });
});
