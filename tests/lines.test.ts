import { describe, expect, it } from "vitest";
import { advance, Arena, type Company, createEconomy, haulCtx, kindOf, LINE_HANDS, LINE_RULES, sanitizeEconomy, territory, OLD_LINEUP } from "../src/shared/economy.ts";
import { HAUL, haulDay, idleTrucks } from "../src/shared/hauls.ts";
import { bidRatioOf, bidResult, focusOf, lineCap, nextFocus, START_FOCUS } from "../src/shared/lines.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（economy.test.ts と同じ。地区は東西 3・南北 2） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}

const arena = town();
const TODAY = 20_000;
const npcs = (s: ReturnType<typeof createEconomy>) => s.companies.filter((c) => !c.player && c.closed === null);

describe("NPC の業態（業態の草案 B-3）", () => {
  it("始めの 8 社は、大手 2 社が総合、中堅が運輸 2・長距離 1、個人が町の配達。運輸は軽バン、長距離は 2 トンを持って始める", () => {
    const s = createEconomy(arena, 7, TODAY - 200, OLD_LINEUP);
    // 作った時（進める前）の得意は START_FOCUS の順
    expect(s.companies.slice(0, 8).map((c) => c.focus)).toEqual(START_FOCUS.slice(0, s.companies.slice(0, 8).length));
    const now = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    for (const c of npcs(now)) {
      const f = focusOf(c);
      // 町の配達が得意の NPC は便も運輸の車も持たない
      if (f === "town") {
        expect(c.hauls ?? []).toHaveLength(0);
        expect(c.isleCars).toBeUndefined();
      }
      if (f === "island") expect(c.hauls ?? []).toHaveLength(0);
      if (f === "long") expect(c.isleCars).toBeUndefined();
    }
    expect(npcs(now).filter((c) => focusOf(c) === "island").length).toBeGreaterThanOrEqual(1);
  });

  it("便・運輸の車の上限は得意と大きさで決まる", () => {
    const c = { id: "x", staff: 8, depots: ["c1_1"], focus: "town" } as unknown as Company;
    expect(lineCap(c, "hauls", kindOf)).toBe(0);
    c.focus = "long";
    expect(lineCap(c, "hauls", kindOf)).toBe(LINE_RULES.long.hauls[1]);
    c.focus = "island";
    expect(lineCap(c, "isle", kindOf)).toBe(LINE_RULES.island.isle[1]);
    // 大きさには運転手も数える（運輸の車 12 台で配達員 8 人なら大手）
    c.isleCars = { van: 12 };
    expect(lineCap(c, "isle", kindOf)).toBe(LINE_RULES.island.isle[2]);
    c.player = true;
    expect(lineCap(c, "isle", kindOf)).toBe(0);
  });

  it("新しく出る業者は足りない得意に寄せる。前の保存の業者は持っている物から得意を決める", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    for (const c of s.companies) c.focus = "town";
    expect(nextFocus(s)).toBe("island");
    s.companies[0].focus = "island";
    s.companies[1].focus = "island";
    expect(nextFocus(s)).toBe("long");
    const old = { id: "o", isleCars: { van: 1 } } as unknown as Company;
    expect(focusOf(old)).toBe("island");
    expect(focusOf({ id: "o", hauls: [{}] } as unknown as Company)).toBe("long");
    expect(focusOf({ id: "o" } as unknown as Company)).toBe("town");
  });

  it("長距離: 入札に負けると運賃の割合を下げ（下限まで）、勝つと戻す。町の配達が得意の NPC は動かさない", () => {
    const c = { id: "x", focus: "long" } as unknown as Company;
    bidResult(c, 1, false);
    expect(bidRatioOf(c, 1)).toBeCloseTo(1 - LINE_HANDS.bidStep, 6);
    for (let i = 0; i < 10; i++) bidResult(c, 1, false);
    expect(bidRatioOf(c, 1)).toBe(LINE_HANDS.bidFloor);
    for (let i = 0; i < 10; i++) bidResult(c, 1, true);
    expect(c.bidRatio).toBeUndefined();
    const t = { id: "t", focus: "town" } as unknown as Company;
    bidResult(t, 1, false);
    expect(t.bidRatio).toBeUndefined();
  });

  it("長距離: 空いた 2 トンを 1 台は売らずに持っておく", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    const c = npcs(s).find((x) => focusOf(x) === "long") ?? npcs(s)[0];
    c.focus = "long";
    delete c.hauls;
    c.fleet = { truck: 2 };
    for (let d = 0; d < 3 * HAUL.sellIdleDays; d++) haulDay(s.seed, c, TODAY + d, haulCtx());
    expect(c.fleet.truck).toBe(1);
    expect(idleTrucks(c, "truck")).toBe(1);
  });

  it("運輸・長距離が得意の NPC は、町の配達の取り分が低くても廃業しない。運輸が得意の NPC は荷主の近くに営業所を出す", () => {
    const was = LINE_HANDS.reach;
    LINE_HANDS.reach = 1;
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    expect((s.news ?? []).some((n) => /の近くの.+に営業所（運輸）/.test(n.text))).toBe(true);
    advance(arena, s, TODAY + 40);
    LINE_HANDS.reach = was;
    for (const c of npcs(s)) if (focusOf(c) !== "town" && focusOf(c) !== "mixed") expect(c.lowDays).toBe(0);
    // 長距離・運輸の運賃が順位に入り、得意の業者の業態の札が付く
    const t = territory(arena, s, TODAY + 40, new Map());
    const lines = new Set(t.entities.map((e) => e.line));
    expect(lines.has("town")).toBe(true);
  });

  it("得意と入札の割合・運べる数を超えた日は保存して読み直せる", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    const c = npcs(s)[0];
    c.bidRatio = 0.9;
    c.isleFull = 2;
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(back.companies.map((x) => [x.focus, x.bidRatio, x.isleFull])).toEqual(s.companies.map((x) => [x.focus, x.bidRatio, x.isleFull]));
  });
});
