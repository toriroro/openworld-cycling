// NPC の言葉の出し方（配達の草案 38.2・86）: 話す人の小さい顔（箱の人形の頭）と立場と 1 行。
// 配達アプリの札の上に足す行と、受け取り・受け渡し・店で一時だけ出す札。走りは止めない。

import type { Talk, TalkLook } from "../shared/talk.ts";

/** 箱の人形の顔（上着・顔・髪・目） */
export function faceSvg(look: TalkLook): string {
  return `<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<rect x="6" y="30" width="28" height="12" rx="4" fill="${look.shirt}"/>
<rect x="11" y="9" width="18" height="21" rx="4" fill="${look.skin}"/>
<rect x="10" y="6" width="20" height="8" rx="3" fill="${look.hair}"/>
<rect x="15.5" y="18" width="2.6" height="3.4" rx="1" fill="#2a2420"/>
<rect x="21.9" y="18" width="2.6" height="3.4" rx="1" fill="#2a2420"/>
</svg>`;
}

/** 顔・立場・言葉の行 */
export function talkRow(talk: Talk, look: TalkLook, cls = "talk-row"): HTMLElement {
  const row = document.createElement("div");
  row.className = cls;
  const face = document.createElement("span");
  face.className = "talk-face";
  face.innerHTML = faceSvg(look);
  const body = document.createElement("span");
  body.className = "talk-body";
  const who = document.createElement("span");
  who.className = "talk-who";
  who.textContent = talk.who;
  const line = document.createElement("span");
  line.className = "talk-line";
  line.textContent = talk.line;
  body.append(who, line);
  row.append(face, body);
  return row;
}

/** 一時だけ出す言葉の札（受け取り・受け渡し・店。押すと消える） */
export class TalkToast {
  readonly root: HTMLElement;
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "talk-toast hidden";
    this.root.addEventListener("click", () => this.hide());
    parent.append(this.root);
  }

  /** right: 右に出す（縦の画面で、左にいる人の頭の上の物を隠さないように。配達の草案 39 章） */
  show(talk: Talk, look: TalkLook, ms = 4500, right = false) {
    this.root.replaceChildren(talkRow(talk, look));
    this.root.classList.remove("hidden");
    this.root.classList.toggle("right", right);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), ms);
  }

  get text(): string | null {
    return this.root.classList.contains("hidden") ? null : this.root.textContent;
  }

  hide() {
    this.root.classList.add("hidden");
  }
}
