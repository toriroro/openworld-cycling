// 浜の小物の描画（島の草案 15.12）: 南西の砂浜の海の家とボート。外部の素材は使わず、箱と押し出しの形を組む。
// 置き場所は変換が書く props-<範囲>.json（scripts/island/beach.ts）。数が少ないので全部を 1 度に作り、いつも出しておく。

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { IslandProp, IslandPropFile } from "../shared/world/island.ts";

/** 海の家の板壁・屋根・看板、ボートの船体の色【初期値】 */
const WOOD = ["#8a6a48", "#9c7a52", "#7a5c3e"];
const ROOF = ["#2f5f8a", "#b0473a", "#3f7a5a", "#d8d2c4"];
const SIGN = ["#2b6cb0", "#c0392b", "#e0a020", "#2f8a6a"];
const REED = "#c8b07a";
const DECK = "#a88a62";
const HULL = ["#f2f2ee", "#e8eef2", "#dfe9f0", "#f3efe4"];
const STRIPE = ["#2b5d9c", "#b33a3a", "#2f7a5a", "#d08a1e"];
const UMBRELLA = ["#d94f4f", "#3f7fd0", "#f0c040", "#f2f2f2", "#40a080"];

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

/** 局所座標（x = 右、y = 上、z = 前）の箱 */
function box(w: number, h: number, d: number, x: number, y: number, z: number, color: string): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return colored(g, color);
}

const pick = <T>(list: T[], s: number, k: number) => list[(((s * 7919 + k * 104729) >>> 0) % list.length) | 0];

/** 海の家: 砂の上の床（脚つき）、奥の小屋、前の日よけの屋根、横のよしず、屋根の看板、床の上の机と腰掛け、前に傘 2 本 */
function beachHut(s: number): THREE.BufferGeometry[] {
  const W = 12, D = 10, FLOOR = 0.7;
  const wood = pick(WOOD, s, 1), roof = pick(ROOF, s, 2), sign = pick(SIGN, s, 3);
  const g: THREE.BufferGeometry[] = [];
  // 床と脚（砂へ 0.6m 埋める）
  g.push(box(W, 0.2, D, 0, FLOOR, 0, DECK));
  for (const x of [-W / 2 + 0.3, 0, W / 2 - 0.3]) for (const z of [-D / 2 + 0.3, D / 2 - 0.3]) g.push(box(0.2, FLOOR + 0.6, 0.2, x, (FLOOR - 0.6) / 2, z, wood));
  // 奥の小屋（後ろ 4m）
  const back = -D / 2 + 2;
  g.push(box(W, 2.6, 4, 0, FLOOR + 1.4, back, wood));
  g.push(box(W + 0.4, 0.2, 4.6, 0, FLOOR + 2.8, back, roof));
  // 小屋の前の面の窓口（暗い板）
  g.push(box(5, 1.0, 0.05, -2, FLOOR + 1.6, back + 2.03, "#3a2f26"));
  // 前の日よけの屋根と柱
  g.push(box(W + 0.6, 0.12, D - 3.4, 0, FLOOR + 2.7, 1.5, roof));
  for (const x of [-W / 2 + 0.2, -W / 6, W / 6, W / 2 - 0.2]) g.push(box(0.15, 2.6, 0.15, x, FLOOR + 1.4, D / 2 - 0.2, wood));
  // 横のよしず
  for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) g.push(box(0.06, 1.9, D - 4.4, x, FLOOR + 1.05, 1.6, REED));
  // 屋根の上の看板（文字なし）
  g.push(box(6, 1.0, 0.12, 0, FLOOR + 3.5, D / 2 - 1.2, sign));
  g.push(box(5.4, 0.25, 0.14, 0, FLOOR + 3.5, D / 2 - 1.2, "#f4f1ea"));
  // 机と腰掛け
  for (const x of [-3.6, 0, 3.6]) {
    g.push(box(1.6, 0.08, 0.9, x, FLOOR + 0.75, 1.8, "#d9d2c2"));
    g.push(box(0.12, 0.7, 0.12, x, FLOOR + 0.4, 1.8, wood));
    for (const z of [1.0, 2.6]) g.push(box(1.5, 0.08, 0.35, x, FLOOR + 0.45, z, wood));
  }
  // 前の傘（砂の上）
  for (const [k, x] of [-3.5, 3.5].entries()) {
    const z = D / 2 + 4 + k;
    g.push(box(0.06, 2.3, 0.06, x, 1.15 - 0.3, z, "#e8e8e8"));
    const fabric = pick(UMBRELLA, s, 10 + k);
    const trim = fabric === "#f2f2f2" ? "#508c96" : "#f3e8cd";
    for (let panel = 0; panel < 8; panel++) {
      const rim = (angle: number, radius: number, height: number) =>
        [x + radius * Math.cos(angle), height, z + radius * Math.sin(angle)];
      const angle = panel * Math.PI / 4;
      const start = rim(angle, 1.4, 1.75);
      const middle = rim(angle + Math.PI / 8, 1.34, 1.68);
      const end = rim(angle + Math.PI / 4, 1.4, 1.75);
      const crown = rim(angle + Math.PI / 8, 0.72, 2.1);
      const peak = [x, 2.25, z];
      const panelGeometry = new THREE.BufferGeometry();
      panelGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
        ...peak, ...crown, ...start, ...peak, ...end, ...crown,
        ...start, ...crown, ...middle, ...middle, ...crown, ...end,
      ], 3));
      panelGeometry.computeVertexNormals();
      g.push(colored(panelGeometry, panel % 2 === 0 ? fabric : trim));
    }
  }
  return g;
}

/** ボート（漁の小舟）: 上から見て舳先のとがった形を押し出した船体、縁の帯、中の床、腰掛け、船外機 */
function boat(s: number): THREE.BufferGeometry[] {
  const L = 5.6 + (s % 3) * 0.5, B = 1.7, H = 0.75;
  const hull = pick(HULL, s, 1), stripe = pick(STRIPE, s, 2);
  // 上から見た形（x = 横、y = 前。押し出した後で寝かせる）。k 倍に縮めた形も作る（殻の内側・床）
  const outline = <T extends THREE.Path>(p: T, k: number): T => {
    const b = (B / 2) * k, l = (L / 2) * k;
    p.moveTo(-b, -l);
    p.lineTo(b, -l);
    p.lineTo(b, l - 1.6 * k);
    p.quadraticCurveTo(b, l - 0.4 * k, 0, l);
    p.quadraticCurveTo(-b, l - 0.4 * k, -b, l - 1.6 * k);
    p.closePath();
    return p;
  };
  const solid = outline(new THREE.Shape(), 1);
  // 殻: 外形から、厚み 8cm ほど内側の形をくり抜く
  const shell = outline(new THREE.Shape(), 1);
  shell.holes.push(outline(new THREE.Path(), 0.9));
  const ext = (depth: number, y0: number, scale: number, color: string, shape: THREE.Shape = solid) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
    // 押し出しの向き（z）を上（y）へ、形の y（舳先）を前（+z）へ。rotateX だけだと舳先が −z を向くので半回りする
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.PI);
    g.scale(scale, 1, scale);
    g.translate(0, y0, 0);
    return colored(g, color);
  };
  const g: THREE.BufferGeometry[] = [];
  // 船体の殻（砂へ 0.15m 埋める）と、縁の外の帯（殻より少し大きい輪）
  g.push(ext(H, -0.15, 1, hull, shell));
  g.push(ext(0.12, H - 0.3, 1.02, stripe, shell));
  // 中の床と腰掛け
  g.push(ext(0.05, 0.1, 0.9, "#b9b2a4"));
  for (const z of [-0.6, 0.6]) g.push(box(B * 0.85, 0.06, 0.3, 0, H - 0.3, z, "#8a6a48"));
  // 船外機（艫）
  g.push(box(0.35, 0.7, 0.4, 0, H - 0.05, -L / 2 - 0.15, "#2a2a2e"));
  g.push(box(0.1, 0.6, 0.1, 0, H - 0.6, -L / 2 - 0.2, "#2a2a2e"));
  return g;
}

export class BeachProps {
  readonly group = new THREE.Group();
  readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  readonly count: number;

  constructor(file: IslandPropFile) {
    this.group.name = "beach-props";
    const parts: THREE.BufferGeometry[] = [];
    for (const p of file.props) {
      const local = p.kind === "beachhut" ? beachHut(p.seed) : boat(p.seed);
      const m = placeMatrix(p);
      for (const g of local) {
        g.applyMatrix4(m);
        parts.push(g);
      }
    }
    this.count = file.props.length;
    if (parts.length) {
      const merged = mergeGeometries(parts);
      for (const g of parts) g.dispose();
      if (merged) {
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, this.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      }
    }
  }

  /** 原点の移し替え（世界座標で作った形を、描画の原点からの相対に置く） */
  setOrigin(x: number, z: number) {
    this.group.position.set(-x, 0, -z);
  }
}

/** 局所座標（z = 前）を世界座標へ: 前を (fx, fz) へ向け、(x, y, z) へ置く */
function placeMatrix(p: IslandProp): THREE.Matrix4 {
  const yaw = Math.atan2(p.fx, p.fz);
  return new THREE.Matrix4().makeRotationY(yaw).setPosition(p.x, p.y, p.z);
}
