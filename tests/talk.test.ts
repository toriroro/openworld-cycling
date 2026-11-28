// NPC の言葉（配達の草案 38.2）
import { describe, expect, it } from "vitest";
import { talkHash, talkLine, talkLook } from "../src/shared/talk.ts";

describe("NPC の言葉", () => {
  it("同じ人・同じ場面なら同じ言葉、行き先と期限が入る", () => {
    const a = talkLine({ scene: "request", seed: 42, kind: "papers", dest: "北3条西2丁目", minutes: 12 })!;
    const b = talkLine({ scene: "request", seed: 42, kind: "papers", dest: "北3条西2丁目", minutes: 12 })!;
    expect(a).toEqual(b);
    expect(a.who).toBe("頼む人");
    expect(a.line).toContain("北3条西2丁目");
    expect(a.line).toContain("12 分");
    expect(a.line).not.toMatch(/\{|\}/);
  });

  it("人が変わると言い方が変わることがある（種で選ぶ）", () => {
    const lines = new Set<string>();
    for (let s = 0; s < 40; s++) lines.add(talkLine({ scene: "ship", seed: s, dest: "南9条西9丁目", minutes: 20 })!.line);
    expect(lines.size).toBeGreaterThan(1);
  });

  it("受け渡しは早い・期限内・遅れで言葉が変わり、遅れは分が入る", () => {
    const early = talkLine({ scene: "dropoff", seed: 7, share: 0.3, lateMin: 0 })!.line;
    const late = talkLine({ scene: "dropoff", seed: 7, share: 1.2, lateMin: 3 })!.line;
    expect(early).toMatch(/早/);
    expect(late).toContain("3 分遅れ");
  });

  it("店は件数で言葉が変わる（常連の 1 件手前で、次から直接頼むと言う）", () => {
    expect(talkLine({ scene: "pickup", seed: 1, dest: "大通西4丁目", count: 2, regularAt: 3 })!.line).toContain("次から直接頼む");
    expect(talkLine({ scene: "pickup", seed: 1, dest: "大通西4丁目", count: 5, regularAt: 3 })!.line).toMatch(/いつも|また/);
    expect(talkLine({ scene: "pickup", seed: 1, dest: "大通西4丁目", count: 0, regularAt: 3 })!.line).toContain("大通西4丁目");
  });

  it("体力を戻す店は品と値段、車の荷には言葉が無い", () => {
    expect(talkLine({ scene: "rest", seed: 3, item: "牛丼 並", price: 480 })!.line).toMatch(/牛丼 並.*480 円/);
    expect(talkLine({ scene: "request", seed: 3, kind: "cargo" })).toBeNull();
  });

  it("見た目と種は決まった値（0 以上の整数）", () => {
    expect(talkLook(9)).toEqual(talkLook(9));
    for (let s = -5; s < 5; s++) expect(Number.isInteger(talkHash(s, 1)) && talkHash(s, 1) >= 0).toBe(true);
  });
  it("「横」で押された配達員: 1 回目と体力が尽きた時は必ず言い、ほかは時々。同じ人・同じ回数は同じ", () => {
    for (let s = 0; s < 20; s++) {
      expect(talkLine({ scene: "shoved", seed: s, count: 1, energy: 97 })?.who).toBe("配達員");
      expect(talkLine({ scene: "shoved", seed: s, count: 4, energy: 0 })!.line).toMatch(/速く走れない|脚が残ってない/);
    }
    let said = 0;
    for (let s = 0; s < 60; s++) if (talkLine({ scene: "shoved", seed: s, count: 2, energy: 94 })) said++;
    expect(said).toBeGreaterThan(5);
    expect(said).toBeLessThan(40);
    expect(talkLine({ scene: "shoved", seed: 5, count: 3, energy: 91 })).toEqual(talkLine({ scene: "shoved", seed: 5, count: 3, energy: 91 }));
  });
});
