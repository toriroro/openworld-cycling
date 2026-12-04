// 経営の画面の商圏のタブの小さな地図（経営と縄張り争いの草案 19.3）: 丁目を持ち主の業者の色で塗り（自分は濃く、ほかは灰に寄せて薄く）、
// 接戦の丁目は持ち主と 2 番手の色の縞、営業所と届く範囲の円、チラシの範囲、直近 2 日に取った・取られた印を重ねる。
// 世界地図（world-map.ts）と違い Worker を使わず、経済の場の升（Arena.raster）だけで描く。ドラッグ・ピンチ・ホイールで動かし、押すと丁目を選ぶ。

import { type Arena, type Territory } from "../shared/economy.ts";
import { drawCrewMark } from "./crew-face.ts";
import { closeMask } from "../shared/news.ts";
import { nm, tr } from "../shared/i18n.ts";

export interface TurfView {
  cx: number;
  cz: number;
  /** 1px あたりの m */
  mpp: number;
}

export interface TurfMapData {
  arena: Arena;
  now: Territory;
  /** 縄張りが変わるたびに増える（塗った絵を作り直す） */
  version: number;
  /** 自分の業者の id */
  mine: string;
  /** 営業所（自分の物は mine） */
  depots: { x: number; z: number; color: string; mine: boolean }[];
  /** 自分の営業所の届く範囲（m）とチラシの範囲（m、無ければ 0） */
  rings: { x: number; z: number; reach: number; flyer: number }[];
  /** 直近 2 日に取った・取られた丁目 */
  marks: { x: number; z: number; took: boolean }[];
  /** 雇った配達員（顔の丸。sel は選んでいる人。配達員のタブ。2026-12-04） */
  crew?: { x: number; z: number; img: HTMLImageElement; color: string; sel: boolean }[];
  /** 働く辺りの指示（黄色の点線の円と丁目の名前。sel は選んでいる人の物） */
  areas?: { x: number; z: number; r: number; label: string; sel: boolean }[];
}

/** 塗った絵（場と縄張りの版と自分の id が同じなら使い回す） */
let cache: { arena: Arena; version: number; mine: string; canvas: HTMLCanvasElement } | null = null;

const rgbOf = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

function paint(d: TurfMapData): HTMLCanvasElement {
  if (cache && cache.arena === d.arena && cache.version === d.version && cache.mine === d.mine) return cache.canvas;
  const r = d.arena.raster;
  const t = d.now;
  const canvas = cache?.canvas ?? document.createElement("canvas");
  canvas.width = r.nx;
  canvas.height = r.nz;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(r.nx, r.nz);
  const rgb = t.entities.map((e) => rgbOf(e.color));
  const me = t.entities.findIndex((e) => e.id === d.mine);
  const close = closeMask(t);
  for (let i = 0; i < r.idx.length; i++) {
    const c = r.idx[i];
    if (c < 0) continue;
    const x = i % r.nx;
    const z = (i - x) / r.nx;
    // 丁目の境（右か下の升が別の丁目）は少し暗く
    const edge = (x + 1 < r.nx && r.idx[i + 1] !== c) || (z + 1 < r.nz && r.idx[i + r.nx] !== c);
    const own = t.owner[c];
    let px: number[];
    if (own < 0) px = [58, 66, 78, 255];
    else {
      let o = own;
      if (close[c] && ((x + z) & 3) < 2) o = t.runner[c];
      const [cr, cg, cb] = rgb[o];
      if (own === me && me >= 0) px = [cr, cg, cb, 255];
      else {
        // ほかの業者は灰に寄せて、地の色に混ぜる
        // （自分の丁目が埋もれないように。色は 1/4 だけ残し、地の色へ 7 割寄せる）
        const g = (cr + cg + cb) / 3;
        const k = 0.3;
        const mix = (v: number, base: number) => Math.round(base + ((v + 3 * g) / 4 - base) * k);
        px = [mix(cr, 58), mix(cg, 66), mix(cb, 78), 255];
      }
    }
    if (edge) px = [px[0] * 0.72, px[1] * 0.72, px[2] * 0.72, 255];
    img.data.set(px, i * 4);
  }
  ctx.putImageData(img, 0, 0);
  cache = { arena: d.arena, version: d.version, mine: d.mine, canvas };
  return canvas;
}

/** 自分の丁目と営業所が収まる見え方 */
export function fitTurfView(d: TurfMapData, w: number, h: number): TurfView {
  const r = d.arena.raster;
  const me = d.now.entities.findIndex((e) => e.id === d.mine);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const add = (x: number, z: number, m: number) => {
    x0 = Math.min(x0, x - m);
    x1 = Math.max(x1, x + m);
    z0 = Math.min(z0, z - m);
    z1 = Math.max(z1, z + m);
  };
  for (const g of d.rings) add(g.x, g.z, g.reach);
  if (me >= 0) d.arena.chomes.forEach((c, i) => d.now.owner[i] === me && add(c.x, c.z, 60));
  if (!Number.isFinite(x0)) {
    x0 = r.x0;
    z0 = r.z0;
    x1 = r.x0 + r.nx * r.cell;
    z1 = r.z0 + r.nz * r.cell;
  }
  const mpp = Math.min(40, Math.max(2, Math.max((x1 - x0) / Math.max(1, w), (z1 - z0) / Math.max(1, h)) * 1.1));
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, mpp };
}

export class TurfMap {
  readonly root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private hgt = 0;
  private dpr = 1;
  private ro: ResizeObserver;
  private pointers = new Map<number, { x: number; y: number }>();
  private moved = 0;
  private pinch: { d: number; mpp: number } | null = null;
  /** 選んだ丁目（場の丁目の番号） */
  selected: number | null = null;
  /** 丁目を押した（場の外なら null） */
  onPick: (chome: number | null) => void = () => {};
  /** 見え方が変わった（画面を描き直しても同じ所を出すため） */
  onView: (v: TurfView) => void = () => {};

  constructor(
    parent: HTMLElement,
    private data: TurfMapData,
    public view: TurfView | null,
  ) {
    this.root = document.createElement("div");
    this.root.className = "turf-map";
    parent.appendChild(this.root);
    this.canvas = document.createElement("canvas");
    this.canvas.className = "turf-canvas";
    this.root.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;
    const zoom = document.createElement("div");
    zoom.className = "turf-zoom";
    this.root.appendChild(zoom);
    for (const [label, f, aria] of [["＋", 0.5, "拡大"], ["－", 2, "縮小"]] as const) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn";
      b.textContent = label;
      b.setAttribute("aria-label", tr(aria));
      b.addEventListener("click", () => this.zoomBy(f));
      zoom.appendChild(b);
    }
    this.bind();
    this.ro = new ResizeObserver(() => {
      if (!this.canvas.isConnected) {
        this.ro.disconnect();
        return;
      }
      this.resize();
    });
    this.ro.observe(this.canvas);
  }

  /** 配達員の位置を替えて描き直す（配達員のタブで 2 秒ごと） */
  setCrew(crew: TurfMapData["crew"]) {
    this.data = { ...this.data, crew };
    this.draw();
  }

  /** 丁目を選んで、その丁目を真ん中に */
  focus(chome: number) {
    const c = this.data.arena.chomes[chome];
    if (!c || !this.view) return;
    this.selected = chome;
    this.view = { ...this.view, cx: c.x, cz: c.z, mpp: Math.min(this.view.mpp, 8) };
    this.onView(this.view);
    this.draw();
  }

  private resize() {
    const b = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = b.width;
    this.hgt = b.height;
    this.canvas.width = Math.round(b.width * this.dpr);
    this.canvas.height = Math.round(b.height * this.dpr);
    if (!this.view && this.w > 0) {
      this.view = fitTurfView(this.data, this.w, this.hgt);
      this.onView(this.view);
    }
    this.draw();
  }

  private zoomBy(f: number) {
    if (!this.view) return;
    this.view = { ...this.view, mpp: Math.min(40, Math.max(1, this.view.mpp * f)) };
    this.onView(this.view);
    this.draw();
  }

  private bind() {
    const c = this.canvas;
    c.addEventListener("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) this.moved = 0;
      if (this.pointers.size === 2 && this.view) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mpp: this.view.mpp };
      }
    });
    c.addEventListener("pointermove", (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p || !this.view) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.pinch && this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 0) this.view = { ...this.view, mpp: Math.min(40, Math.max(1, (this.pinch.mpp * this.pinch.d) / d)) };
        this.moved += 10;
      } else {
        this.moved += Math.abs(dx) + Math.abs(dy);
        this.view = { ...this.view, cx: this.view.cx - dx * this.view.mpp, cz: this.view.cz - dy * this.view.mpp };
      }
      this.draw();
    });
    const up = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        if (this.moved < 6 && e.type === "pointerup") this.pick(e);
        if (this.view) this.onView(this.view);
      }
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.zoomBy(e.deltaY > 0 ? 1.25 : 0.8);
      },
      { passive: false },
    );
  }

  private pick(e: PointerEvent) {
    const v = this.view;
    if (!v) return;
    const b = this.canvas.getBoundingClientRect();
    const x = v.cx + (e.clientX - b.left - this.w / 2) * v.mpp;
    const z = v.cz + (e.clientY - b.top - this.hgt / 2) * v.mpp;
    const r = this.data.arena.raster;
    const i = Math.floor((x - r.x0) / r.cell);
    const j = Math.floor((z - r.z0) / r.cell);
    const k = i >= 0 && j >= 0 && i < r.nx && j < r.nz ? r.idx[j * r.nx + i] : -1;
    this.selected = k >= 0 ? k : null;
    this.draw();
    this.onPick(this.selected);
  }

  draw() {
    const v = this.view;
    const ctx = this.ctx;
    if (!v || this.w <= 0) return;
    const { w, hgt: h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#1b222c";
    ctx.fillRect(0, 0, w, h);
    const sx = (x: number) => w / 2 + (x - v.cx) / v.mpp;
    const sy = (z: number) => h / 2 + (z - v.cz) / v.mpp;
    const r = this.data.arena.raster;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(paint(this.data), sx(r.x0), sy(r.z0), (r.nx * r.cell) / v.mpp, (r.nz * r.cell) / v.mpp);
    // 営業所の届く範囲（点線）とチラシの範囲（薄い緑）
    for (const g of this.data.rings) {
      if (g.flyer > 0) {
        ctx.beginPath();
        ctx.arc(sx(g.x), sy(g.z), g.flyer / v.mpp, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(95, 227, 160, 0.16)";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(sx(g.x), sy(g.z), g.reach / v.mpp, 0, Math.PI * 2);
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 営業所（自分の物は大きく白の縁）
    for (const d of this.data.depots) {
      const s = d.mine ? 6 : 4;
      ctx.fillStyle = d.color;
      ctx.fillRect(sx(d.x) - s, sy(d.z) - s, s * 2, s * 2);
      ctx.lineWidth = d.mine ? 2 : 1;
      ctx.strokeStyle = d.mine ? "#ffffff" : "#10141a";
      ctx.strokeRect(sx(d.x) - s, sy(d.z) - s, s * 2, s * 2);
    }
    // 取った（白の丸に＋）・取られた（黒の丸に−）
    for (const k of this.data.marks) {
      const [x, y] = [sx(k.x), sy(k.z)];
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fillStyle = k.took ? "#ffffff" : "#202020";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = k.took ? "#202020" : "#ffffff";
      ctx.stroke();
      ctx.fillStyle = k.took ? "#202020" : "#ffffff";
      ctx.fillRect(x - 4, y - 1, 8, 2);
      if (k.took) ctx.fillRect(x - 1, y - 4, 2, 8);
    }
    // 働く辺りの指示: 黄色の点線の円（選んでいる人の物は濃く）と人数
    for (const a of this.data.areas ?? []) {
      const [x, y] = [sx(a.x), sy(a.z)];
      ctx.beginPath();
      ctx.arc(x, y, Math.max(8, a.r / v.mpp), 0, Math.PI * 2);
      ctx.fillStyle = a.sel ? "rgba(255, 210, 63, 0.18)" : "rgba(255, 210, 63, 0.07)";
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = a.sel ? 2.5 : 1.5;
      ctx.strokeStyle = a.sel ? "#ffd23f" : "rgba(255, 210, 63, 0.6)";
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#10141a";
      ctx.strokeText(a.label, x, y - Math.max(8, a.r / v.mpp) - 4);
      ctx.fillStyle = "#ffd23f";
      ctx.fillText(a.label, x, y - Math.max(8, a.r / v.mpp) - 4);
      ctx.textAlign = "start";
    }
    // 雇った配達員（選んでいる人は大きく、上に）
    for (const c of [...(this.data.crew ?? [])].sort((p, q) => Number(p.sel) - Number(q.sel))) drawCrewMark(ctx, sx(c.x), sy(c.z), c.sel ? 10 : 7, c.img, c.sel ? "#ffd23f" : c.color, c.sel ? 2.5 : 1.8);
    // 選んだ丁目: 黄色の輪と名前
    const sel = this.selected !== null ? this.data.arena.chomes[this.selected] : null;
    if (sel) {
      const [x, y] = [sx(sel.x), sy(sel.z)];
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ffd23f";
      ctx.stroke();
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#10141a";
      const label = nm(sel.name);
      ctx.strokeText(label, x, y - 15);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, x, y - 15);
      ctx.textAlign = "start";
    }
  }
}
