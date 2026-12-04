// 音（モック仕様 7.5、概要仕様 9.5 の 7）。音はすべてこのモジュールを通す（WebAudio だけ。audio/video 要素は使わない）。
// - 風: 速さで大きく、高い音へ（downhill-3D の src/render/audio.ts の WindAudio を移した）
// - 路面: 舗装はタイヤの低いうなり（低域だけ残した雑音）、未舗装は砂利を踏む音（まばらなはじける音の高域を落としたもの）
// - 2026-11-13: 大きく雑音のように聞こえたので、どれも控えめにした（風は 1/8、路面は低域だけ）
// - 出口は 1 つ（主音量・消音）。音の系統ごとにバスを持ち、後から BGM の系統を足せるようにする
// - 最初の操作で再生を始める（ブラウザの自動再生の制限）
// - 2026-11-14: 近くを通る車の音（低めの雑音の大きさと高さを、近さと速さで変える）
// - 2026-11-30: BGM（music.ts）と効果音（受注・受け取り・届けた・お金・段・チェックポイント・衝突・ボタン。App Store の草案 3.3・3.4）。
//   系統（BGM・効果音・環境音）ごとに音量を持つ（設定で別々に変える）
// - 2026-12-01: ゲーム内ラジオ（radio-synth.ts。App Store の草案 7.13）。点けている間は BGM を止め、ラジオを BGM の系統に流す（音量は BGM の音量）。
//   環境音・効果音は重ねる。ほかのアプリの音楽が流れている時は、BGM の系統ごと消える
//   曲の間には話し手の声（radio-voice.ts。前もって作った音声。声の草案）を流し、その間は曲の間の下地を小さくする
// - 2026-11-30: 雨の音（さあっという雑音と、粒の当たるまばらな音）。降る量で大きさを変える。雪は音を足さない
// - 2026-12-02（ユーザーの指定）: ラジオを切っている時の BGM をやめ、環境音だけにする（music.ts は鳴らさない）。環境音を足す:
//   雑踏（近くを歩く人の多さで大きさを変える、ざわめき）、歩行者信号の誘導音（近くの信号の歩行者の灯が青の間。カッコー。ピヨは 2026-12-03 に無くした）、
//   小鳥のさえずり（昼の、雨でない静かな所でまばらに）
// - 2026-12-03（ユーザーの指定）: 雑踏のざわめきを無くす（耳障りなため）。人の多さは小鳥を控えるのにだけ使う
// - 2026-12-03（ユーザーの指定「無音すぎて臨場感が弱い」）: 控えめな走行音。前の路面のうなり（110Hz より下）はスマホのスピーカーでは
//   ほぼ聞こえないので、中域のタイヤの音（自転車）と、ロードノイズとエンジンのこもった音（自分の車）を足す
// - 2026-12-02（ユーザーの指定）: ホームの BGM（home-music.ts。外部の曲）。ホームにいる間だけ、ほかの系統とは別に主音量の出口へ流す

import { HomeMusic } from "./home-music.ts";
import { Music, type MusicState, weatherTone } from "./music.ts";
import { type RadioBreak, RadioPlayer } from "./radio-synth.ts";
import { RadioVoice } from "./radio-voice.ts";
import type { RadioScript, VoiceCue } from "./radio-script.ts";
import { type RadioInfo, type RadioSong, type StationId, radioJumpTo } from "./radio.ts";
import { platform } from "../platform/index.ts";

/** 歩行者信号の誘導音が聞こえる距離 (m)。前は 40（2026-12-04） */
export const PED_SIGNAL_RANGE = 55;

export type Surface = "paved" | "gravel";

/** ラジオの音量の既定（小さめ。ユーザー 2026-12-01「基本は小さ目でよい」） */
export const RADIO_VOLUME = 0.5;

export type SoundName = "yose" | "order" | "pickup" | "deliver" | "deliver-fast" | "deliver-late" | "coin" | "stage" | "checkpoint" | "hit" | "tap" | "theme";

/** 系統ごとの音量（0〜1） */
export interface BusVolumes {
  bgm: number;
  sfx: number;
  env: number;
}

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export interface SoundState {
  /** 速さ (m/s) */
  speed: number;
  surface: Surface;
  /** 走っている（止まっている・立ち寄り中・一時停止中は false） */
  riding: boolean;
  /** 近くを通る車の音の大きさ 0〜1 */
  traffic?: number;
  /** 雨の量 0〜1 */
  rain?: number;
  /** 自分の乗り物（車は走行音を車の物に替える） */
  vehicle?: "bike" | "car";
  /** 歩行者の灯が青の、いちばん近い信号（誘導音）。無ければ null */
  /** muffled: 車の中で聞く（小さく、こもった音） */
  pedSignal?: { kind: "kakko"; dist: number; muffled?: boolean } | null;
  /** 小鳥のさえずりの多さ 0〜1 */
  birds?: number;
}

/** 雑音の素材（ブラウン雑音に近い、ゆっくり変わる雑音） */
function noiseBuffer(ctx: AudioContext, seconds: number, smooth: number, gain: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 0;
  for (let i = 0; i < d.length; i++) {
    s = smooth * s + (1 - smooth) * (Math.random() * 2 - 1);
    d[i] = s * gain;
  }
  return buf;
}

/** 砂利: まばらな短いはじける音を並べた素材 */
function gravelBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let t = 0;
  while (t < d.length) {
    t += Math.floor(sr * (0.004 + Math.random() * 0.02));
    const len = Math.floor(sr * (0.002 + Math.random() * 0.006));
    const amp = 0.3 + Math.random() * 0.7;
    for (let k = 0; k < len && t + k < d.length; k++) d[t + k] += (Math.random() * 2 - 1) * amp * (1 - k / len);
  }
  return buf;
}

export class SoundSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  /** 系統ごとの出口（env・sfx・bgm） */
  private buses = new Map<string, GainNode>();
  private rainHiss: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private rainPatter: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private paved: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private gravel: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private cars: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  /** 自転車のタイヤが路面を転がる音（中域） */
  private tire: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  /** 自分の車のロードノイズ（こもった中低域） */
  private carRoad: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  /** 自分の車のエンジン（のこぎり波を低域だけ残す） */
  private engine: { osc: OscillatorNode; gain: GainNode } | null = null;
  /** 誘導音・さえずりを次に鳴らす時刻（AudioContext の秒） */
  private pedNext = 0;
  private pedKind: "kakko" | null = null;
  private birdNext = 0;
  private wave = new Float32Array(512);
  /** 効果音の素材（短い雑音） */
  private burst: AudioBuffer | null = null;
  /** 確認用: 最近鳴らした効果音 */
  readonly played: string[] = [];
  private volume = 0.3;
  private muted = false;
  private busVol: BusVolumes = { bgm: 0.6, sfx: 1, env: 1 };
  /** ボタンの音（設定で消せる） */
  clicks = true;
  private music: Music | null = null;
  private home: HomeMusic | null = null;
  private radio: RadioPlayer | null = null;
  private voice: RadioVoice | null = null;
  /** ラジオの声を流す（設定。音が始まる前に決めてよい） */
  private voiceOn = true;
  /** ラジオの音量（BGM の音量に掛ける。0〜1。既定は小さめ） */
  private radioVol = RADIO_VOLUME;
  private radioBus: GainNode | null = null;
  /** 点けているラジオの局（null は切。BGM を流す） */
  private station: StationId | null = null;
  /** ラジオの曲が始まった・曲の間に入った（画面の知らせに使う） */
  onRadioSong: (s: RadioSong) => void = () => {};
  onRadioBreak: (station: StationId) => void = () => {};
  /** 曲の間の台詞を選ぶ材料（src/game.ts の世界の様子） */
  radioInfo: () => RadioInfo | null = () => null;
  /** 曲の間の台詞（字幕に使う。at は曲の間の始まりからの秒。声を切っていても呼ぶ） */
  onRadioCues: (station: StationId, cues: VoiceCue[], names?: RadioScript["names"][StationId]) => void = () => {};
  /** ほかのアプリの音楽が流れている（BGM を消す。App Store の草案 3.4） */
  private otherAudio = platform.otherAudio.playing;
  private musicState: MusicState = { scene: "home", urgent: false, night: false, dim: false };
  /** 使えない環境（AudioContext がない・作れない） */
  failed = false;

  constructor() {
    // 最初の操作で始める
    const kick = () => this.start();
    addEventListener("pointerdown", kick, { passive: true });
    addEventListener("keydown", kick);
    platform.otherAudio.onChange((p) => {
      this.otherAudio = p;
      // 消す時は 1 秒ほど、戻す時は 2 秒ほどかけて
      this.applyBuses(p ? 0.3 : 0.6);
      this.home?.setMuted(p);
    });
    // ボタンを押した時の小さい音（画面のどのボタンでも。設定で消せる）
    addEventListener(
      "pointerdown",
      (e) => {
        const el = e.target as Element | null;
        if (this.clicks && el?.closest?.("button, select, summary, .btn")) this.play("tap");
      },
      { passive: true, capture: true },
    );
  }

  /** 再生を始める（2 回目以降は止まっていれば再開するだけ）。鳴らせる状態になったら解決する */
  start(): Promise<void> {
    if (this.failed) return Promise.resolve();
    try {
      if (!this.ctx) {
        platform.prepareAudio();
        this.build();
      }
      return this.ctx!.resume().catch(() => undefined);
    } catch {
      this.failed = true;
      return Promise.resolve();
    }
  }

  private build() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.master = ctx.createGain();
    this.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    this.applyVolume();
    const env = ctx.createGain();
    env.connect(this.master);
    this.buses.set("env", env);
    // 効果音（一度だけ鳴る音。配達の草案 39 章）
    const sfx = ctx.createGain();
    sfx.connect(this.master);
    this.buses.set("sfx", sfx);
    // BGM（music.ts）。ほかの系統より小さめに混ぜる
    const bgm = ctx.createGain();
    bgm.connect(this.master);
    this.buses.set("bgm", bgm);
    // BGM はやめた（2026-12-02 ユーザーの指定）。曲の仕組みは残すが鳴らさない（out の大きさも 0）
    this.music = new Music(ctx);
    this.music.out.gain.value = 0;
    this.music.out.connect(bgm);
    this.music.set(this.musicState);
    // ホームの BGM（ラジオ・環境音の系統とは別。主音量の出口へ直に）
    this.home = new HomeMusic(ctx);
    this.home.out.connect(this.master);
    this.home.setMuted(this.otherAudio);
    this.home.set(this.musicState.scene === "home");
    this.radio = new RadioPlayer(ctx);
    // ラジオ（曲と声）は自分の音量を通してから BGM の系統へ
    this.radioBus = ctx.createGain();
    this.radioBus.gain.value = this.radioVol;
    this.radioBus.connect(bgm);
    this.radio.out.connect(this.radioBus);
    this.radio.onSong = (s) => this.onRadioSong(s);
    this.voice = new RadioVoice(ctx);
    this.voice.enabled = this.voiceOn;
    this.voice.info = () => this.radioInfo();
    this.voice.out.connect(this.radioBus);
    this.radio.onBreak = (id, b) => {
      this.onRadioBreak(id);
      this.radioBreak(id, b);
    };
    this.radio.setTone(weatherTone(this.musicState).cut, true);
    this.applyRadio();
    this.applyBuses();
    this.burst = noiseBuffer(ctx, 0.4, 0.3, 1.5);
    const loop =(buf: AudioBuffer, type: BiquadFilterType, freq: number, q = 0.7) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(env);
      src.start();
      return { gain, filter };
    };
    // 走行中の風切り音は鳴らさない（2026-12-03 ユーザーの指定「風切り音は消してもいいかも」。前は速いほど大きくなる低めの雑音）
    this.paved = loop(noiseBuffer(ctx, 2, 0.9, 2), "lowpass", 110, 0.5);
    this.gravel = loop(gravelBuffer(ctx, 2), "lowpass", 1400, 0.5);
    // 車: タイヤと風を切る音（低めの雑音）。近く・速いほど大きく高く
    this.cars = loop(noiseBuffer(ctx, 3, 0.8, 2), "lowpass", 500, 0.6);
    // 雨: さあっという音（中高域の雑音）と、粒の当たる音（まばらなはじける音の高域）
    this.rainHiss = loop(noiseBuffer(ctx, 3, 0.35, 1.2), "bandpass", 1800, 0.4);
    this.rainPatter = loop(gravelBuffer(ctx, 3), "highpass", 2500, 0.5);
    // 走行音（控えめ）: 自転車のタイヤは中域の細い雑音、車はこもったロードノイズとエンジン
    this.tire = loop(noiseBuffer(ctx, 2.5, 0.5, 1.5), "bandpass", 420, 0.9);
    this.carRoad = loop(noiseBuffer(ctx, 3, 0.75, 2), "lowpass", 380, 0.6);
    {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 38;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 320;
      lp.Q.value = 0.5;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(env);
      osc.start();
      this.engine = { osc, gain };
    }
  }

  setVolume(volume: number, muted: boolean) {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    this.applyVolume();
  }

  /** 系統ごとの音量（BGM・効果音・環境音） */
  setBuses(v: BusVolumes) {
    this.busVol = { bgm: clamp01(v.bgm), sfx: clamp01(v.sfx), env: clamp01(v.env) };
    this.applyBuses();
  }

  private applyBuses(bgmTc = 0.05) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // ほかのアプリの音楽が流れている間は BGM だけ 1 秒ほどで消す（環境音と効果音は重ねる）
    this.buses.get("bgm")?.gain.setTargetAtTime(this.otherAudio ? 0 : this.busVol.bgm * 0.55, t, bgmTc);
    this.buses.get("sfx")?.gain.setTargetAtTime(this.busVol.sfx, t, 0.05);
    // ホームにいる間は、走っている時の音（ラジオ・環境音）を止める（2026-12-03 のユーザーの指定。ホームの曲と押した音は鳴らす）
    const home = this.musicState.scene === "home";
    this.buses.get("env")?.gain.setTargetAtTime(home ? 0 : this.busVol.env, t, home ? 0.08 : 0.3);
    this.radioBus?.gain.setTargetAtTime(home ? 0 : this.radioVol, t, home ? 0.08 : 0.3);
  }

  /** ホームの曲を鳴らせるか（start の後に呼ぶ。曲のファイルが無ければ false） */
  homeMusicReady(): Promise<boolean> {
    return this.home ? this.home.ready() : Promise.resolve(false);
  }

  /** BGM の場面（毎フレーム呼んでよい。変わった時だけ効く） */
  setMusic(s: MusicState) {
    const prev = this.musicState;
    this.musicState = s;
    this.music?.set(s);
    this.home?.set(s.scene === "home");
    if ((prev.scene === "home") !== (s.scene === "home")) {
      this.applyBuses();
      // ホームでは話し手の声を止める（戻ったら次の曲の間から）
      if (s.scene === "home") this.voice?.stop();
    }
    if (this.radio && (prev.night !== s.night || prev.dim !== s.dim || (prev.rain ?? 0) !== (s.rain ?? 0) || (prev.snow ?? 0) !== (s.snow ?? 0))) this.radio.setTone(weatherTone(s).cut);
  }

  /** ラジオの局を替える（null で切って BGM に戻す。音が始まる前に呼んでもよい） */
  setRadio(id: StationId | null) {
    if (id === this.station) return;
    this.station = id;
    this.applyRadio();
  }

  /** 確認用: 今の局の次の曲の間（long なら長い曲の間）の 5 秒前へ飛ぶ。飛んだ秒を返す */
  radioJump(long: boolean): number {
    if (!this.station || !this.radio) return 0;
    const s = radioJumpTo(this.station, long);
    this.voice?.stop();
    this.radio.resync();
    // 雑学の局は飛んだ先の本を読み直す
    void this.voice?.prepare(this.station);
    return s;
  }

  /** ラジオの音量（0〜1。BGM の音量に掛ける） */
  setRadioVolume(v: number) {
    this.radioVol = clamp01(v);
    if (this.ctx && this.radioBus) this.radioBus.gain.setTargetAtTime(this.musicState.scene === "home" ? 0 : this.radioVol, this.ctx.currentTime, 0.05);
  }

  get radioVolume(): number {
    return this.radioVol;
  }

  /** ラジオの声の入・切 */
  setRadioVoice(on: boolean) {
    this.voiceOn = on;
    this.voice?.setEnabled(on, this.station);
    if (!on) this.radio?.duck(false);
  }

  get radioVoice(): boolean {
    return this.voiceOn;
  }

  /** 声のクレジット（目録を読むまでは空） */
  get radioCredits(): string[] {
    return this.voice?.credits ?? [];
  }

  /** 曲の間: 台詞を選んで声を置き、声の間は下地を小さくする */
  private radioBreak(id: StationId, b: RadioBreak) {
    const info = this.radioInfo();
    if (!this.voice || !this.radio || !info) return;
    const cues = this.voice.onBreak(id, b, info);
    if (cues.length && this.voiceOn) {
      this.radio.duck(true, b.at + cues[0].at - 0.2);
      const last = cues[cues.length - 1];
      this.radio.duck(false, b.at + last.at + last.dur + 0.1);
    }
    // 曲の間の途中から始めた時（語りが中心の雑学の局を語りの途中で点けた時）: 過ぎた台詞は声も飛ばすので、字幕からも除き、時を今からに直す
    const late = this.ctx ? this.ctx.currentTime - b.at : 0;
    const shown = late > 0.05 ? cues.filter((c) => c.at >= late).map((c) => ({ ...c, at: c.at - late })) : cues;
    this.onRadioCues(id, shown, this.voice.script?.names[id]);
  }

  get radioStation(): StationId | null {
    return this.station;
  }

  /** 今流れているラジオの曲（切・音が始まる前は null） */
  radioNow() {
    return this.radio?.nowPlaying() ?? null;
  }

  /** ラジオを点ける・切る。切っている間は環境音だけ（BGM は鳴らさない。2026-12-02 ユーザーの指定） */
  private applyRadio() {
    if (!this.ctx || !this.music || !this.radio) return;
    this.music.stop();
    this.voice?.stop();
    if (this.station) {
      this.radio.tune(this.station);
      void this.voice?.prepare(this.station);
    } else this.radio.tune(null);
  }

  /**
   * 歩行者信号の誘導音: 青の間、カッコー（高い音と低い音）を繰り返す（ピヨは 2026-12-03 のユーザーの指定で無くした）。
   * 遠いほど小さく（12m で半分ほど、40m より先は鳴らさない）
   */
  private pedTick(now: number, sig: { kind: "kakko"; dist: number; muffled?: boolean } | null) {
    if (!sig || sig.dist > PED_SIGNAL_RANGE) {
      this.pedKind = null;
      return;
    }
    // 替わった・鳴り始めは少し待ってから
    if (sig.kind !== this.pedKind) {
      this.pedKind = sig.kind;
      this.pedNext = Math.max(this.pedNext, now + 0.3);
    }
    if (now < this.pedNext - 0.1) return;
    const at = Math.max(now + 0.02, this.pedNext);
    // 車の中は窓越しに小さく、高い音を少し下げてこもらせる（2026-12-04）
    const vol = (0.07 / (1 + (sig.dist / 12) ** 2)) * (sig.muffled ? 0.45 : 1);
    const f = sig.muffled ? 0.92 : 1;
    this.beepTone(at, 1050 * f, 0.13, vol);
    this.beepTone(at + 0.2, 830 * f, 0.32, vol);
    this.pedNext = at + 1.5;
  }

  /** 小鳥のさえずり: 数秒おきに、高い短い鳴き声を 2〜5 回続ける */
  private birdTick(now: number, k: number) {
    if (k <= 0.02 || now < this.birdNext) return;
    const at = now + 0.05;
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 3200 + Math.random() * 1600;
    const vol = 0.02 * k * (0.5 + Math.random() * 0.5);
    for (let i = 0; i < n; i++) {
      const f = base * (0.9 + Math.random() * 0.2);
      this.chirp(at + i * (0.09 + Math.random() * 0.06), f * 0.85, f * 1.15, f * 0.9, 0.06, vol);
    }
    this.birdNext = at + (2.5 + Math.random() * 6) / Math.max(0.3, k);
  }

  /** 短い鳴き声: f0 から f1 へ上がって f2 へ下がる正弦波 */
  private chirp(at: number, f0: number, f1: number, f2: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const env = this.buses.get("env");
    if (!ctx || !env) return;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(f0, at);
    o.frequency.linearRampToValueAtTime(f1, at + dur * 0.45);
    o.frequency.linearRampToValueAtTime(f2, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.01);
    g.gain.setValueAtTime(vol, at + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, at + dur);
    o.connect(g);
    g.connect(env);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  /** 澄んだ短い音（正弦波に弱い 2 倍音を足す） */
  private beepTone(at: number, f: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const env = this.buses.get("env");
    if (!ctx || !env) return;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.012);
    g.gain.setTargetAtTime(0, at + dur * 0.6, dur * 0.25);
    g.connect(env);
    for (const [mul, a] of [
      [1, 1],
      [2, 0.25],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f * mul;
      const og = ctx.createGain();
      og.gain.value = a;
      o.connect(og);
      og.connect(g);
      o.start(at);
      o.stop(at + dur + 0.3);
    }
  }

  private applyVolume() {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  /** 毎フレーム呼ぶ */
  update(s: SoundState) {
    const ctx = this.ctx;
    if (!ctx || !this.paved || !this.gravel) return;
    const now = ctx.currentTime;
    const v = s.riding ? s.speed : 0;
    const tc = s.riding ? 0.2 : 0.05;
    // 路面（2026-12-03 ユーザーの指定「走行音のノイズが大きくて不快」で前の 約 4〜5 割に）
    const roll = Math.min(1, v / 12);
    const onPaved = s.surface === "paved";
    this.paved.gain.gain.setTargetAtTime(onPaved && s.vehicle !== "car" ? 0.011 * roll : 0, now, tc);
    this.paved.filter.frequency.setTargetAtTime(80 + v * 4, now, 0.3);
    this.gravel.gain.gain.setTargetAtTime(onPaved ? 0 : (s.vehicle === "car" ? 0.02 : 0.013) * Math.min(1, v / 6), now, tc);
    this.gravel.filter.frequency.setTargetAtTime(1000 + v * 30, now, 0.3);
    // 走行音（2026-12-03）。自転車は 15km/h で約 6 割、30km/h で満ちる。車はアイドリングでもエンジンを小さく鳴らす
    const inCar = s.vehicle === "car";
    if (this.tire) {
      const k = inCar ? 0 : Math.min(1, v / 8.5);
      this.tire.gain.gain.setTargetAtTime(onPaved ? 0.016 * k : 0.006 * k, now, tc);
      this.tire.filter.frequency.setTargetAtTime(300 + v * 18, now, 0.3);
    }
    if (this.carRoad && this.engine) {
      const k = inCar ? Math.min(1, v / 16) : 0;
      this.carRoad.gain.gain.setTargetAtTime(0.03 * k, now, tc);
      this.carRoad.filter.frequency.setTargetAtTime(240 + v * 9, now, 0.3);
      const idle = inCar && s.riding ? 1 : 0;
      this.engine.gain.gain.setTargetAtTime(idle * (0.006 + 0.008 * k), now, 0.25);
      // 段を変えたように、回転を速さの中で上げ下げする（4 段）
      const gearV = v - Math.floor(v / 7) * 7;
      this.engine.osc.frequency.setTargetAtTime(32 + gearV * 7 + Math.min(v, 28) * 0.6, now, 0.25);
    }
    if (this.cars) {
      const k = Math.max(0, Math.min(1, s.traffic ?? 0));
      this.cars.gain.gain.setTargetAtTime(0.05 * k, now, 0.15);
      this.cars.filter.frequency.setTargetAtTime(300 + 700 * k, now, 0.2);
    }
    if (this.rainHiss && this.rainPatter) {
      const r = Math.max(0, Math.min(1, s.rain ?? 0));
      this.rainHiss.gain.gain.setTargetAtTime(0.045 * r, now, 0.5);
      this.rainPatter.gain.gain.setTargetAtTime(0.03 * r, now, 0.5);
    }
    this.pedTick(now, s.pedSignal ?? null);
    this.birdTick(now, clamp01(s.birds ?? 0));
  }

  /**
   * 効果音を 1 回鳴らす（配達の草案 39 章）。
   * yose: 「横」が当たった。低く短いぶつかる音（下がっていく低音と、こもった雑音）と、少し遅れてブレーキのきしみ
   */
  play(name: SoundName) {
    const ctx = this.ctx;
    const bus = this.buses.get("sfx");
    if (!ctx || !bus || !this.burst || ctx.state !== "running") return;
    const t0 = ctx.currentTime + 0.005;
    if (name !== "yose") this.chime(name, t0, bus);
    else {
      // ぶつかる低音: 150Hz → 55Hz を 0.14 秒
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(150, t0);
      osc.frequency.exponentialRampToValueAtTime(55, t0 + 0.14);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t0);
      og.gain.exponentialRampToValueAtTime(0.5, t0 + 0.008);
      og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      osc.connect(og).connect(bus);
      osc.start(t0);
      osc.stop(t0 + 0.2);
      // こもった雑音（肩と鞄が当たる音）
      const n = ctx.createBufferSource();
      n.buffer = this.burst;
      const nf = ctx.createBiquadFilter();
      nf.type = "lowpass";
      nf.frequency.value = 900;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.35, t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
      n.connect(nf).connect(ng).connect(bus);
      n.start(t0);
      n.stop(t0 + 0.12);
      // ブレーキのきしみ（狭い帯の雑音）
      const s = ctx.createBufferSource();
      s.buffer = this.burst;
      const sf = ctx.createBiquadFilter();
      sf.type = "bandpass";
      sf.frequency.setValueAtTime(2900, t0 + 0.06);
      sf.frequency.linearRampToValueAtTime(2500, t0 + 0.32);
      sf.Q.value = 18;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t0 + 0.06);
      sg.gain.exponentialRampToValueAtTime(0.5, t0 + 0.09);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
      s.connect(sf).connect(sg).connect(bus);
      s.start(t0 + 0.06);
      s.stop(t0 + 0.36);
    }
    this.played.push(name);
    if (this.played.length > 8) this.played.shift();
  }

  /** 鐘の音（基音に少し高い倍音を重ねる） */
  private bell(midi: number, t: number, peak: number, len: number, bus: AudioNode, type: OscillatorType = "sine") {
    const ctx = this.ctx!;
    for (const [mul, k] of [
      [1, 1],
      [2.01, 0.35],
      [3.02, 0.12],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = midiHz(midi) * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak * k, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len / mul);
      o.connect(g).connect(bus);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  }

  private thump(t: number, from: number, to: number, peak: number, bus: AudioNode) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 0.22);
  }

  private noiseHit(t: number, freq: number, peak: number, len: number, bus: AudioNode) {
    const ctx = this.ctx!;
    const n = ctx.createBufferSource();
    n.buffer = this.burst;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(f).connect(g).connect(bus);
    n.start(t);
    n.stop(t + len + 0.02);
  }

  /** yose 以外の効果音。音は BGM と同じ調（ニ長調）に合わせる */
  private chime(name: Exclude<SoundName, "yose">, t: number, bus: AudioNode) {
    switch (name) {
      case "tap":
        this.bell(93, t, 0.035, 0.05, bus);
        break;
      case "order":
        // 受注: 上がる 2 音
        this.bell(81, t, 0.16, 0.5, bus);
        this.bell(86, t + 0.09, 0.16, 0.7, bus);
        break;
      case "pickup":
        // 受け取った: 軽く置く音と 1 音
        this.noiseHit(t, 600, 0.12, 0.06, bus);
        this.bell(78, t + 0.02, 0.15, 0.45, bus);
        break;
      case "deliver":
      case "deliver-fast":
        // 届けた: 和音を上がる。早い時は 1 音高くまで
        [74, 78, 81, 86, ...(name === "deliver-fast" ? [90] : [])].forEach((m, i) => this.bell(m, t + i * 0.07, 0.13, 0.9, bus));
        this.coins(t + 0.3, name === "deliver-fast" ? 5 : 3, bus);
        break;
      case "deliver-late":
        // 遅れて届けた: 下がる 3 音（小さめ）
        [74, 71, 69].forEach((m, i) => this.bell(m, t + i * 0.11, 0.1, 0.7, bus));
        this.coins(t + 0.36, 2, bus);
        break;
      case "coin":
        // 支払い（店・自販機・買い物）
        this.coins(t, 2, bus);
        break;
      case "stage":
        // 段が済んだ・地区が開いた: 短いファンファーレ
        [74, 78, 81].forEach((m, i) => this.bell(m, t + i * 0.1, 0.12, 0.5, bus, "triangle"));
        for (const m of [74, 78, 81, 86]) this.bell(m, t + 0.32, 0.08, 1.4, bus, "triangle");
        break;
      case "checkpoint":
        // チェックポイント: 鐘 2 つ
        this.bell(81, t, 0.17, 1.2, bus);
        this.bell(88, t + 0.16, 0.13, 1.4, bus);
        break;
      case "hit":
        // 車との衝突: ぶつかる低い音と、こもった雑音
        this.thump(t, 140, 50, 0.55, bus);
        this.noiseHit(t, 1100, 0.4, 0.12, bus);
        break;
      case "theme":
        // 題の画面: 短い主題（BGM の旋律の頭）
        [74, 76, 78, 81].forEach((m, i) => this.bell(m, t + i * 0.12, 0.12, 0.6, bus, "triangle"));
        for (const m of [62, 66, 69, 74]) this.bell(m, t + 0.5, 0.06, 2.0, bus, "triangle");
        break;
    }
  }

  /** お金の音（高い短い音を数回） */
  private coins(t: number, n: number, bus: AudioNode) {
    for (let i = 0; i < n; i++) this.bell(i % 2 ? 95 : 100, t + i * 0.06, 0.06, 0.12, bus, "square");
  }

  /** 確認用: 鳴っている音の大きさ（RMS）と状態 */
  stats() {
    if (!this.analyser || !this.ctx) return { state: this.failed ? "failed" : "uninitialized", rms: 0, volume: this.volume, muted: this.muted };
    this.analyser.getFloatTimeDomainData(this.wave);
    let sum = 0;
    for (const x of this.wave) sum += x * x;
    return {
      state: this.ctx.state,
      rms: Math.sqrt(sum / this.wave.length),
      volume: this.volume,
      muted: this.muted,
      buses: { ...this.busVol },
      otherAudio: this.otherAudio,
      bgmGain: Math.round((this.buses.get("bgm")?.gain.value ?? 0) * 1000) / 1000,
      radio: this.radio ? { station: this.station, now: summarize(this.radio.nowPlaying()), notes: { ...this.radio.notes }, cut: this.radio.cut, gain: Math.round(this.radio.out.gain.value * 1000) / 1000, bed: this.radio.bedGain, vol: this.radioVol, voice: this.voice ? { on: this.voiceOn, loaded: this.voice.loaded, trivia: this.voice.triviaLoaded, ...this.voice.count, script: !!this.voice.script } : null } : null,
      home: this.home ? { on: this.home.playing, loaded: this.home.loaded, failed: this.home.failed, gain: Math.round(this.home.out.gain.value * 1000) / 1000 } : null,
      musicOut: this.music ? Math.round(this.music.out.gain.value * 1000) / 1000 : null,
      music: this.music ? { scene: this.music.scene, track: this.music.track, timbre: this.music.timbre, tracks: this.music.tracks, switches: this.music.switches.slice(0, 8), notes: { ...this.music.notes } } : null,
      played: this.played.slice(),
    };
  }
}

/** 確認用: ラジオの今の曲を短く */
function summarize(p: ReturnType<RadioPlayer["nowPlaying"]>) {
  if (!p) return null;
  return { station: p.station, index: p.song.index, title: p.song.title.ja, bpm: p.song.bpm, t: Math.round(p.t * 10) / 10, dur: Math.round(p.song.dur * 10) / 10, gap: p.gap, section: p.section };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
