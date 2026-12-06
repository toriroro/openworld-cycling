// 港の造作の置き場所（島の草案 15.27、ユーザーの指定 2026-12-06「南と東に港をモデリングしたい」）【初期値】。
// 南の港（岸壁 z = PORT.quay、海は南）: 岸壁と荷さばきの舗装、フェリー（乗り場の桟橋の東）、魚市場の前の漁船、
// れんが倉庫の東と、東寄りの岸壁のジブクレーンと貨物船、港の口を囲む防波堤 2 本と赤・白の灯台。
// 東の港（岸壁 x = EAST_PORT.quay、海は東）: 岸壁と舗装、コンテナのガントリークレーン 3 基とコンテナ船、コンテナの置き場、
// 南寄りのジブクレーン 2 基と貨物船、沖の防波堤と赤い灯台。
// 形は src/render/harbor-props.ts が組む。生成の側の計算（scripts）なので三角関数を使ってよい。

import { hash } from "../../src/shared/world/hash.ts";
import type { HarborFile, HarborProp } from "../../src/shared/world/island.ts";
import { APRON, APRON_HW, APRON_LINKS, APRON_X, FISH_LOOP, HARBOR_X } from "./outskirts.ts";
import { EAST_PORT, heightAt, PORT } from "./shape.ts";

type P = [number, number];
const r1 = (v: number) => Math.round(v * 10) / 10;

/** 東の港の舗装の奥行き（港の道の歩道の端から岸壁まで） */
const EAST_APRON = EAST_PORT.quay - (HARBOR_X + 3.25 + 3.3) - 0.5;

interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
/** 長方形 base から穴（道）を抜いた残りを、東西に長い長方形に分ける（舗装の板を道の所で切る） */
function cutBoxes(base: Box, holes: Box[]): Box[] {
  const hs = holes.map((h) => ({ x0: Math.max(h.x0, base.x0), x1: Math.min(h.x1, base.x1), z0: Math.max(h.z0, base.z0), z1: Math.min(h.z1, base.z1) })).filter((h) => h.x0 < h.x1 && h.z0 < h.z1);
  const xs = [...new Set([base.x0, base.x1, ...hs.flatMap((h) => [h.x0, h.x1])])].sort((a, b) => a - b);
  const zs = [...new Set([base.z0, base.z1, ...hs.flatMap((h) => [h.z0, h.z1])])].sort((a, b) => a - b);
  const out: Box[] = [];
  for (let j = 0; j + 1 < zs.length; j++) {
    let run: Box | null = null;
    for (let i = 0; i + 1 < xs.length; i++) {
      const c = { x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] };
      const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
      const hole = hs.some((h) => cx > h.x0 && cx < h.x1 && cz > h.z0 && cz < h.z1);
      if (!hole && run) run.x1 = c.x1;
      else if (!hole) run = { ...c };
      if (hole && run) {
        out.push(run);
        run = null;
      }
    }
    if (run) out.push(run);
  }
  return out;
}
/** 道の中心線 a → b（東西か南北）の路面に、端の余り 0.3m を足した長方形 */
const roadBox = (a: P, b: P): Box => {
  const m = APRON_HW + 0.3;
  return { x0: Math.min(a[0], b[0]) - m, x1: Math.max(a[0], b[0]) + m, z0: Math.min(a[1], b[1]) - m, z1: Math.max(a[1], b[1]) + m };
};

export function harborProps(seed: number): HarborFile {
  const u = (a: number, b = 0) => hash(seed ^ 0x6a09e667, a, b) / 4294967296;
  const props: HarborProp[] = [];
  const clear: number[] = [];
  const put = (kind: HarborProp["kind"], x: number, y: number, z: number, f: P, len: number, w: number, s: number) => {
    const l = Math.hypot(f[0], f[1]);
    props.push({ kind, x: r1(x), y: Math.round(y * 100) / 100, z: r1(z), fx: +(f[0] / l).toFixed(4), fz: +(f[1] / l).toFixed(4), len: r1(len), w: r1(w), seed: s });
  };
  /** 線分 a → b の防波堤。前（波よけの胸壁と消波ブロックの側）は沖の向き sea の側。終わりの点に灯台（0 = 赤、1 = 白） */
  const breakwater = (a: P, b: P, sea: P, s: number, beacon: number | null) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t: P = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const f: P = -t[1] * sea[0] + t[0] * sea[1] >= 0 ? [-t[1], t[0]] : [t[1], -t[0]];
    put("breakwater", (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, f, len, 9, s);
    if (beacon !== null) put("beacon", b[0] - t[0] * 5, 0, b[1] - t[1] * 5, f, 0, 0, beacon);
  };
  /** (x, z) から dir の向きへ、陸の続く所まで（岸の点） */
  const coastFrom = (x: number, z: number, dir: P): P => {
    let k = 0;
    while (k < 600 && !Number.isNaN(heightAt(x + dir[0] * (k + 5), z + dir[1] * (k + 5), seed))) k += 5;
    return [x + dir[0] * k, z + dir[1] * k];
  };
  /** 舗装の板（道の所は切る）。上から見て x の向きに len、z の向きに w */
  const apron = (base: Box, holes: Box[], h: number) => {
    for (const b of cutBoxes(base, holes)) put("apron", (b.x0 + b.x1) / 2, h, (b.z0 + b.z1) / 2, [0, 1], b.x1 - b.x0, b.z1 - b.z0, 0);
  };
  /** 舗装の上に木を置かない円を並べる（a → b、半幅 hw） */
  const clearAlong = (a: P, b: P, hw: number) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / hw));
    for (let i = 0; i <= n; i++) clear.push(r1(a[0] + ((b[0] - a[0]) * i) / n), r1(a[1] + ((b[1] - a[1]) * i) / n), r1(hw * 1.15));
  };

  // ---- 南の港 ----
  {
    const q = PORT.quay;
    const h = heightAt(0, q - 20, seed);
    const S: P = [0, 1];
    // 岸壁（陸の切れ目の 5m 内側から。前の面は 10m 格子の海の点の少し先）
    put("quay", (PORT.x0 + PORT.x1) / 2, h, q + 0.5, S, PORT.x1 - PORT.x0 - 10, APRON + 0.5, 1);
    // 舗装（魚市場の裏の輪の道の所は切る）
    const L = FISH_LOOP;
    apron({ x0: PORT.x0 + 5, x1: PORT.x1 - 5, z0: q - APRON, z1: q + 0.5 }, [roadBox([L.x0, q - 60], [L.x0, L.z]), roadBox([L.x0, L.z], [L.x1, L.z]), roadBox([L.x1, q - 60], [L.x1, L.z])], h);
    clearAlong([PORT.x0 + 5, q - APRON / 2], [PORT.x1 - 5, q - APRON / 2], APRON / 2);
    // 照明塔
    for (const x of [-980, -560, -200, 260]) put("mast", x, h, q - APRON + 3, S, 0, 0, 10 + x);
    // フェリー: 乗り場の桟橋（x −6〜6）の東に横付け。舳先は沖へ
    put("ferry", 6 + 1.2 + 10, 0, q + 58, S, 92, 20, 3);
    // 魚市場の前の漁船: 岸壁に横付けの列と、その外に抱き合わせの列。向きは交互
    for (let i = 0; i < 9; i++) {
      const x = -1078 + i * 19 + (u(i, 1) - 0.5) * 3;
      const dir: P = i % 2 ? [1, 0] : [-1, 0];
      put("fishboat", x, 0, q + 3.2, dir, 15 + 4 * u(i, 2), 4, 40 + i);
      if (u(i, 3) < 0.6) put("fishboat", x + (u(i, 4) - 0.5) * 4, 0, q + 8.6, dir, 13 + 4 * u(i, 5), 4, 60 + i);
    }
    // れんが倉庫とフェリー乗り場の間: コンテナの小さな置き場とジブクレーン、横付けの貨物船（舳先は西）
    put("containers", -420, h, q - 16, S, 160, 13, 53);
    put("jib", -305, h, q - 7, S, 0, 0, 22);
    put("cargo", -400, 0, q + 1.5 + 7.5, [-1, 0], 70, 14, 7);
    // 東寄りの岸壁: ジブクレーン 2 基と、横付けの貨物船（舳先は東）
    for (const [k, x] of [180, 330].entries()) put("jib", x, h, q - 7, S, 0, 0, 20 + k);
    put("cargo", 262, 0, q + 1.5 + 8, [1, 0], 76, 15, 5);
    // 防波堤: 西の岸から東へ、東の岸から西へ。港の口（x −250〜60）の両端に灯台（入る船から見て右が赤、左が白）
    breakwater(coastFrom(-1130, q, [0, 1]), [-250, 1815], S, 7, 1);
    breakwater(coastFrom(440, q, [0, 1]), [60, 1815], S, 8, 0);
  }

  // ---- 東の港 ----
  {
    const q = EAST_PORT.quay;
    const zc = (EAST_PORT.z0 + EAST_PORT.z1) / 2;
    const h = heightAt(q - 20, zc, seed);
    const E: P = [1, 0];
    put("quay", q + 0.5, h, zc, E, EAST_PORT.z1 - EAST_PORT.z0 - 10, EAST_APRON + 0.5, 2);
    // 舗装（岸壁の前の道と、港の道からのつなぎの所は切る）
    const [l0, , l1] = APRON_LINKS;
    apron(
      { x0: q - EAST_APRON, x1: q + 0.5, z0: EAST_PORT.z0 + 5, z1: EAST_PORT.z1 - 5 },
      [roadBox([APRON_X, l0], [APRON_X, l1]), ...APRON_LINKS.map((z) => roadBox([HARBOR_X, z], [APRON_X, z]))],
      h,
    );
    clearAlong([q - EAST_APRON / 2, EAST_PORT.z0 + 5], [q - EAST_APRON / 2, EAST_PORT.z1 - 5], EAST_APRON / 2);
    // ガントリークレーン 3 基（海側の脚は岸壁の 3m 内）とコンテナ船（舳先は北）
    for (const [k, z] of [520, 605, 690].entries()) put("gantry", q, h, z, E, 0, 0, 30 + k);
    put("cargo", q + 1.5 + 12, 0, 605, [0, -1], 168, 24, 100);
    // コンテナの置き場（港の道の歩道と、岸壁の前の道の間。列は南北に長い。つなぎの道の所は空ける）
    const yard = (z0: number, z1: number, s: number) => put("containers", q - 40, h, (z0 + z1) / 2, E, z1 - z0, 20, s);
    yard(395, 470, 50);
    yard(480, 738, 51);
    yard(762, 845, 52);
    // 南寄り: ジブクレーン 2 基と、横付けの貨物船（舳先は南）
    for (const [k, z] of [905, 1000].entries()) put("jib", q - 4, h, z, E, 0, 0, 24 + k);
    put("cargo", q + 1.5 + 8, 0, 955, [0, 1], 80, 15, 6);
    for (const z of [475, 860, 1050]) put("mast", q - 52, h, z, E, 0, 0, 12 + z);
    // 沖の防波堤: 北の岬の付け根の岸から南へ。南の端に赤い灯台（港の口は南）
    const start = coastFrom(q, EAST_PORT.z0 - 6, [1, 0]);
    breakwater([start[0] - 8, start[1]], [2005, 830], E, 9, 0);
  }
  return { version: 1, props, clear };
}
