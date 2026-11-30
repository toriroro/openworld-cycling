// オープニング（題の画面。App Store の草案 3.4 の「題の画面」と 6.1 の「起動」）。
// 起動するとすぐ出し、読み込みの間は「読み込み中」、読み終えたら「画面に触れてはじめる」。触れるとホームへ（短い主題が鳴る）。
// 触れることで音を鳴らせるようになる（ブラウザ・WebView の自動再生の制限）。
// 絵は外部の素材を使わず SVG で描く（はまなすの花と島と波）。ゲームの名前は未定（App Store の草案 4.2）なので、島の名前を出す。

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

/** はまなすの花（花びら 5 枚）と島と波 */
function emblem(): string {
  const petals = Array.from({ length: 5 }, (_, i) => `<ellipse cx="60" cy="33" rx="17" ry="22" transform="rotate(${i * 72} 60 56)" />`).join("");
  return `<svg class="opening-emblem" viewBox="0 0 120 120" aria-hidden="true">
  <defs><clipPath id="opening-disc"><circle cx="60" cy="60" r="57" /></clipPath></defs>
  <circle cx="60" cy="60" r="57" fill="#123a52" />
  <g clip-path="url(#opening-disc)">
    <path d="M0 84 Q28 70 46 76 T80 72 T120 82 L120 120 L0 120 Z" fill="#2f6b4f" />
    <path d="M0 96 Q14 90 28 96 T56 96 T84 96 T112 96 T140 96" fill="none" stroke="#8fd3e8" stroke-width="3" stroke-linecap="round" />
    <path d="M0 106 Q14 100 28 106 T56 106 T84 106 T112 106" fill="none" stroke="#5fb6d2" stroke-width="2.5" stroke-linecap="round" />
  </g>
  <circle cx="60" cy="60" r="57" fill="none" stroke="#e8eef0" stroke-opacity="0.25" stroke-width="2" />
  <g fill="#e2527f" stroke="#b83a63" stroke-width="1.5">${petals}</g>
  <circle cx="60" cy="56" r="10" fill="#f3c63f" stroke="#d9a520" stroke-width="1.5" />
  <circle cx="60" cy="56" r="4" fill="#d98a1a" />
</svg>`;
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
    this.root.setAttribute("aria-label", "はじめる");
    const center = h("div", "opening-center", "", this.root);
    center.insertAdjacentHTML("beforeend", emblem());
    h("h1", "opening-name", "はまなす島", center);
    h("div", "opening-modes", "戦国デリバリー ・ サイクリング", center);
    this.status = h("div", "opening-status", "読み込み中", this.root);
    h("div", "opening-version", `版 ${version}`, this.root);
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
    this.status.textContent = touch ? "画面に触れてはじめる" : "クリックしてはじめる";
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
