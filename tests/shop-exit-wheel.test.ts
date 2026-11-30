// 押して歩く自転車の車輪が段差（縁石）の角に乗る高さ（配達の草案 40 章）
import { describe, expect, it } from "vitest";
import { wheelBottom } from "../src/sim/shop-exit.ts";

const R = 0.336;
/** 接地点から s 先が縁石の上（高さ h）、手前が車道（0） */
const curbAt = (edge: number, h: number) => (s: number) => (s >= edge ? h : 0);

describe("wheelBottom", () => {
  it("平らな地面では地面の高さ", () => {
    expect(wheelBottom(() => 1.25, R)).toBeCloseTo(1.25, 6);
  });
  it("段差から遠ければ下の面、真上なら上の面", () => {
    expect(wheelBottom(curbAt(0.5, 0.15), R)).toBeCloseTo(0, 6);
    expect(wheelBottom(curbAt(-0.01, 0.15), R)).toBeCloseTo(0.15, 6);
  });
  it("縁石の角に触れている間は、角の上を転がる高さ（円の式との差が 3cm 以内）で、下がらない", () => {
    let prev = -Infinity;
    for (let d = 0.33; d >= 0; d -= 0.01) {
      const got = wheelBottom(curbAt(d, 0.15), R);
      const exact = Math.max(0, 0.15 + Math.sqrt(R * R - d * d) - R);
      expect(got).toBeLessThanOrEqual(exact + 1e-9);
      expect(exact - got).toBeLessThan(0.03);
      expect(got).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = got;
    }
  });
});
