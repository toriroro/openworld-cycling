// オープニング（題の画面。App Store の草案 3.4 の「題の画面」と 6.1 の「起動」）。
// 起動するとすぐ出し、読み込みの間は「読み込み中」、読み終えたら「画面に触れてはじめる」。触れるとホームへ（短い主題が鳴る）。
// 触れることで音を鳴らせるようになる（ブラウザ・WebView の自動再生の制限）。
// 絵はアプリのアイコン（2026-12-01 にユーザーが外部の画像生成 AI で作った絵に替えた。assets-source/icon/README.md）。前に出すのは配達の遊び方「デリバリーライバルズ」（2026-11-30 のユーザーの指定。
// 島の名前は出さない）。ゲームの名前は未定（App Store の草案 4.2）なので、決まったら差し替える。

import { tr } from "../shared/i18n.ts";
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

export class Opening {
  readonly root: HTMLElement;
  private status: HTMLElement;
  private ready = false;
  private done = false;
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
    h("div", "opening-version", `${tr("版")} ${version}`, this.root);
    document.body.appendChild(this.root);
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

  /** 読み終えた */
  setReady() {
    this.ready = true;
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
