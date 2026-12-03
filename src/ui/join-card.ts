// 出前アプリを選ぶ札（アプリの奪い合いの草案 A-0。2026-12-03）: 始めに説明役が島の出前アプリを並べ、配達するアプリを選ばせる。
// 選んでも給料は変わらず、届けた件数がそのアプリの分になってシェアの順位に入る（配達の草案 18 章の所属）。
// 前は商圏が出た後に「業者に入るか、一人で続けるか」を聞いていた（開放の草案）。一人で続ける釦は、前の保存のために残す（solo）。

import { guideFaceImg } from "./guide-mascot.ts";
import { L, nm, tr } from "../shared/i18n.ts";

export interface JoinChoice {
  id: string;
  name: string;
  color: string;
  /** 名前の下の短い説明（例: 大手・速さ） */
  note?: string;
  /** 今のアプリ（替える時に印を付ける） */
  current?: boolean;
}

export class JoinCard {
  private root: HTMLElement | null = null;

  constructor(private readonly parent: HTMLElement) {}

  get isOpen() {
    return this.root !== null;
  }

  /** 出す。選んだら onPick（id はアプリ、null は一人で続ける。solo が false なら一人で続ける釦を出さない） */
  show(choices: readonly JoinChoice[], onPick: (id: string | null) => void, solo = false, change = false) {
    this.hide();
    const root = document.createElement("div");
    root.className = "join-card";
    root.setAttribute("role", "dialog");
    const head = document.createElement("div");
    head.className = "join-head";
    const face = document.createElement("span");
    face.className = "coach-face";
    face.dataset.face = "think";
    face.append(guideFaceImg("think"));
    const text = document.createElement("span");
    text.className = "coach-text";
    text.textContent = change
      ? L("どのアプリに替える？ これから届ける分が、替えた先のアプリの件数になるよ。", "Switch to which app? Deliveries from now on count for the new app.")
      : L(
          "どの出前アプリで配達する？ 届けた件数がそのアプリの分になって、島のシェアの順位に入るよ。",
          "Which delivery app will you ride for? Your deliveries count toward that app's share of the island.",
        );
    head.append(face, text);
    const list = document.createElement("div");
    list.className = "join-choices";
    for (const c of choices) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn join-choice${c.current ? " current" : ""}`;
      const dot = document.createElement("span");
      dot.className = "join-dot";
      dot.style.background = c.color;
      const label = document.createElement("span");
      label.className = "join-name";
      label.textContent = nm(c.name);
      b.append(dot, label);
      if (c.note) {
        const note = document.createElement("span");
        note.className = "join-note";
        note.textContent = c.note;
        b.append(note);
      }
      b.addEventListener("click", () => {
        this.hide();
        onPick(c.id);
      });
      list.append(b);
    }
    if (solo) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn join-choice solo";
      b.textContent = tr("一人で続ける");
      b.addEventListener("click", () => {
        this.hide();
        onPick(null);
      });
      list.append(b);
    }
    if (change) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn join-choice solo";
      b.textContent = tr("替えない");
      b.addEventListener("click", () => this.hide());
      list.append(b);
    }
    root.append(head, list);
    this.parent.append(root);
    this.root = root;
  }

  hide() {
    this.root?.remove();
    this.root = null;
  }
}
