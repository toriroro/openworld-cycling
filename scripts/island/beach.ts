// 南西の砂浜の小物（島の草案 15.12、ユーザーの指定 2026-11-29）: 海の家とボート。
// 岸（陸の値 1）からの距離で置く。海の家は砂浜の真ん中（岸から 45m）に 4 軒、海を向ける。
// ボートは波打ち際から 8〜18m に、西寄りに漁船の溜まり（6 艘）と、ほかに 4 艘。舳先は海へ（岸に直角に）向け、少しずらす。
// 生成の側の計算（scripts）なので三角関数を使ってよい。

import { hash } from "../../src/shared/world/hash.ts";
import type { IslandProp } from "../../src/shared/world/island.ts";
import { BEACH, heightAt, landValue } from "./shape.ts";

/** 向き th（度）の岸（陸の値 1、高さが NaN になる所）までの中心からの距離 */
function coastRadius(th: number, seed: number): number {
  const dx = Math.cos((th * Math.PI) / 180);
  const dz = Math.sin((th * Math.PI) / 180);
  let lo = 0;
  let hi = 4000;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (Number.isNaN(heightAt(dx * m, dz * m, seed))) hi = m;
    else lo = m;
  }
  return lo;
}

export function beachProps(seed: number): IslandProp[] {
  const u = (a: number, b = 0) => hash(seed ^ 0x2c1b3c6d, a, b) / 4294967296;
  const out: IslandProp[] = [];
  const put = (kind: IslandProp["kind"], th: number, inland: number, turn: number, s: number) => {
    const r = coastRadius(th, seed) - inland;
    const dx = Math.cos((th * Math.PI) / 180);
    const dz = Math.sin((th * Math.PI) / 180);
    const x = Math.round(dx * r * 10) / 10;
    const z = Math.round(dz * r * 10) / 10;
    // 海の向き（岸に直角。陸の値の増える向き）を turn 度まわす
    const gx = landValue(x + 2, z, seed) - landValue(x - 2, z, seed);
    const gz = landValue(x, z + 2, seed) - landValue(x, z - 2, seed);
    const a = Math.atan2(gz, gx) + (turn * Math.PI) / 180;
    out.push({ kind, x, y: Math.round(heightAt(x, z, seed) * 100) / 100, z, fx: +Math.cos(a).toFixed(4), fz: +Math.sin(a).toFixed(4), seed: s });
  };
  // 海の家: 砂浜の端（重みが 1 でない所）を避けて 4 軒
  const span = BEACH.th1 - BEACH.th0 - 2 * BEACH.ends;
  for (let i = 0; i < 4; i++) put("beachhut", BEACH.th0 + BEACH.ends + span * ((i + 0.5) / 4) + (u(i, 1) - 0.5) * 2, 45, 0, i);
  // ボート: 西寄りの溜まり（海の家の間）と、散らした物
  for (let i = 0; i < 6; i++) put("boat", BEACH.th1 - BEACH.ends - 3.2 + i * 0.45, 8 + 7 * u(i, 2), (u(i, 3) - 0.5) * 30, 100 + i);
  for (let i = 0; i < 4; i++) put("boat", BEACH.th0 + BEACH.ends + 1 + i * 4.3 + u(i, 4) * 1.5, 9 + 9 * u(i, 5), (u(i, 6) - 0.5) * 40, 200 + i);
  return out;
}
