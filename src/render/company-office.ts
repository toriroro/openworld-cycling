// 会社の事務所の看板（町並みの草案 5 章）。建物の形は Worker で作り、社名と会社の色の看板だけをここで重ねる（文字は建物の型紙に入らないため）。
// - 家: 玄関の横の表札と、敷地の前の置き看板
// - フロア: 2 階の正面の窓の帯の看板
// - 数フロア: 2 階の帯の看板と、角の袖看板（2 階から何階か）
// - 自社ビル: 屋上の看板（正面と裏）、1 階の上の色の帯と社名。工事の間は仮囲いの看板「（社名） 本社ビル 新築工事」

import * as THREE from "three";
import type { OfficeStage } from "../shared/company-office.ts";
import type { Building } from "./town-layout.ts";

const FONT = `"Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif`;
/** 看板の型紙の細かさ（1m あたりの画素）と、型紙の幅の上限 */
const PX = 96;
const MAX_PX = 2048;

export interface OfficeLook {
  stage: OfficeStage;
  name: string;
  color: string;
}

/** 文字の看板の型紙。vertical は縦書き */
function signTexture(text: string, wm: number, hm: number, bg: string, fg: string, vertical = false, frame = true): THREE.CanvasTexture {
  const s = Math.min(PX, MAX_PX / Math.max(wm, hm));
  const cv = document.createElement("canvas");
  cv.width = Math.max(16, Math.round(wm * s));
  cv.height = Math.max(16, Math.round(hm * s));
  const c = cv.getContext("2d")!;
  const w = cv.width, h = cv.height;
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  if (frame) {
    c.strokeStyle = fg;
    c.globalAlpha = 0.35;
    c.lineWidth = Math.max(2, Math.min(w, h) * 0.04);
    const m = Math.min(w, h) * 0.08;
    c.strokeRect(m, m, w - 2 * m, h - 2 * m);
    c.globalAlpha = 1;
  }
  c.fillStyle = fg;
  c.textAlign = "center";
  c.textBaseline = "middle";
  if (!vertical) {
    let size = Math.round(h * 0.62);
    c.font = `700 ${size}px ${FONT}`;
    while (c.measureText(text).width > w * 0.88 && size > 8) {
      size -= 2;
      c.font = `700 ${size}px ${FONT}`;
    }
    c.fillText(text, w / 2, h / 2 + size * 0.04);
  } else {
    const ch = [...text];
    const size = Math.min(w * 0.68, (h * 0.9) / ch.length);
    c.font = `700 ${Math.round(size)}px ${FONT}`;
    const pitch = Math.min(size * 1.2, (h * 0.92) / ch.length);
    const y0 = h / 2 - (pitch * (ch.length - 1)) / 2;
    ch.forEach((t, i) => c.fillText(t, w / 2, y0 + pitch * i + size * 0.04));
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 字の色（地の色が明るければ濃い字、暗ければ白い字） */
function inkOn(bg: string): string {
  const c = new THREE.Color(bg);
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b > 0.55 ? "#1d1f22" : "#ffffff";
}

/** 1 階と、2 階から上の 1 階分の高さ (m)（styles.ts の作り方に合わせた目安） */
function floorsOf(b: Building): { h1: number; fh: number } {
  const st = b.style ?? "house";
  const h1 = st === "office" ? Math.min(4.4, b.h * 0.5) : st === "tenant" ? Math.min(3.6, b.h * 0.5) : st === "apartment" || st === "mansion" ? 2.95 : b.h / Math.max(1, b.floors);
  return { h1, fh: b.floors > 1 ? (b.h - h1) / (b.floors - 1) : b.h };
}

/**
 * 看板の組。組の原点は建物の中心の地面（b.top）、x は幅の向き、z は正面の向き（道路側）、y は上。
 * 置く所は呼ぶ側（RealBuildings）が決める
 */
export function officeSigns(b: Building, look: OfficeLook): { group: THREE.Group; dispose: () => void; glow: (v: number) => void } {
  const group = new THREE.Group();
  group.name = "company-office";
  const owned: { dispose(): void }[] = [];
  const mats: THREE.MeshLambertMaterial[] = [];
  const hw = b.w / 2, hd = b.d / 2;
  const ink = inkOn(look.color);

  const plane = (tex: THREE.Texture, wm: number, hm: number, x: number, y: number, z: number, ry = 0) => {
    const g = new THREE.PlaneGeometry(wm, hm);
    const m = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.12, side: THREE.FrontSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    group.add(mesh);
    owned.push(g, m, tex);
    mats.push(m);
    return mesh;
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.MeshLambertMaterial({ color });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    group.add(mesh);
    owned.push(g, m);
    return mesh;
  };
  const text = (t: string, wm: number, hm: number, bg: string, fg: string, vertical = false) => signTexture(t, wm, hm, bg, fg, vertical);

  if (b.site !== undefined) {
    // 工事中（自社ビル）: 仮囲いの正面に工事の看板
    const fz = b.lot ? b.lot.v1 : hd + 2;
    const wm = Math.min(7.2, b.w * 0.6);
    box(wm + 0.2, 1.6, 0.06, 0, 1.6, fz + 0.06, "#e9e9e4");
    plane(text(`${look.name} 本社ビル 新築工事`, wm, 0.9, "#ffffff", "#1d1f22"), wm, 0.9, 0, 1.8, fz + 0.1);
    plane(text("", wm, 0.3, look.color, ink), wm, 0.3, 0, 1.15, fz + 0.1);
  } else if (look.stage === "home") {
    // 表札（玄関の横）と、敷地の前の置き看板
    plane(text(look.name, 0.9, 0.28, "#f4f2ec", "#1d1f22"), 0.9, 0.28, hw * 0.55, 1.55, hd + 0.06);
    const fz = Math.min(hd + 1.4, b.lot ? b.lot.v1 - 0.6 : hd + 1.4);
    const sx = -hw * 0.6;
    box(0.06, 1.0, 0.06, sx - 0.28, 0.5, fz, "#3b3e42");
    box(0.06, 1.0, 0.06, sx + 0.28, 0.5, fz, "#3b3e42");
    plane(text(look.name, 0.6, 1.0, look.color, ink, true), 0.6, 1.0, sx, 0.62, fz + 0.04);
    plane(text(look.name, 0.6, 1.0, look.color, ink, true), 0.6, 1.0, sx, 0.62, fz - 0.04, Math.PI);
  } else if (look.stage === "floor" || look.stage === "floors") {
    const { h1, fh } = floorsOf(b);
    // 2 階の窓の帯の看板（窓の下の腰の高さ）
    const wm = Math.min(b.w * 0.72, 14);
    const hm = Math.min(1.0, fh * 0.32);
    const y2 = h1 + fh * 0.22;
    box(wm + 0.16, hm + 0.12, 0.1, 0, y2, hd + 0.08, "#2c2f33");
    plane(text(look.name, wm, hm, "#ffffff", look.color), wm, hm, 0, y2, hd + 0.14);
    if (look.stage === "floors") {
      // 角の袖看板（2 階から最大 5 階分）
      const n = Math.max(2, Math.min(5, b.floors - 1));
      const vh = n * fh - 0.6;
      const vy = h1 + (n * fh) / 2;
      const vx = hw - 0.4;
      const vz = hd + 0.55;
      box(0.12, vh + 0.2, 1.0, vx, vy, vz, "#2c2f33");
      plane(text(look.name, 0.9, vh, look.color, ink, true), 0.9, vh, vx + 0.07, vy, vz, Math.PI / 2);
      plane(text(look.name, 0.9, vh, look.color, ink, true), 0.9, vh, vx - 0.07, vy, vz, -Math.PI / 2);
    }
  } else {
    // 自社ビル: 1 階の上の色の帯と社名、屋上の看板（正面と裏）
    const { h1 } = floorsOf(b);
    const bw = Math.min(b.w * 0.6, 16);
    box(b.w + 0.1, 0.5, 0.2, 0, h1 - 0.25, hd + 0.12, look.color);
    plane(text(look.name, bw, 0.8, "#ffffff", look.color), bw, 0.8, 0, h1 + 0.6, hd + 0.08);
    const rw = Math.min(b.w * 0.82, 26);
    const rh = Math.max(2.4, Math.min(4.2, rw * 0.16));
    const ry = b.h + 1.2 + rh / 2;
    const rz = hd * 0.55;
    // 骨組み（脚と裏の枠）
    for (const sx of [-rw * 0.42, 0, rw * 0.42]) box(0.18, rh + 1.2, 0.18, sx, b.h + (rh + 1.2) / 2, rz - 0.25, "#3b3e42");
    box(rw + 0.3, rh + 0.3, 0.2, 0, ry, rz, "#2c2f33");
    plane(text(look.name, rw, rh, look.color, ink), rw, rh, 0, ry, rz + 0.11);
    plane(text(look.name, rw, rh, look.color, ink), rw, rh, 0, ry, rz - 0.11, Math.PI);
  }
  for (const m of group.children) {
    m.castShadow = false;
    m.receiveShadow = false;
  }
  return {
    group,
    dispose: () => {
      for (const o of owned) o.dispose();
    },
    /** 夜の明かり（0〜1） */
    glow: (v: number) => {
      for (const m of mats) m.emissiveIntensity = 0.12 + 0.75 * v;
    },
  };
}
