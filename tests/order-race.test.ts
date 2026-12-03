// 配達アプリの注文の取り合い（2026-12-03 のユーザーの指定。order-race.ts）

import { describe, expect, it } from "vitest";
import type { DeliveryOrder } from "../src/shared/delivery.ts";
import { ORDER_RACE, raceGapFactor, raceShare, raceTakeAt } from "../src/shared/order-race.ts";
import { OrderFeed } from "../src/sim/order-feed.ts";

const order = (no: number) => ({ no, reward: 400 + no }) as unknown as DeliveryOrder;

/** t0〜t1 を 0.5 秒刻みで進め、受けられる件数の平均と、取られた件数を数える */
function run(share: number, gap: number) {
  const f = new OrderFeed();
  let no = 0;
  let sum = 0, n = 0, taken = 0;
  const seen = new Set<number>();
  for (let t = 0; t < 4000; t += 0.5) {
    f.tick(t, () => ++no, order, gap, share);
    for (const x of f.items) if (x.takenAt !== undefined && !seen.has(x.order.no)) (seen.add(x.order.no), taken++);
    if (t > 300) (sum += f.open().length, n++);
  }
  return { open: sum / n, taken, total: no };
}

describe("注文の取り合い", () => {
  it("取られる割合はおよそ share。取られる時刻は載っている間の後ろの方", () => {
    let hit = 0;
    for (let no = 1; no <= 2000; no++) {
      const t = raceTakeAt(no, 100, 200);
      if (t === null) continue;
      hit++;
      expect(t).toBeGreaterThanOrEqual(100 + ORDER_RACE.from * 100);
      expect(t).toBeLessThan(200);
    }
    expect(hit / 2000).toBeGreaterThan(ORDER_RACE.share - 0.05);
    expect(hit / 2000).toBeLessThan(ORDER_RACE.share + 0.05);
    expect(raceTakeAt(1, 0, 100, 0)).toBeNull();
  });

  it("慣れるまでは取られない", () => {
    expect(raceShare(0)).toBe(0);
    expect(raceShare(ORDER_RACE.after)).toBe(ORDER_RACE.share);
  });

  it("取られた注文は少しの間見せてから消え、受けられない", () => {
    const f = new OrderFeed();
    let no = 0;
    let found: number | null = null;
    for (let t = 0; t < 600 && found === null; t += 0.5) {
      f.tick(t, () => ++no, order, 1, 1);
      const x = f.items.find((i) => i.takenAt !== undefined);
      if (x) {
        found = x.order.no;
        expect(f.take(found)).toBeNull();
        expect(f.open().some((i) => i.order.no === found)).toBe(false);
        f.tick(t + ORDER_RACE.showS + 0.1, () => ++no, () => null, 1, 1);
        expect(f.items.some((i) => i.order.no === found)).toBe(false);
      }
    }
    expect(found).not.toBeNull();
  });

  it("みんな取られる設定でも、受けられる注文は keep 件より減らない（一覧が揃ってから）", () => {
    const f = new OrderFeed();
    let no = 0;
    let low = Infinity;
    for (let t = 0; t < 3000; t += 0.5) {
      f.tick(t, () => ++no, order, 1, 1);
      if (t > 300) low = Math.min(low, f.open().length);
    }
    expect(low).toBeGreaterThanOrEqual(ORDER_RACE.keep);
  });

  it("届く間隔を縮めて補うので、受けられる件数の平均は取り合いが無い時とほぼ同じ", () => {
    const base = run(0, 1);
    const race = run(ORDER_RACE.share, raceGapFactor());
    expect(race.taken).toBeGreaterThan(0);
    expect(race.open).toBeGreaterThan(base.open * 0.9);
  });
});
