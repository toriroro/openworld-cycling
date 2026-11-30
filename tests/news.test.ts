import { describe, expect, it } from "vitest";
import { Arena, createEconomy, type EconomyState, recordPlayer, sanitizeEconomy, SELF, territory, type Territory } from "../src/shared/economy.ts";
import { closeFights, closeMask, NEWS_DAYS, nextRival, pushNews, territoryNews } from "../src/shared/news.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";
import { Market } from "../src/sim/market.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（economy.test.ts と同じ） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}

/** 3 丁目・2 業者の小さな縄張りを手で作る */
function mini(owner: number[], sales: number[], lead: number[] = [10, 10, 10], second: number[] = [1, 1, 1]): Territory {
  return {
    day: 0,
    owner: Int16Array.from(owner),
    runner: Int16Array.from(owner.map((o) => (o === 0 ? 1 : 0))),
    lead: Float32Array.from(lead),
    second: Float32Array.from(second),
    entities: ["a", "b"].map((id, i) => ({ id, name: `${id}便`, color: "#000", kind: "mid" as const, staff: 5, salesWeek: sales[i], salesMonth: sales[i] * 4, byLine: { town: { week: sales[i], month: sales[i] * 4 }, island: { week: 0, month: 0 }, long: { week: 0, month: 0 } }, line: "town" as const, chomes: owner.filter((o) => o === i).length, area: owner.filter((o) => o === i).length * 100 })),
  };
}

const arena3 = { chomes: ["x1", "x2", "x3"].map((name) => ({ name, x: 0, z: 0, base: 1, area: 100 })) } as unknown as Arena;

describe("縄張り争いの速報（経営と縄張り争いの草案 4.2、R-1）", () => {
  it("取った・取られた丁目を相手ごとに 1 行にする", () => {
    const prev = mini([1, 1, 0], [100, 200]);
    const cur = mini([0, 0, 1], [100, 200]);
    const n = territoryNews(arena3, prev, cur, "a", 5);
    const took = n.find((x) => x.kind === "took")!;
    const lost = n.find((x) => x.kind === "lost")!;
    expect(took.text).toBe("x1・x2を取った（b便から）");
    expect(took.chomes).toEqual(["x1", "x2"]);
    expect(lost.text).toBe("x3をb便に取られた");
    expect(n.every((x) => x.day === 5)).toBe(true);
  });

  it("売上 1 週の順位が上がると、抜いた相手を出す。商圏面積の 1 位の入れ替わりも出す", () => {
    const prev = mini([1, 1, 0], [100, 200]);
    const cur = mini([0, 0, 1], [300, 200]);
    const n = territoryNews(arena3, prev, cur, "a", 5);
    expect(n.find((x) => x.kind === "rank")?.text).toBe("売上 1 週で 2 位 → 1 位（b便を抜いた）");
    expect(n.find((x) => x.kind === "top")?.text).toBe("商圏面積の 1 位が b便 → a便");
    const down = territoryNews(arena3, cur, prev, "a", 6);
    expect(down.find((x) => x.kind === "rank")?.text).toBe("売上 1 週で 1 位 → 2 位（b便に抜かれた）");
  });

  it("変わらなければ何も出さない", () => {
    const t = mini([0, 1, 1], [100, 200]);
    expect(territoryNews(arena3, t, t, "a", 5)).toEqual([]);
  });

  it("接戦: 自分が 1 番か 2 番で、差が 1 割以内の丁目。次に抜く相手は売上 1 週で一つ上", () => {
    const t = mini([0, 1, 1], [100, 200], [10, 10, 10], [9.5, 9, 5]);
    const f = closeFights(arena3, t, "a");
    expect(f.map((x) => [x.chome, x.leading])).toEqual([
      ["x1", true],
      ["x2", false],
    ]);
    expect(Array.from(closeMask(t))).toEqual([1, 1, 0]);
    expect(nextRival(t, "a")).toMatchObject({ rank: 2, name: "b便", gapSales: 100, gapChomes: 1 });
    expect(nextRival(t, "b")).toBeNull();
  });

  it("速報は 28 日より前を捨てる", () => {
    const s = { news: [] } as unknown as EconomyState;
    pushNews(s, { day: 1, kind: "depot", text: "a" });
    pushNews(s, { day: 1 + NEWS_DAYS, kind: "depot", text: "b" });
    expect(s.news!.map((x) => x.text)).toEqual(["b"]);
  });

  it("縄張りに 2 番手と件数が入る", () => {
    const arena = town();
    const s = createEconomy(arena, 7, 20_000);
    const t = territory(arena, s, s.day, new Map());
    for (let i = 0; i < arena.chomes.length; i++) {
      expect(t.lead[i]).toBeGreaterThanOrEqual(t.second[i]);
      if (t.runner[i] >= 0) expect(t.runner[i]).not.toBe(t.owner[i]);
    }
  });

  it("市場を進めると、業者の手と自分の丁目の取り合いが速報に入り、保存して読み直しても同じ", () => {
    const arena = town();
    const today = 20_000;
    const m = new Market(arena, 7, today, null);
    // 自分（個人）で 1 丁目にたくさん届けて、その丁目を取る
    for (let i = 0; i < 400; i++) recordPlayer(m.state, today, "c0_0", 500);
    m.update(today + 3);
    const news = m.state.news ?? [];
    expect(news.some((x) => x.kind === "took" && x.chomes?.includes("c0_0") && x.mine)).toBe(true);
    expect(m.fresh.length).toBeGreaterThan(0);
    expect(m.fresh.every((x) => x.day >= today)).toBe(true);
    expect(m.ownerOf("c0_0")?.id).toBe(SELF);
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(m.state)))!;
    expect(back.news).toEqual(news);
    // 同じ種・同じ進め方なら同じ速報
    const m2 = new Market(arena, 7, today, null);
    for (let i = 0; i < 400; i++) recordPlayer(m2.state, today, "c0_0", 500);
    m2.update(today + 3);
    expect(m2.state.news).toEqual(news);
  });

  it("NPC の営業所・区分・廃業・開業が速報に入る（長く進めた時）", () => {
    const arena = town();
    const m = new Market(arena, 7, 20_000, null);
    m.update(20_000 + 120);
    const kinds = new Set((m.state.news ?? []).map((x) => x.kind));
    expect(kinds.size).toBeGreaterThan(0);
    for (const x of m.state.news ?? []) expect(x.day).toBeGreaterThan(20_000 + 119 - NEWS_DAYS);
  });
});
