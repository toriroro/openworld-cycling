// 島のオフィスビルの型（島の草案 15.26）と、地図の工場・倉庫の印（業態の草案 16 章）。
import { describe, expect, it } from "vitest";
import type { Kit, Out } from "../src/render/building/kit.ts";
import { Mesher, type Rect } from "../src/render/building/mesher.ts";
import { buildBuilding } from "../src/render/building/styles.ts";
import type { Building } from "../src/render/town-layout.ts";
import { AddressBook } from "../src/shared/world/address.ts";
import { BUILDING_REC, BUILDING_STYLES, type HokkaidoBuildings } from "../src/shared/world/hokkaido.ts";
import { ISLAND_INDUSTRY } from "../src/shared/world/island.ts";
import { DEPOT_KINDS, depotKindOf } from "../src/shared/work-places.ts";
import { StreetWork } from "../src/sim/street-work.ts";

const kinds = ["siding", "plaster", "cedar", "metal", "tile", "seam", "mortar", "tilewall", "lap", "trim", "atlas"] as const;

/** 窓・扉の絵は 1 つの四角、看板（横・縦）は別の四角にして、貼った看板を数える */
function kit() {
  const out = Object.fromEntries(kinds.map((k) => [k, new Mesher()])) as Out;
  const blank: Rect = [0, 0, 0.01, 0.01];
  const signs = new Set<Rect>();
  const sign = Array.from({ length: 32 }, (_, i): Rect => [0.5, i / 64, 0.51, i / 64 + 0.01]);
  const vsign = Array.from({ length: 16 }, (_, i): Rect => [0.7, i / 32, 0.71, i / 32 + 0.01]);
  for (const r of [...sign, ...vsign]) signs.add(r);
  let signed = 0;
  const panel = out.atlas.panel.bind(out.atlas);
  out.atlas.panel = (p, n, w, h, r, c, flip) => {
    if (signs.has(r)) signed++;
    panel(p, n, w, h, r, c, flip);
  };
  const tex = Object.fromEntries(kinds.map((k) => [k, 1.5])) as Kit["tex"];
  const cell = new Proxy({}, { get: () => blank }) as Kit["atlas"]["cell"];
  const k = { out, tex, atlas: { texture: null, cell, sign, vsign, signBg: Array(32).fill([1, 1, 1]) } } as unknown as Kit;
  return { k, out, signed: () => signed };
}

const office = (seed: number, floors: number, shop: boolean): Building => ({
  x: 0, z: 0, w: 32, d: 24, h: 4.4 + (floors - 1) * 3.6, angle: 0, tone: seed % 7, base: 0, top: 0, front: 1, gap: 5, roadY: 0,
  floors, roof: "flat", roofMat: "metal", wallMat: "siding", fence: false, seed, shop, style: "office", sign: seed % 32,
});

describe("オフィスビルの型（島の草案 15.26）", () => {
  it("型の番号は後ろに足した（記録の番号が変わらない）", () => {
    expect(BUILDING_STYLES.indexOf("tenant")).toBe(6);
    expect(BUILDING_STYLES.indexOf("strip")).toBe(7);
    expect(BUILDING_STYLES.indexOf("office")).toBe(8);
  });

  it("看板・袖看板が付かない。1 階が店の物だけ、1 階に看板の帯", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const a = kit();
      buildBuilding(a.k, office(seed, 8 + (seed % 13), false), { x: 0, y: 0, z: 0 });
      expect(a.signed()).toBe(0);
      const b = kit();
      buildBuilding(b.k, office(seed, 8 + (seed % 13), true), { x: 0, y: 0, z: 0 });
      expect(b.signed()).toBe(1);
    }
  });

  it("形が組み上がり、20 階でも三角形が 1 棟 4,000 以下", () => {
    let worst = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const a = kit();
      buildBuilding(a.k, office(seed, 20, seed % 2 === 0), { x: 0, y: 0, z: 0 });
      let n = 0;
      for (const k of kinds) {
        n += a.out[k].triangles;
        for (const v of a.out[k].pos) if (!Number.isFinite(v)) throw new Error(`${k}: 位置が数でない`);
      }
      worst = Math.max(worst, n);
    }
    expect(worst).toBeGreaterThan(200);
    expect(worst).toBeLessThan(4000);
  });
});

/** 建物の記録の入れ物の代わり（区画 250m。tests/supply.test.ts と同じ形） */
function fakeBuildings(recs: { x: number; z: number; style: (typeof BUILDING_STYLES)[number]; seed: number }[]): HokkaidoBuildings {
  const cell = 250;
  const data = new Float32Array(recs.length * BUILDING_REC);
  const cells: Record<string, [number, number]> = {};
  const sorted = [...recs].sort((a, b) => Math.floor(a.x / cell) - Math.floor(b.x / cell) || Math.floor(a.z / cell) - Math.floor(b.z / cell));
  sorted.forEach((r, i) => {
    const o = i * BUILDING_REC;
    data[o] = r.x;
    data[o + 1] = r.z;
    data[o + 12] = BUILDING_STYLES.indexOf(r.style);
    data[o + 15] = r.seed;
    const k = `${Math.floor(r.x / cell)},${Math.floor(r.z / cell)}`;
    if (cells[k]) cells[k][1]++;
    else cells[k] = [i, 1];
  });
  return { index: { cell, rec: BUILDING_REC, cells }, data, cell: (cx: number, cz: number) => cells[`${cx},${cz}`] ?? null } as unknown as HokkaidoBuildings;
}

describe("地図の工場・倉庫の印（業態の草案 16 章）", () => {
  const recs: { x: number; z: number; style: (typeof BUILDING_STYLES)[number]; seed: number }[] = [];
  // 工業地帯の strip 型 20 棟（南北に長く並ぶ）、工業地帯の外の strip 型（大型店）、工業地帯の中の家
  for (let k = 0; k < 20; k++) recs.push({ x: 1060 + (k % 5) * 120, z: -1900 + Math.floor(k / 5) * 1000, style: "strip", seed: 700_000 + k });
  recs.push({ x: 300, z: 0, style: "strip", seed: 600_001 });
  recs.push({ x: 1200, z: 40, style: "house", seed: 600_002 });
  const sw = () => new StreetWork({ roads: new Map() }, fakeBuildings(recs), new AddressBook([]), () => true);

  it("工業地帯の中の strip 型だけを、種類の名前と工場・倉庫の別で出す", () => {
    const list = sw().depotMarks({ ...ISLAND_INDUSTRY }, () => true, 1);
    expect(list.length).toBe(20);
    for (const m of list) {
      expect(m.x).toBeGreaterThanOrEqual(ISLAND_INDUSTRY.x0);
      expect(DEPOT_KINDS.some((d) => d.name === m.name)).toBe(true);
      expect(m.kind).toBe(m.name.endsWith("工場") ? "factory" : "warehouse");
    }
    // 種類は建物の種から（注文の受け取りの名前と同じ）
    const first = recs[0];
    const m = list.find((p) => p.x === first.x && p.z === first.z)!;
    expect(m.name).toBe(DEPOT_KINDS[depotKindOf(first.seed)].name);
  });

  it("開いた地区の物だけ。開いた地区が変わる（key が変わる）と選び直す", () => {
    const w = sw();
    let north = true;
    const ok = (_x: number, z: number) => (north ? z < 0 : true);
    const a = w.depotMarks({ ...ISLAND_INDUSTRY }, ok, "n");
    expect(a.length).toBe(10);
    expect(a.every((p) => p.z < 0)).toBe(true);
    north = false;
    expect(w.depotMarks({ ...ISLAND_INDUSTRY }, ok, "n")).toBe(a);
    expect(w.depotMarks({ ...ISLAND_INDUSTRY }, ok, "n,s").length).toBe(20);
  });
});
