// ゲーム内の世界地図（モック仕様 7.4）。M1 の 2D 地図に、走った道・現在地・行き先・立ち寄った店を重ねる。
// 地図を押すと行き先を指定する。「ワープ」を押してから地図を押すと、押した所の近くの走る道へ移る。開いている間だけ地図用の Worker を動かす。

import type { WorldChoice } from "../world-choice.ts";
import { platform } from "../platform/index.ts";
import { creditLine } from "./credit.ts";
import { lang, tr } from "../shared/i18n.ts";
import { ALL_MAP_LAYERS, DEFAULT_MAP_LAYERS, type GameMapLayer, MAP_LAYERS, type MapLayerKey, parseMapLayers, WorldMap } from "./world-map.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

const MPP_KEY = "map-mpp";
/** 地図に出す物の絞り込み（MAP_LAYERS の key の並び）。端末に覚えておく */
const LAYERS_KEY = "map-layers3";
// 2026-12-03 に始めの組を「住所・頼み事」だけにした時、覚える所を map-layers3 に替えた（前の組は引き継がず、新しい始めの組から）

/** 地図の下の案内（Game が日本語で組んだ文）を今の言語にする。形の分かる物だけ組み直し、ほかは tr */
function infoText(text: string): string {
  if (lang() === "ja") return text;
  const goal = /^(.+)まで 直線 ([\d.]+) km(（経路を探索中）)?$/.exec(text);
  if (goal) return `${tr(goal[1])}: ${goal[2]} km straight${goal[3] ? " (finding a route)" : ""}`;
  const route = /^(?:(受け取り|届け先)の)?(.+)へ経路を引いた$/.exec(text);
  if (route) return `Route set to ${route[1] ? `${tr(route[1])}: ` : ""}${tr(route[2])}`;
  return tr(text);
}

export class MapOverlay {
  readonly root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private info: HTMLElement;
  /** 下のボタンの帯（縄張りの凡例をこの左端に揃える） */
  private bar: HTMLElement;
  private clearBtn: HTMLButtonElement;
  private warpBtn: HTMLButtonElement;
  /** 次に地図を押した所へワープする（地図を閉じると戻る） */
  warping = false;
  /** 「行き先を足す」: 押した所・印を、今の行き先の後に足す（2026-12-05 のユーザーの指定。5 か所まで。配達だけ） */
  adding = false;
  private addBtn: HTMLButtonElement;
  private addHint: string | null = null;
  map: WorldMap | null = null;
  /** 最後に見ていた縮尺 (m/px)。開き直しても同じ縮尺で出す（配達の草案 26 章）。端末に覚えておく */
  private mpp = 10;
  /** 地図に出す物（上の札で選ぶ） */
  private layers: Set<MapLayerKey> = new Set(DEFAULT_MAP_LAYERS);
  private chips = new Map<MapLayerKey | "all", HTMLButtonElement>();
  onClose: () => void = () => {};
  onClearGoal: () => void = () => {};
  /**
   * ワープの釦を押した時（配達では自分の業者の営業所へだけ。配達の草案 45 章）。true を返したらワープの間にしない。
   * null なら押した所へ自由にワープ（サイクリング）
   */
  onWarpButton: (() => boolean) | null = null;
  /** ワープの間の案内（null なら「その近くの走る道へ」） */
  private warpHint: string | null = null;

  constructor(
    private seed: number,
    private world?: WorldChoice,
  ) {
    void platform.storage.load(MPP_KEY).then((t) => {
      const v = Number(t);
      if (t && v > 0 && Number.isFinite(v) && !this.map) this.mpp = v;
    });
    this.root = h("div", "map-overlay hidden");
    document.body.appendChild(this.root);
    this.canvas = h("canvas", "map-canvas", "", this.root);
    // 出す物の札（上の帯。押すたびに出す・出さないを切り替える。「全部」は全部出す／全部消す）
    void (async () => {
      const t = await platform.storage.load(LAYERS_KEY);
      this.layers = t !== null ? parseMapLayers(t) : new Set(DEFAULT_MAP_LAYERS);
      this.applyLayers();
    })();
    const chips = h("div", "map-layers", "", this.root);
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", tr("地図に出す物"));
    const chip = (key: MapLayerKey | "all", label: string) => {
      const b = h("button", "map-chip", label, chips);
      b.type = "button";
      b.addEventListener("click", () => this.toggleLayer(key));
      this.chips.set(key, b);
    };
    chip("all", "全部");
    for (const l of MAP_LAYERS) chip(l.key, l.label);
    this.applyLayers();
    // 出典（北海道の世界。地図を出している間は見える所に置く。北海道の草案 3.1・3.2）
    if (world?.attribution.length) this.root.appendChild(creditLine(world, "map-credit"));
    const bar = (this.bar = h("div", "map-bar", "", this.root));
    this.info = h("div", "map-info", "", bar);
    this.clearBtn = h("button", "btn", "行き先を消す", bar);
    this.clearBtn.type = "button";
    this.clearBtn.addEventListener("click", () => this.onClearGoal());
    this.addBtn = h("button", "btn hidden", "行き先を足す", bar);
    this.addBtn.type = "button";
    this.addBtn.setAttribute("aria-pressed", "false");
    this.addBtn.addEventListener("click", () => this.setAdding(!this.adding));
    this.warpBtn = h("button", "btn", "ワープ", bar);
    this.warpBtn.type = "button";
    this.warpBtn.setAttribute("aria-pressed", "false");
    this.warpBtn.addEventListener("click", () => {
      if (!this.warping && this.onWarpButton?.()) return;
      this.setWarping(!this.warping);
    });
    const zin = h("button", "btn", "＋", bar);
    zin.type = "button";
    zin.setAttribute("aria-label", tr("拡大"));
    zin.addEventListener("click", () => this.zoom(0.5));
    const zout = h("button", "btn", "－", bar);
    zout.type = "button";
    zout.setAttribute("aria-label", tr("縮小"));
    zout.addEventListener("click", () => this.zoom(2));
    const close = h("button", "btn", "閉じる", bar);
    close.type = "button";
    close.addEventListener("click", () => this.close());
  }

  get isOpen() {
    return this.map !== null;
  }

  open(x: number, z: number, layer: GameMapLayer) {
    if (this.map) return;
    this.root.classList.remove("hidden");
    this.map = new WorldMap(this.canvas, { seed: this.seed, world: this.world?.local ? "hokkaido" : undefined, base: this.world?.local ? this.world.base : undefined, x, z, mpp: this.mpp, game: layer, legendAt: () => this.legendAt() });
    this.applyLayers();
  }

  /** 縄張りの凡例の置き所（地図のキャンバスの中の座標）: 左端は下のボタンの帯の左端、下端は帯の上端 */
  private legendAt() {
    const c = this.canvas.getBoundingClientRect();
    const b = this.bar.getBoundingClientRect();
    if (!b.width) return null;
    return { left: b.left - c.left, bottom: b.top - c.top };
  }

  close() {
    if (!this.map) return;
    this.mpp = this.map.mpp;
    void platform.storage.save(MPP_KEY, String(this.mpp));
    this.map.destroy();
    this.map = null;
    this.setWarping(false);
    this.setAdding(false);
    this.root.classList.add("hidden");
    this.onClose();
  }

  private toggleLayer(key: MapLayerKey | "all") {
    if (key === "all") this.layers = [...this.avail].every((k) => this.layers.has(k)) ? new Set() : new Set(ALL_MAP_LAYERS);
    else if (this.layers.has(key)) this.layers.delete(key);
    else this.layers.add(key);
    void platform.storage.save(LAYERS_KEY, JSON.stringify([...this.layers]));
    this.applyLayers();
  }

  /** 段でまだ出さない絞り込み（開放の草案）。その札を隠し、地図にも出さない。覚えた組は変えない */
  private avail: ReadonlySet<MapLayerKey> = ALL_MAP_LAYERS;

  /** 出している物（小地図も同じ物だけ出す。2026-12-03 のユーザーの指定） */
  shown(k: MapLayerKey): boolean {
    return this.layers.has(k) && this.avail.has(k);
  }
  setAvailable(keys: ReadonlySet<MapLayerKey>) {
    this.avail = keys;
    this.applyLayers();
  }

  private applyLayers() {
    const shown = new Set([...this.layers].filter((k) => this.avail.has(k)));
    for (const [k, b] of this.chips) {
      const on = k === "all" ? [...this.avail].every((x) => shown.has(x)) : shown.has(k);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
      if (k !== "all") b.classList.toggle("hidden", !this.avail.has(k));
    }
    this.map?.setLayers(shown);
  }

  private zoom(f: number) {
    const m = this.map;
    if (m) m.setView(m.cx, m.cz, m.mpp * f);
  }

  /** 「行き先を足す」を出すか（配達だけ）と、足している間の案内 */
  setAddButton(show: boolean, hint: string | null) {
    this.addBtn.classList.toggle("hidden", !show);
    if (!show && this.adding) this.setAdding(false);
    this.addHint = hint;
  }

  setAdding(on: boolean) {
    this.adding = on;
    this.addBtn.classList.toggle("active", on);
    this.addBtn.setAttribute("aria-pressed", String(on));
    if (on && this.warping) this.setWarping(false);
  }

  setWarping(on: boolean) {
    if (on && this.adding) this.setAdding(false);
    this.warping = on;
    this.warpBtn.classList.toggle("active", on);
    this.warpBtn.setAttribute("aria-pressed", String(on));
  }

  /** ワープの釦の文字と、押せるか、ワープの間の案内（開くたびに遊び方に合わせる） */
  setWarpButton(label: string, enabled: boolean, hint: string | null) {
    const t = tr(label);
    if (this.warpBtn.textContent !== t) this.warpBtn.textContent = t;
    this.warpBtn.disabled = !enabled;
    this.warpHint = hint;
  }

  /** 行き先までの直線距離と、行き先があるか（ワープの間はワープの操作を出す） */
  setInfo(text: string, hasGoal: boolean, note = "") {
    if (note) text = note;
    else if (this.warping) text = this.warpHint ?? "地図を押すと、その近くの走る道へワープ";
    else if (this.adding && this.addHint) text = this.addHint;
    text = infoText(text);
    if (this.info.textContent !== text) this.info.textContent = text;
    this.clearBtn.disabled = !hasGoal;
  }
}
