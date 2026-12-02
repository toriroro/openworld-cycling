// 所属の問いかけ（開放の草案）: 商圏が出た後、説明役が「業者に入るか、一人で続けるか」を聞き、その場で選ばせる。
// 入っても給料は変わらず、届けた件数がその業者の分になって順位に入る（配達の草案 18 章の所属）。

import { guideFaceImg } from "./guide-mascot.ts";
import { L, nm, tr } from "../shared/i18n.ts";

export interface JoinChoice {
  id: string;
  name: string;
  color: string;
}

export class JoinCard {
  private root: HTMLElement | null = null;

  constructor(private readonly parent: HTMLElement) {}

  get isOpen() {
    return this.root !== null;
  }

  /** 出す。選んだら onPick（id は業者、null は一人で続ける） */
  show(choices: readonly JoinChoice[], onPick: (id: string | null) => void) {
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
    text.textContent = L(
      "島の業者に入ると、届けた件数がその業者の分になって順位に入るよ。給料は今のまま。どうする？",
      "Join an island carrier and your deliveries count for them in the rankings. Your pay stays the same. What will you do?",
    );
    head.append(face, text);
    const list = document.createElement("div");
    list.className = "join-choices";
    for (const c of choices) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn join-choice";
      const dot = document.createElement("span");
      dot.className = "join-dot";
      dot.style.background = c.color;
      const label = document.createElement("span");
      label.textContent = L(`${c.name}に入る`, `Join ${nm(c.name)}`);
      b.append(dot, label);
      b.addEventListener("click", () => {
        this.hide();
        onPick(c.id);
      });
      list.append(b);
    }
    const solo = document.createElement("button");
    solo.type = "button";
    solo.className = "btn join-choice solo";
    solo.textContent = tr("一人で続ける");
    solo.addEventListener("click", () => {
      this.hide();
      onPick(null);
    });
    list.append(solo);
    root.append(head, list);
    this.parent.append(root);
    this.root = root;
  }

  hide() {
    this.root?.remove();
    this.root = null;
  }
}
