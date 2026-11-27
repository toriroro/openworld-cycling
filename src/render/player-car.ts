// 自分の車（D7a。配達の草案 33 章）: 経営者が自分で乗る軽自動車・軽バン。形は交通の車と同じ（vehicle-shapes.ts）で、業者の色に塗る。
// 走行の状態（位置・向き・勾配）を読むだけ。

import * as THREE from "three";
import type { DriveKind } from "../shared/economy.ts";
import { vehicleGeometry } from "./traffic/vehicle-shapes.ts";

/** 経済の乗り物の名前と、交通の車の形の対応（2 トンは交通に無いので、ここで箱を組んで作る） */
const SHAPE: Record<Exclude<DriveKind, "truck">, "kei" | "van"> = { kei: "kei", van: "van" };

/**
 * 2 トンの箱車（配達の草案 36.8 の 75）: 前に運転台（塗装の色）、後ろに白い荷箱、窓、6 つの車輪。長さ 6.2m・幅 1.95m。
 * 前は +z。面が重ならないよう、部品の間は 2cm あける（ちらつき。30 章）
 */
function buildTruck(paint: THREE.Material, white: THREE.Material, dark: THREE.Material, glass: THREE.Material): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    mesh.position.set(x, y, z);
    out.push(mesh);
    return mesh;
  };
  // 車台
  box(1.7, 0.22, 6.0, 0, 0.62, 0, dark);
  // 運転台
  box(1.9, 1.55, 1.55, 0, 1.52, 2.3, paint);
  // 前の窓・横の窓
  box(1.7, 0.62, 0.04, 0, 1.92, 3.1, glass);
  box(0.04, 0.5, 0.8, 0.97, 1.9, 2.45, glass);
  box(0.04, 0.5, 0.8, -0.97, 1.9, 2.45, glass);
  // 荷箱
  box(1.95, 2.15, 4.35, 0, 1.86, -0.72, white);
  // 荷箱の下の帯（塗装の色）
  box(1.97, 0.18, 4.37, 0, 0.88, -0.72, paint);
  // 車輪（前 2・後ろ 4）
  const wheel = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 18);
  wheel.rotateZ(Math.PI / 2);
  for (const [x, z] of [
    [0.82, 2.2],
    [-0.82, 2.2],
    [0.82, -1.5],
    [-0.82, -1.5],
    [0.82, -2.35],
    [-0.82, -2.35],
  ]) {
    const w = new THREE.Mesh(wheel, dark);
    w.position.set(x, 0.42, z);
    out.push(w);
  }
  return out;
}

export class PlayerCar {
  readonly group = new THREE.Group();
  private paint = new THREE.MeshStandardMaterial({ color: "#ffffff", metalness: 0.35, roughness: 0.38 });
  private fixed = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
  private white = new THREE.MeshStandardMaterial({ color: "#eef0ee", roughness: 0.6, metalness: 0.05 });
  private dark = new THREE.MeshStandardMaterial({ color: "#26282b", roughness: 0.8, metalness: 0.1 });
  private glass = new THREE.MeshStandardMaterial({ color: "#1f2d38", roughness: 0.15, metalness: 0.5 });
  private kind: DriveKind | null = null;
  private e = new THREE.Euler(0, 0, 0, "YXZ");

  constructor() {
    this.group.name = "player-car";
    this.group.visible = false;
  }

  /** 乗る車を変える（null で隠す） */
  set(kind: DriveKind | null, color: string) {
    this.paint.color.set(color);
    if (kind === this.kind) {
      this.group.visible = !!kind;
      return;
    }
    this.kind = kind;
    this.group.clear();
    if (kind === "truck") {
      for (const m of buildTruck(this.paint, this.white, this.dark, this.glass)) {
        m.castShadow = true;
        m.receiveShadow = true;
        this.group.add(m);
      }
    } else if (kind) {
      const g = vehicleGeometry(SHAPE[kind]);
      for (const [geo, mat] of [
        [g.paint, this.paint],
        [g.fixed, this.fixed],
      ] as const) {
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = true;
        m.receiveShadow = true;
        this.group.add(m);
      }
    }
    this.group.visible = !!kind;
  }

  /** 描画座標での位置・進む向き・勾配 */
  update(x: number, y: number, z: number, dx: number, dz: number, grade: number) {
    if (!this.kind) return;
    this.group.position.set(x, y + 0.02, z);
    this.e.set(-Math.atan(grade), Math.atan2(dx, dz), 0);
    this.group.quaternion.setFromEuler(this.e);
  }
}
