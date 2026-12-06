// 島の南と東の港（島の草案 15.27）: 岸壁の線、船は海の上、クレーン・コンテナは陸の上、東の港の道は島を回る道につながる。

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { harborProps } from "../scripts/island/harbor.ts";
import { APRON, APRON_HW, APRON_X, buildOutskirts, FISH_LOOP, HARBOR_X } from "../scripts/island/outskirts.ts";
import { EAST_PORT, heightAt, PORT } from "../scripts/island/shape.ts";
import { buildTown } from "../scripts/island/town.ts";

const SEED = 1128;
const sea = (x: number, z: number) => Number.isNaN(heightAt(x, z, SEED));

describe("島の港", () => {
  const file = harborProps(SEED);
  const of = (k: string) => file.props.filter((p) => p.kind === k);

  it("岸壁: 南は z = 1,600m、東は x = 1,870m の真っ直ぐな線で、手前は陸・先は海", () => {
    for (let x = PORT.x0 + 10; x < PORT.x1 - 10; x += 50) {
      expect(sea(x, PORT.quay - 5)).toBe(false);
      expect(sea(x, PORT.quay + 1)).toBe(true);
    }
    for (let z = EAST_PORT.z0 + 10; z < EAST_PORT.z1 - 10; z += 50) {
      expect(sea(EAST_PORT.quay - 5, z)).toBe(false);
      expect(sea(EAST_PORT.quay + 1, z)).toBe(true);
    }
    // 岸壁の辺りは平ら（2.5m）
    expect(heightAt(1840, 600, SEED)).toBeCloseTo(EAST_PORT.h, 1);
    expect(heightAt(-300, PORT.quay - 20, SEED)).toBeCloseTo(PORT.h, 1);
    expect(of("quay")).toHaveLength(2);
  });

  it("船（貨物船・フェリー・漁船）の四隅は海の上、クレーン・照明塔・コンテナは陸の上", () => {
    for (const p of [...of("cargo"), ...of("ferry"), ...of("fishboat")]) {
      const [fx, fz] = [p.fx, p.fz];
      for (const [a, b] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        const along = (a * p.len) / 2 - a * 1;
        const side = (b * p.w) / 2;
        expect(sea(p.x + fx * along + fz * side, p.z + fz * along - fx * side)).toBe(true);
      }
      expect(p.y).toBe(0);
    }
    for (const p of [...of("gantry"), ...of("jib"), ...of("mast"), ...of("containers")]) {
      // クレーンは海側の脚（前に 3m 内）、ほかは置く点
      expect(sea(p.x - p.fx * 3, p.z - p.fz * 3)).toBe(false);
      expect(p.y).toBeGreaterThan(2);
    }
    expect(of("gantry")).toHaveLength(3);
    expect(of("ferry")).toHaveLength(1);
    expect(of("beacon")).toHaveLength(3);
  });

  it("東の港の道: 岸壁の 60m 内の南北の道で、端は島を回る道の点。コンテナ置き場は道の歩道の外", () => {
    const out = buildOutskirts(SEED, buildTown(SEED));
    const ring = out.roads.find((r) => r.kind === "ring")!;
    const onRing = (p: [number, number]) => ring.pts.some((q) => q[0] === p[0] && q[1] === p[1]);
    const harbor = out.roads.filter((r) => r.kind === "harbor");
    expect(harbor.length).toBe(3);
    for (const r of harbor) {
      expect(onRing(r.pts[0])).toBe(true);
      expect(r.pts.some((p) => p[0] === HARBOR_X)).toBe(true);
    }
    const main = harbor[0];
    expect(onRing(main.pts[main.pts.length - 1])).toBe(true);
    for (const y of of("containers").filter((c) => c.fx === 1)) {
      expect(y.x - y.w / 2).toBeGreaterThan(HARBOR_X + 3.25 + 3.3);
      expect(y.x + y.w / 2).toBeLessThan(APRON_X - APRON_HW - 1);
    }
    // 南の置き場は岸壁の前の舗装の中
    for (const y of of("containers").filter((c) => c.fz === 1)) expect(y.z - y.w / 2).toBeGreaterThan(PORT.quay - APRON);
  });

  it("南の港の建物は岸壁の前の舗装（岸壁から 26m）にかからない", () => {
    const out = buildOutskirts(SEED, buildTown(SEED));
    const south = out.lots.filter((l) => !l.removed && l.poly.some((p) => p[1] > PORT.quay - 60) && l.poly.every((p) => p[0] > PORT.x0 - 50 && p[0] < PORT.x1 + 50));
    expect(south.length).toBeGreaterThanOrEqual(5);
    for (const l of south) for (const p of l.poly) expect(p[1]).toBeLessThanOrEqual(PORT.quay - APRON + 0.01);
    expect(south.some((l) => l.market)).toBe(true);
  });

  it("港の中の道: 東は岸壁の前の道を港の道へ 3 か所でつなぎ、南は魚市場の裏を通る輪。舗装の板は道にかからない", () => {
    const out = buildOutskirts(SEED, buildTown(SEED));
    const ring = out.roads.find((r) => r.kind === "ring")!;
    const main = out.roads.filter((r) => r.kind === "harbor")[0];
    const on = (pts: [number, number][], p: [number, number]) => pts.some((q) => q[0] === p[0] && q[1] === p[1]);
    const apron = out.roads.filter((r) => r.kind === "apron");
    expect(apron).toHaveLength(3);
    for (const r of apron) {
      const ends = [r.pts[0], r.pts[r.pts.length - 1]];
      const east = r.pts[0][0] > 1000;
      // 東は港の道の点、南は岸壁の道（島を回る道）の点につながる
      for (const e of ends) if (east) expect(on(main.pts, e) || on(apron[0].pts, e)).toBe(true);
      if (!east) for (const e of ends) expect(on(ring.pts, e)).toBe(true);
      for (const p of r.pts) expect(sea(p[0], p[1])).toBe(false);
    }
    // 南の輪は魚市場の裏（市場の建物と岸壁の間）を通る
    const market = out.lots.find((l) => l.market)!;
    expect(Math.max(...market.bld!.map((p) => p[1]))).toBeLessThan(FISH_LOOP.z - APRON_HW - 3);
    expect(FISH_LOOP.z + APRON_HW).toBeLessThan(PORT.quay - 5);
    // 舗装の板と路面（港の中の道）が重ならない
    for (const a of of("apron"))
      for (const r of apron)
        for (let i = 0; i + 1 < r.pts.length; i++) {
          const [p, q] = [r.pts[i], r.pts[i + 1]];
          const [x0, x1, z0, z1] = [Math.min(p[0], q[0]) - APRON_HW, Math.max(p[0], q[0]) + APRON_HW, Math.min(p[1], q[1]) - APRON_HW, Math.max(p[1], q[1]) + APRON_HW];
          const over = a.x + a.len / 2 > x0 + 0.01 && a.x - a.len / 2 < x1 - 0.01 && a.z + a.w / 2 > z0 + 0.01 && a.z - a.w / 2 < z1 - 0.01;
          expect(over).toBe(false);
        }
  });

  it("港を足しても、前からある番地・喫茶店は名前も位置も同じ（業者の事業所・縄張り・記録は番地の名前で残る）", () => {
    const out = buildOutskirts(SEED, buildTown(SEED));
    const h = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 16);
    // 港を足す前（2026-12-04 の島）の値
    expect(out.addresses).toHaveLength(182);
    expect(h(out.addresses)).toBe("1ffb2e1bc04ecf46");
    expect(h(out.cafes)).toBe("3113232e3a18bf6e");
    // 港の道・舗装にかかって建てなくなった敷地は少し
    expect(out.lots.filter((l) => l.removed).length).toBeLessThanOrEqual(10);
  });
});
