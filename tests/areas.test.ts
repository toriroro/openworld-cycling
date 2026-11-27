import { describe, expect, it } from "vitest";
import { type AreaId, areaOf, AREAS, areasAllowed, areasFromJSON, feedGapFactor, nextAreaAt, openableAreas, START_AREA } from "../src/shared/areas.ts";
import { parseAddressName } from "../src/shared/world/address.ts";
import { careerSteps } from "../src/shared/career.ts";

const at = (name: string) => areaOf({ name, x: 0, z: 0, ...parseAddressName(name)! });

describe("配達の地区（配達の草案 36.7）", () => {
  it("丁目を地区に分ける", () => {
    expect(at("大通西4丁目")).toBe("odori");
    expect(at("南2条西9丁目")).toBe("odori");
    expect(at("北1条東2丁目")).toBe("odori");
    expect(at("北5条西6丁目")).toBe("eki");
    expect(at("北12条西5丁目")).toBe("hokudai");
    expect(at("南9条西4丁目")).toBe("susukino");
    expect(at("北3条東3丁目")).toBe("east");
    expect(at("南1条東9丁目")).toBe("east");
    expect(at("南2条西11丁目")).toBe("west");
    expect(at("北12条西15丁目")).toBe("west");
    expect(areaOf({ name: "麻生", x: 0, z: 0 })).toBe("odori");
  });

  it("届けた件数で開けられる地区が増え、開くまでは次の数を出す", () => {
    const opened = new Set<AreaId>([START_AREA]);
    expect(areasAllowed(0)).toBe(0);
    expect(openableAreas(opened, 0)).toEqual([]);
    expect(nextAreaAt(opened, 0)).toBe(1);
    // 1 件届けると、どの地区でも 1 つ開けられる
    expect(openableAreas(opened, 1).map((a) => a.id)).toEqual(["eki", "hokudai", "susukino", "east", "west"]);
    expect(nextAreaAt(opened, 1)).toBeNull();
    opened.add("hokudai");
    expect(openableAreas(opened, 2)).toEqual([]);
    expect(nextAreaAt(opened, 2)).toBe(3);
    expect(openableAreas(opened, 3)).toHaveLength(4);
    for (const a of AREAS) opened.add(a.id);
    expect(nextAreaAt(opened, 100)).toBeNull();
    expect(openableAreas(opened, 100)).toEqual([]);
  });

  it("前からの保存は届けた件数の分だけ開いている。壊れた値は除く", () => {
    expect(areasFromJSON(undefined, 0)).toEqual(["odori"]);
    expect(areasFromJSON(undefined, 7)).toEqual(["odori", "eki", "hokudai", "susukino"]);
    expect(areasFromJSON(undefined, 40)).toHaveLength(6);
    expect(areasFromJSON(["west", "nope", 3, "west"], 0)).toEqual(["odori", "west"]);
  });

  it("注文の間隔: 1 地区で 1.5 倍、全部で 1 倍", () => {
    expect(feedGapFactor(1)).toBeCloseTo(1.5);
    expect(feedGapFactor(6)).toBeCloseTo(1);
  });

  it("段の道筋に地区が自転車の次に入る", () => {
    const s = careerSteps({ delivered: 0, money: 0, gear: "bag", company: null, areas: { open: 2, total: 6 } });
    expect(s[1].id).toBe("areas");
    expect(s[1].done).toBe(false);
    expect(s[1].rows[0]).toMatchObject({ now: 2, goal: 6, unit: "area" });
  });
});
