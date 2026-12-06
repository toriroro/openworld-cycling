// 走行中の画面（モック仕様 8章）。横画面を基本に、縦でも重ならないように配置する（配置は game.css）。
// 文言は操作・状態・事実情報だけ。sim の状態は読むだけ。

import { CAMERA_LABELS, CAMERA_MODES, type CameraMode } from "../render/camera-rig.ts";
import { POWER_MAX, POWER_MIN } from "../sim/power.ts";
import { type Quality, QUALITIES, QUALITY_LABEL } from "../render/quality.ts";

const qualityName = (q: Quality) => L(QUALITY_LABEL[q].ja, QUALITY_LABEL[q].en);
import type { Upcoming } from "../sim/ride.ts";
import type { Action, Input } from "./input.ts";
import { LEGS_BACK, PACE_LABELS } from "../shared/stamina.ts";
import { PLAY_LABELS, type PlayMode } from "../world-choice.ts";
import { L, nm, tr } from "../shared/i18n.ts";
import { GaugeTrend, gaugeText } from "./gauge-trend.ts";
import { MENU_ITEMS, menuIcon } from "./menu-icons.ts";
import "./ride-status.css";

/** メニューのボタンを置く欄 */
export type MenuPlace = "main" | "mode" | "other";

export interface HudState {
  speed: number;
  watts: number;
  grade: number;
  odometer: number;
  climb: number;
  time: number;
  roadName: string;
  /** 今いる丁目・その丁目を持つ業者（配達の草案 27 章）。無ければ道の名前を大きく出す */
  address?: string | null;
  owner?: string | null;
  /** 進む向き（北から時計回りの度） */
  heading?: number;
  elevation: number;
  autoBrake: boolean;
  upcoming: Upcoming | null;
  canUTurn: boolean;
  watching: boolean;
  paused: boolean;
  /** 行き先までの直線距離 (m)。行き先がなければ null */
  goalDistance?: number | null;
  /** 行き先の名所の名前（名所帳から選んだ時） */
  goalName?: string | null;
  /** 世界の時刻（時） */
  hour?: number;
  /** 世界の曜日（時計を固定している時は無し） */
  weekday?: string | null;
  /** 天候の名前 */
  weather?: string;
  /** トレーナーのケイデンス (rpm)・心拍 (bpm)。無ければ null で、表示を隠す */
  cadence?: number | null;
  heartRate?: number | null;
  /** トレーナーの状態（問題がある時だけ） */
  trainerNote?: string | null;
  /** トレーナーで走っている（漕ぐボタンを隠す） */
  onTrainer?: boolean;
  /** 冒険の残り (m)。冒険でなければ null（冒険の草案 5 章） */
  adventure?: number | null;
  /** 冒険の距離が無くて止まっている時の知らせ */
  adventureNote?: string | null;
  /** ペース（0〜4）。null ならペースの列を隠す（配達の草案 14.1） */
  pace?: number | null;
  /** 脚・体力が尽きて実際に走れているペース（選んだペースより遅い時だけ。配達の草案 30 章） */
  paceCapped?: number | null;
  /** ペースの列の「休む」を出す（自転車で配達している時。2026-12-02 ユーザーの指定） */
  rest?: boolean;
  /** 脚・体力 (0〜1)。null なら隠す（草案 14.2） */
  legs?: number | null;
  energy?: number | null;
  /** 自転車のいちばん傷んだ所 (0〜1)。null なら隠す（配達の草案 29 章） */
  care?: number | null;
  /** 車を運転している時の体力（3 本目の棒に出す。自転車の傷みの所を使う） */
  driveEnergy?: number | null;
}

/** 自転車の傷みを札に出す境（配達の草案 44 章の 101）【初期値】 */
const CARE_SHOW = 0.5;

export interface Settings {
  power: number;
  /** ペダリングで体がぶれ始める出力 (W) */
  sway: number;
  quality: Quality;
  clock: "world" | "fixed";
  hour: number;
  weather: "world" | "clear" | "cloudy" | "fog" | "rain" | "snow";
  camera: CameraMode;
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

function fmtTime(t: number) {
  const s = Math.floor(t);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${mm}:${String(ss).padStart(2, "0")}`;
}

export class Hud {
  readonly root: HTMLElement;
  private stats: Record<string, HTMLElement> = {};
  private branch: HTMLElement;
  private branchKey = "";
  private swayInput!: HTMLInputElement;
  private swayOut!: HTMLElement;
  private qualityOut: HTMLElement | null = null;
  private menu: HTMLElement;
  private menuBtn: HTMLButtonElement;
  private pauseEl: HTMLElement;
  private touch: HTMLElement;
  private flashEl!: HTMLElement;
  private vignette!: HTMLElement;
  private flashTimer = 0;
  private cutEl!: HTMLElement;
  private cutMain!: HTMLElement;
  private cutSub!: HTMLElement;
  private cutTimer = 0;
  private pedalBtn!: HTMLButtonElement;
  private uturnBtn: HTMLButtonElement;
  private roadEl: HTMLElement;
  private statusEl: HTMLButtonElement;
  private statusSpeed: HTMLElement;
  private needle!: HTMLElement;
  private whereMain!: HTMLElement;
  private whereDir!: HTMLElement;
  private whereSub!: HTMLElement;
  private headingShown = NaN;
  private paceBar: HTMLElement;
  private paceRow: HTMLElement;
  private gauges: Record<"legs" | "energy" | "care", { root: HTMLElement; fill: HTMLElement; value: HTMLElement }> = {} as never;
  private trends = { legs: new GaugeTrend(), energy: new GaugeTrend() };
  /** 棒が自転車（脚・体力）か、自分の車（燃料・車）か */
  private gaugeKind: "bike" | "car" = "bike";
  /** 脚が尽きて 20% に戻るまで（Stamina.exhausted と同じ決まり） */
  private legsOut = false;
  private moreEl!: HTMLElement;
  private paceLabels: HTMLElement[] = [];
  private menuGroups!: Record<"work" | "ride", HTMLElement>;
  private outfitTile!: HTMLButtonElement;
  private settingsEls: {
    power: HTMLInputElement;
    powerOut: HTMLElement;
    quality: HTMLInputElement;
    clock: HTMLSelectElement;
    hour: HTMLInputElement;
    hourOut: HTMLElement;
    weather: HTMLSelectElement;
    camera: HTMLSelectElement;
  };
  menuOpen = false;
  private modeRows!: HTMLElement;
  /** 設定の行（設定の画面に移して出す） */
  readonly settingsRows: HTMLElement;
  private buttonBoxes!: Record<MenuPlace, HTMLElement>;
  private generalRows!: HTMLElement;
  private mkTile!: (label: string, box: HTMLElement) => HTMLButtonElement;
  onSettings: (s: Partial<Settings>) => void = () => {};
  /** 「休む」で選んだ: 自販機か、はらごしらえ（飲食店）。いちばん近い所へ寄って止まる */
  onRest: (kind: "vending" | "food") => void = () => {};
  private restBtn!: HTMLButtonElement;
  private restPick!: HTMLElement;

  constructor(
    private input: Input,
    settings: Settings,
    mode: PlayMode = "cycling",
  ) {
    this.root = h("div", "hud-root");
    document.body.appendChild(this.root);

    // 左下（縦画面では上）: 走行情報
    const info = h("div", "ride-info", "", this.root);
    // 脚・体力・自転車の説明（自転車で配達している時だけ。配達の草案 44 章）
    const help = h("div", "ride-help", "", info);
    for (const [k, ja, en] of [
      ["legs", "脚: 急ぐ・全力で減る。ゆっくり・止まると戻る。尽きると 20% まで遅い", "Legs: drop at Hurry / Sprint, refill at Easy / Stop. When spent, slow until 20%"],
      ["energy", "体力: 漕ぐと減る。食事をとる・休むと戻る", "Energy: drops as you ride. Eat or rest to refill"],
      ["care", "自転車: 走ると傷む。自転車店で直す", "Bike: wears as you ride. Fix at a bike shop"],
    ] as const) {
      const line = h("div", `ride-help-line help-${k}`, "", help);
      line.textContent = L(ja, en);
    }
    for (const [key, label, unit] of [
      ["speed", "速度", "km/h"],
      ["watts", "出力", "W"],
      ["grade", "勾配", "%"],
      ["dist", "距離", "km"],
      ["climb", "獲得標高", "m"],
      ["time", "走行時間", ""],
      ["cadence", "ケイデンス", "rpm"],
      ["heart", "心拍", "bpm"],
      ["adventure", "冒険の残り", "km"],
      ["elev", "標高", "m"],
      ["care", "自転車の具合", "%"],
      ["clock", "時刻", ""],
    ] as const) {
      const box = h("div", `stat stat-${key}`, "", info);
      h("span", "stat-label", label, box);
      const v = h("span", "stat-value", "0", box);
      if (unit) h("span", "stat-unit", unit, box);
      this.stats[key] = v;
    }
    // 右上の時計は 2026-12-03 に外した（ユーザーの指定: 時刻はスマホの左上に、畳んでいても出す。order-phone.ts）
    // 今いる所（配達の草案 27 章）: 方位磁針（上が進む向き、赤い印が北）、丁目と進む方角、2 行目に道の名前・標高など
    this.roadEl = h("div", "road-name", "", this.root);
    const comp = h("div", "where-compass", "", this.roadEl);
    this.needle = h("div", "where-needle", "", comp);
    h("span", "where-n", "北", this.needle);
    const txt = h("div", "where-text", "", this.roadEl);
    const main = h("div", "where-main", "", txt);
    this.whereMain = h("span", "where-place", "", main);
    this.whereDir = h("span", "where-dir", "", main);
    this.whereSub = h("div", "where-sub", "", txt);

    // 走りの要点（配達の草案 27.6）: 速さと、脚・体力の細い棒。押すと詳しい数字（ride-info）を開く・閉じる
    this.statusEl = h("button", "ride-status", "", this.root);
    this.statusEl.type = "button";
    this.statusEl.setAttribute("aria-label", "走りの数字を開く");
    const sp = h("span", "status-speed", "", this.statusEl);
    this.statusSpeed = h("span", "status-value", "0", sp);
    h("span", "status-unit", "km/h", sp);
    const showDetails = (on: boolean) => {
      this.root.classList.toggle("show-details", on);
      (this.moreEl.firstChild as HTMLElement).textContent = on ? L("閉じる", "Close") : L("詳しく", "More");
      (this.moreEl.lastChild as HTMLElement).textContent = on ? "▴" : "▾";
      this.statusEl.setAttribute("aria-expanded", String(on));
    };
    this.statusEl.addEventListener("click", () => showDetails(!this.root.classList.contains("show-details")));
    info.addEventListener("click", () => showDetails(false));

    // 下中央: ペース（配達の草案 14.1）。脚・体力の棒（14.2）は走りの要点に。
    this.paceBar = h("div", "pace-bar hidden", "", this.root);
    this.paceRow = h("div", "pace-row", "", this.paceBar);
    PACE_LABELS.forEach((label, i) => {
      const b = h("button", "btn pace-btn", "", this.paceRow);
      b.type = "button";
      this.paceLabels.push(h("span", "pace-label", label, b));
      this.input.bindTap(b, `pace-${i}` as Action);
    });
    // 「休む」: 押すとペースの釦を隠して、同じ列に自販機・はらごしらえを出す。「休む」は「戻る」になる（2026-12-02 ユーザーの指定）
    this.restPick = h("div", "rest-pick hidden", "", this.paceRow);
    for (const [kind, label] of [
      ["vending", "自販機"],
      ["food", "はらごしらえ"],
    ] as const) {
      const b = h("button", "btn rest-pick-btn", label, this.restPick);
      b.type = "button";
      b.addEventListener("click", () => {
        this.openRestPick(false);
        this.onRest(kind);
      });
    }
    this.restBtn = h("button", "btn pace-btn rest-btn hidden", "", this.paceRow);
    this.restBtn.type = "button";
    h("span", "pace-label", "休む", this.restBtn);
    this.restBtn.addEventListener("click", () => this.openRestPick(this.restPick.classList.contains("hidden")));
    const gauges = h("div", "pace-gauges", "", this.statusEl);
    for (const [key, label] of [
      ["legs", "脚"],
      ["energy", "体力"],
      ["care", "自転車"],
    ] as const) {
      const g = h("div", `gauge gauge-${key}`, "", gauges);
      h("span", "gauge-label", label, g);
      const track = h("span", "gauge-track", "", g);
      const fill = h("span", "gauge-fill", "", track);
      const value = h("span", "gauge-value", "", g);
      this.gauges[key] = { root: g, fill, value };
    }
    this.moreEl = h("span", "status-more", "", this.statusEl);
    // 横の低い画面では字を隠して ▾ だけにする（分岐の案内に重ならないように）
    h("span", "status-more-label", "", this.moreEl).textContent = L("詳しく", "More");
    h("span", "status-more-arrow", "", this.moreEl).textContent = "▾";
    this.statusEl.setAttribute("aria-expanded", "false");

    // 上中央: 分岐の候補
    this.branch = h("div", "branch", "", this.root);
    this.uturnBtn = h("button", "btn uturn", "Uターン", this.root);
    this.uturnBtn.type = "button";
    this.uturnBtn.classList.add("hidden");
    this.input.bindTap(this.uturnBtn, "u-turn");

    // 左上: メニュー（配達の草案 28・44 章）。押す物だけを、絵と字の四角い釦で 2 つの組に並べる:
    // 遊び方の組（地図・マイページ・装備・配達…）と、走り・そのほか（一時停止・視点・設定・ホームへ…）。
    // 開いても走り続ける（44 章の 99）。開いている間は「メニュー」の釦が「閉じる」になり、メニューの外の画面を押しても閉じる
    this.menuBtn = h("button", "btn menu-btn", "メニュー", this.root);
    this.menuBtn.type = "button";
    this.menuBtn.addEventListener("click", () => this.toggleMenu());
    this.menu = h("div", "menu hidden", "", this.root);
    const group = (title: string) => {
      const box = h("div", "menu-group", "", this.menu);
      h("div", "menu-head", title, box);
      return h("div", "menu-buttons menu-tiles", "", box);
    };
    this.menuGroups = { work: group(PLAY_LABELS[mode]), ride: group(L("走り・そのほか", "Ride & more")) };
    this.buttonBoxes = { main: this.menuGroups.ride, mode: this.menuGroups.work, other: this.menuGroups.ride };
    addEventListener(
      "pointerdown",
      (e) => {
        if (!this.menuOpen) return;
        const t = e.target as HTMLElement | null;
        // ペース・左右・ブレーキは閉じずにそのまま効かせる
        if (t?.closest(".menu, .menu-btn, .pace-bar, .touch")) return;
        this.toggleMenu(false);
      },
      { capture: true },
    );
    // 選ぶ行（遊び方の欄の出力・配達の案内など）と設定の行は、設定の画面（settings-panel.ts。App Store の草案 6.2）へ移して並べる。
    // 遊び方の行は設定の画面の「デリバリーライバルズ」「サイクリング」の見出しの下（44 章の 100）
    this.settingsRows = h("div", "settings-rows");
    const generalRows = h("div", "menu-rows", "", this.settingsRows);
    const modeBox = h("div", "menu-section settings-mode", "", this.settingsRows);
    h("div", "menu-head", PLAY_LABELS[mode], modeBox);
    this.modeRows = h("div", "menu-rows", "", modeBox);
    this.generalRows = generalRows;
    const mkTile = (label: string, box: HTMLElement) => {
      const b = h("button", "btn menu-tile", "", box);
      b.type = "button";
      const item = MENU_ITEMS[label];
      b.dataset.order = String(item?.order ?? 50);
      b.insertAdjacentHTML("beforeend", menuIcon(item?.icon));
      h("span", "menu-tile-label", label, b);
      // 決まった順に差し込む（遊び方ごとに足す順が違っても並びを同じにする）
      const after = [...box.children].find((c) => c !== b && Number((c as HTMLElement).dataset.order) > Number(b.dataset.order));
      if (after) box.insertBefore(b, after);
      return b;
    };
    this.mkTile = mkTile;
    const row = (label: string, parent: HTMLElement = generalRows) => {
      const r = h("label", "menu-row", "", parent);
      h("span", "", label, r);
      return r;
    };
    const mk = (label: string, action: Parameters<Input["push"]>[0]) => {
      const item = MENU_ITEMS[label];
      const b = mkTile(label, this.menuGroups[item?.group ?? "ride"]);
      b.addEventListener("click", () => this.input.push(action));
      return b;
    };
    mk("一時停止", "pause");
    mk("視点", "camera");
    if (mode === "cycling") mk("眺める", "watch");
    // ライダーの装いだけ（自転車の色・形は自転車店で。2026-12-05 のユーザーの指定）。車に乗っている間は出さない
    this.outfitTile = mk("装い", "outfit");
    // 漕ぐ出力と体のぶれはサイクリングの欄に（配達はペースで漕ぐので出さない）
    const rp = row("出力", this.modeRows);
    const power = h("input", "", "", rp);
    power.type = "range";
    power.min = String(POWER_MIN);
    power.max = String(POWER_MAX);
    power.step = "10";
    power.value = String(settings.power);
    const powerOut = h("span", "menu-value", `${settings.power} W`, rp);
    power.addEventListener("input", () => {
      powerOut.textContent = `${power.value} W`;
      this.onSettings({ power: Number(power.value) });
    });
    // 体がぶれ始める出力（この出力から腰・肩・車体の左右の振れが出始め、2 倍で最大）
    const rs = row("体がぶれ始める出力", this.modeRows);
    const sway = h("input", "", "", rs);
    sway.type = "range";
    sway.min = "100";
    sway.max = String(POWER_MAX);
    sway.step = "10";
    sway.value = String(settings.sway);
    const swayOut = h("span", "menu-value", `${settings.sway} W`, rs);
    sway.addEventListener("input", () => {
      swayOut.textContent = `${sway.value} W`;
      this.onSettings({ sway: Number(sway.value) });
    });
    if (mode === "delivery") {
      rp.remove();
      rs.remove();
    }
    this.swayInput = sway;
    this.swayOut = swayOut;
    const rc = row("視点");
    const camera = h("select", "", "", rc);
    for (const m of CAMERA_MODES) {
      const o = h("option", "", CAMERA_LABELS[m], camera);
      o.value = m;
    }
    camera.value = settings.camera;
    camera.addEventListener("change", () => this.onSettings({ camera: camera.value as CameraMode }));
    // 画質のつまみ（左から 省エネ・軽・中・高。2026-12-06 のユーザーの指定。src/render/quality.ts）。
    // 動かしている間は名前だけ変え、離した時に当てる（作り直しが重いので）
    const rq = row("画質");
    const quality = h("input", "quality-range", "", rq);
    quality.type = "range";
    quality.min = "0";
    quality.max = String(QUALITIES.length - 1);
    quality.step = "1";
    quality.value = String(Math.max(0, QUALITIES.indexOf(settings.quality)));
    const qualityOut = h("span", "menu-value", qualityName(settings.quality), rq);
    const pickQuality = () => QUALITIES[Number(quality.value)] ?? "standard";
    quality.addEventListener("input", () => (qualityOut.textContent = qualityName(pickQuality())));
    quality.addEventListener("change", () => this.onSettings({ quality: pickQuality() }));
    this.qualityOut = qualityOut;
    // 時刻と天候: 世界のものか、自分の画面だけ固定するか（概要仕様 3.7）
    const sel = (r: HTMLElement, options: [string, string][], value: string) => {
      const e = h("select", "", "", r);
      for (const [v, l] of options) {
        const o = h("option", "", l, e);
        o.value = v;
      }
      e.value = value;
      return e;
    };
    const clock = sel(
      row("時刻"),
      [
        ["world", "世界の時計"],
        ["fixed", "固定"],
      ],
      settings.clock,
    );
    const rh = row("固定する時刻");
    const hour = h("input", "", "", rh);
    hour.type = "range";
    hour.min = "0";
    hour.max = "23.75";
    hour.step = "0.25";
    hour.value = String(settings.hour);
    hour.disabled = settings.clock === "world";
    const hourOut = h("span", "menu-value", fmtHour(settings.hour), rh);
    clock.addEventListener("change", () => {
      hour.disabled = clock.value === "world";
      // 固定にした時は、その時の時刻から始める（時刻は Game が決めて syncSettings で戻す）
      this.onSettings({ clock: clock.value as Settings["clock"] });
    });
    hour.addEventListener("input", () => {
      hourOut.textContent = fmtHour(Number(hour.value));
      this.onSettings({ hour: Number(hour.value) });
    });
    const weather = sel(
      row("天候"),
      [
        ["world", "世界の天候"],
        ["clear", "晴れに固定"],
        ["cloudy", "曇りに固定"],
        ["fog", "霧に固定"],
        ["rain", "雨に固定"],
        ["snow", "雪に固定"],
      ],
      settings.weather,
    );
    weather.addEventListener("change", () => this.onSettings({ weather: weather.value as Settings["weather"] }));
    // 配達では時刻・天候を世界のままにする（2026-12-05 のユーザーの指定「すべて世界準拠」）。設定の行を出さない
    if (mode === "delivery") for (const e of [clock, hour, weather]) e.parentElement!.classList.add("hidden");
    this.settingsEls = { power, powerOut, quality, clock, hour, hourOut, weather, camera };

    // 短い知らせ（受け取った・渡した・車に当たった）
    this.flashEl = h("div", "flash hidden", "", this.root);
    this.vignette = h("div", "hit-vignette hidden", "", this.root);
    // 受注のカットイン（配達の草案 28 章）: 斜めの帯と大きな字が一瞬横切る
    // 開業などは経営の画面・メニューを開いたまま流れるので、画面の上の層（body）に置いて、画面より前に出す（2026-12-03）
    this.cutEl = h("div", "cutin hidden", "", document.body);
    const band = h("div", "cutin-band", "", this.cutEl);
    this.cutMain = h("div", "cutin-main", "", band);
    this.cutSub = h("div", "cutin-sub", "", band);

    // 一時停止の表示
    this.pauseEl = h("div", "pause-banner hidden", "一時停止中", this.root);
    this.pauseEl.addEventListener("pointerdown", () => this.input.push("pause"));

    // タッチ端末: 左下の角に「左へ」、右下の角に「右へ」、その左に漕ぐ・ブレーキ（配達の草案 26 章）。
    // 左右は押した時に少し動き、押している間は動き続ける
    this.touch = h("div", "touch", "", this.root);
    const left = h("div", "touch-left", "", this.touch);
    const ll = h("button", "btn touch-btn lane", "", left);
    h("span", "lane-arrow", "◀", ll);
    h("span", "lane-label", "左へ", ll);
    const right = h("div", "touch-right", "", this.touch);
    const brake = h("button", "btn touch-btn brake", "ブレーキ", right);
    const pedal = h("button", "btn touch-btn pedal", "漕ぐ", right);
    const lr = h("button", "btn touch-btn lane", "", right);
    h("span", "lane-arrow", "▶", lr);
    h("span", "lane-label", "右へ", lr);
    this.pedalBtn = pedal;
    this.input.bindHold(pedal, (on) => (this.input.pedalTouch = on));
    this.input.bindHold(brake, (on) => (this.input.brakeTouch = on));
    this.input.bindLane(ll, -1);
    this.input.bindLane(lr, 1);
    const coarse = matchMedia("(pointer: coarse)").matches || new URLSearchParams(location.search).get("touch") === "1";
    const showTouch = (on: boolean) => {
      this.touch.classList.toggle("hidden", !on);
      this.root.classList.toggle("has-touch", on);
    };
    showTouch(coarse);
    addEventListener("touchstart", () => showTouch(true), { once: true, passive: true });
  }

  /** 「休む」の選ぶ列を開く・閉じる */
  private openRestPick(open: boolean) {
    this.restPick.classList.toggle("hidden", !open);
    this.paceBar.classList.toggle("picking", open);
    this.restBtn.classList.toggle("selected", open);
    const label = this.restBtn.firstElementChild as HTMLElement;
    label.textContent = tr(open ? "戻る" : "休む");
  }

  /** ペースの釦の字を変える（自分の車では速さの段。配達の草案 33 章） */
  setPaceLabels(labels: readonly string[]) {
    this.paceLabels.forEach((el, i) => {
      const t = labels[i] ? tr(labels[i]) : "";
      if (t && el.textContent !== t) el.textContent = t;
    });
  }

  /** 走りの要点の 2 本の棒の名前（自転車は「脚」「体力」、自分の車は「燃料」「車」。配達の草案 34 章） */
  setGaugeLabels(legs: string, energy: string) {
    const kind = legs === "脚" ? "bike" : "car";
    if (kind !== this.gaugeKind) {
      this.gaugeKind = kind;
      this.trends.legs.reset();
      this.trends.energy.reset();
    }
    for (const [k, t] of [
      ["legs", legs],
      ["energy", energy],
    ] as const) {
      const l = this.gauges[k].root.firstElementChild;
      if (l && l.textContent !== tr(t)) l.textContent = tr(t);
    }
  }

  /** メニューの最後（キーの説明の後）に要素を足す（データの出典など） */
  addMenuFooter(el: HTMLElement) {
    this.menu.appendChild(el);
  }

  /** メニューに選択の行を足す（mode は遊び方の欄、settings は設定の欄） */
  addSelect<T extends string>(label: string, options: [T, string][], value: T, onChange: (v: T) => void, place: "mode" | "settings" = "settings"): HTMLSelectElement {
    const r = h("label", "menu-row");
    h("span", "", label, r);
    const sel = h("select", "", "", r);
    for (const [v, l] of options) {
      const o = h("option", "", l, sel);
      o.value = v;
    }
    sel.value = value;
    sel.addEventListener("change", () => onChange(sel.value as T));
    (place === "mode" ? this.modeRows : this.generalRows).appendChild(r);
    return sel;
  }

  /** メニューにボタンを足す。組と並びは MENU_ITEMS（menu-icons.ts）で決め、無い物は place で（mode は遊び方の組、main・other は走り・そのほか） */
  addButton(label: string, onClick: () => void, place: MenuPlace = "mode"): HTMLButtonElement {
    const item = MENU_ITEMS[label];
    const b = this.mkTile(label, item ? this.menuGroups[item.group] : this.buttonBoxes[place]);
    b.addEventListener("click", () => {
      // メニューから開いた画面には「メニューへ戻る」を出す（2026-12-03 のユーザーの指定）
      if (this.menuOpen) this.openedFromMenu = performance.now();
      onClick();
    });
    return b;
  }

  /** メニューの項目を押した時刻（その画面を閉じるまで。null ならメニューから開いていない） */
  openedFromMenu: number | null = null;
  /** 「メニューへ戻る」を押した時（Game が開いている画面を閉じてメニューを開く） */
  onMenuBack: (() => void) | null = null;
  private backBtn: HTMLButtonElement | null = null;

  /**
   * メニューから開いた画面の上に「メニューへ戻る」を出す・消す。画面（経営・装備など）は body の上の層にあるので、
   * ボタンも body に置いて、メニューの釦の所に重ねる
   */
  showMenuBack(on: boolean) {
    if (on && !this.backBtn) {
      const b = h("button", "btn menu-back", L("‹ メニュー", "‹ Menu"), document.body) as HTMLButtonElement;
      b.type = "button";
      b.addEventListener("click", () => this.onMenuBack?.());
      this.backBtn = b;
    }
    this.backBtn?.classList.toggle("hidden", !on);
    // 下のメニューの釦と字が重なって見えるので、出している間は隠す
    this.menuBtn.style.visibility = on ? "hidden" : "";
  }

  /** メニューの「装い」を出すか（車に乗っている間は出さない） */
  showOutfitTile(on: boolean) {
    if (this.outfitTile.classList.contains("hidden") === on) this.outfitTile.classList.toggle("hidden", !on);
  }

  toggleMenu(open = !this.menuOpen) {
    this.menuOpen = open;
    this.menu.classList.toggle("hidden", !open);
    this.menuBtn.classList.toggle("active", open);
    const t = open ? L("閉じる", "Close") : tr("メニュー");
    if (this.menuBtn.textContent !== t) this.menuBtn.textContent = t;
  }

  syncSettings(s: Partial<Settings>) {
    if (s.camera) this.settingsEls.camera.value = s.camera;
    if (s.quality) {
      this.settingsEls.quality.value = String(Math.max(0, QUALITIES.indexOf(s.quality)));
      if (this.qualityOut) this.qualityOut.textContent = qualityName(s.quality);
    }
    if (s.clock) {
      this.settingsEls.clock.value = s.clock;
      this.settingsEls.hour.disabled = s.clock === "world";
    }
    if (s.hour !== undefined) {
      this.settingsEls.hour.value = String(s.hour);
      this.settingsEls.hourOut.textContent = fmtHour(s.hour);
    }
    if (s.weather) this.settingsEls.weather.value = s.weather;
    if (s.power !== undefined) {
      this.settingsEls.power.value = String(s.power);
      this.settingsEls.powerOut.textContent = `${s.power} W`;
    }
    if (s.sway !== undefined) {
      this.swayInput.value = String(s.sway);
      this.swayOut.textContent = `${s.sway} W`;
    }
  }

  setVisible(v: boolean) {
    this.root.classList.toggle("faded", !v);
  }

  update(st: HudState) {
    this.stats.speed.textContent = (st.speed * 3.6).toFixed(1);
    const kmh = String(Math.round(st.speed * 3.6));
    if (this.statusSpeed.textContent !== kmh) this.statusSpeed.textContent = kmh;
    this.stats.elev.textContent = String(Math.round(st.elevation));
    this.stats.clock.parentElement!.classList.toggle("hidden", st.hour === undefined);
    if (st.hour !== undefined) this.stats.clock.textContent = `${st.weekday ? `${tr(st.weekday)} ` : ""}${fmtHour(st.hour)}${st.weather ? ` ${tr(st.weather)}` : ""}`;
    this.stats.watts.textContent = String(Math.round(st.watts));
    this.stats.grade.textContent = (st.grade * 100).toFixed(1);
    this.stats.dist.textContent = (st.odometer / 1000).toFixed(2);
    this.stats.climb.textContent = String(Math.round(st.climb));
    this.stats.time.textContent = fmtTime(st.time);
    const opt = (key: string, v: number | null | undefined) => {
      this.stats[key].parentElement!.classList.toggle("hidden", v == null);
      if (v != null) this.stats[key].textContent = String(Math.round(v));
    };
    opt("cadence", st.cadence);
    opt("heart", st.heartRate);
    opt("care", st.care == null ? null : st.care * 100);
    // 脚・体力の棒: 右に増減の印（▼ 減る・▲ 戻る、激しさは色の濃さ。尽きた時は字。配達の草案 44.6）
    const bike = this.gaugeKind === "bike";
    const now = performance.now() / 1000;
    if (st.legs != null) {
      if (st.legs <= 0.001) this.legsOut = true;
      else if (st.legs >= LEGS_BACK) this.legsOut = false;
    }
    for (const key of ["legs", "energy"] as const) {
      const v = st[key];
      const g = this.gauges[key];
      g.root.classList.toggle("hidden", v == null);
      if (v == null) {
        this.trends[key].reset();
        continue;
      }
      const pct = Math.max(0, Math.min(100, Math.round(v * 100)));
      g.fill.style.width = `${pct}%`;
      const trend = this.trends[key];
      if (st.paused) trend.reset();
      else trend.push(v, now);
      const out = bike && (key === "legs" ? this.legsOut : v <= 0.001);
      const t = gaugeText(bike ? key : "plain", v, trend.rate, out);
      if (g.value.textContent !== t.text) g.value.textContent = t.text;
      g.root.dataset.tone = t.tone;
      g.root.dataset.level = String(t.level);
      g.root.classList.toggle("low", v < 0.2);
      g.root.classList.toggle("out", out && key === "legs");
    }
    // 自転車の傷みは 50% を下回ったら 3 本目の棒（44 章の 101）
    const care = this.gauges.care;
    const showCare = bike && st.care != null && st.care < CARE_SHOW && st.legs != null;
    const driveE = !bike && st.driveEnergy != null ? st.driveEnergy : null;
    care.root.classList.toggle("hidden", !showCare && driveE == null);
    this.root.classList.toggle("care-low", showCare || driveE != null);
    const careLabel = care.root.firstElementChild;
    const want = tr(driveE != null ? "体力" : "自転車");
    if (careLabel && careLabel.textContent !== want) careLabel.textContent = want;
    if (driveE != null) {
      // 車でも体力（2026-12-03 のユーザーの指定）。数字は 2 本の棒と同じ ％
      const pct = Math.max(0, Math.min(100, Math.round(driveE * 100)));
      care.fill.style.width = `${pct}%`;
      const t = `${pct}%`;
      if (care.value.textContent !== t) care.value.textContent = t;
      care.root.classList.toggle("low", driveE < 0.2);
    } else if (showCare) {
      const pct = Math.max(0, Math.min(100, Math.round(st.care! * 100)));
      care.fill.style.width = `${pct}%`;
      // 棒だけにする（2026-12-02 ユーザーの指定: ％と「店で直す」は要らない）
      if (care.value.textContent) care.value.textContent = "";
      care.root.classList.toggle("low", st.care! < 0.2);
    }
    // 自転車で配達している時だけ、詳しい数字の上の説明を出す
    this.root.classList.toggle("bike-gauges", bike && st.legs != null);
    this.paceBar.classList.toggle("hidden", st.pace == null);
    const rest = st.pace != null && !!st.rest;
    if (this.restBtn.classList.contains("hidden") === rest) {
      this.restBtn.classList.toggle("hidden", !rest);
      if (!rest) this.openRestPick(false);
    }
    if (st.pace != null)
      [...this.paceRow.querySelectorAll(".pace-btn:not(.rest-btn)")].forEach((el, i) => {
        el.classList.toggle("selected", i === st.pace);
        el.classList.toggle("capped", i === st.paceCapped);
      });
    this.stats.adventure.parentElement!.classList.toggle("hidden", st.adventure == null);
    if (st.adventure != null) this.stats.adventure.textContent = (st.adventure / 1000).toFixed(1);
    const main = nm(st.address ?? st.roadName);
    if (this.whereMain.textContent !== main) this.whereMain.textContent = main;
    const hd = st.heading ?? 0;
    // 「東へ」などの進む方角は出さない（方位磁針で分かる。2026-12-03 のユーザーの指定）
    if (this.whereDir.textContent !== "") this.whereDir.textContent = "";
    // 上が進む向きなので、北は −heading の向き（1° 以上変わった時だけ動かす）
    // 角度は前の表示から近い方へ続けて足す（359° → 1° で CSS の transition が一周しないように）
    const first = Number.isNaN(this.headingShown);
    if (first) this.headingShown = hd;
    const step = ((((hd - this.headingShown) % 360) + 540) % 360) - 180;
    if (first || !(Math.abs(step) < 1)) {
      this.headingShown += step;
      this.needle.style.transform = `rotate(${-this.headingShown}deg)`;
    }
    // 2 行目は道の名前・行き先までと、知らせだけ（標高・時刻・天候は詳しい数字の方へ。配達の草案 27.6）。
    // その丁目の持ち主の業者は出さない（何の名前か分かりにくい。2026-12-04 のユーザーの指定）
    const goal = st.goalDistance != null ? `${(st.goalDistance / 1000).toFixed(1)} km` : "";
    const goalTo = goal ? L(`  ${st.goalName ?? "行き先"}まで ${goal}`, `  ${tr(st.goalName ?? "行き先")} ${goal}`) : "";
    const sub = `${st.address && st.roadName ? nm(st.roadName) : ""}${goalTo}${st.watching ? `  ${tr("眺める")}` : ""}${st.trainerNote ? `  ${tr(st.trainerNote)}` : ""}${st.adventureNote ? `  ${tr(st.adventureNote)}` : ""}`;
    if (this.whereSub.textContent !== sub) this.whereSub.textContent = sub;
    this.pauseEl.classList.toggle("hidden", !st.paused);
    // ペースで漕ぐ間は「漕ぐ」を出さない（タッチの操作を減らす。配達の草案 27.6）
    this.pedalBtn.classList.toggle("hidden", !!st.onTrainer || st.pace != null);
    this.uturnBtn.classList.toggle("hidden", !st.canUTurn);
    // U ターンは、ペースの列があればその右端（「休む」の横）に置く（2026-12-03 のユーザーの指定）。無ければ右上
    const inRow = this.uturnBtn.parentElement === this.paceRow;
    if (st.pace != null && !inRow) {
      this.paceRow.appendChild(this.uturnBtn);
      this.uturnBtn.classList.add("pace-btn");
    } else if (st.pace == null && inRow) {
      this.root.appendChild(this.uturnBtn);
      this.uturnBtn.classList.remove("pace-btn");
    }
    this.updateBranch(st.upcoming);
    this.fitPace();
    this.dockBranch();
  }

  private dockKey = "";
  private fitKey = "";

  /**
   * タッチ端末の横画面: ペースの列を、左下の操作ボタンと開いたスマホ（どちらも動かせる）の間の空きに収める（画面の真ん中を優先）。
   * 入りきらなければボタンを細くする（下限 40px）。U ターン・「休む」を足して列が長くなり、スマホの下に隠れたため（2026-12-03）
   */
  private fitPace() {
    const bar = this.paceBar;
    const on = this.root.classList.contains("has-touch") && innerWidth > innerHeight && !bar.classList.contains("hidden");
    if (!on) {
      if (this.fitKey) {
        this.fitKey = "";
        bar.style.left = bar.style.transform = "";
        bar.style.removeProperty("--pace-w");
        bar.classList.remove("narrow");
      }
      return;
    }
    const row = this.paceRow.getBoundingClientRect();
    const shownBtns = [...this.paceRow.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e.offsetWidth > 0);
    const n = shownBtns.length;
    // 「休む」の左の空きなど、釦の外の余白
    const margins = shownBtns.reduce((a, e) => a + (parseFloat(getComputedStyle(e).marginLeft) || 0), 0);
    const css = getComputedStyle(document.documentElement);
    let lo = parseFloat(css.getPropertyValue("--safe-l")) || 0;
    let hi = innerWidth - (parseFloat(css.getPropertyValue("--safe-r")) || 0);
    // 右下の車のオーディオ（radio-app.ts）も避ける
    const obstacles = [...this.root.querySelectorAll<HTMLElement>(".touch-btn"), ...document.querySelectorAll<HTMLElement>(".phone, .car-radio.car-radio-corner")];
    for (const e of obstacles) {
      if (e.offsetWidth === 0 || e.closest(".hidden")) continue;
      const q = e.getBoundingClientRect();
      if (q.bottom < row.top || q.top > row.bottom) continue;
      if (q.left + q.width / 2 < innerWidth / 2) lo = Math.max(lo, q.right);
      else hi = Math.min(hi, q.left);
    }
    lo += 8;
    hi -= 8;
    const gap = 3;
    const w = Math.max(40, Math.min(50, Math.floor((hi - lo - gap * (n - 1) - margins) / Math.max(1, n))));
    const width = n * w + gap * Math.max(0, n - 1) + margins;
    // 画面の真ん中に置けるなら真ん中、ぶつかる時だけずらす
    const mid = Math.max(lo + width / 2, Math.min(hi - width / 2, innerWidth / 2));
    const key = `${w}|${Math.round(mid)}`;
    if (key === this.fitKey) return;
    this.fitKey = key;
    bar.style.setProperty("--pace-w", `${w}px`);
    // 細くした時は字も小さく（車の「30km/h」が釦からはみ出さないように）
    bar.classList.toggle("narrow", w < 50);
    bar.style.left = `${Math.round(mid)}px`;
  }
  /**
   * タッチ端末の横画面では、分岐の案内をペースの列のすぐ上に、ペースの列と同じ幅で薄く置く（2026-12-03 のユーザーの指定:
   * 交差点の左右と加減速が離れていて直感的でない。目の前を狭めないよう薄く）。ペースの列が無い時は CSS の置き場所（右上）。
   * 同じ日のユーザーの指定で、候補は「止まる」〜「全力」の上に同じ幅で、「分岐まで」は右端の「休む」・U ターンの上に同じ幅で置く
   */
  private dockBranch() {
    const b = this.branch;
    const dock = this.root.classList.contains("has-touch") && innerWidth > innerHeight && !this.paceBar.classList.contains("hidden") && !b.classList.contains("hidden");
    if (!dock) {
      if (this.dockKey) {
        this.dockKey = "";
        b.classList.remove("docked");
        b.style.left = b.style.width = b.style.bottom = "";
        b.style.removeProperty("--row-w");
        b.style.removeProperty("--dist-w");
      }
      return;
    }
    const r = this.paceBar.getBoundingClientRect();
    const shown = [...this.paceRow.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e.offsetWidth > 0);
    const speed = shown.filter((e) => !e.classList.contains("rest-btn") && !e.classList.contains("uturn")).map((e) => e.getBoundingClientRect());
    const extra = shown.filter((e) => e.classList.contains("rest-btn") || e.classList.contains("uturn")).map((e) => e.getBoundingClientRect());
    // 候補の幅: 速さの釦の左端から右端（無ければ列の全部）。「分岐まで」の幅: 休む・U ターンの左端から右端（無ければ字の幅）
    const left = speed.length ? speed[0].left : r.left;
    const rowW = speed.length ? speed[speed.length - 1].right - left : r.width;
    const distW = extra.length ? extra[extra.length - 1].right - extra[0].left : 0;
    const key = `${Math.round(left)}|${Math.round(rowW)}|${Math.round(distW)}|${Math.round(r.top)}|${innerHeight}`;
    if (key === this.dockKey) return;
    this.dockKey = key;
    b.classList.add("docked");
    b.style.left = `${Math.round(left)}px`;
    b.style.width = "";
    b.style.bottom = `${Math.round(innerHeight - r.top + 4)}px`;
    b.style.setProperty("--row-w", `${Math.round(rowW)}px`);
    if (distW) b.style.setProperty("--dist-w", `${Math.round(distW)}px`);
    else b.style.removeProperty("--dist-w");
  }

  private updateBranch(u: Upcoming | null) {
    if (!u || u.choices.length < 2) {
      if (this.branchKey) {
        this.branch.replaceChildren();
        this.branchKey = "";
      }
      this.branch.classList.add("hidden");
      return;
    }
    this.branch.classList.remove("hidden");
    const active = u.selected ?? u.defaultIndex;
    const key = `${u.junction.id}|${active}|${Math.round(u.distance / 10)}`;
    if (key === this.branchKey) return;
    const sameJunction = this.branchKey.startsWith(u.junction.id + "|");
    this.branchKey = key;
    if (!sameJunction || this.branch.querySelectorAll(".choice").length !== u.choices.length) {
      this.branch.replaceChildren();
      h("div", "branch-dist", "", this.branch);
      // 候補は左に曲がる物から右に曲がる物へ並んでいる（ride.ts で角度の順）。1 行に並べる
      const row = h("div", "branch-row", "", this.branch);
      u.choices.forEach((c, i) => {
        const b = h("button", "btn choice", "", row);
        b.type = "button";
        const arrow = h("span", "arrow", "↑", b);
        arrow.style.transform = `rotate(${(c.angle * 180) / Math.PI}deg)`;
        h("span", "dest", c.destination, b);
        h("span", "far", `${(c.distance / 1000).toFixed(1)} km`, b);
        b.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          this.input.lastActivity = performance.now();
          // 選択は Game が読む
          this.chosen = i;
        });
      });
    }
    // 「分岐まで」と距離を分けて置く（ペースの列の上では 2 行にして、U ターンの幅に収める。2026-12-05 のユーザーの報告「枠からはみ出している」）
    const dist = this.branch.firstChild as HTMLElement;
    const m = Math.round(u.distance);
    dist.replaceChildren(h("span", "branch-dist-label", L("分岐まで", "Turn in")), " ", h("span", "branch-dist-m", `${m} m`));
    [...this.branch.querySelectorAll(".choice")].forEach((el, i) => el.classList.toggle("selected", i === active));
  }

  /** 短い知らせを画面の上の方に出す。hit は画面の縁を赤く光らせる */
  flash(text: string, tone: "ok" | "hit") {
    const f = this.flashEl;
    f.textContent = tr(text);
    f.className = `flash flash-${tone}`;
    // 同じ知らせを続けて出しても動きを始めからにする
    void f.offsetWidth;
    f.classList.add("show");
    if (tone === "hit") {
      this.vignette.classList.remove("hidden", "show");
      void this.vignette.offsetWidth;
      this.vignette.classList.add("show");
    }
    clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => {
      f.classList.add("hidden");
      this.vignette.classList.add("hidden");
    }, 1600);
  }

  /** カットイン（約 1.2 秒。押せない）。main は大きな字、sub は下の小さな行 */
  /** カットインを出している */
  get cutInShowing(): boolean {
    return !!this.cutEl && !this.cutEl.classList.contains("hidden");
  }

  cutIn(main: string, sub: string) {
    this.cutMain.textContent = tr(main);
    this.cutSub.textContent = tr(sub);
    const el = this.cutEl;
    el.classList.remove("hidden", "show");
    void el.offsetWidth;
    el.classList.add("show");
    clearTimeout(this.cutTimer);
    this.cutTimer = window.setTimeout(() => el.classList.add("hidden"), 1300);
  }

  /** 候補を押した時の番号（Game が取り出す） */
  chosen: number | null = null;
}

function fmtHour(hh: number) {
  const total = Math.floor(hh * 60 + 1e-6) % (24 * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
