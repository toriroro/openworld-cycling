// 確認の札（2026-12-05 のユーザーの指定）: 買う・売る・営業所を開く・閉じる前に出す。押し間違いで資金を使わないため。
// 画面のまん中に出し、後ろを暗くする。「やめる」・後ろを押す・Esc で何もせずに閉じる。文言は呼ぶ側が L() で作って渡す。

import { L, yen } from "../shared/i18n.ts";

export interface ConfirmOpts {
  /** 何をするか（例: 「牛丼 並を買う」） */
  title: string;
  /** 値段・資金の変わり方など（1 行ずつ） */
  lines?: string[];
  /** する釦の字（例: 「買う」） */
  ok: string;
  /** 閉じる・売る・畳むなど、戻せない方（赤い釦） */
  danger?: boolean;
  /** 出した所。closeConfirm(owner) でその所の札だけ閉じる（立ち寄る所の札が閉じた時など） */
  owner?: string;
}

let root: HTMLElement | null = null;
let titleEl: HTMLElement;
let linesEl: HTMLElement;
let okBtn: HTMLButtonElement;
let pending: { run: () => void; owner?: string } | null = null;

function build() {
  root = document.createElement("div");
  root.className = "confirm-veil hidden";
  const box = document.createElement("div");
  box.className = "confirm-box";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  root.appendChild(box);
  titleEl = document.createElement("div");
  titleEl.className = "confirm-title";
  box.appendChild(titleEl);
  linesEl = document.createElement("div");
  linesEl.className = "confirm-lines";
  box.appendChild(linesEl);
  const btns = document.createElement("div");
  btns.className = "confirm-buttons";
  box.appendChild(btns);
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "btn confirm-cancel";
  cancel.dataset.role = "cancel";
  btns.appendChild(cancel);
  okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "btn confirm-ok";
  btns.appendChild(okBtn);
  cancel.addEventListener("click", () => closeConfirm());
  okBtn.addEventListener("click", () => {
    const p = pending;
    closeConfirm();
    p?.run();
  });
  // 後ろ（暗い所）を押したら何もせずに閉じる
  root.addEventListener("click", (e) => {
    if (e.target === root) closeConfirm();
  });
  // Esc で閉じる。出ている間はほかのキー操作（メニューなど）へ渡さない
  window.addEventListener(
    "keydown",
    (e) => {
      if (!pending) return;
      if (e.key === "Escape") closeConfirm();
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  document.body.appendChild(root);
}

/** 確認の札を出す。「する」を押した時だけ run を呼ぶ。もう出ていれば置き換える */
export function askConfirm(o: ConfirmOpts, run: () => void) {
  if (!root) build();
  pending = { run, owner: o.owner };
  titleEl.textContent = o.title;
  linesEl.replaceChildren();
  for (const s of o.lines ?? []) {
    if (!s) continue;
    const d = document.createElement("div");
    d.textContent = s;
    linesEl.appendChild(d);
  }
  okBtn.textContent = o.ok;
  okBtn.classList.toggle("danger", !!o.danger);
  okBtn.classList.toggle("primary", !o.danger);
  root!.querySelector<HTMLElement>("[data-role=cancel]")!.textContent = L("やめる", "Cancel");
  root!.classList.remove("hidden");
}

/** 確認の札を閉じる（owner を渡すと、その所が出した札だけ） */
export function closeConfirm(owner?: string) {
  if (!root || !pending) return;
  if (owner !== undefined && pending.owner !== owner) return;
  pending = null;
  root.classList.add("hidden");
}

export function confirmOpen(): boolean {
  return !!pending;
}

/** 払う額と、払った後の所持金・資金の行（「480 円  所持金 12,000 円 → 11,520 円」） */
export function payLine(price: number, money: number, funds = false): string {
  const m = Math.round(money);
  return L(`${yen(price)}　${funds ? "資金" : "所持金"} ${yen(m)} → ${yen(m - price)}`, `${yen(price)}  ${funds ? "Funds" : "Money"} ${yen(m)} → ${yen(m - price)}`);
}

/** 受け取る額と、受け取った後の資金の行 */
export function gainLine(gain: number, money: number, funds = true): string {
  const m = Math.round(money);
  return L(`+${yen(gain)}　${funds ? "資金" : "所持金"} ${yen(m)} → ${yen(m + gain)}`, `+${yen(gain)}  ${funds ? "Funds" : "Money"} ${yen(m)} → ${yen(m + gain)}`);
}
