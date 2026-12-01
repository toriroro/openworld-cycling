// 島でほかの人と走る: 影（ほかの人の少し前の走り）を人の形で描く（島でほかの人と走る草案 3.4）。
// 近い数人だけを、その人の選んだ装いで描き、頭の上に札（業者の名前か遊び方と、何分前か）を出す。
// 当たり判定は無い（影には当たらず、「横」も効かない）。自分の車の記録は、今は描かない（車の形は後で）。

import * as THREE from "three";
import type { Ghost } from "../online/riders.ts";
import { DEFAULT_OUTFIT } from "../shared/outfit.ts";
import { L, nm, tr } from "../shared/i18n.ts";
import { CyclistModel } from "./cyclist/cyclist.ts";

/** 描く人数と距離 (m)【初期値】 */
const SLOTS = 4;
const RANGE = 250;
const LABEL_W = 256;
const LABEL_H = 64;
/** 札の高さ（sizeAttenuation なしの大きさ。画面の高さの約 5%） */
const LABEL_SIZE = 0.045;

interface Slot {
  model: CyclistModel;
  rid: string | null;
  start: number;
  distance: number;
  label: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  text: string;
}

export class RemoteRiderView {
  readonly group = new THREE.Group();
  private slots: Slot[] = [];
  /** 確かめ用: 描いている影 */
  drawn: { rid: string; x: number; z: number; label: string }[] = [];

  constructor() {
    this.group.name = "remote-riders";
  }

  private makeSlot(): Slot {
    const model = new CyclistModel(DEFAULT_OUTFIT, "low");
    model.group.visible = false;
    this.group.add(model.group);
    const canvas = document.createElement("canvas");
    canvas.width = LABEL_W;
    canvas.height = LABEL_H;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    // 札は遠くでも同じ大きさ（画面の高さの約 5%）
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, sizeAttenuation: false }));
    label.scale.set((LABEL_SIZE * LABEL_W) / LABEL_H, LABEL_SIZE, 1);
    label.visible = false;
    this.group.add(label);
    return { model, rid: null, start: 0, distance: 0, label, canvas, texture, text: "" };
  }

  private drawLabel(s: Slot, text: string, color: string | null) {
    if (s.text === text) return;
    s.text = text;
    const g = s.canvas.getContext("2d")!;
    g.clearRect(0, 0, LABEL_W, LABEL_H);
    g.font = "bold 26px system-ui, sans-serif";
    const w = Math.min(LABEL_W - 4, g.measureText(text).width + 40);
    const x0 = (LABEL_W - w) / 2;
    g.fillStyle = "rgba(14,18,24,0.72)";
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

  /** 描く。cx, cz は自分の位置 */
  update(ghosts: Ghost[], originX: number, originZ: number, cx: number, cz: number, dt: number) {
    const near = ghosts
      .filter((g) => g.track.vehicle === "bike")
      .map((g) => ({ g, d: Math.hypot(g.pose.x - cx, g.pose.z - cz) }))
      .filter((x) => x.d < RANGE)
      .sort((a, b) => a.d - b.d)
      .slice(0, SLOTS)
      .map((x) => x.g);
    if (near.length && !this.slots.length) for (let i = 0; i < SLOTS; i++) this.slots.push(this.makeSlot());
    const want = new Set(near.map((g) => g.rid));
    for (const s of this.slots) if (s.rid !== null && !want.has(s.rid)) s.rid = null;
    this.drawn = [];
    for (const g of near) {
      let s = this.slots.find((x) => x.rid === g.rid);
      if (!s || s.start !== g.track.start) {
        s ??= this.slots.find((x) => x.rid === null);
        if (!s) continue;
        s.rid = g.rid;
        s.start = g.track.start;
        s.distance = 0;
        s.model.setOutfit(g.track.outfit);
        s.model.setCargo(g.track.mode === "delivery" ? { bag: g.track.company?.color ?? "#e58e3c", rack: false, basket: g.track.company?.color ?? "#e58e3c" } : null);
      }
      const p = g.pose;
      s.distance += p.v * dt;
      s.model.group.visible = true;
      s.model.update(dt, p.x - originX, p.y + 0.02, p.z - originZ, p.dx, p.dz, 0, p.v, p.v > 0.5 ? 150 : 0, s.distance, false);
      const who = g.track.company?.name ?? (g.track.mode === "delivery" ? "配達員" : "サイクリング");
      const text = L(`${who}・${g.agoMin}分前`, `${g.track.company ? nm(who) : tr(who)} · ${g.agoMin} min ago`);
      this.drawLabel(s, text, g.track.company?.color ?? null);
      s.label.visible = true;
      s.label.position.set(p.x - originX, p.y + 2.25, p.z - originZ);
      this.drawn.push({ rid: g.rid, x: p.x, z: p.z, label: text });
    }
    for (const s of this.slots)
      if (s.rid === null) {
        s.model.group.visible = false;
        s.label.visible = false;
      }
  }
}
