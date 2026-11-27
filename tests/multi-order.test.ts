import { describe, expect, it } from "vitest";
import { CAR_DROP_RANGE, carBlocks, heldExtra, makeOrder, orderLimit, type Place, sameWay } from "../src/shared/delivery.ts";

const P = (x: number, z: number, name = `${x},${z}`): Place => ({ name, x, z });

describe("2 件以上持った時（配達の草案 36.8 の 81）", () => {
  it("持っている注文が無ければ期限に足さない。受け取り前は受け取りと届け先、受け取った後は届け先までを足す", () => {
    expect(heldExtra({ x: 0, z: 0 }, [])).toBe(0);
    const before = heldExtra({ x: 0, z: 0 }, [{ phase: "pickup", order: { pickup: P(300, 0), dropoff: P(300, 800) } }], 20);
    const after = heldExtra({ x: 0, z: 0 }, [{ phase: "dropoff", order: { pickup: P(300, 0), dropoff: P(300, 800) } }], 20);
    // 受け取り前: 300 + 800 = 1100m と 2 回の受け渡し、受け取った後: 約 854m と 1 回
    expect(before).toBe(orderLimit(0, 1100) - 120 + 40);
    expect(after).toBe(orderLimit(0, Math.hypot(300, 800)) - 120 + 20);
    expect(before).toBeGreaterThan(after);
  });

  it("同じ方面: 受け取りが持っている注文の行き先に近いか、届け先どうしが近い", () => {
    const held = [{ phase: "dropoff" as const, order: { pickup: P(0, 0), dropoff: P(1000, 0) } }];
    expect(sameWay({ pickup: P(1300, 0), dropoff: P(3000, 3000) }, held)).toBe(true);
    expect(sameWay({ pickup: P(-900, 0), dropoff: P(1400, 200) }, held)).toBe(true);
    expect(sameWay({ pickup: P(-900, 0), dropoff: P(-2000, 0) }, held)).toBe(false);
  });
});

describe("車だけの注文（配達の草案 36.8 の 82）", () => {
  const points: Place[] = [];
  for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) points.push(P(i * 200, j * 200));

  it("大きい荷は遠い届け先で、出前より報酬が高く、自転車では受けられない", () => {
    let cargo = null;
    for (let no = 1; no < 50 && !cargo; no++) cargo = makeOrder(points, 0, 0, no, 7, { pickupRange: [200, 1200], dropRange: CAR_DROP_RANGE, kind: "cargo" });
    expect(cargo).not.toBeNull();
    expect(cargo!.car).toBe(true);
    expect(cargo!.kind).toBe("cargo");
    expect(cargo!.distance).toBeGreaterThanOrEqual(CAR_DROP_RANGE[0]);
    const meal = makeOrder(points, 0, 0, cargo!.no, 7, { pickups: [cargo!.pickup], dropRange: [cargo!.distance - 1, cargo!.distance + 1] });
    expect(meal && cargo!.reward / meal.reward).toBeGreaterThan(2);
    expect(carBlocks(cargo!, false)).toContain("車");
    expect(carBlocks(cargo!, true)).toBeNull();
    expect(carBlocks(meal!, false)).toBeNull();
  });
});
