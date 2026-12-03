import { describe, expect, it } from "vitest";
import { Arena, createEconomy, type Ledger, lineOf, MONTH, sanitizeEconomy, territory, OLD_LINEUP } from "../src/shared/economy.ts";
import { nextRival, rivalLine, salesOrder } from "../src/shared/news.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（economy.test.ts と同じ） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}

const row = (day: number, fsales: number): Ledger => ({ day, sales: 0, served: 0, lost: 0, own: 0, ownCount: 0, wages: 0, depots: 0, vehicles: 0, dist: 0, fsales, fuel: 0, fee: 0, trips: 0, late: 0, dropped: 0, cash: 0 });
const zero = { week: 0, month: 0 };

describe("業態ごとの売上（業態の草案 B-0）", () => {
  const arena = town();
  const TODAY = 20_000;

  it("業態は 1 か月の売上の 6 割以上を占める物。届かなければ総合、売上が無ければ町の配達", () => {
    expect(lineOf({ town: { week: 0, month: 60 }, island: zero, long: { week: 0, month: 40 } })).toBe("town");
    expect(lineOf({ town: { week: 0, month: 40 }, island: zero, long: { week: 0, month: 60 } })).toBe("long");
    expect(lineOf({ town: { week: 0, month: 41 }, island: zero, long: { week: 0, month: 59 } })).toBe("mixed");
    expect(lineOf({ town: zero, island: zero, long: zero })).toBe("town");
  });

  it("順位の売上に便の運賃（締めた日の収支と、締める前の今日の分）が入る。窓の外の日は入らない", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    // NPC の便（B-1）は外して、収支の運賃だけを見る
    for (const x of s.companies) delete x.hauled;
    const t0 = territory(arena, s, TODAY, new Map());
    const c = s.companies.find((x) => x.closed === null)!;
    const before = t0.entities.find((e) => e.id === c.id)!;
    expect(before.byLine.long).toEqual(zero);
    expect(before.byLine.island).toEqual(zero);
    expect(before.salesWeek).toBe(before.byLine.town.week);
    c.ledger = [row(TODAY - MONTH, 999_999), row(TODAY - 10, 200_000), row(TODAY - 1, 300_000)];
    c.freight = [{ day: TODAY, sales: 50_000, fuel: 0, fee: 0, trips: 1, late: 0, dropped: 0 }, { day: TODAY + 1, sales: 77_777, fuel: 0, fee: 0, trips: 1, late: 0, dropped: 0 }];
    const t = territory(arena, s, TODAY, new Map());
    const e = t.entities.find((x) => x.id === c.id)!;
    expect(e.byLine.long).toEqual({ week: 350_000, month: 550_000 });
    expect(e.byLine.town).toEqual(before.byLine.town);
    expect(e.salesWeek).toBe(e.byLine.town.week + 350_000);
    expect(e.salesMonth).toBe(e.byLine.town.month + 550_000);
    // 昨日までの縄張りには今日の分が入らない
    const y = territory(arena, s, TODAY - 1, new Map()).entities.find((x) => x.id === c.id)!;
    expect(y.byLine.long.week).toBe(300_000);
  });

  it("便で売上が大きい業者は業態が長距離になり、順位・次に抜く相手も全体の売上で数える", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    const t0 = territory(arena, s, TODAY, new Map());
    const order0 = salesOrder(t0);
    const last = t0.entities[order0.filter((i) => t0.entities[i].kind !== "player").at(-1)!];
    const top = t0.entities[order0[0]];
    const c = s.companies.find((x) => x.id === last.id)!;
    // 1 週の運賃で 1 位を抜く
    c.ledger = [row(TODAY - 1, top.salesWeek + 10 * top.salesMonth)];
    const t = territory(arena, s, TODAY, new Map());
    const e = t.entities.find((x) => x.id === c.id)!;
    expect(e.line).toBe("long");
    expect(t.entities[salesOrder(t)[0]].id).toBe(c.id);
    expect(nextRival(t, c.id)).toBeNull();
    expect(rivalLine(arena, t, c.id)).toContain("売上 1 週 1 位");
    // 2 位になった前の 1 位から見ると、次に抜く相手は便の業者
    const r = nextRival(t, top.id)!;
    expect(r.id).toBe(c.id);
    expect(r.gapSales).toBe(e.salesWeek - t.entities.find((x) => x.id === top.id)!.salesWeek);
    // 運賃の無い業者は町の配達
    expect(t.entities.find((x) => x.id === top.id)!.line).toBe("town");
  });

  it("収支は 1 か月残り、保存して読み直せる。前の保存（14 日）も読める", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    const c = s.companies.find((x) => x.closed === null)!;
    c.player = true;
    c.ledger = Array.from({ length: MONTH + 5 }, (_, i) => row(TODAY - MONTH - 5 + i, 1000 + i));
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    const l = back.companies.find((x) => x.id === c.id)!.ledger!;
    expect(l).toHaveLength(MONTH);
    expect(l.at(-1)!.fsales).toBe(1000 + MONTH + 4);
    c.ledger = c.ledger.slice(-14);
    const old = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(old.companies.find((x) => x.id === c.id)!.ledger).toHaveLength(14);
  });
});
