// 体力を戻す所の描画（配達の草案 28 章）: 歩道の自販機と、チェーンの店の前の置き看板と、のぼり。自転車店の店先の自転車ラックと自転車（40 章）。
// 外部の素材は使わず、箱と棒を組み、店の名前はキャンバスに書く。置く所は src/shared/rest-stops.ts が決め、ここは描くだけ。

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bikeShopFront, CHAIN_NAMES, type ChainKind, isFood, RING_R, type RestStop, restRing, type ServiceKind } from "../shared/rest-stops.ts";

const RINGS = 40;

/** 置き看板を立てる所（チェーンの店・自転車店・燃料店・整備工場・職業安定所） */
type SignKind = ChainKind | ServiceKind;
const SIGN_KINDS: SignKind[] = ["gyudon", "teishoku", "bike", "car", "garage", "jobs"];
/** 看板の 2 行の字 */
const SIGN_LINES: Record<SignKind, [string, string]> = {
  gyudon: CHAIN_NAMES.gyudon.split(" ") as [string, string],
  teishoku: CHAIN_NAMES.teishoku.split(" ") as [string, string],
  bike: ["自転車", "修理・空気入れ"],
  car: ["燃料", "給油・空気"],
  garage: ["整備工場", "中古車"],
  jobs: ["職業安定所", "求人"],
};

const VENDING = 80;
const SIGNS = 24;

/** 自販機の体の色（白・赤・青・緑）。種で選ぶ */
const VENDING_COLORS = ["#eef0f0", "#c62a2a", "#2a58b8", "#2f8c4a"];
/** 看板の地の色と字の色 */
const CHAIN_STYLE: Record<SignKind, { bg: string; ink: string; edge: string }> = {
  gyudon: { bg: "#e8731a", ink: "#ffffff", edge: "#7a3608" },
  teishoku: { bg: "#1f5a3a", ink: "#fff6d8", edge: "#0d2a1a" },
  bike: { bg: "#1f7a46", ink: "#ffffff", edge: "#0f3a22" },
  car: { bg: "#c62a2a", ink: "#ffffff", edge: "#4a1010" },
  garage: { bg: "#5a3a8c", ink: "#ffffff", edge: "#2a1a44" },
  jobs: { bg: "#b8326a", ink: "#ffffff", edge: "#4a0f28" },
};

function colored(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  return g;
}

function box(sx: number, sy: number, sz: number, x: number, y: number, z: number, color: string): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
  g.translate(x, y, z);
  return colored(g, color);
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const p of parts) n += p.getAttribute("position").count;
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const arr = new Float32Array(n * 3);
    let o = 0;
    for (const p of parts) {
      const a = p.getAttribute(name).array as Float32Array;
      arr.set(a, o);
      o += a.length;
    }
    out.setAttribute(name, new THREE.Float32BufferAttribute(arr, 3));
  }
  for (const p of parts) p.dispose();
  out.computeBoundingSphere();
  return out;
}

/** 自販機の体（インスタンスの色で塗る。白で作る）。原点は足元、+z が表（道の側） */
function vendingBody(): THREE.BufferGeometry {
  return merge([box(1.0, 1.83, 0.72, 0, 0.915, 0, "#ffffff"), box(1.04, 0.08, 0.76, 0, 1.87, 0.0, "#ffffff")]);
}

/**
 * 自販機の表（光る面は MeshBasic で描く。+z が道の側）: 缶とペットボトルを形と色で描き分けた 3 段の窓、右の操作の面、下の取り出し口。
 * 2026-12-06 Codex の Dot の試作（表 84 → 74 三角形）
 */
function vendingFace(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const plate = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    color: string,
  ) => {
    const g = new THREE.PlaneGeometry(w, h).toNonIndexed();
    g.translate(x, y, z);
    parts.push(colored(g, color));
  };
  plate(0.9, 1.02, 0, 1.275, 0.364, "#34404a");
  plate(0.627, 0.866, -0.112, 1.283, 0.367, "#c7d4d9");
  plate(0.627, 0.09, -0.112, 1.719, 0.37, "#315570");
  const drinks = [
    "#b6574e",
    "#507486",
    "#b5894d",
    "#60805a",
    "#7772a0",
    "#a6aab1",
  ];
  for (let row = 0; row < 3; row++) {
    const y = 1.045 + row * 0.244;
    plate(0.62, 0.024, -0.112, y - 0.087, 0.371, "#5c6c74");
    plate(0.62, 0.026, -0.112, y - 0.119, 0.37, "#d9d9c8");
    for (let col = 0; col < 5; col++) {
      const x = -0.352 + col * 0.12;
      const bottle = (col + row) % 3 === 1;
      const w = bottle ? 0.05 : 0.066;
      plate(
        w,
        bottle ? 0.157 : 0.12,
        x,
        bottle ? y + 0.008 : y - 0.01,
        0.371,
        drinks[(col + row * 2) % drinks.length],
      );
      if (bottle) plate(0.029, 0.024, x, y + 0.091, 0.374, "#e6e2d6");
    }
  }
  plate(0.154, 0.57, 0.328, 1.155, 0.368, "#273741");
  plate(0.088, 0.062, 0.328, 1.349, 0.373, "#789a8a");
  plate(0.077, 0.03, 0.328, 1.232, 0.373, "#111c22");
  plate(0.096, 0.07, 0.328, 1.092, 0.373, "#91adb9");
  plate(0.07, 0.04, 0.328, 0.987, 0.373, "#20292c");
  plate(0.69, 0.244, 0, 0.347, 0.366, "#55636c");
  plate(0.637, 0.187, 0, 0.351, 0.369, "#1a2229");
  plate(0.61, 0.047, 0, 0.405, 0.371, "#303e49");
  return merge(parts);
}

/** 置き看板の板の大きさ (m) と、板の中心の高さ・厚み */
// 2026-12-02 ユーザーの指定: 板が人の頭の高さで、店の前ののぼり（高さ 2.9m）や人に重なって見づらかった。
// 柱 1 本の高い看板にし、板の下の端をのぼりより上（約 3.4m）に、遠くから読めるよう少し大きく（縦横の比 2:1 はそのまま）
const BOARD_W = 1.8;
const BOARD_H = 0.9;
const BOARD_Y = 3.85;
const BOARD_T = 0.08;

/**
 * 置き看板の柱・台・板の枠（原点は足元。板は x に沿う）。
 * 柱は真ん中の 1 本で、板の下の端で止める（板を貫かないので、両面の字にかぶらない。2026-12-01 の指摘で 2 本にしていたのを、2026-12-02 に高い 1 本へ）
 */
function signFrame(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bottom = BOARD_Y - BOARD_H / 2 - 0.05;
  const pole = new THREE.CylinderGeometry(0.075, 0.09, bottom, 10).toNonIndexed();
  pole.translate(0, bottom / 2, 0);
  parts.push(colored(pole, "#3a3d40"));
  // 根元の台と、板の下の受け（柱から板へ広がる短い腕。板の面より奥行きを小さくして字にかからない）
  parts.push(box(0.36, 0.12, 0.36, 0, 0.06, 0, "#4a4d50"));
  parts.push(box(0.7, 0.08, BOARD_T, 0, bottom, 0, "#2c2e31"));
  // 板の枠（字の面より少し大きい箱）
  parts.push(box(BOARD_W + 0.1, BOARD_H + 0.1, BOARD_T, 0, BOARD_Y, 0, "#2c2e31"));
  return merge(parts);
}

/** 置き看板の字の面（表と、裏返した表。裏から見ても字が左から右へ読める） */
function boardFaces(): THREE.BufferGeometry {
  const front = new THREE.PlaneGeometry(BOARD_W, BOARD_H);
  front.translate(0, BOARD_Y, BOARD_T / 2 + 0.002);
  const back = new THREE.PlaneGeometry(BOARD_W, BOARD_H);
  back.translate(0, 0, BOARD_T / 2 + 0.002);
  back.rotateY(Math.PI);
  back.translate(0, BOARD_Y, 0);
  return mergeGeometries([front, back])!;
}

/** のぼり（柱と細長い布。布は +x へ出る）。原点は柱の根元 */
function banner(): THREE.BufferGeometry {
  const pole = new THREE.CylinderGeometry(0.025, 0.025, 2.9, 6).toNonIndexed();
  pole.translate(0, 1.45, 0);
  return merge([colored(pole, "#d8d8d4"), box(0.42, 1.8, 0.02, 0.23, 1.85, 0, "#ffffff")]);
}

/** 2 点の間の丸い棒 */
function rod(a: [number, number, number], b: [number, number, number], r: number, color: string): THREE.BufferGeometry {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, 6, 1).toNonIndexed();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return colored(g, color);
}

/** 自転車店の店先に止める自転車（配達の草案 40 章）: 前かごと荷台の付いた町乗りの自転車。+z が前、原点は前後の車輪の間の地面 */
const PARKED_FRONT = 0.53;
/** 車輪の縁（平たい輪。2026-12-06 Codex の Dot の試作） */
function draftRim(z: number): THREE.BufferGeometry {
  const p: number[] = [];
  const put = (x: number, r: number, i: number) => {
    const a = (i * Math.PI) / 8;
    p.push(x, 0.33 + r * Math.cos(a), z + r * Math.sin(a));
  };
  for (let i = 0; i < 16; i++)
    for (const x of [-0.014, 0.014]) {
      const n = x > 0 ? i : i + 1,
        m = x > 0 ? i + 1 : i;
      put(x, 0.291, n);
      put(x, 0.291, m);
      put(x, 0.272, m);
      put(x, 0.291, n);
      put(x, 0.272, m);
      put(x, 0.272, n);
    }
  const g = new THREE.BufferGeometry().setAttribute(
    "position",
    new THREE.Float32BufferAttribute(p, 3),
  );
  g.computeVertexNormals();
  return colored(g, "#b9bcc0");
}
/** a から b への細い帯（スポーク・かごの針金）。plane は帯の面 */
function bikeStrip(
  parts: THREE.BufferGeometry[],
  a: [number, number, number],
  b: [number, number, number],
  width: number,
  c: string,
  plane: "xy" | "yz",
) {
  const d = new THREE.Vector3(
    b[0] - a[0],
    b[1] - a[1],
    b[2] - a[2],
  ).normalize();
  const n =
    plane === "xy" ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const j = d.cross(n).multiplyScalar(width / 2);
  const p = new THREE.Vector3(...a),
    q = new THREE.Vector3(...b);
  const ps = [
    p.clone().sub(j),
    p.clone().add(j),
    q.clone().add(j),
    q.clone().sub(j),
  ];
  const g = new THREE.BufferGeometry().setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0].flatMap((i) => ps[i].toArray()),
      3,
    ),
  );
  g.computeVertexNormals();
  parts.push(colored(g, c));
}
/** 車輪に沿う泥よけ（片面の材なので表と裏を作る） */
function draftFender(z: number, rear: boolean): THREE.BufferGeometry {
  const points: number[] = [];
  const r = 0.365,
    start = rear ? -0.94 : -0.93,
    span = rear ? 2.02 : 1.69;
  function put(x: number, a: number) {
    points.push(x, 0.33 + r * Math.cos(a), z + r * Math.sin(a));
  }
  for (let i = 0; i < 6; i++) {
    const a = start + i * (span / 6),
      b = a + span / 6;
    put(-0.041, a);
    put(-0.041, b);
    put(0.041, b);
    put(-0.041, a);
    put(0.041, b);
    put(0.041, a);
    put(0.041, b);
    put(-0.041, b);
    put(-0.041, a);
    put(0.041, a);
    put(0.041, b);
    put(-0.041, a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return colored(g, "#ffffff");
}

/** 中の見える網の前かご（底は板、上は開く。ハンドルの軸へ金具でつなぐ） */
function draftBasket(parts: THREE.BufferGeometry[]) {
  const C = "#4c5158",
    H = "#767e88";
  parts.push(rod([0, 0.744, 0.64], [0, 0.8, 0.41], 0.015, C));

  for (const x of [-0.167, 0.167]) {
    parts.push(box(0.013, 0.014, 0.263, x, 0.958, 0.64, H));
    parts.push(box(0.013, 0.01, 0.243, x, 0.854, 0.64, C));
    for (const z of [0.53, 0.587, 0.64, 0.693, 0.75])
      bikeStrip(parts, [x, 0.749, z], [x, 0.958, z], 0.01, C, "yz");
  }
  for (const z of [0.509, 0.771]) {
    parts.push(box(0.338, 0.014, 0.013, 0, 0.958, z, H));
    parts.push(box(0.338, 0.01, 0.011, 0, 0.854, z, C));
    for (const x of [-0.165, -0.11, -0.055, 0, 0.055, 0.11, 0.165])
      bikeStrip(parts, [x, 0.749, z], [x, 0.958, z], 0.01, C, "xy");
  }
  parts.push(box(0.334, 0.014, 0.262, 0, 0.754, 0.64, C));
}

/** 右のチェーンカバー、向かい合うペダル、かごの下の前照灯、荷台の下の赤い反射板 */
function draftDrive(parts: THREE.BufferGeometry[]) {
  const C = "#4d5155",
    A = "#747a7e",
    S = "#28292a";
  parts.push(rod([-0.095, 0.3, 0.02], [0.086, 0.3, 0.02], 0.034, A));
  parts.push(
    rod([-0.09, 0.317, -PARKED_FRONT], [-0.09, 0.32, 0.023], 0.019, C),
  );
  parts.push(rod([-0.095, 0.3, 0.02], [-0.102, 0.203, 0.129], 0.011, A));
  parts.push(rod([0.087, 0.3, 0.02], [0.104, 0.397, -0.089], 0.011, A));
  parts.push(box(0.085, 0.022, 0.076, -0.141, 0.203, 0.129, S));
  parts.push(box(0.085, 0.022, 0.076, 0.142, 0.397, -0.089, S));
  parts.push(box(0.09, 0.055, 0.065, 0, 0.705, 0.704, C));
  parts.push(box(0.072, 0.034, 0.007, 0, 0.705, 0.739, "#f1e5c6"));
  parts.push(box(0.08, 0.043, 0.038, 0, 0.753, -0.607, C));
  parts.push(box(0.064, 0.024, 0.007, 0, 0.753, -0.63, "#ab362d"));
}

/** 車体の管と泥よけ（インスタンスの色で塗る。白で作る） */
function parkedFrame(): THREE.BufferGeometry {
  const W = "#ffffff";
  const F = PARKED_FRONT;
  const bb: [number, number, number] = [0, 0.3, 0.02];
  const head: [number, number, number] = [0, 0.86, 0.4];
  const seat: [number, number, number] = [0, 0.82, -0.2];
  return merge([
    rod(head, bb, 0.022, W), // 低く下がる管（またぎやすい形）
    rod(seat, bb, 0.02, W),
    rod(bb, [0.05, 0.33, -F], 0.012, W),
    rod(bb, [-0.05, 0.33, -F], 0.012, W),
    rod(seat, [0.05, 0.33, -F], 0.011, W),
    rod(seat, [-0.05, 0.33, -F], 0.011, W),
    rod(head, [0.04, 0.33, F], 0.012, W),
    rod(head, [-0.04, 0.33, F], 0.012, W),
    draftFender(F, false),
    draftFender(-F, true),
  ]);
}
/** 車輪・サドル・ハンドル・網の前かご・ペダル・灯り・荷台・たたんだスタンド（色は決まった物。2026-12-06 Codex の Dot の試作、1,356 → 1,304 三角形） */
function parkedParts(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of [PARKED_FRONT, -PARKED_FRONT]) {
    const tire = new THREE.TorusGeometry(0.305, 0.025, 4, 16).toNonIndexed();
    tire.rotateY(Math.PI / 2);
    tire.translate(0, 0.33, z);
    parts.push(colored(tire, "#1c1d1f"));
    parts.push(draftRim(z));
    parts.push(box(0.122, 0.038, 0.038, 0, 0.33, z, "#747a7e"));
    bikeStrip(parts, [0, 0.048, z], [0, 0.612, z], 0.008, "#a9acb0", "yz");
    bikeStrip(
      parts,
      [0, 0.33, z - 0.282],
      [0, 0.33, z + 0.282],
      0.008,
      "#a9acb0",
      "yz",
    );
    for (const sign of [-1, 1])
      bikeStrip(
        parts,
        [0, 0.33 - 0.199, z - 0.199 * sign],
        [0, 0.33 + 0.199, z + 0.199 * sign],
        0.006,
        "#a9acb0",
        "yz",
      );
  }
  parts.push(rod([0, 0.82, -0.2], [0, 0.92, -0.23], 0.014, "#a9acb0"));
  parts.push(box(0.17, 0.06, 0.26, 0, 0.95, -0.24, "#2b2420"));
  // ハンドル（両端が後ろへ曲がる形を、斜めの棒で）
  parts.push(rod([0, 0.86, 0.4], [0, 1.0, 0.36], 0.013, "#a9acb0"));
  parts.push(rod([0.3, 1.0, 0.24], [0, 1.0, 0.36], 0.012, "#a9acb0"));
  parts.push(rod([-0.3, 1.0, 0.24], [0, 1.0, 0.36], 0.012, "#a9acb0"));
  parts.push(rod([0.3, 1.0, 0.24], [0.33, 1.0, 0.13], 0.016, "#2b2420"));
  parts.push(rod([-0.3, 1.0, 0.24], [-0.33, 1.0, 0.13], 0.016, "#2b2420"));
  draftBasket(parts);
  draftDrive(parts);
  // 荷台
  parts.push(box(0.16, 0.02, 0.4, 0, 0.78, -0.4, "#7f8388"));
  parts.push(
    rod([0.07, 0.78, -0.56], [0.06, 0.33, -PARKED_FRONT], 0.008, "#7f8388"),
  );
  parts.push(
    rod([-0.07, 0.78, -0.56], [-0.06, 0.33, -PARKED_FRONT], 0.008, "#7f8388"),
  );
  // ラックに前輪を差すので、スタンドは左のチェーンステーに沿ってたたむ
  parts.push(box(0.028, 0.021, 0.16, 0.084, 0.275, -0.38, "#64676a"));
  return merge(parts);
}

/** 自転車ラック（前輪を差す所が RACK_SLOTS 並ぶ）。+x が道に沿う向き、+z が建物の側、原点は差す所の並びの中ほどの地面 */
const RACK_SLOTS = 5;
const RACK_GAP = 0.62;
function rackShape(): THREE.BufferGeometry {
  const C = "#8c9196";
  const L = (RACK_SLOTS - 1) * RACK_GAP + 0.5;
  const parts = [
    // 地面の台の 2 本と、後ろの横の棒
    box(L, 0.05, 0.06, 0, 0.025, -0.05, C),
    box(L, 0.05, 0.06, 0, 0.025, 0.3, C),
    rod([-L / 2, 0.42, 0.3], [L / 2, 0.42, 0.3], 0.018, C),
  ];
  for (let i = 0; i < RACK_SLOTS; i++) {
    const x = (i - (RACK_SLOTS - 1) / 2) * RACK_GAP;
    // 前輪を挟む 2 本の弓（横から見て、前の地面から後ろの棒へ上がる）
    for (const sx of [-0.045, 0.045]) {
      parts.push(rod([x + sx, 0.05, -0.05], [x + sx, 0.36, 0.08], 0.01, C));
      parts.push(rod([x + sx, 0.36, 0.08], [x + sx, 0.42, 0.3], 0.01, C));
    }
  }
  return merge(parts);
}
/** 止めた自転車の色（種で選ぶ。町乗りの自転車に多い色） */
const PARKED_COLORS = ["#e9ebec", "#2b2f36", "#8a1f24", "#3c5f86", "#c9c2ae", "#4f6b48", "#b8b9bb"];

function chainTexture(kind: SignKind): THREE.CanvasTexture {
  const st = CHAIN_STYLE[kind];
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = st.edge;
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = st.bg;
  g.fillRect(12, 12, 488, 232);
  g.fillStyle = st.ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const [head, name] = SIGN_LINES[kind];
  const font = (n: number) => `bold ${n}px system-ui, "Hiragino Sans", "Yu Gothic UI", sans-serif`;
  g.font = font(64);
  g.fillText(head, 256, 74);
  let size = 96;
  g.font = font(size);
  while (size > 40 && g.measureText(name).width > 460) g.font = font((size -= 4));
  g.fillText(name, 256, 172);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class RestStopView {
  readonly group = new THREE.Group();
  private bodies: THREE.InstancedMesh;
  private faces: THREE.InstancedMesh;
  private frames: THREE.InstancedMesh;
  /** 自転車店の店先の自転車ラックと、止めた自転車（車体の管と、そのほかの部品） */
  private racks: THREE.InstancedMesh;
  private parkedFrames: THREE.InstancedMesh;
  private parkedParts: THREE.InstancedMesh;
  private boards = new Map<SignKind, THREE.InstancedMesh>();
  private banners = new Map<SignKind, THREE.InstancedMesh>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, "YXZ");
  private p = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private c = new THREE.Color();
  private key = "";
  readonly stats = { vending: 0, shops: 0, rings: 0 };
  /** 押して向かう円（配達の草案 30 章）: 縁の輪と、中の薄い円（押す判定にも使う） */
  private rings: THREE.InstancedMesh;
  private discs: THREE.InstancedMesh;
  private ringMat: THREE.MeshBasicMaterial;
  private ringIds: string[] = [];
  private raycaster = new THREE.Raycaster();

  constructor() {
    this.group.name = "rest-stops";
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 });
    const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
    const make = (g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string) => {
      const im = new THREE.InstancedMesh(g, m, n);
      im.count = 0;
      im.castShadow = true;
      im.receiveShadow = false;
      im.frustumCulled = false;
      im.name = name;
      this.group.add(im);
      return im;
    };
    this.bodies = make(vendingBody(), mat, VENDING, "vending-body");
    this.bodies.setColorAt(0, this.c.set("#ffffff"));
    this.faces = make(vendingFace(), lit, VENDING, "vending-face");
    this.faces.castShadow = false;
    this.frames = make(signFrame(), mat, SIGNS * 2, "rest-sign-frame");
    this.racks = make(rackShape(), mat, SIGNS, "bike-racks");
    this.parkedFrames = make(parkedFrame(), mat, SIGNS * RACK_SLOTS, "parked-bike-frames");
    this.parkedFrames.setColorAt(0, this.c.set("#ffffff"));
    this.parkedParts = make(parkedParts(), mat, SIGNS * RACK_SLOTS, "parked-bike-parts");
    // 円は道の上に重ねて描く（深さを書かず、少し手前へずらして道の面とちらつかないようにする）
    const ringGeo = new THREE.RingGeometry(RING_R * 0.78, RING_R, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const discGeo = new THREE.CircleGeometry(RING_R * 0.78, 32);
    discGeo.rotateX(-Math.PI / 2);
    const flat = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 };
    this.ringMat = new THREE.MeshBasicMaterial({ color: "#ffffff", opacity: 0.9, ...flat });
    this.rings = make(ringGeo, this.ringMat, RINGS, "rest-rings");
    this.discs = make(discGeo, new THREE.MeshBasicMaterial({ color: "#ffffff", opacity: 0.28, ...flat }), RINGS, "rest-discs");
    for (const im of [this.rings, this.discs]) {
      im.castShadow = false;
      im.renderOrder = 2;
      im.setColorAt(0, this.c.set("#ffffff"));
    }
    // 板は両面に同じ字（道のどちらから来ても読める）
    const board = boardFaces();
    for (const k of SIGN_KINDS) {
      const bm = new THREE.MeshBasicMaterial({ map: chainTexture(k) });
      const b = make(board, bm, SIGNS, `rest-board-${k}`);
      b.castShadow = false;
      this.boards.set(k, b);
      const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: CHAIN_STYLE[k].bg, side: THREE.DoubleSide });
      this.banners.set(k, make(banner(), fm, SIGNS * 2, `rest-banner-${k}`));
    }
  }

  /** 円を明滅させる（t は秒） */
  pulse(t: number) {
    this.ringMat.opacity = 0.65 + 0.3 * Math.sin(t * 4);
  }

  /** 画面の点（-1〜1 の正規化座標）の下にある円の所の識別子。無ければ null */
  pick(ndcX: number, ndcY: number, camera: THREE.Camera): string | null {
    if (!this.discs.count) return null;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const hit = this.raycaster.intersectObject(this.discs, false)[0];
    return hit?.instanceId !== undefined ? (this.ringIds[hit.instanceId] ?? null) : null;
  }

  setQuality(light: boolean) {
    for (const im of [this.bodies, this.frames, this.racks, this.parkedFrames, ...this.banners.values()]) im.castShadow = !light;
  }

  /** 置き場所に物（街路樹の幹など）があるか。WorldView が渡す。あれば道に沿って少しずらして置く */
  avoid: ((x: number, z: number) => boolean) | null = null;

  /** 自販機・置き看板を、ほかの物に重ならない所へ道に沿ってずらす（最大 1.6m。どこも空いていなければそのまま） */
  private clear(st: RestStop): RestStop {
    const a = this.avoid;
    if (!a || !a(st.x, st.z)) return st;
    const rx = -st.fz, rz = st.fx;
    for (const d of [0.8, -0.8, 1.6, -1.6]) if (!a(st.x + rx * d, st.z + rz * d)) return { ...st, x: st.x + rx * d, z: st.z + rz * d };
    return st;
  }

  /** 描く。stops は近い順でなくてよい（上限で落とす時は先の物を残す）。originX, originZ は描画の原点 */
  update(stops: readonly RestStop[], originX: number, originZ: number) {
    const key = `${originX},${originZ}|${stops.map((s) => s.id).join(",")}`;
    if (key === this.key) return;
    this.key = key;
    let nv = 0;
    let nf = 0;
    let nk = 0;
    let np = 0;
    const nb = new Map<SignKind, number>();
    const nn = new Map<SignKind, number>();
    for (const st0 of stops) {
      const st = this.clear(st0);
      // 表は道の側（建物と逆の向き）
      const yaw = Math.atan2(-st.fx, -st.fz);
      if (st.kind === "vending") {
        if (nv >= VENDING) continue;
        this.e.set(0, yaw, 0);
        this.q.setFromEuler(this.e);
        this.p.set(st.x - originX, st.y, st.z - originZ);
        this.m.compose(this.p, this.q, this.one);
        this.bodies.setMatrixAt(nv, this.m);
        const seed = Number(st.id.split(":")[1]) >>> 0;
        this.bodies.setColorAt(nv, this.c.set(VENDING_COLORS[(seed >>> 3) % VENDING_COLORS.length]));
        this.faces.setMatrixAt(nv, this.m);
        nv++;
        continue;
      }
      const k = st.kind;
      const i = nb.get(k) ?? 0;
      if (i >= SIGNS) continue;
      nb.set(k, i + 1);
      // 置き看板: 板は道に沿う向きの面（来る自転車から読める）。板の面の法線を道の向きにする
      this.e.set(0, yaw + Math.PI / 2, 0);
      this.q.setFromEuler(this.e);
      this.p.set(st.x - originX, st.y, st.z - originZ);
      this.m.compose(this.p, this.q, this.one);
      this.boards.get(k)!.setMatrixAt(i, this.m);
      this.frames.setMatrixAt(nf++, this.m);
      // 自転車店: 看板の横に自転車ラックと、止めた自転車 2〜4 台（配達の草案 40 章。台数・差す所・色は種で決める）
      if (k === "bike" && nk < SIGNS) {
        const f = bikeShopFront(st);
        const yawIn = Math.atan2(st.fx, st.fz);
        this.e.set(0, yawIn, 0);
        this.q.setFromEuler(this.e);
        this.p.set(f.rack.x - originX, st.y, f.rack.z - originZ);
        this.m.compose(this.p, this.q, this.one);
        this.racks.setMatrixAt(nk++, this.m);
        const seed = Number(st.id.split(":")[1]) >>> 0;
        const count = 2 + (seed % 3);
        let slot = (seed >>> 4) % RACK_SLOTS;
        for (let i = 0; i < count; i++) {
          const along = (slot - (RACK_SLOTS - 1) / 2) * RACK_GAP;
          // 前輪を差す所の手前に、建物へ向けて止める（向きは種で少しずらす）
          const back = PARKED_FRONT + 0.06;
          this.e.set(0, yawIn + (((seed >>> (9 + i * 3)) & 7) - 3.5) * 0.012, 0);
          this.q.setFromEuler(this.e);
          this.p.set(f.rack.x - f.ax * along - st.fx * back - originX, st.y, f.rack.z - f.az * along - st.fz * back - originZ);
          this.m.compose(this.p, this.q, this.one);
          this.parkedFrames.setMatrixAt(np, this.m);
          this.parkedFrames.setColorAt(np, this.c.set(PARKED_COLORS[(seed >>> (12 + i * 2)) % PARKED_COLORS.length]));
          this.parkedParts.setMatrixAt(np, this.m);
          np++;
          slot = (slot + 1 + ((seed >>> (6 + i)) & 1)) % RACK_SLOTS;
        }
      }
      // のぼり 2 本（看板の左右、建物寄り。チェーンの店だけ）
      if (k === "bike" || k === "car" || k === "garage" || k === "jobs") continue;
      const rx = -st.fz;
      const rz = st.fx;
      for (const side of [-1, 1]) {
        const j = nn.get(k) ?? 0;
        nn.set(k, j + 1);
        this.e.set(0, yaw + (side > 0 ? 0 : Math.PI), 0);
        this.q.setFromEuler(this.e);
        this.p.set(st.x + rx * side * 2.2 + st.fx * 0.3 - originX, st.y, st.z + rz * side * 2.2 + st.fz * 0.3 - originZ);
        this.m.compose(this.p, this.q, this.one);
        this.banners.get(k)!.setMatrixAt(j, this.m);
      }
    }
    const done = (im: THREE.InstancedMesh, n: number) => {
      im.count = n;
      im.visible = n > 0;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    };
    done(this.bodies, nv);
    done(this.faces, nv);
    done(this.frames, nf);
    done(this.racks, nk);
    done(this.parkedFrames, np);
    done(this.parkedParts, np);
    let shops = 0;
    for (const [k, b] of this.boards) {
      done(b, nb.get(k) ?? 0);
      shops += nb.get(k) ?? 0;
    }
    for (const [k, b] of this.banners) done(b, nn.get(k) ?? 0);
    // 押して向かう円（食べ物・飲み物の所だけ）
    let nr = 0;
    this.ringIds = [];
    for (const st of stops) {
      if (!isFood(st.kind) || nr >= RINGS) continue;
      const r = restRing(st);
      this.p.set(r.x - originX, st.y + 0.04, r.z - originZ);
      this.m.compose(this.p, this.q.identity(), this.one);
      this.rings.setMatrixAt(nr, this.m);
      this.discs.setMatrixAt(nr, this.m);
      const col = st.kind === "vending" ? "#4cc3ff" : "#ff9a3c";
      this.rings.setColorAt(nr, this.c.set(col));
      this.discs.setColorAt(nr, this.c.set(col));
      this.ringIds.push(st.id);
      nr++;
    }
    done(this.rings, nr);
    done(this.discs, nr);
    this.stats.rings = nr;
    this.stats.vending = nv;
    this.stats.shops = shops;
  }
}
