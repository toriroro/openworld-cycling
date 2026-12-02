// はじめの案内（配達の草案 38.3）: その操作が要る時に初めて 1 回だけ、ボタン・欄を光らせて、横に説明の吹き出しを出す。
// 走りは止めない。出した案内は端末に覚える（配達をはじめからにした時は出し直す。2026-12-02）。メニューから出し直す・出さないにできる。

import { platform } from "../platform/index.ts";
import { guideFaceImg, guideFaceOf, preloadGuideFaces } from "./guide-mascot.ts";
import { tr } from "../shared/i18n.ts";

export interface CoachStep {
  id: string;
  /** 説明（1〜2 行） */
  text: string;
  /** 光らせる所。無ければ出さない（出している間に無くなったら隠し、また出てきたら出す） */
  target: () => HTMLElement | null;
  /** 済んだら閉じる（覚える） */
  done?: () => boolean;
  /** 光らせた所を押したら閉じる（既定 true。メニューを開く手前のボタンなどは false） */
  closeOnPress?: boolean;
  /** これだけ出したら閉じる (秒)。済んだ時が決まらない案内に付ける（出している間はほかの案内を出さないため） */
  seconds?: number;
}

const KEY = "guide";
/** 吹き出しと光らせる所の間 (px)、画面の端からの余白 (px) */
const GAP = 10;
const EDGE = 8;

export class Coach {
  private seen = new Set<string>();
  private off = false;
  private cur: { step: CoachStep; ring: HTMLElement; bubble: HTMLElement; el: HTMLElement | null; at: number } | null = null;
  private readonly onPress = (e: PointerEvent) => {
    const c = this.cur;
    if (c && c.el && c.step.closeOnPress !== false && e.target instanceof Node && c.el.contains(e.target)) this.close(true);
  };

  constructor(private readonly parent: HTMLElement) {
    document.addEventListener("pointerdown", this.onPress, true);
    preloadGuideFaces();
  }

  async load() {
    try {
      const j = JSON.parse((await platform.storage.load(KEY)) ?? "{}");
      if (Array.isArray(j.seen)) for (const id of j.seen) if (typeof id === "string") this.seen.add(id);
      this.off = j.off === true;
    } catch {
      // 読めなければ初めから
    }
  }

  private store() {
    void platform.storage.save(KEY, JSON.stringify({ seen: [...this.seen], off: this.off }));
  }

  get disabled() {
    return this.off;
  }

  /** 案内を出さない・出す */
  setOff(off: boolean) {
    this.off = off;
    if (off) this.close(false);
    this.store();
  }

  /** 出した案内を忘れて、もう一度出す */
  reset() {
    this.seen.clear();
    this.off = false;
    this.close(false);
    this.store();
  }

  get showing(): string | null {
    return this.cur?.step.id ?? null;
  }

  wasShown(id: string) {
    return this.seen.has(id);
  }

  /** 出せれば出す（出している間・出した物・出さない設定なら何もしない） */
  offer(step: CoachStep): boolean {
    if (this.off || this.cur || this.seen.has(step.id) || step.done?.()) return false;
    const el = step.target();
    if (!el || !visible(el)) return false;
    const ring = document.createElement("div");
    ring.className = "coach-ring";
    const bubble = document.createElement("div");
    bubble.className = "coach-bubble";
    bubble.setAttribute("role", "dialog");
    const face = document.createElement("span");
    face.className = "coach-face";
    face.dataset.face = guideFaceOf(step.id);
    face.append(guideFaceImg(guideFaceOf(step.id)));
    const text = document.createElement("span");
    text.className = "coach-text";
    text.textContent = tr(step.text);
    const ok = document.createElement("button");
    ok.className = "btn coach-ok";
    ok.textContent = tr("分かった");
    ok.addEventListener("click", () => this.close(true));
    bubble.append(face, text, ok);
    this.parent.append(ring, bubble);
    this.cur = { step, ring, bubble, el, at: performance.now() };
    this.place();
    return true;
  }

  /** 毎フレーム: 済んだら閉じ、光らせる所に合わせて置き直す */
  tick() {
    const c = this.cur;
    if (!c) return;
    if (c.step.done?.() || (c.step.seconds !== undefined && performance.now() - c.at > c.step.seconds * 1000)) {
      this.close(true);
      return;
    }
    this.place();
  }

  private close(remember: boolean) {
    const c = this.cur;
    if (!c) return;
    c.ring.remove();
    c.bubble.remove();
    this.cur = null;
    if (remember) {
      this.seen.add(c.step.id);
      this.store();
    }
  }

  private place() {
    const c = this.cur!;
    const el = c.step.target();
    c.el = el;
    const show = !!el && visible(el);
    c.ring.classList.toggle("hidden", !show);
    c.bubble.classList.toggle("hidden", !show);
    if (!show) return;
    const r = el!.getBoundingClientRect();
    const pad = 4;
    Object.assign(c.ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const b = c.bubble.getBoundingClientRect();
    // 上に入れば上、入らなければ下、どちらも入らなければ横
    let top: number;
    let left = r.left + r.width / 2 - b.width / 2;
    if (r.top - GAP - b.height >= EDGE) top = r.top - GAP - b.height;
    else if (r.bottom + GAP + b.height <= vh - EDGE) top = r.bottom + GAP;
    else {
      top = Math.min(vh - EDGE - b.height, Math.max(EDGE, r.top + r.height / 2 - b.height / 2));
      left = r.left - GAP - b.width >= EDGE ? r.left - GAP - b.width : r.right + GAP;
    }
    left = Math.min(vw - EDGE - b.width, Math.max(EDGE, left));
    c.bubble.style.left = `${left}px`;
    c.bubble.style.top = `${top}px`;
    // 指さしの絵は右を指す。光らせる所が吹き出しの真ん中より左なら左右を返す
    c.bubble.querySelector(".coach-face")?.classList.toggle("flip", r.left + r.width / 2 < left + b.width / 2);
  }
}

function visible(el: HTMLElement) {
  if (el.closest(".hidden")) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}
