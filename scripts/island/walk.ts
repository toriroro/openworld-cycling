// 島の歩道を出すかを、走る道 1 本（接続点から接続点まで）ごとに決める（島の草案 15 章）。
// 変換の歩道（scripts/hokkaido/sidewalks.ts）は点ごとの込み具合（0.06 以上）で歩道を出すので、沿道の家がまばらな道では
// 歩道が出たり消えたりする。島では、道の長さの半分以上で込み具合が足りる道は全部に、足りない道は全部に出さないよう、
// 込み具合の格子を道に沿って塗り直して渡す（sidewalks.ts は変えない）。

import type { CoverageGrid } from "../hokkaido/sidewalks.ts";
import type { BuiltRoad } from "../hokkaido/roads.ts";

/** 歩道を出す込み具合の下限（sidewalks.ts と同じ） */
const WALK_MIN = 0.06;

export function islandWalkCoverage(cov: CoverageGrid, roads: BuiltRoad[]): { grid: CoverageGrid; roadsWith: number; roadsWithout: number } {
  const v = new Float32Array(cov.v);
  const at = (x: number, z: number) => {
    const i = Math.round((x - cov.x0) / cov.step);
    const j = Math.round((z - cov.z0) / cov.step);
    return i < 0 || j < 0 || i >= cov.nx || j >= cov.nz ? -1 : j * cov.nx + i;
  };
  const decide = roads.map((r) => {
    const n = r.points.length / 3;
    let ok = 0;
    let all = 0;
    for (let i = 0; i < n; i += 2) {
      const k = at(r.points[i * 3] + r.origin[0], r.points[i * 3 + 2] + r.origin[1]);
      if (k < 0) continue;
      all++;
      if (cov.v[k] >= WALK_MIN) ok++;
    }
    return all > 0 && ok * 2 >= all;
  });
  // 塗る: 出す道を下限以上に、その後で出さない道を 0 に（出さない道の両端 4m は塗らない）
  const paint = (r: BuiltRoad, yes: boolean) => {
    const n = r.points.length / 3;
    const reach = r.width / 2 + 4;
    const ds = r.length / Math.max(1, n - 1);
    // 出さない道の両端は、接続点の口（交わる道の半幅 + 隅切り）より内だけ残す
    const skip = yes ? 0 : Math.ceil(4 / ds);
    for (let i = skip; i < n - skip; i++) {
      const x = r.points[i * 3] + r.origin[0];
      const z = r.points[i * 3 + 2] + r.origin[1];
      for (let a = -reach; a <= reach; a += cov.step / 2)
        for (let b = -reach; b <= reach; b += cov.step / 2) {
          const k = at(x + a, z + b);
          if (k < 0) continue;
          v[k] = yes ? Math.max(v[k], cov.v[k], WALK_MIN) : 0;
        }
    }
  };
  roads.forEach((r, i) => decide[i] && paint(r, true));
  roads.forEach((r, i) => !decide[i] && paint(r, false));
  return { grid: { ...cov, v }, roadsWith: decide.filter(Boolean).length, roadsWithout: decide.filter((d) => !d).length };
}
