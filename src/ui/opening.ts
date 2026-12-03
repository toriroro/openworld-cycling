// オープニング（題の画面。App Store の草案 3.4 の「題の画面」と 6.1 の「起動」）。
// 起動するとすぐ出し、読み込みの間は「読み込み中」、読み終えたら「画面に触れてはじめる」。触れるとホームへ（短い主題が鳴る）。
// 触れることで音を鳴らせるようになる（ブラウザ・WebView の自動再生の制限）。
// 読み込みの間は、読んだ量（MB）と今の段を出す。止まった時に何が起きたか分かるように、画面の誤り・進まない時間・
// 前の起動が読み込みの途中で終わった回数も出す（2026-12-03、TestFlight の初回で「読み込み中」から進まなかったため）。
// 絵はアプリのアイコン（2026-12-01 にユーザーが外部の画像生成 AI で作った絵に替えた。assets-source/icon/README.md）。前に出すのは配達の遊び方「デリバリーライバルズ」（2026-11-30 のユーザーの指定。
// 島の名前は出さない）。ゲームの名前は未定（App Store の草案 4.2）なので、決まったら差し替える。

import { L, tr } from "../shared/i18n.ts";
import { res } from "../res.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

/** アイコンの絵（public/assets/icon/app-icon-512.webp。箱を積んだ自転車の配達員と、業者の色で塗り分けた港町。scripts/icon-render.mjs で書き出す） */
function emblem(): HTMLImageElement {
  const img = document.createElement("img");
  img.className = "opening-emblem";
  img.src = res("assets/icon/app-icon-512.webp");
  img.width = 180;
  img.height = 180;
  img.alt = "";
  img.decoding = "async";
  return img;
}

/** 前の起動が読み込みの途中で終わった回数（localStorage。読み終えたら 0 に戻す） */
const BOOT_KEY = "opening-unfinished";
/** 読んだ量が増えないまま、これだけ経ったら知らせる (ms) */
const STALL_MS = 40_000;

function readBoot(): number {
  try {
    return Number(localStorage.getItem(BOOT_KEY)) || 0;
  } catch {
    return 0;
  }
}
function writeBoot(n: number) {
  try {
    localStorage.setItem(BOOT_KEY, String(n));
  } catch {
    /* 書けなくても続ける */
  }
}

/** これまでに読んだ量（バイト）。別のオリジンの素材は Timing-Allow-Origin がある時だけ数えられる（public/_headers） */
function loadedBytes(): number {
  let sum = 0;
  for (const e of performance.getEntriesByType("resource") as PerformanceResourceTiming[]) sum += e.transferSize || e.encodedBodySize || 0;
  return sum;
}

export class Opening {
  readonly root: HTMLElement;
  private status: HTMLElement;
  private detail: HTMLElement;
  private ready = false;
  private done = false;
  private stageText = "";
  private errors: string[] = [];
  private lastBytes = -1;
  private lastGrow = performance.now();
  private timer = 0;
  private unfinished = readBoot();
  /** 触れて始めた */
  onStart: () => void = () => {};

  constructor(version: string) {
    this.root = h("div", "opening");
    this.root.setAttribute("role", "button");
    this.root.setAttribute("aria-label", tr("はじめる"));
    const center = h("div", "opening-center", "", this.root);
    center.appendChild(emblem());
    h("h1", "opening-name", "デリバリーライバルズ", center);
    h("div", "opening-modes", "配達・経営シミュレーション", center);
    this.status = h("div", "opening-status", "読み込み中", this.root);
    this.detail = h("div", "opening-detail", "", this.root);
    h("div", "opening-version", `${tr("版")} ${version}`, this.root);
    document.body.appendChild(this.root);
    writeBoot(this.unfinished + 1);
    addEventListener("error", (e) => this.noteError(e.message || String(e.error ?? "")));
    addEventListener("unhandledrejection", (e) => this.noteError(e.reason instanceof Error ? `${e.reason.name}: ${e.reason.message}` : String(e.reason)));
    this.timer = window.setInterval(() => this.tickLoading(), 500);
    this.tickLoading();
    const go = (e: Event) => {
      if (!this.ready || this.done) return;
      e.preventDefault();
      this.finish();
    };
    this.root.addEventListener("pointerup", go);
    addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") go(e);
    });
  }

  /** 今の段（「島のデータ」など） */
  setStage(text: string) {
    this.stageText = tr(text);
    this.tickLoading();
  }

  private noteError(text: string) {
    if (this.ready || this.done || !text || this.errors.length >= 3) return;
    this.errors.push(text.slice(0, 160));
    this.tickLoading();
  }

  private tickLoading() {
    if (this.ready || this.done) return;
    const bytes = loadedBytes();
    const now = performance.now();
    if (bytes !== this.lastBytes) {
      this.lastBytes = bytes;
      this.lastGrow = now;
    }
    const mb = (bytes / 1048576).toFixed(1);
    this.status.textContent = `${tr("読み込み中")} ${mb}MB${this.stageText ? `（${this.stageText}）` : ""}`;
    const lines: string[] = [];
    const still = Math.floor((now - this.lastGrow) / 1000);
    if (now - this.lastGrow >= STALL_MS) lines.push(L(`${still} 秒、読んだ量が増えていない`, `No new data for ${still} s`));
    if (this.unfinished > 0) lines.push(L(`前回は読み込みの途中で終わった（${this.unfinished} 回）`, `The last launch ended while loading (${this.unfinished}×)`));
    for (const e of this.errors) lines.push(`${L("誤り", "Error")}: ${e}`);
    this.detail.textContent = lines.join("\n");
    this.detail.classList.toggle("bad", this.errors.length > 0 || now - this.lastGrow >= STALL_MS);
  }

  /** 読み終えた */
  setReady() {
    this.ready = true;
    clearInterval(this.timer);
    writeBoot(0);
    this.detail.textContent = "";
    const touch = matchMedia("(pointer: coarse)").matches;
    this.status.textContent = tr(touch ? "画面に触れてはじめる" : "クリックしてはじめる");
    this.status.classList.add("ready");
  }

  /** 読み込めなかった時など */
  setText(text: string) {
    this.status.textContent = text;
  }

  get visible() {
    return !this.done;
  }

  private finish() {
    this.done = true;
    this.onStart();
    this.root.classList.add("leaving");
    setTimeout(() => this.root.remove(), 600);
  }
}
