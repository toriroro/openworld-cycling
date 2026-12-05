// 町並みの移り変わり（町並みの草案 2・3・5 章）: 敷地の記録、建て替えの決め方、会社の事務所、工事中のクレーン
import { describe, expect, it } from "vitest";
import { lotRecord } from "../scripts/hokkaido/buildings.ts";
import { OFFICE, officeGoal, officeLotNow, officeStage } from "../src/shared/company-office.ts";
import { craneLayout } from "../src/render/building/styles.ts";
import { type LotBase, lotClosed, lotNow, TOWN } from "../src/shared/townscape.ts";

const lot = (seed: number, over: Partial<LotBase> = {}): LotBase => ({
  seed,
  x: (seed % 40) * 25 - 500,
  z: Math.floor(seed / 40) * 25 - 500,
  style: "house",
  floors: 2,
  w: 9,
  d: 9,
  roof: "gable",
  shop: false,
  zone: "home",
  ext: [1.5, 1.5, 4, 3],
  ...over,
});

describe("敷地の記録", () => {
  // 北が −z。建物は中心 (0, 0)、幅 10・奥行き 8、正面は +z（南）
  const tags = { "island:lot": "-10,-10,10,-10,10,10,-10,10", "island:streets": "2", "island:zone": "home" };
  it("建物の辺から敷地の境までの長さ（−幅・＋幅・正面・裏）", () => {
    const r = lotRecord(tags, 0, 0, 10, 8, 0, 1)!;
    expect(r.slice(0, 4)).toEqual([5, 5, 6, 6]);
  });
  it("通りに面した辺の印（南の辺 = 正面 → 4。東の辺 → +幅の 2）", () => {
    expect(lotRecord(tags, 0, 0, 10, 8, 0, 1)![5]).toBe(4);
    expect(lotRecord({ ...tags, "island:streets": "1" }, 0, 0, 10, 8, 0, 1)![5]).toBe(2);
    expect(lotRecord({ ...tags, "island:streets": "1,2" }, 0, 0, 10, 8, 0, 1)![5]).toBe(6);
  });
  it("敷地の無い建物は null", () => {
    expect(lotRecord({}, 0, 0, 10, 8, 0, 1)).toBeNull();
  });
});

describe("建て替え", () => {
  const lots = Array.from({ length: 1600 }, (_, i) => lot(i * 7919 + 13));
  it("始まりの日より前は生成したまま", () => {
    for (const b of lots.slice(0, 50)) {
      const n = lotNow(b, TOWN.epoch - 1);
      expect(n.gen).toBe(-1);
      expect(n.style).toBe("house");
    }
  });
  it("同じ日・同じ敷地なら同じ建物（保存に依らない）", () => {
    const day = TOWN.epoch + 400;
    for (const b of lots.slice(0, 100)) expect(lotNow(b, day)).toEqual(lotNow({ ...b }, day));
  });
  it("工事中は数 % に収まり、年が経つと建て替えた敷地が増える", () => {
    const at = (dd: number) => {
      let site = 0, rebuilt = 0;
      for (const b of lots) {
        const n = lotNow(b, TOWN.epoch + dd);
        if (n.site !== undefined) site++;
        if (n.gen >= 0) rebuilt++;
      }
      return { site: site / lots.length, rebuilt: rebuilt / lots.length };
    };
    const a = at(200), b = at(2000);
    expect(a.site).toBeGreaterThan(0.002);
    expect(a.site).toBeLessThan(0.06);
    expect(b.rebuilt).toBeGreaterThan(a.rebuilt);
  });
  it("工事は進み具合 0〜1 で、終わると建物が建つ", () => {
    const day0 = TOWN.epoch + 300;
    const b = lots.find((x) => lotNow(x, day0).site !== undefined)!;
    expect(b).toBeDefined();
    const n = lotNow(b, day0);
    expect(n.site).toBeGreaterThanOrEqual(0);
    expect(n.site).toBeLessThan(1);
    expect(lotClosed(b, day0)).toBe(true);
    expect(lotNow(b, day0 + TOWN.site.max + 1).site).toBeUndefined();
  });
  it("建て替えた建物は敷地からはみ出さない", () => {
    for (const b of lots) {
      const n = lotNow(b, TOWN.epoch + 1500);
      if (n.gen < 0 || n.vacant) continue;
      expect(n.du - n.w / 2).toBeGreaterThanOrEqual(-b.w / 2 - b.ext[0] - 1e-6);
      expect(n.du + n.w / 2).toBeLessThanOrEqual(b.w / 2 + b.ext[1] + 1e-6);
      expect(n.dv + n.d / 2).toBeLessThanOrEqual(b.d / 2 + b.ext[2] + 1e-6);
    }
  });
});

describe("会社の事務所", () => {
  it("人数と順位で段が上がる", () => {
    expect(officeGoal(3, false)).toBe("home");
    expect(officeGoal(OFFICE.staff.floor, false)).toBe("floor");
    expect(officeGoal(OFFICE.staff.floors, false)).toBe("floors");
    expect(officeGoal(OFFICE.staff.floors, true)).toBe("tower");
    // 1 位でも人が少なければ自社ビルにしない
    expect(officeGoal(OFFICE.staff.floor, true)).toBe("floor");
  });
  it("下の段へは人が半分を切った時だけ。自社ビルは手放さない", () => {
    expect(officeStage("floors", OFFICE.staff.floors - 1, false)).toBe("floors");
    expect(officeStage("floors", Math.floor(OFFICE.staff.floors * OFFICE.shrink) - 1, false)).toBe("floor");
    expect(officeStage("tower", 1, false)).toBe("tower");
  });
  it("自社ビルは工事の後に 30 階で建つ", () => {
    const b = lot(5, { style: "tenant", floors: 5, w: 30, d: 24, zone: "commercial", ext: [6, 6, 8, 8] });
    const o = { stage: "tower" as const, x: b.x, z: b.z, since: TOWN.epoch + 100 };
    const a = officeLotNow(b, o, o.since + 3);
    expect(a.site).toBeGreaterThan(0);
    const n = officeLotNow(b, o, o.since + OFFICE.tower.siteDays);
    expect(n.site).toBeUndefined();
    expect(n.style).toBe("office");
    expect(n.floors).toBe(OFFICE.tower.floors);
    expect(n.w).toBeLessThanOrEqual(OFFICE.tower.maxW);
  });
  it("入っている建物は建て替えない（入った日の建物のまま）", () => {
    const b = lot(77);
    const o = { stage: "home" as const, x: b.x, z: b.z, since: TOWN.epoch + 50 };
    const was = officeLotNow(b, o, o.since);
    for (const dd of [100, 500, 2000]) expect(officeLotNow(b, o, o.since + dd)).toEqual(was);
  });
});

describe("工事中のタワークレーン", () => {
  // 柱から腕の先・釣り合いの腕の端までが、敷地（建物の中心からの範囲）に収まる
  it("腕の先も釣り合いの腕も敷地からはみ出さない（道路や隣の上へ出さない）", () => {
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const h = (k: number) => (((i + 1) * 2654435761 * (k + 3)) >>> 0) / 4294967296;
      const hw = 4 + h(1) * 16, hd = 4 + h(2) * 14;
      const L = { u0: -hw - h(3) * 12, u1: hw + h(4) * 12, v0: -hd - h(5) * 30, v1: hd + h(6) * 8 };
      const c = craneLayout(hw, hd, L, h(7), h(8));
      const ends = [c.sgn * c.len, -c.sgn * c.back].map((d) => (c.alongU ? { u: c.u + d, v: c.v } : { u: c.u, v: c.v + d }));
      for (const p of [{ u: c.u, v: c.v }, ...ends]) {
        expect(p.u).toBeGreaterThanOrEqual(L.u0);
        expect(p.u).toBeLessThanOrEqual(L.u1);
        expect(p.v).toBeGreaterThanOrEqual(L.v0);
        expect(p.v).toBeLessThanOrEqual(L.v1);
      }
      // 柱は建物から 4m の内
      expect(Math.abs(c.u)).toBeLessThanOrEqual(hw + 4);
      expect(Math.abs(c.v)).toBeLessThanOrEqual(hd + 4);
      n++;
    }
    expect(n).toBe(2000);
  });
});
