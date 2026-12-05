// 立ち寄る所の札（配達の草案 28・29 章）: 自販機・店・自転車店・車の整備の前で止まると出る。
// 品・頼める事ごとに値段・効き目・かかる時間と、押す釦。文言は操作・状態・事実情報だけ。中身は src/game.ts が作る。

import type { RestStop } from "../shared/rest-stops.ts";
import { L, tr, yen } from "../shared/i18n.ts";
import { closeConfirm } from "./confirm.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

/** 値段の欄（「1,200 円」の形）を今の言語にする。ほかの形は表で引く */
const priceText = (s: string) => {
  const m = /^([\d,]+) 円$/.exec(s);
  return m ? L(s, yen(Number(m[1].replace(/,/g, "")))) : tr(s);
};

/** 札の 1 行（押せる釦） */
export interface CardEntry {
  name: string;
  price: string;
  /** 効き目とかかる時間 */
  gain: string;
  /** 押せない理由（null なら押せる） */
  why: string | null;
  onClick: () => void;
}

export function fmtSeconds(s: number): string {
  return s < 60 ? L(`${s} 秒`, `${s}s`) : L(`${Math.round(s / 60)} 分`, `${Math.round(s / 60)} min`);
}

export class RestCard {
  readonly root: HTMLElement;
  private title: HTMLElement;
  private state: HTMLElement;
  private rows: HTMLElement;
  private list: HTMLElement;
  private note: HTMLElement;
  private close: HTMLButtonElement;
  /** いま出している所 */
  stop: RestStop | null = null;
  onClose: () => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = h("div", "offer-card rest-card hidden", "", parent);
    const head = h("div", "offer-head", "", this.root);
    this.title = h("span", "offer-title", "", head);
    this.state = h("span", "offer-timer", "", head);
    this.rows = h("dl", "stop-rows rest-rows", "", this.root);
    this.list = h("div", "rest-items", "", this.root);
    this.note = h("div", "rest-note", "", this.root);
    const btns = h("div", "delivery-buttons", "", this.root);
    const close = (this.close = h("button", "btn", "閉じる", btns));
    close.type = "button";
    close.addEventListener("click", () => this.onClose());
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  /** 出す・出し直す。state は見出しの右、rows は具合などの行、entries は押せる釦の並び、close は閉じる釦の字（自転車店は「配達に戻る」） */
  show(stop: RestStop, state: string, rows: [string, string][], entries: CardEntry[], note = "", close = "閉じる") {
    this.close.textContent = tr(close);
    this.close.classList.toggle("primary", close !== "閉じる");
    this.stop = stop;
    this.title.textContent = tr(stop.name);
    this.state.textContent = tr(state);
    this.rows.replaceChildren();
    for (const [k, v] of rows) {
      h("dt", "", k, this.rows);
      h("dd", "", v, this.rows);
    }
    this.list.replaceChildren();
    for (const e of entries) {
      const b = h("button", "btn rest-item", "", this.list);
      b.type = "button";
      b.disabled = !!e.why;
      h("span", "rest-name", e.name, b);
      h("span", "rest-price", priceText(e.price), b);
      if (e.gain) h("span", "rest-gain", e.gain, b);
      if (e.why) h("span", "rest-why", e.why, b);
      b.addEventListener("click", e.onClick);
    }
    this.note.textContent = tr(note);
    this.root.classList.remove("hidden");
  }

  /** 札を出したまま見えなくする（自転車店で自転車の見た目の画面を開いている間）。isOpen は変えない */
  aside(on: boolean) {
    this.root.classList.toggle("aside", on);
  }

  hide() {
    this.aside(false);
    // 札から出した確認（買う・頼む）も一緒に閉じる（離れた後に払わないように）
    closeConfirm("rest");
    this.stop = null;
    this.root.classList.add("hidden");
  }
}
