// BGM（App Store の草案 3.4・7.2・7.10）。外部の素材は使わず、WebAudio で合成する（S9 の a）。
// 曲は 3 つ。どれも 8 小節を繰り返す「層を重ねる曲」で、場面で層（和音・低音・刻み・拍・小太鼓・和音の刻み・旋律・急かす分散和音）を足し引きする。
//
// | 曲 | 調・速さ | 流す時 |
// |---|---|---|
// | machi（町） | ニ長調・92 拍/分。旋律は陽音階 | ホーム・サイクリング・配達で注文を待つ |
// | isogi（急ぎ） | ロ短調・112 拍/分。8 分の低音と表拍の拍 | 自転車で配達中: 受け取りへ（軽め）→ 届け先へ（全部の層） |
// | oodoori（大通り） | ト長調（ファは♮）・100 拍/分。跳ねる低音と裏の和音 | 車に乗っている時、自分の業者が中堅・大手の時（待つ → 受け取りへ → 届け先へで層を足す） |
//
// 曲の切り替えは、今の曲の次の拍の頭で、新しい曲を 1 小節目から始める。新しい曲は約 0.1 秒で上げ、前の曲は新しい音を置くのを止めて約 0.5 秒で下げる（短く重なる）。
// 同じ曲の中の場面の変化（受け取りへ → 届け先へ など）は、層を 1〜2 秒かけて足し引きする。
// 一時停止・店・画面を開いている時（quiet）は、曲を替えずに和音だけにする。
// 夜・曇りの日は、同じ曲の音色を替える（高い音を削り、和音を少し大きく）。
// 雨・雪の日（降る量 0〜1 に合わせて）: 雨は高い音を少し削り、刻みを弱め、和音を少し大きく。
// 雪はもっとこもらせ（雪が音を吸う）、刻み・拍を弱め、和音を大きく、旋律を丸い音（正弦波）にする。

export type MusicScene = "home" | "cycling" | "wait" | "pickup" | "carry" | "quiet";
export type TrackId = "machi" | "isogi" | "oodoori";

export interface MusicState {
  scene: MusicScene;
  /** 期限の残りが少ない（届け先へ向かう時だけ効く） */
  urgent: boolean;
  /** 夜 */
  night: boolean;
  /** 曇り・霧 */
  dim: boolean;
  /** 車に乗っている、または自分の業者が中堅・大手（配達の場面だけ効く） */
  big?: boolean;
  /** 雨・雪の降る量（0〜1。0.1 刻みで渡す） */
  rain?: number;
  snow?: number;
}

/** 雨・雪の音色: 全体の高い音を削る所（Hz）と、層の大きさの倍率 */
export function weatherTone(s: Pick<MusicState, "night" | "dim" | "rain" | "snow">) {
  // 降る量は本降りで 0.6〜0.8（weather.ts の precip）。0.6 で効き目がいっぱいになるようにする
  const rain = Math.max(0, Math.min(1, (s.rain ?? 0) / 0.6));
  const snow = Math.max(0, Math.min(1, (s.snow ?? 0) / 0.6));
  const base = s.night ? 1900 : s.dim ? 3200 : 7000;
  // 夜・曇りの削りから、雨は 2600 Hz、雪は 1600 Hz へ向けて下げる（夜の 1900 より上げはしない）
  const cut = Math.round(Math.min(base, base - Math.max(0, base - 2600) * rain, base - Math.max(0, base - 1600) * snow));
  return {
    cut,
    pad: (s.night || s.dim ? 1.25 : 1) * (1 + 0.1 * rain + 0.25 * snow),
    hat: (1 - 0.4 * rain) * (1 - 0.6 * snow),
    kick: 1 - 0.35 * snow,
    /** 旋律を丸い音にする */
    softLead: snow >= 0.5,
  };
}

/** 場面から曲を選ぶ（quiet は今の曲のまま） */
export function musicTrack(s: MusicState, current: TrackId): TrackId {
  if (s.scene === "quiet") return current;
  if (s.scene === "home" || s.scene === "cycling") return "machi";
  if (s.big) return "oodoori";
  return s.scene === "wait" ? "machi" : "isogi";
}

type Layer = "pad" | "bass" | "hat" | "kick" | "snare" | "stab" | "lead" | "arp";
const LAYERS: Layer[] = ["pad", "bass", "hat", "kick", "snare", "stab", "lead", "arp"];
const BAR_STEPS = 16;
/** 旋律の大きさに掛ける数（BGM を環境音くらいに引く） */
const LEAD_SCALE = 0.55;

export interface TrackDef {
  bpm: number;
  /** 小節ごとの和音（MIDI 番号）と低音 */
  chords: { tones: number[]; root: number }[];
  /** 旋律（小節ごとに 8 分音符 8 つ。-1 は休み、-2 は前の音を伸ばす） */
  melody: number[][];
  /** 場面ごとの層の大きさ（0〜1）。arp は urgent の時だけ足す */
  mix: Record<MusicScene, Partial<Record<Layer, number>>>;
  /** 旋律を 2 回に 1 回だけ鳴らす場面（長く聞いても邪魔にならないように） */
  leadHalf: MusicScene[];
  pad: { wave: OscillatorType; peak: number; cut?: number };
  /** 低音: 16 分の位置、1 オクターブ上げる位置、音色 */
  bass: { steps: number[]; up: number[]; wave: OscillatorType; peak: number; len: number; cut?: number };
  hat: { steps: number[]; accent: number[]; peak: number };
  /** 拍。odd は奇数小節だけ足す位置 */
  kick: { steps: number[]; odd: number[] };
  snare: { steps: number[]; fill: number[]; freq: number; len: number; peak: number };
  /** 和音の短い刻み（1 オクターブ上） */
  stab: { steps: number[]; wave: OscillatorType; peak: number };
  lead: { wave: OscillatorType; peak: number; cut: number };
}

export const TRACKS: Record<TrackId, TrackDef> = {
  // 町（2026-11-30 の 1 曲目。音はそのまま）
  machi: {
    bpm: 92,
    chords: [
      { tones: [62, 66, 69], root: 38 }, // D
      { tones: [59, 62, 66], root: 35 }, // Bm
      { tones: [59, 62, 67], root: 31 }, // G
      { tones: [57, 61, 64], root: 33 }, // A
      { tones: [62, 66, 69], root: 38 }, // D
      { tones: [59, 62, 66], root: 35 }, // Bm
      { tones: [59, 64, 67], root: 40 }, // Em
      { tones: [57, 61, 64], root: 33 }, // A
    ],
    melody: [
      [74, -2, 76, 78, -2, 81, 78, 76],
      [74, -2, 71, -2, 69, -2, -1, 71],
      [74, -2, 76, -2, 78, -2, 76, 74],
      [76, -2, -2, -2, -1, -1, 69, 71],
      [74, -2, 76, 78, -2, 81, 83, 81],
      [78, -2, 76, -2, 74, -2, 71, -2],
      [71, -2, 74, -2, 76, -2, 78, 76],
      [76, -2, -2, -2, -1, -1, -1, -1],
    ],
    mix: {
      home: { pad: 1, lead: 0.55 },
      cycling: { pad: 1, bass: 0.75, hat: 0.45, lead: 0.5 },
      wait: { pad: 0.9, bass: 0.9, hat: 0.8 },
      pickup: { pad: 0.9, bass: 1, hat: 1, kick: 0.9 },
      carry: { pad: 0.85, bass: 1, hat: 1, kick: 1, snare: 0.9, lead: 0.9 },
      quiet: { pad: 0.55 },
    },
    leadHalf: ["cycling"],
    pad: { wave: "triangle", peak: 0.022 },
    bass: { steps: [0, 6, 8, 14], up: [14], wave: "triangle", peak: 0.2, len: 2 },
    hat: { steps: [2, 6, 10, 14], accent: [14], peak: 0.035 },
    kick: { steps: [0, 8], odd: [11] },
    snare: { steps: [4, 12], fill: [], freq: 1900, len: 0.14, peak: 0.14 },
    stab: { steps: [], wave: "triangle", peak: 0 },
    lead: { wave: "square", peak: 0.045, cut: 2400 },
  },
  // 急ぎ: 町と同じ音を多く持つロ短調で、速く。8 分で刻む低音と 4 つ打ちの拍。終わりの小節は嬰ヘ長調で引っ張る
  isogi: {
    bpm: 112,
    chords: [
      { tones: [59, 62, 66], root: 35 }, // Bm
      { tones: [59, 62, 67], root: 31 }, // G
      { tones: [57, 62, 66], root: 38 }, // D
      { tones: [57, 61, 64], root: 33 }, // A
      { tones: [59, 62, 66], root: 35 }, // Bm
      { tones: [59, 62, 67], root: 31 }, // G
      { tones: [59, 64, 67], root: 40 }, // Em
      { tones: [58, 61, 66], root: 42 }, // F#
    ],
    melody: [
      [71, -2, 74, -2, 73, 71, -2, -1],
      [67, -2, -2, 71, 74, -2, 71, -2],
      [69, -2, 74, -2, 78, -2, 76, 74],
      [73, -2, -2, -2, 76, -2, 73, 69],
      [71, -2, 74, -2, 78, -2, 79, 78],
      [79, -2, 78, -2, 74, -2, 71, -2],
      [76, -2, 74, -2, 71, -2, 67, -2],
      [70, -2, 73, -2, 78, -2, -2, -1],
    ],
    mix: {
      home: { pad: 0.8, bass: 0.8, hat: 0.7, kick: 0.55 },
      cycling: { pad: 0.8, bass: 0.8, hat: 0.7, kick: 0.55 },
      wait: { pad: 0.8, bass: 0.8, hat: 0.7, kick: 0.55 },
      pickup: { pad: 0.8, bass: 0.85, hat: 0.7, kick: 0.6 },
      carry: { pad: 0.7, bass: 1, hat: 1, kick: 1, snare: 0.9, stab: 0.75, lead: 0.85 },
      quiet: { pad: 0.5 },
    },
    leadHalf: [],
    pad: { wave: "sawtooth", peak: 0.012, cut: 1500 },
    bass: { steps: [0, 2, 4, 6, 8, 10, 12, 14], up: [6, 14], wave: "sawtooth", peak: 0.13, len: 1.6, cut: 700 },
    hat: { steps: [0, 2, 4, 6, 8, 10, 12, 14], accent: [2, 6, 10, 14], peak: 0.024 },
    kick: { steps: [0, 4, 8, 12], odd: [] },
    snare: { steps: [4, 12], fill: [13, 14, 15], freq: 1900, len: 0.12, peak: 0.13 },
    stab: { steps: [3, 6, 11, 14], wave: "square", peak: 0.018 },
    lead: { wave: "square", peak: 0.04, cut: 2000 },
  },
  // 大通り: ト長調でファを♮にした明るく広い響き（G F C D / Em C Am D）。跳ねる低音、裏の和音、小太鼓の代わりに縁を打つ音
  oodoori: {
    bpm: 100,
    chords: [
      { tones: [59, 62, 66], root: 31 }, // Gmaj7
      { tones: [57, 60, 65], root: 29 }, // F
      { tones: [60, 64, 67], root: 36 }, // C
      { tones: [57, 62, 66], root: 38 }, // D
      { tones: [59, 62, 67], root: 40 }, // Em7
      { tones: [60, 64, 67], root: 36 }, // C
      { tones: [60, 64, 67], root: 33 }, // Am7
      { tones: [57, 62, 66], root: 38 }, // D
    ],
    melody: [
      [74, -2, -2, 71, 74, -2, 76, -2],
      [77, -2, -2, 76, 74, -2, 72, -2],
      [72, -2, 76, -2, 79, -2, -2, -1],
      [78, -2, 76, -2, 74, -2, -1, -1],
      [79, -2, 78, -2, 74, -2, 71, -2],
      [72, -2, 74, -2, 76, -2, 79, -2],
      [81, -2, 79, -2, 76, -2, 74, -2],
      [74, -2, -2, -2, -1, -1, -1, -1],
    ],
    mix: {
      home: { pad: 0.9, bass: 0.85, hat: 0.6, stab: 0.6, lead: 0.55 },
      cycling: { pad: 0.9, bass: 0.85, hat: 0.6, stab: 0.6, lead: 0.55 },
      wait: { pad: 0.9, bass: 0.85, hat: 0.6, stab: 0.6, lead: 0.55 },
      pickup: { pad: 0.85, bass: 1, hat: 0.85, kick: 0.8, stab: 0.7, lead: 0.6 },
      carry: { pad: 0.8, bass: 1, hat: 1, kick: 1, snare: 0.9, stab: 0.8, lead: 0.85 },
      quiet: { pad: 0.5 },
    },
    leadHalf: ["home", "cycling", "wait"],
    pad: { wave: "sine", peak: 0.03 },
    bass: { steps: [0, 3, 6, 8, 10, 13], up: [10], wave: "sawtooth", peak: 0.15, len: 1.5, cut: 900 },
    hat: { steps: [2, 6, 10, 14], accent: [6, 14], peak: 0.03 },
    kick: { steps: [0, 7, 10], odd: [] },
    snare: { steps: [4, 12], fill: [], freq: 3200, len: 0.05, peak: 0.12 },
    stab: { steps: [6, 14], wave: "triangle", peak: 0.022 },
    lead: { wave: "triangle", peak: 0.06, cut: 3000 },
  },
};

/** 互換: 町の速さ */
export const BPM = TRACKS.machi.bpm;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** 1 曲ぶんの音を置く係。曲ごとに層の大きさと、曲全体の出口（切り替えで上げ下げ）を持つ */
class Player {
  readonly out: GainNode;
  private layers = new Map<Layer, GainNode>();
  private level = new Map<Layer, number>();
  readonly step: number;
  /** 次に置く 16 分音符の時刻と番号 */
  nextTime = 0;
  n = 0;
  /** 鳴らしている（音を置いている）か */
  running = false;
  /** この時刻より後には音を置かない（切り替えで下げている時） */
  stopTime = Infinity;
  /** 鳴らし始めた時刻（拍の位置を測る） */
  startTime = 0;
  notes = 0;

  constructor(
    private ctx: AudioContext,
    readonly id: TrackId,
    readonly def: TrackDef,
    dest: AudioNode,
    private noise: AudioBuffer,
    private count: Record<Layer, number>,
  ) {
    this.step = 60 / def.bpm / 4;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    for (const l of LAYERS) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.out);
      this.layers.set(l, g);
      this.level.set(l, 0);
    }
  }

  /** 層の大きさを場面に合わせる */
  apply(s: MusicState, snap: boolean) {
    const t = this.ctx.currentTime;
    const mix = this.def.mix[s.scene];
    const w = weatherTone(s);
    for (const l of LAYERS) {
      let v = mix[l] ?? 0;
      if (l === "arp") v = s.scene === "carry" && s.urgent ? 1 : 0;
      if (l === "pad") v *= w.pad;
      if (l === "hat") v *= w.hat;
      if (l === "kick") v *= w.kick;
      this.level.set(l, v);
      const g = this.layers.get(l)!.gain;
      g.cancelScheduledValues(t);
      if (snap) g.setValueAtTime(v, t);
      else g.setTargetAtTime(v, t, v > g.value ? 0.6 : 0.9);
    }
  }

  /** at の時刻に 1 小節目から鳴らし始める */
  begin(at: number) {
    this.running = true;
    this.stopTime = Infinity;
    this.startTime = at;
    this.nextTime = at;
    this.n = 0;
    const g = this.out.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(1, Math.max(this.ctx.currentTime, at - 0.04), 0.035);
  }

  /** 下げていた途中から戻す（拍の並びはそのまま） */
  resume(at: number) {
    this.stopTime = Infinity;
    const g = this.out.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(1, Math.max(this.ctx.currentTime, at - 0.04), 0.05);
  }

  /** at から新しい音を置かず、約 0.5 秒で下げる */
  release(at: number) {
    this.stopTime = at;
    const g = this.out.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(0, Math.max(this.ctx.currentTime, at), 0.12);
  }

  /** 次の拍の頭（まだ音を置いていない所） */
  nextBeat(): number {
    const left = (4 - (this.n % 4)) % 4;
    return this.nextTime + left * this.step;
  }

  /** horizon までの音を置く */
  pump(now: number, horizon: number, s: MusicState) {
    if (!this.running) return;
    if (this.nextTime < now - 0.1) {
      // 裏に回っていた・止まっていた時は、今から置き直す（溜まった分をまとめて鳴らさない）
      const skip = Math.ceil((now + 0.05 - this.nextTime) / this.step);
      this.nextTime += skip * this.step;
      this.n = (this.n + skip) % (BAR_STEPS * this.def.chords.length * 2);
    }
    while (this.nextTime < horizon) {
      if (this.nextTime >= this.stopTime) {
        if (now > this.stopTime + 1.5) this.running = false;
        return;
      }
      this.place(this.n, this.nextTime, s);
      this.n = (this.n + 1) % (BAR_STEPS * this.def.chords.length * 2);
      this.nextTime += this.step;
    }
  }

  /** 層が鳴っている（足している途中を含む）か */
  private on(l: Layer): boolean {
    return (this.level.get(l) ?? 0) > 0.01 || this.layers.get(l)!.gain.value > 0.003;
  }

  private place(n: number, t: number, st: MusicState) {
    const d = this.def;
    const bars = d.chords.length;
    const loop = Math.floor(n / (BAR_STEPS * bars));
    const bar = Math.floor(n / BAR_STEPS) % bars;
    const s = n % BAR_STEPS;
    const chord = d.chords[bar];
    const STEP = this.step;
    if (s === 0 && this.on("pad")) for (const m of chord.tones) this.pad(m, t, STEP * BAR_STEPS);
    if (d.bass.steps.includes(s) && this.on("bass")) {
      const len = s === 0 && d.bass.steps[1] >= 6 ? 5 : d.bass.len;
      this.pluck("bass", chord.root + (d.bass.up.includes(s) ? 12 : 0), t, STEP * len, d.bass.wave, d.bass.peak, d.bass.cut);
    }
    if (d.hat.steps.includes(s) && this.on("hat")) this.hat(t, d.hat.accent.includes(s) ? d.hat.peak * 1.45 : d.hat.peak);
    if ((d.kick.steps.includes(s) || (bar % 2 === 1 && d.kick.odd.includes(s))) && this.on("kick")) this.kick(t);
    const fill = bar === bars - 1 && d.snare.fill.includes(s);
    if ((d.snare.steps.includes(s) || fill) && this.on("snare")) this.snare(t, fill ? 0.7 : 1);
    if (d.stab.steps.includes(s) && this.on("stab")) for (const m of chord.tones) this.pluck("stab", m + 12, t, STEP * 0.8, d.stab.wave, d.stab.peak, 2600);
    if (s % 2 === 0 && this.on("lead") && !(d.leadHalf.includes(st.scene) && loop % 2 === 0)) {
      const row = d.melody[bar];
      const m = row[s / 2];
      if (m > 0) {
        let len = 1;
        while (s / 2 + len < 8 && row[s / 2 + len] === -2) len++;
        const soft = weatherTone(st).softLead;
        // 旋律は背景に引く（環境音くらいの大きさで良い。2026-12-01、ユーザー）
        const leadPeak = d.lead.peak * LEAD_SCALE;
        this.pluck("lead", m, t, STEP * 2 * len, soft ? "sine" : d.lead.wave, soft ? leadPeak * 1.3 : leadPeak, d.lead.cut, true);
      }
    }
    if (this.on("arp")) {
      const m = chord.tones[s % 3] + 12;
      this.pluck("arp", m, t, STEP * 0.9, "triangle", 0.04);
    }
  }

  private count1(layer: Layer) {
    this.count[layer]++;
    this.notes++;
  }

  private pad(midi: number, t: number, len: number) {
    const ctx = this.ctx;
    const p = this.def.pad;
    let dest: AudioNode = this.layers.get("pad")!;
    if (p.cut) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = p.cut;
      f.connect(dest);
      dest = f;
    }
    // 伸ばし続ける和音は弦の合奏のように聞こえて強かった（2026-12-01、ユーザー「ストリングス過ぎる」）。
    // 柔らかい鍵盤のように、打った後に減っていく音にする（正弦波と 1 オクターブ上の弱い正弦波、波の種類は曲の定義を使わない）
    for (const [mul, amp] of [[1, 1], [2, 0.18]] as const) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = hz(midi) * mul;
      const g = ctx.createGain();
      const peak = p.peak * 1.6 * amp;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.012);
      g.gain.setTargetAtTime(peak * 0.25, t + 0.02, 0.35);
      g.gain.setTargetAtTime(0.0001, t + Math.min(len, 2.4), 0.25);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + Math.min(len, 2.4) + 1.2);
    }
    this.count1("pad");
  }

  private pluck(layer: Layer, midi: number, t: number, len: number, type: OscillatorType, peak: number, cut?: number, soft = false) {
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
    if (cut) {
      // 角の立つ波の高い所を落とす
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = cut;
      o.connect(f);
      node = f;
    }
    node.connect(g).connect(this.layers.get(layer)!);
    o.start(t);
    o.stop(t + len + 0.25);
    this.count1(layer);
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
    this.count1("kick");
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
    this.count1(layer);
  }

  private hat(t: number, peak: number) {
    this.burst("hat", t, "highpass", 7500, 0.7, peak, 0.045);
  }

  private snare(t: number, k: number) {
    const s = this.def.snare;
    this.burst("snare", t, "bandpass", s.freq, 0.8, s.peak * k, s.len);
  }
}

/** 確認用: 曲を切り替えた記録 */
export interface MusicSwitch {
  from: TrackId;
  to: TrackId;
  /** 頼まれた時刻と、切り替えた時刻（AudioContext の秒） */
  asked: number;
  at: number;
  /** 前の曲の拍の頭からのずれ（秒。0 なら拍の頭） */
  offBeat: number;
}

export class Music {
  readonly out: GainNode;
  private tone: BiquadFilterNode;
  private players: Record<TrackId, Player>;
  private active: TrackId = "machi";
  private timer: ReturnType<typeof setInterval> | null = null;
  private state: MusicState = { scene: "home", urgent: false, night: false, dim: false };
  /** 確認用: 置いた音の数（層ごと、全部の曲の合計） */
  readonly notes: Record<Layer, number> = { pad: 0, bass: 0, hat: 0, kick: 0, snare: 0, stab: 0, lead: 0, arp: 0 };
  /** 確認用: 曲の切り替え（新しい順に 20 まで） */
  readonly switches: MusicSwitch[] = [];

  constructor(private ctx: AudioContext) {
    this.out = ctx.createGain();
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 7000;
    this.tone.Q.value = 0.5;
    this.tone.connect(this.out);
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const mk = (id: TrackId) => new Player(ctx, id, TRACKS[id], this.tone, buf, this.notes);
    this.players = { machi: mk("machi"), isogi: mk("isogi"), oodoori: mk("oodoori") };
    this.players.machi.out.gain.value = 1;
    this.apply(true);
  }

  /** 場面を変える（層は 1〜2 秒かけて足し引きし、曲は次の拍の頭で替える） */
  set(s: MusicState) {
    const prev = this.state;
    this.state = s;
    const to = musicTrack(s, this.active);
    const fresh = to !== this.active ? this.switchTo(to) : null;
    if (prev.scene !== s.scene || prev.urgent !== s.urgent || prev.night !== s.night || prev.dim !== s.dim || (prev.rain ?? 0) !== (s.rain ?? 0) || (prev.snow ?? 0) !== (s.snow ?? 0)) this.apply(false, fresh);
  }

  get scene(): MusicScene {
    return this.state.scene;
  }

  /** 確認用: 今の音色（雨・雪・夜・曇り）と、全体の高い音を削っている所（Hz） */
  get timbre() {
    return { ...weatherTone(this.state), rain: this.state.rain ?? 0, snow: this.state.snow ?? 0, filter: Math.round(this.tone.frequency.value) };
  }

  get track(): TrackId {
    return this.active;
  }

  /** 確認用: 曲ごとの音の数と、鳴らしているか */
  get tracks() {
    const out = {} as Record<TrackId, { notes: number; running: boolean; gain: number }>;
    for (const [id, p] of Object.entries(this.players) as [TrackId, Player][]) out[id] = { notes: p.notes, running: p.running && p.stopTime === Infinity, gain: Math.round(p.out.gain.value * 1000) / 1000 };
    return out;
  }

  /** 曲を替える。新しく 1 小節目から始めた曲を返す（その曲の層は今の場面にすぐそろえる） */
  private switchTo(to: TrackId): Player | null {
    const now = this.ctx.currentTime;
    const from = this.players[this.active];
    const next = this.players[to];
    // 鳴らしていなければ（始める前・止まっている）すぐ、鳴らしていれば次の拍の頭
    const live = this.timer !== null && this.ctx.state === "running" && from.running;
    const at = live ? Math.max(from.nextBeat(), now + 0.02) : now;
    const beat = from.step * 4;
    const offBeat = live ? Math.round((((at - from.startTime) % beat) + beat) % beat * 1000) / 1000 : 0;
    for (const p of Object.values(this.players)) if (p !== next && p.running && p.stopTime === Infinity) p.release(at);
    if (!live) {
      for (const p of Object.values(this.players)) if (p !== next) p.out.gain.setValueAtTime(0, now);
    }
    let fresh: Player | null = null;
    if (next.running && next.stopTime > now) next.resume(at);
    else if (live) {
      next.begin(at);
      fresh = next;
    } else {
      next.running = false;
      next.out.gain.cancelScheduledValues(now);
      next.out.gain.setValueAtTime(1, now);
    }
    this.switches.unshift({ from: this.active, to, asked: Math.round(now * 1000) / 1000, at: Math.round(at * 1000) / 1000, offBeat: Math.min(offBeat, Math.round((beat - offBeat) * 1000) / 1000) });
    this.switches.length = Math.min(this.switches.length, 20);
    this.active = to;
    // 前の場面の層が残って鳴らないよう、始める曲の層はすぐそろえる（出口は始める時まで 0）
    if (!live || fresh) next.apply(this.state, true);
    return fresh ?? (!live ? next : null);
  }

  private apply(snap: boolean, fresh: Player | null = null) {
    const t = this.ctx.currentTime;
    for (const p of Object.values(this.players)) p.apply(this.state, snap || p === fresh);
    const cut = weatherTone(this.state).cut;
    this.tone.frequency.setTargetAtTime(cut, t, snap ? 0.01 : 1.2);
  }

  /** 鳴らし始める（何度呼んでもよい） */
  start() {
    if (this.timer) return;
    const p = this.players[this.active];
    if (!p.running) p.begin(this.ctx.currentTime + 0.08);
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
    // 裏に回っている間は音を置かない（戻ったら今から置き直す）
    if (typeof document !== "undefined" && document.hidden) return;
    const now = ctx.currentTime;
    const cur = this.players[this.active];
    if (!cur.running) cur.begin(now + 0.05);
    for (const p of Object.values(this.players)) p.pump(now, now + 0.3, this.state);
  }
}
