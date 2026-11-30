// 島の変換の結果を数える（島の草案 9 章 I-a: 区画からはみ出す建物 0、歩道の切れ目 0）。
// - はみ出し: 描く建物（変換後の向きのある長方形）の角が、その建物の敷地（碁盤では区画の中の敷地と区画）の外へ出る物。0.05m までは丸めの誤差として数えない
// - 建物どうしの重なり
// - 路面・歩道との重なり: 建物の長方形の上に 1m ごとに置いた点が、走る道の路面の端から、その側の歩道の幅（無ければ 0）より内にある物（0.2m を超える深さ。App Store の草案 3.5）
// - 歩道の切れ目: 走る道の片側の口から口までの 4m ごとの点で、前後に歩道があるのに歩道の無い点の並び（橋・トンネルを除く）
// - 歩道の無い側: 口から口までずっと歩道の無い道の片側

import { BUILDING_REC } from "../../src/shared/world/hokkaido.ts";
import type { BuildingStats } from "../hokkaido/buildings.ts";
import type { BuiltRoad } from "../hokkaido/roads.ts";
import type { RoadsideSample } from "../hokkaido/sidewalks.ts";
import type { IslandSource } from "./generate.ts";

export function islandChecks(src: IslandSource, roads: BuiltRoad[], data: Float32Array, roadside: Map<string, RoadsideSample[]>, bstats: BuildingStats | null, probe?: (x: number, z: number) => unknown) {
  const town = src.town;
  const n = data.length / BUILDING_REC;
  const corners = (o: number) => {
    const [cx, cz, w, d, , a] = [data[o], data[o + 1], data[o + 2], data[o + 3], data[o + 4], data[o + 5]];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return [
      [w / 2, d / 2],
      [-w / 2, d / 2],
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
    ].map(([u, v]) => [cx + u * ca - v * sa, cz + u * sa + v * ca] as [number, number]);
  };
  // 描いた建物 → 生成した建物（外形の重心が 0.3m 以内）→ 敷地
  const srcGrid = new Map<string, { x: number; z: number; id: string }[]>();
  for (const b of src.osm.buildings) {
    let x = 0;
    let z = 0;
    for (let k = 0; k < b.ring.length; k += 2) {
      x += b.ring[k];
      z += b.ring[k + 1];
    }
    x /= b.ring.length / 2;
    z /= b.ring.length / 2;
    const key = `${Math.floor(x / 10)},${Math.floor(z / 10)}`;
    (srcGrid.get(key) ?? srcGrid.set(key, []).get(key)!).push({ x, z, id: b.id });
  }
  const sourceOf = (x: number, z: number) => {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const q of srcGrid.get(`${Math.floor(x / 10) + a},${Math.floor(z / 10) + b}`) ?? []) if (Math.hypot(q.x - x, q.z - z) < 0.3) return q.id;
    return null;
  };
  /** 点の、凸多角形の外への出（中なら 0 以下） */
  const outOf = (poly: [number, number][], p: [number, number]) => {
    let sgn = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      sgn += a[0] * b[1] - b[0] * a[1];
    }
    let worst = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // 外向きの距離
      const c = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
      worst = Math.max(worst, sgn > 0 ? -c : c);
    }
    return worst;
  };
  let outside = 0;
  let noLot = 0;
  const noLotList: { x: number; z: number }[] = [];
  let worstOut = 0;
  const outsideList: { x: number; z: number; by: number }[] = [];
  for (let k = 0; k < n; k++) {
    const o = k * BUILDING_REC;
    const id = sourceOf(data[o], data[o + 1]);
    const lot = id ? src.lotOf.get(id) : undefined;
    if (!lot) {
      noLot++;
      if (noLotList.length < 40) noLotList.push({ x: +data[o].toFixed(1), z: +data[o + 1].toFixed(1) });
      continue;
    }
    let by = 0;
    for (const c of corners(o)) by = Math.max(by, outOf(lot, c));
    // 碁盤の建物は区画（敷地の境）の中も見る
    if (id!.startsWith("g")) {
      const q = town.blocks[town.lots[Number(id!.slice(1))].block].quad;
      for (const c of corners(o)) by = Math.max(by, outOf(q, c));
    }
    if (by > 0.05) {
      outside++;
      if (outsideList.length < 20) outsideList.push({ x: +data[o].toFixed(1), z: +data[o + 1].toFixed(1), by: +by.toFixed(2) });
    }
    worstOut = Math.max(worstOut, by);
  }
  // 建物どうしの重なり（分離軸）
  let pairs = 0;
  {
    const cell = 30;
    const g = new Map<string, number[]>();
    const cs: [number, number][][] = [];
    for (let k = 0; k < n; k++) {
      cs.push(corners(k * BUILDING_REC));
      const key = `${Math.floor(data[k * BUILDING_REC] / cell)},${Math.floor(data[k * BUILDING_REC + 1] / cell)}`;
      (g.get(key) ?? g.set(key, []).get(key)!).push(k);
    }
    const sep = (A: [number, number][], B: [number, number][]) => {
      for (const poly of [A, B])
        for (let i = 0; i < 4; i++) {
          const p = poly[i], q = poly[(i + 1) % 4];
          const nx = -(q[1] - p[1]), nz = q[0] - p[0];
          const pa = A.map((v) => v[0] * nx + v[1] * nz);
          const pb = B.map((v) => v[0] * nx + v[1] * nz);
          if (Math.max(...pa) <= Math.min(...pb) + 1e-3 || Math.max(...pb) <= Math.min(...pa) + 1e-3) return true;
        }
      return false;
    };
    for (let k = 0; k < n; k++) {
      const gx = Math.floor(data[k * BUILDING_REC] / cell), gz = Math.floor(data[k * BUILDING_REC + 1] / cell);
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++)
          for (const m of g.get(`${gx + a},${gz + b}`) ?? []) if (m > k && !sep(cs[k], cs[m])) pairs++;
    }
  }

  // 路面・歩道との重なり: 道の片側の 4m ごとの点（roadside）から、外向きに歩道の幅までの帯
  const bands: { x: number; z: number; nx: number; nz: number; tx: number; tz: number; hw: number; walk: number }[] = [];
  const roadOf = new Map<string, BuiltRoad>();
  roads.forEach((r, i) => roadOf.set(String(i), r));
  for (const [key, list] of roadside) {
    const road = roadOf.get(key.split("|")[0]);
    if (!road) continue;
    for (const p of list) bands.push({ x: p.x, z: p.z, nx: p.nx, nz: p.nz, tx: p.nz, tz: -p.nx, hw: road.width / 2, walk: p.walk });
  }
  const cell = 20;
  const grid = new Map<string, number[]>();
  bands.forEach((b, i) => {
    const k = `${Math.floor(b.x / cell)},${Math.floor(b.z / cell)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
  });
  let overlap = 0;
  let worstDepth = 0;
  const overlapList: { x: number; z: number; depth: number }[] = [];
  for (let k = 0; k < n; k++) {
    const o = k * BUILDING_REC;
    const [cx, cz, w, d, , a] = [data[o], data[o + 1], data[o + 2], data[o + 3], data[o + 4], data[o + 5]];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    let depth = 0;
    const nu = Math.max(2, Math.ceil(w) + 1);
    const nv = Math.max(2, Math.ceil(d) + 1);
    for (let iu = 0; iu < nu; iu++)
      for (let iv = 0; iv < nv; iv++) {
        if (iu > 0 && iu < nu - 1 && iv > 0 && iv < nv - 1) continue; // 外周だけ
        const u = -w / 2 + (w * iu) / (nu - 1);
        const v = -d / 2 + (d * iv) / (nv - 1);
        const x = cx + u * ca - v * sa;
        const z = cz + u * sa + v * ca;
        for (let gx = Math.floor(x / cell) - 1; gx <= Math.floor(x / cell) + 1; gx++)
          for (let gz = Math.floor(z / cell) - 1; gz <= Math.floor(z / cell) + 1; gz++)
            for (const i of grid.get(`${gx},${gz}`) ?? []) {
              const b = bands[i];
              const along = (x - b.x) * b.tx + (z - b.z) * b.tz;
              if (Math.abs(along) > 2) continue; // 4m ごとの点の受け持ち
              const out = (x - b.x) * b.nx + (z - b.z) * b.nz;
              const inner = b.hw + b.walk - out;
              if (out > -b.hw && inner > depth) depth = inner;
            }
      }
    if (depth > 0.2) {
      overlap++;
      if (overlapList.length < 20) overlapList.push({ x: +cx.toFixed(1), z: +cz.toFixed(1), depth: +depth.toFixed(2) });
    }
    worstDepth = Math.max(worstDepth, depth);
  }

  // 歩道の切れ目
  let gaps = 0;
  let gapPoints = 0;
  let bareSides = 0;
  let sides = 0;
  let walkKm = 0;
  const gapList: { road: string; x: number; z: number; points: number; probe?: unknown }[] = [];
  for (const [key, list0] of roadside) {
    const list = list0.filter((p) => !p.span);
    if (!list.length) continue;
    sides++;
    const has = list.map((p) => p.walk >= 1.2);
    if (!has.some(Boolean)) {
      bareSides++;
      continue;
    }
    for (let i = 1; i < list.length; i++) if (has[i] && has[i - 1]) walkKm += Math.hypot(list[i].x - list[i - 1].x, list[i].z - list[i - 1].z) / 1000;
    const first = has.indexOf(true);
    const last = has.lastIndexOf(true);
    for (let i = first; i <= last; i++) {
      if (has[i]) continue;
      let j = i;
      while (!has[j]) j++;
      gaps++;
      gapPoints += j - i;
      if (gapList.length < 30) gapList.push({ road: roads[Number(key.split("|")[0])]?.id ?? key, x: +list[i].x.toFixed(1), z: +list[i].z.toFixed(1), points: j - i, ...(probe ? { probe: probe(list[i].x, list[i].z) } : {}) });
      i = j;
    }
  }
  return {
    buildingsInput: town.buildings.length,
    buildingsDrawn: n,
    buildingsDropped: bstats ? { onRoad: bstats.onRoad, tooSmall: bstats.tooSmall, skipped: bstats.skipped } : null,
    outsideLot: outside,
    outsideLotMaxM: +worstOut.toFixed(3),
    outsideList,
    noLot,
    noLotList,
    buildingPairsOverlapping: pairs,
    overlapRoadOrWalk: overlap,
    overlapMaxDepthM: +worstDepth.toFixed(2),
    overlapList,
    sidewalk: { sides, bareSides, gaps, gapPoints, km: +walkKm.toFixed(2), gapList },
  };
}
