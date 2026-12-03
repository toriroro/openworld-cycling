import { describe, expect, it } from "vitest";
import { blockEnds, policeSees, ranRed } from "../src/shared/police.ts";
import { CAR } from "../src/shared/world/signal.ts";

describe("パトカーと信号無視（2026-12-03 のユーザーの指定）", () => {
  it("赤になって間もない時・黄・青・信号の無い所は信号無視にしない", () => {
    expect(ranRed(CAR.red, CAR.red)).toBe(true);
    expect(ranRed(CAR.red, CAR.yellow)).toBe(false);
    expect(ranRed(CAR.yellow, CAR.yellow)).toBe(false);
    expect(ranRed(CAR.green, CAR.green)).toBe(false);
    expect(ranRed(null, null)).toBe(false);
  });

  it("見られるのは、パトカーのいる 1 区画の両端の接続点だけ", () => {
    const on = (road: string) => (road === "A" ? [0, 100, 200, 300].map((s, i) => ({ junction: { id: `j${i}` }, s })) : []);
    expect(blockEnds(150, on("A"))).toEqual(["j1", "j2"]);
    expect(blockEnds(320, on("A"))).toEqual(["j3"]);
    const police = [{ road: "A", s: 150 }];
    expect(policeSees("j1", police, on)).toBe(true);
    expect(policeSees("j2", police, on)).toBe(true);
    expect(policeSees("j0", police, on)).toBe(false);
    expect(policeSees("j3", police, on)).toBe(false);
  });
});
