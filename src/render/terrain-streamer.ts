// 地形タイルの出し入れ（モック仕様 5.1）。近景 256m・中景 1,024m・遠景 4,096m・最遠景 8,192m の4段。
// 4 分木のように、近いタイルを子（4×4。最遠景は 2×2）に分ける。子がそろうまでは親を表示して穴を作らない。
// 頂点計算は Worker。1フレームに取り付ける数・破棄する数に上限を置き、古い依頼の結果は捨てる。

import type { Towns } from "./towns.ts";
import * as THREE from "three";
import { Terrain, type TerrainLike } from "../shared/world/terrain.ts";
import { type WorldChoice, workerInit } from "../world-choice.ts";
import { rectDist, type RoadClient } from "../workers/road-client.ts";
import { buildTile, type PackedRoads, ROAD_BLEND, ROAD_FLAT, type TileInput, type TileOutput } from "../workers/terrain-tile.ts";
import type { TerrainRequest, TerrainResponse } from "../workers/terrain.worker.ts";

export interface LevelSpec {
  size: number;
  cells: number;
  skirt: number;
  /** 道路に合わせるか（合わせる段は道路の読み込みを待つ） */
  conform: boolean;
}

export const LEVELS: LevelSpec[] = [
  { size: 256, cells: 32, skirt: 6, conform: true },
  { size: 1024, cells: 32, skirt: 30, conform: true },
  { size: 4096, cells: 32, skirt: 120, conform: false },
  // 最遠景（256m 格子）。遠景の 128m 格子を 24km 先まで描くと、地形の三角形の半分を占めたため（北海道の草案 25 章）
  { size: 8192, cells: 32, skirt: 240, conform: false },
];
const TOP = LEVELS.length - 1;

export interface TerrainRanges {
  /** 地形を描く範囲 */
  far: number;
  /** 最遠景タイルを遠景に分ける距離 */
  splitTop: number;
  /** 遠景タイルを中景に分ける距離 */
  splitFar: number;
  /** 中景タイルを近景に分ける距離 */
  splitMid: number;
}

export const RANGES_STANDARD: TerrainRanges = { far: 24000, splitTop: 6000, splitFar: 2600, splitMid: 600 };
export const RANGES_LIGHT: TerrainRanges = { far: 12000, splitTop: 3500, splitFar: 1800, splitMid: 380 };

interface Tile {
  key: string;
  level: number;
  tx: number;
  tz: number;
  mesh: THREE.Mesh | null;
  pending: boolean;
  /** 依頼の番号（古い結果を捨てるため） */
  req: number;
}

const keyOf = (l: number, tx: number, tz: number) => `${l}:${tx}:${tz}`;

export class TerrainStreamer {
  readonly group = new THREE.Group();
  /** 川・湖の水面（北海道の世界）。海面の平面（environment.ts）と同じ見た目 */
  // 水面は濡れも積雪も付けない（weather-surface.ts）
  private readonly waterMaterial = Object.assign(new THREE.MeshStandardMaterial({ color: "#3f7f9f", roughness: 0.22, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { userData: { noWeather: true } });
  private tiles = new Map<string, Tile>();
  private workers: Worker[] = [];
  private busy: number[] = [];
  private queue: Tile[] = [];
  private ready: { tile: Tile; out: TileOutput; req: number }[] = [];
  private releaseQueue: THREE.Mesh[] = [];
  private reqSeq = 1;
  private reqTile = new Map<number, Tile>();
  private fallback: TerrainLike | null = null;
  ranges: TerrainRanges = RANGES_STANDARD;
  /** 植生の密度の倍率（軽量で半分） */
  vegDensity = 1;
  /** 町・喫茶店の敷地（あれば植生を避ける） */
  towns: Towns | null = null;
  /** 見た目だけの道（北海道の世界。real-streets.ts）。地形をこれにも合わせる */
  extraRoads: ((r: { x0: number; z0: number; x1: number; z1: number }, margin: number, stride: number) => PackedRoads | null) | null = null;
  /** 1フレームに取り付ける数・破棄する数 */
  attachPerFrame = 4;
  releasePerFrame = 6;
  readonly buildMs: number[] = [];
  workerError: string | null = null;
  private lastCx = NaN;
  private lastCz = NaN;
  private visibleKeys = new Set<string>();
  private originX = 0;
  private originZ = 0;

  constructor(
    private seed: number,
    private material: THREE.Material,
    private roads: RoadClient,
    /** 北海道の世界（省くと生成の世界） */
    private world?: WorldChoice,
  ) {
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL("../workers/terrain.worker.ts", import.meta.url), { type: "module" });
        w.onmessage = (ev: MessageEvent<TerrainResponse>) => this.onMessage(i, ev.data);
        w.onerror = (e) => {
          e.preventDefault();
          this.failWorkers(e.message);
        };
        w.postMessage({ type: "init", seed, ...workerInit(this.world) } satisfies TerrainRequest);
        this.workers.push(w);
        this.busy.push(0);
      }
    } catch (e) {
      this.failWorkers(String(e));
    }
    if (!this.workers.length) this.fallback = this.world?.local?.terrain ?? new Terrain(seed);
  }

  private failWorkers(message: string) {
    this.workerError = message;
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.busy = [];
    this.fallback = this.world?.local?.terrain ?? new Terrain(this.seed);
    this.lastCx = NaN;
    // 依頼中のものは依頼し直す
    for (const t of this.reqTile.values()) {
      t.pending = false;
    }
    this.reqTile.clear();
  }

  destroy() {
    for (const w of this.workers) w.terminate();
    for (const t of this.tiles.values()) if (t.mesh) this.disposeMesh(t.mesh);
    for (const m of this.releaseQueue) this.disposeMesh(m);
  }

  setOrigin(x: number, z: number) {
    this.originX = x;
    this.originZ = z;
    for (const t of this.tiles.values()) if (t.mesh) this.place(t);
  }

  private place(t: Tile) {
    const size = LEVELS[t.level].size;
    t.mesh!.position.set(t.tx * size - this.originX, 0, t.tz * size - this.originZ);
    t.mesh!.updateMatrix();
  }

  /** 段 l のタイルを子に分ける距離（近景は分けない） */
  private splitAt(l: number): number {
    const r = this.ranges;
    return l === 3 ? r.splitTop : l === 2 ? r.splitFar : l === 1 ? r.splitMid : -1;
  }

  /** 表示するタイルの葉と、その祖先（予備として読み込む）を決める */
  private desired(cx: number, cz: number): { leaves: string[]; all: Map<string, number> } {
    const leaves: string[] = [];
    const all = new Map<string, number>();
    const visit = (l: number, tx: number, tz: number) => {
      const s = LEVELS[l].size;
      const d = rectDist({ x0: tx * s, z0: tz * s, x1: (tx + 1) * s, z1: (tz + 1) * s }, cx, cz);
      if (l === TOP && d > this.ranges.far) return;
      all.set(keyOf(l, tx, tz), d);
      if (d > this.splitAt(l)) {
        leaves.push(keyOf(l, tx, tz));
        return;
      }
      const f = s / LEVELS[l - 1].size;
      for (let z = tz * f; z < tz * f + f; z++) for (let x = tx * f; x < tx * f + f; x++) visit(l - 1, x, z);
    };
    const T = LEVELS[TOP].size;
    const far = this.ranges.far;
    for (let tz = Math.floor((cz - far) / T); tz <= Math.floor((cz + far) / T); tz++)
      for (let tx = Math.floor((cx - far) / T); tx <= Math.floor((cx + far) / T); tx++) visit(TOP, tx, tz);
    return { leaves, all };
  }

  /** 毎フレーム呼ぶ。カメラの世界座標 (cx, cz) */
  update(cx: number, cz: number) {
    const moved = !(Math.abs(cx - this.lastCx) < 16 && Math.abs(cz - this.lastCz) < 16);
    if (moved) {
      this.lastCx = cx;
      this.lastCz = cz;
      const { all } = this.desired(cx, cz);
      // 要らなくなったタイルを破棄の列へ
      for (const [key, t] of this.tiles) {
        if (all.has(key)) continue;
        if (t.mesh) this.releaseQueue.push(t.mesh);
        t.mesh = null;
        if (t.pending) this.reqTile.delete(t.req);
        this.tiles.delete(key);
      }
      // 新しく要るタイルを作る（遠い段から、近い順）
      const order = [...all.entries()].sort((a, b) => a[1] - b[1]);
      for (const [key] of order) {
        if (this.tiles.has(key)) continue;
        const [l, tx, tz] = key.split(":").map(Number);
        this.tiles.set(key, { key, level: l, tx, tz, mesh: null, pending: false, req: 0 });
      }
      this.queue = [...this.tiles.values()]
        .filter((t) => !t.mesh && !t.pending)
        .sort((a, b) => (all.get(a.key)! - all.get(b.key)!) || a.level - b.level);
    }
    this.dispatch();
    this.attach();
    this.release();
    if (moved || this.dirtyVisible) this.updateVisibility(cx, cz);
  }

  private dirtyVisible = true;

  private dispatch() {
    if (this.fallback) {
      // Worker が使えない時は1フレームに1枚だけメインスレッドで作る
      const t = this.nextReady();
      if (!t) return;
      const req = this.reqSeq++;
      const t0 = performance.now();
      const out = buildTile(this.fallback, this.input(t));
      this.buildMs.push(performance.now() - t0);
      this.ready.push({ tile: t, out, req });
      t.req = req;
      t.pending = true;
      return;
    }
    for (let w = 0; w < this.workers.length; w++) {
      while (this.busy[w] < 2) {
        const t = this.nextReady();
        if (!t) return;
        const req = this.reqSeq++;
        t.req = req;
        t.pending = true;
        this.reqTile.set(req, t);
        this.busy[w]++;
        this.workers[w].postMessage({ type: "tile", id: req, input: this.input(t) } satisfies TerrainRequest);
      }
    }
  }

  /** 列の先頭から、道路の読み込みを待たずに作れるタイル */
  private nextReady(): Tile | null {
    for (let i = 0; i < this.queue.length; i++) {
      const t = this.queue[i];
      if (t.mesh || t.pending || !this.tiles.has(t.key)) {
        this.queue.splice(i--, 1);
        continue;
      }
      const spec = LEVELS[t.level];
      if (spec.conform && !this.roads.ready(this.tileRect(t, ROAD_FLAT + ROAD_BLEND + spec.size / spec.cells + 8))) continue;
      // 建物の敷地が決まるまで待つ（植生を敷地に置かないため）
      if (t.level < 2 && this.towns && !this.towns.ready(this.tileRect(t))) continue;
      this.queue.splice(i, 1);
      return t;
    }
    return null;
  }

  private tileRect(t: Tile, margin = 0) {
    const s = LEVELS[t.level].size;
    return { x0: t.tx * s - margin, z0: t.tz * s - margin, x1: (t.tx + 1) * s + margin, z1: (t.tz + 1) * s + margin };
  }

  /** 走る道と、見た目だけの道（あれば）を 1 つに詰める */
  private packRoads(t: Tile, step: number): PackedRoads {
    const r = this.tileRect(t);
    const stride = t.level === 0 ? 1 : 2;
    const a = this.roads.pack(r, ROAD_FLAT + ROAD_BLEND + step + 8, stride);
    const b = this.extraRoads?.(r, 20 + step, stride);
    if (!b) return a;
    const pts = new Float32Array(a.pts.length + b.pts.length);
    pts.set(a.pts);
    pts.set(b.pts, a.pts.length);
    const na = a.starts[a.starts.length - 1];
    const starts = new Int32Array(a.starts.length + b.starts.length - 1);
    starts.set(a.starts.subarray(0, a.starts.length - 1));
    for (let i = 0; i < b.starts.length; i++) starts[a.starts.length - 1 + i] = b.starts[i] + na;
    return { pts, starts };
  }

  private input(t: Tile): TileInput {
    const spec = LEVELS[t.level];
    const step = spec.size / spec.cells;
    return {
      x0: t.tx * spec.size,
      z0: t.tz * spec.size,
      size: spec.size,
      cells: spec.cells,
      skirt: spec.skirt,
      roads: spec.conform ? this.packRoads(t, step) : null,
      uvRepeat: 16,
      lots: t.level < 2 && this.towns ? this.towns.lotsIn(this.tileRect(t)) : null,
      districts: t.level < 2 && this.towns ? this.towns.surfacesIn(this.tileRect(t, step)) : null,
      vegDetail: t.level === 0 ? 2 : t.level === 1 ? 1 : 0,
      vegDensity: this.vegDensity,
      waterSheet: !!this.world?.local,
      townBlend: !!this.world?.local,
    };
  }

  private onMessage(w: number, msg: TerrainResponse) {
    this.busy[w] = Math.max(0, this.busy[w] - 1);
    const t = this.reqTile.get(msg.id);
    this.reqTile.delete(msg.id);
    if (msg.type === "error") {
      console.error("terrain worker", msg.message);
      if (t) t.pending = false;
      return;
    }
    this.buildMs.push(msg.ms);
    if (this.buildMs.length > 2000) this.buildMs.splice(0, 1000);
    // 古い依頼（もう要らないタイル）の結果は捨てる
    if (!t || t.req !== msg.id || !this.tiles.has(t.key)) return;
    this.ready.push({ tile: t, out: msg.out, req: msg.id });
  }

  private attach() {
    let n = 0;
    while (this.ready.length && n < this.attachPerFrame) {
      const { tile, out, req } = this.ready.shift()!;
      if (tile.req !== req || !this.tiles.has(tile.key)) continue;
      tile.pending = false;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(out.position, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(out.normal, 3));
      g.setAttribute("color", new THREE.BufferAttribute(out.color, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(out.uv, 2));
      g.setAttribute("field", new THREE.BufferAttribute(out.field, 4));
      g.setIndex(new THREE.BufferAttribute(out.index, 1));
      const s = LEVELS[tile.level].size;
      g.boundingBox = new THREE.Box3(new THREE.Vector3(0, out.minY - LEVELS[tile.level].skirt, 0), new THREE.Vector3(s, out.maxY, s));
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, this.material);
      mesh.name = "terrain";
      mesh.userData.tile = tile.key;
      mesh.userData.level = tile.level;
      mesh.userData.veg = out.veg;
      mesh.userData.empty = out.index.length === 0 && !out.water?.length;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      if (out.water?.length) {
        // 川・湖の水面（北海道の世界）。地形のメッシュの子にして、出し入れ・破棄を一緒にする
        const wg = new THREE.BufferGeometry();
        wg.setAttribute("position", new THREE.BufferAttribute(out.water, 3));
        wg.computeVertexNormals();
        const wm = new THREE.Mesh(wg, this.waterMaterial);
        wm.name = "terrain:water";
        wm.receiveShadow = true;
        mesh.add(wm);
      }
      tile.mesh = mesh;
      this.place(tile);
      mesh.updateMatrix();
      mesh.visible = false;
      this.group.add(mesh);
      this.dirtyVisible = true;
      n++;
    }
  }

  private release() {
    for (let i = 0; i < this.releasePerFrame && this.releaseQueue.length; i++) this.disposeMesh(this.releaseQueue.shift()!);
  }

  /**
   * 描いている近景のタイルの地面の高さ（タイルの格子と三角形の対角線から。terrain-tile.ts の頂点・三角形の並びと同じ）。
   * 近景のタイルが出ていない所は null。光線を当てるより速い（北海道の草案 23 章）
   */
  heightAt(x: number, z: number): number | null {
    const spec = LEVELS[0];
    const tx = Math.floor(x / spec.size);
    const tz = Math.floor(z / spec.size);
    const t = this.tiles.get(keyOf(0, tx, tz));
    const m = t?.mesh;
    if (!m || !m.visible) return null;
    const P = m.geometry.getAttribute("position").array as Float32Array;
    const N = spec.cells + 1;
    const step = spec.size / spec.cells;
    const fx = (x - tx * spec.size) / step;
    const fz = (z - tz * spec.size) / step;
    const i = Math.max(0, Math.min(spec.cells - 1, Math.floor(fx)));
    const j = Math.max(0, Math.min(spec.cells - 1, Math.floor(fz)));
    const u = fx - i;
    const v = fz - j;
    const ha = P[(j * N + i) * 3 + 1];
    const hb = P[(j * N + i + 1) * 3 + 1];
    const hc = P[((j + 1) * N + i) * 3 + 1];
    const hd = P[((j + 1) * N + i + 1) * 3 + 1];
    if ((i + j) & 1) return u + v <= 1 ? ha + (hb - ha) * u + (hc - ha) * v : hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
    return v >= u ? ha + (hd - hc) * u + (hc - ha) * v : ha + (hb - ha) * u + (hd - hb) * v;
  }

  private disposeMesh(m: THREE.Mesh) {
    this.group.remove(m);
    m.geometry.dispose();
    for (const c of m.children) if (c instanceof THREE.Mesh) c.geometry.dispose();
  }

  /** 表示: 子がすべてそろっている所は子、そうでなければ親（親もなければそろっている子だけ） */
  private updateVisibility(cx: number, cz: number) {
    this.dirtyVisible = false;
    const { leaves } = this.desired(cx, cz);
    const leafSet = new Set(leaves);
    const show = new Set<string>();
    const readyMesh = (k: string) => !!this.tiles.get(k)?.mesh;
    // 最遠景タイルごとに決める
    const topKeys = new Set<string>();
    for (const k of leaves) {
      const [l, tx, tz] = k.split(":").map(Number);
      const f = LEVELS[TOP].size / LEVELS[l].size;
      topKeys.add(keyOf(TOP, Math.floor(tx / f), Math.floor(tz / f)));
    }
    const cover = (l: number, tx: number, tz: number): string[] | null => {
      const k = keyOf(l, tx, tz);
      if (leafSet.has(k)) return readyMesh(k) ? [k] : null;
      if (l === 0) return null;
      const out: string[] = [];
      let complete = true;
      const f = LEVELS[l].size / LEVELS[l - 1].size;
      for (let z = tz * f; z < tz * f + f; z++)
        for (let x = tx * f; x < tx * f + f; x++) {
          const c = cover(l - 1, x, z);
          if (c) out.push(...c);
          else complete = false;
        }
      if (complete) return out;
      if (readyMesh(k)) return [k];
      // 親もない時は、そろっている子だけを出す（起動直後）
      return out.length ? out : null;
    };
    for (const fk of topKeys) {
      const [, fx, fz] = fk.split(":").map(Number);
      cover(TOP, fx, fz)?.forEach((k) => show.add(k));
    }
    // 全部が海面の下のタイル（描く三角形が無い）は出さない
    for (const t of this.tiles.values()) if (t.mesh) t.mesh.visible = show.has(t.key) && !t.mesh.userData.empty;
    this.visibleKeys = show;
  }

  /** 表示している近景・中景のタイルの植生（世界座標の左上つき） */
  vegetationTiles(): { key: string; level: number; ox: number; oz: number; veg: Float32Array }[] {
    const out: { key: string; level: number; ox: number; oz: number; veg: Float32Array }[] = [];
    for (const t of this.tiles.values()) {
      if (!t.mesh || !t.mesh.visible || t.level > 1) continue;
      const veg = t.mesh.userData.veg as Float32Array | undefined;
      if (!veg || !veg.length) continue;
      const size = LEVELS[t.level].size;
      out.push({ key: t.key, level: t.level, ox: t.tx * size, oz: t.tz * size, veg });
    }
    return out;
  }

  /** 計測用 */
  stats() {
    let meshes = 0;
    let pending = 0;
    let waitingRoads = 0;
    for (const t of this.tiles.values()) {
      if (t.mesh) meshes++;
      if (t.pending) pending++;
    }
    for (const t of this.queue) if (LEVELS[t.level].conform) waitingRoads++;
    return {
      tiles: this.tiles.size,
      meshes,
      visible: this.visibleKeys.size,
      pending,
      queued: this.queue.length,
      waitingRoads,
      ready: this.ready.length,
      releasing: this.releaseQueue.length,
      byLevel: LEVELS.map((_, l) => l).map((l) => [...this.visibleKeys].filter((k) => k.startsWith(`${l}:`)).length),
    };
  }

  /** 近くのタイルがすべて表示されているか（起動・検査の待ち合わせ用） */
  settled(): boolean {
    const s = this.stats();
    return s.pending === 0 && s.queued === 0 && s.ready === 0 && this.visibleKeys.size > 0 && [...this.tiles.values()].every((t) => !!t.mesh);
  }
}
