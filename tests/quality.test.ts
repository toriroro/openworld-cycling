// 画質の 4 段（src/render/quality.ts。2026-12-06 のユーザーの指定: 高・中・軽・省エネ、今の標準が中）
import { describe, expect, it } from "vitest";
import { isQuality, parseQuality, pixelRatioFor, QUALITIES, QUALITY_LABEL, QUALITY_PROFILES, terrainRangesFor } from "../src/render/quality.ts";
import { RANGES_LIGHT, RANGES_STANDARD } from "../src/render/terrain-streamer.ts";
import { sanitizeSettings } from "../src/shared/save.ts";
import { TRAFFIC_LIGHT, TRAFFIC_STANDARD } from "../src/sim/traffic/traffic.ts";

describe("画質の段", () => {
  it("つまみは左から 省エネ・軽・中・高", () => {
    expect(QUALITIES).toEqual(["eco", "light", "standard", "high"]);
    expect(QUALITIES.map((q) => QUALITY_LABEL[q].ja)).toEqual(["省エネ", "軽", "中", "高"]);
  });

  it("中と軽は前の標準・軽量と同じ中身", () => {
    expect(terrainRangesFor("standard", RANGES_STANDARD, RANGES_LIGHT)).toBe(RANGES_STANDARD);
    expect(terrainRangesFor("light", RANGES_STANDARD, RANGES_LIGHT)).toBe(RANGES_LIGHT);
    expect(QUALITY_PROFILES.standard).toMatchObject({ lite: false, reach: 1, shadowMap: 2048, vegDensity: 1, traffic: TRAFFIC_STANDARD });
    expect(QUALITY_PROFILES.light).toMatchObject({ lite: true, reach: 1, shadowMap: 0, vegDensity: 0.5, traffic: TRAFFIC_LIGHT });
    // 前の式: 標準 min(dpr, 2)、軽量 min(dpr, 1.5) × 0.75
    expect(pixelRatioFor("standard", 3)).toBe(2);
    expect(pixelRatioFor("light", 3)).toBeCloseTo(1.125);
  });

  it("右へ行くほど細かく、遠くまで、多く描く", () => {
    const order = QUALITIES.map((q) => QUALITY_PROFILES[q]);
    for (let k = 1; k < order.length; k++) {
      const a = order[k - 1];
      const b = order[k];
      expect(b.vegDensity).toBeGreaterThan(a.vegDensity);
      expect(b.traffic.max).toBeGreaterThan(a.traffic.max);
      expect(b.police).toBeGreaterThanOrEqual(a.police);
      expect(pixelRatioFor(QUALITIES[k], 3)).toBeGreaterThan(pixelRatioFor(QUALITIES[k - 1], 3));
      expect(terrainRangesFor(QUALITIES[k], RANGES_STANDARD, RANGES_LIGHT).far).toBeGreaterThan(terrainRangesFor(QUALITIES[k - 1], RANGES_STANDARD, RANGES_LIGHT).far);
    }
  });

  it("高は影を細かく、省エネは 30fps に抑えて画素を減らす", () => {
    expect(QUALITY_PROFILES.high.shadowMap).toBeGreaterThan(QUALITY_PROFILES.standard.shadowMap);
    expect(QUALITY_PROFILES.eco.maxFps).toBe(30);
    // 省エネの画素は iPhone（倍率 3）で 1.0（0.8 では粗すぎた。2026-12-06 の iPhone での確かめ）
    expect(pixelRatioFor("eco", 3)).toBeCloseTo(1);
    // 距離は縮めても、足もとの細かい地面の範囲は軽と同じ
    expect(terrainRangesFor("eco", RANGES_STANDARD, RANGES_LIGHT).splitMid).toBe(RANGES_LIGHT.splitMid);
    // 画素の少ない端末では端末のまま（上限で止めるだけ）
    expect(pixelRatioFor("high", 1)).toBe(1);
  });

  it("保存と URL の値: 4 段を読み、知らない値は選んでいない扱い", () => {
    for (const q of QUALITIES) {
      expect(isQuality(q)).toBe(true);
      expect(sanitizeSettings({ quality: q }).quality).toBe(q);
    }
    expect(parseQuality("ultra")).toBeNull();
    expect(sanitizeSettings({ quality: "ultra" }).quality).toBeNull();
  });
});
