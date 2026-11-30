// ライセンスの画面（App Store の草案 4.3: アプリ内に「ライセンス」の画面（全文）を置く）。設定の画面から開く。
// 中身: 使っているライブラリ（three.js、MIT）の全文と、素材の出所（public/assets/LICENSES.txt。CC0 の素材の記録）。
// Capacitor とプラグインを足した時は、ここに全文を足す。

import threeLicense from "../../node_modules/three/LICENSE?raw";
import { tr } from "../shared/i18n.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

export class LicensePanel {
  readonly root: HTMLElement;
  private assets: HTMLElement;
  private loaded = false;

  constructor() {
    this.root = h("div", "stamp-book license-panel hidden");
    document.body.appendChild(this.root);
    const head = h("div", "stamp-head", "", this.root);
    h("div", "stamp-title", "ライセンス", head);
    const close = h("button", "btn", "閉じる", head);
    close.type = "button";
    close.addEventListener("click", () => this.close());
    const body = h("div", "license-body", "", this.root);
    h("h3", "license-name", "three.js", body);
    h("pre", "license-text", threeLicense.trim(), body);
    h("h3", "license-name", "素材", body);
    this.assets = h("pre", "license-text", "読み込み中", body);
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  open() {
    this.root.classList.remove("hidden");
    if (this.loaded) return;
    this.loaded = true;
    fetch(`${import.meta.env.BASE_URL}assets/LICENSES.txt`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => (this.assets.textContent = t.trim()))
      .catch(() => {
        this.loaded = false;
        this.assets.textContent = tr("読み込めなかった");
      });
  }

  close() {
    this.root.classList.add("hidden");
  }
}
