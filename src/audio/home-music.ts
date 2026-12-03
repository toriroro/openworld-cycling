// ホームの BGM（App Store の草案 6.6、2026-12-02 ユーザーの指定）。ホーム（モードの詳細の画面を含む）にいる間だけ鳴らす。
// 曲は外部の素材（OpenTracks のフリー BGM。出典と規約は assets-source/audio/README.md）。ラジオ・環境音の系統とは別に、主音量の出口へ直に流す。
// 曲のファイルが無い・読めない時は鳴らさない（ゲームは止めない）。最初に鳴らす時に読み込む（起動の読み込みを重くしない）。
// 音は WebAudio だけ（sound.ts の決まり。audio 要素は使わない）。

import { res } from "../res.ts";
/** 曲の置き場（public/ の下） */
export const HOME_MUSIC_URL = "audio/home.m4a";
/** ホームの曲の大きさ（主音量に掛ける）【初期値】 */
const HOME_GAIN = 0.5;
/** 入る時・出る時に大きさを寄せる時定数 (s) */
const FADE_IN = 0.8;
const FADE_OUT = 0.35;

export class HomeMusic {
  readonly out: GainNode;
  private buffer: AudioBuffer | null = null;
  private loading: Promise<void> | null = null;
  private src: AudioBufferSourceNode | null = null;
  private on = false;
  private muted = false;
  /** 読めなかった（ファイルが無いなど） */
  failed = false;

  constructor(
    private ctx: AudioContext,
    private url = res(HOME_MUSIC_URL),
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
  }

  get playing() {
    return this.on && !!this.src;
  }

  get loaded() {
    return !!this.buffer;
  }

  /** 曲を読めたか（ホームに入る前でも読み始める） */
  async ready(): Promise<boolean> {
    await this.load();
    return !!this.buffer;
  }

  private load(): Promise<void> {
    this.loading ??= fetch(this.url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => this.ctx.decodeAudioData(b))
      .then((buf) => {
        this.buffer = buf;
        this.apply();
      })
      .catch(() => {
        this.failed = true;
      });
    return this.loading;
  }

  /** ホームにいる（毎フレーム呼んでよい。変わった時だけ効く） */
  set(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (on && !this.buffer) void this.load();
    this.apply();
  }

  /** ほかのアプリの音楽が流れている間は消す */
  setMuted(m: boolean) {
    if (m === this.muted) return;
    this.muted = m;
    this.apply();
  }

  private apply() {
    const t = this.ctx.currentTime;
    const want = this.on && !this.muted && !!this.buffer;
    if (want) {
      // 出るたびに頭から（ホームへ戻った時も曲の始めから）
      if (!this.src) {
        const s = this.ctx.createBufferSource();
        s.buffer = this.buffer;
        s.loop = true;
        s.connect(this.out);
        s.start();
        this.src = s;
        this.out.gain.cancelScheduledValues(t);
        this.out.gain.setValueAtTime(0, t);
      }
      this.out.gain.setTargetAtTime(HOME_GAIN, t, FADE_IN / 3);
      return;
    }
    this.out.gain.setTargetAtTime(0, t, FADE_OUT / 3);
    const s = this.src;
    this.src = null;
    if (s) s.stop(t + FADE_OUT * 2);
  }
}
