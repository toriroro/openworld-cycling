// 小地図（モック仕様 7.4）: 円形。近くの道路（走った区間は太く）、喫茶店、行き先の向き。
// 向きは設定で選ぶ（2026-12-03）: 北が上（既定。地図は回らず、自分の矢印が回る）か、進む向きが上（地図が回り、縁に N）。
// 押すと世界地図を開く。sim の状態は読むだけ。

import type { Poi, Road } from "../shared/world/types.ts";
import { drawCrewMark } from "./crew-face.ts";
import type { RiddenLog } from "../sim/ridden.ts";
import { platform } from "../platform/index.ts";
import { drawLandmark, drawPlant, REST_COLORS, ROUTE_COLOR, spaced, TARGET_COLORS } from "./world-map.ts";
import { L, tr } from "../shared/i18n.ts";

const RIDDEN = "#ff8a1f";
const ROAD = "rgba(245,245,240,0.85)";

export interface MinimapInput {
  roads: Iterable<{ road: Road; bounds: { x0: number; z0: number; x1: number; z1: number } }>;
  pois: Iterable<Poi>;
  ridden: RiddenLog;
  /** 立ち寄った店 */
  stamped: Set<string>;
  x: number;
  z: number;
  dx: number;
  dz: number;
  goal: { x: number; z: number } | null;
  /** 名所の印（円の中だけ描く） */
  landmarks?: { x: number; z: number; visited: boolean; goal: boolean }[];
  /** 仕事の印（道端の頼み事の人・旗の家。配達の草案 16 章）。円の中だけ描く */
  work?: { x: number; z: number }[];
  /** 体力を戻す所（配達の草案 28 章）: 自販機は水色の小さな点、店は橙の丸に白い縁 */
  rests?: { x: number; z: number; kind: "vending" | "gyudon" | "teishoku" | "bike" | "car" | "garage" | "jobs" }[];
  /** 工場・倉庫（店の仕入れの受け取り。業態の草案 16 章）: 紫の角の丸い四角 */
  plants?: { x: number; z: number }[];
  /** 配達の行き先（受け取り・届け先）。円の外なら縁に出す（配達の草案 26 章） */
  targets?: { x: number; z: number; kind: "pickup" | "dropoff"; active: boolean; preview?: boolean }[];
  /** 行き先までの経路の線（世界座標 x, z の交互の並び） */
  route?: number[] | null;
  /** 巡回しているパトカー（赤い☆。円の中だけ描く。2026-12-03） */
  police?: readonly { x: number; z: number }[];
  /** 面接できる所（雇用の草案 13.5）。緑の丸に「面」。円の外なら縁に出す */
  interviews?: readonly { x: number; z: number }[];
  /** 雇った配達員（顔の丸。円の中だけ描く。2026-12-04 のユーザーの指定） */
  crew?: readonly { x: number; z: number; img: HTMLImageElement; color: string }[];
  /** 今走っているほかの人（島で一緒に走る草案 O10）。所属の業者の色の小さな丸 */
  others?: readonly { x: number; z: number; color: string }[];
  /** 島にいる人数（自分を含む） */
  online?: number;
}

/** 小地図の半径 (m) の段（配達の草案 27 章）。＋で近く、－で遠く */
export const MINIMAP_RANGES = [200, 350, 700, 1200, 2000] as const;
const RANGE_KEY = "minimap-range";

export class Minimap {
  /** 小地図と＋－のボタンを入れる枠（置き場所は CSS の .minimap-wrap） */
  readonly wrap: HTMLDivElement;
  readonly root: HTMLButtonElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rangeEl: HTMLElement;
  private zoomIn: HTMLButtonElement;
  private zoomOut: HTMLButtonElement;
  private rangeTimer = 0;
  /** 半径に入れる距離 (m) */
  radiusM = 700;
  /** 向き: 北が上（north）か、進む向きが上（heading） */
  orient: "north" | "heading" = "north";

  constructor(parent: HTMLElement, onTap: () => void) {
    this.wrap = document.createElement("div");
    this.wrap.className = "minimap-wrap";
    this.root = document.createElement("button");
    this.root.type = "button";
    this.root.className = "minimap";
    this.root.setAttribute("aria-label", tr("地図を開く"));
    this.canvas = document.createElement("canvas");
    this.root.appendChild(this.canvas);
    this.wrap.appendChild(this.root);
    const zoom = document.createElement("div");
    zoom.className = "minimap-zoom";
    const btn = (text: string, label: string, step: number) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn minimap-zoom-btn";
      b.textContent = text;
      b.setAttribute("aria-label", tr(label));
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.step(step);
      });
      zoom.appendChild(b);
      return b;
    };
    this.zoomIn = btn("＋", "小地図を近く", -1);
    this.zoomOut = btn("－", "小地図を遠く", 1);
    this.wrap.appendChild(zoom);
    this.rangeEl = document.createElement("div");
    this.rangeEl.className = "minimap-range hidden";
    this.wrap.appendChild(this.rangeEl);
    parent.appendChild(this.wrap);
    this.ctx = this.canvas.getContext("2d")!;
    this.root.addEventListener("click", onTap);
    this.updateButtons();
    void platform.storage.load(RANGE_KEY).then((t) => {
      const v = Number(t);
      if (t && (MINIMAP_RANGES as readonly number[]).includes(v)) {
        this.radiusM = v;
        this.updateButtons();
      }
    });
  }

  /** 半径を 1 段変える（-1 で近く、1 で遠く）。端末に覚える */
  step(dir: number) {
    const i = Math.max(0, MINIMAP_RANGES.findIndex((r) => r >= this.radiusM));
    const next = MINIMAP_RANGES[Math.max(0, Math.min(MINIMAP_RANGES.length - 1, i + dir))];
    this.radiusM = next;
    this.updateButtons();
    void platform.storage.save(RANGE_KEY, String(next));
    // 変えた時だけ、半径を少しの間出す
    this.rangeEl.textContent = L(next >= 1000 ? `半径 ${next / 1000} km` : `半径 ${next} m`, next >= 1000 ? `Radius ${next / 1000} km` : `Radius ${next} m`);
    this.rangeEl.classList.remove("hidden");
    clearTimeout(this.rangeTimer);
    this.rangeTimer = window.setTimeout(() => this.rangeEl.classList.add("hidden"), 1500);
  }

  private updateButtons() {
    this.zoomIn.disabled = this.radiusM <= MINIMAP_RANGES[0];
    this.zoomOut.disabled = this.radiusM >= MINIMAP_RANGES[MINIMAP_RANGES.length - 1];
  }

  draw(m: MinimapInput) {
    const r = this.root.getBoundingClientRect();
    if (r.width === 0) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = Math.round(r.width * dpr);
    // 高さも見る（canvas の既定は 300×150 なので、幅がたまたま 300 の時に高さが 150 のまま残っていた）
    // 円の外に MINIMAP_PAD の余白を取る（円の外の行き先の印を縁の線の上に置いた時、外へはみ出す半分が切れないように。
    // CSS で canvas を上下左右に 6px ずつ広げてある）。描く座標は円の左上を 0 にしたまま
    // 余白は canvas と円の幅の差から取る（HUD が縮められていても合う）
    const cw = this.canvas.getBoundingClientRect().width;
    const pad = Math.max(0, ((cw - r.width) / 2) * dpr);
    const P = Math.round(W + 2 * pad);
    if (this.canvas.width !== P || this.canvas.height !== P) {
      this.canvas.width = P;
      this.canvas.height = P;
    }
    const ctx = this.ctx;
    const R = W / 2;
    const k = R / this.radiusM;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, P, P);
    ctx.setTransform(1, 0, 0, 1, pad, pad);
    ctx.save();
    ctx.beginPath();
    ctx.arc(R, R, R - 1, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(22,30,26,0.78)";
    ctx.fill();
    ctx.clip();
    // 世界 (x, z) → 画面。北が上: 北 (−z) が上、東 (+x) が右（世界地図と同じ）。
    // 進む向きが上: 前 (dx, dz) が上 (−y)、右 (−dz, dx) が右 (+x)。回すのは位置だけで、印や字は立てたまま描く
    const heading = this.orient === "heading";
    const fx = heading ? m.dx : 0, fz = heading ? m.dz : -1;
    const toScreen = (x: number, z: number): [number, number] => {
      const ox = x - m.x, oz = z - m.z;
      const right = ox * -fz + oz * fx;
      const fwd = ox * fx + oz * fz;
      return [R + right * k, R - fwd * k];
    };
    const near = (b: { x0: number; z0: number; x1: number; z1: number }) =>
      b.x1 >= m.x - this.radiusM && b.x0 <= m.x + this.radiusM && b.z1 >= m.z - this.radiusM && b.z0 <= m.z + this.radiusM;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const roads: Road[] = [];
    for (const e of m.roads) if (near(e.bounds)) roads.push(e.road);
    // 道路（細く）
    ctx.strokeStyle = ROAD;
    for (const road of roads) {
      ctx.lineWidth = Math.max(1.5, road.width * k * 0.9) * (road.cls <= 1 ? 1.2 : 1);
      ctx.beginPath();
      const P = road.points;
      const n = P.length / 3;
      const step = 4;
      for (let i = 0; i < n; i += step) {
        const [sx, sy] = toScreen(P[i * 3] + road.origin[0], P[i * 3 + 2] + road.origin[1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      const [ex, ey] = toScreen(P[(n - 1) * 3] + road.origin[0], P[(n - 1) * 3 + 2] + road.origin[1]);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    // 走った区間（太く）
    ctx.strokeStyle = RIDDEN;
    for (const road of roads) {
      const runs = m.ridden.runs(road.id);
      if (!runs.length) continue;
      ctx.lineWidth = Math.max(3, road.width * k * 1.4);
      const P = road.points;
      const n = P.length / 3;
      const ds = road.length / (n - 1);
      for (const [s0, s1] of runs) {
        const i0 = Math.max(0, Math.floor(s0 / ds));
        const i1 = Math.min(n - 1, Math.ceil(s1 / ds));
        ctx.beginPath();
        for (let i = i0; i <= i1; i += 2) {
          const [sx, sy] = toScreen(P[i * 3] + road.origin[0], P[i * 3 + 2] + road.origin[1]);
          if (i === i0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
    }
    // 行き先までの経路
    const route = m.route;
    if (route && route.length >= 4) {
      ctx.beginPath();
      for (let i = 0; i < route.length; i += 2) {
        const [sx, sy] = toScreen(route[i], route[i + 1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = "rgba(4,24,32,0.9)";
      ctx.lineWidth = 6 * dpr;
      ctx.stroke();
      ctx.strokeStyle = ROUTE_COLOR;
      ctx.lineWidth = 3.4 * dpr;
      ctx.stroke();
    }
    // 喫茶店
    const byId = new Map(roads.map((rd) => [rd.id, rd]));
    for (const p of m.pois) {
      if (p.kind !== "cafe") continue;
      const rd = byId.get(p.road);
      if (!rd) continue;
      const P = rd.points;
      const n = P.length / 3;
      const i = Math.max(0, Math.min(n - 1, Math.round(p.s / (rd.length / (n - 1)))));
      const [sx, sy] = toScreen(P[i * 3] + rd.origin[0], P[i * 3 + 2] + rd.origin[1]);
      ctx.fillStyle = m.stamped.has(p.id) ? "#c98a3a" : "#8a4b16";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5 * dpr;
      const h = 5 * dpr;
      ctx.fillRect(sx - h, sy - h, h * 2, h * 2);
      ctx.strokeRect(sx - h, sy - h, h * 2, h * 2);
    }
    // 名所
    for (const lm of m.landmarks ?? []) {
      const [sx, sy] = toScreen(lm.x, lm.z);
      if ((sx - R) ** 2 + (sy - R) ** 2 > (R - 6 * dpr) ** 2) continue;
      drawLandmark(ctx, sx, sy, lm.visited, lm.goal, dpr * 0.8);
    }
    // 体力を戻す所
    for (const r of m.rests ?? []) {
      const [sx, sy] = toScreen(r.x, r.z);
      if ((sx - R) ** 2 + (sy - R) ** 2 > (R - 6 * dpr) ** 2) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, (r.kind === "vending" ? 2.2 : 3.6) * dpr, 0, Math.PI * 2);
      ctx.fillStyle = r.kind === "vending" ? REST_COLORS.vending : r.kind === "bike" || r.kind === "car" || r.kind === "garage" || r.kind === "jobs" ? REST_COLORS[r.kind] : REST_COLORS.shop;
      ctx.fill();
      if (r.kind !== "vending") {
        ctx.lineWidth = 1.2 * dpr;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }
    }
    // 工場・倉庫（拡大した段では、のこぎり屋根の形も描く）。重なる印は間引く
    const drawn: number[] = [];
    const ps = (this.radiusM <= 350 ? 4.5 : 3.2) * dpr;
    for (const p of m.plants ?? []) {
      const [sx, sy] = toScreen(p.x, p.z);
      if ((sx - R) ** 2 + (sy - R) ** 2 > (R - 6 * dpr) ** 2) continue;
      if (!spaced(drawn, sx, sy, ps * 2.6)) continue;
      drawPlant(ctx, sx, sy, ps, 1.2 * dpr);
    }
    // 仕事の印（橙の菱形）
    for (const w of m.work ?? []) {
      const [sx, sy] = toScreen(w.x, w.z);
      if ((sx - R) ** 2 + (sy - R) ** 2 > (R - 6 * dpr) ** 2) continue;
      const h = 4.5 * dpr;
      ctx.beginPath();
      ctx.moveTo(sx, sy - h * 1.3);
      ctx.lineTo(sx + h, sy);
      ctx.lineTo(sx, sy + h * 1.3);
      ctx.lineTo(sx - h, sy);
      ctx.closePath();
      ctx.fillStyle = "#ff8a1f";
      ctx.fill();
      ctx.strokeStyle = "#3a1a00";
      ctx.lineWidth = 1.2 * dpr;
      ctx.stroke();
    }
    ctx.restore();
    // 縁。円の外の行き先の印を縁の線に重ねて描くので、印より先に描く（2026-12-04 のユーザーの指定。前は印の後で、印が縁の内側に見えた）
    ctx.beginPath();
    ctx.arc(R, R, R - 1, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2 * dpr;
    ctx.stroke();
    // 行き先: 円の中なら印、外なら縁の線に重ねて
    if (m.goal) {
      let [gx, gy] = toScreen(m.goal.x, m.goal.z);
      const ddx = gx - R, ddy = gy - R;
      const d = Math.sqrt(ddx * ddx + ddy * ddy);
      // 円の外: 縁の線の上（内側にあると円の中の行き先と紛らわしい）
      const lim = R - 1;
      if (d > lim) {
        gx = R + (ddx / d) * lim;
        gy = R + (ddy / d) * lim;
      }
      ctx.beginPath();
      ctx.arc(gx, gy, 5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = "#2fd0ff";
      ctx.fill();
      ctx.strokeStyle = "#08202a";
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
    }
    // 面接できる所: 緑の丸に白い「面」。円の外なら縁の内側へ寄せる
    for (const p of m.interviews ?? []) {
      let [sx, sy] = toScreen(p.x, p.z);
      const ddx = sx - R, ddy = sy - R;
      const d = Math.sqrt(ddx * ddx + ddy * ddy);
      const lim = R - 8 * dpr;
      if (d > lim) {
        sx = R + (ddx / d) * lim;
        sy = R + (ddy / d) * lim;
      }
      ctx.beginPath();
      ctx.arc(sx, sy, 6.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = "#2fbf71";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4 * dpr;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.round(8 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(L("面", "I"), sx, sy + 0.5 * dpr);
      ctx.textAlign = "start";
      ctx.textBaseline = "alphabetic";
    }
    // 雇った配達員: 業者の色の縁の顔の丸
    for (const c of m.crew ?? []) {
      const [sx, sy] = toScreen(c.x, c.z);
      if ((sx - R) ** 2 + (sy - R) ** 2 > (R - 8 * dpr) ** 2) continue;
      drawCrewMark(ctx, sx, sy, 6 * dpr, c.img, c.color, 1.6 * dpr);
    }
    // ほかの人: 業者の色の小さな丸に濃い縁（自分の矢印・パトカーより下に）
    for (const o of m.others ?? []) {
      const [sx, sy] = toScreen(o.x, o.z);
      if ((sx - R) ** 2 + (sy - R) ** 2 > (R - 5 * dpr) ** 2) continue;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = o.color;
      ctx.fill();
      ctx.strokeStyle = "#101418";
      ctx.lineWidth = 1.4 * dpr;
      ctx.stroke();
    }
    // パトカー: 赤い☆に白い縁（道や印に埋もれないよう、行き先の前に描く）
    for (const c of m.police ?? []) {
      const [sx, sy] = toScreen(c.x, c.z);
      if ((sx - R) ** 2 + (sy - R) ** 2 > (R - 6 * dpr) ** 2) continue;
      const ro = 6.5 * dpr;
      const ri = ro * 0.45;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 ? ri : ro;
        if (i) ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
        else ctx.moveTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = "#ff2a2a";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.3 * dpr;
      ctx.stroke();
    }
    // 配達の行き先: 円の中なら丸、外なら縁に（いま向かっている方を後に描いて上に）。
    // 2026-12-03 に小さくした（丸が大きく、ほかの印が埋もれていた）
    for (const g of [...(m.targets ?? [])].sort((a, b) => Number(a.active) - Number(b.active))) {
      let [gx, gy] = toScreen(g.x, g.z);
      const ddx = gx - R, ddy = gy - R;
      const d = Math.sqrt(ddx * ddx + ddy * ddy);
      // 円の外: 縁の線の上（上の行き先と同じ。2026-12-04）
      const lim = R - 1;
      if (d > lim) {
        gx = R + (ddx / d) * lim;
        gy = R + (ddy / d) * lim;
      }
      // 配達アプリで選んだ注文（受ける前）: 白い地に色の太い輪（2026-12-02）
      if (g.preview) {
        ctx.beginPath();
        ctx.arc(gx, gy, 4.5 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = TARGET_COLORS[g.kind];
        ctx.lineWidth = 2.2 * dpr;
        ctx.stroke();
        continue;
      }
      ctx.beginPath();
      ctx.arc(gx, gy, (g.active ? 5 : 3.6) * dpr, 0, Math.PI * 2);
      ctx.fillStyle = TARGET_COLORS[g.kind];
      ctx.globalAlpha = g.active ? 1 : 0.6;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5 * dpr;
      ctx.stroke();
    }
    // 自分（中心の矢印）。北が上の時は進む向きへ回す
    ctx.save();
    ctx.translate(R, R);
    if (!heading) ctx.rotate(Math.atan2(m.dx, -m.dz));
    ctx.translate(-R, -R);
    ctx.beginPath();
    ctx.moveTo(R, R - 9 * dpr);
    ctx.lineTo(R + 6 * dpr, R + 6 * dpr);
    ctx.lineTo(R, R + 3 * dpr);
    ctx.lineTo(R - 6 * dpr, R + 6 * dpr);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 1.5 * dpr;
    ctx.stroke();
    ctx.restore();
    // 進む向きが上の時は、縁の北の所に N（字は立てたまま）
    if (heading) {
      const [nx, ny] = toScreen(m.x, m.z - this.radiusM);
      const ddx = nx - R, ddy = ny - R;
      const d = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
      const lim = R - 9 * dpr;
      const px = R + (ddx / d) * lim, py = R + (ddy / d) * lim;
      ctx.beginPath();
      ctx.arc(px, py, 7 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(16,20,18,0.9)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 1.2 * dpr;
      ctx.stroke();
      ctx.fillStyle = "#ff6b5a";
      ctx.font = `700 ${9 * dpr}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N", px, py + 0.5 * dpr);
    }
    // 島にいる人数（自分を含む。ほかに人がいる時だけ。島で一緒に走る草案 O10）
    if ((m.online ?? 0) > 1) {
      const text = L(`島に ${m.online} 人`, `${m.online} on island`);
      ctx.font = `700 ${9.5 * dpr}px system-ui, sans-serif`;
      const w = ctx.measureText(text).width + 10 * dpr;
      const y = R * 2 - 12 * dpr;
      ctx.fillStyle = "rgba(16,20,18,0.85)";
      ctx.beginPath();
      ctx.roundRect(R - w / 2, y - 7 * dpr, w, 14 * dpr, 7 * dpr);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, R, y + 0.5 * dpr);
    }
  }
}
