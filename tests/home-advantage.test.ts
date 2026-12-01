import { describe, expect, it } from "vitest";
import { allocate, Arena, createEconomy, HANDS, homeCode, homesAt, sanitizeEconomy, type Snap, stepDay, territory } from "../src/shared/economy.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（hands.test.ts と同じ） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}
const arena = town();
const TODAY = 20_000;
const C = arena.chomes.length;

describe("地元の強み（経営と縄張り争いの草案 19.2、R11 a）", () => {
  const two: Snap[] = [
    { id: "a", depots: ["c10_10"], staff: 5, trust: 1, price: 520, policy: "fast" },
    { id: "b", depots: ["c10_11"], staff: 5, trust: 1, price: 520, policy: "fast" },
  ];
  /** c10_10 だけ a（0 番）が持ち主 */
  const home = (() => {
    const h = Array(C).fill(".");
    h[arena.index.get("c10_10")!] = "a";
    return h.join("");
  })();
  const ratio = (h: string | undefined, chome: string) => {
    const a = allocate(arena, two, TODAY, 3, h);
    const c = arena.index.get(chome)!;
    return a.served[c * 2] / a.served[c * 2 + 1];
  };

  it("前の日に持っていた丁目だけ、取りやすさが homeFactor 倍", () => {
    expect(ratio(home, "c10_10") / ratio(undefined, "c10_10")).toBeCloseTo(HANDS.homeFactor, 6);
    // 持っていない丁目は変わらない
    expect(ratio(home, "c11_10")).toBeCloseTo(ratio(undefined, "c11_10"), 9);
  });

  it("持ち主の文字列が場の丁目の数と合わなければ使わない", () => {
    expect(ratio(home.slice(1), "c10_10")).toBeCloseTo(ratio(undefined, "c10_10"), 9);
  });

  it("1 日の締めで、前の日の縄張りの持ち主を履歴に残し、保存しても消えない", () => {
    const s = createEconomy(arena, 7, TODAY);
    // 締める前の業者の並びで、前の日の持ち主を計算しておく（締めの中で廃業すると並びが変わるため）
    const ids = s.companies.filter((c) => c.closed === null).map((c) => c.id);
    const want = homeCode(arena, s, s.day, ids);
    expect(want).toHaveLength(C);
    stepDay(arena, s);
    const h = s.history.at(-1)!;
    expect(h.home).toBe(want);
    // 1 丁目に 1 文字。持ち主は履歴の業者の並びの番号
    for (let c = 0; c < C; c++) {
      const k = h.home!.charCodeAt(c) - 97;
      if (h.home![c] !== ".") expect(k).toBeLessThan(h.snaps.length);
    }
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(back.history.at(-1)!.home).toBe(h.home);
  });

  it("持ち主は territory（市場の縄張り）と同じ決め方", () => {
    const s = createEconomy(arena, 7, TODAY);
    const t = territory(arena, s, s.day, new Map());
    const homes = homesAt(arena, s, s.day);
    let n = 0;
    t.owner.forEach((e, c) => {
      if (e < 0 || t.entities[e].id === "self") return;
      expect(homes.get(t.entities[e].id)).toContain(arena.chomes[c].name);
      n++;
    });
    expect([...homes.values()].reduce((p, l) => p + l.length, 0)).toBe(n);
  });

  it("倍率 1 なら持ち主を残さない（前の形の割り振りと同じ）", () => {
    const was = HANDS.homeFactor;
    HANDS.homeFactor = 1;
    try {
      const s = createEconomy(arena, 7, TODAY);
      expect(s.history.every((h) => h.home === undefined)).toBe(true);
    } finally {
      HANDS.homeFactor = was;
    }
  });
});
