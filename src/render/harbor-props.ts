// 港の造作の描画（島の草案 15.27、ユーザーの指定 2026-12-06「南と東に港をモデリングしたい」）。
// 岸壁（コンクリートの面と舗装・係船柱・防舷材）、ガントリークレーン、ジブクレーン、コンテナの山、コンテナ船・貨物船、フェリー、
// イカ釣りの漁船（集魚灯の列）、防波堤（消波ブロック）と赤・白の灯台、照明塔。外部の素材は使わず、箱・円柱・押し出しの形を組む。
// 置き場所は変換が書く harbor-<範囲>.json（scripts/island/harbor.ts）。数が少ないので全部を 1 度に作り、1 つのメッシュにまとめて出しておく。

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { HarborFile, HarborProp } from "../shared/world/island.ts";

/** 色【初期値】 */
const CONCRETE = "#a6a49c";
const WALL = "#8e8c85";
const COPING = "#c9c6bc";
const RUBBER = "#1b1c1e";
const IRON = "#2e3034";
const GLASS = "#25313b";
/** ガントリークレーンの塗り分け（本体・差し色） */
const GANTRY = [
  ["#e9ecef", "#c8352b"],
  ["#3f7fbf", "#eef2f5"],
  ["#e2a72a", "#3a3d42"],
];
const BOOM = ["#d9482b", "#e6b222", "#3d7cc0"];
const CONTAINER = ["#b5482f", "#2f6fa8", "#3f8a4f", "#d38a2a", "#8d8f93", "#e6e4dc", "#7a3b2e", "#2b8f9a", "#c9b23a", "#5b4a7a", "#c45c8a", "#2c4a6e"];
const HULL = ["#24344f", "#2b2d31", "#7d2a26", "#2f5a44", "#3b5e8c"];
const FERRY_STRIPE = ["#1f4f9a", "#c0392b", "#2b8a6a"];
const FISH_HULL = ["#f1f1ec", "#e8eef2", "#f3efe4"];
const FISH_STRIPE = ["#2b5d9c", "#b33a3a", "#2f7a5a", "#1d3f73"];

const pick = <T>(list: readonly T[], s: number, k: number) => list[(((s * 7919 + k * 104729) >>> 0) % list.length) | 0];
/** 0〜1 の決まった値（見た目の揺らぎ） */
const rnd = (s: number, k: number) => ((((s * 2654435761) ^ (k * 2246822519)) >>> 0) % 10007) / 10007;

function colored(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (geo !== g) g.dispose();
  const c = new THREE.Color(color);
  const n = geo.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.deleteAttribute("uv");
  return geo;
}

/** 局所座標（x = 右、y = 上、z = 前）の箱。中心 (x, y, z) */
function box(w: number, h: number, d: number, x: number, y: number, z: number, color: string): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return colored(g, color);
}

/** 縦の円柱（下の面の中心 (x, y0, z)） */
function cyl(r0: number, r1: number, h: number, x: number, y0: number, z: number, color: string, seg = 10): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg);
  g.translate(x, y0 + h / 2, z);
  return colored(g, color);
}

/** 前後と上下の面の中の棒（x は一定。a・b は [y, z]）。太さ t */
function rod(x: number, a: [number, number], b: [number, number], t: number, color: string): THREE.BufferGeometry {
  const dy = b[0] - a[0], dz = b[1] - a[1];
  const len = Math.hypot(dy, dz);
  const g = new THREE.BoxGeometry(t, t, len);
  g.rotateX(-Math.atan2(dy, dz));
  g.translate(x, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  return colored(g, color);
}

/**
 * 上から見た船体の形（x = 横、y = 前）。艫は角を少し丸め、舳先は全長の bowK の所から尖らせる。k 倍に縮めた形も作る
 */
function hullOutline<T extends THREE.Path>(p: T, L: number, B: number, bowK: number, k = 1): T {
  const b = (B / 2) * k, l = (L / 2) * k, bow = L * bowK * k, r = Math.min(b * 0.5, 3 * k);
  p.moveTo(-b + r, -l);
  p.lineTo(b - r, -l);
  p.quadraticCurveTo(b, -l, b, -l + r);
  p.lineTo(b, l - bow);
  p.quadraticCurveTo(b, l - bow * 0.25, 0, l);
  p.quadraticCurveTo(-b, l - bow * 0.25, -b, l - bow);
  p.lineTo(-b, -l + r);
  p.quadraticCurveTo(-b, -l, -b + r, -l);
  p.closePath();
  return p;
}

/** 船体の形を y0 から高さ h だけ押し出す（舳先が +z） */
function hullSolid(L: number, B: number, bowK: number, y0: number, h: number, k: number, color: string): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(hullOutline(new THREE.Shape(), L, B, bowK, k), { depth: h, bevelEnabled: false, curveSegments: 5 });
  // 押し出しの向き（z）を上（y）へ、形の y（舳先）を前（+z）へ
  g.rotateX(-Math.PI / 2);
  g.rotateY(Math.PI);
  g.translate(0, y0, 0);
  return colored(g, color);
}

/** コンテナ 1 個の寸法（長さ 12.2m の物）。長い向きは x */
const CL = 12.2, CH = 2.59, CW = 2.44;

/**
 * コンテナの山: 長い向きを x にして、x の向きに cols 列・z の向きに rows 列、高さは 1〜maxTier 段（種で揺らす）。
 * 中心 (x, y0, z)。空き（0 段）も少し混ぜる
 */
function containerBlock(cols: number, rows: number, maxTier: number, x: number, y0: number, z: number, s: number, minTier = 1): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const px = CL + 0.5, pz = CW + 0.35;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const k = i * 31 + j;
      const v = rnd(s, k);
      const tiers = v < 0.07 ? 0 : minTier + Math.floor(rnd(s, k + 999) * (maxTier - minTier + 1));
      for (let t = 0; t < tiers; t++)
        out.push(box(CL, CH - 0.04, CW, x + (i - (cols - 1) / 2) * px, y0 + t * CH + CH / 2, z + (j - (rows - 1) / 2) * pz, pick(CONTAINER, s, k * 7 + t)));
    }
  return out;
}

/** 岸壁: 前の面は z = 0（その先が海）。天端は地面 + 0.12m。y = −h が海面。舗装の板は apron（道の所を切った長方形）で別に置く */
function quay(p: HarborProp): THREE.BufferGeometry[] {
  const { len: L, y: h } = p;
  const g: THREE.BufferGeometry[] = [];
  // 岸壁の面（海の底まで）と笠石、岸の端から 2m の黄色の線
  g.push(box(L, h + 3.12, 1.4, 0, (0.12 - h - 3) / 2, -0.7, WALL));
  g.push(box(L, 0.12, 0.9, 0, 0.18, -0.45, COPING));
  g.push(box(L, 0.02, 0.15, 0, 0.13, -2.2, "#e3c02a"));
  // 係船柱（18m ごと）と防舷材（12m ごと）
  for (let x = -L / 2 + 6; x < L / 2 - 3; x += 18) {
    g.push(cyl(0.22, 0.22, 0.55, x, 0.12, -0.8, IRON, 8));
    g.push(cyl(0.34, 0.34, 0.14, x, 0.62, -0.8, IRON, 8));
  }
  for (let x = -L / 2 + 3; x < L / 2 - 2; x += 12) g.push(box(0.8, 1.8, 0.35, x, -h + 1.4, 0.17, RUBBER));
  return g;
}

/** 照明塔（荷さばきの夜間照明） */
function mast(): THREE.BufferGeometry[] {
  return [cyl(0.45, 0.3, 26, 0, 0, 0, "#9aa0a6", 8), box(3.4, 0.9, 1.2, 0, 26.4, 0.2, "#6b7178"), box(3.0, 0.5, 0.1, 0, 26.2, 0.85, "#f2efe0")];
}

/** ガントリークレーン: 海側の脚は z = −3、陸側の脚は z = −23、脚の間は左右 16m。桁は z −40〜+42 で海へ張り出す */
function gantry(s: number): THREE.BufferGeometry[] {
  const [main, acc] = pick(GANTRY, s, 1);
  const g: THREE.BufferGeometry[] = [];
  const legs: [number, number][] = [
    [-8, -3],
    [8, -3],
    [-8, -23],
    [8, -23],
  ];
  for (const [x, z] of legs) {
    g.push(box(1.4, 29, 1.4, x, 15.3, z, main));
    // 走る台車（レールに沿って長い）
    g.push(box(4.2, 1.4, 2.0, x, 0.7, z, IRON));
  }
  // 脚の上の門形の梁と、中ほどのつなぎ
  for (const z of [-3, -23]) {
    g.push(box(17.4, 2.2, 1.8, 0, 29.5, z, main));
    g.push(box(17.4, 1.0, 1.0, 0, 12, z, main));
  }
  for (const x of [-8, 8]) g.push(box(1.4, 1.8, 21.4, x, 29.5, -13, main));
  // 桁（2 本）と、桁の先の差し色
  for (const x of [-3.6, 3.6]) {
    g.push(box(1.4, 2.6, 82, x, 32, 1, main));
    g.push(box(1.45, 2.65, 8, x, 32, 38, acc));
  }
  for (let z = -36; z <= 38; z += 12) g.push(box(8.6, 0.6, 0.6, 0, 33, z, main));
  // A 形の柱と、桁の先・後ろへの吊り索
  for (const x of [-3.6, 3.6]) {
    g.push(rod(x, [33, -18], [54, -14], 1.2, main));
    g.push(rod(x, [33, -10], [54, -14], 1.2, main));
    g.push(rod(x, [54, -14], [33.2, 41], 0.35, IRON));
    g.push(rod(x, [54, -14], [33.2, -39], 0.35, IRON));
  }
  g.push(box(9, 1.4, 2.2, 0, 54.4, -14, acc));
  // 機械室（後ろ）と、巻き上げの台車・運転室・吊り具とワイヤー
  g.push(box(9.5, 4.2, 10, 0, 35.4, -30, "#eef0f1"));
  g.push(box(9.6, 0.4, 10.1, 0, 37.7, -30, acc));
  const tz = 6 + rnd(s, 3) * 24;
  g.push(box(6, 2, 4.5, 0, 34.2, tz, "#d6d9dc"));
  g.push(box(3, 2.6, 3, 0, 29.4, tz - 0.5, "#f0f0ec"));
  g.push(box(2.9, 0.9, 0.08, 0, 29.6, tz + 1.05, GLASS));
  const sy = 12 + rnd(s, 4) * 12;
  g.push(box(12.4, 0.9, 2.6, 0, sy, tz, "#e1b52c"));
  for (const x of [-4, 4]) g.push(box(0.08, 33 - sy - 0.5, 0.08, x, (33 + sy) / 2, tz, IRON));
  return g;
}

/** ジブクレーン（岸壁の荷役。足元は門形の台、上に回る機械室と腕） */
function jib(s: number): THREE.BufferGeometry[] {
  const boom = pick(BOOM, s, 2);
  const g: THREE.BufferGeometry[] = [];
  for (const x of [-3, 3]) for (const z of [-3, 3]) g.push(box(0.8, 6, 0.8, x, 3, z, "#dcd7c8"));
  g.push(box(7.6, 0.8, 7.6, 0, 6.4, 0, "#dcd7c8"));
  g.push(cyl(2.2, 2.2, 1.2, 0, 6.8, 0, IRON, 12));
  g.push(box(4.6, 3.6, 6.4, 0, 9.8, -0.6, "#ece8dc"));
  g.push(box(4.7, 0.3, 6.5, 0, 11.7, -0.6, boom));
  g.push(box(2.0, 2.4, 2.2, 1.9, 9.4, 2.9, "#ece8dc"));
  g.push(box(1.9, 1.0, 0.08, 1.9, 9.8, 4.02, GLASS));
  g.push(box(4.2, 2.4, 2.2, 0, 9.4, -4.6, "#5a5e64"));
  const tipY = 31 + rnd(s, 5) * 4, tipZ = 21 + rnd(s, 6) * 4;
  g.push(rod(-0.9, [9, 1.8], [tipY, tipZ], 0.9, boom));
  g.push(rod(0.9, [9, 1.8], [tipY, tipZ], 0.9, boom));
  for (let t = 0.15; t < 0.95; t += 0.14) g.push(box(2.6, 0.3, 0.3, 0, 9 + (tipY - 9) * t, 1.8 + (tipZ - 1.8) * t, boom));
  g.push(rod(0, [12, -1], [tipY, tipZ], 0.25, IRON));
  const hook = 8 + rnd(s, 7) * 8;
  g.push(box(0.1, tipY - hook, 0.1, 0, (tipY + hook) / 2, tipZ, IRON));
  g.push(box(0.8, 1.0, 0.8, 0, hook - 0.5, tipZ, "#e1b52c"));
  return g;
}

/** コンテナの置き場（長さ len を x、奥行き w を z。山は x の向きに並べ、真ん中に通路） */
function yard(p: HarborProp): THREE.BufferGeometry[] {
  const cols = Math.max(1, Math.floor(p.len / (CL + 0.5)));
  const pz = CW + 0.35;
  // 真ん中に 5m の通路をはさんで手前と奥
  const half = Math.max(1, Math.floor((p.w - 5) / 2 / pz));
  const g: THREE.BufferGeometry[] = [];
  const off = (half * pz) / 2 + 2.5;
  g.push(...containerBlock(cols, half, 4, 0, 0.12, -off, p.seed));
  g.push(...containerBlock(cols, half, 4, 0, 0.12, off, p.seed + 17));
  return g;
}

/**
 * 貨物船（全長 len、幅 w）。舳先は +z。長い物（120m より上）はコンテナ船（甲板にコンテナを積む）、短い物は在来の貨物船（倉口の蓋とデリック）。
 * 船尾に居住区と煙突
 */
function cargo(p: HarborProp): THREE.BufferGeometry[] {
  const L = p.len, B = p.w, s = p.seed;
  const big = L > 120;
  const F = big ? 7 : 4.5;
  const hull = pick(HULL, s, 1);
  const g: THREE.BufferGeometry[] = [];
  g.push(hullSolid(L, B, 0.16, -5, F + 5, 1, hull));
  // 喫水の赤（海面の少し上だけ見える）と、舷の上の白い線
  g.push(hullSolid(L, B, 0.16, -0.4, 1.0, 1.008, "#a8342c"));
  g.push(hullSolid(L, B, 0.16, F - 0.5, 0.35, 1.006, "#e8e8e2"));
  g.push(hullSolid(L, B, 0.16, F, 0.15, 0.97, "#56615a"));
  // 居住区（船尾）と船橋の張り出し・窓、煙突
  const az = -L / 2 + (big ? 20 : 13);
  const ah = big ? 15 : 9;
  const aw = B * 0.82, ad = big ? 11 : 8;
  g.push(box(aw, ah, ad, 0, F + ah / 2, az, "#f2f1ec"));
  for (let y = F + 2.2; y < F + ah - 1; y += 2.8) g.push(box(aw - 1.2, 0.9, 0.1, 0, y, az + ad / 2 + 0.05, GLASS));
  g.push(box(B + 1.6, 2.4, 4.5, 0, F + ah + 1.2, az + ad / 2 - 2.2, "#f2f1ec"));
  g.push(box(B * 0.7, 1.0, 0.1, 0, F + ah + 1.4, az + ad / 2 + 0.06, GLASS));
  const fz = az - ad / 2 - 3;
  g.push(box(4, big ? 8 : 6, 5, 0, F + (big ? 4 : 3), fz, "#e8e8e2"));
  g.push(box(4.05, 1.4, 5.05, 0, F + (big ? 6.8 : 5.0), fz, pick(BOOM, s, 3)));
  g.push(box(4.1, 0.5, 5.1, 0, F + (big ? 8 : 6), fz, IRON));
  // 舳先のマストと、船首楼
  g.push(cyl(0.2, 0.15, 9, 0, F, L / 2 - 6, "#e8e8e2", 6));
  if (big) {
    // コンテナ: 長い向きは船の前後（ここでは z）。13m ごとの区画に幅いっぱい積む
    const rows = Math.floor((B - 2) / (CW + 0.1));
    const z0 = az + ad / 2 + 4, z1 = L / 2 - L * 0.16;
    for (let z = z0 + CL / 2; z + CL / 2 < z1; z += CL + 1) {
      const blk = containerBlock(1, rows, 5, 0, F + 0.15, 0, s + Math.round(z), 2);
      for (const c of blk) {
        // 箱の長い向きを z へ（x と z を入れ替える回り）
        c.rotateY(Math.PI / 2);
        c.translate(0, 0, z);
        g.push(c);
      }
    }
  } else {
    // 在来の貨物船: 倉口の蓋（3 つ）と、デリックの柱と腕
    const z0 = az + ad / 2 + 3, z1 = L / 2 - L * 0.16 - 2;
    const n = 3, step = (z1 - z0) / n;
    for (let i = 0; i < n; i++) g.push(box(B * 0.62, 1.4, step - 3, 0, F + 0.7, z0 + step * (i + 0.5), pick(["#3f6b4a", "#7a3b2e", "#4a5560"], s, 4)));
    for (let i = 1; i < n; i++) {
      const z = z0 + step * i;
      g.push(cyl(0.5, 0.4, 11, 0, F, z, "#e6c84a", 8));
      g.push(rod(0, [F + 2, z], [F + 9, z + step * 0.45], 0.4, "#e6c84a"));
    }
  }
  return g;
}

/** フェリー（全長 len、幅 w）。白い船体に色の帯、3 層の客室と窓の帯、船橋、煙突 2 本 */
function ferry(p: HarborProp): THREE.BufferGeometry[] {
  const L = p.len, B = p.w, s = p.seed;
  const F = 7.5;
  const stripe = pick(FERRY_STRIPE, s, 1);
  const g: THREE.BufferGeometry[] = [];
  g.push(hullSolid(L, B, 0.2, -4, F + 4, 1, "#f4f4f0"));
  g.push(hullSolid(L, B, 0.2, -0.4, 1.0, 1.008, "#1e2a3a"));
  g.push(hullSolid(L, B, 0.2, 2.6, 1.6, 1.006, stripe));
  g.push(hullSolid(L, B, 0.2, F, 0.15, 0.97, "#c9ccc8"));
  // 客室: 下ほど長い 3 層。それぞれ両側と前に窓の帯
  const top = [L * 0.72, L * 0.64, L * 0.5];
  let y = F;
  for (let i = 0; i < 3; i++) {
    const d = top[i], w = B * (0.94 - i * 0.06), cz = -L / 2 + 6 + d / 2;
    g.push(box(w, 3, d, 0, y + 1.5, cz, "#f7f7f3"));
    g.push(box(w + 0.1, 1.1, d - 2, 0, y + 1.7, cz, GLASS));
    g.push(box(w - 1.5, 1.1, 0.1, 0, y + 1.7, cz + d / 2 + 0.05, GLASS));
    y += 3;
  }
  // 船橋（いちばん上の前）と、煙突 2 本（後ろ）
  const bz = -L / 2 + 6 + top[2] - 3;
  g.push(box(B * 0.95, 2.6, 6, 0, y + 1.3, bz, "#f7f7f3"));
  g.push(box(B * 0.9, 1.1, 0.1, 0, y + 1.6, bz + 3.05, GLASS));
  for (const x of [-3.2, 3.2]) {
    g.push(box(2.6, 6, 4.4, x, y + 3, -L / 2 + 12, "#f7f7f3"));
    g.push(box(2.65, 1.6, 4.45, x, y + 4.6, -L / 2 + 12, stripe));
    g.push(box(2.7, 0.4, 4.5, x, y + 6, -L / 2 + 12, IRON));
  }
  // 救命艇（両舷）
  for (const x of [-B / 2 + 0.6, B / 2 - 0.6]) for (const z of [-8, 8]) g.push(box(1.6, 1.5, 7, x, F + 5.2, z, "#e86a1c"));
  return g;
}

/** 漁船（全長 len）: 白い船体と色の帯、操舵室、前後のマストの間に集魚灯（イカ釣りの電球）の列、レーダー */
function fishboat(p: HarborProp): THREE.BufferGeometry[] {
  const L = p.len, B = Math.max(3.6, L * 0.24), s = p.seed;
  const F = 1.6;
  const g: THREE.BufferGeometry[] = [];
  g.push(hullSolid(L, B, 0.3, -1.2, F + 1.2, 1, pick(FISH_HULL, s, 1)));
  g.push(hullSolid(L, B, 0.3, F - 0.5, 0.4, 1.01, pick(FISH_STRIPE, s, 2)));
  g.push(hullSolid(L, B, 0.3, -0.3, 0.5, 1.01, "#a8342c"));
  g.push(hullSolid(L, B, 0.3, F, 0.08, 0.9, "#8b8f8c"));
  const wz = -L * 0.12;
  g.push(box(B * 0.62, 2.2, 3.4, 0, F + 1.1, wz, "#f4f4f0"));
  g.push(box(B * 0.66, 0.2, 3.6, 0, F + 2.3, wz, pick(FISH_STRIPE, s, 2)));
  g.push(box(B * 0.55, 0.8, 0.08, 0, F + 1.5, wz + 1.73, GLASS));
  // マスト（操舵室の上と舳先）とレーダー
  g.push(cyl(0.09, 0.07, 5.5, 0, F + 2.4, wz, "#e8e8e2", 6));
  g.push(box(1.6, 0.12, 0.12, 0, F + 6.3, wz, "#e8e8e2"));
  g.push(box(1.4, 0.18, 0.35, 0, F + 3.2, wz + 0.4, IRON));
  g.push(cyl(0.08, 0.06, 4.5, 0, F, L / 2 - 2.5, "#e8e8e2", 6));
  // 集魚灯: 前後のマストの間の線に電球を並べる（イカ釣り船。半分ほどの船だけ）
  if (rnd(s, 9) < 0.6) {
    const a: [number, number] = [F + 4.3, wz], b: [number, number] = [F + 4.3, L / 2 - 2.5];
    g.push(rod(0, a, b, 0.05, IRON));
    const n = Math.floor((b[1] - a[1]) / 0.9);
    for (let i = 1; i < n; i++) g.push(box(0.32, 0.42, 0.32, 0, F + 3.95, a[1] + i * 0.9, "#f5f1dc"));
    g.push(rod(0, [F + 4.3, wz], [F + 1.2, -L / 2 + 0.6], 0.05, IRON));
  }
  return g;
}

/** 防波堤（長さ len を x、前 +z が沖）: ケーソンの本体、沖の側の胸壁 */
function breakwater(p: HarborProp): THREE.BufferGeometry[] {
  const L = p.len, W = p.w;
  // 消波ブロックの帯の下地（軽量の画質でブロックを省いた時も、沖の側が平らな壁に見えないように）
  return [box(L, 6.5, W, 0, -0.25, 0, "#9c9a92"), box(L, 1.4, 1.6, 0, 3.7, W / 2 - 0.8, "#a9a79f"), box(L, 1.8, 4.4, 0, 0.3, W / 2 + 2.2, "#aeaba2")];
}

/** 防波堤の消波ブロック: 3m ごとに 2 つ。傾けた箱で、でこぼこの帯に見せる（三角形が多いので、軽量の画質では出さない） */
function armor(p: HarborProp): THREE.BufferGeometry[] {
  const L = p.len, W = p.w, s = p.seed;
  const g: THREE.BufferGeometry[] = [];
  for (let x = -L / 2 + 1.5; x < L / 2; x += 3)
    for (let k = 0; k < 2; k++) {
      const i = Math.round(x * 3) + k * 7;
      const b = new THREE.BoxGeometry(2.4, 2.4, 2.4);
      b.rotateX(rnd(s, i) * 1.4);
      b.rotateY(rnd(s, i + 1) * 1.6);
      b.translate(x + (rnd(s, i + 2) - 0.5) * 1.4, 0.4 + k * 0.9 + rnd(s, i + 3) * 0.6, W / 2 + 1.6 + k * 1.8 - k * rnd(s, i + 4));
      g.push(colored(b, rnd(s, i + 5) < 0.5 ? "#b8b5ac" : "#aeaba2"));
    }
  return g;
}

/** 防波堤の先の灯台（seed 0 = 赤、1 = 白）。防波堤の天端（海面 + 3m）に立てる */
function beacon(s: number): THREE.BufferGeometry[] {
  const body = s === 0 ? "#c8322b" : "#f3f3ef";
  return [
    cyl(2.6, 2.6, 0.6, 0, 3, 0, "#b9b7b0", 14),
    cyl(1.35, 1.0, 11, 0, 3.6, 0, body, 14),
    cyl(1.8, 1.8, 0.3, 0, 14.6, 0, IRON, 14),
    cyl(0.85, 0.85, 1.6, 0, 14.9, 0, "#cfe3ea", 10),
    cyl(1.15, 0.1, 1.0, 0, 16.5, 0, body, 10),
  ];
}

function build(p: HarborProp): THREE.BufferGeometry[] {
  switch (p.kind) {
    case "quay":
      return quay(p);
    case "apron":
      // 舗装の板（x の向きに len、z の向きに w。天端は地面 + 0.12m）
      return [box(p.len, 0.5, p.w, 0, -0.13, 0, CONCRETE)];
    case "gantry":
      return gantry(p.seed);
    case "jib":
      return jib(p.seed);
    case "containers":
      return yard(p);
    case "cargo":
      return cargo(p);
    case "ferry":
      return ferry(p);
    case "fishboat":
      return fishboat(p);
    case "breakwater":
      return breakwater(p);
    case "beacon":
      return beacon(p.seed);
    case "mast":
      return mast();
  }
}

export class HarborProps {
  readonly group = new THREE.Group();
  readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
  readonly count: number;
  /** 軽量の画質では出さない細かい物（消波ブロック） */
  private detail: THREE.Mesh | null = null;

  constructor(file: HarborFile) {
    this.group.name = "harbor-props";
    const parts: THREE.BufferGeometry[] = [];
    const fine: THREE.BufferGeometry[] = [];
    for (const p of file.props) {
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(p.fx, p.fz)).setPosition(p.x, p.y, p.z);
      for (const g of build(p)) {
        g.applyMatrix4(m);
        parts.push(g);
      }
      if (p.kind === "breakwater")
        for (const g of armor(p)) {
          g.applyMatrix4(m);
          fine.push(g);
        }
    }
    this.count = file.props.length;
    this.mesh(parts);
    this.detail = this.mesh(fine);
  }

  private mesh(parts: THREE.BufferGeometry[]): THREE.Mesh | null {
    if (!parts.length) return null;
    const merged = mergeGeometries(parts);
    for (const g of parts) g.dispose();
    if (!merged) return null;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, this.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  setQuality(light: boolean) {
    if (this.detail) this.detail.visible = !light;
  }

  /** 原点の移し替え（世界座標で作った形を、描画の原点からの相対に置く） */
  setOrigin(x: number, z: number) {
    this.group.position.set(-x, 0, -z);
  }
}
