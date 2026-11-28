// 「横」（幅寄せ）の演出（配達の草案 39 章）: 当たった所の衝撃の線、押された配達員の頭の上の減った数と体力の棒、画面の小さい揺れ。
// 描く時だけの物で、走り・交通の計算には効かない。sim/traffic の状態を読むだけ。

import * as THREE from "three";
import type { Traffic } from "../sim/traffic/traffic.ts";

/** 衝撃の線が出ている時間 (s)・大きさ (m)【初期値】 */
const BURST_S = 0.32;
const BURST_M = 0.9;
/** 減った数と体力の棒を出す時間 (s)、棒が縮む時間 (s)、頭の上の高さ (m)【初期値】 */
const LABEL_S = 2.2;
const BAR_SHRINK_S = 0.45;
const LABEL_Y = 1.9;
/** 画面の揺れ: 大きさ (m)・時間 (s)【初期値】 */
const SHAKE_M = 0.05;
const SHAKE_S = 0.18;

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 衝撃の線の絵（白い短い線を放射状に。外側に暗い縁） */
function burstTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.lineCap = "round";
  const rays = 9;
  for (const [w, color] of [
    [11, "rgba(20,20,24,0.55)"],
    [6, "#ffffff"],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = w;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + (i % 2) * 0.18;
      const r0 = i % 2 ? 30 : 22;
      const r1 = i % 2 ? 50 : 58;
      g.beginPath();
      g.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
      g.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Label {
  id: number;
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  t: number;
  hit: number;
  before: number;
  after: number;
  /** 最後に分かっていた配達員の位置（見失ったらそこで消えていく） */
  x: number;
  y: number;
  z: number;
}

export class YoseFx {
  readonly group = new THREE.Group();
  private burst: THREE.Sprite;
  private burstT = 0;
  private burstAt = { x: 0, y: 0, z: 0 };
  private labels: Label[] = [];
  private shakeT = 0;
  private shakeClock = 0;

  constructor() {
    this.group.name = "yose-fx";
    const mat = new THREE.SpriteMaterial({ map: burstTexture(), transparent: true, depthTest: false, depthWrite: false });
    this.burst = new THREE.Sprite(mat);
    this.burst.renderOrder = 10;
    this.burst.visible = false;
    this.group.add(this.burst);
  }

  /**
   * 「横」が当たった。at は当たった所（世界の座標、肩の高さ）、id は押された配達員、before・after は体力（0〜100）
   */
  hit(at: { x: number; y: number; z: number }, id: number, before: number, after: number) {
    this.burstAt = { ...at };
    this.burstT = BURST_S;
    if (!reducedMotion()) this.shakeT = SHAKE_S;
    // 同じ相手の札は作り直す
    const old = this.labels.findIndex((l) => l.id === id);
    if (old >= 0) this.dropLabel(old);
    const canvas = document.createElement("canvas");
    // 横 1 列（左に体力の棒、右に減った数）。高さを抑えて、横のスマホでも上の欄に隠れにくくする
    canvas.width = 224;
    canvas.height = 72;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
    sprite.renderOrder = 11;
    sprite.scale.set(1.0, 72 / 224, 1);
    this.group.add(sprite);
    this.labels.push({ id, sprite, canvas, texture, t: 0, hit: Math.round(before - after), before, after, x: at.x, y: at.y, z: at.z });
  }

  /** 画面の揺れ（目と注視点に足す。世界の座標 m） */
  shake(): { x: number; y: number; z: number } {
    if (this.shakeT <= 0) return { x: 0, y: 0, z: 0 };
    const k = this.shakeT / SHAKE_S;
    const c = this.shakeClock * 60;
    return { x: Math.sin(c * 1.7) * SHAKE_M * k, y: Math.sin(c * 2.3 + 1) * SHAKE_M * k, z: Math.sin(c * 1.3 + 2) * SHAKE_M * k };
  }

  /** 毎フレーム。originX・originZ は描画の原点 */
  update(dt: number, traffic: Traffic, originX: number, originZ: number) {
    this.shakeClock += dt;
    if (this.shakeT > 0) this.shakeT = Math.max(0, this.shakeT - dt);
    if (this.burstT > 0) {
      this.burstT = Math.max(0, this.burstT - dt);
      const u = 1 - this.burstT / BURST_S;
      const s = BURST_M * (0.45 + 0.55 * Math.sqrt(u));
      this.burst.visible = this.burstT > 0;
      this.burst.position.set(this.burstAt.x - originX, this.burstAt.y, this.burstAt.z - originZ);
      this.burst.scale.set(s, s, 1);
      (this.burst.material as THREE.SpriteMaterial).opacity = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
      (this.burst.material as THREE.SpriteMaterial).rotation = u * 0.25;
    }
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.t += dt;
      if (l.t >= LABEL_S) {
        this.dropLabel(i);
        continue;
      }
      const v = traffic.vehicles.find((o) => o.id === l.id);
      if (v) {
        l.x = v.x;
        l.y = v.y;
        l.z = v.z;
      }
      l.sprite.position.set(l.x - originX, l.y + LABEL_Y, l.z - originZ);
      (l.sprite.material as THREE.SpriteMaterial).opacity = l.t > LABEL_S - 0.4 ? (LABEL_S - l.t) / 0.4 : 1;
      this.draw(l);
    }
  }

  private draw(l: Label) {
    const g = l.canvas.getContext("2d")!;
    const W = l.canvas.width;
    g.clearRect(0, 0, W, l.canvas.height);
    // 減った数: はじめの 1.2 秒で少し上がって消える
    const rise = Math.min(1, l.t / 1.2);
    if (rise < 1) {
      g.globalAlpha = rise < 0.7 ? 1 : 1 - (rise - 0.7) / 0.3;
      g.font = "bold 44px system-ui, 'Hiragino Sans', 'Yu Gothic UI', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 8;
      g.lineJoin = "round";
      g.strokeStyle = "rgba(20,20,24,0.85)";
      const y = 42 - rise * 16;
      g.strokeText(`−${l.hit}`, 186, y);
      g.fillStyle = "#ff5a4a";
      g.fillText(`−${l.hit}`, 186, y);
      g.globalAlpha = 1;
    }
    // 体力の棒: 減った分が赤く残り、BAR_SHRINK_S で縮む
    const bx = 10;
    const by = 32;
    const bw = 132;
    const bh = 16;
    const shrink = Math.min(1, Math.max(0, (l.t - 0.15) / BAR_SHRINK_S));
    const now = l.before + (l.after - l.before) * shrink;
    g.fillStyle = "rgba(20,20,24,0.8)";
    g.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
    g.fillStyle = "#ff5a4a";
    g.fillRect(bx, by, (bw * now) / 100, bh);
    g.fillStyle = l.after > 30 ? "#7bd46a" : "#e8c23a";
    g.fillRect(bx, by, (bw * l.after) / 100, bh);
    l.texture.needsUpdate = true;
  }

  private dropLabel(i: number) {
    const l = this.labels[i];
    this.group.remove(l.sprite);
    (l.sprite.material as THREE.SpriteMaterial).dispose();
    l.texture.dispose();
    this.labels.splice(i, 1);
  }

  /** 確認用: 出ている物 */
  stats() {
    return { burst: this.burstT > 0, labels: this.labels.map((l) => ({ id: l.id, hit: l.hit, before: l.before, after: l.after, t: l.t })), shake: this.shakeT > 0 };
  }
}
