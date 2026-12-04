// メニュー系の画面（.stamp-book）を、見出しの帯を押して画面の中で動かす（2026-12-04 のユーザーの指定
// 「今後運転しながら経営することになるので、このメニュー系の画面、画面内で動かせるようにしたい」）。
// 画面ごとの 1 つの仕組みにせず、document で見出しの帯の押し下げを受ける（どの画面にも効く）。
// 動かした量は画面の種類（.stamp-book の次の class）ごとに覚え、次に開いた時・次に起動した時も同じ所に出す。
// 見出しの帯を 2 回続けて押すと真ん中に戻す。画面の全体が画面の中に収まるように止める（横の画面では左右に寄せられる）。

import { platform } from "../platform/index.ts";

const KEY = "panel-pos";
/** 画面の種類 → ずらした量（px） */
let saved: Record<string, [number, number]> = {};

/** 画面の種類（.stamp-book のほかの class の最後。経営の画面は "ranking company" なので company） */
const kindOf = (el: HTMLElement) => [...el.classList].filter((c) => c !== "stamp-book" && c !== "hidden" && c !== "moved").at(-1) ?? "stamp-book";

function apply(el: HTMLElement, dx: number, dy: number) {
  el.style.translate = dx || dy ? `${Math.round(dx)}px ${Math.round(dy)}px` : "";
  el.classList.toggle("moved", !!(dx || dy));
}

/** 画面の全体が画面の中（端の安全な余白の内）に収まるよう、ずらす量を止める */
function clampTo(el: HTMLElement, dx: number, dy: number, base: DOMRect): [number, number] {
  const cs = getComputedStyle(document.documentElement);
  const px = (v: string) => parseFloat(cs.getPropertyValue(v)) || 0;
  const x0 = px("--safe-l") + 4;
  const x1 = window.innerWidth - px("--safe-r") - 4;
  const y0 = px("--safe-t") + 4;
  const y1 = window.innerHeight - px("--safe-b") - 4;
  const lo = (a: number, b: number, v: number) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v)));
  return [lo(x0 - base.left, x1 - base.right, dx), lo(y0 - base.top, y1 - base.bottom, dy)];
}

function persist() {
  void platform.storage.save(KEY, JSON.stringify(saved));
}

/** 一度だけ呼ぶ（起動の時） */
export function installPanelDrag() {
  void platform.storage.load(KEY).then((v) => {
    try {
      const o = v ? (JSON.parse(v) as Record<string, unknown>) : {};
      for (const [k, p] of Object.entries(o)) if (Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n))) saved[k] = [p[0], p[1]];
    } catch {
      saved = {};
    }
    for (const el of document.querySelectorAll<HTMLElement>(".stamp-book")) {
      const p = saved[kindOf(el)];
      if (p) apply(el, p[0], p[1]);
    }
  });
  // 後から作られた画面にも、覚えた所を当てる
  new MutationObserver((list) => {
    for (const r of list)
      for (const n of r.addedNodes)
        if (n instanceof HTMLElement && n.classList.contains("stamp-book")) {
          const p = saved[kindOf(n)];
          if (p) apply(n, p[0], p[1]);
        }
  }).observe(document.body, { childList: true });

  let drag: { el: HTMLElement; id: number; x: number; y: number; dx: number; dy: number; base: DOMRect; moved: boolean } | null = null;
  let lastTap = 0;
  document.addEventListener(
    "pointerdown",
    (e) => {
      const t = e.target as HTMLElement | null;
      const head = t?.closest?.(".stamp-head") as HTMLElement | null;
      const el = head?.parentElement;
      if (!head || !el?.classList.contains("stamp-book")) return;
      // 見出しの中のボタン（閉じる・タブなど）はそのまま押せる
      if (t?.closest("button, a, input, select, textarea")) return;
      const p = saved[kindOf(el)] ?? [0, 0];
      // 動かす前の位置（ずらす前の箱）
      const r = el.getBoundingClientRect();
      const base = new DOMRect(r.left - p[0], r.top - p[1], r.width, r.height);
      drag = { el, id: e.pointerId, x: e.clientX, y: e.clientY, dx: p[0], dy: p[1], base, moved: false };
      head.setPointerCapture?.(e.pointerId);
    },
    true,
  );
  document.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const mx = e.clientX - drag.x;
    const my = e.clientY - drag.y;
    if (!drag.moved && Math.abs(mx) + Math.abs(my) < 6) return;
    drag.moved = true;
    const [x, y] = clampTo(drag.el, drag.dx + mx, drag.dy + my, drag.base);
    apply(drag.el, x, y);
    e.preventDefault();
  });
  const end = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    const k = kindOf(d.el);
    if (d.moved) {
      const [x, y] = clampTo(d.el, d.dx + e.clientX - d.x, d.dy + e.clientY - d.y, d.base);
      saved[k] = [Math.round(x), Math.round(y)];
      apply(d.el, x, y);
      persist();
      return;
    }
    // 2 回続けて押すと真ん中に戻す
    const now = performance.now();
    if (now - lastTap < 350 && saved[k]) {
      delete saved[k];
      apply(d.el, 0, 0);
      persist();
      lastTap = 0;
    } else lastTap = now;
  };
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
  // 画面の大きさが変わったら、外へ出た物を戻す
  window.addEventListener("resize", () => {
    for (const el of document.querySelectorAll<HTMLElement>(".stamp-book.moved")) {
      const p = saved[kindOf(el)];
      if (!p) continue;
      apply(el, 0, 0);
      const base = el.getBoundingClientRect();
      const [x, y] = clampTo(el, p[0], p[1], base);
      apply(el, x, y);
    }
  });
}
