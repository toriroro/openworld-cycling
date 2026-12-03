import { describe, expect, it } from "vitest";
import { ALL_MAP_LAYERS, DEFAULT_MAP_LAYERS, migrateMapLayers, parseMapLayers } from "../src/ui/world-map.ts";

describe("地図に出す物（経営と縄張り争いの草案 19.3、R12）", () => {
  it("始めは縄張りを出さない。ほかは全部", () => {
    expect(DEFAULT_MAP_LAYERS.has("turf")).toBe(false);
    expect([...DEFAULT_MAP_LAYERS].sort()).toEqual(["address", "work"]);
    expect([...parseMapLayers(null)].sort()).toEqual([...DEFAULT_MAP_LAYERS].sort());
    expect([...parseMapLayers("壊れた")].sort()).toEqual([...DEFAULT_MAP_LAYERS].sort());
  });

  it("今の形で覚えた組は、縄張りを入れていればそのまま", () => {
    expect(parseMapLayers('["turf","shop"]').has("turf")).toBe(true);
  });

  it("前の形で覚えた組は、縄張りを一度だけ外して移す。前の保存が無ければ null", () => {
    const moved = migrateMapLayers(JSON.stringify([...ALL_MAP_LAYERS]));
    expect(moved?.has("turf")).toBe(false);
    expect(moved?.has("shop")).toBe(true);
    expect([...(migrateMapLayers('["address"]') ?? [])]).toEqual(["address"]);
    expect(migrateMapLayers(null)).toBeNull();
  });
});
