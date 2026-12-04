// 配達員の顔・名前・働く辺りの指示・地図の位置（2026-12-04 のユーザーの指定）
import { describe, expect, it } from "vitest";
import { allocate, applicants, AREA, areaCheck, areaOf, Arena, createEconomy, estimate, hire, openCompany, sanitizeEconomy, setArea } from "../src/shared/economy.ts";
import { crewLooks, crewName } from "../src/shared/crew-looks.ts";
import { crewSpots } from "../src/shared/crew-work.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（3.6km 四方、中心が原点） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  const rect = { x0: -1800, z0: -1800, x1: 1800, z1: 1800 };
  return new Arena(pts, rect, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}
const TODAY = 20_000;

describe("配達員の顔と名前", () => {
  it("同じ種と id なら同じ顔・名前。id が違えば多くは違う", () => {
    expect(crewLooks(7, "a1-0")).toEqual(crewLooks(7, "a1-0"));
    expect(crewName(7, "a1-0")).toEqual(crewName(7, "a1-0"));
    const names = new Set(Array.from({ length: 30 }, (_, i) => crewName(7, `a${i}-0`).ja));
    expect(names.size).toBeGreaterThan(20);
    const n = crewName(7, "a1-0");
    expect(n.ja).toMatch(/^\S+ \S+$/);
    expect(n.en).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
  });
});

describe("働く辺りの指示", () => {
  const arena = town();
  const snap = (work?: { at: string; w: number }[]) => [
    { id: "a", depots: ["c10_10"], staff: 8, trust: 1, price: 520, policy: "fast" as const, cap: 200, reach: 1, daily: 0, ...(work ? { work } : {}) },
    { id: "b", depots: ["c20_20"], staff: 8, trust: 1, price: 520, policy: "fast" as const },
  ];
  const at = (n: string) => arena.index.get(n)!;

  it("指示が無ければ前と同じ割り振り", () => {
    const x = allocate(arena, snap(), TODAY, 1);
    const y = allocate(arena, snap([]), TODAY, 1);
    expect(Array.from(y.served)).toEqual(Array.from(x.served));
  });

  it("指示した辺りの注文が増え、営業所の周りは減る", () => {
    const x = allocate(arena, snap(), TODAY, 1);
    const y = allocate(arena, snap([{ at: "c18_18", w: 0.5 }]), TODAY, 1);
    const K = 2;
    expect(y.served[at("c18_18") * K]).toBeGreaterThan(x.served[at("c18_18") * K] * 2);
    expect(y.served[at("c10_10") * K]).toBeLessThan(x.served[at("c10_10") * K]);
  });

  it("営業所から AREA.range より遠い丁目は指示できない。全体の指示は個別の指示を消す", () => {
    const s = createEconomy(arena, 7, TODAY);
    const c = openCompany(arena, s, TODAY, "c3_3", "テスト", 2_000_000)!;
    s.player.company = c.id;
    for (const a of applicants(s, c, TODAY)) hire(s, c, TODAY, a.id);
    expect(c.crew!.length).toBeGreaterThan(1);
    expect(areaCheck(arena, c, "c5_5")).toBeNull();
    expect(areaCheck(arena, c, "c25_25")).not.toBeNull();
    expect(AREA.range).toBeGreaterThan(0);
    const [m1, m2] = c.crew!;
    expect(setArea(arena, c, m1.id, "c5_5")).toBe(true);
    expect(setArea(arena, c, m1.id, "c25_25")).toBe(false);
    expect(areaOf(c, m1)).toBe("c5_5");
    expect(areaOf(c, m2)).toBeNull();
    // 保存して読み直しても残る
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(back.companies.find((x) => x.id === c.id)!.crew!.find((x) => x.id === m1.id)!.area).toBe("c5_5");
    // 指示で今日の見込みが変わる
    const before = estimate(arena, s, c, TODAY);
    setArea(arena, c, null, "c6_3");
    expect(c.area).toBe("c6_3");
    expect(areaOf(c, m1)).toBe("c6_3");
    const after = estimate(arena, s, c, TODAY);
    // 運べる件数いっぱいでも、取れる注文（運ぶ + あふれ）は変わる
    expect(after.served + after.lost).not.toBeCloseTo(before.served + before.lost, 3);
    setArea(arena, c, null, null);
    expect(c.area).toBeUndefined();
  });

  it("地図の位置は時刻から決まり、働く辺りの近くにいる。働く時間の外は営業所", () => {
    const s = createEconomy(arena, 7, TODAY);
    const c = openCompany(arena, s, TODAY, "c3_3", "テスト", 2_000_000)!;
    for (const a of applicants(s, c, TODAY)) hire(s, c, TODAY, a.id);
    setArea(arena, c, null, "c8_8");
    const p = arena.chomes[arena.index.get("c8_8")!];
    // 世界の昼（日本時間の正午ごろの実時刻を探す）
    let noon = 0;
    for (let t = 1_760_000_000_000; t < 1_760_000_000_000 + 4 * 3600_000; t += 60_000) {
      const sp = crewSpots(arena, c, TODAY, t, s.seed);
      if (!sp[0].off) {
        noon = t;
        break;
      }
    }
    expect(noon).toBeGreaterThan(0);
    const a = crewSpots(arena, c, TODAY, noon, s.seed);
    expect(crewSpots(arena, c, TODAY, noon, s.seed)).toEqual(a);
    expect(a.length).toBe(c.crew!.length);
    for (const x of a) expect(Math.hypot(x.x - p.x, x.z - p.z)).toBeLessThan(800);
  });
});

describe("順位表からのスカウト", () => {
  const arena = town();
  it("成績から日給が決まり、雇うと順位から消える。速さは稼ぐ人ほど速い", async () => {
    const { scout, scoutOffer, soloRecordOf, soloRiders, SOLO_IDS, SCOUT } = await import("../src/shared/solo-riders.ts");
    const s = createEconomy(arena, 7, TODAY);
    const c = openCompany(arena, s, TODAY, "c3_3", "テスト", 2_000_000)!;
    const list = soloRiders(s.seed, TODAY);
    expect(list.length).toBeGreaterThan(0);
    const name = list[0].name;
    const o = scoutOffer(s.seed, name, TODAY)!;
    expect(o.wage).toBeGreaterThanOrEqual(SCOUT.wageMin);
    expect(soloRecordOf(s.seed, name, TODAY)!.days).toBeGreaterThan(0);
    expect(scout(s, c, TODAY, name)).toBe(true);
    expect(scout(s, c, TODAY, name)).toBe(false);
    expect(crewName(s.seed, o.id).ja).toBe(name);
    const hired = new Set(c.crew!.map((x) => x.id));
    expect(soloRiders(s.seed, TODAY, hired).some((e) => e.name === name)).toBe(false);
    // 稼ぎの基が大きい人ほど速い（1 か月の売上と速さの順が大きくはずれない）
    const rows = SOLO_IDS.map((n) => ({ o: scoutOffer(s.seed, n, TODAY), r: soloRecordOf(s.seed, n, TODAY)! })).filter((x) => x.o && x.r.days >= 8);
    const top = [...rows].sort((a, b) => b.r.month / b.r.days - a.r.month / a.r.days)[0];
    const low = [...rows].sort((a, b) => a.r.month / a.r.days - b.r.month / b.r.days)[0];
    expect(top.o!.speed).toBeGreaterThan(low.o!.speed);
  });
});
