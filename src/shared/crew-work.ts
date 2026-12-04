// 雇った配達員がいま地図のどこにいるか（2026-12-04 のユーザーの指定「雇った配達員がマップのどこにいるか見れるようにしたい」）。
// 経済の計算は丁目ごとの件数だけで、配達員の位置は持たない。地図に出す位置は、働く辺り（指示した丁目、無ければ営業所）の周りの丁目を
// 行き来する形で、世界の時刻・種・配達員の id から決める（同じ時刻なら誰が見ても同じ。保存しない）。
// 1 往復の長さはその人の運べる件数から（1 日の働く時間 ÷ 件数）。往復の 7 割は動き、3 割は届け先で止まる。働く時間の外は休み（営業所。地図には出さない）。
// DOM・Three.js に依存しない純粋な関数。

import { type Arena, AREA, areaOf, type Company, crewPlan, reachOf, VEHICLES } from "./economy.ts";
import { hash, hashString } from "./world/hash.ts";
import { worldHour, worldMs } from "./world/weather.ts";

/** 働く時間（世界の時刻）と、往復のうち動いている割合【初期値】 */
export const CREW_WORK = { from: 7, to: 24, move: 0.7 } as const;

export interface CrewSpot {
  id: string;
  no: number;
  x: number;
  z: number;
  /** 動いている（届け先・営業所で止まっていれば false） */
  moving: boolean;
  /** 働く時間の外（営業所で休み） */
  off: boolean;
  /** 指示した働く辺り（無ければ null） */
  area: string | null;
}

/** 中心の周りの丁目の候補（注文の多さの重みの積み上げ）。中心と半径が同じなら使い回す */
const nearCache = new WeakMap<Arena, Map<string, { idx: number[]; cum: number[] }>>();
function nearby(arena: Arena, x: number, z: number, r: number): { idx: number[]; cum: number[] } {
  let m = nearCache.get(arena);
  if (!m) nearCache.set(arena, (m = new Map()));
  const key = `${Math.round(x)}|${Math.round(z)}|${Math.round(r)}`;
  let v = m.get(key);
  if (v) return v;
  const idx: number[] = [];
  const cum: number[] = [];
  let sum = 0;
  arena.chomes.forEach((c, i) => {
    if ((c.x - x) * (c.x - x) + (c.z - z) * (c.z - z) > r * r) return;
    sum += Math.max(0.05, c.base);
    idx.push(i);
    cum.push(sum);
  });
  v = { idx, cum };
  if (m.size > 200) m.clear();
  m.set(key, v);
  return v;
}

/** 候補から 1 つ（u は 0〜1） */
function pickChome(n: { idx: number[]; cum: number[] }, u: number): number {
  const t = u * n.cum[n.cum.length - 1];
  let lo = 0;
  let hi = n.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (n.cum[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return n.idx[lo];
}

/** 時刻 ms（Unix ミリ秒）に、業者 c の町の配達員（便の運転手は除く）がいる所 */
export function crewSpots(arena: Arena, c: Company, day: number, ms: number, seed: number): CrewSpot[] {
  const plan = crewPlan(c, day);
  const depots = c.depots.map((d) => arena.chomes[arena.index.get(d) ?? -1]).filter(Boolean);
  if (!depots.length) return [];
  const hour = worldHour(ms);
  const off = hour < CREW_WORK.from || hour >= CREW_WORK.to;
  // 世界の分（往復の区切りに使う）
  const wmin = worldMs(ms) / 60000;
  const out: CrewSpot[] = [];
  for (const sl of plan.slots) {
    const m = sl.crew;
    const home = depots[(Math.max(1, m.no) - 1) % depots.length];
    const area = areaOf(c, m);
    const ap = area ? arena.chomes[arena.index.get(area) ?? -1] : null;
    if (off || sl.cap <= 0) {
      out.push({ id: m.id, no: m.no, x: home.x, z: home.z, moving: false, off: true, area });
      continue;
    }
    const center = ap ?? home;
    const r = reachOf(c.policy) * VEHICLES[sl.vehicle].reach * (ap ? AREA.reach : 1);
    const near = nearby(arena, center.x, center.z, Math.max(150, r));
    if (!near.idx.length) {
      out.push({ id: m.id, no: m.no, x: center.x, z: center.z, moving: false, off: false, area });
      continue;
    }
    // 1 往復の世界の分（働く時間 ÷ 運べる件数）。人ごとに区切りをずらす
    const k = hashString(m.id);
    const trip = ((CREW_WORK.to - CREW_WORK.from) * 60) / Math.max(1, sl.cap);
    const t = wmin / trip + (hash(seed ^ 0xc4e3, k, 0) % 1000) / 1000;
    const i = Math.floor(t);
    const f = t - i;
    const a = arena.chomes[pickChome(near, (hash(seed ^ 0xc4e5, k, i - 1) % 10000) / 10000)];
    const b = arena.chomes[pickChome(near, (hash(seed ^ 0xc4e5, k, i) % 10000) / 10000)];
    const moving = f < CREW_WORK.move;
    const p = moving ? f / CREW_WORK.move : 1;
    // 動き始めと止まる前はゆっくり（3 次の なめらかな 0→1）
    const e = p * p * (3 - 2 * p);
    out.push({ id: m.id, no: m.no, x: a.x + (b.x - a.x) * e, z: a.z + (b.z - a.z) * e, moving, off: false, area });
  }
  return out;
}
