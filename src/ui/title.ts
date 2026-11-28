// 起動画面と操作の説明。文言は操作・状態・事実情報だけ（CLAUDE.md）。
// 起動画面: 遊び方（配達・サイクリング。配達の草案 28 章）を選び、続きから（保存があれば）・はじめから（記録を消す時は 2 回押す）。
// 配達は所持金・届けた件数、サイクリングは総距離・スタンプなど保存の事実を出す。世界を選ぶのはサイクリングの時だけ（配達は北海道）。

import type { SaveData } from "../shared/save.ts";
import { PLAY_LABELS, type PlayMode, WORLD_LABELS, type WorldChoice, type WorldId } from "../world-choice.ts";
import { creditLine } from "./credit.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

const btn = (label: string, parent: HTMLElement, cls = "") => {
  const b = h("button", `btn ${cls}`.trim(), label, parent);
  b.type = "button";
  return b;
};

export type TitleChoice = "continue" | "new" | "new-adventure" | "new-delivery" | "watch";

export class TitleScreen {
  readonly root: HTMLElement;
  private info: HTMLElement;
  private buttons: HTMLElement;
  onChoose: (c: TitleChoice) => void = () => {};
  onHelp: () => void = () => {};
  /** 世界を選び直した（読み込み直しが要る） */
  onWorld: (id: WorldId) => void = () => {};
  /** 遊び方を選び直した（読み込み直しが要る） */
  onMode: (m: PlayMode) => void = () => {};
  /** アカウントの画面を開く（配達の草案 23.3） */
  onAccount: () => void = () => {};
  private account: HTMLButtonElement;

  constructor(
    world?: WorldChoice,
    private mode: PlayMode = "cycling",
  ) {
    this.root = h("div", "title-screen hidden");
    document.body.appendChild(this.root);
    const panel = h("div", "title-panel", "", this.root);
    h("h1", "title-name", "openworld-cycling", panel);
    // 遊び方の選択。配達を先に置く
    const ms = h("div", "title-modes", "", panel);
    for (const m of ["delivery", "cycling"] as PlayMode[]) {
      const b = btn(PLAY_LABELS[m], ms, m === mode ? "current" : "");
      b.setAttribute("aria-pressed", String(m === mode));
      if (m !== mode) b.addEventListener("click", () => this.onMode(m));
    }
    // 世界の選択（北海道の草案 2.1）。保存は世界ごとに分かれる。配達は北海道だけなので出さない
    const current = world?.id ?? "generated";
    if (mode === "cycling") {
      const ws = h("div", "title-world", "", panel);
      for (const id of ["island", "hokkaido", "generated"] as WorldId[]) {
        const b = btn(WORLD_LABELS[id], ws, id === current ? "current" : "");
        b.setAttribute("aria-pressed", String(id === current));
        if (id !== current) b.addEventListener("click", () => this.onWorld(id));
      }
    } else h("div", "title-place", world?.delivery ? `${world.label}・${world.delivery.text}` : WORLD_LABELS.island, panel);
    // アカウント（ログインしているか・同期の状態）
    this.account = btn("アカウント", h("div", "title-account", "", panel));
    this.account.addEventListener("click", () => this.onAccount());
    this.info = h("div", "title-info", "", panel);
    this.buttons = h("div", "title-buttons", "", panel);
    if (world?.attribution.length) panel.appendChild(creditLine(world, "title-credit"));
  }

  /** アカウントのボタンの文言（「ゲスト」「rider_01・同期済み」など） */
  setAccount(text: string) {
    this.account.textContent = `アカウント: ${text}`;
  }

  get visible() {
    return !this.root.classList.contains("hidden");
  }

  show(save: SaveData | null) {
    this.buttons.replaceChildren();
    this.info.replaceChildren();
    if (this.mode === "delivery") this.showDelivery(save);
    else this.showCycling(save);
    btn("操作", this.buttons).addEventListener("click", () => this.onHelp());
    this.root.classList.remove("hidden");
  }

  private row(k: string, v: string) {
    const r = h("div", "title-row", "", this.info);
    h("span", "title-key", k, r);
    h("span", "title-val", v, r);
  }

  /** 配達: 所持金・届けた件数・最後に遊んだ日。はじめからは仕事の記録（所持金・届けた件数・業者）を消す */
  private showDelivery(save: SaveData | null) {
    const w = save?.work ?? null;
    const hasProgress = !!w && (w.delivered > 0 || !!w.economy);
    if (save && w && hasProgress) {
      this.row("所持金", `${w.money.toLocaleString("ja-JP")} 円`);
      this.row("届けた件数", `${w.delivered} 件（期限内 ${w.onTime} 件）`);
      if (save.savedAt) this.row("最後に遊んだ日", new Date(save.savedAt).toLocaleDateString("sv-SE"));
    }
    btn(hasProgress ? "続きから" : "はじめる", this.buttons, "primary").addEventListener("click", () => this.choose("continue"));
    if (!hasProgress) return;
    const fresh = btn("はじめから", this.buttons);
    fresh.addEventListener("click", () => {
      const wipe = btn("記録を消してはじめる（所持金・届けた件数・業者）", this.buttons, "danger");
      wipe.addEventListener("click", () => this.choose("new-delivery"));
      fresh.replaceWith(wipe);
    });
  }

  /** サイクリング: 総距離・獲得標高・スタンプなど。はじめからは自由と冒険を選ぶ */
  private showCycling(save: SaveData | null) {
    const hasProgress = !!save && (save.odometer > 0 || save.stamps.length > 0);
    if (save && hasProgress) {
      const row = (k: string, v: string) => this.row(k, v);
      row("総距離", `${(save.odometer / 1000).toFixed(1)} km`);
      row("獲得標高", `${Math.round(save.climb)} m`);
      row("スタンプ", `${save.stamps.length} 個`);
      if (save.adventure?.mode === "adventure") row("冒険の残り", `${(save.adventure.balance / 1000).toFixed(1)} km`);
      if (save.savedAt) row("最後に走った日", new Date(save.savedAt).toLocaleDateString("sv-SE"));
      btn("続きから", this.buttons, "primary").addEventListener("click", () => this.choose("continue"));
    }
    // はじめから: 押すと「自由」と「冒険」を選ぶ（冒険の草案 2 章）。記録がある時は、選ぶ方のボタンが記録を消す
    const fresh = btn("はじめから", this.buttons, hasProgress ? "" : "primary");
    fresh.addEventListener("click", () => {
      const pre = hasProgress ? "記録を消して" : "";
      const cls = hasProgress ? "danger" : "";
      const free = btn(`${pre}自由ではじめる（全部の道を走れる）`, this.buttons, cls);
      const adv = btn(`${pre}冒険ではじめる（運動の記録で広がる）`, this.buttons, cls);
      free.addEventListener("click", () => this.choose("new"));
      adv.addEventListener("click", () => this.choose("new-adventure"));
      fresh.replaceWith(free);
      free.after(adv);
    });
    btn("眺める", this.buttons).addEventListener("click", () => this.choose("watch"));
  }

  private choose(c: TitleChoice) {
    this.root.classList.add("hidden");
    this.onChoose(c);
  }
}

/** 操作の説明（キーボードとタッチ） */
export class ControlsHelp {
  readonly root: HTMLElement;

  constructor(mode: PlayMode = "cycling") {
    this.root = h("div", "help-panel hidden");
    document.body.appendChild(this.root);
    const head = h("div", "help-head", "", this.root);
    h("div", "help-title", "操作", head);
    btn("閉じる", head).addEventListener("click", () => this.close());
    const table = h("dl", "help-table", "", this.root);
    const delivery = mode === "delivery";
    const rows: [string, string][] = [
      ...(delivery ? ([["ペース", "1〜5・W／S ／ タッチ: 下の「止まる」〜「全力」"]] as [string, string][]) : []),
      ["漕ぐ", delivery ? "Space を押している間" : "Space を押している間 ／ タッチ: 右下の「漕ぐ」"],
      ["ブレーキ", "Shift ／ タッチ: 「ブレーキ」"],
      ["分岐を選ぶ", "← ↑ → ／ 上に出る候補を押す"],
      ["U ターン", "↓ ／ 上の「Uターン」"],
      ["左右に寄る", "A・D ／ タッチ: 左下の「左へ」、右下の「右へ」"],
      ["後ろを見る", "Q（左）・R（右）"],
      ["視点を変える", "C ／ メニューの「視点」"],
      ["視点を回す", "画面をドラッグ（離して 3 秒で戻る）"],
      ...(delivery ? [] : ([["眺める（自動で走る）", "V ／ メニューの「眺める」"]] as [string, string][])),
      ["地図", "M ／ 小地図を押す。地図を押すと行き先"],
      ["一時停止", "P ／ メニューの「一時停止」"],
      ...(delivery
        ? ([
            ["注文を受ける", "配達アプリの注文を押して「受ける」"],
            ["受け取る・渡す", "光の柱の下の円に入る"],
            ["体力を戻す", "自販機・牛丼屋・定食屋・喫茶店の前で止まる。地図で「食」の印を押すと経路"],
            ["自転車を直す", "自転車店（地図の「自」）の前で止まる。空気は燃料店（「車」）でも入れられる"],
            ["自分の車", "開業して軽自動車・軽バンを買い、経営の「乗り物」で乗る。ペースの段が速さ（30〜60km/h）になり、受け取り・渡す円の中で止まって歩いて渡す"],
          ] as [string, string][])
        : ([["喫茶店に寄る", "店の前で止まる"]] as [string, string][])),
    ];
    for (const [k, v] of rows) {
      h("dt", "", k, table);
      h("dd", "", v, table);
    }
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  open() {
    this.root.classList.remove("hidden");
  }

  close() {
    this.root.classList.add("hidden");
  }
}
