// 初期の島の地図データを生成する（島の草案 2 章）。変換（scripts/hokkaido/build.ts）が受け取る形
// （PbfArea: 道・水・土地利用・地名、建物の一覧）と標高の格子を、種 1 つから作る。同じ種なら同じ島。
// 変換は入れる物の出どころだけを切り替える（build.ts の island）。

import type { PbfArea } from "../hokkaido/pbf-area.ts";
import type { OsmData, OsmNode, Tags } from "../hokkaido/osm.ts";
import { heightAt, ISLAND_RECT, islandGrid, landValue, type Rect } from "./shape.ts";
import { buildTown, type Town } from "./town.ts";

/** 島の種【初期値】 */
export const ISLAND_SEED = 1128;
/** 島の町の名前（地図の大きい字・喫茶店の名前の最後の手）。I7 で決めるまでの一般名 */
export const ISLAND_TOWN_NAME = "島の中心";

export interface IslandSource {
  rect: Rect;
  dem10: ReturnType<typeof islandGrid>;
  fine: ReturnType<typeof islandGrid>;
  osm: PbfArea;
  town: Town;
  seed: number;
}

const empty = (): OsmData => ({ nodes: new Map(), ways: new Map(), relations: [] });

/** 岸から内へ入った所（landValue = v）を一周する多角形 */
function contour(v: number, seed: number, n = 96): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2;
    const dx = Math.cos(th);
    const dz = Math.sin(th);
    let lo = 0;
    let hi = 2000;
    for (let it = 0; it < 40; it++) {
      const m = (lo + hi) / 2;
      if (landValue(dx * m, dz * m, seed) < v) lo = m;
      else hi = m;
    }
    out.push([Math.round(dx * lo * 10) / 10, Math.round(dz * lo * 10) / 10]);
  }
  return out;
}

export function generateIsland(seed = ISLAND_SEED): IslandSource {
  const t0 = performance.now();
  const rect = ISLAND_RECT;
  const dem10 = islandGrid(rect, 10, seed);
  const fine = islandGrid(rect, 5, seed);
  const town = buildTown(seed);

  let nextId = 1_000_000;
  const id = () => nextId++;

  // ---- 道 ----
  const roads = empty();
  for (const p of town.roads.nodes) roads.nodes.set(p.id, { id: p.id, x: p.x, z: p.z });
  for (const w of town.roads.ways) roads.ways.set(w.id, { id: w.id, nodes: w.nodes, tags: w.tags });

  // ---- 土地利用: 町は市街地、町と岸の間は森（I-b で丘・林道を足す） ----
  const landuse = empty();
  const ring = (d: OsmData, pts: [number, number][], tags: Tags, wayId = id()) => {
    const ids = pts.map(([x, z]) => {
      const n: OsmNode = { id: id(), x, z };
      d.nodes.set(n.id, n);
      return n.id;
    });
    d.ways.set(wayId, { id: wayId, nodes: [...ids, ids[0]], tags });
    return wayId;
  };
  const b = town.bounds;
  const m = 70;
  const townRing: [number, number][] = [
    [b.x0 - m, b.z0 - m],
    [b.x1 + m, b.z0 - m],
    [b.x1 + m, b.z1 + m],
    [b.x0 - m, b.z1 + m],
  ];
  ring(landuse, townRing, { landuse: "residential" });
  const outer = ring(landuse, contour(0.75, seed), {});
  const inner = ring(landuse, townRing, {});
  landuse.relations.push({
    id: id(),
    members: [
      { type: "way", ref: outer, role: "outer" },
      { type: "way", ref: inner, role: "inner" },
    ],
    tags: { type: "multipolygon", natural: "wood" },
  });

  // ---- 地名・丁目の点・喫茶店 ----
  const places = empty();
  const place = (x: number, z: number, tags: Tags) => {
    const n: OsmNode = { id: id(), x, z, tags };
    places.nodes.set(n.id, n);
  };
  place(0, 0, { place: "town", name: ISLAND_TOWN_NAME });
  for (const a of town.addresses) place(a.x, a.z, { place: "neighbourhood", name: a.name });
  for (const c of town.cafes) place(c.x, c.z, { amenity: "cafe" });

  const stats: Record<string, number> = {
    seconds: +((performance.now() - t0) / 1000).toFixed(2),
    roadsWays: roads.ways.size,
    blocks: town.blocks.length,
    lots: town.lots.length,
    buildings: town.buildings.length,
    addresses: town.addresses.length,
    seaCells10m: dem10.missing,
    centerHeight: +heightAt(0, 0, seed).toFixed(2),
  };
  return { rect, dem10, fine, town, seed, osm: { roads, water: empty(), landuse, places, buildings: town.buildings, stats } };
}
