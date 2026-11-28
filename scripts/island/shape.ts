// 初期の島の形と標高（島の草案 2・3 章）。I-a 試作: 中心の碁盤 1km 四方の周りに陸、その外を海にする。
// 生成の側の計算（scripts）なので三角関数を使ってよい（実行時の分岐には通らない。変換の出力だけが実行時に使われる）。
// 座標は北海道の世界と同じ向き: x = 東、z = 南 [m]。中心の基準線の交わる所を (0, 0) にする。

import type { Grid } from "../hokkaido/dem.ts";

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** 変換の範囲（地形の格子の外枠）。I-a は 2km 四方（地形の頁 1 枚） */
export const ISLAND_RECT: Rect = { x0: -1000, z0: -1000, x1: 1000, z1: 1000 };

/** 陸の外形の半径（東西・南北）。超楕円 |x/A|^4 + |z/B|^4 = 1 を少し揺らす */
const A = 800;
const B = 770;

/** 陸の値: 1 未満が陸。中心で 0 */
export function landValue(x: number, z: number, seed: number): number {
  const th = Math.atan2(z, x);
  const p1 = (seed % 97) * 0.13;
  const p2 = (seed % 89) * 0.29;
  const wob = 1 + 0.07 * Math.sin(3 * th + p1) + 0.04 * Math.sin(7 * th + p2);
  const u = Math.abs(x) / (A * wob);
  const v = Math.abs(z) / (B * wob);
  return u * u * u * u + v * v * v * v;
}

/** 高さ (m)。海は NaN（変換が海にする。build.ts の欠けの扱いと同じ） */
export function heightAt(x: number, z: number, seed: number): number {
  const s = landValue(x, z, seed);
  if (s >= 1) return Number.NaN;
  // 岸で 1m、内へ向かって上がる。北（z が負）ほど少し高い（I-b で丘を足す）
  const inland = Math.sqrt(1 - s);
  const north = Math.min(1, Math.max(0, (-z + 800) / 1600));
  return 1 + 5 * inland + 3 * north;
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
