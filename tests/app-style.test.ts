// 出前アプリの得意（アプリの奪い合いの草案 13 章）
import { describe, expect, it } from "vitest";
import { classifyOrder, FAR_DISTANCE, LINEUP_STYLES, nextStyle, STYLE_FROM, styleFromCounts, styleReward } from "../src/shared/app-style.ts";
import { Arena, createEconomy, MONTH, recordStyle, sanitizeEconomy, styleCountsOf } from "../src/shared/economy.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}

describe("出前アプリの得意", () => {
  it("届けた注文の種類: 頼み事・遠距離（小包か碁盤の中で遠い）・島全般（碁盤の外）・都心の出前。車の荷は数えない", () => {
    expect(classifyOrder({ kind: "shopping", distance: 300 }, false)).toBe("errand");
    expect(classifyOrder({ kind: "papers", distance: 3000 }, true)).toBe("errand");
    expect(classifyOrder({ kind: "parcel", distance: 500 }, false)).toBe("far");
    expect(classifyOrder({ kind: "meal", distance: FAR_DISTANCE }, false)).toBe("far");
    expect(classifyOrder({ kind: "meal", distance: 800 }, true)).toBe("island");
    expect(classifyOrder({ kind: "meal", distance: 3000 }, true)).toBe("island");
    expect(classifyOrder({ kind: "meal", distance: 800 }, false)).toBe("city");
    expect(classifyOrder({ kind: "cargo", distance: 800 }, false)).toBeNull();
  });

  it("自分のアプリの得意は、件数が足りて、いちばん多い種類が 4 割以上の時だけ決まる", () => {
    expect(styleFromCounts({ city: STYLE_FROM.min - 1 }).style).toBeNull();
    expect(styleFromCounts({ city: 12, far: 5, island: 5 }).style).toBe("city");
    // 3 割ずつに散ると得意なし
    expect(styleFromCounts({ city: 8, far: 8, island: 7, errand: 7 }).style).toBeNull();
  });

  it("得意に合う注文だけ報酬が上がる（10 円単位）", () => {
    expect(styleReward(1000, "city", "city")).toBe(1100);
    expect(styleReward(1000, "city", "far")).toBe(1000);
    expect(styleReward(1000, null, "city")).toBe(1000);
  });

  it("新しく出るアプリは、開いているアプリに無い得意から", () => {
    expect(nextStyle(["city", "island", "errand"], 0)).toBe("far");
    expect(LINEUP_STYLES).toContain(nextStyle([...LINEUP_STYLES], 5));
  });

  it("始めの 4 つのアプリは得意が別々で、保存して読み直しても残る。届けた種類は 1 か月分を数える", () => {
    const arena = town();
    const s = createEconomy(arena, 7, 20_000);
    const styles = s.companies.filter((c) => c.closed === null).map((c) => c.style);
    expect(new Set(styles)).toEqual(new Set(LINEUP_STYLES));
    recordStyle(s, 20_000, "city");
    recordStyle(s, 20_000, "city");
    recordStyle(s, 20_001, "far");
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(back.companies.map((c) => c.style)).toEqual(s.companies.map((c) => c.style));
    expect(styleCountsOf(back, 20_001)).toEqual({ city: 2, far: 1 });
    expect(styleCountsOf(back, 20_000 + MONTH)).toEqual({ far: 1 });
  });
});
