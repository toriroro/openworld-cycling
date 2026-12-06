// はまなす島の地図データを生成する（島の草案 2 章）。変換（scripts/hokkaido/build.ts）が受け取る形
// （PbfArea: 道・水・土地利用・地名、建物の一覧）と標高の格子を、種 1 つから作る。同じ種なら同じ島。
// 変換は入れる物の出どころだけを切り替える（build.ts の island）。

import type { PbfArea } from "../hokkaido/pbf-area.ts";
import type { OsmData, OsmNode, Tags } from "../hokkaido/osm.ts";
import type { LandmarkData } from "../../src/shared/world/landmarks.ts";
import type { HarborFile, IslandProp } from "../../src/shared/world/island.ts";
import { beachProps } from "./beach.ts";
import { harborProps } from "./harbor.ts";
import { islandLandmarks } from "./landmarks.ts";
import { buildOutskirts, type Outskirts } from "./outskirts.ts";
import { contour, EAST_PORT, FOREST, heightAt, HILL, ISLAND_RECT, islandGrid, PORT, type Rect } from "./shape.ts";
import { bilinear, buildTown, type Town } from "./town.ts";

/** 島の種【初期値】 */
export const ISLAND_SEED = 1128;
/** 島の名前（2026-11-28 の決定。地図の大きい字・喫茶店の名前の最後の手） */
export const ISLAND_TOWN_NAME = "はまなす島";

export interface IslandSource {
  rect: Rect;
  dem10: ReturnType<typeof islandGrid>;
  fine: ReturnType<typeof islandGrid>;
  osm: PbfArea;
  town: Town;
  out: Outskirts;
  landmarks: LandmarkData[];
  /** 碁盤の番地（丁目ごとに [x, z, 番地, ...]）。実行時の今いる所の表示に使う */
  banchi: Record<string, number[]>;
  /** 浜の小物（海の家・ボート） */
  props: IslandProp[];
  /** 港の造作（岸壁・クレーン・船・防波堤など。島の草案 15.27） */
  harbor: HarborFile;
  /** 建物の識別子 → 敷地の角（検査用） */
  lotOf: Map<string, [number, number][]>;
  seed: number;
}

const empty = (): OsmData => ({ nodes: new Map(), ways: new Map(), relations: [] });

export function generateIsland(seed = ISLAND_SEED): IslandSource {
  const t0 = performance.now();
  const rect = ISLAND_RECT;
  const dem10 = islandGrid(rect, 10, seed);
  const fine = islandGrid(rect, 5, seed);
  const town = buildTown(seed);
  const out = buildOutskirts(seed, town);

  let nextId = 1;
  const id = () => nextId++;
  // 港で足した点・道・土地利用の識別子（島の草案 15.27）。前からある物の識別子（喫茶店の点・交差点・道）を変えないよう、別の番号から振る
  let addedId = 1_000_000;
  const newId = () => addedId++;

  // ---- 道: 同じ座標（0.1m に丸める）の点は 1 つにする（碁盤と外へ延びる道・島を回る道が交わる所） ----
  const roads = empty();
  const byKey = new Map<string, number>();
  const nodeAt = (x: number, z: number, next = id) => {
    const rx = Math.round(x * 10) / 10;
    const rz = Math.round(z * 10) / 10;
    const k = `${rx},${rz}`;
    let n = byKey.get(k);
    if (n === undefined) {
      n = next();
      byKey.set(k, n);
      roads.nodes.set(n, { id: n, x: rx, z: rz });
    }
    return n;
  };
  const townNode = new Map(town.roads.nodes.map((p) => [p.id, p]));
  for (const w of town.roads.ways) {
    const wid = id();
    roads.ways.set(wid, { id: wid, nodes: w.nodes.map((n) => nodeAt(townNode.get(n)!.x, townNode.get(n)!.z)), tags: w.tags });
  }
  /** 長い区間は 40m ごとに点を足す（変換の曲線が元の線から離れないように） */
  const dense = (src: [number, number][]) => {
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < src.length; i++) {
      const [a, b] = [src[i], src[i + 1]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40));
      for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    pts.push(src[src.length - 1]);
    return pts;
  };
  for (const r of out.roads) {
    if (r.added) continue;
    // 前からある道は、港を足す前の点の並び（base）で識別子を振る。足した点（東の港の道のつなぎ）は後から、別の番号で間に入れる
    const pts = dense(r.base ?? r.pts);
    const wid = id();
    const nodes = pts.map(([x, z]) => nodeAt(x, z));
    if (r.base) {
      const had = new Set(r.base.map((p) => `${p[0]},${p[1]}`));
      for (const e of r.pts) {
        if (had.has(`${e[0]},${e[1]}`)) continue;
        let bi = 0;
        let bd = Infinity;
        for (let i = 0; i + 1 < pts.length; i++) {
          const [a, b] = [pts[i], pts[i + 1]];
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const t = Math.max(0, Math.min(1, ((e[0] - a[0]) * dx + (e[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
          const d = Math.hypot(a[0] + dx * t - e[0], a[1] + dz * t - e[1]);
          if (d < bd) [bd, bi] = [d, i];
        }
        pts.splice(bi + 1, 0, e);
        nodes.splice(bi + 1, 0, nodeAt(e[0], e[1], newId));
      }
    }
    roads.ways.set(wid, { id: wid, nodes, tags: r.tags });
  }

  // ---- 土地利用: 碁盤と沿道は市街地、北の山と丘の上は森、ほかの陸は草地 ----
  const landuse = empty();
  const ring = (d: OsmData, pts: [number, number][], tags: Tags, next = id) => {
    const ids = pts.map(([x, z]) => {
      const n: OsmNode = { id: next(), x, z };
      d.nodes.set(n.id, n);
      return n.id;
    });
    const wid = next();
    d.ways.set(wid, { id: wid, nodes: [...ids, ids[0]], tags });
    return wid;
  };
  const circle = (cx: number, cz: number, r: number, n = 40): [number, number][] => [...Array(n).keys()].map((i) => [cx + r * Math.cos((i / n) * Math.PI * 2), cz + r * Math.sin((i / n) * Math.PI * 2)]);
  ring(landuse, contour(0.97, seed, 160), { natural: "grassland" });
  ring(landuse, circle(FOREST.x, FOREST.z, 460), { natural: "wood" });
  // 丘の北西の斜面だけ（頂の展望台に木を生やさない）
  ring(landuse, circle(HILL.x - 150, HILL.z + 120, 120), { natural: "wood" });
  // 碁盤の市街地（区画ごと、道の中心線まで）と、まとめた区画の中の畑（島の草案 15.21）
  const box = (r: Rect): [number, number][] => [
    [r.x0, r.z0],
    [r.x1, r.z0],
    [r.x1, r.z1],
    [r.x0, r.z1],
  ];
  for (const r of town.urban) ring(landuse, box(r), { landuse: "residential" });
  for (const r of town.fields) ring(landuse, box(r), { landuse: "farmland" });
  // 東の工業地帯（碁盤の東の端から岬の手前まで。15.23）
  ring(landuse, box({ x0: 1250, x1: 1620, z0: -1250, z1: 1250 }), { landuse: "industrial" });
  ring(
    landuse,
    [
      [PORT.x0 - 100, PORT.quay - 560],
      [PORT.x1 + 100, PORT.quay - 560],
      [PORT.x1 + 100, PORT.quay],
      [PORT.x0 - 100, PORT.quay],
    ],
    { landuse: "industrial" },
  );
  // 東の港（島を回る道から岸壁まで。15.27）
  ring(landuse, box({ x0: 1620, x1: EAST_PORT.quay, z0: EAST_PORT.z0, z1: EAST_PORT.z1 }), { landuse: "industrial" }, newId);

  // ---- 地名・丁目と番地の点・喫茶店 ----
  const places = empty();
  const place = (x: number, z: number, tags: Tags) => {
    const n: OsmNode = { id: id(), x, z, tags };
    places.nodes.set(n.id, n);
  };
  place(0, 0, { place: "town", name: ISLAND_TOWN_NAME });
  for (const a of town.addresses) place(a.x, a.z, { place: "neighbourhood", name: a.name });
  for (const a of out.addresses) place(a.x, a.z, { place: "neighbourhood", name: a.name });
  for (const c of [...town.cafes, ...out.cafes]) place(c.x, c.z, { amenity: "cafe" });
  // 港で足した道（15.27）
  for (const r of out.roads) {
    if (!r.added) continue;
    const wid = newId();
    roads.ways.set(wid, { id: wid, nodes: dense(r.pts).map(([x, z]) => nodeAt(x, z, newId)), tags: r.tags });
  }

  // ---- 番地（碁盤）と、検査に使う敷地の角 ----
  const banchi: Record<string, number[]> = {};
  const lotOf = new Map<string, [number, number][]>();
  for (const b of town.buildings) {
    lotOf.set(b.id, town.lots[Number(b.id.slice(1))].poly);
  }
  town.lots.forEach((lot) => {
    if (!lot.no || town.blocks[lot.block].gone) return;
    const name = town.blocks[lot.block].name;
    const [x, z] = bilinear(lot.poly, 0.5, 0.5);
    (banchi[name] ??= []).push(Math.round(x * 10) / 10, Math.round(z * 10) / 10, lot.no);
  });
  for (const b of out.buildings) lotOf.set(b.id, out.lots[Number(b.id.slice(1))].poly);

  const landmarks = islandLandmarks(town, out);
  const buildings = [...town.buildings, ...out.buildings];
  const stats: Record<string, number> = {
    seconds: +((performance.now() - t0) / 1000).toFixed(2),
    roadsWays: roads.ways.size,
    blocks: town.blocks.length,
    lots: town.lots.length + out.lots.length,
    buildings: buildings.length,
    buildingsGrid: town.buildings.length,
    buildingsOutside: out.buildings.length,
    addresses: town.addresses.length + out.addresses.length,
    addressesOutside: out.addresses.length,
    landmarks: landmarks.length,
    seaCells10m: dem10.missing,
    centerHeight: +heightAt(0, 0, seed).toFixed(2),
  };
  // 浜の小物（海の家・ボート。島の草案 15.12）
  const props = beachProps(seed);
  // 港の造作（15.27）
  const harbor = harborProps(seed);
  return { rect, dem10, fine, town, out, landmarks, banchi, props, harbor, lotOf, seed, osm: { roads, water: empty(), landuse, places, buildings, stats } };
}
