// はまなす島の名所 6 か所（島の草案 5 章・13.5 の決定: 架空の固有名、形はコードで組む）。
// 名所の模型（src/render/landmarks/models.ts）が読む形（LandmarkData）で書き出す。時計台・展望台・神社は札幌の名所の組み方を使い、
// れんが倉庫と乗り場・商店街の門・灯台は島のために足した組み方（kind: harbor・arcadegate・lighthouse）。

import type { LandmarkData, LandmarkFeature } from "../../src/shared/world/landmarks.ts";
import type { Outskirts } from "./outskirts.ts";
import { HILL, PORT } from "./shape.ts";
import { ARCADE, HALF_WIDTH, PITCH, type Town, WALK } from "./town.ts";

type P = [number, number];
const rect = (x0: number, z0: number, x1: number, z1: number): number[] => [x0, z0, x1, z0, x1, z1, x0, z1];
const circle = (cx: number, cz: number, r: number, n = 16): number[] => [...Array(n).keys()].flatMap((i) => [Math.round((cx + r * Math.cos((i / n) * Math.PI * 2)) * 10) / 10, Math.round((cz + r * Math.sin((i / n) * Math.PI * 2)) * 10) / 10]);

/** 名所の識別子（地区の寄る所にも使う） */
export const ISLAND_LANDMARK_IDS = { clock: "isl-clock", harbor: "isl-harbor", gate: "isl-gate", lookout: "isl-lookout", shrine: "isl-shrine", lighthouse: "isl-lighthouse" } as const;

export function islandLandmarks(town: Town, out: Outskirts): LandmarkData[] {
  let fid = 1;
  const f = (t: LandmarkFeature["t"], pts: number[], tags: Record<string, string> = {}, replace = false): LandmarkFeature => ({ t, id: fid++, pts, tags, ...(replace ? { replace } : {}) });
  const list: LandmarkData[] = [];

  // 1. 時鐘館（旧役場の時計台）: 北1条西1丁目の区画
  {
    const b = town.blocks.find((x) => x.zone === "civic")!.rect;
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2 - 6;
    const trees: LandmarkFeature[] = [];
    for (let k = 0; k < 10; k++) {
      const t = k / 10;
      trees.push(f("tree", [b.x0 + 6 + (b.x1 - b.x0 - 12) * t, b.z0 + 5], { species: "ニレ" }));
      trees.push(f("tree", [b.x0 + 5, b.z0 + 12 + (b.z1 - b.z0 - 24) * t], { species: "イチョウ" }));
    }
    list.push({
      id: ISLAND_LANDMARK_IDS.clock,
      name: "時鐘館",
      kind: "clocktower",
      osm: 0,
      x: cx,
      z: b.z1 + 1,
      zone: rect(b.x0, b.z0, b.x1, b.z1),
      view: 900,
      features: [f("building", rect(cx - 15, cz - 7.5, cx + 15, cz + 7.5), { building: "civic" }, true), f("garden", rect(cx - 12, cz + 16, cx + 12, cz + 30)), f("fountain", [cx, cz + 40]), ...trees],
    });
  }

  // 2. 浜風れんが倉庫とフェリー乗り場: 港の岸壁の道（z = 岸壁 − 60）の南
  {
    const z0 = PORT.quay - 60 + 3.25 + WALK + 6;
    const ws = [0, 1, 2].map((k) => f("building", rect(-690 + k * 46, z0, -650 + k * 46, z0 + 18), { building: "warehouse" }, true));
    const terminal = f("station", rect(-30, z0, 30, z0 + 22), { name: "フェリー乗り場" }, true);
    const pier = f("path", rect(-6, z0 + 22, 6, PORT.quay + 80), { man_made: "pier" });
    list.push({
      id: ISLAND_LANDMARK_IDS.harbor,
      name: "浜風れんが倉庫",
      kind: "harbor",
      osm: 0,
      x: -600,
      z: PORT.quay - 60,
      zone: rect(-700, z0 - 4, 40, PORT.quay),
      view: 1100,
      features: [...ws, terminal, pier],
    });
  }

  // 3. すずらん横丁の門: 本町通の、商店街（東5丁目）の西の端
  {
    const x = ARCADE.i0 * PITCH + HALF_WIDTH.sub + WALK + 4.5;
    const zz = HALF_WIDTH.main + WALK + 1;
    list.push({
      id: ISLAND_LANDMARK_IDS.gate,
      name: "すずらん横丁の門",
      kind: "arcadegate",
      osm: 0,
      x: x + 8,
      z: -(HALF_WIDTH.main + 1.5),
      zone: rect(x - 6, -zz - 6, x + 30, zz + 6),
      view: 700,
      features: [f("gate", [x, -zz, x, zz], { name: "すずらん横丁" })],
    });
  }

  // 4. 潮見ヶ丘展望台: 丘の頂（展望台への道の終わりの先）
  {
    const vp: P = [HILL.x + 0.5, HILL.z];
    list.push({
      id: ISLAND_LANDMARK_IDS.lookout,
      name: "潮見ヶ丘展望台",
      kind: "asahiyama",
      osm: 0,
      x: out.spots.lookout[0],
      z: out.spots.lookout[1],
      zone: circle(vp[0], vp[1], 70),
      view: 1500,
      features: [f("viewpoint", [vp[0], vp[1]]), f("building", rect(vp[0] + 24, vp[1] - 12, vp[0] + 38, vp[1] - 3), { building: "yes" }, true)],
    });
  }

  // 5. 浜梨神社: 森の林道の終わり
  {
    const [sx, sz] = out.spots.shrine;
    const trees: LandmarkFeature[] = [];
    for (let k = 0; k < 8; k++) for (const s of [-1, 1]) trees.push(f("tree", [sx + s * 9, sz - 8 - k * 7], { species: "スギ" }));
    list.push({
      id: ISLAND_LANDMARK_IDS.shrine,
      name: "浜梨神社",
      kind: "jingu",
      osm: 0,
      x: sx,
      z: sz,
      zone: rect(sx - 30, sz - 85, sx + 30, sz + 6),
      view: 800,
      features: [f("torii", [sx, sz - 10], { material: "wood" }), f("path", [sx, sz - 2, sx, sz - 62]), f("building", rect(sx - 8, sz - 78, sx + 8, sz - 66), { building: "shrine" }, true), ...trees],
    });
  }

  // 6. 凪ヶ岬灯台: 岬の道の終わりの先
  {
    const [lx, lz] = out.spots.lighthouse;
    const tx = lx + 45;
    const tz = lz - 5;
    list.push({
      id: ISLAND_LANDMARK_IDS.lighthouse,
      name: "凪ヶ岬灯台",
      kind: "lighthouse",
      osm: 0,
      x: lx,
      z: lz,
      zone: circle(tx - 15, tz, 45),
      view: 2500,
      features: [f("building", rect(tx - 4, tz - 4, tx + 4, tz + 4), { "man_made": "lighthouse", height: "18" }, true), f("building", rect(tx - 22, tz + 6, tx - 12, tz + 13), { building: "house" }, true)],
    });
  }
  return list;
}
