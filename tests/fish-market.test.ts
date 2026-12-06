// 南の港の魚市場の周りの魚の注文（島の草案 15.27。src/shared/fish-market.ts）
import { describe, expect, it } from "vitest";
import { buildOutskirts, FISH_LOOP } from "../scripts/island/outskirts.ts";
import { buildTown } from "../scripts/island/town.ts";
import type { Place } from "../src/shared/delivery.ts";
import { FISH_ORDERS, fishOrder, fishTurn } from "../src/shared/fish-market.ts";
import { ISLAND_FISH_MARKET as M } from "../src/shared/world/island.ts";

const market: Place = { name: "魚市場（港町3番地）", x: M.x, z: M.z, kind: "shop", id: "fish-market", bx: M.bx, bz: M.bz };
const sushi: Place[] = [{ name: "寿司（港町5番地）", x: M.x + 400, z: M.z - 200, kind: "shop", id: "s1" }];
const fishmongers: Place[] = [{ name: "鮮魚店（港町8番地）", x: M.x + 250, z: M.z - 300, kind: "shop", id: "f1" }];
// 届け先: 市場から 300〜1,800m の丁目・番地
const drops: Place[] = [...Array(12).keys()].map((i) => ({ name: `港町${i + 10}番地`, x: M.x + 150 * i, z: M.z - 400 - 60 * i }));

describe("魚市場の魚の注文", () => {
  it("市場から 900m 内で、アプリの注文の約半分が魚の注文。外では出ない", () => {
    let n = 0;
    for (let no = 0; no < 2000; no++) if (fishTurn(M, M.x + 300, M.z - 400, no, 77)) n++;
    expect(n / 2000).toBeGreaterThan(FISH_ORDERS.share - 0.05);
    expect(n / 2000).toBeLessThan(FISH_ORDERS.share + 0.05);
    for (let no = 0; no < 200; no++) expect(fishTurn(M, M.x + 1000, M.z - 400, no, 77)).toBe(false);
    expect(fishTurn(undefined, M.x, M.z, 1, 77)).toBe(false);
  });

  it("受け取りは魚市場・鮮魚店（鮮魚）か寿司（出前）。魚市場がいちばん多い", () => {
    const count = new Map<string, number>();
    for (let no = 0; no < 600; no++) {
      const o = fishOrder(market, fishmongers, sushi, drops, M.x + 100, M.z - 300, no, 5)!;
      expect(o).not.toBeNull();
      expect(o.kind).toBe(o.pickup.id === "s1" ? "meal" : "fish");
      count.set(o.pickup.id!, (count.get(o.pickup.id!) ?? 0) + 1);
    }
    expect(count.get("fish-market")!).toBeGreaterThan(count.get("f1")!);
    expect(count.get("fish-market")!).toBeGreaterThan(count.get("s1")!);
    // 地区が開いていない（市場も店も無い）時は作らない
    expect(fishOrder(null, [], [], drops, M.x, M.z, 1, 5)).toBeNull();
    // 店が無ければ魚市場から
    expect(fishOrder(market, [], [], drops, M.x, M.z, 3, 5)?.pickup.id).toBe("fish-market");
  });

  it("魚市場の点は、島の生成の市場の建物と、市場の裏の輪の道に合う", () => {
    const out = buildOutskirts(1128, buildTown(1128));
    const lot = out.lots.find((l) => l.market)!;
    const xs = lot.bld!.map((p) => p[0]), zs = lot.bld!.map((p) => p[1]);
    expect(M.bx).toBeGreaterThan(Math.min(...xs));
    expect(M.bx).toBeLessThan(Math.max(...xs));
    expect(M.bz).toBeGreaterThan(Math.min(...zs));
    expect(M.bz).toBeLessThan(Math.max(...zs));
    expect(M.z).toBe(FISH_LOOP.z);
    expect(M.x).toBeGreaterThan(FISH_LOOP.x0);
    expect(M.x).toBeLessThan(FISH_LOOP.x1);
  });
});
