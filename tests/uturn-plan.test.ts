// 経路で U ターンを選ぶ（配達の草案 37 章）: 行き止まりの脇道・すぐ後ろの行き先
import { describe, expect, it } from "vitest";
import { PACE_ASSIST, PACE_SPEED } from "../src/shared/stamina.ts";
import type { Junction, Road } from "../src/shared/world/types.ts";
import { ManualPower } from "../src/sim/power.ts";
import { Ride } from "../src/sim/ride.ts";
import { RoadNetwork } from "../src/sim/road-network.ts";

/** 東西の道（0〜400m）の真ん中から、北へ 150m の行き止まりの脇道 */
function deadEnd() {
  const net = new RoadNetwork();
  const mk = (id: string, from: [number, number], to: [number, number]) => {
    const n = 51;
    const pts = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pts[i * 3] = ((to[0] - from[0]) * i) / (n - 1);
      pts[i * 3 + 2] = ((to[1] - from[1]) * i) / (n - 1);
    }
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    net.addRoad({ id, cls: 3, width: 6, surface: "paved", origin: from, points: pts, length: len, spans: [], name: id, kind: "residential", start: "", end: "" } as unknown as Road);
    return len;
  };
  const w = mk("w", [0, 0], [200, 0]);
  mk("e", [200, 0], [400, 0]);
  mk("dead", [200, 0], [200, -150]);
  net.addJunction({ id: "j", x: 200, y: 0, z: 0, arms: [{ road: "w", s: w, dir: -1 }, { road: "e", s: 0, dir: 1 }, { road: "dead", s: 0, dir: 1 }] } as unknown as Junction);
  return net;
}

function rider(net: RoadNetwork, pos: { road: string; s: number; dir: 1 | -1 }, auto: boolean) {
  const power = new ManualPower();
  power.pace = 2;
  const ride = new Ride(net, pos, power);
  ride.assist = PACE_ASSIST[2];
  ride.cruise = PACE_SPEED[2] / 3.6;
  ride.autoUTurn = auto;
  return ride;
}

describe("経路で U ターンを選ぶ", () => {
  it("行き止まりの脇道を奥へ向かっている時、行き先が後ろなら U ターンして着く", () => {
    const net = deadEnd();
    const ride = rider(net, { road: "dead", s: 20, dir: 1 }, true);
    for (let i = 0; i < 120 * 5; i++) ride.step();
    expect(ride.setGoal(350, 0)).toBe(true);
    let t = 0;
    while (!ride.goalReached && t < 120 * 120) {
      ride.step();
      t++;
    }
    expect(ride.goalReached).toBe(true);
    expect(ride.uTurns).toBe(1);
    const p = ride.pose();
    // 行き先の 15m 手前で着いたことになる（道の上の位置。横は車線の分ずれる）
    expect(Math.hypot(p.x - 350, p.z)).toBeLessThan(25);
  });

  it("眺める乗り方（autoUTurn なし）では今までどおり今の向きにだけ引く", () => {
    const net = deadEnd();
    const ride = rider(net, { road: "dead", s: 20, dir: 1 }, false);
    expect(ride.setGoal(350, 0)).toBe(false);
    expect(ride.uTurnPending).toBe(false);
  });

  it("止まっていれば、その場で向きを変えて引く", () => {
    const net = deadEnd();
    const ride = rider(net, { road: "dead", s: 20, dir: 1 }, true);
    expect(ride.speed).toBe(0);
    expect(ride.setGoal(350, 0)).toBe(true);
    expect(ride.pos.dir).toBe(-1);
    expect(ride.uTurnPending).toBe(false);
    expect(ride.plan!.steps[0].arm.road).toBe("e");
  });

  it("すぐ後ろの行き先には U ターンし、前へ回れる行き先には U ターンしない", () => {
    const net = deadEnd();
    // 東の道を東へ。行き先は 30m 後ろ（前へは行き止まりで回れない道なので、後ろだけ）
    const behind = rider(net, { road: "e", s: 100, dir: 1 }, true);
    expect(behind.setGoal(270, 0)).toBe(true);
    expect(behind.pos.dir).toBe(-1);
    // 西の道を東へ。行き先は前（東の道の先）
    const ahead = rider(net, { road: "w", s: 100, dir: 1 }, true);
    expect(ahead.setGoal(350, 0)).toBe(true);
    expect(ahead.pos.dir).toBe(1);
    expect(ahead.uTurnPending).toBe(false);
  });
});
