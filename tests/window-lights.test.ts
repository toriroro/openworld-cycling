// 夜の窓の明かり（2026-12-03 のユーザーの指定。src/render/window-lights.ts）

import { describe, expect, it } from "vitest";
import { WINDOW_LIGHTS, windowLights, windowShare } from "../src/render/window-lights.ts";

describe("夜の窓の明かり", () => {
  it("0 時を回ると少しずつ消え、3 時に真っ暗。明け方に少し点く", () => {
    expect(windowShare(22)).toBe(WINDOW_LIGHTS.evening);
    expect(windowShare(0)).toBe(WINDOW_LIGHTS.evening);
    expect(windowShare(1.5)).toBeCloseTo(WINDOW_LIGHTS.evening / 2, 6);
    expect(windowShare(2.9)).toBeLessThan(0.03);
    expect(windowShare(3)).toBe(0);
    expect(windowShare(4.5)).toBe(0);
    expect(windowShare(5.5)).toBeGreaterThan(0);
    for (let h = 0; h < 2.99; h += 0.1) expect(windowShare(h + 0.1)).toBeLessThanOrEqual(windowShare(h) + 1e-9);
  });

  it("昼は光らせない", () => {
    expect(windowLights(13, 1).strength).toBe(0);
    expect(windowLights(22, 0).strength).toBe(WINDOW_LIGHTS.strength);
  });
});
