// 店の中（自転車・車を店で買う草案 4 章・S3、2026-12-05）。自転車店と整備工場の部屋を 1 つずつ、箱と板で組む（外部の素材は使わない）。
// 外の町とは別の場面（scene）にして、入っている間だけ描く（その間は町を描かない）。店ごとには作らず、この 2 部屋を使い回す。
// 札（品書き）は画面の右に出るので、見たい品が左の空いている所に来るよう視点をずらす。店の人の頭の画面の位置を返す（吹き出しは game.ts）。
// 自転車は走る時と同じ形（road-bike.ts）、車は交通・自分の車と同じ形（player-car.ts・vehicle-shapes.ts）を使う。

import * as THREE from "three";
import type { BikeId, PartId } from "../shared/bike-shop.ts";
import type { DriveKind } from "../shared/economy.ts";
import { type BikeFrame, type BikeOutfit, DEFAULT_OUTFIT, type RimDepth } from "../shared/outfit.ts";
import type { VehicleType } from "../sim/traffic/vehicle-types.ts";
import { PaletteMaterial } from "./cyclist/palette.ts";
import { RoadBike } from "./cyclist/road-bike.ts";
import { PlayerCar } from "./player-car.ts";
import { vehicleGeometry } from "./traffic/vehicle-shapes.ts";

export type ShopRoomKind = "bike" | "garage";
/** 視点を寄せる所 */
export type ShopSpot = "door" | "counter" | "bikes" | "parts" | "lift" | "cars" | `bike:${BikeId}` | `part:${PartId}` | `car:${DriveKind}`;

export interface BikeRoomSetup {
  /** カウンターの前に立てる、乗っている自転車（形と色） */
  ride: BikeOutfit;
}
export interface GarageRoomSetup {
  /** リフトに載せる車（自分の車で来た時）。null は客の車 */
  lift: { kind: DriveKind; color: string } | null;
  /** 売っている中古車（札に並んでいる物） */
  sale: readonly DriveKind[];
}

/** 視点の決め方: 見る物の中心、そこから目への向き、収めたい幅 (m) */
interface SpotView {
  at: THREE.Vector3;
  dir: THREE.Vector3;
  w: number;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const FOV = 58;
/** 部屋の中の目の置ける範囲（壁から 0.3m 内側） */
const ROOM_BOUNDS: Record<ShopRoomKind, { x0: number; x1: number; z0: number; z1: number; y1: number }> = {
  bike: { x0: -4.7, x1: 4.7, z0: -3.7, z1: 3.7, y1: 2.9 },
  garage: { x0: -7.7, x1: 7.7, z0: -5.7, z1: 5.7, y1: 4.2 },
};

// ---- 頂点色の箱を 1 つの形にまとめる（部屋の動かない物）----

class Parts {
  private list: THREE.BufferGeometry[] = [];
  /** 箱。色は頂点の色 */
  box(sx: number, sy: number, sz: number, x: number, y: number, z: number, color: string) {
    this.add(new THREE.BoxGeometry(sx, sy, sz), color, x, y, z);
  }
  /** 形を置く（回す・縮める物は先に済ませて渡す） */
  add(g: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0) {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    n.translate(x, y, z);
    const c = new THREE.Color(color);
    const count = n.getAttribute("position").count;
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) col.set([c.r, c.g, c.b], i * 3);
    n.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    if (n.getAttribute("uv")) n.deleteAttribute("uv");
    this.list.push(n);
  }
  get count() {
    return this.list.length;
  }
  /** まとめた形。部品は捨てる */
  build(): THREE.BufferGeometry {
    let n = 0;
    for (const p of this.list) n += p.getAttribute("position").count;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    let o = 0;
    for (const p of this.list) {
      const c = p.getAttribute("position").count;
      pos.set(p.getAttribute("position").array as Float32Array, o * 3);
      nor.set(p.getAttribute("normal").array as Float32Array, o * 3);
      col.set(p.getAttribute("color").array as Float32Array, o * 3);
      o += c;
      p.dispose();
    }
    this.list = [];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** 寝かせた筒（車輪・タイヤ・ドラム缶）。axis: 筒の軸の向き */
function cylinder(r: number, len: number, axis: "x" | "y" | "z", seg = 20, r2 = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r2, r, len, seg);
  if (axis === "x") g.rotateZ(Math.PI / 2);
  if (axis === "z") g.rotateX(Math.PI / 2);
  return g;
}

/** 壁に掛けたホイール（壁は x の負の側、輪は yz の面）。depth はリムの高さ (m) */
function wheel(p: Parts, x: number, y: number, z: number, depth: number, rim: string) {
  const tire = new THREE.TorusGeometry(0.325, 0.014, 8, 40);
  tire.rotateY(Math.PI / 2);
  p.add(tire, "#1c1e20", x, y, z);
  const rimG = new THREE.TorusGeometry(0.31 - depth / 2, depth / 2, 6, 40);
  rimG.scale(1, 1, 0.35);
  rimG.rotateY(Math.PI / 2);
  p.add(rimG, rim, x, y, z);
  p.add(cylinder(0.03, 0.1, "x", 10), "#b9bcbf", x, y, z);
  // スポーク（深いリムは少なく）
  const spokes = depth > 0.05 ? 8 : 12;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const s = new THREE.BoxGeometry(0.004, 0.3 - depth, 0.004);
    s.translate(0, (0.3 - depth) / 2, 0);
    s.rotateX(a);
    p.add(s, "#9ea2a6", x, y, z);
  }
  // 掛ける釘
  p.box(0.12, 0.02, 0.02, x - 0.04, y + 0.33, z, "#6b6f73");
}

/** 棚のヘルメット（前は +x）。aero は後ろへ伸びた形 */
function helmet(p: Parts, x: number, y: number, z: number, aero: boolean, color: string) {
  const g = new THREE.SphereGeometry(0.14, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  if (aero) {
    g.scale(1, 0.9, 1.45);
    g.translate(0, 0, -0.05);
  } else g.scale(1.05, 0.95, 1.2);
  // 前（+z で作ったもの）を +x へ
  g.rotateY(Math.PI / 2);
  p.add(g, color, x, y, z);
  // 通気孔の筋（ふつうの形だけ）
  if (!aero) for (const dz of [-0.05, 0, 0.05]) p.box(0.22, 0.012, 0.016, x, y + 0.125, z + dz, "#2a2d30");
}

/** 立てた値札（支柱と札）。stripe は札の上の帯の色 */
function priceTag(p: Parts, x: number, z: number, stripe: string, h = 0.72) {
  p.box(0.03, h, 0.03, x, h / 2, z, "#4a4d50");
  p.box(0.36, 0.02, 0.36, x, 0.01, z, "#4a4d50");
  p.box(0.34, 0.22, 0.02, x, h + 0.08, z, "#f6f4ee");
  p.box(0.34, 0.05, 0.022, x, h + 0.165, z, stripe);
}

/** 角を -π〜π に */
function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// ---- 店の人（箱を組んだ人形。歩く人と同じ大きさ）----

class Clerk {
  readonly group = new THREE.Group();
  readonly head = new THREE.Group();
  private yaw = 0;
  private sayT = 0;
  constructor(coat: string, apron: string, hat: string | null) {
    const body = new Parts();
    body.box(0.4, 0.62, 0.24, 0, 1.2, 0, coat);
    body.box(0.1, 0.56, 0.12, 0.25, 1.2, 0.01, coat);
    body.box(0.1, 0.56, 0.12, -0.25, 1.2, 0.01, coat);
    body.box(0.08, 0.08, 0.08, 0.25, 0.88, 0.02, "#d9b49a");
    body.box(0.08, 0.08, 0.08, -0.25, 0.88, 0.02, "#d9b49a");
    body.box(0.42, 0.7, 0.03, 0, 1.05, 0.13, apron);
    body.box(0.15, 0.82, 0.16, 0.1, 0.45, 0, "#2c3240");
    body.box(0.15, 0.82, 0.16, -0.1, 0.45, 0, "#2c3240");
    body.box(0.15, 0.08, 0.26, 0.1, 0.04, 0.04, "#2a2522");
    body.box(0.15, 0.08, 0.26, -0.1, 0.04, 0.04, "#2a2522");
    body.box(0.16, 0.08, 0.16, 0, 1.53, 0, "#d9b49a");
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
    });
    this.group.add(new THREE.Mesh(body.build(), mat));
    const h = new Parts();
    h.box(0.2, 0.22, 0.21, 0, 0.1, 0.01, "#d9b49a");
    h.box(0.22, 0.09, 0.23, 0, 0.23, -0.005, "#2a211b");
    h.box(0.22, 0.14, 0.06, 0, 0.15, -0.1, "#2a211b");
    // 目
    h.box(0.03, 0.03, 0.01, 0.05, 0.12, 0.12, "#1a1a1a");
    h.box(0.03, 0.03, 0.01, -0.05, 0.12, 0.12, "#1a1a1a");
    if (hat) {
      h.box(0.24, 0.07, 0.25, 0, 0.27, 0, hat);
      h.box(0.22, 0.02, 0.12, 0, 0.24, 0.17, hat);
    }
    this.head.add(new THREE.Mesh(h.build(), mat));
    this.head.position.set(0, 1.58, 0);
    this.group.add(this.head);
  }
  /** 一言を言う間、頷く */
  say(seconds: number) {
    this.sayT = seconds;
  }
  /** 立つ所と、ふだん向いている向き */
  place(x: number, z: number, yaw: number) {
    this.group.position.set(x, 0, z);
    this.base = this.yaw = yaw;
  }
  private base = 0;
  /** 目の方を向く（体は 30 度まで、残りは頭で）。t は秒 */
  update(dt: number, t: number, eye: THREE.Vector3) {
    const p = this.group.position;
    const want = Math.atan2(eye.x - p.x, eye.z - p.z);
    const body = this.base + Math.max(-0.5, Math.min(0.5, wrap(want - this.base)));
    this.yaw += wrap(body - this.yaw) * (1 - Math.exp(-dt * 1.5));
    this.group.rotation.y = this.yaw;
    const hd = Math.max(-1, Math.min(1, wrap(want - this.yaw)));
    this.head.rotation.y += (hd - this.head.rotation.y) * (1 - Math.exp(-dt * 4));
    this.sayT = Math.max(0, this.sayT - dt);
    this.head.rotation.x = this.sayT > 0 ? Math.max(0, Math.sin(t * 7)) * 0.16 : 0;
    // 息
    this.group.scale.y = 1 + Math.sin(t * 1.6) * 0.006;
  }
  /** 頭の上の、世界での位置（吹き出しを出す所） */
  top(out: THREE.Vector3) {
    return out.set(0, 0.42, 0).applyMatrix4(this.head.matrixWorld);
  }
}

// ---- 飾る自転車の色（型ごとに決める）----

const DISPLAY: Record<
  BikeId,
  {
    frame: BikeFrame;
    frameColor: string;
    accentColor: string;
    wheels: RimDepth;
    tireWall: "black" | "tan";
  }
> = {
  light: {
    frame: "climb",
    frameColor: "#e9e7e0",
    accentColor: "#16191c",
    wheels: "mid",
    tireWall: "black",
  },
  chromoly: {
    frame: "steel",
    frameColor: "#2f5d8a",
    accentColor: "#d8d2c0",
    wheels: "low",
    tireWall: "tan",
  },
  aero: {
    frame: "aero",
    frameColor: "#16191c",
    accentColor: "#d23a2a",
    wheels: "deep",
    tireWall: "black",
  },
  ebike: {
    frame: "ebike",
    frameColor: "#2f6b4f",
    accentColor: "#f0b429",
    wheels: "mid",
    tireWall: "black",
  },
};
/** 床に並べる順と x の位置 */
const BIKE_ROW: readonly BikeId[] = ["light", "chromoly", "aero", "ebike"];
const BIKE_X = [-2.9, -0.97, 0.97, 2.9];
const BIKE_Z = -2.75;
/** 乗ってきた自転車を立てる所（カウンターの前） */
const STAND = { x: 3.15, z: 0.9 };

function bikeOutfit(b: Partial<BikeOutfit>): BikeOutfit {
  return {
    ...DEFAULT_OUTFIT.bike,
    rimColor: "#16191c",
    tapeColor: "#16191c",
    saddleColor: "#16191c",
    ...b,
  };
}

/** 道路の上の自転車の形と、その色の材質 */
class ShownBike {
  readonly material = new PaletteMaterial();
  readonly bike = new RoadBike(this.material);
  set(b: BikeOutfit, lod: "high" | "low") {
    this.material.apply({ ...DEFAULT_OUTFIT, bike: b });
    this.bike.build(b, lod);
  }
}

/** 並べる中古車の場所（x、前は +z） */
const CAR_SLOT: Record<DriveKind, { x: number; z: number }> = {
  kei: { x: 2.4, z: -1.6 },
  van: { x: 4.6, z: -1.6 },
  truck: { x: 6.85, z: -2.6 },
};
/** 売っていない時に、その場所に置く交通の車（中古車の店らしく並べておく） */
const FILLER: Record<DriveKind, { type: VehicleType; color: string }> = {
  kei: { type: "sedan", color: "#5d6b78" },
  van: { type: "minivan", color: "#7a2c2c" },
  truck: { type: "keiTruck", color: "#eceeea" },
};
const SALE_COLOR: Record<DriveKind, string> = {
  kei: "#d9d2bd",
  van: "#f0f0ec",
  truck: "#3a6ea8",
};
const LIFT = { x: -3.2, z: -1.6, up: 1.55 };

export class ShopInterior {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 80);
  private rooms: Record<ShopRoomKind, THREE.Group> = {
    bike: new THREE.Group(),
    garage: new THREE.Group(),
  };
  private kind: ShopRoomKind = "bike";
  private spot: ShopSpot = "door";
  private eye = new THREE.Vector3();
  private target = new THREE.Vector3();
  private built = { bike: false, garage: false };
  // 自転車店
  private stand = new ShownBike();
  private standSet = false;
  private shown: ShownBike[] = [];
  private bikeClerk = new Clerk("#2f6b4a", "#1f2a26", null);
  // 整備工場
  private garageClerk = new Clerk("#2d4f7a", "#2d4f7a", "#2d4f7a");
  private liftCar = new PlayerCar();
  private liftArms = new THREE.Group();
  private customer = new THREE.Group();
  private sale: Partial<Record<DriveKind, PlayerCar>> = {};
  private fillers: Partial<Record<DriveKind, THREE.Group>> = {};
  private tags: Partial<Record<DriveKind, THREE.Object3D>> = {};
  private saleKinds: DriveKind[] = [];
  private tmp = new THREE.Vector3();
  private t = 0;
  /** 画面の左から札の手前までの割合（なめらかに追う） */
  private share = 0;

  constructor() {
    this.scene.name = "shop-interior";
    this.scene.add(this.rooms.bike, this.rooms.garage);
  }

  /** 店に入った: 部屋を選び（初めてなら組み）、出入り口から部屋を見渡し、少し経ってから next へ寄る */
  enter(kind: ShopRoomKind, next: ShopSpot) {
    this.kind = kind;
    if (!this.built[kind]) {
      if (kind === "bike") this.buildBikeRoom();
      else this.buildGarage();
      this.built[kind] = true;
    }
    this.rooms.bike.visible = kind === "bike";
    this.rooms.garage.visible = kind === "garage";
    this.spot = "door";
    this.next = { spot: next, t: this.t + 1.1 };
    this.jump = true;
  }
  private jump = false;
  private next: { spot: ShopSpot; t: number } | null = null;

  get room() {
    return this.kind;
  }

  /** 視点を寄せる所 */
  focus(spot: ShopSpot) {
    // 入ってすぐ（見渡している間）は、寄る先だけ替える
    if (this.next) this.next.spot = spot;
    else this.spot = spot;
  }

  /** 視点が寄る先に着いたか（確かめのスクリプト用） */
  get arrived() {
    return !this.next && this.want !== null && this.eye.distanceTo(this.want.eye) < 0.03 && this.target.distanceTo(this.want.target) < 0.03;
  }
  private want: { eye: THREE.Vector3; target: THREE.Vector3 } | null = null;

  get focused() {
    return this.next?.spot ?? this.spot;
  }

  /** カウンターの前に立てる自転車（乗っている自転車）を替える */
  setBike(s: BikeRoomSetup) {
    this.standSet = true;
    this.stand.set(s.ride, "high");
  }

  /** 整備工場のリフトの車と、並べる中古車を替える */
  setGarage(s: GarageRoomSetup) {
    const lift = s.lift;
    // 2 トンはリフトに載らないので、リフトを下げた所の床に置く
    const up = lift && lift.kind !== "truck" ? LIFT.up : 0;
    this.liftCar.set(lift?.kind ?? null, lift?.color ?? "#ffffff");
    this.liftCar.update(LIFT.x, up, LIFT.z, 0, 1, 0);
    this.customer.visible = !lift;
    this.saleKinds = [...s.sale];
    this.liftArms.position.y = lift?.kind === "truck" ? -LIFT.up + 0.12 : 0;
    for (const k of ["kei", "van", "truck"] as const) {
      const on = s.sale.includes(k);
      // 位置は車を決めた後に入れる（PlayerCar は車が無い間は位置を入れない）
      this.sale[k]?.set(on ? k : null, SALE_COLOR[k]);
      this.sale[k]?.update(CAR_SLOT[k].x, 0, CAR_SLOT[k].z, 0, 1, 0);
      if (this.fillers[k]) this.fillers[k]!.visible = !on;
      if (this.tags[k]) this.tags[k]!.visible = on;
    }
  }

  /**
   * 描く。aspect は画面の縦横比、free は画面の左から札の手前までの割合（札が無ければ 1）。
   * 町を描く時の露出を、店の中の明るさに替える（町の描画は毎回露出を入れ直すので戻さない）
   */
  render(renderer: THREE.WebGLRenderer, aspect: number, free: number, dt: number) {
    this.t += dt;
    const cam = this.camera;
    // 札の手前の空いている所の中ほどを、絵の消える点にする（レンズをずらす。横を向くと左の端の物が引き伸ばされて外れた）
    const share = Math.max(0.35, Math.min(1, free));
    this.share += (share - this.share) * (this.share ? 1 - Math.exp(-dt * 6) : 1);
    if (Math.abs(cam.aspect - aspect * (2 - this.share)) > 1e-4) {
      cam.aspect = aspect * (2 - this.share);
      cam.setViewOffset(aspect * (2 - this.share), 1, aspect * (1 - this.share), 0, aspect, 1);
    }
    if (this.next && this.t >= this.next.t) {
      this.spot = this.next.spot;
      this.next = null;
    }
    const want = (this.want = this.view(this.spot, aspect, this.share));
    if (this.jump) {
      // 出入り口の所から、少し低く見て入る
      this.eye.copy(want.eye);
      this.target.copy(want.target).add(this.tmp.set(0, -0.4, 0));
      this.jump = false;
    }
    const k = 1 - Math.exp(-dt * 2.6);
    this.eye.lerp(want.eye, k);
    this.target.lerp(want.target, k);
    // 立っている人の目の小さな揺れ
    cam.position.set(this.eye.x + Math.sin(this.t * 0.37) * 0.03, this.eye.y + Math.sin(this.t * 0.53) * 0.015, this.eye.z);
    cam.lookAt(this.target);
    const clerk = this.kind === "bike" ? this.bikeClerk : this.garageClerk;
    clerk.update(dt, this.t, cam.position);
    renderer.toneMappingExposure = 1;
    renderer.render(this.scene, cam);
  }

  /** 店の人が一言を言う（頷く） */
  say(seconds: number) {
    (this.kind === "bike" ? this.bikeClerk : this.garageClerk).say(seconds);
  }

  /** 店の人の頭の上の、画面の位置（0〜1、左上が 0）。見えなければ null */
  clerkOnScreen(): { x: number; y: number } | null {
    const clerk = this.kind === "bike" ? this.bikeClerk : this.garageClerk;
    clerk.group.updateMatrixWorld();
    const p = clerk.top(this.tmp).project(this.camera);
    if (p.z > 1 || p.x < -1.05 || p.x > 1.05 || p.y < -1 || p.y > 1.1) return null;
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }

  /** 視点の目と見る点。見る物の幅が、札の手前の空いている所に収まる距離から見る */
  private view(spot: ShopSpot, aspect: number, share: number) {
    const s = this.spotView(spot);
    const tanV = Math.tan(((FOV / 2) * Math.PI) / 180);
    const dist = Math.max(s.w / 2 / (tanV * aspect * share), (s.w * 0.5) / 2 / tanV, 0.9);
    const eye = s.at.clone().addScaledVector(s.dir.clone().normalize(), dist);
    const b = ROOM_BOUNDS[this.kind];
    eye.x = Math.max(b.x0, Math.min(b.x1, eye.x));
    eye.z = Math.max(b.z0, Math.min(b.z1, eye.z));
    eye.y = Math.max(0.6, Math.min(b.y1, eye.y));
    return { eye, target: s.at.clone() };
  }

  private spotView(spot: ShopSpot): SpotView {
    if (this.kind === "bike") {
      if (spot.startsWith("bike:")) {
        const i = BIKE_ROW.indexOf(spot.slice(5) as BikeId);
        return {
          at: v(BIKE_X[Math.max(0, i)], 0.62, BIKE_Z),
          dir: v(-0.2, 0.28, 1),
          w: 2.4,
        };
      }
      if (spot === "part:aeroHelmet") return { at: v(-4.7, 1.32, -0.85), dir: v(1, 0.25, 0.15), w: 1.5 };
      if (spot === "part:aeroWheels") return { at: v(-4.85, 1.6, 0.85), dir: v(1, 0.1, 0.2), w: 3.2 };
      if (spot === "part:lightWheels") return { at: v(-4.85, 1.1, 0.85), dir: v(1, 0.3, 0.2), w: 3.2 };
      if (spot === "parts") return { at: v(-4.8, 1.3, 0), dir: v(1, 0.15, 0.3), w: 4.6 };
      if (spot === "bikes") return { at: v(0, 0.75, BIKE_Z), dir: v(0, 0.22, 1), w: 8.6 };
      if (spot === "counter") return { at: v(3.6, 0.95, 0.9), dir: v(-1, 0.32, 0.5), w: 3.4 };
      return { at: v(0.2, 1.0, -1.6), dir: v(0, 0.12, 1), w: 9.5 };
    }
    if (spot.startsWith("car:")) {
      const k = spot.slice(4) as DriveKind;
      const c = CAR_SLOT[k] ?? CAR_SLOT.kei;
      return { at: v(c.x, 0.9, c.z + (k === "truck" ? 2.2 : 1.2)), dir: v(-0.4, 0.35, 1), w: k === "truck" ? 4.4 : 3.6 };
    }
    if (spot === "cars") {
      // 売っている車を真ん中に（無ければ並び全体）
      const xs = (this.saleKinds.length ? this.saleKinds : (["kei", "van", "truck"] as const)).map((k) => CAR_SLOT[k].x);
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs);
      return { at: v((x0 + x1) / 2, 0.9, -0.4), dir: v(-0.3, 0.35, 1), w: Math.max(5.6, x1 - x0 + 3.6) };
    }
    if (spot === "lift") return { at: v(LIFT.x - 0.4, 1.3, LIFT.z), dir: v(0.35, 0.32, 1), w: 7.2 };
    return { at: v(-0.5, 1.4, -1.8), dir: v(0.1, 0.12, 1), w: 12 };
  }

  // ---- 自転車店（幅 10m・奥行き 8m・高さ 3.2m。出入り口は +z、奥の壁は -z）----

  private buildBikeRoom() {
    const g = this.rooms.bike;
    const p = new Parts();
    const glow = new Parts();
    // 床・壁・天井
    p.box(10.2, 0.1, 8.2, 0, -0.05, 0, "#9a8668");
    for (let i = 0; i < 12; i++) p.box(10.2, 0.004, 0.012, 0, 0.002, -4 + (i + 0.5) * (8 / 12), "#857358");
    p.box(9.2, 0.015, 1.5, 0, 0.008, BIKE_Z, "#34383c");
    p.box(10.2, 3.3, 0.1, 0, 1.6, -4.05, "#ebe7dd");
    p.box(0.1, 3.3, 8.2, -5.05, 1.6, 0, "#e2ddd0");
    p.box(0.1, 3.3, 8.2, 5.05, 1.6, 0, "#ebe7dd");
    p.box(10.2, 0.1, 8.2, 0, 3.25, 0, "#f4f2ec");
    // 腰の高さの板と、奥の壁の店の色の帯
    p.box(10, 0.12, 0.02, 0, 0.06, -3.99, "#3b3f43");
    p.box(0.02, 0.12, 8, -4.99, 0.06, 0, "#3b3f43");
    p.box(0.02, 0.12, 8, 4.99, 0.06, 0, "#3b3f43");
    p.box(10, 0.36, 0.02, 0, 2.78, -3.98, "#2f7a4a");
    // 表（ガラスの戸と窓、+z）
    p.box(10.2, 0.45, 0.12, 0, 0.22, 4.05, "#3b3f43");
    p.box(10.2, 0.55, 0.12, 0, 2.97, 4.05, "#3b3f43");
    for (const x of [-5, -3, -1, 1, 3, 5]) p.box(0.08, 2.3, 0.12, x, 1.6, 4.05, "#3b3f43");
    glow.box(10, 2.25, 0.02, 0, 1.57, 4.1, "#d7e6ee");
    // 天井の明かり
    for (const x of [-2.6, 0, 2.6]) for (const z of [-2.2, 0.6]) glow.box(1.4, 0.03, 0.32, x, 3.19, z, "#fff8e6");
    // 奥の壁の掛け台（自転車 2 台を掛ける）
    p.box(8.4, 0.06, 0.08, 0, 2.05, -3.94, "#55595d");
    for (const x of [-2.2, 2.2]) for (const dx of [-0.42, 0.42]) p.box(0.04, 0.04, 0.3, x + dx, 2.0, -3.8, "#6b6f73");
    // 床の自転車の前の値札
    for (let i = 0; i < BIKE_ROW.length; i++) {
      const d = DISPLAY[BIKE_ROW[i]];
      priceTag(p, BIKE_X[i] + 0.62, BIKE_Z + 0.75, d.frame === "ebike" ? "#f0b429" : d.frameColor === "#e9e7e0" ? "#9aa0a6" : d.frameColor);
      // 前輪を立てる台
      p.box(0.14, 0.1, 0.3, BIKE_X[i] + 0.58, 0.05, BIKE_Z, "#4a4d50");
    }
    // 左の壁: 有孔ボード、ヘルメットの棚、ホイール
    p.box(0.03, 1.9, 3.6, -4.98, 1.45, 0, "#c7ae84");
    for (let i = 0; i < 9; i++) for (let j = 0; j < 22; j++) if ((i + j) % 2 === 0) p.box(0.005, 0.018, 0.018, -4.963, 0.6 + i * 0.2, -1.7 + j * 0.16, "#8a744f");
    const helmets: [boolean, string][][] = [
      [
        [false, "#e9e7e0"],
        [false, "#d23a2a"],
        [false, "#16191c"],
      ],
      [
        [true, "#16191c"],
        [true, "#e9e7e0"],
        [true, "#2f5d8a"],
      ],
      [
        [false, "#f0b429"],
        [false, "#2f6b4f"],
        [false, "#9aa0a6"],
      ],
    ];
    for (let r = 0; r < 3; r++) {
      const y = 0.78 + r * 0.46;
      p.box(0.42, 0.035, 1.42, -4.76, y, -0.85, "#7a6a55");
      for (let c = 0; c < 3; c++) helmet(p, -4.74, y + 0.02, -1.3 + c * 0.45, helmets[r][c][0], helmets[r][c][1]);
    }
    wheel(p, -4.88, 1.75, 0.5, 0.06, "#16191c");
    wheel(p, -4.88, 1.75, 1.25, 0.06, "#16191c");
    wheel(p, -4.88, 0.95, 0.5, 0.022, "#9ea2a6");
    wheel(p, -4.88, 0.95, 1.25, 0.022, "#16191c");
    // 右: カウンター、レジ、後ろの棚の箱
    p.box(0.75, 1.0, 2.8, 3.95, 0.5, 0.9, "#5b4a3a");
    p.box(0.85, 0.05, 2.9, 3.95, 1.02, 0.9, "#2a2c2e");
    p.box(0.32, 0.22, 0.3, 3.95, 1.16, 0.2, "#2d3033");
    p.box(0.3, 0.14, 0.02, 3.86, 1.3, 0.2, "#3a4a52");
    for (let r = 0; r < 3; r++) {
      p.box(0.42, 0.03, 3.2, 4.78, 1.1 + r * 0.5, 0.9, "#7a6a55");
      for (let c = 0; c < 6; c++) {
        const cols = ["#c94f2c", "#2f5d8a", "#e0c25a", "#3b3f43", "#6a8f5a", "#d8d2c0"];
        p.box(0.3, 0.26 - (c % 2) * 0.06, 0.38, 4.78, 1.1 + r * 0.5 + 0.15 - (c % 2) * 0.03, -0.45 + c * 0.53, cols[(c + r * 2) % cols.length]);
      }
    }
    // カウンターの前の、乗ってきた自転車を立てる台（前輪を挟む）
    p.box(0.16, 0.1, 0.3, STAND.x, 0.05, STAND.z + 0.58, "#4a4d50");
    // 床の空気入れと箱
    p.add(cylinder(0.035, 0.7, "y", 10), "#d23a2a", 1.5, 0.35, 2.3);
    p.box(0.24, 0.03, 0.1, 1.5, 0.02, 2.3, "#2a2c2e");
    p.box(0.6, 0.45, 0.5, -4.3, 0.23, 3.2, "#b89a6a");
    p.box(0.5, 0.35, 0.45, -4.3, 0.63, 3.2, "#c7ab7b");
    p.box(1.0, 0.01, 0.6, 0, 0.006, 3.4, "#2f7a4a");
    const roomMesh = new THREE.Mesh(
      p.build(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.02,
      }),
    );
    roomMesh.name = "bike-room";
    const glowMesh = new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    g.add(roomMesh, glowMesh);
    // 並べた自転車（床の 4 台は型ごと、掛けた 2 台は色違い）
    BIKE_ROW.forEach((id, i) => {
      const d = DISPLAY[id];
      const b = new ShownBike();
      b.set(bikeOutfit(d), "high");
      // 前を +x へ（駆動の側が出入り口を向く）
      b.bike.group.rotation.y = Math.PI / 2;
      b.bike.group.position.set(BIKE_X[i] - 0.09, 0, BIKE_Z);
      g.add(b.bike.group);
      this.shown.push(b);
    });
    const hung: [BikeId, string, string][] = [
      ["light", "#f0b429", "#16191c"],
      ["chromoly", "#8a3a2a", "#e9e7e0"],
    ];
    hung.forEach(([id, frameColor, accentColor], i) => {
      const b = new ShownBike();
      b.set(bikeOutfit({ ...DISPLAY[id], frameColor, accentColor }), "low");
      b.bike.group.rotation.y = Math.PI / 2;
      b.bike.group.position.set(i ? 2.2 : -2.2, 1.12, -3.72);
      g.add(b.bike.group);
      this.shown.push(b);
    });
    // 修理台の自転車（setBike で形と色を替える）
    // 前を +z へ（駆動の側が部屋の中を向く）
    this.stand.bike.group.position.set(STAND.x, 0, STAND.z - 0.09);
    if (!this.standSet) this.stand.set(bikeOutfit({}), "high");
    g.add(this.stand.bike.group);
    // 店の人はカウンターの後ろ
    this.bikeClerk.place(4.55, 1.0, -Math.PI / 2);
    g.add(this.bikeClerk.group);
    this.lights(g, "#fff6e4", 1.0);
  }

  // ---- 整備工場（幅 16m・奥行き 12m・高さ 4.6m。表の大きな口は +z の左寄り）----

  private buildGarage() {
    const g = this.rooms.garage;
    const p = new Parts();
    const glow = new Parts();
    p.box(16.2, 0.1, 12.2, 0, -0.05, 0, "#8f918d");
    // 床の線（作業の所と並べる所）
    p.box(0.1, 0.005, 6, LIFT.x - 1.9, 0.003, LIFT.z, "#e0b030");
    p.box(0.1, 0.005, 6, LIFT.x + 1.9, 0.003, LIFT.z, "#e0b030");
    for (const x of [1.3, 3.5, 5.7, 8.0]) p.box(0.1, 0.005, 6.6, x, 0.003, 0.6, "#e8e8e2");
    // 壁（腰の高さまで濃い色）
    p.box(16.2, 4.7, 0.1, 0, 2.35, -6.05, "#d3d6d0");
    p.box(0.1, 4.7, 12.2, -8.05, 2.35, 0, "#d3d6d0");
    p.box(0.1, 4.7, 12.2, 8.05, 2.35, 0, "#d3d6d0");
    p.box(16, 1.2, 0.02, 0, 0.6, -5.99, "#56677a");
    p.box(0.02, 1.2, 12, -7.99, 0.6, 0, "#56677a");
    p.box(0.02, 1.2, 12, 7.99, 0.6, 0, "#56677a");
    p.box(16.2, 0.1, 12.2, 0, 4.65, 0, "#c9ccc8");
    // 梁
    for (const z of [-3.5, 0, 3.5]) p.box(16, 0.3, 0.2, 0, 4.45, z, "#6b7178");
    // 表: 口（x -6〜2、高さ 3.6）と、その上に巻き上げたシャッター
    p.box(2.1, 4.7, 0.2, -7.0, 2.35, 6.05, "#d3d6d0");
    p.box(6.0, 4.7, 0.2, 5.0, 2.35, 6.05, "#d3d6d0");
    p.box(8.0, 1.0, 0.2, -2, 4.1, 6.05, "#d3d6d0");
    p.box(8.0, 0.45, 0.45, -2, 3.4, 5.85, "#9aa0a6");
    glow.box(8.0, 3.6, 0.02, -2, 1.8, 6.4, "#e3edf2");
    p.box(8.0, 0.1, 1.0, -2, -0.04, 6.6, "#a8aaa6");
    // 右の壁の窓（並べた車の後ろ）
    glow.box(0.02, 1.2, 4.5, 7.98, 2.6, 0.5, "#e3edf2");
    // 天井の明かり（長い管）
    for (const x of [-4.5, 0, 4.5]) for (const z of [-3.5, 0, 3.5]) glow.box(1.8, 0.05, 0.12, x, 4.28, z, "#fbfbf4");
    // リフト（2 本の柱と腕）
    for (const dx of [-1.55, 1.55]) {
      p.box(0.32, 3.4, 0.32, LIFT.x + dx, 1.7, LIFT.z, "#2f5d8a");
      p.box(0.5, 0.04, 0.5, LIFT.x + dx, 0.02, LIFT.z, "#2a2c2e");
    }
    p.box(3.4, 0.2, 0.22, LIFT.x, 3.5, LIFT.z, "#2f5d8a");
    const arms = new Parts();
    for (const dz of [-0.95, 0.95]) arms.box(3.0, 0.08, 0.14, LIFT.x, LIFT.up - 0.04, LIFT.z + dz, "#e0b030");
    // 奥の壁: 工具の箱、作業台、有孔ボードと工具
    for (let i = 0; i < 4; i++) {
      const x = -6.6 + i * 1.3;
      p.box(1.2, 1.0, 0.55, x, 0.5, -5.68, "#b8322a");
      for (let r = 0; r < 4; r++) p.box(1.12, 0.012, 0.01, x, 0.25 + r * 0.2, -5.4, "#5e1a16");
      p.box(1.22, 0.04, 0.57, x, 1.02, -5.68, "#2a2c2e");
    }
    p.box(3.0, 0.06, 0.8, 0.5, 0.92, -5.55, "#6b5a45");
    for (const x of [-0.9, 1.9]) p.box(0.06, 0.9, 0.7, x, 0.45, -5.55, "#55595d");
    p.box(4.8, 1.6, 0.03, -4.8, 2.2, -5.98, "#c7ae84");
    for (let i = 0; i < 10; i++) {
      const x = -6.8 + i * 0.44;
      p.box(0.04, 0.32 + (i % 3) * 0.06, 0.03, x, 2.4, -5.94, i % 2 ? "#9ea2a6" : "#d23a2a");
      p.box(0.1, 0.04, 0.03, x, 2.58 + (i % 3) * 0.03, -5.94, "#6b6f73");
    }
    // タイヤの山とドラム缶
    for (const [x, z] of [
      [-7.2, -3.6],
      [-7.2, -2.6],
      [-6.3, -3.1],
    ] as const)
      for (let i = 0; i < 4; i++) p.add(cylinder(0.32, 0.2, "y", 18), "#1c1e20", x, 0.1 + i * 0.21, z);
    for (const [x, z, c] of [
      [7.3, -5.3, "#2f5d8a"],
      [6.6, -5.4, "#2f5d8a"],
      [7.35, -4.6, "#c94f2c"],
    ] as const)
      p.add(cylinder(0.29, 0.88, "y", 18), c, x, 0.44, z);
    // 並べた車の値札（黄色。並べている時だけ見せる）
    for (const k of ["kei", "van", "truck"] as const) {
      const s = CAR_SLOT[k];
      const t = new Parts();
      priceTag(t, s.x - 0.55, s.z + (k === "truck" ? 3.6 : 2.2), "#f2c230", 0.8);
      const m = new THREE.Mesh(t.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
      this.tags[k] = m;
      g.add(m);
    }
    const roomMesh = new THREE.Mesh(
      p.build(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0.03,
      }),
    );
    roomMesh.name = "garage-room";
    const glowMesh = new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.liftArms.add(new THREE.Mesh(arms.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
    g.add(roomMesh, glowMesh, this.liftArms, this.liftCar.group);
    // 自転車で来た時にリフトに載せておく客の車
    this.customer.add(trafficCar("sedan", "#8a9096"));
    this.customer.position.set(LIFT.x, LIFT.up, LIFT.z);
    g.add(this.customer);
    // 並べる中古車と、売っていない時の車
    for (const k of ["kei", "van", "truck"] as const) {
      const s = CAR_SLOT[k];
      const car = new PlayerCar();
      car.set(null, SALE_COLOR[k]);
      car.update(s.x, 0, s.z, 0, 1, 0);
      this.sale[k] = car;
      const f = trafficCar(FILLER[k].type, FILLER[k].color);
      f.position.set(s.x, 0.02, s.z);
      this.fillers[k] = f;
      g.add(car.group, f);
    }
    this.garageClerk.place(LIFT.x - 2.3, LIFT.z + 1.6, 0.5);
    g.add(this.garageClerk.group);
    this.lights(g, "#f4f8ff", 1.15);
  }

  /** 部屋の明かり（影は落とさない。外の町の影の地図を使わず軽くする） */
  private lights(g: THREE.Group, color: string, k: number) {
    g.add(new THREE.HemisphereLight(color, "#5d554a", 1.5 * k));
    g.add(new THREE.AmbientLight(color, 0.35 * k));
    const d = new THREE.DirectionalLight(color, 1.6 * k);
    d.position.set(1.5, 6, 3);
    g.add(d, d.target);
    const d2 = new THREE.DirectionalLight("#dfe8f0", 0.5 * k);
    d2.position.set(-2, 2, 6);
    g.add(d2, d2.target);
  }
}

/** 交通の車の形を 1 台（塗装は色、ほかは頂点色）。前は +z */
function trafficCar(type: VehicleType, color: string): THREE.Group {
  const gr = new THREE.Group();
  const geo = vehicleGeometry(type);
  gr.add(
    new THREE.Mesh(
      geo.paint,
      new THREE.MeshStandardMaterial({
        color,
        metalness: 0.35,
        roughness: 0.4,
      }),
    ),
  );
  gr.add(
    new THREE.Mesh(
      geo.fixed,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.1,
      }),
    ),
  );
  return gr;
}
