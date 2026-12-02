import { describe, expect, it } from "vitest";
import { type AreaId, areaOf, AREAS, areasAllowed, areasFromJSON, deliveryAddress, feedGapFactor, nextAreaAt, openableAreas, ORDER_RAMP, orderRanges, RAMP_END, START_AREA } from "../src/shared/areas.ts";
import { DROP_RANGE, orderReward } from "../src/shared/delivery.ts";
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
    expect(nextAreaAt(opened, 0)).toBe(6);
    expect(openableAreas(opened, 5)).toEqual([]);
    // 6 件届けると（配達圏の段）、どの地区でも 1 つ開けられる
    expect(openableAreas(opened, 6).map((a) => a.id)).toEqual(["eki", "hokudai", "susukino", "east", "west"]);
    expect(nextAreaAt(opened, 6)).toBeNull();
    opened.add("hokudai");
    expect(openableAreas(opened, 7)).toEqual([]);
    expect(nextAreaAt(opened, 7)).toBe(8);
    expect(openableAreas(opened, 8)).toHaveLength(4);
    for (const a of AREAS) opened.add(a.id);
    expect(nextAreaAt(opened, 100)).toBeNull();
    expect(openableAreas(opened, 100)).toEqual([]);
  });

  it("前からの保存は届けた件数の分だけ開いている。壊れた値は除く", () => {
    expect(areasFromJSON(undefined, 0)).toEqual(["odori"]);
    expect(areasFromJSON(undefined, 8)).toEqual(["odori", "eki", "hokudai"]);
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

describe("配達の丁目に数える住所（島の草案 15.17）", () => {
  const box = { x0: -2000, z0: -2000, x1: 2000, z1: 2000 };
  const pt = (name: string, x = 0, z = 0) => ({ name, x, z, ...(parseAddressName(name) ?? {}) });
  it("札幌は碁盤の丁目だけ。碁盤でない川向こうの住所・書き方の違う住所は範囲の外", () => {
    expect(deliveryAddress(pt("大通西4丁目"), box, true, 150)).toBe(true);
    expect(deliveryAddress(pt("南9条西4丁目"), box, true, 150)).toBe(true);
    expect(deliveryAddress(pt("豊平2条5丁目"), box, true, 150)).toBe(false);
    expect(deliveryAddress(pt("北2東12丁目"), box, true, 150)).toBe(false);
  });
  it("長方形の縁から margin より内だけ。碁盤に限らない世界（島）は名前を問わない", () => {
    expect(deliveryAddress(pt("大通西4丁目", 1849, 0), box, true, 150)).toBe(true);
    expect(deliveryAddress(pt("大通西4丁目", 1851, 0), box, true, 150)).toBe(false);
    expect(deliveryAddress(pt("岬町5番地", 100, 100), box, false, 150)).toBe(true);
    expect(deliveryAddress(pt("岬町5番地", 100, -1900), box, false, 150)).toBe(false);
  });
});

describe("慣れるまでの注文の距離（ORDER_RAMP）", () => {
  it("届けた件数に合わせて段が進み、範囲は広がる一方", () => {
    expect(orderRanges(0)[0]).toEqual({ pickupRange: ORDER_RAMP[0].pickup, dropRange: ORDER_RAMP[0].drop });
    expect(orderRanges(3)[0].dropRange).toEqual(ORDER_RAMP[1].drop);
    expect(orderRanges(RAMP_END)).toEqual([{}]);
    for (let i = 1; i < ORDER_RAMP.length; i++) {
      expect(ORDER_RAMP[i].until).toBeGreaterThan(ORDER_RAMP[i - 1].until);
      expect(ORDER_RAMP[i].drop[1]).toBeGreaterThan(ORDER_RAMP[i - 1].drop[1]);
      expect(ORDER_RAMP[i].pickup[1]).toBeGreaterThan(ORDER_RAMP[i - 1].pickup[1]);
    }
    // 最後の段もふつうの範囲より短い
    expect(ORDER_RAMP[ORDER_RAMP.length - 1].drop[1]).toBeLessThan(DROP_RANGE[1]);
  });
  it("今の段で作れない時のため、後の段とふつうの範囲を後ろに並べる", () => {
    const r = orderRanges(0);
    expect(r.length).toBe(ORDER_RAMP.length + 1);
    expect(r[r.length - 1]).toEqual({});
  });
  it("段が進むと、同じ形の注文の報酬の幅も上がる", () => {
    const top = (i: number) => orderReward(ORDER_RAMP[i].drop[1]);
    expect(top(0)).toBeLessThan(top(ORDER_RAMP.length - 1));
    expect(top(ORDER_RAMP.length - 1)).toBeLessThan(orderReward(DROP_RANGE[1]));
  });
});
