// はまなす島の形と標高（島の草案 2・3 章、I-b）。
// 東西 約 6km・南北 約 5km。中心の碁盤（約 2.5km 四方）はほぼ平らで、北に森の山、北西に丘、東に岬、南に港。
// 生成の側の計算（scripts）なので三角関数・exp を使ってよい（実行時の分岐には通らない。変換の出力だけが実行時に使われる）。
// 座標は北海道の世界と同じ向き: x = 東、z = 南 [m]。中心の基準線（中央通・本町通）の交わる所を (0, 0) にする。

import type { Grid } from "../hokkaido/dem.ts";

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** 変換の範囲（地形の格子の外枠。海を含む） */
export const ISLAND_RECT: Rect = { x0: -2500, z0: -2150, x1: 2600, z1: 2150 };

/** 陸の外形の半径（東西・南北）。2026-11-30 に 3000・2500 → 2350・2100 → 2150・1950 → 1900・1750 と縮めた（ユーザーの指定「岸と街をもっと近く」。島の草案 15.20・15.21・15.23） */
const A = 1900;
const B = 1750;

/** 丘（北西。展望台）・森の山（北。神社）・岬（東。灯台）の中心と大きさ【初期値】 */
/** 丘は 15.23 で西（碁盤の西、北2条の線の先。× で消した西の 2 本の間）へ移し、小さくした */
export const HILL = { x: -1490, z: -250, h: 25, r: 180 };
export const FOREST = { x: 200, z: -1520, h: 40, r: 360 };
export const CAPE = { x: 2030, z: -150 };
/** 丘を回る道の半径 */
export const HILL_LOOP = 130;
/**
 * 砂浜（南西の岸。ユーザーの指定 2026-11-29）【初期値】。中心から見た向き（x = 東、z = 南の atan2 の度）の範囲。
 * 波打ち際から SAND m は 0.3〜0.5m（地形の色が砂になる高さ。src/workers/terrain-tile.ts の sand）、ROAD m で海沿いの道の高さ、
 * そこから BACK m で元の高さへ戻す。海沿いの道は陸の値 ROAD_V の線（岸から約 105m 内）
 */
export const BEACH = { th0: 126, th1: 156, ends: 5, sand: 60, road: 120, roadH: 2.5, back: 140, roadV: 0.87 };
/** 港の岸壁（南。中央通の先）。この範囲は平らにする */
export const PORT = { x0: -1100, x1: 400, z0: 1300, z1: 1650, quay: 1600, h: 2.5 };
/**
 * 東の港（工業地帯の東、岬の南。ユーザーの指定 2026-12-06「工業地帯を設定した東側に港を」）【初期値】。
 * 岸を x = quay の真っ直ぐな岸壁で切り（z0〜z1 の間。元の岸は 1,900〜2,000m）、岸壁の 250m 手前から平らにする。
 * 10m 格子の線（x = −2,500 + 10 の倍数）に岸壁を合わせる（地形の陸の端が岸壁の線にそろう）
 */
export const EAST_PORT = { z0: 280, z1: 1080, quay: 1870, h: 2.5 };

const sstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const bump = (x: number, z: number, c: { x: number; z: number }, r: number) => {
  const d2 = (x - c.x) ** 2 + (z - c.z) ** 2;
  return Math.exp(-d2 / (2 * r * r));
};

/** 陸の値: 1 未満が陸。中心で 0 */
export function landValue(x: number, z: number, seed: number, eastPort = true): number {
  // 岸壁の所は真っ直ぐな岸にする
  if (x > PORT.x0 && x < PORT.x1 && z > PORT.quay - 400) return z < PORT.quay ? 0.5 : 1.2;
  // 東の港の岸壁から先は海（手前の陸の値は元のまま。島を回る道の線を動かさない）。eastPort = false は港を作る前の形（前からある敷地を同じに作るため）
  if (eastPort && z > EAST_PORT.z0 && z < EAST_PORT.z1 && x >= EAST_PORT.quay) return 1.2;
  const th = Math.atan2(z, x);
  const p1 = (seed % 97) * 0.13;
  const p2 = (seed % 89) * 0.29;
  const p3 = (seed % 83) * 0.41;
  const wob = 1 + 0.05 * Math.sin(3 * th + p1) + 0.035 * Math.sin(5 * th + p2) + 0.02 * Math.sin(11 * th + p3);
  // 岬: 東へ細く突き出す
  const cape = 1 + 0.1 * bump(x, z, { x: A, z: -150 }, 260);
  const u = Math.abs(x) / (A * wob * (x > 0 ? cape : 1));
  const v = Math.abs(z) / (B * wob);
  return u ** 4 + v ** 4;
}

/** 砂浜の重み 0〜1（向きの範囲の端 BEACH.ends 度でなめらかに 0 へ） */
export function beachWeight(x: number, z: number): number {
  const th = (Math.atan2(z, x) * 180) / Math.PI;
  return sstep(BEACH.th0, BEACH.th0 + BEACH.ends, th) * (1 - sstep(BEACH.th1 - BEACH.ends, BEACH.th1, th));
}

/** 岸までのおよその距離 (m)。中心からの同じ向きの岸（陸の値 1）までの差 */
export function coastDistance(x: number, z: number, seed: number): number {
  const s = landValue(x, z, seed);
  const r = Math.hypot(x, z);
  // 陸の値は中心からの距離の 4 乗に比例する（同じ向きで）
  return s > 0 ? r * (1 / Math.sqrt(Math.sqrt(s)) - 1) : Infinity;
}

/** 高さ (m)。海は NaN（変換が海にする。build.ts の欠けの扱いと同じ）。eastPort = false は東の港を作る前の形 */
export function heightAt(x: number, z: number, seed: number, eastPort = true): number {
  const s = landValue(x, z, seed, eastPort);
  if (s >= 1) return Number.NaN;
  const inland = Math.sqrt(1 - s);
  // 岸の近くで山を下げる
  const coast = sstep(0, 0.3, 1 - s);
  let h = 1 + 9 * inland;
  h += coast * (HILL.h * bump(x, z, HILL, HILL.r) + FOREST.h * bump(x, z, FOREST, FOREST.r) + 22 * bump(x, z, CAPE, 220));
  // 砂浜: 岸からの距離で低くする
  const bw = beachWeight(x, z);
  if (bw > 0) {
    const d = coastDistance(x, z, seed);
    let hb: number;
    if (d < BEACH.sand) hb = 0.3 + (0.2 * d) / BEACH.sand;
    else if (d < BEACH.road) hb = 0.5 + ((BEACH.roadH - 0.5) * (d - BEACH.sand)) / (BEACH.road - BEACH.sand);
    else {
      const t = sstep(BEACH.road, BEACH.road + BEACH.back, d);
      hb = BEACH.roadH * (1 - t) + h * t;
    }
    h = h * (1 - bw) + hb * bw;
  }
  // 港の岸壁の辺りは平らに
  const px = Math.max(PORT.x0 - x, 0, x - PORT.x1);
  const pz = Math.max(PORT.z0 - z, 0);
  const near = 1 - sstep(0, 250, Math.hypot(px, pz));
  h = h * (1 - near) + PORT.h * near;
  // 東の港の岸壁の辺りも平らに（岸壁から 250m 内の帯と、その外の 200m でなめらかに戻す）
  const ex = Math.max(EAST_PORT.quay - 250 - x, 0);
  const ez = Math.max(EAST_PORT.z0 - z, 0, z - EAST_PORT.z1);
  const en = eastPort ? 1 - sstep(0, 200, Math.hypot(ex, ez)) : 0;
  h = h * (1 - en) + EAST_PORT.h * en;
  return h;
}

/** 格子を作る（dem.ts の buildGrid と同じ形。missing は海の格子点の数） */
export function islandGrid(r: Rect, step: number, seed: number): Grid & { missing: number } {
  const nx = Math.round((r.x1 - r.x0) / step) + 1;
  const nz = Math.round((r.z1 - r.z0) / step) + 1;
  const heights = new Float32Array(nx * nz);
  let missing = 0;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const h = heightAt(r.x0 + i * step, r.z0 + j * step, seed);
      heights[j * nx + i] = h;
      if (Number.isNaN(h)) missing++;
    }
  return { x0: r.x0, z0: r.z0, step, nx, nz, heights, missing };
}

/** 一周する等値線（landValue = v）の点の並び */
export function contour(v: number, seed: number, n = 160): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2;
    const dx = Math.cos(th);
    const dz = Math.sin(th);
    let lo = 0;
    let hi = 4000;
    for (let it = 0; it < 40; it++) {
      const m = (lo + hi) / 2;
      if (landValue(dx * m, dz * m, seed) < v) lo = m;
      else hi = m;
    }
    out.push([Math.round(dx * lo * 10) / 10, Math.round(dz * lo * 10) / 10]);
  }
  return out;
}
