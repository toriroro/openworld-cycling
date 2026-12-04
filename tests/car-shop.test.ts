// 整備工場・中古車の店（自転車・車を店で買う草案 S2）: 燃料店を種で分ける、中古の車を買える段と理由、経営者の自分の車（mine）
import { describe, expect, it } from "vitest";
import { USED_KEI } from "../src/shared/car-care.ts";
import { addMine, GARAGE_SHARE, isGarage, mineResale, USED_CARS, usedCarBlock, usedCarShown, type CarShopState } from "../src/shared/car-shop.ts";
import { type Company, crewPlan, driveCheck, drivesFleet, sanitizeEconomy, sellVehicle, setDrive } from "../src/shared/economy.ts";
import { REST_LABELS } from "../src/shared/rest-stops.ts";
import { STAGE } from "../src/shared/unlock.ts";

function company(fleet: Company["fleet"], mine?: Company["mine"]): Company {
  return {
    id: "p",
    name: "試し便",
    color: "#123456",
    depots: ["c"],
    staff: 2,
    cash: 1_000_000,
    trust: 1,
    price: 500,
    opened: 0,
    closed: null,
    profit: 0,
    negDays: 0,
    lowDays: 0,
    player: true,
    crew: [
      { id: "a", no: 1, speed: 1.2, wage: 7000, since: 0 },
      { id: "b", no: 2, speed: 1.0, wage: 7000, since: 0 },
    ],
    fleet,
    drive: null,
    mine,
  } as unknown as Company;
}

describe("燃料店を燃料店と整備工場に分ける", () => {
  it("看板が燃料店の建物の 3 割ほどが整備工場。名前は燃料店と整備工場・中古車", () => {
    let n = 0;
    for (let seed = 0; seed < 4000; seed++) if (isGarage(seed)) n++;
    expect(n / 4000).toBeGreaterThan(GARAGE_SHARE - 0.03);
    expect(n / 4000).toBeLessThan(GARAGE_SHARE + 0.03);
    expect(REST_LABELS.car).toBe("燃料店");
    expect(REST_LABELS.garage).toBe("整備工場・中古車");
  });
});

describe("中古の車を買う", () => {
  const solo = (o: Partial<CarShopState> = {}): CarShopState => ({ stage: STAGE.rise, company: null, ownKei: false, money: 50_000, ...o });

  it("開業の前は譲ってもらう軽だけ（1 万円・運送業の段から・1 台だけ）", () => {
    expect(USED_CARS.kei.price).toBe(USED_KEI.price);
    expect(USED_CARS.kei.price).toBe(10_000);
    expect(usedCarShown(solo(), "kei")).toBe(true);
    expect(usedCarShown(solo(), "van")).toBe(false);
    expect(usedCarBlock(solo(), "kei")).toBeNull();
    expect(usedCarBlock(solo({ stage: STAGE.join }), "kei")).toBe("運送業の段から");
    expect(usedCarBlock(solo({ ownKei: true }), "kei")).toBe("持っている");
    expect(usedCarBlock(solo({ money: 9_999 }), "kei")).toBe("所持金が足りない");
  });

  it("開業の後は軽バン 30 万・2 トン 40 万（2 トンは業態の段から、資金で払う）", () => {
    const c = company({});
    const s = (o: Partial<CarShopState> = {}): CarShopState => ({ stage: STAGE.open, company: c, ownKei: false, money: 1_000_000, ...o });
    expect(usedCarShown(s(), "kei")).toBe(false);
    expect([USED_CARS.van.price, USED_CARS.truck.price]).toEqual([300_000, 400_000]);
    expect(usedCarBlock(s(), "van")).toBeNull();
    expect(usedCarBlock(s(), "truck")).toBe("業態の段から");
    expect(usedCarBlock(s({ stage: STAGE.lines }), "truck")).toBeNull();
    expect(usedCarBlock(s({ money: 299_999 }), "van")).toBe("資金が足りない");
    addMine(c, "van");
    addMine(c, "van");
    expect(c.mine).toEqual(["van"]);
    expect(usedCarBlock(s(), "van")).toBe("持っている");
  });
});

describe("経営者の自分の車（整備工場で買った物）", () => {
  it("乗れる。乗っていても業者の車の割り当ては減らない", () => {
    const c = company({ kei: 1 }, ["van"]);
    expect(driveCheck(c, "van")).toBeNull();
    expect(setDrive(c, "van")).toBe(true);
    expect(drivesFleet(c, "van")).toBe(false);
    expect(crewPlan(c, 10).slots.map((s) => s.vehicle)).toEqual(["kei", "own"]);
    // 業者の軽に乗れば、その 1 台は配達員に回さない（今までどおり）
    setDrive(c, "kei");
    expect(drivesFleet(c, "kei")).toBe(true);
    expect(crewPlan(c, 10).slots.map((s) => s.vehicle)).toEqual(["own", "own"]);
  });

  it("自分の車に乗っていても、業者の同じ種類の車は売れる", () => {
    const c = company({ van: 1 }, ["van"]);
    setDrive(c, "van");
    expect(sellVehicle(c, "van")).toBe(true);
  });

  it("保存から読む: 知らない物は捨て、自分の車にだけ乗っていることにする。畳むと半値", () => {
    const st = (mine: unknown, drive: string) =>
      sanitizeEconomy({ v: 1, day: 1, companies: [{ id: "p", name: "試し便", color: "#123456", depots: ["c"], staff: 0, cash: 0, trust: 1, price: 500, opened: 0, closed: null, profit: 0, negDays: 0, lowDays: 0, player: true, crew: [], fleet: {}, drive, mine }], player: { company: "p" } } as never)?.companies[0];
    expect(st(["truck", "rocket", "van"], "truck")?.mine).toEqual(["van", "truck"]);
    expect(st(["truck"], "truck")?.drive).toBe("truck");
    expect(st([], "van")?.drive).toBeUndefined();
    expect(st(undefined, "van")?.mine).toBeUndefined();
    expect(mineResale({ mine: ["van", "truck"] })).toBe(350_000);
  });
});
