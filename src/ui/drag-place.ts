// 画面の部品を指（マウス）で引いて、画面の中の好きな所へ動かす（2026-12-03 のユーザーの指定。小地図とスマホ）。
// 押してから 10px 動かすまでは今まで通りの操作（押す・畳む・地図を開く）。動かしたら、その後の click は捨てる。
// 置いた所は端末に覚える（動かせる幅・高さに対する割合。画面の大きさが変わっても画面の内に収める）。

import { platform } from "../platform/index.ts";

const KEY = "hud-places";
/** これだけ動かしたら引いていると見なす (px) */
const SLOP = 10;
/** 画面の端からの余白 (px) */
const EDGE = 4;

type Places = Record<string, { rx: number; ry: number }>;
let places: Places = {};
const loaded = platform.storage.load(KEY).then((t) => {
  try {
    const j = JSON.parse(t ?? "{}");
    if (j && typeof j === "object") places = j as Places;
  } catch {
    places = {};
  }
});
const store = () => void platform.storage.save(KEY, JSON.stringify(places));

const all = new Set<DragPlace>();

/** その部品を動かしたことがあるか（はじめの案内を閉じる時に見る） */
export const isPlaced = (id: string): boolean => !!places[id];

/** 動かした部品を、全部もとの置き場所（CSS）へ戻す */
export function resetPlaces() {
  places = {};
  store();
  for (const d of all) d.reset();
}

export class DragPlace {
  /** 置き直した（置いた所の左上・大きさ） */
  onPlace: (r: DOMRect) => void = () => {};

  constructor(
    private readonly el: HTMLElement,
    private readonly id: string,
    /** 押した所から引いてよいか（中を送る一覧などは除く） */
    accept: (target: Element) => boolean = () => true,
  ) {
    all.add(this);
    let down: { x: number; y: number; left: number; top: number; id: number } | null = null;
    let dragging = false;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !(e.target instanceof Element) || !accept(e.target)) return;
      const r = el.getBoundingClientRect();
      down = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, id: e.pointerId };
      dragging = false;
    });
    addEventListener("pointermove", (e) => {
      if (!down || e.pointerId !== down.id) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!dragging && Math.hypot(dx, dy) < SLOP) return;
      if (!dragging) el.classList.add("dragging");
      dragging = true;
      e.preventDefault();
      this.put(down.left + dx, down.top + dy);
    });
    const end = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      down = null;
      if (!dragging) return;
      dragging = false;
      el.classList.remove("dragging");
      this.remember();
      // 引いた後に来る click（押す・畳む・地図を開く）は捨てる
      const eat = (c: Event) => {
        c.stopPropagation();
        c.preventDefault();
      };
      addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", eat, { capture: true }), 0);
    };
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
    // 大きさが変わった（畳む・開く）・画面の大きさが変わった時は、覚えた所へ置き直す（画面の内に収める）
    const again = () => this.restore();
    addEventListener("resize", again);
    new ResizeObserver(again).observe(el);
    void loaded.then(again);
  }

  /** 左上を (x, y) に置く（画面の内に収める） */
  private put(x: number, y: number) {
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    const cx = Math.max(EDGE, Math.min(innerWidth - w - EDGE, x));
    const cy = Math.max(EDGE, Math.min(innerHeight - h - EDGE, y));
    const s = this.el.style;
    s.left = `${Math.round(cx)}px`;
    s.top = `${Math.round(cy)}px`;
    s.right = "auto";
    s.bottom = "auto";
    this.onPlace(this.el.getBoundingClientRect());
  }

  private remember() {
    const r = this.el.getBoundingClientRect();
    const fw = Math.max(1, innerWidth - r.width - 2 * EDGE), fh = Math.max(1, innerHeight - r.height - 2 * EDGE);
    places[this.id] = { rx: Math.min(1, Math.max(0, (r.left - EDGE) / fw)), ry: Math.min(1, Math.max(0, (r.top - EDGE) / fh)) };
    store();
  }

  private restore() {
    const p = places[this.id];
    if (!p || this.el.offsetWidth === 0) {
      if (!p) this.onPlace(this.el.getBoundingClientRect());
      return;
    }
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    this.put(EDGE + p.rx * (innerWidth - w - 2 * EDGE), EDGE + p.ry * (innerHeight - h - 2 * EDGE));
  }

  /** もとの置き場所（CSS）へ戻す */
  reset() {
    const s = this.el.style;
    s.left = s.top = s.right = s.bottom = "";
    this.onPlace(this.el.getBoundingClientRect());
  }
}
