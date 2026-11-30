// 設定の画面（App Store の草案 6.2）。走っている間のメニューとホームから同じ画面を開く。
// 中身の行（視点・画質・時刻・天候・音量・消音・交通量）は Hud が作り、ここへ移して並べる。下にアカウント・操作などのボタン。

import { LANG_LABELS, LANGS, lang, tr, type Lang } from "../shared/i18n.ts";
import { changeLang } from "./lang.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

export class SettingsPanel {
  readonly root: HTMLElement;
  private buttons: HTMLElement;
  private footer: HTMLElement;
  onOpen: () => void = () => {};
  onClose: () => void = () => {};

  constructor(rows: HTMLElement) {
    this.root = h("div", "stamp-book settings-panel hidden");
    document.body.appendChild(this.root);
    const head = h("div", "stamp-head", "", this.root);
    h("div", "stamp-title", "設定", head);
    const close = h("button", "btn", "閉じる", head);
    close.type = "button";
    close.addEventListener("click", () => this.close());
    const body = h("div", "settings-body", "", this.root);
    // 言語（英語の名前の草案 7 章）。変えると読み込み直す。どちらの言語でも両方の名前を並べる
    const lr = h("label", "menu-row", "", body);
    const lt = document.createElement("span");
    lt.textContent = "言語 / Language";
    lr.appendChild(lt);
    const ls = h("select", "", "", lr);
    for (const l of LANGS) {
      const o = document.createElement("option");
      o.value = l;
      o.textContent = LANG_LABELS[l];
      ls.appendChild(o);
    }
    ls.value = lang();
    ls.addEventListener("change", () => void changeLang(ls.value as Lang));
    body.appendChild(rows);
    this.buttons = h("div", "menu-buttons settings-buttons", "", body);
    this.footer = h("div", "settings-footer", "", body);
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  /** 下の並びにボタンを足す（アカウント・操作など） */
  addButton(label: string, onClick: () => void): HTMLButtonElement {
    const b = h("button", "btn", label, this.buttons);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  /** いちばん下に要素を足す（データの出典など） */
  addFooter(el: HTMLElement) {
    this.footer.appendChild(el);
  }

  open() {
    if (this.isOpen) return;
    this.root.classList.remove("hidden");
    this.onOpen();
  }

  close() {
    if (!this.isOpen) return;
    this.root.classList.add("hidden");
    this.onClose();
  }
}
