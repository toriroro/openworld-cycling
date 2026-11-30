// 交差点の中での左右の操作（車線を移る・幅寄せ）。前は交差点の中では横の動きが出ず、出た所で押した方へ跳んでいた（配達の草案 40 章）
import { describe, expect, it } from "vitest";
import { AutoPower } from "../src/sim/power.ts";
import { Ride } from "../src/sim/ride.ts";
import { RoadNetwork } from "../src/sim/road-network.ts";
import type { Junction, Road } from "../src/shared/world/types.ts";

/** n×n の格子（一辺 200m、幅 10m）。交差点ごとに道路が分かれるので、直進も「曲がる線」を通る */
function grid(n: number) {
  const net = new RoadNetwork();
  const B = 200;
  const arms = new Map<string, Junction>();
  const jid = (i: number, k: number) => `j${i}_${k}`;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++) arms.set(jid(i, k), { id: jid(i, k), x: i * B, y: 0, z: k * B, arms: [] } as unknown as Junction);
  const add = (id: string, a: [number, number], b: [number, number]) => {
    const steps = B / 4;
    const pts = new Float32Array((steps + 1) * 3);
    for (let t = 0; t <= steps; t++) {
      pts[t * 3] = ((b[0] - a[0]) * B * t) / steps;
      pts[t * 3 + 2] = ((b[1] - a[1]) * B * t) / steps;
    }
    const road = { id, cls: 1, width: 10, surface: "paved", origin: [a[0] * B, a[1] * B], points: pts, length: B, spans: [], name: id, kind: "main", start: jid(...a), end: jid(...b) } as unknown as Road;
    net.addRoad(road);
    arms.get(jid(...a))!.arms.push({ road: id, s: 0, dir: 1 });
    arms.get(jid(...b))!.arms.push({ road: id, s: B, dir: -1 });
  };
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++) {
      if (i + 1 < n) add(`h${i}_${k}`, [i, k], [i + 1, k]);
      if (k + 1 < n) add(`v${i}_${k}`, [i, k], [i, k + 1]);
    }
  for (const j of arms.values()) net.addJunction(j);
  return net;
}

/**
 * h0_1 を東へ走り、j1_1 を dir（0 直進・1 右・−1 左）へ抜ける。交差点の中（曲がる線の上）に入った所で press を呼ぶ。
 * 1 歩ごとの横の動き（進む向きに直角な成分）のいちばん大きい値 (m) と、出た後の左右位置を返す
 */
function crossWith(dir: -1 | 0 | 1, press: (r: Ride) => void) {
  const net = grid(3);
  const ride = new Ride(net, { road: "h0_1", s: 100, dir: 1 }, new AutoPower(250));
  let prev = ride.pose();
  let maxSide = 0;
  let pressed = false;
  let left = false;
  for (let i = 0; i < 120 * 30; i++) {
    if (ride.upcoming && ride.upcoming.junction.id === "j1_1" && ride.upcoming.selected === null) ride.chooseDirection(dir);
    if (ride.turn && !pressed) {
      press(ride);
      pressed = true;
    }
    ride.step();
    const p = ride.pose();
    const mx = p.x - prev.x;
    const mz = p.z - prev.z;
    // 前の向きに直角な成分
    const side = Math.abs(-prev.dz * mx + prev.dx * mz);
    maxSide = Math.max(maxSide, side);
    prev = p;
    if (pressed && !ride.turn && ride.pos.road !== "h0_1") {
      // 出てから 3 秒走って落ち着かせる
      if (!left) left = true;
      for (let k = 0; k < 360; k++) {
        ride.step();
        const q = ride.pose();
        maxSide = Math.max(maxSide, Math.abs(-prev.dz * (q.x - prev.x) + prev.dx * (q.z - prev.z)));
        prev = q;
      }
      break;
    }
  }
  return { maxSide, pressed, offset: ride.offset, laneShift: ride.laneShift, road: ride.pos.road };
}

describe("交差点の中で左右を押す（配達の草案 40 章）", () => {
  // 1 歩（1/120 秒）の横の動きの上限。左右を動かす速さ（2.5m/s〜）と、曲がる線の向きの変わり目を足しても 0.1m に届かない
  const SMOOTH = 0.1;

  for (const dir of [0, 1, -1] as const) {
    it(`${dir === 0 ? "直進" : dir > 0 ? "右折" : "左折"}の途中で右へ 2 回押すと、跳ばずになめらかに動き、出た後も押した分ずれている`, () => {
      const base = crossWith(dir, () => {});
      const moved = crossWith(dir, (r) => {
        r.shiftLane(0.8);
        r.shiftLane(0.8);
      });
      expect(moved.pressed).toBe(true);
      expect(base.maxSide).toBeLessThan(SMOOTH);
      expect(moved.maxSide).toBeLessThan(SMOOTH);
      expect(moved.offset - base.offset).toBeCloseTo(1.6, 1);
    });
  }

  it("交差点の中の「横」（幅寄せ）も、出た所で跳ばない", () => {
    const moved = crossWith(0, (r) => r.yose(1));
    expect(moved.maxSide).toBeLessThan(SMOOTH);
  });
});
