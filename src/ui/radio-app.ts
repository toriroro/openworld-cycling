// ゲーム内ラジオの画面（App Store の草案 7.13）。
// - スマートフォンの「ラジオ」のアプリ: 今の局と曲（題名・歌い手・進み具合）、局の一覧（切と 3 局）、曲の間の知らせ
// - 車に乗っている間は、ペースの列の上にカーオーディオ（電源・局の表示・前後の局）を出す。どちらから替えても同じ局になる
// - ラジオを点けている間は、スマートフォンの見出しの下に今の曲の 1 行（畳んでいても出す）
// - 曲の間は話し手の声（radio-voice.ts）と同じ台詞を、今の 1 行に字幕で出す（「ゲン: 昔は……」）。声は局の札の並びの「声」で入・切（端末に覚える）
// - 雑学の局は、語っている間ずっと語り手と本の題を今の 1 行に出す（声を切っている時は段落を字幕で出す）
// 選んだ局は端末に覚える（次に遊ぶ時も同じ局から）。曲は radio.ts・radio-synth.ts。

import "./radio.css";
import type { SoundSystem } from "../audio/sound.ts";
import { type RadioInfo, type RadioSong, STATIONS, STATION_IDS, type StationId, breakNotice, nextStation, parseStation } from "../audio/radio.ts";
import { L, tr } from "../shared/i18n.ts";
import { platform } from "../platform/index.ts";
import type { OrderPhone } from "./order-phone.ts";

const KEY = "radio";
const KEY_VOICE = "radio-voice";
const KEY_VOLUME = "radio-volume";
/** 知らせを出しておく秒 */
const NOTICE_S = 5;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};
const name = (id: StationId) => L(STATIONS[id].name.ja, STATIONS[id].name.en);
// 局の札は短い名前（スマートフォンの幅に 3 局と「切る」「声」を 1 列で収める）。正式な名前は今の曲の札に出す
const SHORT: Record<StationId, { ja: string; en: string }> = {
  shiokaze: { ja: "しおかぜ", en: "Shiokaze" },
  trivia: { ja: "雑学", en: "Trivia" },
  news: { ja: "ニュース", en: "News" },
  chill: { ja: "まどろみ", en: "Madoromi" },
};
// ニュースの局の「曲」は読み上げの後ろの下地なので、コーナーの名前だけ出す。雑学の局（語りが中心）の曲は本と本の間の間奏
const songLine = (s: RadioSong) =>
  STATIONS[s.station].talkMain
    ? L("♪ 間奏", "♪ Interlude")
    : STATIONS[s.station].program === "news"
      ? L(s.title.ja, s.title.en)
      : L(`♪ ${s.title.ja} — ${s.artist.ja}`, `♪ ${s.title.en} — ${s.artist.en}`);
const mmss = (t: number) => {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export class RadioApp {
  /** 点けている局（null は切） */
  station: StationId | null = null;
  /** 電源を入れた時の局（最後に聞いた局） */
  private last: StationId = "trivia";
  private notice: { text: string; until: number } | null = null;
  /** 語りが中心の局（雑学）で、今語っている本の題（曲の行に出す） */
  private topic: { station: StationId; text: string } | null = null;
  private now: HTMLElement;
  private stationName: HTMLElement;
  private songTitle: HTMLElement;
  private bar: HTMLElement;
  private time: HTMLElement;
  private btns = new Map<StationId | "off", HTMLButtonElement>();
  private voiceBtn: HTMLButtonElement;
  /** 字幕を出す予定（局を替えたら取り消す） */
  private timers: ReturnType<typeof setTimeout>[] = [];
  private car: HTMLElement;
  private carPower: HTMLButtonElement;
  private carName: HTMLElement;
  private carText: HTMLElement;
  private shownAt = 0;
  /** 確認用: 出した知らせ（新しい順に 10 まで） */
  readonly notices: string[] = [];

  constructor(
    private phone: OrderPhone,
    hudRoot: HTMLElement,
    private sound: SoundSystem,
    private info: () => RadioInfo,
  ) {
    // スマートフォンのラジオのアプリ
    const p = phone.radioPane;
    // 今の局と曲（横の画面では高さが 80px ほどしか無いので、2 行と細い帯に詰める）
    const now = (this.now = el("div", "radio-now", "", p));
    const top = el("div", "radio-now-top", "", now);
    this.stationName = el("span", "radio-station", "", top);
    this.time = el("span", "radio-time", "", top);
    this.songTitle = el("div", "radio-song", "", now);
    const track = el("div", "radio-track", "", now);
    this.bar = el("div", "radio-bar", "", track);
    // 音量: 今の曲の札の右上の「音量」を押すと、札の上に音量の帯を出す（字幕の間も押せる）
    this.volume(now, "radio-vol");
    // 局は横 1 列の札（収まらなければ折り返す。横に送ると机の上のブラウザでは右の札を選べない）
    const list = el("div", "radio-list", "", p);
    for (const id of [...STATION_IDS, "off"] as const) {
      const b = el("button", `radio-pick pick-${id}`, "", list);
      b.type = "button";
      if (id === "off") el("span", "radio-pick-name", L("切る", "Off"), b);
      else {
        el("span", "radio-pick-name", L(SHORT[id].ja, SHORT[id].en), b);
        b.title = `${name(id)}: ${L(PROGRAM_JA[STATIONS[id].program], PROGRAM_EN[STATIONS[id].program])}`;
      }
      b.addEventListener("click", () => this.set(id === "off" ? null : id));
      this.btns.set(id, b);
    }
    // 話し手の声の入・切（切った時は、読むはずだった台詞を字幕で出す）
    this.voiceBtn = el("button", "radio-pick pick-voice", "", list);
    this.voiceBtn.type = "button";
    this.voiceBtn.addEventListener("click", () => {
      sound.setRadioVoice(!sound.radioVoice);
      void platform.storage.save(KEY_VOICE, sound.radioVoice ? "on" : "off");
      this.render();
    });
    void platform.storage.load(KEY_VOICE).then((v) => {
      if (v === "off") sound.setRadioVoice(false);
      this.render();
    });
    // 車のオーディオ（ペースの列の上。無ければ画面に直に置く）
    this.car = el("div", "car-radio hidden");
    this.carPower = el("button", "car-radio-btn car-radio-power", "", this.car);
    this.carPower.type = "button";
    this.carPower.setAttribute("aria-label", L("ラジオの電源", "Radio power"));
    this.carPower.addEventListener("click", () => this.set(this.station ? null : this.last));
    const prev = el("button", "car-radio-btn car-radio-prev", "◀", this.car);
    prev.type = "button";
    prev.setAttribute("aria-label", L("前の局", "Previous station"));
    prev.addEventListener("click", () => this.step(-1));
    const disp = el("div", "car-radio-display", "", this.car);
    this.carName = el("div", "car-radio-name", "", disp);
    this.carText = el("div", "car-radio-text", "", disp);
    const next = el("button", "car-radio-btn car-radio-next", "▶", this.car);
    next.type = "button";
    next.setAttribute("aria-label", L("次の局", "Next station"));
    next.addEventListener("click", () => this.step(1));
    // 車の音量（押すとオーディオの上に音量の帯）
    this.volume(this.car, "car-radio-vol");
    void platform.storage.load(KEY_VOLUME).then((v) => {
      const n = Number(v);
      if (v !== null && v !== undefined && Number.isFinite(n)) sound.setRadioVolume(n);
      this.syncVolume();
    });
    // 横はペースの列の上、縦は分岐の案内の下（縦でペースの列の上に置くと、ブレーキ・小地図と重なる）
    const pace = hudRoot.querySelector(".pace-bar");
    const portrait = matchMedia("(orientation: portrait)");
    const place = () => {
      const top = portrait.matches || !pace;
      this.car.classList.toggle("car-radio-top", top);
      if (top) hudRoot.appendChild(this.car);
      else pace.prepend(this.car);
    };
    place();
    portrait.addEventListener("change", place);

    sound.onRadioSong = (s) => this.say(songLine(s));
    sound.onRadioBreak = (id) => {
      const n = breakNotice(id, this.info(), tr);
      this.say(L(n.ja, n.en));
    };
    sound.radioInfo = () => this.info();
    // 確認用（URL に radiojump を付けた時だけ）: J で次の曲の間、K で次のトークの 5 秒前へ飛ぶ。耳で聞いて確かめるため
    if (new URLSearchParams(location.search).has("radiojump")) {
      addEventListener("keydown", (e) => {
        if (e.repeat || !this.station || (e.code !== "KeyJ" && e.code !== "KeyK")) return;
        const s = sound.radioJump(e.code === "KeyK");
        this.say(L(`${Math.round(s)} 秒先へ（${e.code === "KeyK" ? "トーク" : "曲の間"}の 5 秒前）`, `Skipped ${Math.round(s)} s`), 3);
      });
    }
    sound.onRadioCues = (id, cues, names) => {
      this.clearTimers();
      // 雑学の本: 語り始めから語り終えるまで、語り手と題を出しておく（題は日本語だけなので、英語の画面は語り手の名前だけ）
      const first = cues[0];
      if (first?.topic) {
        const last = cues[cues.length - 1];
        const who = names?.[first.speaker];
        const text = who ? L(`${who.ja}「${first.topic}」`, `${who.en} — Trivia`) : L(`雑学「${first.topic}」`, "Trivia");
        // 語りが中心の局（雑学）は、曲の行に今の本の題を出しておく（間奏まで）
        this.topic = { station: id, text: L(`「${first.topic}」`, "Trivia") };
        this.timers.push(setTimeout(() => this.station === id && this.say(text, last.at + last.dur - first.at + 0.4), first.at * 1000));
      }
      for (const c of cues) {
        const who = names?.[c.speaker];
        const line = L(c.text.ja, c.text.en);
        // 声の無い行（景況の業者の動き）は読む人の名前を付けない
        const text = who && c.key ? `${L(who.ja, who.en)}: ${line}` : line;
        // 声で読んだ台詞は字幕に出さない（ユーザーの指定）。出すのは声の無い行（景況の業者の動き）と、声を切っている時だけ
        this.timers.push(setTimeout(() => this.station === id && (!c.key || !this.sound.radioVoice) && this.say(text, c.dur + 0.4), c.at * 1000));
      }
    };
    void platform.storage.load(KEY).then((v) => {
      const id = parseStation(v);
      if (id) this.set(id, false);
      else this.render();
    });
    this.render();
  }

  /** 局を替える（null で切る） */
  set(id: StationId | null, remember = true) {
    if (id) this.last = id;
    this.station = id;
    this.notice = null;
    this.clearTimers();
    // ボタンを押した時は音を始める（ブラウザの自動再生の制限。音が始まる前でも局は覚える）
    if (remember) void this.sound.start();
    this.sound.setRadio(id);
    if (remember) void platform.storage.save(KEY, id ?? "off");
    this.render();
  }

  /** 前後の局へ（切を挟んで回る） */
  private step(dir: 1 | -1) {
    let id = nextStation(this.station, dir);
    // 車の ◀ ▶ は局の間だけを回る（切は電源で）
    if (!id) id = nextStation(id, dir);
    this.set(id);
  }

  private sliders: HTMLInputElement[] = [];

  /** 音量の札と帯（押すと帯を出し、4 秒触らなければ閉じる） */
  private volume(parent: HTMLElement, cls: string) {
    const wrap = el("div", `radio-vol-wrap ${cls}`, "", parent);
    const btn = el("button", "radio-vol-btn", L("音量", "Vol"), wrap);
    btn.type = "button";
    btn.setAttribute("aria-label", L("ラジオの音量", "Radio volume"));
    const pop = el("div", "radio-vol-pop hidden", "", wrap);
    el("span", "radio-vol-label", L("小", "Low"), pop);
    const s = el("input", "radio-vol-range", "", pop);
    s.type = "range";
    s.min = "0";
    s.max = "10";
    s.step = "1";
    s.setAttribute("aria-label", L("ラジオの音量", "Radio volume"));
    el("span", "radio-vol-label", L("大", "High"), pop);
    this.sliders.push(s);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const keep = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => pop.classList.add("hidden"), 4000);
    };
    btn.addEventListener("click", () => {
      pop.classList.toggle("hidden");
      this.syncVolume();
      keep();
    });
    s.addEventListener("input", () => {
      this.sound.setRadioVolume(Number(s.value) / 10);
      this.syncVolume();
      keep();
    });
    s.addEventListener("change", () => void platform.storage.save(KEY_VOLUME, String(this.sound.radioVolume)));
  }

  private syncVolume() {
    const v = String(Math.round(this.sound.radioVolume * 10));
    for (const s of this.sliders) if (s.value !== v) s.value = v;
  }

  private clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  private say(text: string, secs = NOTICE_S) {
    this.notice = { text, until: performance.now() + secs * 1000 };
    this.notices.unshift(text);
    this.notices.length = Math.min(this.notices.length, 10);
    this.render();
  }

  /** 毎フレーム呼ぶ（中では 4 回/秒だけ描き直す）。driving は車に乗っていてペースの列が見えている */
  update(driving: boolean) {
    this.car.classList.toggle("hidden", !driving);
    const t = performance.now();
    if (t - this.shownAt < 250) return;
    this.shownAt = t;
    this.render();
  }

  private render() {
    const id = this.station;
    const np = this.sound.radioNow();
    const live = this.notice && performance.now() < this.notice.until ? this.notice.text : null;
    if (!live) this.notice = null;
    const song = np && !np.gap ? songLine(np.song) : null;
    // 曲の間の表示: 語りが中心の局（雑学）は「曲の間」と出さず、今の本の題（まだ無ければ空）
    const between = id && STATIONS[id].talkMain ? (this.topic?.station === id ? this.topic.text : "") : L("曲の間", "Between songs");
    // スマートフォンのアプリ
    set(this.stationName, id ? name(id) : L("ラジオは切っている", "Radio off"));
    // 切っている時は局の名前の行だけにする（説明の文は見切れて要らなかった。2026-12-02 ユーザーの指定）
    set(this.songTitle, id ? (song ?? between) : "");
    const share = np && !np.gap ? Math.min(1, np.t / np.song.dur) : 0;
    this.bar.style.transform = `scaleX(${share})`;
    set(this.time, np && !np.gap ? `${mmss(np.t)} / ${mmss(np.song.dur)}` : "");
    // 曲の間の知らせは、曲の行に出す
    this.songTitle.classList.toggle("notice", !!live && !!id && live !== song);
    // 字幕・知らせを 2 行で出す間は、局の名前の行と進み具合の帯を隠す（横の画面は高さが無いので、局の札を隠さないため）
    this.now.classList.toggle("talking", !!live && !!id && live !== song);
    if (live && id) set(this.songTitle, live);
    for (const [k, b] of this.btns) b.classList.toggle("selected", (k === "off" && !id) || k === id);
    const voice = this.sound.radioVoice;
    this.voiceBtn.classList.toggle("selected", voice);
    set(this.voiceBtn, voice ? L("声 入", "Voice on") : L("声 切", "Voice off"));
    // 見出しの下の 1 行
    this.phone.setTicker(id ? (live ?? [name(id), song ?? between].filter(Boolean).join("　")) : null);
    // 車のオーディオ
    this.car.classList.toggle("on", !!id);
    set(this.carPower, id ? L("切", "Off") : L("入", "On"));
    set(this.carName, id ? name(id) : L("ラジオ 切", "Radio off"));
    set(this.carText, id ? (live ?? song ?? "") : "");
  }
}

const PROGRAM_JA = { letters: "曲とお便り", news: "島のニュース・天気・景況", chill: "落ち着いた曲だけ", trivia: "曲と雑学" } as const;
const PROGRAM_EN = { letters: "Music and letters", news: "Island news, weather, business", chill: "Calm music only", trivia: "Music and trivia" } as const;

function set(e: HTMLElement, text: string) {
  if (e.textContent !== text) e.textContent = text;
}
