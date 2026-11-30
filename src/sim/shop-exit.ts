// 自転車店から道へ出る（配達の草案 40 章）: 店先の出入り口から、自転車を押して歩き、走り出す所（車線の上）まで。
// 描画に依存しない。線は 3 次のベジェ曲線で、出入り口では道の向き（建物から道へ）、終わりでは走る向きに合わせる。

/** 押して歩く速さ (m/s) と、歩く時間の上限 (s)【初期値】。遠い時は速めて上限に収める */
export const WALK_SPEED = 1.4;
export const WALK_MAX_S = 4;
/** 走り出す所: 店の止まる所（道の上）から進む向きへこれだけ先 (m)【初期値】 */
export const SHOP_OUT_AHEAD = 2.5;
/** 歩き終えてから乗るまでの間 (s)【初期値】 */
export const MOUNT_S = 0.35;
/**
 * 押して歩き始める所: 出入り口から道の側へこれだけ (m)。出入り口は歩道の奥の縁にあり、そこに自転車の原点（前後の車輪の接地点の間）を
 * 置くと後輪が歩道の外（歩道より低い地面）に掛かった
 */
export const DOOR_OUT = 0.5;

export interface ExitPath {
  pts: { x: number; z: number }[];
  /** 各点までの道のり */
  acc: number[];
  length: number;
  /** 歩く時間 (s) */
  seconds: number;
}

/**
 * from（出入り口。fx, fz は建物から道への向き）から to（走り出す所。dx, dz は走る向き）までの線。
 * 曲がりのきつさは 2 点の距離で決める
 */
export function exitPath(from: { x: number; z: number; fx: number; fz: number }, to: { x: number; z: number; dx: number; dz: number }, n = 24): ExitPath {
  const chord = Math.sqrt((to.x - from.x) * (to.x - from.x) + (to.z - from.z) * (to.z - from.z));
  const k = Math.max(0.5, chord * 0.45);
  const p1 = { x: from.x + from.fx * k, z: from.z + from.fz * k };
  const p2 = { x: to.x - to.dx * k, z: to.z - to.dz * k };
  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    pts.push({ x: a * from.x + b * p1.x + c * p2.x + d * to.x, z: a * from.z + b * p1.z + c * p2.z + d * to.z });
  }
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.sqrt((pts[i].x - pts[i - 1].x) ** 2 + (pts[i].z - pts[i - 1].z) ** 2));
  const length = acc[acc.length - 1];
  return { pts, acc, length, seconds: Math.min(WALK_MAX_S, length / WALK_SPEED) };
}

/** 線の上で道のり d の点と向き（向きは点の差から。長さ 0 の線では fallback） */
export function exitPoint(p: ExitPath, d: number, fallback: { dx: number; dz: number }): { x: number; z: number; dx: number; dz: number } {
  const dd = Math.max(0, Math.min(p.length, d));
  let i = 1;
  while (i < p.pts.length - 1 && p.acc[i] < dd) i++;
  const a = p.pts[i - 1];
  const b = p.pts[i];
  const seg = p.acc[i] - p.acc[i - 1];
  const f = seg > 1e-9 ? (dd - p.acc[i - 1]) / seg : 0;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.sqrt(dx * dx + dz * dz);
  return { x: a.x + dx * f, z: a.z + dz * f, dx: l > 1e-9 ? dx / l : fallback.dx, dz: l > 1e-9 ? dz / l : fallback.dz };
}

/**
 * 段差を越える車輪の下の高さ。ground(s) は接地点から進む向きへ s (m) の所の地面の高さ。半径 r の車輪が、前後 r の範囲の
 * どこかの地面（縁石の角を含む）に触れる高さにする: 中心の高さ = 最大の ground(s) + √(r² − s²)。n は前後の刻みの数
 */
export function wheelBottom(ground: (s: number) => number, r: number, n = 32): number {
  let c = -Infinity;
  for (let i = 0; i <= n; i++) {
    const s = -r + (2 * r * i) / n;
    c = Math.max(c, ground(s) + Math.sqrt(Math.max(0, r * r - s * s)));
  }
  return c - r;
}
