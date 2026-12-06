// 2D 地図（モック仕様 4.10）。移動と拡大縮小、標高の陰影・景観の色・海・結節点・道路（等級で太さ、勾配で色）・
// 橋・立ち寄り地点。道路を選ぶと縦断図と数値を出す。
// ゲーム内の世界地図（モック仕様 7.4）にも使う: game を渡すと、走った道を太く・未走行の道を細く描き、現在地・行き先・立ち寄った店を出し、
// 地図を押すと行き先の指定になる。

import { ROAD_CLASSES } from "../shared/world/constants.ts";
import { drawCrewMark } from "./crew-face.ts";
import type { Junction, Poi, RailLine, Road, WorldNode } from "../shared/world/types.ts";
import type { CrossingInfo, Rect } from "../shared/world/world.ts";
import type { RiddenLog } from "../sim/ridden.ts";
import { type AddressBook, shortAddress } from "../shared/world/address.ts";
import { L, lang, nm, tr } from "../shared/i18n.ts";
import { TILE_PX } from "../workers/map-tile.ts";
import { fmtDuration } from "./delivery-panel.ts";
import type { NearTurf, NearTurfEdges } from "./turf-near.ts";
import type { RegionPayload, WorldRequest, WorldResponse } from "../workers/world-protocol.ts";

export const GRADE_STEPS = [0.03, 0.05, 0.07, 0.09, 0.11];
export const GRADE_COLORS = ["#2f6fd0", "#1f9a52", "#d9b416", "#ee7a1a", "#d42424", "#7a1fa2"];
const CLASS_PX = [4.2, 3.2, 2.4, 1.8, 1.6];
const BLOCK = 8000;
/** いちばん寄った縮尺 (m/画素)。2026-12-02 に 0.5 から寄せた（ユーザーの指定） */
const MIN_MPP = 0.35;
const ROADS_VISIBLE_MPP = 80;
/** 鉄道を描く縮尺の上限と、鉄道を頼む区画の一辺 (m) */
const RAILS_VISIBLE_MPP = 300;
const RAIL_BLOCK = 24000;

interface RoadDraw {
  road: Road;
  bounds: Rect;
}

interface TileEntry {
  bmp: ImageBitmap | null;
  pending: boolean;
  used: number;
}

export interface MapOptions {
  seed: number;
  /** 北海道の世界（北海道の草案 2.2）。省くと生成の世界 */
  world?: "hokkaido";
  /** 変換データの置き場（省くと札幌。島は ISLAND_BASE） */
  base?: string;
  x: number;
  z: number;
  mpp: number;
  /** 起点候補などの印（中心と半径 m） */
  mark?: { x: number; z: number; r: number };
  onSelect?: (road: Road | null) => void;
  onStatus?: (s: MapStatus) => void;
  game?: GameMapLayer;
  /** 縄張りの凡例を置く所（画面の左端と、凡例の下端。下のボタンの帯に揃える）。省くと左下の決まった所 */
  legendAt?: () => { left: number; bottom: number } | null;
}

/** ゲーム内の世界地図に重ねるもの */
export interface GameMapLayer {
  ridden: RiddenLog;
  player: () => { x: number; z: number; dx: number; dz: number } | null;
  goal: () => { x: number; z: number } | null;
  /** 足した行き先（2026-12-05 のユーザーの指定）: 1 番目が今の行き先、その後に回る順。2 か所以上の時だけ番号と点線を描く */
  stops?: () => { x: number; z: number }[];
  /** 立ち寄った店（立ち寄り地点の識別子） */
  stamped: () => Set<string>;
  /** 地図を押した所（世界座標） */
  onTap: (x: number, z: number) => void;
  /** 名所の印（北海道の世界。名所の草案） */
  landmarks?: () => { x: number; z: number; name: string; visited: boolean; goal: boolean }[];
  /** 冒険の地図: 走った道と現在地からこの距離 (m) だけ未走行の道を描く。null なら全部（冒険の草案 2 章） */
  reveal?: () => number | null;
  /**
   * 配達の地図の霧（開放の草案 8 章）: 開いた地区の外に掛ける。open は開いた地区の升を塗った絵（x0..z1 の範囲に貼る。塗った所が晴れる）、
   * soft は縁をぼかす幅 (m)。null なら霧なし
   */
  fog?: () => { open: HTMLCanvasElement; x0: number; z0: number; x1: number; z1: number; soft: number } | null;
  /** 地図で見られる範囲（世界座標）。この外へは引けない・動かせない。null なら制限なし（開放の草案 8 章） */
  viewBounds?: () => Rect | null;
  /** 住所（丁目の名前を拡大した時に描く。配達の草案 13 章） */
  addresses?: AddressBook;
  /** 配達の行き先の印（配達の草案 3.3 の案内）。kind があれば受け取り・届け先の色の目立つ印（26 章） */
  /** preview: 配達アプリで選んだ注文（受ける前）の受け取り・届け先（2026-12-02） */
  /** remaining: 受けた注文の届ける期限までの残り秒。limit: 受ける前の注文の届ける期限（秒）。どちらも届け先の札に出す */
  marks?: () => { x: number; z: number; name: string; kind?: "pickup" | "dropoff"; active?: boolean; id?: number; preview?: boolean; remaining?: number; limit?: number }[];
  /** 体力を戻す所（配達の草案 28 章）。拡大した時に名前 */
  rests?: () => { x: number; z: number; kind: "vending" | "gyudon" | "teishoku" | "bike" | "car" | "garage" | "jobs"; name: string }[];
  /** 工場・倉庫（店の仕入れの受け取り。業態の草案 16 章）。拡大した時に名前 */
  plants?: () => { x: number; z: number; name: string; kind: "factory" | "warehouse" }[];
  /** 受け取り・届け先の印を押した時（id は marks の id）。押した所が印でなければ onTap（配達の草案 27 章） */
  onMark?: (id: number) => void;
  /** 行き先までの経路の線（世界座標 x, z の交互の並び。配達の草案 26 章） */
  route?: () => number[] | null;
  /** 縄張り: 丁目ごとに持ち主の業者の色を塗った画像と、それが覆う世界の範囲（配達の草案 18 章） */
  /** near: 寄った縮尺の薄い塗りと境の線（turf-near.ts）。寄った時だけ呼ぶ */
  territory?: () => { image: CanvasImageSource; near?: () => NearTurf; x0: number; z0: number; x1: number; z1: number } | null;
  /** まだ開いていない地区を薄く塗った画像（灰: まだ開けない、黄: 寄れば開く。配達の草案 36.7） */
  areaShade?: () => { image: CanvasImageSource; x0: number; z0: number; x1: number; z1: number } | null;
  /** 業者の営業所 */
  depots?: () => { x: number; z: number; color: string; company: string }[];
  /** 面接できる所（面接待ちがいる間の自分の営業所・事務所。緑の丸に「面」。雇用の草案 13.5） */
  interviews?: () => { x: number; z: number; n: number }[];
  /** 雇った配達員（顔の丸。拡大時は名前。2026-12-04 のユーザーの指定） */
  crew?: () => { x: number; z: number; img: HTMLImageElement; color: string; name: string }[];
  /** 直近 2 日に自分が取った（took）・取られた丁目（経営と縄張り争いの草案 4.2） */
  turfMarks?: () => { x: number; z: number; took: boolean }[];
  /** 縄張りの凡例（商圏の広い順） */
  legend?: () => { name: string; color: string }[];
  /** 長距離の便: 経路（世界座標 x, z の並び）・業者の色・行き先・トラックの位置（配達の草案 22 章） */
  freight?: () => { path: number[]; color: string; town: string; trucks: { x: number; z: number; back: boolean }[] }[];
}

/**
 * 地図に出す物の絞り込み（2026-12-01 ユーザーの指定: 全部出すと見づらいので、住所だけ・頼み事だけ・店や名所だけ、のように選べるように）。
 * 道路・受け取り・届け先の印・経路・現在地はいつも出す
 */
export const MAP_LAYERS = [
  { key: "address", label: "住所" },
  { key: "work", label: "頼み事" },
  { key: "shop", label: "店" },
  { key: "vending", label: "自販機" },
  { key: "spot", label: "名所" },
  { key: "plant", label: "工場・倉庫" },
  { key: "turf", label: "縄張り" },
] as const;
export type MapLayerKey = (typeof MAP_LAYERS)[number]["key"];
export const ALL_MAP_LAYERS: ReadonlySet<MapLayerKey> = new Set(MAP_LAYERS.map((l) => l.key));
/**
 * 始めに出す物: 住所と頼み事だけ（2026-12-03 のユーザーの指定: 自販機・店などの丸が多くて見づらい）。
 * 前は縄張りの色だけを外していた（経営と縄張り争いの草案 19.3）
 */
export const DEFAULT_MAP_LAYERS: ReadonlySet<MapLayerKey> = new Set<MapLayerKey>(["address", "work"]);

/** 保存した文字列から、出す物の組を読む。読めなければ始めの組 */
export function parseMapLayers(text: string | null): Set<MapLayerKey> {
  if (text === null) return new Set(DEFAULT_MAP_LAYERS);
  try {
    const v = JSON.parse(text);
    if (Array.isArray(v)) return new Set(v.filter((k): k is MapLayerKey => ALL_MAP_LAYERS.has(k)));
  } catch {
    /* 壊れた保存は始めの組に戻す */
  }
  return new Set(DEFAULT_MAP_LAYERS);
}

/**
 * 前の形（`map-layers`）で覚えた組を、今の形に移す。縄張りは一度だけ外す（草案 19.3、R12）。
 * 前の形の保存が無ければ null
 */
export function migrateMapLayers(old: string | null): Set<MapLayerKey> | null {
  if (old === null) return null;
  const s = parseMapLayers(old);
  s.delete("turf");
  return s;
}

/** 体力を戻す所の色（小地図と世界地図。配達の草案 28 章） */
export const REST_COLORS = { vending: "#4cc3ff", shop: "#e2771e", bike: "#2a9d5a", car: "#5c6670", garage: "#8a4fc2", jobs: "#d63a7a" };
/** 世界地図の丸の中の字（自販機は字なし） */
const REST_MARK: Record<string, string> = { gyudon: "食", teishoku: "食", bike: "自", car: "燃", garage: "車", jobs: "職" };
/** 英語の時の丸の中の字（F = 食べる所、B = 自転車店、G = 燃料店、C = 整備工場、J = 職業安定所） */
const REST_MARK_EN: Record<string, string> = { gyudon: "F", teishoku: "F", bike: "B", car: "G", garage: "C", jobs: "J" };

/** 工場・倉庫の印の色（小地図と世界地図。業態の草案 16 章） */
export const PLANT_COLOR = "#6a5c9c";

/** 工場・倉庫の印: 角の丸い四角に、のこぎり屋根の形（字を使わないので、英語の表示でも同じ）。s は四角の半分の大きさ (px) */
export function drawPlant(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, edge: number) {
  ctx.beginPath();
  ctx.roundRect(x - s, y - s, s * 2, s * 2, s * 0.3);
  ctx.fillStyle = PLANT_COLOR;
  ctx.fill();
  ctx.lineWidth = edge;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  if (s < 4) return;
  // のこぎり屋根の建物
  const w = s * 1.3, b = y + s * 0.55, h = s * 0.5;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, b);
  ctx.lineTo(x - w / 2, b - h);
  for (let i = 0; i < 3; i++) {
    const a = x - w / 2 + (w * i) / 3;
    ctx.lineTo(a + w / 3, b - h - s * 0.45);
    ctx.lineTo(a + w / 3, b - h);
  }
  ctx.lineTo(x + w / 2, b);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
}

/** 画面の (x, y) が、描いた印（drawn は x, y の交互の並び）のどれからも gap (px) 以上離れていれば、drawn に足して true */
export function spaced(drawn: number[], x: number, y: number, gap: number): boolean {
  for (let i = 0; i < drawn.length; i += 2) if ((drawn[i] - x) * (drawn[i] - x) + (drawn[i + 1] - y) * (drawn[i + 1] - y) < gap * gap) return false;
  drawn.push(x, y);
  return true;
}

/** 経路の線と、受け取り・届け先の色（3D の光の柱・円と同じ。配達の草案 26 章） */
export const ROUTE_COLOR = "#2fd0ff";
export const TARGET_COLORS = { pickup: "#ff4fa3", dropoff: "#35e08a" } as const;
const TARGET_LABELS = { pickup: "受け取り", dropoff: "届け先" } as const;

/** 縄張りの見せ方を切り替える縮尺 (m/px): TERRITORY_FULL_MPP より引いた時は丁目を濃く塗り、TERRITORY_MPP より寄った時は
 * 薄い塗りと縄張りの境の線にする（間は混ぜる）。寄った時も道・店の印が見えるように薄くする（2026-12-04 のユーザーの指定。
 * その前の同じ日は寄った時に塗らず、さらに前は 40m/px より寄った時だけ塗っていた） */
const TERRITORY_MPP = 6;
const TERRITORY_FULL_MPP = 9;

/** 丁目の名前を描く縮尺の上限 (m/px): 短い形（北3西4）と、正式の形（北3条西4丁目） */
const ADDRESS_SHORT_MPP = 2.6;
const ADDRESS_FULL_MPP = 1.3;

/** 地図の霧の靄の模様 1 枚が覆う世界の幅 (m)。区画（125m）より十分大きく、島（4km ほど）に 1〜2 枚 */
const MIST_TILE = 2600;
let mistTex: HTMLCanvasElement | null = null;

/**
 * 地図の霧の靄の模様（開放の草案 8 章）。端がつながる値ノイズを 4 段重ね、白に近い灰の色と濃さのむらにする。
 * 見た目だけの物なので乱数は固定の種から作る（毎回同じ模様）
 */
function mistTexture(): HTMLCanvasElement {
  if (mistTex) return mistTex;
  const N = 256;
  let seed = 0x5eed1234;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const val = new Float32Array(N * N);
  for (const [g, w] of [
    [3, 0.45],
    [6, 0.28],
    [12, 0.17],
    [24, 0.1],
  ]) {
    const grid = Float32Array.from({ length: g * g }, rand);
    const cellPx = N / g;
    for (let y = 0; y < N; y++) {
      const gy = y / cellPx;
      const y0 = Math.floor(gy);
      const ty = gy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < N; x++) {
        const gx = x / cellPx;
        const x0 = Math.floor(gx);
        const tx = gx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const at = (i: number, j: number) => grid[(j % g) * g + (i % g)];
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        val[y * N + x] += w * (top + (bot - top) * sy);
      }
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const n of val) {
    lo = Math.min(lo, n);
    hi = Math.max(hi, n);
  }
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g2 = c.getContext("2d")!;
  const img = g2.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const n = (val[i] - lo) / (hi - lo || 1);
    // 濃い所ほど白く、不透明に（薄い所は下の地図がかすかに透ける）
    const l = 200 + 50 * n;
    img.data[i * 4] = l - 8;
    img.data[i * 4 + 1] = l - 4;
    img.data[i * 4 + 2] = l;
    img.data[i * 4 + 3] = Math.round(255 * (0.87 + 0.12 * n));
  }
  g2.putImageData(img, 0, 0);
  return (mistTex = c);
}

/** 丁目の短い名前（北3西4、大通西6）。碁盤の住所でなければそのまま */
export { shortAddress };

export interface MapStatus {
  x: number;
  z: number;
  mpp: number;
  roads: number;
  /** 鉄道の線の数（地図だけ） */
  rails?: number;
  /** 鉄道を生成中の区画の数 */
  railPending?: number;
  pendingTiles: number;
  pendingBlocks: number;
  roadMs: number[];
}

export class WorldMap {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  cx: number;
  cz: number;
  mpp: number;
  private seed: number;
  private tileWorkers: Worker[] = [];
  private roadWorker: Worker;
  private nextTileWorker = 0;
  private tiles = new Map<string, TileEntry>();
  private tileReq = new Map<number, string>();
  private reqId = 1;
  private frame = 0;
  private dirty = true;
  readonly roads = new Map<string, RoadDraw>();
  readonly junctions = new Map<string, Junction>();
  readonly pois = new Map<string, Poi>();
  readonly nodes = new Map<string, WorldNode>();
  readonly crossings = new Map<string, CrossingInfo>();
  readonly roadMs: number[] = [];
  private blocksDone = new Set<string>();
  private blockQueue: string[] = [];
  private blockInFlight: string | null = null;
  private paths: { cls: number; bucket: number; path: Path2D }[] = [];
  /** 地図に出す物（MAP_LAYERS） */
  private layers: Set<MapLayerKey> = new Set(DEFAULT_MAP_LAYERS);
  setLayers(layers: ReadonlySet<MapLayerKey>) {
    this.layers = new Set(layers);
    this.dirty = true;
  }
  /** 道の種類ごとの道幅の平均 (m)。拡大した時は画面の太さより実際の道幅で描く（細い線のままで道に見えなかった。2026-12-01） */
  private clsWidth: number[] = [];
  private bridgePath = new Path2D();
  /** トンネル（北海道の世界の道路だけ） */
  private tunnelPath = new Path2D();
  private pathsDirty = false;
  private anchorX: number;
  private anchorZ: number;
  selected: Road | null = null;
  private opts: MapOptions;
  showRoads = true;
  showPois = true;
  private riddenPath: Path2D | null = null;
  /** 鉄道（鉄道の草案 L1）。地図だけで、ゲームの中の地図には出さない */
  readonly rails = new Map<string, RailLine>();
  showRails = true;
  private railWorker: Worker | null = null;
  private railDone = new Set<string>();
  private railQueue: string[] = [];
  private railInFlight: string | null = null;
  private railPaths: { open: Path2D; abandoned: Path2D; tunnel: Path2D; bridge: Path2D } | null = null;
  private riddenVersion = -1;

  constructor(canvas: HTMLCanvasElement, opts: MapOptions) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.opts = opts;
    this.seed = opts.seed;
    this.cx = opts.x;
    this.cz = opts.z;
    this.mpp = opts.mpp;
    this.anchorX = Math.round(opts.x / 10000) * 10000;
    this.anchorZ = Math.round(opts.z / 10000) * 10000;
    const nTile = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < nTile; i++) this.tileWorkers.push(this.spawn());
    this.roadWorker = this.spawn();
    this.bindInput();
    this.sizer.observe(canvas);
    this.resize();
    let last = 0;
    const loop = (t: number) => {
      this.frame = requestAnimationFrame(loop);
      // ゲーム内では現在地が動くので 4 回／秒は描き直す
      if (opts.game && t - last > 250) this.dirty = true;
      if (this.dirty) {
        last = t;
        this.draw();
      }
    };
    this.frame = requestAnimationFrame(loop);
  }

  private spawn(): Worker {
    const w = new Worker(new URL("../workers/world.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (ev: MessageEvent<WorldResponse>) => this.onWorker(ev.data);
    w.postMessage({ type: "init", seed: this.seed, world: this.opts.world, ...(this.opts.base ? { base: this.opts.base } : {}) } satisfies WorldRequest);
    return w;
  }

  /**
   * 地図を閉じた: 描く輪・計算の worker に加え、キャンバスに付けた押す・動かすの受け手も外す。
   * 前は受け手が残り、地図を開き直すたびに古い地図（閉じた時の位置・縮尺のまま）も押した所を拾っていた。
   * 「行き先を足す」で 1 回押すと開いた回数だけ違う所に旗が立った（2026-12-05 のユーザーの報告）
   */
  destroy() {
    this.input.abort();
    this.sizer.disconnect();
    cancelAnimationFrame(this.frame);
    for (const w of this.tileWorkers) w.terminate();
    this.roadWorker.terminate();
    this.railWorker?.terminate();
  }

  status(): MapStatus {
    let pendingTiles = 0;
    for (const t of this.tiles.values()) if (t.pending) pendingTiles++;
    return {
      x: this.cx,
      z: this.cz,
      mpp: this.mpp,
      roads: this.roads.size,
      rails: this.rails.size,
      railPending: this.railQueue.length + (this.railInFlight ? 1 : 0),
      pendingTiles,
      pendingBlocks: this.blockQueue.length + (this.blockInFlight ? 1 : 0),
      roadMs: this.roadMs,
    };
  }

  setView(x: number, z: number, mpp: number) {
    this.cx = x;
    this.cz = z;
    this.mpp = Math.max(MIN_MPP, Math.min(1500, mpp));
    this.dirty = true;
  }

  select(road: Road | null) {
    this.selected = road;
    this.dirty = true;
    this.opts.onSelect?.(road);
  }

  private resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.dirty = true;
  }

  private get cssW() {
    return this.canvas.width / this.dpr;
  }
  private get cssH() {
    return this.canvas.height / this.dpr;
  }

  /** 画面の点 → 世界座標 */
  toWorld(px: number, py: number): { x: number; z: number } {
    return { x: this.cx + (px - this.cssW / 2) * this.mpp, z: this.cz + (py - this.cssH / 2) * this.mpp };
  }

  /**
   * 見られる範囲（game.viewBounds）の外へ地図を引いたり動かしたりさせない（開放の草案 8 章）。
   * 画面が範囲からはみ出さない縮尺までしか引けない（いちばん引いても霧がほとんど見えない。2026-12-02 ユーザーの指定。前は範囲が全部入る縮尺で、横長の画面の左右に霧が広く見えた）。
   */
  private clampView() {
    const b = this.opts.game?.viewBounds?.();
    if (!b) return;
    const W = this.cssW;
    const H = this.cssH;
    this.mpp = Math.min(this.mpp, Math.min((b.x1 - b.x0) / W, (b.z1 - b.z0) / H));
    const fit = (c: number, lo: number, hi: number, half: number) => (hi - lo <= half * 2 ? (lo + hi) / 2 : Math.max(lo + half, Math.min(hi - half, c)));
    this.cx = fit(this.cx, b.x0, b.x1, (W / 2) * this.mpp);
    this.cz = fit(this.cz, b.z0, b.z1, (H / 2) * this.mpp);
  }

  private viewRect(): Rect {
    const hw = (this.cssW / 2) * this.mpp;
    const hh = (this.cssH / 2) * this.mpp;
    return { x0: this.cx - hw, z0: this.cz - hh, x1: this.cx + hw, z1: this.cz + hh };
  }

  /** キャンバスに付けた受け手（destroy で外す） */
  private input = new AbortController();
  private sizer = new ResizeObserver(() => this.resize());

  private bindInput() {
    const c = this.canvas;
    const signal = this.input.signal;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch: { d: number; mpp: number } | null = null;
    c.addEventListener("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mpp: this.mpp };
      }
    }, { signal });
    c.addEventListener("pointermove", (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      moved += Math.abs(dx) + Math.abs(dy);
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size === 1) {
        this.cx -= dx * this.mpp;
        this.cz -= dy * this.mpp;
      } else if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 0) this.mpp = Math.max(MIN_MPP, Math.min(1500, (pinch.mpp * pinch.d) / d));
      }
      this.dirty = true;
    }, { signal });
    const up = (e: PointerEvent) => {
      const had = pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (had && pts.size === 0 && moved < 6 && e.type === "pointerup") {
        const r = c.getBoundingClientRect();
        this.pick(e.clientX - r.left, e.clientY - r.top);
      }
    };
    c.addEventListener("pointerup", up, { signal });
    c.addEventListener("pointercancel", up, { signal });
    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const r = c.getBoundingClientRect();
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        const before = this.toWorld(px, py);
        const f = Math.pow(1.0015, e.deltaY);
        this.mpp = Math.max(MIN_MPP, Math.min(1500, this.mpp * f));
        const after = this.toWorld(px, py);
        this.cx += before.x - after.x;
        this.cz += before.z - after.z;
        this.dirty = true;
      },
      { passive: false, signal },
    );
  }

  /** 受け取り・届け先の印の押せる所（画面の点。描く時に覚える） */
  private markHits: { id: number; x0: number; y0: number; x1: number; y1: number }[] = [];

  /** 画面の点に最も近い道路を選ぶ（10px 以内） */
  private pick(px: number, py: number) {
    const p = this.toWorld(px, py);
    if (this.opts.game) {
      // 受け取り・届け先の印（針・札・縁の三角）を押したら、その行き先へ
      const hit = this.opts.game.onMark ? [...this.markHits].reverse().find((h) => px >= h.x0 && px <= h.x1 && py >= h.y0 && py <= h.y1) : undefined;
      if (hit) this.opts.game.onMark!(hit.id);
      else this.opts.game.onTap(p.x, p.z);
      this.dirty = true;
      return;
    }
    if (this.mpp > ROADS_VISIBLE_MPP) return;
    const tol = 10 * this.mpp;
    let best: Road | null = null;
    let bestD = tol * tol;
    for (const { road, bounds } of this.roads.values()) {
      if (p.x < bounds.x0 - tol || p.x > bounds.x1 + tol || p.z < bounds.z0 - tol || p.z > bounds.z1 + tol) continue;
      const P = road.points;
      for (let i = 0; i < P.length - 3; i += 6) {
        const ax = P[i] + road.origin[0];
        const az = P[i + 2] + road.origin[1];
        const j = Math.min(P.length - 3, i + 6);
        const bx = P[j] + road.origin[0];
        const bz = P[j + 2] + road.origin[1];
        const d = segDist2(p.x, p.z, ax, az, bx, bz);
        if (d < bestD) {
          bestD = d;
          best = road;
        }
      }
    }
    this.select(best);
  }

  private onWorker(msg: WorldResponse) {
    if (msg.type === "tile") {
      const key = this.tileReq.get(msg.id);
      this.tileReq.delete(msg.id);
      if (!key) return;
      const ent = this.tiles.get(key);
      if (!ent) return;
      const img = new ImageData(msg.pixels as Uint8ClampedArray<ArrayBuffer>, TILE_PX, TILE_PX);
      createImageBitmap(img).then((bmp) => {
        ent.bmp = bmp;
        ent.pending = false;
        this.dirty = true;
      });
    } else if (msg.type === "rail") {
      for (const l of msg.lines) this.rails.set(l.id, l);
      if (this.railInFlight) this.railDone.add(this.railInFlight);
      this.railInFlight = null;
      this.railPaths = null;
      this.pumpRail();
      this.dirty = true;
    } else if (msg.type === "region") {
      this.addRegion(msg.data);
      if (this.blockInFlight) this.blocksDone.add(this.blockInFlight);
      this.blockInFlight = null;
      this.pumpBlocks();
      this.dirty = true;
    } else if (msg.type === "error") {
      console.error("world worker", msg.message);
      this.blockInFlight = null;
    }
  }

  private addRegion(d: RegionPayload) {
    for (const r of d.roads) {
      if (this.roads.has(r.id)) continue;
      this.roads.set(r.id, { road: r, bounds: bounds(r) });
      this.pathsDirty = true;
    }
    for (const j of d.junctions) {
      const old = this.junctions.get(j.id);
      if (!old) this.junctions.set(j.id, j);
      else for (const a of j.arms) if (!old.arms.some((b) => b.road === a.road && b.s === a.s && b.dir === a.dir)) old.arms.push(a);
    }
    for (const p of d.pois) this.pois.set(p.id, p);
    for (const n of d.nodes) this.nodes.set(n.id, n);
    for (const c of d.crossings) this.crossings.set(c.id, c);
    for (const t of d.timings) this.roadMs.push(t.ms);
  }

  private wantRail() {
    const v = this.viewRect();
    const want: { key: string; d: number }[] = [];
    for (let bz = Math.floor(v.z0 / RAIL_BLOCK); bz <= Math.floor(v.z1 / RAIL_BLOCK); bz++)
      for (let bx = Math.floor(v.x0 / RAIL_BLOCK); bx <= Math.floor(v.x1 / RAIL_BLOCK); bx++) {
        const key = `${bx},${bz}`;
        if (this.railDone.has(key) || key === this.railInFlight || this.railQueue.includes(key)) continue;
        want.push({ key, d: Math.hypot((bx + 0.5) * RAIL_BLOCK - this.cx, (bz + 0.5) * RAIL_BLOCK - this.cz) });
      }
    want.sort((a, b) => a.d - b.d);
    for (const w of want) this.railQueue.push(w.key);
    this.pumpRail();
  }

  private pumpRail() {
    if (this.railInFlight || !this.railQueue.length) return;
    if (!this.railWorker) this.railWorker = this.spawn();
    const key = this.railQueue.shift()!;
    const [bx, bz] = key.split(",").map(Number);
    this.railInFlight = key;
    const rect = { x0: bx * RAIL_BLOCK, z0: bz * RAIL_BLOCK, x1: (bx + 1) * RAIL_BLOCK, z1: (bz + 1) * RAIL_BLOCK };
    this.railWorker.postMessage({ type: "rail", id: this.reqId++, rect } satisfies WorldRequest);
  }

  private rebuildRailPaths() {
    const open = new Path2D();
    const abandoned = new Path2D();
    const tunnel = new Path2D();
    const bridge = new Path2D();
    for (const l of this.rails.values()) {
      const P = l.points;
      const n = P.length / 3;
      const ds = l.length / (n - 1);
      const target = l.status === "open" ? open : abandoned;
      const ox = l.origin[0] - this.anchorX;
      const oz = l.origin[1] - this.anchorZ;
      for (let i = 0; i < n; i++) {
        const x = P[i * 3] + ox;
        const z = P[i * 3 + 2] + oz;
        if (i === 0) target.moveTo(x, z);
        else target.lineTo(x, z);
      }
      for (const sp of l.spans) {
        const t = sp.kind === "tunnel" ? tunnel : bridge;
        const i0 = Math.max(0, Math.floor(sp.from / ds));
        const i1 = Math.min(n - 1, Math.ceil(sp.to / ds));
        for (let i = i0; i <= i1; i++) {
          const x = P[i * 3] + ox;
          const z = P[i * 3 + 2] + oz;
          if (i === i0) t.moveTo(x, z);
          else t.lineTo(x, z);
        }
      }
    }
    this.railPaths = { open, abandoned, tunnel, bridge };
  }

  private pumpBlocks() {
    if (this.blockInFlight || !this.blockQueue.length) return;
    const key = this.blockQueue.shift()!;
    const [bx, bz] = key.split(",").map(Number);
    this.blockInFlight = key;
    const rect = { x0: bx * BLOCK, z0: bz * BLOCK, x1: (bx + 1) * BLOCK, z1: (bz + 1) * BLOCK };
    this.roadWorker.postMessage({ type: "region", id: this.reqId++, rect } satisfies WorldRequest);
  }

  private wantBlocks() {
    if (!this.showRoads || this.mpp > ROADS_VISIBLE_MPP) return;
    const v = this.viewRect();
    const want: { key: string; d: number }[] = [];
    for (let bz = Math.floor(v.z0 / BLOCK); bz <= Math.floor(v.z1 / BLOCK); bz++)
      for (let bx = Math.floor(v.x0 / BLOCK); bx <= Math.floor(v.x1 / BLOCK); bx++) {
        const key = `${bx},${bz}`;
        if (this.blocksDone.has(key) || key === this.blockInFlight) continue;
        const d = Math.hypot((bx + 0.5) * BLOCK - this.cx, (bz + 0.5) * BLOCK - this.cz);
        want.push({ key, d });
      }
    want.sort((a, b) => a.d - b.d);
    this.blockQueue = want.map((w) => w.key);
    this.pumpBlocks();
  }

  private rebuildPaths() {
    this.riddenPath = null;
    const groups = new Map<number, Path2D>();
    const wsum: number[] = [];
    const wn: number[] = [];
    const bridge = new Path2D();
    const tunnel = new Path2D();
    const ax = this.anchorX;
    const az = this.anchorZ;
    for (const { road } of this.roads.values()) {
      const P = road.points;
      const n = P.length / 3;
      const ds = road.length / (n - 1);
      wsum[road.cls] = (wsum[road.cls] ?? 0) + road.width;
      wn[road.cls] = (wn[road.cls] ?? 0) + 1;
      const CH = 10; // 20m ごとに色を決める
      for (let i = 0; i < n - 1; i += CH) {
        const j = Math.min(n - 1, i + CH);
        const g = Math.abs(P[j * 3 + 1] - P[i * 3 + 1]) / ((j - i) * ds);
        let bucket = 0;
        while (bucket < GRADE_STEPS.length && g > GRADE_STEPS[bucket]) bucket++;
        const key = road.cls * 10 + bucket;
        let path = groups.get(key);
        if (!path) groups.set(key, (path = new Path2D()));
        path.moveTo(P[i * 3] + road.origin[0] - ax, P[i * 3 + 2] + road.origin[1] - az);
        for (let k = i + 1; k <= j; k++) path.lineTo(P[k * 3] + road.origin[0] - ax, P[k * 3 + 2] + road.origin[1] - az);
      }
      for (const sp of road.spans) {
        const i0 = Math.floor(sp.from / ds);
        const i1 = Math.min(n - 1, Math.ceil(sp.to / ds));
        const path = sp.kind === "tunnel" ? tunnel : bridge;
        path.moveTo(P[i0 * 3] + road.origin[0] - ax, P[i0 * 3 + 2] + road.origin[1] - az);
        for (let k = i0 + 1; k <= i1; k++) path.lineTo(P[k * 3] + road.origin[0] - ax, P[k * 3 + 2] + road.origin[1] - az);
      }
    }
    this.paths = [...groups.entries()]
      .map(([k, path]) => ({ cls: Math.floor(k / 10), bucket: k % 10, path }))
      .sort((a, b) => b.cls - a.cls);
    this.clsWidth = wsum.map((w, c) => (wn[c] ? w / wn[c] : 0));
    this.bridgePath = bridge;
    this.tunnelPath = tunnel;
    this.pathsDirty = false;
  }

  private tileLevel(): number {
    const dev = this.mpp / this.dpr;
    return Math.max(-1, Math.min(10, Math.round(Math.log2(dev))));
  }

  private getTile(z: number, tx: number, tz: number, request: boolean): TileEntry | undefined {
    const key = `${z}/${tx}/${tz}`;
    let t = this.tiles.get(key);
    if (!t && request) {
      t = { bmp: null, pending: true, used: performance.now() };
      this.tiles.set(key, t);
      const mppT = Math.pow(2, z);
      const id = this.reqId++;
      this.tileReq.set(id, key);
      const w = this.tileWorkers[this.nextTileWorker++ % this.tileWorkers.length];
      w.postMessage({ type: "tile", id, x0: tx * TILE_PX * mppT, z0: tz * TILE_PX * mppT, mpp: mppT } satisfies WorldRequest);
    }
    if (t) t.used = performance.now();
    return t;
  }

  /** 寄った縮尺の縄張りの境の線。画面上で一定の太さにし、持ち主の側へ寄せて引く（隣の業者の線と重ならない）。自分の商圏は外側に白を添える */
  private drawTurfEdges(ctx: CanvasRenderingContext2D, edges: NearTurfEdges[], v: { x0: number; z0: number; x1: number; z1: number }) {
    const m = this.mpp;
    const pad = 8 * m;
    const stroke = (s: Float32Array, off: number, width: number, color: string) => {
      ctx.beginPath();
      for (let i = 0; i < s.length; i += 6) {
        const [x0, z0, x1, z1] = [s[i], s[i + 1], s[i + 2], s[i + 3]];
        if (Math.max(x0, x1) < v.x0 - pad || Math.min(x0, x1) > v.x1 + pad || Math.max(z0, z1) < v.z0 - pad || Math.min(z0, z1) > v.z1 + pad) continue;
        const [ox, oy] = [s[i + 4] * off, s[i + 5] * off];
        ctx.moveTo((x0 - v.x0) / m + ox, (z0 - v.z0) / m + oy);
        ctx.lineTo((x1 - v.x0) / m + ox, (z1 - v.z0) / m + oy);
      }
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    ctx.lineCap = "square";
    for (const e of edges) {
      if (e.mine) {
        stroke(e.seg, 1, 2, "#ffffff");
        stroke(e.seg, 3.5, 3, e.color);
      } else stroke(e.seg, 1.5, 3, e.color);
    }
  }

  private evictTiles() {
    if (this.tiles.size < 400) return;
    const list = [...this.tiles.entries()].filter(([, t]) => !t.pending).sort((a, b) => a[1].used - b[1].used);
    for (let i = 0; i < list.length - 300; i++) {
      list[i][1].bmp?.close();
      this.tiles.delete(list[i][0]);
    }
  }

  private draw() {
    this.dirty = false;
    this.clampView();
    const ctx = this.ctx;
    const W = this.cssW;
    const H = this.cssH;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#3e6ca0";
    ctx.fillRect(0, 0, W, H);
    const v = this.viewRect();

    // 地形タイル（読み込み中は1段粗いタイルで埋める）
    const z = this.tileLevel();
    const tileWorld = TILE_PX * Math.pow(2, z);
    const tx0 = Math.floor(v.x0 / tileWorld);
    const tx1 = Math.floor(v.x1 / tileWorld);
    const tz0 = Math.floor(v.z0 / tileWorld);
    const tz1 = Math.floor(v.z1 / tileWorld);
    ctx.imageSmoothingEnabled = true;
    for (let tz = tz0; tz <= tz1; tz++)
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = this.getTile(z, tx, tz, true)!;
        const sx = (tx * tileWorld - v.x0) / this.mpp;
        const sy = (tz * tileWorld - v.z0) / this.mpp;
        const size = tileWorld / this.mpp;
        if (t.bmp) ctx.drawImage(t.bmp, sx, sy, size + 0.5, size + 0.5);
        else {
          const pz = z + 1;
          const ptx = Math.floor(tx / 2);
          const ptz = Math.floor(tz / 2);
          const p = this.getTile(pz, ptx, ptz, false);
          if (p?.bmp) {
            const half = TILE_PX / 2;
            ctx.drawImage(p.bmp, (tx - ptx * 2) * half, (tz - ptz * 2) * half, half, half, sx, sy, size + 0.5, size + 0.5);
          }
        }
      }
    this.evictTiles();

    // 縄張り（業者の色で丁目を塗る。配達の草案 18 章）
    const on = (k: MapLayerKey) => this.layers.has(k);
    const terr = on("turf") ? this.opts.game?.territory?.() : null;
    if (terr) {
      // 縄張りを出す時は、地形の色を抜いて薄い灰にする（2026-12-06 のユーザーの指定: 地形の緑・茶と業者の色が混ざって、どこが誰の商圏か分かりにくい）。
      // 彩度だけを 0 にする合成で灰にしてから、中くらいの灰を半分重ねて明暗の差も小さくする（陸と海の見分けは残る）
      ctx.save();
      ctx.globalCompositeOperation = "saturation";
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "rgba(104, 108, 114, 0.55)";
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      const [ax, ay] = [(terr.x0 - v.x0) / this.mpp, (terr.z0 - v.z0) / this.mpp];
      const [aw, ah] = [(terr.x1 - terr.x0) / this.mpp, (terr.z1 - terr.z0) / this.mpp];
      // far: 引いた縮尺の濃い塗りの割合（TERRITORY_MPP〜TERRITORY_FULL_MPP で寄った見せ方と混ぜる）
      const far = Math.max(0, Math.min(1, (this.mpp - TERRITORY_MPP) / (TERRITORY_FULL_MPP - TERRITORY_MPP)));
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (far > 0) {
        // 濃さは絵の中で決める（自分の商圏は濃く、ほかの業者は少し薄く。game.ts の territoryLayer）
        ctx.globalAlpha = far;
        ctx.drawImage(terr.image, ax, ay, aw, ah);
      }
      const near = far < 1 ? terr.near?.() : null;
      if (near) {
        ctx.globalAlpha = 1 - far;
        ctx.drawImage(near.image, ax, ay, aw, ah);
        this.drawTurfEdges(ctx, near.edges, v);
      }
      ctx.restore();
    }

    // まだ開いていない地区（配達の草案 36.7）。霧の時は塗らない（霧の濃さを全体で同じにする。開放の草案 8 章。開いた地区の周りまでしか地図を引けない）
    const fog = this.opts.game?.fog?.() ?? null;
    const shade = fog ? null : this.opts.game?.areaShade?.();
    if (shade) {
      const [ax, ay] = [(shade.x0 - v.x0) / this.mpp, (shade.z0 - v.z0) / this.mpp];
      ctx.save();
      // 開いていない地区は通れない（地区の開放の草案）ので、はっきり暗くする（前は 0.38 で、地形の色に紛れて見分けにくかった）
      ctx.globalAlpha = 0.62;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(shade.image, ax, ay, (shade.x1 - shade.x0) / this.mpp, (shade.z1 - shade.z0) / this.mpp);
      ctx.restore();
    }

    // 道路
    this.wantBlocks();
    if (this.showRoads && this.mpp <= ROADS_VISIBLE_MPP) {
      if (this.pathsDirty) this.rebuildPaths();
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(1 / this.mpp, 1 / this.mpp);
      ctx.translate(this.anchorX - this.cx, this.anchorZ - this.cz);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const zoomK = Math.max(0.6, Math.min(2.2, 6 / Math.sqrt(this.mpp)));
      // 描く太さ（世界の m）: 画面で px の太さと、実際の道幅（の k 倍）の太い方
      const lw = (cls: number, px: number, k = 1) => Math.max(px * this.mpp, (this.clsWidth[cls] ?? 0) * k);
      if (this.selected) {
        const r = this.selected;
        const path = new Path2D();
        for (let i = 0; i < r.points.length; i += 3) {
          const x = r.points[i] + r.origin[0] - this.anchorX;
          const zz = r.points[i + 2] + r.origin[1] - this.anchorZ;
          if (i === 0) path.moveTo(x, zz);
          else path.lineTo(x, zz);
        }
        ctx.strokeStyle = "rgba(0,240,255,0.9)";
        ctx.lineWidth = (CLASS_PX[r.cls] * zoomK + 8) * this.mpp;
        ctx.stroke(path);
      }
      const game = this.opts.game;
      if (game) {
        // 未走行の道は細く、走った道は太く
        const unridden = (c: CanvasRenderingContext2D) => {
          c.strokeStyle = "rgba(20,20,20,0.6)";
          for (const p of this.paths) {
            c.lineWidth = lw(p.cls, CLASS_PX[p.cls] * zoomK * 0.55) + 1.2 * this.mpp;
            c.stroke(p.path);
          }
          c.strokeStyle = "rgba(250,250,245,0.95)";
          for (const p of this.paths) {
            c.lineWidth = lw(p.cls, CLASS_PX[p.cls] * zoomK * 0.55);
            c.stroke(p.path);
          }
        };
        if (this.riddenVersion !== game.ridden.version || !this.riddenPath) this.rebuildRidden(game.ridden);
        const reveal = game.reveal?.() ?? null;
        if (reveal === null) unridden(ctx);
        else this.drawRevealed(ctx, unridden, reveal, game.player());
        // 走った道は、地図の道（一般道の白い線）と同じ太さで塗る（縁取りなし。太くて地図が見づらかった。2026-12-03 のユーザーの指定）
        const rw = lw(2, CLASS_PX[2] * zoomK * 0.55);
        ctx.strokeStyle = "#ff8a1f";
        ctx.lineWidth = rw;
        ctx.stroke(this.riddenPath!);
      } else {
        // 縁取り（自転車道は緑）
        for (const p of this.paths) {
          ctx.strokeStyle = p.cls === 4 ? "rgba(0,120,60,0.95)" : "rgba(20,20,20,0.75)";
          ctx.lineWidth = lw(p.cls, CLASS_PX[p.cls] * zoomK) + (p.cls === 4 ? 2.4 : 1.6) * this.mpp;
          ctx.stroke(p.path);
        }
        for (const p of this.paths) {
          ctx.lineWidth = lw(p.cls, CLASS_PX[p.cls] * zoomK);
          ctx.strokeStyle = GRADE_COLORS[p.bucket];
          ctx.stroke(p.path);
        }
      }
      // 橋は白い縁の二重線、トンネルは灰色の破線（冒険では、走っていない所に出さないので描かない）
      if (game?.reveal?.() == null) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2 * this.mpp;
        ctx.setLineDash([3 * this.mpp, 2 * this.mpp]);
        ctx.stroke(this.bridgePath);
        ctx.strokeStyle = "#6a6a6a";
        ctx.lineWidth = 3 * this.mpp;
        ctx.setLineDash([4 * this.mpp, 3 * this.mpp]);
        ctx.stroke(this.tunnelPath);
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    const toScreen = (x: number, zz: number) => [(x - v.x0) / this.mpp, (zz - v.z0) / this.mpp] as const;

    // 鉄道: 黒と白の破線（日本の地図の慣習に近い）、トンネルは細い破線、廃線は点線。駅は四角
    if (this.showRails && !this.opts.game && this.mpp <= RAILS_VISIBLE_MPP) {
      this.wantRail();
      if (!this.railPaths) this.rebuildRailPaths();
      const rp = this.railPaths!;
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(1 / this.mpp, 1 / this.mpp);
      ctx.translate(this.anchorX - this.cx, this.anchorZ - this.cz);
      const px = this.mpp;
      ctx.lineCap = "butt";
      ctx.strokeStyle = "rgba(90,70,50,0.85)";
      ctx.lineWidth = 2 * px;
      ctx.setLineDash([2 * px, 3 * px]);
      ctx.stroke(rp.abandoned);
      ctx.setLineDash([]);
      ctx.strokeStyle = "#1a1a1a";
      ctx.lineWidth = 5 * px;
      ctx.stroke(rp.open);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3 * px;
      ctx.setLineDash([10 * px, 10 * px]);
      ctx.stroke(rp.open);
      ctx.setLineDash([]);
      // トンネルは地図の色を透かした破線にする
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 6 * px;
      ctx.stroke(rp.tunnel);
      ctx.strokeStyle = "#1a1a1a";
      ctx.lineWidth = 1.5 * px;
      ctx.setLineDash([4 * px, 3 * px]);
      ctx.stroke(rp.tunnel);
      ctx.setLineDash([]);
      ctx.restore();
      // 駅
      const seen = new Set<string>();
      ctx.font = "11px sans-serif";
      for (const l of this.rails.values()) {
        if (l.status !== "open") continue;
        for (const st of l.stations) {
          const key = st.node ?? st.id;
          if (seen.has(key)) continue;
          seen.add(key);
          const p = railPoint(l, st.s);
          if (p.x < v.x0 || p.x > v.x1 || p.z < v.z0 || p.z > v.z1) continue;
          const [sx, sy] = toScreen(p.x, p.z);
          const big = st.kind === "hub" || st.kind === "terminus";
          const r = big ? 5 : 3.5;
          ctx.fillStyle = st.kind === "passing" ? "#f2c230" : "#ffffff";
          ctx.strokeStyle = "#111";
          ctx.lineWidth = 1.5;
          ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
          ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
          if (this.mpp <= (big ? 60 : 15)) {
            ctx.fillStyle = "#111";
            ctx.strokeStyle = "rgba(255,255,255,0.85)";
            ctx.lineWidth = 3;
            const stName = L(`${st.name}駅`, `${tr(st.name)} Sta.`);
            ctx.strokeText(stName, sx + r + 3, sy + 4);
            ctx.fillText(stName, sx + r + 3, sy + 4);
          }
        }
      }
    }

    // 接続点（拡大時）
    if (this.showRoads && this.mpp <= 6) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#222";
      ctx.lineWidth = 1;
      for (const j of this.junctions.values()) {
        if (j.x < v.x0 || j.x > v.x1 || j.z < v.z0 || j.z > v.z1) continue;
        const [sx, sy] = toScreen(j.x, j.z);
        ctx.beginPath();
        ctx.arc(sx, sy, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 立ち寄り地点
    if (this.showPois && this.mpp <= ROADS_VISIBLE_MPP) {
      const byId = this.roads;
      const order = { viewpoint: 0, cafe: 1, pass: 2 } as const;
      const list = [...this.pois.values()].sort((a, b) => order[a.kind] - order[b.kind]);
      for (const p of list) {
        const rd = byId.get(p.road)?.road;
        if (!rd) continue;
        const pos = roadPoint(rd, p.s);
        if (pos.x < v.x0 || pos.x > v.x1 || pos.z < v.z0 || pos.z > v.z1) continue;
        const [sx, sy] = toScreen(pos.x, pos.z);
        drawPoi(ctx, p.kind, sx, sy);
        if (this.opts.game?.stamped().has(p.id)) {
          // 立ち寄った店は印を足す
          ctx.beginPath();
          ctx.arc(sx, sy, 9, 0, Math.PI * 2);
          ctx.strokeStyle = "#ff8a1f";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        if (this.mpp <= 8) label(ctx, p.name, sx + 8, sy + 4, 11, "#1b1b1b");
      }
    }

    // 立ち寄る所（店は「食」、自転車店は「自」、燃料店は「車」の丸。自販機は水色の点）
    for (const r of this.opts.game?.rests?.() ?? []) {
      if (!on(r.kind === "vending" ? "vending" : "shop")) continue;
      if (r.x < v.x0 || r.x > v.x1 || r.z < v.z0 || r.z > v.z1) continue;
      // 引いた縮尺では出さない（多くて地図が見えなくなる）。自販機はさらに寄った時だけ
      if (this.mpp > (r.kind === "vending" ? 3 : 7)) continue;
      const [sx, sy] = toScreen(r.x, r.z);
      ctx.beginPath();
      ctx.arc(sx, sy, r.kind === "vending" ? 4 : 8, 0, Math.PI * 2);
      ctx.fillStyle = r.kind === "vending" ? REST_COLORS.vending : r.kind === "bike" || r.kind === "car" || r.kind === "garage" || r.kind === "jobs" ? REST_COLORS[r.kind] : REST_COLORS.shop;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      if (r.kind !== "vending") {
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText((lang() === "en" ? REST_MARK_EN : REST_MARK)[r.kind] ?? "", sx, sy + 3.5);
        ctx.textAlign = "start";
      }
      if (this.mpp <= 3) label(ctx, r.name, sx + 10, sy + 4, 11, "#1b1b1b");
    }

    // 工場・倉庫（店の仕入れの受け取り）。立ち寄る所と同じく、引いた縮尺では出さない。重なる印は間引く（工業地帯に 150 ほどある）
    if (on("plant") && this.mpp <= 7) {
      const drawn: number[] = [];
      for (const p of this.opts.game?.plants?.() ?? []) {
        if (p.x < v.x0 || p.x > v.x1 || p.z < v.z0 || p.z > v.z1) continue;
        const [sx, sy] = toScreen(p.x, p.z);
        if (!spaced(drawn, sx, sy, this.mpp <= 3 ? 22 : 18)) continue;
        drawPlant(ctx, sx, sy, 7, 1.5);
        if (this.mpp <= 3) label(ctx, tr(p.name), sx + 10, sy + 4, 11, "#1b1b1b");
      }
    }

    // 名所（どの縮尺でも出す。行った名所は塗る）。霧がある時は霧の後に描く（星はいつも、名前は晴れた所だけ。開放の草案 8 章）
    const drawLandmarks = (fogged: ((x: number, z: number) => boolean) | null) => {
      for (const lm of this.opts.game?.landmarks?.() ?? []) {
        // 行き先にした名所は絞り込みで消さない
        if (!on("spot") && !lm.goal) continue;
        if (lm.x < v.x0 || lm.x > v.x1 || lm.z < v.z0 || lm.z > v.z1) continue;
        const [sx, sy] = toScreen(lm.x, lm.z);
        drawLandmark(ctx, sx, sy, lm.visited, lm.goal, 1);
        if (this.mpp <= 40 && !fogged?.(lm.x, lm.z)) label(ctx, lm.name, sx + 10, sy + 4, 12, "#1b1b1b");
      }
    };
    if (!fog) drawLandmarks(null);

    // 結節点（島の名前など。霧の時は霧の上に描く）。名前は営業所・配達員の印より後に描く（印が字を欠かないように。2026-12-05 のユーザーの指定）
    const nodeLabels: (() => void)[] = [];
    const drawNodes = () => {
    for (const n of this.nodes.values()) {
      if (n.x < v.x0 || n.x > v.x1 || n.z < v.z0 || n.z > v.z1) continue;
      const [sx, sy] = toScreen(n.x, n.z);
      const r = n.kind === "town" ? 6 : n.kind === "village" ? 4 : 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = n.kind === "town" ? "#c0262d" : n.kind === "village" ? "#f2f2f2" : "#888";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#202020";
      ctx.stroke();
      if ((n.kind === "town" && this.mpp <= 60) || (n.kind === "village" && this.mpp <= 20))
        nodeLabels.push(() => label(ctx, n.name, sx + r + 3, sy - r - 1, n.kind === "town" ? 14 : 12, "#111"));
    }
    };
    if (!fog) drawNodes();

    // 丁目の名前（拡大時。配達の草案 13 章）
    const book = this.opts.game?.addresses;
    if (book && on("address") && this.mpp <= ADDRESS_SHORT_MPP) {
      const full = this.mpp <= ADDRESS_FULL_MPP;
      // 行き先の印を付けた丁目は印の横に名前を出すので、ここでは描かない
      const marked = new Set((this.opts.game?.marks?.() ?? []).map((m) => m.name));
      ctx.textAlign = "center";
      for (const p of book.points) {
        if (p.x < v.x0 || p.x > v.x1 || p.z < v.z0 || p.z > v.z1 || marked.has(p.name)) continue;
        const [sx, sy] = toScreen(p.x, p.z);
        label(ctx, full || lang() === "en" ? p.name : shortAddress(p), sx, sy + 4, full ? 12 : 11, "#3a3a52");
      }
      ctx.textAlign = "start";
    }
    // 霧（開放の草案 8 章）: ここまでに描いた地形・道・店・丁目の名前・縄張りの塗りを覆う。この後に描く物（名所の星・島の名前・営業所・経路・行き先の印・現在地）は霧の上
    if (fog) {
      drawLandmarks(this.drawFog(ctx, fog, v));
      drawNodes();
    }
    // 自分が取った（白の丸に＋）・取られた（黒の丸に−）丁目
    if (terr)
      for (const k of this.opts.game?.turfMarks?.() ?? []) {
        if (k.x < v.x0 || k.x > v.x1 || k.z < v.z0 || k.z > v.z1) continue;
        const [sx, sy] = toScreen(k.x, k.z);
        ctx.beginPath();
        ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.fillStyle = k.took ? "#ffffff" : "#202020";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = k.took ? "#202020" : "#ffffff";
        ctx.stroke();
        ctx.fillStyle = k.took ? "#202020" : "#ffffff";
        ctx.fillRect(sx - 4, sy - 1, 8, 2);
        if (k.took) ctx.fillRect(sx - 1, sy - 4, 2, 8);
      }
    // 業者の営業所（色の四角。拡大時は業者の名前）
    if (terr)
      for (const d of this.opts.game?.depots?.() ?? []) {
        if (d.x < v.x0 || d.x > v.x1 || d.z < v.z0 || d.z > v.z1) continue;
        const [sx, sy] = toScreen(d.x, d.z);
        ctx.fillStyle = d.color;
        ctx.fillRect(sx - 6, sy - 6, 12, 12);
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffffff";
        ctx.strokeRect(sx - 6, sy - 6, 12, 12);
        if (this.mpp <= 2.6) label(ctx, L(`${d.company} 営業所`, `${nm(d.company)} depot`), sx + 9, sy + 4, 12, "#202020");
      }
    // 面接できる所: 緑の丸に白い「面」。拡大時は面接待ちの人数（縄張りの層を消していても出す）
    for (const d of this.opts.game?.interviews?.() ?? []) {
      if (d.x < v.x0 || d.x > v.x1 || d.z < v.z0 || d.z > v.z1) continue;
      const [sx, sy] = toScreen(d.x, d.z);
      const ix = sx + 10;
      const iy = sy - 10;
      ctx.beginPath();
      ctx.arc(ix, iy, 9, 0, Math.PI * 2);
      ctx.fillStyle = "#2fbf71";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(L("面", "I"), ix, iy + 0.5);
      ctx.textAlign = "start";
      ctx.textBaseline = "alphabetic";
      if (this.mpp <= 2.6) label(ctx, L(`面接 ${d.n} 人`, `Interview ${d.n}`), ix + 12, iy + 4, 12, "#1d7a48");
    }
    // 雇った配達員（顔の丸。拡大時は名前）
    for (const c of this.opts.game?.crew?.() ?? []) {
      if (c.x < v.x0 || c.x > v.x1 || c.z < v.z0 || c.z > v.z1) continue;
      const [sx, sy] = toScreen(c.x, c.z);
      drawCrewMark(ctx, sx, sy, 9, c.img, c.color, 2.5);
      if (this.mpp <= 2.6) label(ctx, c.name, sx + 13, sy + 4, 12, "#202020");
    }
    for (const f of nodeLabels) f();
    // 長距離の便: 経路の線、行き先の名前、トラック（向かう = 塗り、戻る = 白抜き）
    for (const f of this.opts.game?.freight?.() ?? []) {
      ctx.beginPath();
      for (let i = 0; i < f.path.length; i += 2) {
        const [sx, sy] = toScreen(f.path[i], f.path[i + 1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = f.color;
      ctx.setLineDash([10, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      const n = f.path.length;
      const [ex, ey] = toScreen(f.path[n - 2], f.path[n - 1]);
      label(ctx, L(`便 ${f.town}`, `Haul to ${nm(f.town)}`), ex + 8, ey - 6, 13, "#202020");
      for (const t of f.trucks) {
        const [sx, sy] = toScreen(t.x, t.z);
        ctx.fillStyle = t.back ? "#ffffff" : f.color;
        ctx.strokeStyle = t.back ? f.color : "#ffffff";
        ctx.lineWidth = 2;
        ctx.fillRect(sx - 7, sy - 5, 14, 10);
        ctx.strokeRect(sx - 7, sy - 5, 14, 10);
      }
    }
    // 縄張りの凡例（左下。下の帯の上）
    const leg = terr ? (this.opts.game?.legend?.() ?? []) : [];
    if (leg.length) {
      const rows = leg.slice(0, 8);
      // 枠の左端を下のボタンの帯の左端に、枠の下端を帯の 8px 上に揃える（ノッチに掛からないように）
      const at = this.opts.legendAt?.();
      const x = (at?.left ?? 6) + 4;
      let y = (at ? at.bottom - 8 : H - 68) - rows.length * 18 + 6;
      ctx.fillStyle = "rgba(20,24,30,0.72)";
      ctx.fillRect(x - 4, y - 14, 170, rows.length * 18 + 8);
      for (const r of rows) {
        ctx.fillStyle = r.color;
        ctx.fillRect(x + 2, y - 9, 11, 11);
        ctx.fillStyle = "#f2f2f2";
        ctx.font = "12px sans-serif";
        ctx.fillText(tr(r.name), x + 19, y + 1);
        y += 18;
      }
    }
    // 行き先までの経路の線
    const route = this.opts.game?.route?.();
    if (route && route.length >= 4) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i < route.length; i += 2) {
        const [sx, sy] = toScreen(route[i], route[i + 1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = "rgba(4,24,32,0.9)";
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = ROUTE_COLOR;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();
    }
    // 配達の行き先の印。受け取り・届け先は色の付いた大きな針と名前の札。画面の外なら縁に向きの印
    const pulse = (performance.now() % 1400) / 1400;
    const all = this.opts.game?.marks?.() ?? [];
    this.markHits = [];
    const pins: { m: (typeof all)[number]; kind: "pickup" | "dropoff"; sx: number; sy: number; hgt: number; rad: number; color: string }[] = [];
    for (const m of [...all].sort((a, b) => Number(!!a.active) - Number(!!b.active))) {
      const [sx, sy] = toScreen(m.x, m.z);
      if (!m.kind) {
        if (!on("work")) continue;
        if (m.x < v.x0 || m.x > v.x1 || m.z < v.z0 || m.z > v.z1) continue;
        ctx.beginPath();
        ctx.arc(sx, sy, 11, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,138,31,0.35)";
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#ff8a1f";
        ctx.stroke();
        label(ctx, m.name, sx + 14, sy + 4, 13, "#7a3600");
        continue;
      }
      const color = TARGET_COLORS[m.kind];
      const W = this.cssW;
      const H = this.cssH;
      const pad = 26;
      if (sx < pad || sx > W - pad || sy < pad || sy > H - pad) {
        // 画面の外: 中心から行き先へ向かう線が縁と交わる所に、向きの三角
        const cx = W / 2, cy = H / 2;
        const ddx = sx - cx, ddy = sy - cy;
        const t = Math.min((W / 2 - pad) / Math.abs(ddx || 1e-6), (H / 2 - pad) / Math.abs(ddy || 1e-6));
        const ex = cx + ddx * t, ey = cy + ddy * t;
        const l = Math.hypot(ddx, ddy) || 1;
        const ux = ddx / l, uy = ddy / l;
        ctx.beginPath();
        ctx.moveTo(ex + ux * 14, ey + uy * 14);
        ctx.lineTo(ex - ux * 6 - uy * 11, ey - uy * 6 + ux * 11);
        ctx.lineTo(ex - ux * 6 + uy * 11, ey - uy * 6 - ux * 11);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
        if (m.id !== undefined) this.markHits.push({ id: m.id, x0: ex - 22, y0: ey - 22, x1: ex + 22, y1: ey + 22 });
        continue;
      }
      // 広がる輪
      ctx.beginPath();
      ctx.arc(sx, sy, 8 + pulse * 26, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 1 - pulse;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha = 1;
      // 針（先が行き先）
      const hgt = m.active ? 40 : 32;
      const rad = m.active ? 13 : 10;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx - rad * 0.4, sy - hgt * 0.45, sx - rad * 1.05, sy - hgt + rad * 0.9, sx - rad, sy - hgt + rad);
      ctx.arc(sx, sy - hgt + rad, rad, Math.PI, 0);
      ctx.bezierCurveTo(sx + rad * 1.05, sy - hgt + rad * 0.9, sx + rad * 0.4, sy - hgt * 0.45, sx, sy);
      ctx.closePath();
      // 受ける前の注文は白い地に色の縁（受けた物は色で塗る）
      ctx.fillStyle = m.preview ? "#ffffff" : color;
      ctx.fill();
      ctx.lineWidth = m.preview ? 3.5 : 2.5;
      ctx.strokeStyle = m.preview ? color : "#ffffff";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy - hgt + rad, rad * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = m.preview ? color : "#ffffff";
      ctx.fill();
      if (m.id !== undefined) {
        // 針（指で押しやすいよう少し広く）
        this.markHits.push({ id: m.id, x0: sx - rad - 10, y0: sy - hgt - 10, x1: sx + rad + 10, y1: sy + 8 });
      }
      pins.push({ m, kind: m.kind, sx, sy, hgt, rad, color });
    }
    // 名前の札は針を全部描いてから置く（2026-12-02 ユーザーの指定: 近い印の札が重なっていた）。
    // いま向かっている印から順に、針の右・左、だめなら上下へずらして、ほかの札と針に重ならない所を探す。ずらした時は針の頭から細い線を引く
    {
      const W = this.cssW;
      const H = this.cssH;
      const taken: { x0: number; y0: number; x1: number; y1: number }[] = pins.map((p) => ({ x0: p.sx - p.rad, y0: p.sy - p.hgt, x1: p.sx + p.rad, y1: p.sy }));
      const hit = (a: { x0: number; y0: number; x1: number; y1: number }) => taken.some((b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1);
      ctx.font = "bold 13px sans-serif";
      const order = [...pins].sort((a, b) => Number(!!b.m.active) - Number(!!a.m.active) || Number(!!a.m.preview) - Number(!!b.m.preview));
      for (const p of order) {
        const pre = p.m.preview ? L("（受ける前）", " (not accepted)") : "";
        const text = L(`${TARGET_LABELS[p.kind]}　${p.m.name}${pre}`, `${tr(TARGET_LABELS[p.kind])}  ${tr(p.m.name)}${pre}`);
        // 届け先の札の右に、届ける期限までの残り（受ける前は期限の長さ）。1 分を切ったら赤（2026-12-02 ユーザーの指定）
        const due =
          p.kind !== "dropoff" ? null
          : p.m.remaining !== undefined ? { text: L(`残り ${fmtDuration(p.m.remaining)}`, `${fmtDuration(p.m.remaining)} left`), color: p.m.remaining < 60 ? "#ff6b6b" : "#ffd84a" }
          : p.m.limit !== undefined ? { text: L(`期限 ${fmtDuration(p.m.limit)}`, `Due ${fmtDuration(p.m.limit)}`), color: "#c9d2dc" }
          : null;
        const tw = ctx.measureText(text).width;
        const dw = due ? ctx.measureText(due.text).width + 10 : 0;
        const bw = tw + dw + 14;
        const bh = 22;
        const headY = p.sy - p.hgt + p.rad;
        const right = p.sx + p.rad + 6;
        const left = p.sx - p.rad - 6 - bw;
        // 右に入らなければ左を先に試す
        const xs = right + bw <= W - 4 ? [right, left] : [left, right];
        let best: { x: number; y: number } | null = null;
        for (const dy of [0, 26, -26, 52, -52, 78, -78, 104, -104]) {
          for (const x of xs) {
            const y = headY - 11 + dy;
            const r = { x0: x - 2, y0: y - 2, x1: x + bw + 2, y1: y + bh + 2 };
            if (x < 2 || x + bw > W - 2 || y < 2 || y + bh > H - 2) continue;
            if (!hit(r)) {
              best = { x, y };
              break;
            }
          }
          if (best) break;
        }
        const bx = best?.x ?? xs[0];
        const by = best?.y ?? headY - 11;
        taken.push({ x0: bx, y0: by, x1: bx + bw, y1: by + bh });
        if (Math.abs(by + 11 - headY) > 1) {
          // ずらした札へ、針の頭から細い線
          ctx.beginPath();
          ctx.moveTo(p.sx, headY);
          ctx.lineTo(bx < p.sx ? bx + bw : bx, by + bh / 2);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(14,18,24,0.88)";
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 6);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.fillRect(bx, by, 4, bh);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(text, bx + 9, by + 16);
        if (due) {
          ctx.fillStyle = due.color;
          ctx.fillText(due.text, bx + 9 + tw + 10, by + 16);
        }
        if (p.m.id !== undefined) this.markHits.push({ id: p.m.id, x0: bx - 4, y0: by - 6, x1: bx + bw + 4, y1: by + 28 });
      }
    }

    // 印（起点候補の 15km 円）
    const mk = this.opts.mark;
    if (mk) {
      const [sx, sy] = toScreen(mk.x, mk.z);
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, mk.r / this.mpp, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.stroke();
    }

    // 行き先と現在地
    const game = this.opts.game;
    if (game) {
      // 足した行き先: 今の行き先から回る順に点線でつなぎ、旗に番号を付ける
      const stops = game.stops?.() ?? [];
      if (stops.length >= 2) {
        const pts = stops.map((p) => toScreen(p.x, p.z));
        ctx.setLineDash([7, 6]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(47, 208, 255, 0.85)";
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        ctx.setLineDash([]);
        pts.forEach(([sx, sy], i) => {
          if (i > 0) {
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx, sy - 22);
            ctx.strokeStyle = "#08202a";
            ctx.lineWidth = 2.5;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(sx, sy - 22);
            ctx.lineTo(sx + 14, sy - 17);
            ctx.lineTo(sx, sy - 12);
            ctx.closePath();
            ctx.fillStyle = "#9fe9ff";
            ctx.fill();
            ctx.stroke();
          }
          // 番号（旗の竿の左）
          ctx.beginPath();
          ctx.arc(sx - 10, sy - 22, 9, 0, Math.PI * 2);
          ctx.fillStyle = "#08202a";
          ctx.fill();
          ctx.strokeStyle = "#2fd0ff";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 12px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(i + 1), sx - 10, sy - 21.5);
          ctx.textAlign = "start";
          ctx.textBaseline = "alphabetic";
        });
      }
      const g = game.goal();
      if (g) {
        const [sx, sy] = toScreen(g.x, g.z);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, sy - 22);
        ctx.strokeStyle = "#08202a";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx, sy - 22);
        ctx.lineTo(sx + 14, sy - 17);
        ctx.lineTo(sx, sy - 12);
        ctx.closePath();
        ctx.fillStyle = "#2fd0ff";
        ctx.fill();
        ctx.stroke();
      }
      const me = game.player();
      if (me) {
        const [sx, sy] = toScreen(me.x, me.z);
        const fx = me.dx, fz = me.dz;
        const px = -fz, pz = fx;
        ctx.beginPath();
        ctx.moveTo(sx + fx * 12, sy + fz * 12);
        ctx.lineTo(sx - fx * 7 + px * 8, sy - fz * 7 + pz * 8);
        ctx.lineTo(sx - fx * 3, sy - fz * 3);
        ctx.lineTo(sx - fx * 7 - px * 8, sy - fz * 7 - pz * 8);
        ctx.closePath();
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#111";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    this.opts.onStatus?.(this.status());
  }

  private fogCanvas: HTMLCanvasElement | null = null;
  private maskCanvas: HTMLCanvasElement | null = null;

  /**
   * 冒険の地図（冒険の草案 2 章）: 未走行の道を、走った道と現在地から reveal m 以内だけ描く。
   * 別の画面に描いてから、走った道を太く引いた形と現在地の円で切り抜いて重ねる
   */
  private drawRevealed(ctx: CanvasRenderingContext2D, draw: (c: CanvasRenderingContext2D) => void, reveal: number, me: { x: number; z: number } | null) {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const fit = (c: HTMLCanvasElement | null) => {
      const cv = c ?? document.createElement("canvas");
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      return cv;
    };
    const fog = (this.fogCanvas = fit(this.fogCanvas));
    const mask = (this.maskCanvas = fit(this.maskCanvas));
    const t = ctx.getTransform();
    const f = fog.getContext("2d")!;
    const m = mask.getContext("2d")!;
    for (const c of [f, m]) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, W, H);
      c.setTransform(t);
      c.lineCap = "round";
      c.lineJoin = "round";
    }
    draw(f);
    m.strokeStyle = "#000";
    m.lineWidth = reveal * 2;
    m.stroke(this.riddenPath!);
    if (me) {
      m.beginPath();
      m.arc(me.x - this.anchorX, me.z - this.anchorZ, reveal, 0, Math.PI * 2);
      m.fillStyle = "#000";
      m.fill();
    }
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.globalCompositeOperation = "destination-in";
    f.drawImage(mask, 0, 0);
    f.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(fog, 0, 0);
    ctx.restore();
  }

  /** 走った区間が (x, z) から r m 以内にあるか（この地図に読み込んである道路で調べる。冒険のワープ） */
  nearRidden(ridden: RiddenLog, x: number, z: number, r: number): boolean {
    const r2 = r * r;
    for (const id of ridden.roads()) {
      const rd = this.roads.get(id)?.road;
      if (!rd) continue;
      const P = rd.points;
      const n = P.length / 3;
      const ds = rd.length / (n - 1);
      for (const [s0, s1] of ridden.runs(id)) {
        for (let i = Math.max(0, Math.floor(s0 / ds)); i <= Math.min(n - 1, Math.ceil(s1 / ds)); i++) {
          const dx = P[i * 3] + rd.origin[0] - x;
          const dz = P[i * 3 + 2] + rd.origin[1] - z;
          if (dx * dx + dz * dz <= r2) return true;
        }
      }
    }
    return false;
  }

  private fogLayerCanvas: HTMLCanvasElement | null = null;

  /**
   * 配達の地図の霧（開放の草案 8 章）。地図の全体に靄の絵（世界に貼り付けた模様。地図を動かすと一緒に動く）を敷き、
   * 開いた地区の升を抜いてから重ねる。抜いた縁は soft (m) の幅でぼかす。
   * 返すのは、その所が霧の中かを調べる関数（名所の名前を出すかに使う）
   */
  private drawFog(ctx: CanvasRenderingContext2D, fog: NonNullable<ReturnType<NonNullable<GameMapLayer["fog"]>>>, v: Rect): (x: number, z: number) => boolean {
    const Wd = this.canvas.width;
    const Hd = this.canvas.height;
    const cv = (this.fogLayerCanvas ??= document.createElement("canvas"));
    if (cv.width !== Wd || cv.height !== Hd) {
      cv.width = Wd;
      cv.height = Hd;
    }
    const f = cv.getContext("2d", { willReadFrequently: true })!;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.clearRect(0, 0, Wd, Hd);
    // 世界座標 (m) で描く変換
    const toWorld = () => {
      f.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      f.translate(this.cssW / 2, this.cssH / 2);
      f.scale(1 / this.mpp, 1 / this.mpp);
      f.translate(-this.cx, -this.cz);
    };
    // 靄: 大きな模様で濃さ（透け具合）を、小さな模様で色のむらを付ける
    const tex = mistTexture();
    for (const [tile, alpha, op] of [
      [MIST_TILE, 1, "source-over"],
      [MIST_TILE * 0.29, 0.45, "source-atop"],
    ] as const) {
      toWorld();
      const s = tile / tex.width;
      f.scale(s, s);
      f.globalAlpha = alpha;
      f.globalCompositeOperation = op;
      f.fillStyle = f.createPattern(tex, "repeat")!;
      f.fillRect(v.x0 / s, v.z0 / s, (v.x1 - v.x0) / s, (v.z1 - v.z0) / s);
    }
    // 晴らす: 開いた地区の升の絵で抜く。縁をぼかすため、絵は画面の外に描いてその影（ぼかし付き）だけを戻す（影のずらしは変換に掛からない画素の値）
    const OFF = 20000;
    f.setTransform(this.dpr, 0, 0, this.dpr, -OFF, 0);
    f.translate(this.cssW / 2, this.cssH / 2);
    f.scale(1 / this.mpp, 1 / this.mpp);
    f.translate(-this.cx, -this.cz);
    f.globalAlpha = 1;
    f.globalCompositeOperation = "destination-out";
    f.shadowColor = "#000";
    f.shadowBlur = (fog.soft / this.mpp) * this.dpr;
    f.shadowOffsetX = OFF;
    f.imageSmoothingEnabled = true;
    // 見えている所（ぼかしの幅を足す）だけを描く（寄った時に絵の全体を描くと、影が大きすぎて描かれず全部霧になった）
    const iw = fog.open.width;
    const ih = fog.open.height;
    const cw = (fog.x1 - fog.x0) / iw;
    const ch = (fog.z1 - fog.z0) / ih;
    const pad = fog.soft * 3;
    const i0 = Math.max(0, Math.floor((v.x0 - pad - fog.x0) / cw));
    const j0 = Math.max(0, Math.floor((v.z0 - pad - fog.z0) / ch));
    const i1 = Math.min(iw, Math.ceil((v.x1 + pad - fog.x0) / cw));
    const j1 = Math.min(ih, Math.ceil((v.z1 + pad - fog.z0) / ch));
    if (i1 > i0 && j1 > j0) f.drawImage(fog.open, i0, j0, i1 - i0, j1 - j0, fog.x0 + i0 * cw, fog.z0 + j0 * ch, (i1 - i0) * cw, (j1 - j0) * ch);
    f.shadowColor = "transparent";
    f.shadowBlur = 0;
    f.shadowOffsetX = 0;
    f.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cv, 0, 0);
    ctx.restore();
    return (x, z) => {
      const px = Math.floor(((x - v.x0) / this.mpp) * this.dpr);
      const py = Math.floor(((z - v.z0) / this.mpp) * this.dpr);
      if (px < 0 || py < 0 || px >= Wd || py >= Hd) return false;
      return f.getImageData(px, py, 1, 1).data[3] > 128;
    };
  }

  private rebuildRidden(ridden: RiddenLog) {
    this.riddenVersion = ridden.version;
    const path = new Path2D();
    for (const id of ridden.roads()) {
      const r = this.roads.get(id)?.road;
      if (!r) continue;
      const P = r.points;
      const n = P.length / 3;
      const ds = r.length / (n - 1);
      for (const [s0, s1] of ridden.runs(id)) {
        const i0 = Math.max(0, Math.floor(s0 / ds));
        const i1 = Math.min(n - 1, Math.ceil(s1 / ds));
        for (let i = i0; i <= i1; i += 2) {
          const x = P[i * 3] + r.origin[0] - this.anchorX;
          const z = P[i * 3 + 2] + r.origin[1] - this.anchorZ;
          if (i === i0) path.moveTo(x, z);
          else path.lineTo(x, z);
        }
      }
    }
    this.riddenPath = path;
  }
}

/** 線路の道のり s の位置（道路と同じ点列の形） */
export function railPoint(l: RailLine, s: number): { x: number; y: number; z: number } {
  return roadPoint(l as unknown as Road, s);
}

export function roadPoint(r: Road, s: number): { x: number; y: number; z: number } {
  const n = r.points.length / 3;
  const ds = r.length / (n - 1);
  let f = s / ds;
  f = Math.max(0, Math.min(n - 1, f));
  const i = Math.min(n - 2, Math.floor(f));
  const t = f - i;
  const P = r.points;
  return {
    x: r.origin[0] + P[i * 3] + (P[i * 3 + 3] - P[i * 3]) * t,
    y: P[i * 3 + 1] + (P[i * 3 + 4] - P[i * 3 + 1]) * t,
    z: r.origin[1] + P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * t,
  };
}

function bounds(r: Road): Rect {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < r.points.length; i += 3) {
    const x = r.points[i] + r.origin[0];
    const z = r.points[i + 2] + r.origin[1];
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  return { x0, z0, x1, z1 };
}

function segDist2(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const vv = vx * vx + vz * vz;
  let t = vv > 0 ? ((px - ax) * vx + (pz - az) * vz) / vv : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = ax + vx * t - px;
  const dz = az + vz * t - pz;
  return dx * dx + dz * dz;
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) {
  text = tr(text);
  ctx.font = `600 ${size}px system-ui, "Hiragino Sans", "Yu Gothic UI", sans-serif`;
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export const POI_COLORS = { cafe: "#8a4b16", pass: "#3b2f8f", viewpoint: "#0a7f86" } as const;

/** 名所の印: 星（行った名所は金色、まだは白、行き先は水色の縁） */
export function drawLandmark(ctx: CanvasRenderingContext2D, x: number, y: number, visited: boolean, goal: boolean, k: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = (i % 2 ? 3.6 : 8.5) * k;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = visited ? "#f2b632" : "#ffffff";
  ctx.fill();
  ctx.lineWidth = (goal ? 2.6 : 1.6) * k;
  ctx.strokeStyle = goal ? "#2fd0ff" : "#7a4a00";
  ctx.stroke();
}

export function drawPoi(ctx: CanvasRenderingContext2D, kind: Poi["kind"], x: number, y: number) {
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#fff";
  ctx.fillStyle = POI_COLORS[kind];
  ctx.beginPath();
  if (kind === "cafe") ctx.rect(x - 5, y - 5, 10, 10);
  else if (kind === "pass") {
    ctx.moveTo(x, y - 7);
    ctx.lineTo(x + 6, y + 4);
    ctx.lineTo(x - 6, y + 4);
    ctx.closePath();
  } else {
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x + 6, y);
    ctx.lineTo(x, y + 6);
    ctx.lineTo(x - 6, y);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
}

export { ROAD_CLASSES };
