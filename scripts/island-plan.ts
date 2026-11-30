// 島の道と建物を上から見た図にする（生成だけ。変換を通さない）。碁盤のゆがみを確かめる用。
//   npx tsx scripts/island-plan.ts [出力 .json]  → python scripts/island-plan.py <json> <png>
import { writeFileSync } from "node:fs";
import { generateIsland } from "./island/generate.ts";

const src = generateIsland();
const roads: number[][][] = [];
for (const w of src.osm.roads.ways.values()) roads.push(w.nodes.map((n) => { const p = src.osm.roads.nodes.get(n)!; return [p.x, p.z]; }));
const buildings = src.osm.buildings.map((b) => b.ring);
writeFileSync(process.argv[2] ?? "island-plan.json", JSON.stringify({ roads, buildings, stats: src.osm.stats }));
console.log(src.osm.stats);
// 区画の角の最小の角度（度）と、碁盤の外側 (中心から CORE より外) の建物の数
let minAngle = 180;
for (const b of src.town.blocks) {
  if (b.gone) continue;
  const q = b.quad;
  for (let i = 0; i < 4; i++) {
    const a = q[(i + 3) % 4], c = q[i], d = q[(i + 1) % 4];
    const v1 = [a[0] - c[0], a[1] - c[1]], v2 = [d[0] - c[0], d[1] - c[1]];
    const ang = (Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / Math.hypot(v1[0], v1[1]) / Math.hypot(v2[0], v2[1])) * 180) / Math.PI;
    minAngle = Math.min(minAngle, ang);
  }
}
console.log({ minAngle: +minAngle.toFixed(1), blocksKept: src.town.blocks.filter((b) => !b.gone).length, lotsGrid: src.town.lots.filter((l) => !src.town.blocks[l.block].gone && l.use !== "green" && l.use !== "parking" && l.use !== "vacant").length });
