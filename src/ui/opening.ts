// オープニング（題の画面。App Store の草案 3.4 の「題の画面」と 6.1 の「起動」）。
// 起動するとすぐ出し、読み込みの間は「読み込み中」、読み終えたら「画面に触れてはじめる」。触れるとホームへ（短い主題が鳴る）。
// 触れることで音を鳴らせるようになる（ブラウザ・WebView の自動再生の制限）。
// 絵は外部の素材を使わず SVG で描く（荷台に箱を積んだ配達の自転車と道）。前に出すのは配達の遊び方「戦国デリバリー」（2026-11-30 のユーザーの指定。
// 島の名前は出さない）。ゲームの名前は未定（App Store の草案 4.2）なので、決まったら差し替える。

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

/** 荷台に箱を積んだ配達の自転車と道 */
function emblem(): string {
  return `<svg class="opening-emblem" viewBox="0 0 120 120" aria-hidden="true">
  <defs><clipPath id="opening-disc"><circle cx="60" cy="60" r="57" /></clipPath></defs>
  <circle cx="60" cy="60" r="57" fill="#1d2a33" />
  <g clip-path="url(#opening-disc)">
    <rect x="0" y="86" width="120" height="34" fill="#3a434a" />
    <path d="M6 103 H26 M46 103 H66 M86 103 H106" stroke="#f3c63f" stroke-width="3" stroke-linecap="round" />
  </g>
  <circle cx="60" cy="60" r="57" fill="none" stroke="#e8eef0" stroke-opacity="0.25" stroke-width="2" />
  <g fill="none" stroke="#e8eef0" stroke-width="4">
    <circle cx="36" cy="72" r="15" />
    <circle cx="86" cy="72" r="15" />
  </g>
  <g fill="none" stroke="#e07a2e" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M36 72 L52 50 L76 50 L86 72 M52 50 L62 72 L76 50 M62 72 L36 72" />
    <path d="M76 50 L74 40 M68 40 H80" />
    <path d="M52 50 L50 44 M44 44 H56" />
  </g>
  <rect x="22" y="30" width="28" height="22" rx="3" fill="#c0702a" stroke="#f0b36a" stroke-width="2" />
  <path d="M22 38 H50" stroke="#f0b36a" stroke-width="2" />
  <circle cx="36" cy="72" r="3" fill="#e8eef0" />
  <circle cx="86" cy="72" r="3" fill="#e8eef0" />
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
    h("h1", "opening-name", "戦国デリバリー", center);
    h("div", "opening-modes", "配達・経営シミュレーション", center);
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
