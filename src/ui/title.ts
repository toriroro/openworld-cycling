// ホーム画面と操作の説明（App Store の草案 6 章）。文言は操作・状態・事実情報だけ（CLAUDE.md）。
// ホーム（2026-12-02 に作り直した。ユーザーの指定「ホームに 2 モードの記録や説明を雑に載せず、各モードのボタンを押したら詳細と進むかを問う画面」）:
// 見出し（デリバリーライバルズ）、メインのデリバリーライバルズとサブのサイクリングの 2 つのボタン、下に設定・操作・アカウント。
// モードのボタンを押すと、そのモードの詳細（中身・記録）と「進む／戻る」の画面に替わる。進むとフィールドへ。
// 世界の選択は出さない（札幌などは開発のビルドの ?world= だけ）。今読み込んでいない遊び方は onMode で読み込み直してから始める（main.ts の ?start=）。

import { SHOW_UNFINISHED } from "../unfinished.ts";
import type { SaveData } from "../shared/save.ts";
import { isLandmarkStamp } from "../shared/world/landmarks.ts";
import { PLAY_LABELS, type PlayMode, type WorldChoice } from "../world-choice.ts";
import { creditLine } from "./credit.ts";
import { L, nm, tr, yen } from "../shared/i18n.ts";
import { res } from "../res.ts";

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

/** モードの中身（詳細の画面に出す。事実だけ） */
const MODE_TEXT: Record<PlayMode, { kind: string; sub: string; points: string[] }> = {
  delivery: {
    kind: "メイン",
    sub: "配達と経営",
    points: ["配達アプリで注文を受け、店から届け先へ運ぶ", "稼いで業者に入る・業者を興す。地区の丁目を取り合う", "届けた件数で走れる地区が増える。全地区でシェア 1 位が目標"],
  },
  cycling: {
    kind: "サブ",
    sub: "島を巡る",
    points: ["配達なしで島を走る。名所のチェックポイント・喫茶店のスタンプ", "走れるのはデリバリーライバルズで開いた地区だけ", "取ったチェックポイントへワープできる。眺める（自動で走る）もある"],
  },
};

/** 走れる地区の数（詳細の画面に出す。Game が保存から求めて入れる） */
export interface AreaCount {
  open: number;
  total: number;
  /** 開いた地区の名前 */
  names: string[];
}

export class TitleScreen {
  readonly root: HTMLElement;
  /** ホーム（モードのボタン） */
  private homePanel: HTMLElement;
  /** モードの詳細（進む・戻る） */
  private detail: HTMLElement;
  private detailMode: PlayMode | null = null;
  private save: SaveData | null = null;
  private modeBtns: Partial<Record<PlayMode, HTMLButtonElement>> = {};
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
  /** 開いた地区（配達の範囲の無い世界では null） */
  areaCount: AreaCount | null = null;
  private account: HTMLButtonElement;
  private live: HTMLElement;

  constructor(
    world?: WorldChoice,
    private mode: PlayMode = "delivery",
  ) {
    this.root = h("div", "title-screen home hidden");
    document.body.appendChild(this.root);
    const panel = h("div", "title-panel home-panel", "", this.root);
    this.homePanel = panel;
    const head = h("div", "home-head", "", panel);
    // 前に出すのは配達の遊び方（島の名前は出さない。2026-11-30 のユーザーの指定）。開発用のほかの世界だけ世界の名前を出す
    const island = !world || world.id === "island";
    const emblem = document.createElement("img");
    emblem.className = "home-emblem";
    emblem.src = res("assets/icon/app-icon-512.webp");
    emblem.alt = "";
    emblem.decoding = "async";
    head.appendChild(emblem);
    const names = h("div", "home-names", "", head);
    h("h1", "title-name", island ? PLAY_LABELS.delivery : world.label, names);
    if (island) h("div", "title-place", "配達・経営シミュレーション", names);
    if (world?.delivery && world.id !== "island") h("div", "title-place", world.delivery.text, names);
    // お知らせと新しい版（アプリ内更新の草案 1.1・3 章）。無ければ隠す
    this.live = h("div", "home-live hidden", "", panel);
    const modes = h("div", "home-modes", "", panel);
    for (const m of ["delivery", "cycling"] as PlayMode[]) {
      // 配達のできない世界（開発用の生成の世界）ではデリバリーライバルズを出さない
      if (m === "delivery" && !world?.delivery) continue;
      const b = btn("", modes, `home-mode home-mode-${m}`);
      h("span", "home-mode-kind", MODE_TEXT[m].kind, b);
      h("span", "home-mode-name", PLAY_LABELS[m], b);
      h("span", "home-mode-sub", MODE_TEXT[m].sub, b);
      b.addEventListener("click", () => this.openDetail(m));
      this.modeBtns[m] = b;
    }
    const foot = h("div", "home-foot", "", panel);
    btn("設定", foot).addEventListener("click", () => this.onSettings());
    btn("操作", foot).addEventListener("click", () => this.onHelp());
    this.account = btn("アカウント", foot, "home-account");
    this.account.addEventListener("click", () => this.onAccount());
    if (world?.attribution.length) panel.appendChild(creditLine(world, "title-credit"));
    this.detail = h("div", "title-panel mode-detail hidden", "", this.root);
    addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.visible && this.detailMode) this.closeDetail();
    });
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

  /** 開いている詳細のモード（ホームのボタンの並びの時は null） */
  get openMode(): PlayMode | null {
    return this.detailMode;
  }

  /** ホームを出す（いつもモードのボタンの並びから） */
  show(save: SaveData | null) {
    this.save = save;
    this.closeDetail();
    this.root.classList.remove("hidden");
  }

  /** モードの詳細を開く */
  openDetail(m: PlayMode) {
    this.detailMode = m;
    const d = this.detail;
    d.replaceChildren();
    d.className = `title-panel mode-detail mode-detail-${m}`;
    const head = h("div", "mode-detail-head", "", d);
    btn("戻る", head, "mode-back").addEventListener("click", () => this.closeDetail());
    const names = h("div", "mode-detail-names", "", head);
    h("span", "home-mode-kind", MODE_TEXT[m].kind, names);
    h("h2", "mode-detail-name", PLAY_LABELS[m], names);
    const body = h("div", "mode-detail-body", "", d);
    const ul = h("ul", "mode-detail-points", "", body);
    for (const p of MODE_TEXT[m].points) h("li", "", p, ul);
    const side = h("div", "mode-detail-side", "", body);
    const info = h("div", "title-info", "", side);
    const buttons = h("div", "title-buttons", "", side);
    if (m === "delivery") this.showDelivery(info, buttons);
    else this.showCycling(info, buttons);
    this.homePanel.classList.add("hidden");
    this.root.scrollTop = 0;
  }

  /** 詳細を閉じてホームのボタンの並びへ */
  closeDetail() {
    this.detailMode = null;
    this.detail.classList.add("hidden");
    this.homePanel.classList.remove("hidden");
  }

  private row(info: HTMLElement, k: string, v: string) {
    const r = h("div", "title-row", "", info);
    h("span", "title-key", k, r);
    h("span", "title-val", v, r);
  }

  /** デリバリーライバルズ: 所持金・届けた件数・業者・開いた地区・最後に遊んだ日。はじめからは仕事の記録（所持金・届けた件数・業者）を消す */
  private showDelivery(info: HTMLElement, box: HTMLElement) {
    const save = this.save;
    const w = save?.work ?? null;
    const hasProgress = !!w && (w.delivered > 0 || !!w.economy);
    if (save && w && hasProgress) {
      this.row(info, "所持金", yen(w.money));
      this.row(info, "届けた件数", L(`${w.delivered} 件（期限内 ${w.onTime} 件）`, `${w.delivered} (${w.onTime} on time)`));
      const e = w.economy;
      const own = e?.player.company ? e.companies.find((c) => c.id === e.player.company) : null;
      if (own) this.row(info, "業者", nm(own.name));
      if (this.areaCount) this.row(info, "開いた地区", `${this.areaCount.open} / ${this.areaCount.total}`);
      if (save.savedAt) this.row(info, "最後に遊んだ日", new Date(save.savedAt).toLocaleDateString("sv-SE"));
    } else h("div", "title-note", "記録なし", info);
    btn(hasProgress ? "続きから" : "はじめる", box, "primary").addEventListener("click", () => this.choose("delivery", "continue"));
    if (!hasProgress) return;
    const fresh = btn("はじめから", box);
    fresh.addEventListener("click", () => {
      const wipe = btn("記録を消してはじめる（所持金・届けた件数・業者）", box, "danger");
      wipe.addEventListener("click", () => this.choose("delivery", "new-delivery"));
      fresh.replaceWith(wipe);
    });
  }

  /** サイクリング: 走れる地区・総距離・チェックポイント・スタンプなど。はじめからは自由と冒険を選ぶ */
  private showCycling(info: HTMLElement, box: HTMLElement) {
    const save = this.save;
    const hasProgress = !!save && (save.odometer > 0 || save.stamps.length > 0);
    const row = (k: string, v: string) => this.row(info, k, v);
    const a = this.areaCount;
    if (a) {
      row("走れる地区", `${a.open} / ${a.total}`);
      const names = a.names.map((n) => tr(n));
      h("div", "title-note", a.open < a.total ? L(`${names.join("・")}。ほかの地区はデリバリーライバルズで配達すると開く`, `${names.join(", ")}. Deliver in Delivery Rivals to open more`) : "全部の地区を走れる", info);
    }
    if (save && hasProgress) {
      row("総距離", `${(save.odometer / 1000).toFixed(1)} km`);
      const cp = save.stamps.filter((s) => isLandmarkStamp(s.poi)).length;
      row("チェックポイント", this.checkpointTotal ? `${cp} / ${this.checkpointTotal}` : `${cp}`);
      row("スタンプ", L(`${save.stamps.filter((s) => !isLandmarkStamp(s.poi)).length} 個`, `${save.stamps.filter((s) => !isLandmarkStamp(s.poi)).length}`));
      if (save.adventure?.mode === "adventure") row("冒険の残り", `${(save.adventure.balance / 1000).toFixed(1)} km`);
    }
    // デリバリーライバルズで走った距離も総距離に入るので、続きからは記録があればいつも出す
    btn(hasProgress ? "続きから" : "はじめる", box, "primary").addEventListener("click", () => this.choose("cycling", "continue"));
    // はじめから: 押すと「自由」と「冒険」を選ぶ（冒険の草案 2 章）。選ぶ方のボタンが記録を消す
    if (hasProgress) {
      const fresh = btn("はじめから", box);
      fresh.addEventListener("click", () => {
        const free = btn("記録を消して自由ではじめる（開いた地区の道を走れる）", box, "danger");
        free.addEventListener("click", () => this.choose("cycling", "new"));
        fresh.replaceWith(free);
        // 冒険は仕上がるまで開発の時だけ（2026-12-05 のユーザーの指定。src/unfinished.ts）
        if (SHOW_UNFINISHED) {
          const adv = btn("記録を消して冒険ではじめる（運動の記録で広がる）", box, "danger");
          adv.addEventListener("click", () => this.choose("cycling", "new-adventure"));
          free.after(adv);
        }
      });
    } else if (SHOW_UNFINISHED) btn("冒険ではじめる（運動の記録で広がる）", box).addEventListener("click", () => this.choose("cycling", "new-adventure"));
    btn("眺める", box).addEventListener("click", () => this.choose("cycling", "watch"));
  }

  private choose(m: PlayMode, c: TitleChoice) {
    if (m !== this.mode) {
      this.onMode(m, c);
      return;
    }
    this.root.classList.add("hidden");
    this.closeDetail();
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
