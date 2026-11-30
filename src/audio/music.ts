// BGM（App Store の草案 3.4）。外部の素材は使わず、WebAudio で合成する（S9 の a）。
// 「層を重ねる 1 曲」: 同じ調（ニ長調、旋律は陽音階 レ・ミ・ファ#・ラ・シ）・同じ速さ（92 拍/分）の 8 小節を繰り返し、
// 場面で層（和音・低音・刻み・拍・小太鼓・旋律・急かす分散和音）を足し引きする。切り替えで曲は途切れない。
//
// | 場面 | 層 |
// |---|---|
// | home（ホーム・題の画面） | 和音・旋律（柔らかく） |
// | cycling（サイクリング） | 和音・低音・刻み（軽く）。旋律は 2 回に 1 回 |
// | wait（配達: 注文を待つ） | 和音・低音・刻み |
// | pickup（受け取りへ） | ＋拍 |
// | carry（届け先へ） | ＋小太鼓・旋律。urgent（期限の残りが少ない）で分散和音 |
// | quiet（一時停止・店・休憩・画面を開いている） | 和音だけ（小さく） |
//
// 夜・曇りの日は、同じ曲の音色を替える（高い音を削り、和音を少し大きく）。

export type MusicScene = "home" | "cycling" | "wait" | "pickup" | "carry" | "quiet";

export interface MusicState {
  scene: MusicScene;
  /** 期限の残りが少ない（届け先へ向かう時だけ効く） */
  urgent: boolean;
  /** 夜 */
  night: boolean;
  /** 曇り・霧 */
  dim: boolean;
}

type Layer = "pad" | "bass" | "hat" | "kick" | "snare" | "lead" | "arp";
const LAYERS: Layer[] = ["pad", "bass", "hat", "kick", "snare", "lead", "arp"];

/** 場面ごとの層の大きさ（0〜1） */
const MIX: Record<MusicScene, Partial<Record<Layer, number>>> = {
  home: { pad: 1, lead: 0.55 },
  cycling: { pad: 1, bass: 0.75, hat: 0.45, lead: 0.5 },
  wait: { pad: 0.9, bass: 0.9, hat: 0.8 },
  pickup: { pad: 0.9, bass: 1, hat: 1, kick: 0.9 },
  carry: { pad: 0.85, bass: 1, hat: 1, kick: 1, snare: 0.9, lead: 0.9 },
  quiet: { pad: 0.55 },
};

export const BPM = 92;
const STEP = 60 / BPM / 4; // 16 分音符 (s)
const BAR_STEPS = 16;
const BARS = 8;

/** 小節ごとの和音（MIDI 番号）と低音 */
const CHORDS: { tones: number[]; root: number }[] = [
  { tones: [62, 66, 69], root: 38 }, // D
  { tones: [59, 62, 66], root: 35 }, // Bm
  { tones: [59, 62, 67], root: 31 }, // G
  { tones: [57, 61, 64], root: 33 }, // A
  { tones: [62, 66, 69], root: 38 }, // D
  { tones: [59, 62, 66], root: 35 }, // Bm
  { tones: [59, 64, 67], root: 40 }, // Em
  { tones: [57, 61, 64], root: 33 }, // A
];

/** 旋律（8 分音符ごと。-1 は休み、-2 は前の音を伸ばす） */
const MELODY: number[][] = [
  [74, -2, 76, 78, -2, 81, 78, 76],
  [74, -2, 71, -2, 69, -2, -1, 71],
  [74, -2, 76, -2, 78, -2, 76, 74],
  [76, -2, -2, -2, -1, -1, 69, 71],
  [74, -2, 76, 78, -2, 81, 83, 81],
  [78, -2, 76, -2, 74, -2, 71, -2],
  [71, -2, 74, -2, 76, -2, 78, 76],
  [76, -2, -2, -2, -1, -1, -1, -1],
];

/** 低音の刻み（16 分の位置） */
const BASS_STEPS = [0, 6, 8, 14];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class Music {
  readonly out: GainNode;
  private tone: BiquadFilterNode;
  private layers = new Map<Layer, GainNode>();
  private level = new Map<Layer, number>();
  private noise: AudioBuffer;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** 次に置く 16 分音符の時刻と番号 */
  private nextTime = 0;
  private step = 0;
  private state: MusicState = { scene: "home", urgent: false, night: false, dim: false };
  /** 確認用: 置いた音の数（層ごと） */
  readonly notes: Record<Layer, number> = { pad: 0, bass: 0, hat: 0, kick: 0, snare: 0, lead: 0, arp: 0 };

  constructor(private ctx: AudioContext) {
    this.out = ctx.createGain();
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 7000;
    this.tone.Q.value = 0.5;
    this.tone.connect(this.out);
    for (const l of LAYERS) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.tone);
      this.layers.set(l, g);
      this.level.set(l, 0);
    }
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    this.apply(true);
  }

  /** 場面を変える（層は 1〜2 秒かけて足し引きする） */
  set(s: MusicState) {
    const prev = this.state;
    this.state = s;
    if (prev.scene !== s.scene || prev.urgent !== s.urgent || prev.night !== s.night || prev.dim !== s.dim) this.apply(false);
  }

  get scene(): MusicScene {
    return this.state.scene;
  }

  private apply(snap: boolean) {
    const t = this.ctx.currentTime;
    const mix = MIX[this.state.scene];
    for (const l of LAYERS) {
      let v = mix[l] ?? 0;
      if (l === "arp") v = this.state.scene === "carry" && this.state.urgent ? 1 : 0;
      if (l === "pad" && (this.state.night || this.state.dim)) v *= 1.25;
      this.level.set(l, v);
      const g = this.layers.get(l)!.gain;
      g.cancelScheduledValues(t);
      if (snap) g.setValueAtTime(v, t);
      else g.setTargetAtTime(v, t, v > g.value ? 0.6 : 0.9);
    }
    const cut = this.state.night ? 1900 : this.state.dim ? 3200 : 7000;
    this.tone.frequency.setTargetAtTime(cut, t, snap ? 0.01 : 1.2);
  }

  /** 鳴らし始める（何度呼んでもよい） */
  start() {
    if (this.timer) return;
    this.nextTime = this.ctx.currentTime + 0.08;
    this.timer = setInterval(() => this.pump(), 50);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** 先の 0.3 秒ぶんの音を置く */
  private pump() {
    const ctx = this.ctx;
    if (ctx.state !== "running") return;
    // 裏に回っていた・止まっていた時は、今から置き直す（溜まった分をまとめて鳴らさない）
    if (this.nextTime < ctx.currentTime - 0.1 || (typeof document !== "undefined" && document.hidden)) {
      this.nextTime = ctx.currentTime + 0.05;
      if (typeof document !== "undefined" && document.hidden) return;
    }
    while (this.nextTime < ctx.currentTime + 0.3) {
      this.place(this.step, this.nextTime);
      this.step = (this.step + 1) % (BAR_STEPS * BARS * 2);
      this.nextTime += STEP;
    }
  }

  /** 層が鳴っている（足している途中を含む）か */
  private on(l: Layer): boolean {
    return (this.level.get(l) ?? 0) > 0.01 || this.layers.get(l)!.gain.value > 0.003;
  }

  private place(n: number, t: number) {
    const loop = Math.floor(n / (BAR_STEPS * BARS));
    const bar = Math.floor(n / BAR_STEPS) % BARS;
    const s = n % BAR_STEPS;
    const chord = CHORDS[bar];
    if (s === 0 && this.on("pad")) for (const m of chord.tones) this.pad(m, t, STEP * BAR_STEPS);
    if (BASS_STEPS.includes(s) && this.on("bass")) this.pluck("bass", chord.root + (s === 14 ? 12 : 0), t, STEP * (s === 0 ? 5 : 2), "triangle", 0.2);
    if (s % 4 === 2 && this.on("hat")) this.hat(t, s === 14 ? 0.05 : 0.035);
    if ((s === 0 || s === 8 || (s === 11 && bar % 2 === 1)) && this.on("kick")) this.kick(t);
    if ((s === 4 || s === 12) && this.on("snare")) this.snare(t);
    // 旋律: サイクリングでは 2 回に 1 回だけ（長く聞いても邪魔にならないように）
    if (s % 2 === 0 && this.on("lead") && !(this.state.scene === "cycling" && loop % 2 === 0)) {
      const m = MELODY[bar][s / 2];
      if (m > 0) {
        let len = 1;
        while (s / 2 + len < 8 && MELODY[bar][s / 2 + len] === -2) len++;
        this.pluck("lead", m, t, STEP * 2 * len, "square", 0.045, true);
      }
    }
    if (this.on("arp")) {
      const m = chord.tones[s % 3] + 12;
      this.pluck("arp", m, t, STEP * 0.9, "triangle", 0.04);
    }
  }

  private pad(midi: number, t: number, len: number) {
    const ctx = this.ctx;
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = hz(midi);
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022, t + 0.35);
      g.gain.setValueAtTime(0.022, t + len - 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + len + 0.25);
      o.connect(g).connect(this.layers.get("pad")!);
      o.start(t);
      o.stop(t + len + 0.3);
    }
    this.notes.pad++;
  }

  private pluck(layer: Layer, midi: number, t: number, len: number, type: OscillatorType, peak: number, soft = false) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + (soft ? 0.02 : 0.005));
    g.gain.setTargetAtTime(peak * 0.5, t + 0.03, len * 0.4);
    g.gain.setTargetAtTime(0.0001, t + len * 0.92, 0.04);
    let node: AudioNode = o;
    if (soft) {
      // 四角い波の角を落とす
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 2400;
      o.connect(f);
      node = f;
    }
    node.connect(g).connect(this.layers.get(layer)!);
    o.start(t);
    o.stop(t + len + 0.25);
    this.notes[layer]++;
  }

  private kick(t: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(this.layers.get("kick")!);
    o.start(t);
    o.stop(t + 0.25);
    this.notes.kick++;
  }

  private burst(layer: Layer, t: number, type: BiquadFilterType, freq: number, q: number, peak: number, len: number) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(this.layers.get(layer)!);
    src.start(t, Math.random() * 0.2);
    src.stop(t + len + 0.02);
    this.notes[layer]++;
  }

  private hat(t: number, peak: number) {
    this.burst("hat", t, "highpass", 7500, 0.7, peak, 0.045);
  }

  private snare(t: number) {
    this.burst("snare", t, "bandpass", 1900, 0.8, 0.14, 0.14);
  }
}
