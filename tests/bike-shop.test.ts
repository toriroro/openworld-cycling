// 自転車店で買う自転車と手を入れる物（自転車・車を店で買う草案 2 章、S1）
import { describe, expect, it } from "vitest";
import { assistDrain, BIKES, bikeSpec, buyBike, buyBikeBlock, buyPart, FRESH_GARAGE, garageFromJSON, garageLook, rideBike, togglePart } from "../src/shared/bike-shop.ts";
import { PACE_ASSIST, paceWatts } from "../src/shared/stamina.ts";
import { DEFAULT_BIKE, equilibriumSpeed } from "../src/sim/bicycle.ts";

describe("自転車を買う・乗り換える", () => {
  it("初めは軽量のロードだけ。今までの自転車と同じ走り", () => {
    expect(FRESH_GARAGE.bikes).toEqual(["light"]);
    expect(bikeSpec(FRESH_GARAGE)).toEqual({ massAdd: 0, cda: DEFAULT_BIKE.cda, wearMul: 1, assist: null });
    expect(garageLook(FRESH_GARAGE)).toEqual({ frame: "climb", wheels: "mid", helmet: "road" });
  });

  it("値段はクロモリ 10 万・エアロ 20 万・電動 8 万円。所持金が足りなければ買えない", () => {
    expect([BIKES.chromoly.price, BIKES.aero.price, BIKES.ebike.price]).toEqual([100_000, 200_000, 80_000]);
    expect(buyBikeBlock(FRESH_GARAGE, "aero", 199_999)).toBe("所持金が足りない");
    const { garage, paid } = buyBike(FRESH_GARAGE, "aero", 250_000);
    expect(paid).toBe(200_000);
    expect(garage.bikes).toEqual(["light", "aero"]);
    expect(garage.ride).toBe("aero");
    expect(buyBikeBlock(garage, "aero", 1e9)).toBe("持っている");
    expect(buyBike(garage, "aero", 1e9).paid).toBe(0);
    expect(rideBike(garage, "light").ride).toBe("light");
    // 持っていない自転車には乗れない
    expect(rideBike(garage, "ebike").ride).toBe("aero");
  });

  it("エアロは「ふつう」の平地で約 1km/h 速い", () => {
    const w = paceWatts(2, 200) * PACE_ASSIST[2];
    const v0 = equilibriumSpeed(w, 0, DEFAULT_BIKE) * 3.6;
    const v1 = equilibriumSpeed(w, 0, { ...DEFAULT_BIKE, cda: bikeSpec({ ...FRESH_GARAGE, bikes: ["light", "aero"], ride: "aero" }).cda }) * 3.6;
    expect(v1 - v0).toBeGreaterThan(0.5);
    expect(v1 - v0).toBeLessThan(1.5);
  });

  it("クロモリは傷み 0.6 倍、電動は 40km/h までだけ脚・体力の減りが 0.6 倍", () => {
    expect(bikeSpec({ ...FRESH_GARAGE, bikes: ["light", "chromoly"], ride: "chromoly" }).wearMul).toBe(0.6);
    const e = { ...FRESH_GARAGE, bikes: ["light", "ebike"] as const, ride: "ebike" as const };
    const g = { ...e, bikes: [...e.bikes] };
    expect(assistDrain(g, 39 / 3.6)).toBe(0.6);
    expect(assistDrain(g, 41 / 3.6)).toBe(1);
    expect(assistDrain(FRESH_GARAGE, 20 / 3.6)).toBe(1);
  });
});

describe("手を入れる物", () => {
  it("買うと付き、同じ所（ホイール）は 1 つだけ。外すと初めの物に戻る", () => {
    let g = buyPart(FRESH_GARAGE, "aeroWheels", 100_000).garage;
    expect(g.wheels).toBe("aeroWheels");
    expect(bikeSpec(g).cda).toBeCloseTo(0.312, 6);
    g = buyPart(g, "lightWheels", 100_000).garage;
    expect(g.wheels).toBe("lightWheels");
    expect(g.parts).toEqual(["aeroWheels", "lightWheels"]);
    expect(bikeSpec(g).massAdd).toBe(-1);
    g = togglePart(g, "aeroWheels");
    expect(g.wheels).toBe("aeroWheels");
    g = togglePart(g, "aeroWheels");
    expect(g.wheels).toBe(null);
    g = buyPart(g, "aeroHelmet", 30_000).garage;
    expect(garageLook(g)).toEqual({ frame: "climb", wheels: "mid", helmet: "aero" });
    expect(buyPart(g, "aeroHelmet", 1e9).paid).toBe(0);
  });

  it("保存から読む: 知らない物・持っていない物は捨て、初めの自転車はいつも持つ", () => {
    expect(garageFromJSON(null)).toEqual(FRESH_GARAGE);
    expect(garageFromJSON({ bikes: ["ebike", "rocket"], ride: "aero", parts: ["aeroHelmet", "x"], helmet: "aeroHelmet", wheels: "aeroWheels" })).toEqual({
      bikes: ["light", "ebike"],
      ride: "light",
      parts: ["aeroHelmet"],
      helmet: "aeroHelmet",
      wheels: null,
    });
  });
});
