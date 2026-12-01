// 配達の荷の入れ物（配達の草案 29 章）: 背中の配達鞄と、自転車の後ろのリアキャリアと籠（色は自転車と装いで選ぶ）。
// 外部の素材は使わず、箱を組む。鞄は胸の骨（spine_03）に合わせて動き、キャリアは自転車の車体に付く。
// 座標は自転車の形（road-bike.ts の FIT）と同じ: 前が +z、上が +y、原点は地面の後輪と前輪の間。

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export interface CargoLook {
  /** 鞄の色（業者の色など） */
  bag: string;
  /** リアキャリアと籠を付ける */
  rack: boolean;
  /** 籠の色 */
  basket: string;
  /** 籠に入れている荷（受け取った注文の種類。前から 2 つまで） */
  load?: readonly string[];
}

/** 籠の中の荷の形: 出前の箱・封筒・買い物の紙袋・段ボール */
type LoadShape = "meal" | "papers" | "shopping" | "box";
const LOAD_SHAPES: readonly LoadShape[] = ["meal", "papers", "shopping", "box"];
const shapeOf = (kind: string): LoadShape => (kind === "meal" ? "meal" : kind === "papers" ? "papers" : kind === "shopping" ? "shopping" : "box");
/** 籠に出す荷の数（リアキャリアで持てる数） */
const LOAD_SLOTS = 2;

/** 鞄の大きさ (m): 幅・高さ（背骨に沿う向き）・奥行き。胸の骨の付け根からの中心の位置【初期値】 */
const BAG = { w: 0.4, h: 0.42, d: 0.3 };
const BAG_AT = new THREE.Vector3(0, 0.12, -0.16);
/** キャリアの台の高さと前後の端 (m)。後輪（半径 0.336m）の上 */
const RACK_Y = 0.74;
const RACK_Z0 = -0.3;
const RACK_Z1 = -0.64;
/** 籠の大きさ (m): 幅・高さ・奥行きと、中心の前後の位置（腰に当たらないよう後ろ寄り）【初期値】 */
const BASKET = { w: 0.4, h: 0.26, d: 0.36, z: -0.5 };

/**
 * 籠の形: 底の板、四方の縦の桟と横の桟（隙間のある編み目）、上の縁。1 つの形にまとめて描く回数を減らす。
 * 底は y = 0、中心は x = z = 0
 */
function basketGeometry(): THREE.BufferGeometry {
  const { w, h, d } = BASKET;
  const parts: THREE.BufferGeometry[] = [];
  const add = (gw: number, gh: number, gd: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(gw, gh, gd);
    g.translate(x, y, z);
    parts.push(g);
  };
  const t = 0.012;
  // 底
  add(w, t, d, 0, t / 2, 0);
  // 横の桟（4 段）と上の縁（太め）
  const rows = [0.06, 0.12, 0.18];
  for (const y of rows) {
    add(w, 0.014, t, 0, y, d / 2 - t / 2);
    add(w, 0.014, t, 0, y, -d / 2 + t / 2);
    add(t, 0.014, d, w / 2 - t / 2, y, 0);
    add(t, 0.014, d, -w / 2 + t / 2, y, 0);
  }
  const rim = 0.022;
  add(w + 0.012, rim, t + 0.01, 0, h - rim / 2, d / 2 - t / 2);
  add(w + 0.012, rim, t + 0.01, 0, h - rim / 2, -d / 2 + t / 2);
  add(t + 0.01, rim, d + 0.012, w / 2 - t / 2, h - rim / 2, 0);
  add(t + 0.01, rim, d + 0.012, -w / 2 + t / 2, h - rim / 2, 0);
  // 縦の桟（前後に 7 本、左右に 6 本。角は柱にする）
  const post = (x: number, z: number, r: number) => add(r, h, r, x, h / 2, z);
  for (let i = 0; i <= 6; i++) {
    const x = -w / 2 + t / 2 + ((w - t) * i) / 6;
    const r = i === 0 || i === 6 ? 0.018 : 0.01;
    post(x, d / 2 - t / 2, r);
    post(x, -d / 2 + t / 2, r);
  }
  for (let i = 1; i < 5; i++) {
    const z = -d / 2 + t / 2 + ((d - t) * i) / 5;
    post(w / 2 - t / 2, z, 0.01);
    post(-w / 2 + t / 2, z, 0.01);
  }
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

/** 2 点の間の細い棒 */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), m);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  mesh.castShadow = true;
  return mesh;
}

export class Cargo {
  /** 鞄（胸に合わせて置き直す） */
  readonly bag = new THREE.Group();
  /** リアキャリアと箱（自転車の車体の子） */
  readonly rack = new THREE.Group();
  private bagMat = new THREE.MeshStandardMaterial({ color: "#d8642a", roughness: 0.7 });
  private basketMat = new THREE.MeshStandardMaterial({ color: "#d8642a", roughness: 0.55, metalness: 0.1 });
  private dark = new THREE.MeshStandardMaterial({ color: "#1e2124", roughness: 0.6, metalness: 0.2 });
  private light = new THREE.MeshStandardMaterial({ color: "#d9dde0", roughness: 0.4, emissive: "#3a3d40" });
  private metal = new THREE.MeshStandardMaterial({ color: "#2a2d30", roughness: 0.45, metalness: 0.6 });
  private loadMats = {
    card: new THREE.MeshStandardMaterial({ color: "#b98a55", roughness: 0.9 }),
    tape: new THREE.MeshStandardMaterial({ color: "#d9c49a", roughness: 0.6 }),
    white: new THREE.MeshStandardMaterial({ color: "#f1ede4", roughness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: "#c8323f", roughness: 0.5 }),
    kraft: new THREE.MeshStandardMaterial({ color: "#c49a64", roughness: 0.85 }),
    envelope: new THREE.MeshStandardMaterial({ color: "#d8b878", roughness: 0.8 }),
    green: new THREE.MeshStandardMaterial({ color: "#4f8a3a", roughness: 0.7 }),
  };
  /** 籠の中の荷（置き場所ごとに、形ごとの物を 1 つずつ作っておき、出す物だけ見せる） */
  private loads: Record<LoadShape, THREE.Group>[] = [];
  private loadKey = "";
  /** 鞄の中心の位置（胸の骨の付け根から、立った姿勢の向きで） */
  readonly bagAt = BAG_AT.clone();

  constructor() {
    this.bag.name = "delivery-bag";
    this.rack.name = "rear-rack";
    // 鞄: 箱・ふたの縁・反射の帯・肩ひも（胸の前へ回る所は体に隠れるので、肩の上だけ）
    const { w, h, d } = BAG;
    this.bag.add(box(w, h, d, 0, 0, 0, this.bagMat));
    this.bag.add(box(w + 0.01, 0.03, d + 0.01, 0, h / 2 - 0.04, 0, this.dark));
    this.bag.add(box(w + 0.006, 0.035, 0.006, 0, -0.04, -d / 2, this.light));
    for (const s of [-1, 1]) this.bag.add(box(0.05, 0.03, 0.16, s * 0.11, h / 2 - 0.08, d / 2 + 0.06, this.dark));
    // キャリア: 台・横の枠・後輪の軸へ下りる脚・前の止め
    const zc = (RACK_Z0 + RACK_Z1) / 2;
    this.rack.add(box(0.13, 0.012, RACK_Z0 - RACK_Z1, 0, RACK_Y, zc, this.metal));
    for (const s of [-1, 1]) {
      this.rack.add(rod(new THREE.Vector3(s * 0.065, RACK_Y, RACK_Z0), new THREE.Vector3(s * 0.065, RACK_Y, RACK_Z1), 0.006, this.metal));
      this.rack.add(rod(new THREE.Vector3(s * 0.065, RACK_Y, RACK_Z1 + 0.02), new THREE.Vector3(s * 0.07, 0.34, -0.41), 0.006, this.metal));
      this.rack.add(rod(new THREE.Vector3(s * 0.065, RACK_Y, -0.48), new THREE.Vector3(s * 0.07, 0.36, -0.4), 0.005, this.metal));
      this.rack.add(rod(new THREE.Vector3(s * 0.06, RACK_Y, RACK_Z0), new THREE.Vector3(s * 0.03, 0.8, -0.27), 0.005, this.metal));
    }
    // 籠（キャリアの上。腰に当たらないよう後ろ寄り）と、反射の札（後ろ）
    const basket = new THREE.Mesh(basketGeometry(), this.basketMat);
    basket.position.set(0, RACK_Y + 0.006, BASKET.z);
    basket.castShadow = true;
    basket.name = "rack-basket";
    this.rack.add(basket);
    this.rack.add(box(0.12, 0.035, 0.004, 0, RACK_Y + 0.1, BASKET.z - BASKET.d / 2 - 0.004, this.light));
    for (let i = 0; i < LOAD_SLOTS; i++) {
      const set = {} as Record<LoadShape, THREE.Group>;
      for (const k of LOAD_SHAPES) {
        const g = this.loadShape(k);
        g.visible = false;
        this.rack.add(g);
        set[k] = g;
      }
      this.loads.push(set);
    }
    this.bag.visible = false;
    this.rack.visible = false;
  }

  /** 荷の形 1 つ（底が y = 0、中心が x = z = 0。奥行きは 0.15m までで、籠に 2 つ前後に並ぶ） */
  private loadShape(k: LoadShape): THREE.Group {
    const g = new THREE.Group();
    g.name = `load-${k}`;
    const m = this.loadMats;
    if (k === "box") {
      // 段ボール: 籠の縁から少し出る高さの箱と、上と前のテープ
      g.add(box(0.28, 0.27, 0.15, 0, 0.135, 0, m.card));
      g.add(box(0.05, 0.004, 0.152, 0, 0.272, 0, m.tape));
      g.add(box(0.05, 0.2, 0.004, 0, 0.17, 0.076, m.tape));
    } else if (k === "meal") {
      // 出前: 白い箱を 2 段、ふたの赤い帯
      g.add(box(0.24, 0.07, 0.14, 0, 0.035, 0, m.white));
      g.add(box(0.244, 0.012, 0.144, 0, 0.074, 0, m.red));
      g.add(box(0.2, 0.06, 0.12, 0.01, 0.11, 0, m.white));
      g.add(box(0.204, 0.012, 0.124, 0.01, 0.146, 0, m.red));
    } else if (k === "papers") {
      // 急ぎの書類: 封筒を 2 枚、少し立てかける
      const a = box(0.3, 0.012, 0.13, 0, 0.02, 0, m.envelope);
      a.rotation.x = -0.12;
      g.add(a);
      const b = box(0.26, 0.012, 0.12, 0.02, 0.035, 0.005, m.white);
      b.rotation.x = -0.1;
      g.add(b);
    } else {
      // 買い物: 紙袋と、上から出る葱
      g.add(box(0.2, 0.22, 0.13, 0, 0.11, 0, m.kraft));
      g.add(box(0.202, 0.03, 0.132, 0, 0.205, 0, m.card));
      for (const x of [-0.04, 0.02]) {
        const leek = rod(new THREE.Vector3(x, 0.2, 0), new THREE.Vector3(x + 0.03, 0.33, -0.02), 0.012, m.green);
        g.add(leek);
      }
    }
    return g;
  }

  /** 籠の中の荷を出す。1 つなら真ん中、2 つなら前と後ろ */
  private setLoad(load: readonly string[]) {
    const list = load.slice(0, LOAD_SLOTS).map(shapeOf);
    const key = list.join();
    if (key === this.loadKey) return;
    this.loadKey = key;
    const y = RACK_Y + 0.006 + 0.012;
    const zs = list.length === 1 ? [BASKET.z] : [BASKET.z + 0.085, BASKET.z - 0.085];
    this.loads.forEach((set, i) => {
      for (const k of LOAD_SHAPES) {
        const g = set[k];
        g.visible = list[i] === k;
        // 少しずらして置く（2 つが同じ向きに揃いすぎないように）
        if (g.visible) {
          g.position.set(i === 0 ? 0.01 : -0.015, y, zs[i]);
          g.rotation.y = i === 0 ? 0.04 : -0.06;
        }
      }
    });
  }

  /** 見た目を変える。null なら隠す（サイクリング） */
  set(look: CargoLook | null) {
    this.bag.userData.on = !!look;
    this.rack.visible = !!look?.rack;
    if (look) {
      this.bagMat.color.set(look.bag);
      this.basketMat.color.set(look.basket);
    }
    this.setLoad(look?.rack ? (look.load ?? []) : []);
    if (!look) this.bag.visible = false;
  }

  /** 鞄を胸に合わせる。chest は胸の骨の付け根、q は胸から上の向き（立った姿勢からの回し） */
  placeBag(chest: THREE.Vector3 | null, q: THREE.Quaternion | null, firstPerson: boolean) {
    const on = !!this.bag.userData.on && !!chest && !!q && !firstPerson;
    this.bag.visible = on;
    if (!on) return;
    this.bag.position.copy(this.bagAt).applyQuaternion(q!).add(chest!);
    this.bag.quaternion.copy(q!);
  }

  dispose() {
    for (const m of [this.bagMat, this.basketMat, this.dark, this.light, this.metal, ...Object.values(this.loadMats)]) m.dispose();
    for (const g of [this.bag, this.rack]) g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
