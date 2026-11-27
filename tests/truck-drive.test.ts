// 2 トンを自分で運転する・個人の中古の軽自動車・便の上限（配達の草案 36.8 の 74・75・83）
import { describe, expect, it } from "vitest";
import { careerSteps } from "../src/shared/career.ts";
import { USED_KEI } from "../src/shared/car-care.ts";
import { type DeliveryOrder, makeOrder, type Place, rideBlocks, TRUCK_DROP_RANGE } from "../src/shared/delivery.ts";
import { BALANCE, type Company, driveCheck, sellVehicle, setDrive, VEHICLES } from "../src/shared/economy.ts";
import { contractMax, freeTruckFor } from "../src/shared/freight.ts";

function company(fleet: Company["fleet"], runs = 0): Company {
  return {
    id: "p",
    name: "試し便",
    color: "#123456",
    depots: ["c"],
    staff: 8,
    cash: 1_000_000,
    crew: [],
    fleet,
    drive: null,
    contracts: runs ? [{ runs: Array.from({ length: runs }, () => ({ v: "truck", out: 0, arr: 0, free: 0 })) }] : [],
  } as unknown as Company;
}

const P = (x: number, z: number): Place => ({ name: `${x},${z}`, x, z });

describe("2 トンを自分で運転する（75）", () => {
  it("便に付けていない 2 トンにだけ乗れる。乗っている 2 トンは便に付けず、売れない", () => {
    expect(driveCheck(company({}), "truck")).toMatch(/持っていない/);
    expect(driveCheck(company({ truck: 1 }, 1), "truck")).toMatch(/便に付けている/);
    const c = company({ truck: 2 }, 1);
    expect(driveCheck(c, "truck")).toBeNull();
    expect(freeTruckFor(c, 2)).toBe("truck");
    expect(setDrive(c, "truck")).toBe(true);
    // 2 台のうち 1 台は便、1 台は自分: 空いたトラックは無い
    expect(freeTruckFor(c, 2)).toBeNull();
    expect(sellVehicle(c, "truck")).toBe(false);
  });

  it("家具・家電は 2 トンだけ、2 トンでは出前を受けない、車の大きい荷は 2 トンでも受ける", () => {
    const points: Place[] = [];
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) points.push(P(i * 200, j * 200));
    let moving: DeliveryOrder | null = null;
    for (let no = 1; no < 40 && !moving; no++) moving = makeOrder(points, 0, 0, no, 3, { pickupRange: [200, 1500], dropRange: TRUCK_DROP_RANGE, kind: "moving" });
    expect(moving?.truck).toBe(true);
    expect(moving!.reward).toBeGreaterThan(1800);
    const meal = makeOrder(points, 0, 0, 5, 3)!;
    const cargo = { ...meal, kind: "cargo", car: true } as DeliveryOrder;
    expect(rideBlocks(moving!, null)).toMatch(/2 トン/);
    expect(rideBlocks(moving!, "kei")).toMatch(/2 トン/);
    expect(rideBlocks(moving!, "truck")).toBeNull();
    expect(rideBlocks(meal, "truck")).toMatch(/大きい荷だけ/);
    expect(rideBlocks(cargo, "truck")).toBeNull();
    expect(rideBlocks(cargo, null)).toMatch(/車の注文/);
    expect(rideBlocks(meal, null)).toBeNull();
  });
});

describe("個人の中古の軽自動車（74）・便で大手へ（83）", () => {
  it("開業の前の自分の車は所持金と中古の値段、持っていれば済み", () => {
    const base = { delivered: 0, money: 50_000, gear: "bag" as const, company: null };
    const car = careerSteps(base).find((s) => s.id === "car")!;
    expect(car.rows[0]).toMatchObject({ label: "所持金", goal: USED_KEI.price });
    expect(car.done).toBe(false);
    expect(careerSteps({ ...base, ownCar: true }).find((s) => s.id === "car")!.done).toBe(true);
  });

  it("2 トンは 50 万円、中堅で便 8 本・大手（20 人）で 12 本まで", () => {
    expect(VEHICLES.truck.price).toBe(500_000);
    expect(BALANCE.contractMax).toEqual([0, 8, 12]);
    expect(contractMax(3)).toBe(0);
    expect(contractMax(7)).toBe(8);
    expect(contractMax(20)).toBe(12);
    expect(BALANCE.kindStaff).toEqual([7, 20]);
  });
});
