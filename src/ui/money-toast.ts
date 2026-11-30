// 払った時の見せ方（App Store の草案 3.3.2 の続き）。店・自販機・整備・買い物で所持金が減った時に、
// 画面の上寄りに「−600 円」と、所持金（経営している間は業者の資金）が前の額から減っていくのを 2 秒ほど出す。
// 続けて払った時は 1 つにまとめ、払った額を足していく。押せない（下の札の操作を邪魔しない）。

import { countUp } from "./count-up.ts";
import { tr, yen } from "../shared/i18n.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

/** 出しておく長さ (ms)。続けて払うと延びる */
const SHOW_MS = 2200;

export class MoneyToast {
  readonly root: HTMLElement;
  private amount: HTMLElement;
  private label: HTMLElement;
  private value: HTMLElement;
  private sum = 0;
  private target = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** 確かめ用: 出した回数 */
  shown = 0;

  constructor() {
    this.root = h("div", "money-toast hidden");
    this.root.setAttribute("role", "status");
    this.amount = h("div", "money-toast-amount", "", this.root);
    const line = h("div", "money-toast-line", "", this.root);
    this.label = h("span", "money-toast-label", "", line);
    this.value = h("span", "money-toast-value", "", line);
    document.body.appendChild(this.root);
  }

  get visible() {
    return !this.root.classList.contains("hidden");
  }

  /** amount 円払って、残りが now 円になった。label は「所持金」か「業者の資金」 */
  spent(amount: number, now: number, label: string) {
    const merging = this.visible;
    const from = merging ? this.target : now + amount;
    this.sum = merging ? this.sum + amount : amount;
    this.target = now;
    this.amount.textContent = `−${yen(Math.round(this.sum))}`;
    this.label.textContent = tr(label);
    this.root.classList.remove("hidden");
    // 出る動きをやり直す
    this.root.classList.remove("pop");
    void this.root.offsetWidth;
    this.root.classList.add("pop");
    void countUp(this.value, Math.round(from), Math.round(now), yen, merging ? 0 : 150);
    this.shown++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(), SHOW_MS);
  }

  hide() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.root.classList.add("hidden");
    this.sum = 0;
  }
}
