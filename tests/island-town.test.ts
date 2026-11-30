// 初期の島の中心の町（scripts/island/town.ts。島の草案 4 章・9 章 I-a、15 章の縁の不揃い）の決め事を確かめる。

import { describe, expect, it } from "vitest";
import { blockName, buildTown, HALF, insideQuad, PITCH, WALK, WARP } from "../scripts/island/town.ts";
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

  it("縁の不揃い: 中心（北5条〜南5条・西5〜東5丁目）は全部残し、除くのは縁の 3 列まで。区画は中心から 1 つにつながる", () => {
    const core = WARP.core / PITCH;
    for (const b of town.blocks) {
      const r = Math.max(Math.abs(b.i + 0.5), Math.abs(b.j + 0.5));
      if (r < core) expect(b.gone).toBe(false);
      if (r < HALF - 3) expect(b.gone).toBe(false);
    }
    expect(kept.length).toBeLessThan((2 * HALF) ** 2);
    expect(kept.length).toBeGreaterThan((2 * HALF) ** 2 * 0.8);
  });

  it("建物は敷地の中、敷地は区画（路面の端から歩道の幅より外）の中。区画の角は 70° より開く", () => {
    for (const b of town.buildings) {
      const lot = town.lots[Number(b.id.slice(1))];
      const block = town.blocks[lot.block];
      expect(block.gone).toBe(false);
      for (let k = 0; k < b.ring.length; k += 2) expect(insideQuad(lot.poly, [b.ring[k], b.ring[k + 1]], 1e-6)).toBe(true);
      for (const p of lot.poly) expect(insideQuad(block.quad, p, 1e-6)).toBe(true);
    }
    for (const b of kept) {
      const q = b.quad;
      for (let i = 0; i < 4; i++) {
        const a = q[(i + 3) % 4], c = q[i], d = q[(i + 1) % 4];
        const cos = ((a[0] - c[0]) * (d[0] - c[0]) + (a[1] - c[1]) * (d[1] - c[1])) / Math.hypot(a[0] - c[0], a[1] - c[1]) / Math.hypot(d[0] - c[0], d[1] - c[1]);
        expect(Math.abs(cos)).toBeLessThan(0.342);
      }
    }
    // 中心の碁盤（ゆがみ無し）では、区画の境は道の中心線から 路面の半幅 + WALK 以上
    for (const b of kept.filter((b) => Math.max(Math.abs(b.i + 0.5), Math.abs(b.j + 0.5)) < WARP.core / PITCH)) {
      const lineX = Math.round(b.rect.x0 / PITCH) * PITCH;
      expect(b.rect.x0 - lineX).toBeGreaterThanOrEqual(3 + WALK - 1e-6);
      expect(b.quad[0][0]).toBeCloseTo(b.rect.x0, 6);
    }
  });

  it("同じ種なら同じ町", () => {
    expect(JSON.stringify(buildTown(1128).buildings)).toBe(JSON.stringify(town.buildings));
    expect(JSON.stringify(buildTown(7).buildings)).not.toBe(JSON.stringify(town.buildings));
  });
});
