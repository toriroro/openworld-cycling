// 届けた時の左下の知らせ（2026-12-03 のユーザーの指定）。前は届けるたびに「届けた」の画面を出していて、カットイン（地区が開いた等）と
// 重なって見えなかった。カットインが済むのを待ってから、左下に概要（結果・報酬・かかった時間・距離・今日の件数）をふっと出し、
// 数秒で消す。押すと今までの「届けた」の画面（詳しい内容）を開く。

import { L, tr, yen } from "../shared/i18n.ts";

export interface ResultToastData {
  /** 「期限内」「遅れ」「早着」 */
  badge: "期限内" | "遅れ" | "早着";
  reward: number;
  /** かかった時間（秒） */
  elapsed: number;
  /** 走った距離（m） */
  ridden: number;
  /** 今日の件数（この配達を入れて） */
  today: number;
}

/** カットインが済むまで待つ時の、最初の間と最長 (ms) */
const FIRST_WAIT_MS = 350;
const MAX_WAIT_MS = 6000;
/** 出している長さ (ms) */
const SHOW_MS = 6000;

export class ResultToast {
  readonly root: HTMLButtonElement;
  private head: HTMLElement;
  private money: HTMLElement;
  private sub: HTMLElement;
  private waitTimer = 0;
  private hideTimer = 0;
  /** 押した（詳しい画面を開く） */
  onOpen: () => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = document.createElement("button");
    this.root.type = "button";
    this.root.className = "result-toast hidden";
    const text = document.createElement("span");
    text.className = "result-toast-text";
    this.head = document.createElement("span");
    this.head.className = "result-toast-head";
    this.money = document.createElement("span");
    this.money.className = "result-toast-money";
    this.sub = document.createElement("span");
    this.sub.className = "result-toast-sub";
    text.append(this.head, this.money, this.sub);
    const more = document.createElement("span");
    more.className = "result-toast-more";
    more.textContent = `${L("詳しく", "More")} ›`;
    this.root.append(text, more);
    this.root.addEventListener("click", () => {
      this.hide();
      this.onOpen();
    });
    parent.appendChild(this.root);
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  /** 出す。busy() が true の間（カットインを出している間など）は待つ */
  show(d: ResultToastData, busy: () => boolean) {
    this.hide();
    this.head.textContent = `${tr("届けた")}${L("・", " · ")}${tr(d.badge)}`;
    this.money.textContent = `+${yen(d.reward)}`;
    const min = Math.max(1, Math.round(d.elapsed / 60));
    this.sub.textContent = L(`${min} 分・${(d.ridden / 1000).toFixed(1)} km・今日 ${d.today} 件目`, `${min} min · ${(d.ridden / 1000).toFixed(1)} km · #${d.today} today`);
    this.root.classList.toggle("late", d.badge === "遅れ");
    this.root.classList.toggle("fast", d.badge === "早着");
    const t0 = performance.now();
    const tryShow = () => {
      if (busy() && performance.now() - t0 < MAX_WAIT_MS) {
        this.waitTimer = window.setTimeout(tryShow, 150);
        return;
      }
      this.root.classList.remove("hidden", "leaving");
      // 出る動き（左から）をやり直す
      this.root.classList.remove("show");
      void this.root.offsetWidth;
      this.root.classList.add("show");
      this.hideTimer = window.setTimeout(() => this.fadeOut(), SHOW_MS);
    };
    this.waitTimer = window.setTimeout(tryShow, FIRST_WAIT_MS);
  }

  private fadeOut() {
    this.root.classList.add("leaving");
    this.hideTimer = window.setTimeout(() => this.hide(), 400);
  }

  hide() {
    clearTimeout(this.waitTimer);
    clearTimeout(this.hideTimer);
    this.root.classList.add("hidden");
    this.root.classList.remove("show", "leaving");
  }
}
