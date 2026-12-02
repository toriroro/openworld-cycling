// 行き先までの最短経路（モック仕様 6.3「地図で行き先を指定すると、最短経路に沿って分岐を自動で選ぶ」）。
// 読み込み済みの道路網の上で、接続点を頂点・接続点の間の道路を辺にしたダイクストラ法。
// 曲がるたびに重みを足して、まっすぐ進む回数の多い経路にする（配達の草案 26 章）。

import type { JunctionArm, Road } from "../shared/world/types.ts";
import { type RoadNetwork, type RoadPosition, sampleRoad } from "./road-network.ts";

export interface PlanStep {
  /** この接続点で選ぶ腕 */
  junction: string;
  arm: JunctionArm;
}

export interface RoutePlan {
  steps: PlanStep[];
  length: number;
  /** 行き先の道路上の位置 */
  goal: { road: string; s: number };
}

/**
 * (x, z) に最も近い道路上の点。skipIslands で、道路網の一番大きなつながりに入らない道路（Road.island）を除く
 * （その上に行き先を置くと、つながっていないので経路が無い）
 */
export function nearestOnNetwork(net: RoadNetwork, x: number, z: number, skipIslands = false, skipCycleway = false): { road: string; s: number; d: number } | null {
  let best: { road: string; s: number; d: number } | null = null;
  for (const r of net.roads.values()) {
    if (skipIslands && r.island) continue;
    if (skipCycleway && r.kind === "cycleway") continue;
    const n = r.points.length / 3;
    const ds = r.length / (n - 1);
    for (let i = 0; i < n; i += 4) {
      const dx = r.points[i * 3] + r.origin[0] - x;
      const dz = r.points[i * 3 + 2] + r.origin[1] - z;
      const d = dx * dx + dz * dz;
      if (!best || d < best.d) best = { road: r.id, s: i * ds, d };
    }
  }
  return best ? { ...best, d: Math.sqrt(best.d) } : null;
}

/**
 * 経路の引き方（配達の草案 14.1）: 近い = 道のり、坂が少ない = 上る高さ 1m を道のり 25m に数える、
 * 大きい道 = 等級ごとに道のりへ倍率（住宅街の道・山道は長く、幹線は短く数える）【初期値】
 */
export type RouteStyle = "short" | "flat" | "main";
export const ROUTE_STYLE_LABELS: Record<RouteStyle, string> = { short: "近い", flat: "坂が少ない", main: "大きい道" };
const CLIMB_COST = 25;
const CLASS_FACTOR = [0.85, 0.95, 1.3, 1.6, 0.9];

/** 道路の点ごとの、始めからの上りの合計と下りの合計 (m) */
const climbCache = new WeakMap<Road, { up: Float32Array; down: Float32Array; ds: number }>();
function climbsOf(r: Road) {
  let c = climbCache.get(r);
  if (c) return c;
  const n = r.points.length / 3;
  const up = new Float32Array(n);
  const down = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    const dy = r.points[i * 3 + 1] - r.points[i * 3 - 2];
    up[i] = up[i - 1] + Math.max(0, dy);
    down[i] = down[i - 1] + Math.max(0, -dy);
  }
  c = { up, down, ds: r.length / (n - 1) };
  climbCache.set(r, c);
  return c;
}

/** 道路の s0 から s1 まで進む重み */
export function segmentCost(r: Road, s0: number, s1: number, style: RouteStyle): number {
  const len = Math.abs(s1 - s0);
  if (style === "short") return len;
  if (style === "main") return len * (CLASS_FACTOR[r.cls] ?? 1);
  const c = climbsOf(r);
  const n = c.up.length;
  const i0 = Math.min(n - 1, Math.max(0, Math.round(s0 / c.ds)));
  const i1 = Math.min(n - 1, Math.max(0, Math.round(s1 / c.ds)));
  // 道のりが増える向きなら上りの合計、減る向きなら下りの合計が、その向きに上る高さ
  const climb = i1 >= i0 ? c.up[i1] - c.up[i0] : c.down[i0] - c.down[i1];
  return len + CLIMB_COST * climb;
}

/**
 * 接続点で曲がる時に足す重み (m)。まっすぐ進む回数の多い経路を選ぶ（配達の草案 26 章）【初期値】。
 * 入る向きと出る向きのなす角が約 35° 未満（内積 0.82 以上）なら、まっすぐとみなす
 */
export const TURN_COST = 150;
const STRAIGHT_DOT = 0.82;

/** 道路 r の位置 s での、向き dir に進む時の水平の向き（単位ベクトル） */
function headingAt(r: Road, s: number, dir: number): [number, number] {
  const P = r.points;
  const n = P.length / 3;
  const ds = r.length / (n - 1);
  const i = Math.min(n - 1, Math.max(0, Math.round(s / ds)));
  const a = Math.max(0, i - 2);
  const b = Math.min(n - 1, i + 2);
  const dx = (P[b * 3] - P[a * 3]) * dir;
  const dz = (P[b * 3 + 2] - P[a * 3 + 2]) * dir;
  const l = Math.sqrt(dx * dx + dz * dz) || 1;
  return [dx / l, dz / l];
}

/** 道路 inRoad を向き inDir で接続点（その道路の位置 inS）に入り、腕 arm へ出る時に曲がるか */
export function isTurn(net: RoadNetwork, inRoad: string, inS: number, inDir: number, arm: JunctionArm): boolean {
  const ri = net.roads.get(inRoad);
  const ro = net.roads.get(arm.road);
  if (!ri || !ro) return false;
  const [ax, az] = headingAt(ri, inS, inDir);
  const [bx, bz] = headingAt(ro, arm.s, arm.dir);
  return ax * bx + az * bz < STRAIGHT_DOT;
}

/** 行き先と接続点の位置の比べで許す誤差 (m) */
const GOAL_EPS = 0.5;
/** 通れない所を見る間隔 (m) */
const GATE_STEP = 15;

/** 今の位置から行き先までの経路。行けなければ null */
export function planRoute(
  net: RoadNetwork,
  from: RoadPosition,
  goalX: number,
  goalZ: number,
  style: RouteStyle = "short",
  noCycleway = false,
  /** 通れない所（地区の開放の草案）。区間の上を GATE_STEP m ごとに見て、通れない点のある区間を使わない */
  gate: ((x: number, z: number) => boolean) | null = null,
): RoutePlan | null {
  // 今いる道路が切れ端の上でなければ、行き先も切れ端の上に置かない
  // 車は自転車道の上に行き先を置かない（川沿いの自転車道の上の行き先へは経路が無く、行き先なしで町の外まで走り続けていた。配達の草案 36.13）
  const goal = nearestOnNetwork(net, goalX, goalZ, !net.roads.get(from.road)?.island, noCycleway);
  if (!goal) return null;
  // 頂点: 接続点と、そこへ来た道路・向き（来た道をそのまま戻る経路を作らないため）。始点は "@start"、終点は "@goal"
  const dist = new Map<string, number>();
  /** 頂点までの道のり（重みとは別。引き方が「近い」なら同じ） */
  const len = new Map<string, number>();
  const cost = (road: string, s0: number, s1: number) => {
    const r = net.roads.get(road);
    return r ? segmentCost(r, s0, s1, style) : Math.abs(s1 - s0);
  };
  const shut = new Map<string, boolean>();
  /** 道路 road の s0〜s1 に通れない点があるか */
  const closed = (road: string, s0: number, s1: number) => {
    if (!gate) return false;
    const k = `${road}|${s0}|${s1}`;
    let v = shut.get(k);
    if (v === undefined) {
      v = false;
      const r = net.roads.get(road);
      if (r) {
        const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / GATE_STEP));
        for (let i = 0; i <= n && !v; i++) {
          const p = sampleRoad(r, s0 + ((s1 - s0) * i) / n);
          v = gate(p.x, p.z);
        }
      }
      shut.set(k, v);
    }
    return v;
  };
  const prev = new Map<string, { from: string; junction: string; arm: JunctionArm } | null>();
  const heap: [number, string][] = [];
  const push = (d: number, v: string) => {
    heap.push([d, v]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): [number, string] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  /** 道路 road の位置 s から向き dir に進んで最初に着く接続点 */
  const nextOn = (road: string, s: number, dir: 1 | -1) => {
    const list = net.junctionsOn(road);
    if (dir > 0) {
      for (const j of list) if (j.s > s + 1e-6) return j;
    } else for (let i = list.length - 1; i >= 0; i--) if (list[i].s < s - 1e-6) return list[i];
    return null;
  };
  // 始点から: 今の向きにだけ進める（走行中に向きは変えない）
  dist.set("@start", 0);
  len.set("@start", 0);
  prev.set("@start", null);
  push(0, "@start");
  // turn: この腕へ曲がる重み。行き先がこの腕の上なら足さない（接続点の上の行き先に、曲がる腕から着いたことにしない）
  const relax = (fromV: string, base: number, road: string, s: number, dir: 1 | -1, junction: string, arm: JunctionArm | null, turn = 0) => {
    // 行き先が同じ道路のこの向きの先にあれば終点へ。
    // 0.5m の誤差を許す（行き止まりの端に行き先があると、端の接続点の s と行き先の s が丸めで 0.001m ずれ、どこからも着けなかった。藻岩山展望台）
    if (road === goal.road && (goal.s - s) * dir >= -GOAL_EPS) {
      const nj = nextOn(road, s, dir);
      if ((!nj || (nj.s - goal.s) * dir >= -GOAL_EPS) && !closed(road, s, goal.s)) {
        const d = base + cost(road, s, goal.s);
        if (d < (dist.get("@goal") ?? Infinity)) {
          dist.set("@goal", d);
          len.set("@goal", (len.get(fromV) ?? 0) + Math.abs(goal.s - s));
          prev.set("@goal", arm ? { from: fromV, junction, arm } : { from: fromV, junction: "", arm: { road, s, dir } });
          push(d, "@goal");
        }
      }
    }
    const nj = nextOn(road, s, dir);
    if (!nj || closed(road, s, nj.s)) return;
    const d = base + turn + cost(road, s, nj.s);
    const v = `${nj.junction.id}|${road}|${dir}|${nj.s}`;
    if (d < (dist.get(v) ?? Infinity)) {
      dist.set(v, d);
      len.set(v, (len.get(fromV) ?? 0) + Math.abs(nj.s - s));
      prev.set(v, arm ? { from: fromV, junction, arm } : { from: fromV, junction: "", arm: { road, s, dir } });
      push(d, v);
    }
  };
  const done = new Set<string>();
  while (heap.length) {
    const [d, v] = pop();
    if (done.has(v)) continue;
    done.add(v);
    if (v === "@goal") break;
    if (v === "@start") {
      relax(v, 0, from.road, from.s, from.dir, "", null);
      continue;
    }
    const [jid, inRoad, inDir, inS] = v.split("|");
    const j = net.junctions.get(jid);
    if (!j) continue;
    for (const a of j.arms) {
      if (!net.roads.has(a.road)) continue;
      // 車は自転車道を通らない（配達の草案 33 章）
      if (noCycleway && net.roads.get(a.road)!.kind === "cycleway") continue;
      // 来た道へそのまま戻る腕は使わない
      if (a.road === inRoad && a.dir === -Number(inDir) && Math.abs(a.s - Number(inS)) < 0.5) continue;
      relax(v, d, a.road, a.s, a.dir, jid, a, isTurn(net, inRoad, Number(inS), Number(inDir), a) ? TURN_COST : 0);
    }
  }
  if (!dist.has("@goal")) return null;
  // たどり直して、接続点ごとに選ぶ腕の列にする
  const steps: PlanStep[] = [];
  let v = "@goal";
  while (v !== "@start") {
    const p = prev.get(v);
    if (!p) break;
    if (p.junction) steps.push({ junction: p.junction, arm: p.arm });
    v = p.from;
  }
  steps.reverse();
  return { steps, length: len.get("@goal")!, goal: { road: goal.road, s: goal.s } };
}

/**
 * 経路の線（世界座標 x, z の交互の並び）。今の位置 from から、接続点ごとに選ぶ腕をたどって行き先まで（地図に引く。配達の草案 26 章）。
 * 道路の点を間引かずに使う。経路の途中で道路が読み込まれていなければ、そこまで
 */
export function planPath(net: RoadNetwork, from: RoadPosition, plan: RoutePlan): number[] {
  const out: number[] = [];
  const along = (r: Road, s0: number, s1: number) => {
    const P = r.points;
    const n = P.length / 3;
    const ds = r.length / (n - 1);
    const put = (s: number) => {
      const f = Math.min(n - 1, Math.max(0, s / ds));
      const i = Math.min(n - 2, Math.floor(f));
      const t = f - i;
      out.push(P[i * 3] + (P[(i + 1) * 3] - P[i * 3]) * t + r.origin[0], P[i * 3 + 2] + (P[(i + 1) * 3 + 2] - P[i * 3 + 2]) * t + r.origin[1]);
    };
    put(s0);
    if (s1 > s0) for (let i = Math.floor(s0 / ds) + 1; i * ds < s1; i++) put(i * ds);
    else for (let i = Math.ceil(s0 / ds) - 1; i * ds > s1; i--) put(i * ds);
    put(s1);
  };
  let road = from.road;
  let s = from.s;
  let dir = from.dir;
  for (const st of plan.steps) {
    const r = net.roads.get(road);
    if (!r) return out;
    let at: number | null = null;
    for (const j of net.junctionsOn(road)) {
      if (j.junction.id !== st.junction || (j.s - s) * dir < -GOAL_EPS) continue;
      if (at === null || Math.abs(j.s - s) < Math.abs(at - s)) at = j.s;
    }
    if (at === null) return out;
    along(r, s, at);
    road = st.arm.road;
    s = st.arm.s;
    dir = st.arm.dir;
  }
  const r = net.roads.get(road);
  if (r && road === plan.goal.road) along(r, s, plan.goal.s);
  return out;
}
