// 初期の島の中心の町（scripts/island/town.ts。島の草案 4 章・9 章 I-a）の決め事を確かめる。

import { describe, expect, it } from "vitest";
import { blockName, buildTown, HALF, PITCH, WALK } from "../scripts/island/town.ts";
import { parseAddressName } from "../src/shared/world/address.ts";

describe("島の中心の町", () => {
  const town = buildTown(1128);

  it("住所: 中心の 4 区画が 1 条 1 丁目で、外へ 1 本ずつ数える（I2 a。0 番目の列は無い）", () => {
    expect(blockName(0, 0)).toBe("南1条東1丁目");
    expect(blockName(-1, 0)).toBe("南1条西1丁目");
    expect(blockName(0, -1)).toBe("北1条東1丁目");
    expect(blockName(-1, -1)).toBe("北1条西1丁目");
    expect(blockName(-2, -3)).toBe("北3条西2丁目");
    const names = town.addresses.map((a) => a.name);
    expect(new Set(names).size).toBe((2 * HALF) ** 2);
    for (const n of names) expect(parseAddressName(n)).not.toBeNull();
  });

  it("建物は敷地の中、敷地は区画（路面の端から歩道の幅より外）の中", () => {
    for (const b of town.buildings) {
      const li = Number(b.id.slice(1));
      const lot = town.lots[li];
      const block = town.blocks[lot.block].rect;
      for (let k = 0; k < b.ring.length; k += 2) {
        const [x, z] = [b.ring[k], b.ring[k + 1]];
        expect(x).toBeGreaterThanOrEqual(lot.rect.x0 - 1e-6);
        expect(x).toBeLessThanOrEqual(lot.rect.x1 + 1e-6);
        expect(z).toBeGreaterThanOrEqual(lot.rect.z0 - 1e-6);
        expect(z).toBeLessThanOrEqual(lot.rect.z1 + 1e-6);
      }
      expect(lot.rect.x0).toBeGreaterThanOrEqual(block.x0 - 1e-6);
      expect(lot.rect.x1).toBeLessThanOrEqual(block.x1 + 1e-6);
      expect(lot.rect.z0).toBeGreaterThanOrEqual(block.z0 - 1e-6);
      expect(lot.rect.z1).toBeLessThanOrEqual(block.z1 + 1e-6);
    }
    // 区画の境は道の中心線から 路面の半幅 + WALK 以上
    for (const b of town.blocks) {
      const lineX = Math.round(b.rect.x0 / PITCH) * PITCH;
      expect(b.rect.x0 - lineX).toBeGreaterThanOrEqual(3 + WALK - 1e-6);
    }
  });

  it("同じ種なら同じ町", () => {
    expect(JSON.stringify(buildTown(1128).buildings)).toBe(JSON.stringify(town.buildings));
    expect(JSON.stringify(buildTown(7).buildings)).not.toBe(JSON.stringify(town.buildings));
  });
});
