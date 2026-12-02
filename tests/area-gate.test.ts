import { describe, expect, it } from "vitest";
import { autoOpenAreas, ISLAND_AREA_RULES, nextArea } from "../src/shared/areas.ts";
import type { AreaId } from "../src/shared/areas.ts";
import type { Junction, Road } from "../src/shared/world/types.ts";
import { AutoPower } from "../src/sim/power.ts";
import { Ride } from "../src/sim/ride.ts";
import { RoadNetwork } from "../src/sim/road-network.ts";
import { planRoute } from "../src/sim/route-plan.ts";

// 地区の開放の草案（2026-12-02 ユーザーの指定）: 届けた件数で地区が開き、まだ開いていない地区へは自分だけ入れない

/** j から東へまっすぐの道（east）と、北へ回る道（side → back）。どちらも e に着く */
function fork() {
  const net = new RoadNetwork();
  const mk = (id: string, from: [number, number], to: [number, number]) => {
    const n = 51;
    const pts = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pts[i * 3] = ((to[0] - from[0]) * i) / (n - 1);
      pts[i * 3 + 2] = ((to[1] - from[1]) * i) / (n - 1);
    }
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    net.addRoad({ id, cls: 1, width: 8, surface: "paved", origin: from, points: pts, length: len, spans: [], name: id, kind: "main", start: "", end: "" } as unknown as Road);
    return len;
  };
  const l0 = mk("in", [0, 0], [200, 0]);
  const l1 = mk("east", [200, 0], [400, 0]);
  const l2 = mk("side", [200, 0], [300, 150]);
  const l3 = mk("back", [300, 150], [400, 0]);
  mk("out", [400, 0], [600, 0]);
  net.addJunction({ id: "j", x: 200, y: 0, z: 0, arms: [{ road: "in", s: l0, dir: -1 }, { road: "east", s: 0, dir: 1 }, { road: "side", s: 0, dir: 1 }] } as unknown as Junction);
  net.addJunction({ id: "k", x: 300, y: 0, z: 150, arms: [{ road: "side", s: l2, dir: -1 }, { road: "back", s: 0, dir: 1 }] } as unknown as Junction);
  net.addJunction({ id: "e", x: 400, y: 0, z: 0, arms: [{ road: "east", s: l1, dir: -1 }, { road: "back", s: l3, dir: -1 }, { road: "out", s: 0, dir: 1 }] } as unknown as Junction);
  return net;
}

/** east の道の中ほど（x 280〜340）だけ通れない */
const midEast = (x: number, z: number) => x > 280 && x < 340 && Math.abs(z) < 20;
/** east の道の入口から通れない（j の東） */
const eastSide = (x: number, z: number) => x > 205 && Math.abs(z) < 20 && x < 390;

describe("通れない所を避けて経路を引く", () => {
  it("通れない所が無ければ近い east、あれば side → back を回る", () => {
    const net = fork();
    const free = planRoute(net, { road: "in", s: 10, dir: 1 }, 550, 0, "short")!;
    expect(free.steps.some((s) => s.arm.road === "east")).toBe(true);
    const gated = planRoute(net, { road: "in", s: 10, dir: 1 }, 550, 0, "short", false, midEast)!;
    expect(gated).not.toBeNull();
    expect(gated.steps.some((s) => s.arm.road === "east")).toBe(false);
    expect(gated.steps.some((s) => s.arm.road === "side")).toBe(true);
  });
  it("行き先が通れない所の中なら経路は無い", () => {
    expect(planRoute(fork(), { road: "in", s: 10, dir: 1 }, 310, 0, "short", false, midEast)).toBeNull();
  });
});

describe("走っていて通れない所に当たる", () => {
  it("分岐で通れない地区へ入る腕は候補に出ず、当たった所を覚える", () => {
    const ride = new Ride(fork(), { road: "in", s: 100, dir: 1 }, new AutoPower(150));
    ride.gate = eastSide;
    for (let i = 0; i < 120 * 3 && !ride.upcoming; i++) ride.step();
    const u = ride.upcoming!;
    expect(u.choices.map((c) => c.arm.road)).toEqual(["side"]);
    expect(u.closed?.map((c) => c.arm.road)).toEqual(["east"]);
    expect(ride.gateHit).not.toBeNull();
  });
  it("道の途中から通れない所は、手前で止まって折り返す", () => {
    const ride = new Ride(fork(), { road: "east", s: 1, dir: 1 }, new AutoPower(200));
    ride.gate = midEast;
    let maxX = 0;
    for (let i = 0; i < 120 * 60; i++) {
      ride.step();
      maxX = Math.max(maxX, ride.pose().x);
    }
    expect(maxX).toBeLessThan(281);
    expect(ride.uTurns).toBeGreaterThanOrEqual(1);
  });
  it("今いる所が通れない所なら効かない（出られなくならない）", () => {
    const ride = new Ride(fork(), { road: "east", s: 100, dir: 1 }, new AutoPower(200));
    ride.gate = midEast;
    for (let i = 0; i < 120 * 10; i++) ride.step();
    expect(ride.pose().x).toBeGreaterThan(340);
    expect(ride.uTurns).toBe(0);
  });
});

describe("届けた件数で地区が開く", () => {
  const start = () => new Set<AreaId>([ISLAND_AREA_RULES.start]);
  it("件数に届くまでは開かず、届くと並びの順に開く", () => {
    expect(autoOpenAreas(start(), 5, ISLAND_AREA_RULES)).toEqual([]);
    expect(autoOpenAreas(start(), 6, ISLAND_AREA_RULES).map((a) => a.id)).toEqual(["arcade"]);
    expect(autoOpenAreas(start(), 11, ISLAND_AREA_RULES).map((a) => a.id)).toEqual(["arcade", "port", "hill"]);
  });
  it("寄って開いた前の保存の地区は数に入れ、残りを並びの順に開く", () => {
    const opened = new Set<AreaId>(["center", "hill"]);
    expect(autoOpenAreas(opened, 8, ISLAND_AREA_RULES).map((a) => a.id)).toEqual(["arcade"]);
    expect(nextArea(new Set<AreaId>(["center", "hill", "arcade"]), ISLAND_AREA_RULES)?.id).toBe("port");
  });
  it("全部開いたら何も開かない", () => {
    const all = new Set(ISLAND_AREA_RULES.areas.map((a) => a.id));
    expect(autoOpenAreas(all, 100, ISLAND_AREA_RULES)).toEqual([]);
    expect(nextArea(all, ISLAND_AREA_RULES)).toBeNull();
  });
});
