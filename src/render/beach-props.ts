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
  const W = 12,
    D = 10,
    FLOOR = 0.7;
  const wood = pick(WOOD, s, 1),
    roof = pick(ROOF, s, 2),
    sign = pick(SIGN, s, 3);
  const g: THREE.BufferGeometry[] = [];
  // 床・屋根・砂に隠れる上下の面を省く（脚・柱・小屋。見える横の面は残す。2026-12-06 Codex の Dot の試作）
  const uncapped = (p: THREE.BufferGeometry): THREE.BufferGeometry => {
    const P = p.getAttribute("position"),
      N = p.getAttribute("normal"),
      C = p.getAttribute("color");
    const pos: number[] = [],
      n: number[] = [],
      c: number[] = [];
    for (let i = 0; i < P.count; i++) {
      if (Math.abs(N.getY(i)) > 0.5) continue;
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      n.push(N.getX(i), N.getY(i), N.getZ(i));
      c.push(C.getX(i), C.getY(i), C.getZ(i));
    }
    p.dispose();
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    return out;
  };
  // 床と脚（砂へ 0.6m 埋める）
  g.push(box(W, 0.2, D, 0, FLOOR, 0, DECK));
  for (const x of [-W / 2 + 0.3, 0, W / 2 - 0.3])
    for (const z of [-D / 2 + 0.3, D / 2 - 0.3])
      g.push(
        uncapped(box(0.2, FLOOR + 0.6, 0.2, x, (FLOOR - 0.6) / 2, z, wood)),
      );
  // 奥の小屋（後ろ 4m）
  const back = -D / 2 + 2;
  g.push(uncapped(box(W, 2.6, 4, 0, FLOOR + 1.4, back, wood)));
  g.push(box(W + 0.4, 0.2, 4.6, 0, FLOOR + 2.8, back, roof));
  // 小屋の前の面の窓口（暗い板）
  g.push(box(5, 1.0, 0.05, -2, FLOOR + 1.6, back + 2.03, "#3a2f26"));
  // 前の日よけの屋根と柱
  g.push(box(W + 0.6, 0.12, D - 3.4, 0, FLOOR + 2.7, 1.5, roof));
  for (const x of [-W / 2 + 0.2, -W / 6, W / 6, W / 2 - 0.2])
    g.push(uncapped(box(0.15, 2.6, 0.15, x, FLOOR + 1.4, D / 2 - 0.2, wood)));
  // 横のよしず
  for (const x of [-W / 2 + 0.05, W / 2 - 0.05])
    g.push(box(0.06, 1.9, D - 4.4, x, FLOOR + 1.05, 1.6, REED));
  // 屋根の上の看板（文字なし。屋根との隙間を詰めた）
  g.push(box(6, 1.0, 0.12, 0, FLOOR + 3.255, D / 2 - 1.2, sign));
  // 砂浜から床へ上がる 5 段（傘 2 本の間の空いた所の真ん中。2026-12-06 Codex の Dot の試作）
  const positions: number[] = [];
  const q = (a: number[], b: number[], c: number[], d: number[]) =>
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  const X = 1.3,
    base = -0.63;
  for (let i = 0; i < 5; i++) {
    const a = 5 + i * 0.32,
      b = a + 0.32,
      y = 0.6 - i * 0.2;
    q([-X, y, b], [X, y, b], [X, y, a], [-X, y, a]);
    q([-X, y - 0.2, b], [X, y - 0.2, b], [X, y, b], [-X, y, b]);
    // 段の下の側板（砂へ埋めて、端が浮いて見えないように）
    q([-X, base, a], [-X, base, b], [-X, y, b], [-X, y, a]);
    q([X, base, b], [X, base, a], [X, y, a], [X, y, b]);
  }
  const stairs = new THREE.BufferGeometry();
  stairs.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  stairs.computeVertexNormals();
  g.push(colored(stairs, "#a18a6e"));

  // 屋根の看板の白い帯の代わりに、波の印
  const mark: number[] = [];
  for (let i = 0; i < 7; i++) {
    const x = -1.45 + i * 0.414,
      u = -1.45 + (i + 1) * 0.414;
    const a = FLOOR + 3.245 + Math.sin((i * Math.PI) / 3) * 0.13;
    const b = FLOOR + 3.245 + Math.sin(((i + 1) * Math.PI) / 3) * 0.13;
    const z = D / 2 - 1.2 + 0.064;
    mark.push(
      x,
      a - 0.042,
      z,
      u,
      b - 0.042,
      z,
      u,
      b + 0.042,
      z,
      x,
      a - 0.042,
      z,
      u,
      b + 0.042,
      z,
      x,
      a + 0.042,
      z,
    );
  }
  const wave = new THREE.BufferGeometry();
  wave.setAttribute("position", new THREE.Float32BufferAttribute(mark, 3));
  wave.computeVertexNormals();
  g.push(colored(wave, "#f1e9d5"));
  // 机と腰掛け
  for (const x of [-3.6, 0, 3.6]) {
    g.push(box(1.6, 0.08, 0.9, x, FLOOR + 0.75, 1.8, "#d9d2c2"));
    g.push(uncapped(box(0.12, 0.7, 0.12, x, FLOOR + 0.4, 1.8, wood)));
    for (const z of [1.0, 2.6])
      g.push(box(1.5, 0.08, 0.35, x, FLOOR + 0.45, z, wood));
  }
  // 前の傘（砂の上）
  for (const [k, x] of [-3.5, 3.5].entries()) {
    const z = D / 2 + 4 + k;
    g.push(box(0.06, 2.3, 0.06, x, 1.15 - 0.3, z, "#e8e8e8"));
    const fabric = pick(UMBRELLA, s, 10 + k);
    const trim = fabric === "#f2f2f2" ? "#508c96" : "#f3e8cd";
    for (let panel = 0; panel < 8; panel++) {
      const rim = (angle: number, radius: number, height: number) => [
        x + radius * Math.cos(angle),
        height,
        z + radius * Math.sin(angle),
      ];
      const angle = (panel * Math.PI) / 4;
      const start = rim(angle, 1.4, 1.75);
      const middle = rim(angle + Math.PI / 8, 1.34, 1.68);
      const end = rim(angle + Math.PI / 4, 1.4, 1.75);
      const crown = rim(angle + Math.PI / 8, 0.72, 2.1);
      const peak = [x, 2.25, z];
      const panelGeometry = new THREE.BufferGeometry();
      panelGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          [
            ...peak,
            ...crown,
            ...start,
            ...peak,
            ...end,
            ...crown,
            ...start,
            ...crown,
            ...middle,
            ...middle,
            ...crown,
            ...end,
          ],
          3,
        ),
      );
      panelGeometry.computeVertexNormals();
      g.push(colored(panelGeometry, panel % 2 === 0 ? fabric : trim));
    }
  }
  return g;
}

/**
 * ボート（漁の小舟。+z が舳先、+y が上）: 水線へ絞った船体、縁の帯、内張りと床、受け木に載せた腰掛け、舳先の係船金具、
 * 艫をまたぐ金具で支えた船外機（陸揚げなので下を上げる）。2026-12-06 Codex の Dot の試作（344 → 333 三角形）
 */
function boat(s: number): THREE.BufferGeometry[] {
  const L = 5.6 + (s % 3) * 0.5,
    b = 0.85,
    z = L * 0.5;
  const hull = pick(HULL, s, 1),
    stripe = pick(STRIPE, s, 2);
  const hullPts: [number, number][] = [
    [-0.72, -z],
    [0.72, -z],
    [b, -z + 0.35],
    [b, z - 1.68],
    [0.49, z - 0.43],
    [0, z],
    [-0.49, z - 0.43],
    [-b, z - 1.68],
    [-b, -z + 0.35],
  ];
  type P = [number, number, number];
  type G = THREE.BufferGeometry;
  const g: G[] = [];
  const shell = (xk: number, zk: number, y: number) =>
    hullPts.map(([x, z]) => [x * xk, y, z * zk] as P);
  const faces = (vertices: number[], color: string) => {
    const geom = new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    geom.computeVertexNormals();
    return colored(geom, color);
  };
  const ring = (a: P[], b: P[], color: string) => {
    const v: number[] = [];
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      v.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j]);
    }
    g.push(faces(v, color));
  };
  const lower = shell(0.76, 0.92, -0.14),
    chine = shell(0.92, 0.96, 0.2),
    stripeBottom = shell(0.985, 0.992, 0.505),
    stripeTop = shell(1, 1, 0.615),
    inside = shell(0.902, 0.969, 0.615),
    sole = shell(0.78, 0.915, 0.125);
  ring(lower, chine, hull);
  ring(chine, stripeBottom, hull);
  ring(stripeBottom, stripeTop, stripe);
  ring(stripeTop, inside, "#e1d9c5");
  ring(inside, sole, "#d2cbba");
  const deck: number[] = [];
  for (let i = 1; i < sole.length - 1; i++)
    deck.push(...sole[0], ...sole[i + 1], ...sole[i]);
  g.push(faces(deck, "#a99e8a"));
  // 腰掛けは船内の受け木に載せる
  for (const dz of [-0.81, 0.46]) {
    for (const side of [-1, 1])
      g.push(box(0.13, 0.081, 0.34, side * 0.67, 0.378, dz, "#77573d"));
    g.push(box(1.55, 0.056, 0.329, 0, 0.445, dz, "#aa855a"));
  }
  // 舳先の台と係船金具
  g.push(box(0.892, 0.052, 0.27, 0, 0.5, z - 0.735, "#a98a63"));

  g.push(box(0.054, 0.105, 0.051, 0, 0.574, z - 0.71, "#575c5d"));
  g.push(box(0.18, 0.03, 0.033, 0, 0.643, z - 0.71, "#575c5d"));
  // 艫をまたぐ金具、船外機のカバー、船内へ伸びる舵の柄
  const dark = "#393e43";
  g.push(box(0.27, 0.11, 0.33, 0, 0.604, -z + 0.016, dark));
  g.push(box(0.27, 0.21, 0.095, 0, 0.492, -z + 0.115, dark));
  g.push(box(0.37, 0.3, 0.39, 0, 0.792, -z - 0.131, "#293036"));
  g.push(box(0.322, 0.055, 0.344, 0, 0.956, -z - 0.124, "#454d53"));
  g.push(box(0.31, 0.045, 0.011, 0, 0.76, -z - 0.329, "#6e7c81"));
  const bridge = (w: number, h: number, start: P, end: P, col: string) => {
    const v1 = new THREE.Vector3(...start),
      v2 = new THREE.Vector3(...end),
      d = v2.clone().sub(v1);
    const p = new THREE.BoxGeometry(w, h, d.length()).toNonIndexed();
    p.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        d.normalize(),
      ),
    );
    const mid = v2.add(v1).multiplyScalar(0.5);
    p.translate(mid.x, mid.y, mid.z);
    return colored(p, col);
  };
  g.push(
    bridge(
      0.05,
      0.046,
      [0.09, 0.766, -z + 0.03],
      [0.15, 0.692, -z + 0.43],
      dark,
    ),
  );
  g.push(box(0.078, 0.065, 0.12, 0.15, 0.692, -z + 0.42, "#252a2d"));
  // 陸揚げなので下を斜めに上げる（推進器が砂より上）
  g.push(
    bridge(0.129, 0.13, [0, 0.66, -z - 0.197], [0, 0.365, -z - 0.46], dark),
  );
  g.push(box(0.215, 0.033, 0.16, 0, 0.357, -z - 0.453, "#525a60"));
  g.push(box(0.079, 0.132, 0.127, 0, 0.29, -z - 0.49, dark));
  const prop: number[] = [];
  const a: P = [-0.057, 0.274, -z - 0.557],
    b1: P = [0.058, 0.322, -z - 0.557],
    c1: P = [0.051, 0.344, -z - 0.557],
    d: P = [-0.064, 0.3, -z - 0.557];
  const e: P = [0.016, 0.247, -z - 0.559],
    f: P = [0.041, 0.259, -z - 0.559],
    h: P = [-0.02, 0.369, -z - 0.559],
    k: P = [-0.045, 0.357, -z - 0.559];
  for (const [p, q, r, t] of [
    [a, b1, c1, d],
    [e, f, h, k],
  ])
    prop.push(
      ...p,
      ...q,
      ...r,
      ...p,
      ...r,
      ...t,
      ...r,
      ...q,
      ...p,
      ...t,
      ...r,
      ...p,
    );
  g.push(faces(prop, "#777f83"));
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
