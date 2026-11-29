import { describe, expect, it } from "vitest";
import { reachedGoal } from "../src/sim/ride.ts";

// 行き先に着いたかの判定（島の草案 15.8・15.13）
describe("行き先に着いたか", () => {
  const goalPt = { x: 0, y: 2, z: 0 };
  it("行き先が交差点の真ん中（道の端 s = 0）: 口（s = 16）から入って点の 15m 以内なら着く", () => {
    expect(reachedGoal({ road: "B", s: 16 }, { x: 5, y: 2, z: 1 }, { road: "B", s: 0 }, goalPt)).toBe(true);
  });
  it("交わる道を素通りしただけでは、角のそばの行き先に着かない", () => {
    // 行き先は道 B の角から 10m。道 A の上で点から 8m を通る
    expect(reachedGoal({ road: "A", s: 120 }, { x: 8, y: 2, z: 0 }, { road: "B", s: 10 }, goalPt)).toBe(false);
    expect(reachedGoal({ road: "A", s: 10 }, { x: 0, y: 2, z: 0 }, { road: "B", s: 10 }, goalPt)).toBe(false);
  });
  it("行き先の道の上の距離が 15m 未満なら着く", () => {
    expect(reachedGoal({ road: "B", s: 30 }, { x: 40, y: 2, z: 0 }, { road: "B", s: 20 }, goalPt)).toBe(true);
  });
  it("点の 15m 以内でも、高さが 5m 以上違えば（上を通る橋）着かない", () => {
    expect(reachedGoal({ road: "B", s: 40 }, { x: 3, y: 9, z: 0 }, { road: "B", s: 10 }, goalPt)).toBe(false);
  });
});
