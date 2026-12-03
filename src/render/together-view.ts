// 島で一緒に走る（島で一緒に走る草案 O5）: 今走っているほかの人を、その人の装いの自転車か、その人の車で描く。
// 頭の上に札（所属の業者・遊び方と登録番号）。当たり判定は無い（O7）。近い人だけを描く。

import * as THREE from "three";
import type { TogetherPose } from "../online/together.ts";
import { L, nm } from "../shared/i18n.ts";
import { DEFAULT_OUTFIT } from "../shared/outfit.ts";
import { CyclistModel } from "./cyclist/cyclist.ts";
import { PlayerCar } from "./player-car.ts";

/** 描く人数と距離 (m)【初期値】 */
const SLOTS = 8;
const RANGE = 400;
const LABEL_W = 256;
const LABEL_H = 64;
const LABEL_SIZE = 0.045;
/** 向きを寄せる速さ (1/s)。線の点ごとに向きが折れて見えないように */
const TURN_RATE = 8;

interface Slot {
  id: number | null;
  bike: CyclistModel;
  car: PlayerCar;
  carKey: string;
  outfitKey: string;
  distance: number;
  dx: number;
  dz: number;
  label: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  text: string;
}

export class TogetherView {
  readonly group = new THREE.Group();
  private slots: Slot[] = [];
  /** 確かめ用: 描いている人 */
  drawn: { id: number; x: number; z: number; label: string; car: boolean }[] = [];

  constructor() {
    this.group.name = "together-riders";
  }

  private makeSlot(): Slot {
    const bike = new CyclistModel(DEFAULT_OUTFIT, "low");
    bike.group.visible = false;
    this.group.add(bike.group);
    const car = new PlayerCar();
    this.group.add(car.group);
    const canvas = document.createElement("canvas");
    canvas.width = LABEL_W;
    canvas.height = LABEL_H;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, sizeAttenuation: false }));
    label.scale.set((LABEL_SIZE * LABEL_W) / LABEL_H, LABEL_SIZE, 1);
    label.visible = false;
    this.group.add(label);
    return { id: null, bike, car, carKey: "", outfitKey: "", distance: 0, dx: 0, dz: 1, label, canvas, texture, text: "" };
  }

  private drawLabel(s: Slot, text: string, color: string | null) {
    if (s.text === text) return;
    s.text = text;
    const g = s.canvas.getContext("2d")!;
    g.clearRect(0, 0, LABEL_W, LABEL_H);
    g.font = "bold 26px system-ui, sans-serif";
    const w = Math.min(LABEL_W - 4, g.measureText(text).width + 40);
    const x0 = (LABEL_W - w) / 2;
    g.fillStyle = "rgba(14,18,24,0.78)";
    g.beginPath();
    g.roundRect(x0, 8, w, 46, 12);
    g.fill();
    g.fillStyle = color ?? "#9aa3ab";
    g.beginPath();
    g.arc(x0 + 18, 31, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#f4f4f2";
    g.textBaseline = "middle";
    g.fillText(text, x0 + 32, 32, w - 38);
    s.texture.needsUpdate = true;
  }

  /** 札の文: 所属の業者（無ければ遊び方）と登録番号 */
  static labelOf(p: Pick<TogetherPose, "reg" | "look">): string {
    const c = p.look.company;
    const who = c ? L(c.name, nm(c.name)) : p.look.mode === "delivery" ? L("配達員", "Courier") : L("サイクリング", "Cycling");
    return `${who} No.${p.reg}`;
  }

  /** 描く。cx, cz は自分の位置 */
  update(list: TogetherPose[], originX: number, originZ: number, cx: number, cz: number, dt: number) {
    const near = list
      .map((p) => ({ p, d: Math.hypot(p.x - cx, p.z - cz) }))
      .filter((x) => x.d < RANGE)
      .sort((a, b) => a.d - b.d)
      .slice(0, SLOTS)
      .map((x) => x.p);
    if (near.length && !this.slots.length) for (let i = 0; i < SLOTS; i++) this.slots.push(this.makeSlot());
    const want = new Set(near.map((p) => p.id));
    for (const s of this.slots) if (s.id !== null && !want.has(s.id)) s.id = null;
    this.drawn = [];
    const k = 1 - Math.exp(-TURN_RATE * dt);
    for (const p of near) {
      let s = this.slots.find((x) => x.id === p.id);
      if (!s) {
        s = this.slots.find((x) => x.id === null);
        if (!s) continue;
        s.id = p.id;
        s.distance = 0;
        s.dx = p.dx;
        s.dz = p.dz;
        s.outfitKey = "";
        s.carKey = "";
      }
      // 向きを寄せる
      s.dx += (p.dx - s.dx) * k;
      s.dz += (p.dz - s.dz) * k;
      const n = Math.hypot(s.dx, s.dz) || 1;
      const dx = s.dx / n, dz = s.dz / n;
      const car = p.look.vehicle === "car" && p.look.car ? p.look.car : null;
      const ck = car ? `${car.kind}:${car.color}` : "";
      if (ck !== s.carKey) {
        s.carKey = ck;
        s.car.set(car?.kind ?? null, car?.color ?? "#d8642a");
      }
      const x = p.x - originX, z = p.z - originZ;
      if (car) {
        s.bike.group.visible = false;
        s.car.update(x, p.y, z, dx, dz, 0);
      } else {
        const ok = JSON.stringify(p.look.outfit) + (p.look.company?.color ?? "") + p.look.mode;
        if (ok !== s.outfitKey) {
          s.outfitKey = ok;
          s.bike.setOutfit(p.look.outfit);
          const bag = p.look.company?.color ?? "#e58e3c";
          s.bike.setCargo(p.look.mode === "delivery" ? { bag, rack: false, basket: bag } : null);
        }
        s.distance += p.v * dt;
        s.bike.group.visible = true;
        s.bike.update(dt, x, p.y + 0.02, z, dx, dz, 0, p.v, p.v > 0.5 ? 150 : 0, s.distance, false);
      }
      const text = TogetherView.labelOf(p);
      this.drawLabel(s, text, p.look.company?.color ?? null);
      s.label.visible = true;
      s.label.position.set(x, p.y + (car ? (car.kind === "truck" ? 3.6 : 2.6) : 2.25), z);
      this.drawn.push({ id: p.id, x: p.x, z: p.z, label: text, car: !!car });
    }
    for (const s of this.slots)
      if (s.id === null) {
        s.bike.group.visible = false;
        s.car.group.visible = false;
        s.label.visible = false;
      }
  }
}
