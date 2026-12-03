import { describe, expect, it } from "vitest";
import { handoverWalk, REGULAR_BIKE_STEP } from "../src/shared/delivery.ts";
import { Arena, createEconomy, recordPlayer } from "../src/shared/economy.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";
import { talkLine } from "../src/shared/talk.ts";

function arena() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}

describe("自転車の配達の利点（2026-12-03 のユーザーの指定）", () => {
  it("車は駐めて歩くぶん受け渡しが長く、混んだ地区ではさらに長い", () => {
    expect(handoverWalk("bike", "center")).toBe(20);
    expect(handoverWalk("car", "port")).toBe(45);
    expect(handoverWalk("car", "arcade")).toBe(90);
    expect(handoverWalk("truck", "port")).toBe(60);
    expect(handoverWalk("truck", "center")).toBe(150);
  });

  it("自転車で届けると、会社の評判が車の 2 倍上がる", () => {
    const a = arena();
    const gainOf = (bike: boolean) => {
      const s = createEconomy(a, 7, 20_000);
      const c = s.companies.find((x) => x.closed === null)!;
      c.trust = 1;
      s.player.company = c.id;
      recordPlayer(s, 20_000, "c3_3", 500, false, undefined, bike);
      return c.trust - 1;
    };
    expect(gainOf(false)).toBeGreaterThan(0);
    expect(gainOf(true)).toBeCloseTo(gainOf(false) * 2, 6);
  });

  it("自転車なら常連まであと 2 つの時に「次から直接頼む」と言われる", () => {
    expect(REGULAR_BIKE_STEP).toBe(2);
    const base = { scene: "pickup" as const, seed: 1, count: 1, regularAt: 3 };
    expect(talkLine({ ...base, regularStep: 2 })?.line).toContain("次から直接頼む");
    expect(talkLine({ ...base, regularStep: 1 })?.line ?? "").not.toContain("次から直接頼む");
  });
});
