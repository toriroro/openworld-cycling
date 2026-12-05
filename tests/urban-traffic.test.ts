// 都心の混雑と注文（アプリの奪い合いの草案 21 章）: 島の都市度、人の多い所の自転車の受け渡し、都市度で変わる注文の間隔。src/shared の純粋な関数

import { describe, expect, it } from "vitest";
import { BIKE_CROWDED_S, HANDOVER_S, handoverWalk, PARK_WALK_S, urbanGapFactor } from "../src/shared/delivery.ts";
import { islandCars, islandCrowd, islandUrban, islandWalkers } from "../src/shared/world/island.ts";
import { walkersNear } from "../src/sim/pedestrians.ts";
import type { Road } from "../src/shared/world/types.ts";

describe("島の都市度", () => {
  it("中心と商店街の通りで 1.5、郊外で 0.35", () => {
    expect(islandUrban(0, 0)).toBe(1.5);
    expect(islandUrban(750, 0)).toBe(1.5);
    expect(islandUrban(990, 60)).toBe(1.5);
    expect(islandUrban(0, 2100)).toBe(0.35);
  });
  it("商店街の通りの外は歩く人の多さと同じ", () => {
    for (const [x, z] of [[750, 200], [1100, 0], [-750, 0], [300, 900]]) expect(islandUrban(x, z)).toBe(islandCrowd(x, z));
    // 通りの外（東9丁目・本町通から 200m）は中心より少ない
    expect(islandUrban(750, 200)).toBeLessThan(1.5);
  });
  it("歩く人は中心・商店街の通りだけ上乗せ（1.8 倍）、都市度 1.2 以下は都市度のまま", () => {
    expect(islandWalkers(0, 0)).toBeCloseTo(2.7);
    expect(islandWalkers(750, 0)).toBeCloseTo(2.7);
    expect(islandWalkers(0, 2100)).toBe(0.35);
    expect(islandWalkers(-1200, 0)).toBe(islandUrban(-1200, 0));
    // 離れるほど増えない
    let last = Infinity;
    for (let d = 0; d <= 3000; d += 25) {
      const f = islandWalkers(-d, d / 2);
      expect(f).toBeLessThanOrEqual(last + 1e-9);
      last = f;
    }
  });
});

describe("島の車の量の倍率", () => {
  it("中心・商店街の通りで 2.7 倍、都市度 1.2 までは都市度のまま", () => {
    expect(islandCars(0, 0)).toBeCloseTo(2.7);
    expect(islandCars(750, 0)).toBeCloseTo(2.7);
    expect(islandCars(0, 2100)).toBe(0.35);
    expect(islandCars(-1200, 0)).toBe(islandUrban(-1200, 0));
    // 離れるほど増えない
    let last = Infinity;
    for (let d = 0; d <= 3000; d += 25) {
      const f = islandCars(-d, d / 2);
      expect(f).toBeLessThanOrEqual(last + 1e-9);
      last = f;
    }
  });
});

describe("自転車の受け渡しは人の多い所で長い", () => {
  it("都市度 1.4 以上で 40 秒、ほかは今までどおり", () => {
    expect(handoverWalk("bike", null, islandUrban(0, 0))).toBe(BIKE_CROWDED_S);
    expect(handoverWalk("bike", null, islandUrban(800, 0))).toBe(BIKE_CROWDED_S);
    expect(handoverWalk("bike", null, islandUrban(1200, 0))).toBe(HANDOVER_S);
    // 都市度の無い世界（札幌）
    expect(handoverWalk("bike", "odori")).toBe(HANDOVER_S);
  });
  it("車は今までどおり地区で決まる", () => {
    expect(handoverWalk("car", "center", 0.35)).toBe(PARK_WALK_S.carDense);
    expect(handoverWalk("car", "port", 1.5)).toBe(PARK_WALK_S.car);
  });
});

describe("都市度で変わる注文の間隔", () => {
  it("中心で 0.5 倍、郊外で 1.5 倍、都市度の無い世界は 1", () => {
    expect(urbanGapFactor(1.5)).toBe(0.5);
    expect(urbanGapFactor(0.35)).toBe(1.5);
    expect(urbanGapFactor(1.0)).toBeCloseTo(1.0);
    expect(urbanGapFactor(undefined)).toBe(1);
  });
  it("都市度が上がるほど間隔は短い", () => {
    let last = Infinity;
    for (let u = 0.3; u <= 1.6; u += 0.05) {
      const g = urbanGapFactor(u);
      expect(g).toBeLessThanOrEqual(last + 1e-9);
      last = g;
    }
  });
});

describe("歩く人は 1 区切りに 2 人まで", () => {
  // 東西にまっすぐな 400m の道 1 本
  const n = 41;
  const points = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) points[i * 3] = i * 10;
  const road = { id: "r1", points, origin: [0, 0], length: 400, width: 8, spans: [], island: false } as unknown as Road;
  const count = (crowd: number) => walkersNear([road], 200, 0, 1000, 0, 0.65, 10000, { crowd: () => crowd }).length;
  it("倍率 1 では今までどおり、倍率 3 では 1 区切りに 1 人を超える", () => {
    const slots = Math.floor((400 - 2 * 12 - 16) / 8) + 1;
    expect(count(1)).toBeLessThanOrEqual(slots);
    expect(count(3)).toBeGreaterThan(slots);
    expect(count(3)).toBeLessThanOrEqual(2 * slots);
  });
  it("倍率 1.45 以下（札幌の上限）では 2 人目は出ない", () => {
    const slots = Math.floor((400 - 2 * 12 - 16) / 8) + 1;
    expect(count(1.45)).toBeLessThanOrEqual(slots);
  });
});
