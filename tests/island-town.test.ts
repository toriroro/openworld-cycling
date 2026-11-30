// 初期の島の中心の町（scripts/island/town.ts。島の草案 4 章・9 章 I-a、15.19 の縁の不揃い、15.21・15.22 の外ほど少ない道と建物、縁の角の曲がった道）の決め事を確かめる。

import { describe, expect, it } from "vitest";
import { blockName, buildTown, CORE, EDGE_CURVES, HALF, INDUSTRY_I0, insideQuad, OFFICE, PITCH, SPARSE, WALK } from "../scripts/island/town.ts";
import { parseAddressName } from "../src/shared/world/address.ts";

describe("島の中心の町", () => {
  const town = buildTown(1128);
  const kept = town.blocks.filter((b) => !b.gone);

  it("住所: 中心の 4 区画が 1 条 1 丁目で、外へ 1 本ずつ数える（I2 a。0 番目の列は無い）", () => {
    expect(blockName(0, 0)).toBe("南1条東1丁目");
    expect(blockName(-1, 0)).toBe("南1条西1丁目");
    expect(blockName(0, -1)).toBe("北1条東1丁目");
    expect(blockName(-1, -1)).toBe("北1条西1丁目");
    expect(blockName(-2, -3)).toBe("北3条西2丁目");
    const names = town.addresses.map((a) => a.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBe(kept.length);
    for (const n of names) expect(parseAddressName(n)).not.toBeNull();
  });

  it("中心（北5条〜南5条・西5〜東5丁目）は 125m の区画のまま全部残し、除くのは縁の 3 列まで。道は直角", () => {
    const core = CORE / PITCH;
    for (const b of kept) {
      // 区画の角は直角（長方形）
      expect(b.quad[0][1]).toBe(b.quad[1][1]);
      expect(b.quad[1][0]).toBe(b.quad[2][0]);
    }
    for (let j = -HALF; j < HALF; j++)
      for (let i = -HALF; i < HALF; i++) {
        const r = Math.max(Math.abs(i + 0.5), Math.abs(j + 0.5));
        const has = kept.some((b) => i >= b.i0 && i < b.i0 + b.span && j >= b.j0 && j < b.j0 + b.span);
        if (r < core) expect(kept.some((b) => b.i === i && b.j === j && b.span === 1)).toBe(true);
        if (r < HALF - 3) expect(has).toBe(true);
      }
    for (const n of town.roads.nodes) {
      expect(Math.abs(n.x % PITCH)).toBe(0);
      expect(Math.abs(n.z % PITCH)).toBe(0);
    }
  });

  it("外側の 2×2 の組は 1 つの区画（中は畑）。基準線に面した組はまとめない", () => {
    const big = kept.filter((b) => b.span === 2);
    expect(big.length).toBeGreaterThan(8);
    for (const b of big) {
      const near = (a: number) => Math.min(Math.abs(a * PITCH), Math.abs((a + 2) * PITCH));
      expect(Math.max(near(b.i0), near(b.j0))).toBeGreaterThanOrEqual(SPARSE.merge);
      for (const v of [b.i0, b.i0 + 1, b.j0, b.j0 + 1]) expect(v === -1 || v === 0).toBe(false);
    }
    // まとめた組の中に道の点は無い
    for (const b of big) expect(town.roads.nodes.some((n) => n.x === (b.i0 + 1) * PITCH && n.z === (b.j0 + 1) * PITCH)).toBe(false);
    // 中は畑（縁の角の曲がった道で削った区画は畑が無いことがある）
    expect(town.fields.length).toBeGreaterThan(0);
    expect(town.fields.length).toBeLessThanOrEqual(big.length);
  });

  it("東の工業地帯: 東の端のまとめた区画は工場・倉庫（家は無い）", () => {
    const ind = kept.filter((b) => b.span === 2 && b.i0 >= INDUSTRY_I0);
    expect(ind.length).toBeGreaterThan(0);
    for (const b of ind) {
      expect(b.zone).toBe("industrial");
      const bi = town.blocks.indexOf(b);
      const bs = town.buildings.filter((x) => town.lots[Number(x.id.slice(1))].block === bi);
      expect(bs.length).toBeGreaterThan(0);
      for (const x of bs) expect(["warehouse", "industrial"]).toContain(x.tags.building);
    }
    // ほかの区画は工業地帯にしない
    for (const b of kept) if (b.span === 1 || b.i0 < INDUSTRY_I0) expect(b.zone).not.toBe("industrial");
  });

  it("オフィス街: 北2条〜北5条・西3丁目〜東3丁目は 8〜20 階のオフィスビル。工業地帯には大きな工場がある", () => {
    const office = kept.filter((b) => b.zone === "office");
    expect(office.length).toBe((OFFICE.i1 - OFFICE.i0 + 1) * (OFFICE.j1 - OFFICE.j0 + 1));
    const towers = town.buildings.filter((x) => town.blocks[town.lots[Number(x.id.slice(1))].block].zone === "office");
    expect(towers.length).toBeGreaterThan(office.length);
    for (const x of towers) {
      const lv = Number(x.tags["building:levels"]);
      expect(lv).toBeGreaterThanOrEqual(OFFICE.floors[0]);
      expect(lv).toBeLessThanOrEqual(OFFICE.floors[1]);
    }
    const plants = town.lots.filter((l) => l.use === "plant" && !town.blocks[l.block].gone);
    expect(plants.length).toBeGreaterThan(0);
  });

  it("縁の角の曲がった道: 両端は碁盤の道の点、その間の碁盤の道は無い", () => {
    expect(town.curves.length).toBe(EDGE_CURVES.length);
    const node = (x: number, z: number) => town.roads.nodes.some((n) => n.x === x && n.z === z);
    EDGE_CURVES.forEach(({ path }, ci) => {
      const c = town.curves[ci];
      expect(c[0]).toEqual([path[0][0] * PITCH, path[0][1] * PITCH]);
      expect(c[c.length - 1]).toEqual([path[path.length - 1][0] * PITCH, path[path.length - 1][1] * PITCH]);
      expect(node(c[0][0], c[0][1])).toBe(true);
      expect(node(c[c.length - 1][0], c[c.length - 1][1])).toBe(true);
      // 階段の角（中の点）には道の点が無い
      for (const [k, m] of path.slice(1, -1)) expect(node(k * PITCH, m * PITCH)).toBe(false);
    });
  });

  it("外ほど建物が少ない（中心の 1 区画あたりの建物の数 > 外の 125m 区画 1 つ分あたり）", () => {
    const count = (pred: (r: number) => boolean) => {
      let n = 0;
      let cells = 0;
      for (const b of kept) {
        const r = Math.max(Math.abs((b.i0 + b.span / 2) * PITCH), Math.abs((b.j0 + b.span / 2) * PITCH));
        if (!pred(r) || b.zone !== "residential") continue;
        cells += b.span * b.span;
        const bi = town.blocks.indexOf(b);
        n += town.buildings.filter((x) => town.lots[Number(x.id.slice(1))].block === bi).length;
      }
      return n / cells;
    };
    expect(count((r) => r < CORE)).toBeGreaterThan(count((r) => r >= SPARSE.merge) * 1.5);
  });

  it("建物は敷地の中、敷地は区画（路面の端から歩道の幅より外）の中", () => {
    for (const b of town.buildings) {
      const lot = town.lots[Number(b.id.slice(1))];
      const block = town.blocks[lot.block];
      expect(block.gone).toBe(false);
      for (let k = 0; k < b.ring.length; k += 2) expect(insideQuad(lot.poly, [b.ring[k], b.ring[k + 1]], 1e-6)).toBe(true);
      for (const p of lot.poly) expect(insideQuad(block.quad, p, 1e-6)).toBe(true);
    }
    // 区画の境は道の中心線から 路面の半幅 + WALK 以上
    for (const b of kept) expect(b.rect.x0 - b.i0 * PITCH).toBeGreaterThanOrEqual(3 + WALK - 1e-6);
  });

  it("同じ種なら同じ町", () => {
    expect(JSON.stringify(buildTown(1128).buildings)).toBe(JSON.stringify(town.buildings));
    expect(JSON.stringify(buildTown(7).buildings)).not.toBe(JSON.stringify(town.buildings));
  });
});
