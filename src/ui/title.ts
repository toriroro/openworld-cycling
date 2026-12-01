// ホーム画面と操作の説明（App Store の草案 6 章）。文言は操作・状態・事実情報だけ（CLAUDE.md）。
// ホーム: メインの戦国デリバリーとサブのサイクリングの札を並べ、それぞれ保存の事実（所持金・届けた件数／総距離・チェックポイント）と
// 始めるボタンを出す。下に設定・操作・アカウント。見出しは戦国デリバリー（舞台の島の名前は出さない）。世界の選択は出さない（札幌などは開発のビルドの ?world= だけ）。
// 今読み込んでいない遊び方のボタンは onMode で読み込み直してから始める（main.ts の ?start=）。

import type { SaveData } from "../shared/save.ts";
import { isLandmarkStamp } from "../shared/world/landmarks.ts";
import { PLAY_LABELS, type PlayMode, type WorldChoice } from "../world-choice.ts";
import { creditLine } from "./credit.ts";
import { L, nm, tr, yen } from "../shared/i18n.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

const btn = (label: string, parent: HTMLElement, cls = "") => {
  const b = h("button", `btn ${cls}`.trim(), label, parent);
  b.type = "button";
  return b;
};

export type TitleChoice = "continue" | "new" | "new-adventure" | "new-delivery" | "watch";
export const TITLE_CHOICES: TitleChoice[] = ["continue", "new", "new-adventure", "new-delivery", "watch"];

/** 札の中身（遊び方ごと） */
const CARD_TEXT: Record<PlayMode, { kind: string; desc: string }> = {
  delivery: { kind: "メイン", desc: "注文を受けて届ける。稼いで業者を興し、地区の丁目を取る。全地区でシェア 1 位が目標" },
  cycling: { kind: "サブ", desc: "島を巡る。名所のチェックポイント・ワープ・喫茶店のスタンプ" },
};

export class TitleScreen {
  readonly root: HTMLElement;
  private cards: Record<PlayMode, { info: HTMLElement; buttons: HTMLElement }>;
  onChoose: (c: TitleChoice) => void = () => {};
  onHelp: () => void = () => {};
  /** 設定の画面を開く */
  onSettings: () => void = () => {};
  /** 今読み込んでいない遊び方を選んだ（読み込み直して、そのまま c で始める） */
  onMode: (m: PlayMode, c: TitleChoice) => void = () => {};
  /** アカウントの画面を開く（配達の草案 23.3） */
  onAccount: () => void = () => {};
  /** 島のチェックポイント（名所）の数。Game が名所を読んだ後に入れる */
  checkpointTotal = 0;
  private account: HTMLButtonElement;
  private live: HTMLElement;

  constructor(
    world?: WorldChoice,
    private mode: PlayMode = "delivery",
  ) {
    this.root = h("div", "title-screen home hidden");
    document.body.appendChild(this.root);
    const panel = h("div", "title-panel home-panel", "", this.root);
    const head = h("div", "home-head", "", panel);
    // 前に出すのは配達の遊び方（島の名前は出さない。2026-11-30 のユーザーの指定）。開発用のほかの世界だけ世界の名前を出す
    const island = !world || world.id === "island";
    h("h1", "title-name", island ? PLAY_LABELS.delivery : world.label, head);
    if (island) h("div", "title-place", "配達・経営シミュレーション", head);
    if (world?.delivery && world.id !== "island") h("div", "title-place", world.delivery.text, head);
    // お知らせと新しい版（アプリ内更新の草案 1.1・3 章）。無ければ隠す
    this.live = h("div", "home-live hidden", "", panel);
    const cards = h("div", "home-cards", "", panel);
    const card = (m: PlayMode) => {
      const c = h("section", `home-card home-card-${m}${m === mode ? " current" : ""}`, "", cards);
      const top = h("div", "home-card-top", "", c);
      h("span", "home-card-kind", CARD_TEXT[m].kind, top);
      // 見出しが戦国デリバリーなので、メインの札は中身の名前にする
      h("h2", "home-card-name", m === "delivery" && island ? "配達と経営" : PLAY_LABELS[m], top);
      h("p", "home-card-desc", CARD_TEXT[m].desc, c);
      return { info: h("div", "title-info", "", c), buttons: h("div", "title-buttons", "", c) };
    };
    this.cards = { delivery: card("delivery"), cycling: card("cycling") };
    // 配達のできない世界（開発用の生成の世界）では戦国デリバリーの札を隠す
    if (!world?.delivery) cards.querySelector(".home-card-delivery")?.classList.add("hidden");
    const foot = h("div", "home-foot", "", panel);
    btn("設定", foot).addEventListener("click", () => this.onSettings());
    btn("操作", foot).addEventListener("click", () => this.onHelp());
    this.account = btn("アカウント", foot, "home-account");
    this.account.addEventListener("click", () => this.onAccount());
    if (world?.attribution.length) panel.appendChild(creditLine(world, "title-credit"));
  }

  /**
   * お知らせと新しい版の帯（アプリ内更新の草案）。newBuild があれば「新しい版がある」と読み込み直すボタン。
   * お知らせは 1 件ずつ閉じられる
   */
  setLive(notices: { id: string; text: string }[], newBuild: { required: boolean; reload: () => void } | null, dismiss: (id: string) => void) {
    this.live.replaceChildren();
    if (newBuild) {
      const r = h("div", `home-live-row update${newBuild.required ? " required" : ""}`, "", this.live);
      h("span", "home-live-text", newBuild.required ? "新しい版がある。読み込み直すと続けられる" : "新しい版がある", r);
      btn("読み込み直す", r, "home-live-btn").addEventListener("click", () => newBuild.reload());
    }
    for (const n of notices) {
      const r = h("div", "home-live-row", "", this.live);
      // 文はサーバーが日英で持つので、そのまま出す（tr を通さない）
      h("span", "home-live-text", "", r).textContent = n.text;
      const x = btn("×", r, "home-live-close");
      x.setAttribute("aria-label", tr("閉じる"));
      x.addEventListener("click", () => dismiss(n.id));
    }
    this.live.classList.toggle("hidden", !this.live.childElementCount);
  }

  /** アカウントのボタンの文言（「ゲスト」「rider_01・同期済み」など） */
  setAccount(text: string) {
    this.account.textContent = `${tr("アカウント")}: ${tr(text)}`;
  }

  get visible() {
    return !this.root.classList.contains("hidden");
  }

  show(save: SaveData | null) {
    for (const m of ["delivery", "cycling"] as PlayMode[]) {
      this.cards[m].buttons.replaceChildren();
      this.cards[m].info.replaceChildren();
    }
    this.showDelivery(save);
    this.showCycling(save);
    this.root.classList.remove("hidden");
  }

  private row(m: PlayMode, k: string, v: string) {
    const r = h("div", "title-row", "", this.cards[m].info);
    h("span", "title-key", k, r);
    h("span", "title-val", v, r);
  }

  /** 戦国デリバリー: 所持金・届けた件数・業者・最後に遊んだ日。はじめからは仕事の記録（所持金・届けた件数・業者）を消す */
  private showDelivery(save: SaveData | null) {
    const box = this.cards.delivery.buttons;
    const w = save?.work ?? null;
    const hasProgress = !!w && (w.delivered > 0 || !!w.economy);
    if (save && w && hasProgress) {
      this.row("delivery", "所持金", yen(w.money));
      this.row("delivery", "届けた件数", L(`${w.delivered} 件（期限内 ${w.onTime} 件）`, `${w.delivered} (${w.onTime} on time)`));
      const e = w.economy;
      const own = e?.player.company ? e.companies.find((c) => c.id === e.player.company) : null;
      if (own) this.row("delivery", "業者", nm(own.name));
      if (save.savedAt) this.row("delivery", "最後に遊んだ日", new Date(save.savedAt).toLocaleDateString("sv-SE"));
    }
    btn(hasProgress ? "続きから" : "はじめる", box, "primary").addEventListener("click", () => this.choose("delivery", "continue"));
    if (!hasProgress) return;
    const fresh = btn("はじめから", box);
    fresh.addEventListener("click", () => {
      const wipe = btn("記録を消してはじめる（所持金・届けた件数・業者）", box, "danger");
      wipe.addEventListener("click", () => this.choose("delivery", "new-delivery"));
      fresh.replaceWith(wipe);
    });
  }

  /** サイクリング: 総距離・チェックポイント・スタンプなど。はじめからは自由と冒険を選ぶ */
  private showCycling(save: SaveData | null) {
    const box = this.cards.cycling.buttons;
    const hasProgress = !!save && (save.odometer > 0 || save.stamps.length > 0);
    if (save && hasProgress) {
      const row = (k: string, v: string) => this.row("cycling", k, v);
      row("総距離", `${(save.odometer / 1000).toFixed(1)} km`);
      const cp = save.stamps.filter((s) => isLandmarkStamp(s.poi)).length;
      row("チェックポイント", this.checkpointTotal ? `${cp} / ${this.checkpointTotal}` : `${cp}`);
      row("スタンプ", L(`${save.stamps.filter((s) => !isLandmarkStamp(s.poi)).length} 個`, `${save.stamps.filter((s) => !isLandmarkStamp(s.poi)).length}`));
      if (save.adventure?.mode === "adventure") row("冒険の残り", `${(save.adventure.balance / 1000).toFixed(1)} km`);
    }
    // 戦国デリバリーで走った距離も総距離に入るので、続きからは記録があればいつも出す
    btn(hasProgress ? "続きから" : "はじめる", box, "primary").addEventListener("click", () => this.choose("cycling", "continue"));
    // はじめから: 押すと「自由」と「冒険」を選ぶ（冒険の草案 2 章）。選ぶ方のボタンが記録を消す
    if (hasProgress) {
      const fresh = btn("はじめから", box);
      fresh.addEventListener("click", () => {
        const free = btn("記録を消して自由ではじめる（全部の道を走れる）", box, "danger");
        const adv = btn("記録を消して冒険ではじめる（運動の記録で広がる）", box, "danger");
        free.addEventListener("click", () => this.choose("cycling", "new"));
        adv.addEventListener("click", () => this.choose("cycling", "new-adventure"));
        fresh.replaceWith(free);
        free.after(adv);
      });
    } else btn("冒険ではじめる（運動の記録で広がる）", box).addEventListener("click", () => this.choose("cycling", "new-adventure"));
    btn("眺める", box).addEventListener("click", () => this.choose("cycling", "watch"));
  }

  private choose(m: PlayMode, c: TitleChoice) {
    if (m !== this.mode) {
      this.onMode(m, c);
      return;
    }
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
            ["営業所へ移る", "業者に入るか開業すると、地図の「拠点へ」で自分の業者の営業所へワープ。続きから始める時も営業所から"],
          ] as [string, string][])
        : ([
            ["チェックポイント", "名所のそばを通る。メニューの「チェックポイント」で一覧と行き先"],
            ["ワープ", "地図の「ワープ」を押してから地図を押す ／ チェックポイントの一覧の「ワープ」（取った所だけ）"],
            ["喫茶店に寄る", "店の前で止まる"],
          ] as [string, string][])),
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
