// ゲーム内ラジオの音を置く係（App Store の草案 7.13）。WebAudio で合成する（外部の音素材は使わない）。
// 局を点けると、実時刻で今流れている曲の途中（次の拍の頭）から鳴らす。曲が終わると局の合図を鳴らし、曲の間（radio.ts の gapAfter）の後に次の曲。
// 局の性格（radio.ts の style）で音の置き方を替える:
// - mellow（しおかぜ FM）: 柔らかい鍵盤を 1 小節に 2 回、弦をはじく低音、ブラシのような刻み、弱い拍、三角波の旋律
// - pop（まちかど POP）: 裏の和音の刻み、8 分の低音、4 つ打ち、手拍子、8 分の刻み、角のある旋律
// - night（まどろみ）: 長く減っていく鍵盤を 1 小節に 1 回、まばらな高い鈴、伸ばす低音、ごく弱い刻み、丸い旋律
// - news（はまなす島ニュース）: 読み上げの後ろの下地。小さな鍵盤を 1 小節に 1 回と伸ばす低音だけ（旋律・刻みは無し）
// - chip（はまなす雑学室）: 8-bit 風。本と本の間の短い間奏（矩形波の旋律と和音の転がし・三角波の低音・雑音の刻み）と、語りの後ろのうっすらした下地
// BGM（music.ts）と同じく、裏に回っている間は音を置かない（戻ったら実時刻から置き直す）。

import { BARS, type RadioSong, type RadioStyle, gapAfter, radioClock, type Section, STATIONS, type StationId, radioAt, song } from "./radio.ts";
import { hash } from "../shared/world/hash.ts";

export type RadioLayer = "keys" | "bass" | "hat" | "kick" | "clap" | "stab" | "bell" | "lead" | "jingle" | "bed";
const RADIO_LAYERS: RadioLayer[] = ["keys", "bass", "hat", "kick", "clap", "stab", "bell", "lead", "jingle", "bed"];

type Mix = Partial<Record<RadioLayer, number>>;
/** 局の性格と曲の区切りごとの層の大きさ */
const MIX: Record<RadioStyle, Record<Section, Mix>> = {
  mellow: {
    intro: { keys: 1 },
    a: { keys: 1, bass: 0.9, hat: 0.6, kick: 0.5 },
    b: { keys: 0.9, bass: 1, hat: 0.7, kick: 0.6, lead: 1 },
    outro: { keys: 1, bass: 0.5 },
  },
  pop: {
    intro: { stab: 0.8, hat: 0.7, kick: 0.6 },
    a: { stab: 1, bass: 1, hat: 1, kick: 1, clap: 0.8 },
    b: { stab: 0.9, bass: 1, hat: 1, kick: 1, clap: 1, lead: 1 },
    outro: { stab: 0.8, hat: 0.5 },
  },
  night: {
    intro: { keys: 1 },
    a: { keys: 1, bell: 0.8, bass: 0.7 },
    b: { keys: 0.9, bell: 0.6, bass: 0.8, hat: 0.4, lead: 0.8 },
    outro: { keys: 1, bell: 0.5 },
  },
  news: {
    intro: { keys: 1 },
    a: { keys: 1, bass: 0.7 },
    b: { keys: 0.9, bass: 0.8 },
    outro: { keys: 1 },
  },
  // 雑学の間奏（8 小節だけなので b だけ使う）
  chip: {
    intro: { stab: 1, bass: 1 },
    a: { stab: 1, bass: 1, hat: 1, kick: 0.8 },
    b: { stab: 0.8, bass: 1, hat: 1, kick: 0.8, lead: 1 },
    outro: { stab: 1, bass: 0.6 },
  },
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** 局を替えた時の雑音（選局の音）の長さ（秒） */
const TUNE_S = 0.3;

export interface RadioNowPlaying {
  station: StationId;
  song: RadioSong;
  /** 曲の頭からの秒（曲の間なら dur 以上） */
  t: number;
  gap: boolean;
  section: Section | null;
}

/** 曲の間の始まり（radio-voice.ts が声を置くのに使う） */
export interface RadioBreak {
  /** 終わった曲の番号 */
  index: number;
  cycle: number;
  /** 曲の間の始まり（AudioContext の秒） */
  at: number;
  /** 曲の間の長さ（秒） */
  gap: number;
}

/** 曲の間の下地の和音の間隔（秒） */
const BED_S = 4;

export class RadioPlayer {
  readonly out: GainNode;
  private tone: BiquadFilterNode;
  private layers = new Map<RadioLayer, GainNode>();
  private noise: AudioBuffer;
  station: StationId | null = null;
  /** 鳴らしている曲と、その曲の頭の時刻（AudioContext の秒）、次に置く 16 分音符の番号 */
  private cur: { song: RadioSong; start: number; n: number } | null = null;
  /** 曲の間: 次の曲と、始まる時刻 */
  private pending: { index: number; at: number } | null = null;
  private events: { at: number; fn: () => void }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  /** 確認用: 置いた音の数（層ごと） */
  readonly notes: Record<RadioLayer, number> = { keys: 0, bass: 0, hat: 0, kick: 0, clap: 0, stab: 0, bell: 0, lead: 0, jingle: 0, bed: 0 };
  /** 曲が始まった（点けた時に曲の途中だった時も） */
  onSong: (s: RadioSong) => void = () => {};
  /** 曲が終わって曲の間に入った（ended: 終わった曲の番号・局の何巡り目か・曲の間の始まり（AudioContext の秒）・長さ） */
  onBreak: (station: StationId, b: RadioBreak) => void = () => {};
  /** 曲の間の下地の次の和音の時刻 */
  private bedAt: number | null = null;
  /** 声を流している間は下地を小さくする（0〜1） */
  private bedLevel = 1;
  /** 曲の間の下地を置いた数（8-bit 風の下地の和音を進める） */
  private bedN = 0;

  constructor(private ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = 7000;
    this.tone.Q.value = 0.5;
    this.tone.connect(this.out);
    for (const l of RADIO_LAYERS) {
      const g = ctx.createGain();
      g.connect(this.tone);
      this.layers.set(l, g);
    }
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
  }

  /** 天気・夜の音色（music.ts の weatherTone の cut。BGM と同じ削り方） */
  setTone(cut: number, snap = false) {
    this.tone.frequency.setTargetAtTime(cut, this.ctx.currentTime, snap ? 0.01 : 1.2);
  }

  /** 確認用: 高い音を削っている所（Hz） */
  get cut(): number {
    return Math.round(this.tone.frequency.value);
  }

  /** 局を替える（null で切る） */
  tune(id: StationId | null) {
    const now = this.ctx.currentTime;
    if (id === this.station) return;
    this.station = id;
    this.cur = null;
    this.pending = null;
    this.bedAt = null;
    this.events = [];
    const g = this.out.gain;
    g.cancelScheduledValues(now);
    if (!id) {
      g.setTargetAtTime(0, now, 0.12);
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    g.setTargetAtTime(STATIONS[id].musicLevel ?? 1, now, 0.05);
    this.static(now);
    this.sync(now + TUNE_S, true);
    if (!this.timer) this.timer = setInterval(() => this.pump(), 50);
  }

  /** ラジオの時計を替えた後に、今の局を置き直す（選局の雑音を挟む） */
  resync() {
    if (!this.station) return;
    const now = this.ctx.currentTime;
    this.cur = null;
    this.pending = null;
    this.bedAt = null;
    this.events = [];
    this.static(now);
    this.sync(now + TUNE_S, true);
  }

  /** 実時刻から今の曲と位置を求め、at（AudioContext の秒）から鳴らす */
  private sync(at: number, announce: boolean) {
    const id = this.station;
    if (!id) return;
    const real = radioClock() + (at - this.ctx.currentTime);
    const pos = radioAt(id, real);
    this.events = [];
    if (pos.gap) {
      this.cur = null;
      const gap = gapAfter(id, pos.song.index);
      this.pending = { index: pos.song.index + 1, at: at + (pos.song.dur + gap - pos.t) };
      this.bedAt = at + 0.5;
      this.bedN = 0;
      if (STATIONS[id].talkMain && announce) {
        // 語りが中心の局（雑学）は、語りの途中で点けても次の本まで語りが無いままにならないよう、今の曲の間を始まりから知らせる。
        // 過ぎた段落は声の係（radio-voice.ts）が飛ばし、次の段落から読む。
        // 裏から戻った時（announce が偽）は知らせない（もう置いた声と重ねないため）
        const b = { index: pos.song.index, cycle: pos.cycle, at: at - (pos.t - pos.song.dur), gap };
        this.events.push({ at, fn: () => this.onBreak(id, b) });
      }
      return;
    }
    const start = at - pos.t;
    // 次の拍の頭から置く（拍の途中の音は置かない）
    const beat = pos.song.step * 4;
    const n = Math.ceil((at - start) / beat - 1e-6) * 4;
    this.cur = { song: pos.song, start, n };
    this.pending = null;
    if (announce && !STATIONS[id].talkMain) this.onSong(pos.song);
  }

  /** 今流れている曲（表示用） */
  nowPlaying(): RadioNowPlaying | null {
    const id = this.station;
    if (!id) return null;
    const now = this.ctx.currentTime;
    if (this.cur) {
      const t = now - this.cur.start;
      const sec = Math.floor(Math.max(0, t) / (this.cur.song.step * 16 * BARS));
      return { station: id, song: this.cur.song, t, gap: false, section: this.cur.song.sections[Math.min(sec, this.cur.song.sections.length - 1)] };
    }
    const p = radioAt(id, radioClock());
    return { station: id, song: p.song, t: p.t, gap: true, section: null };
  }

  private pump() {
    const ctx = this.ctx;
    const id = this.station;
    if (!id || ctx.state !== "running") return;
    if (typeof document !== "undefined" && document.hidden) return;
    const now = ctx.currentTime;
    const horizon = now + 0.3;
    // 裏に回っていた・止まっていた: 実時刻から置き直す（溜まった分をまとめて鳴らさない）
    const late = this.cur ? this.cur.start + this.cur.n * this.cur.song.step < now - 0.15 : !!this.pending && this.pending.at < now - 0.15;
    if (late) this.sync(now + 0.05, false);
    for (let guard = 0; guard < 400; guard++) {
      if (this.cur) {
        const c = this.cur;
        const total = c.song.sections.length * BARS * 16;
        const t = c.start + c.n * c.song.step;
        if (t >= horizon) break;
        if (c.n >= total) {
          // 曲が終わった: 合図を鳴らし、曲の間の後に次の曲
          const end = c.start + c.song.dur;
          this.jingle(end + 0.6);
          const gap = gapAfter(id, c.song.index);
          const cycle = radioAt(id, radioClock() + (end - now) - 1).cycle;
          const ended = c.song.index;
          this.events.push({ at: end, fn: () => this.onBreak(id, { index: ended, cycle, at: end, gap }) });
          this.pending = { index: c.song.index + 1, at: end + gap };
          this.bedAt = end + 1.8;
          this.bedN = 0;
          this.cur = null;
          continue;
        }
        this.place(c.song, c.n, t);
        c.n++;
        continue;
      }
      // 曲の間の下地（声の後ろで小さく鳴る和音。曲の間が無音にならないように）
      if (this.pending && this.bedAt !== null && this.bedAt < horizon && this.bedAt < this.pending.at - 1) {
        this.bed(id, this.pending.index, this.bedAt);
        this.bedAt += BED_S;
        continue;
      }
      if (this.pending && this.pending.at < horizon) {
        const s = song(id, this.pending.index);
        if (this.bedAt !== null) this.endBed(this.pending.at);
        this.bedAt = null;
        this.cur = { song: s, start: this.pending.at, n: 0 };
        // 語りが中心の局（雑学）の曲は間奏なので、曲の題名を知らせない
        if (!STATIONS[id].talkMain) this.events.push({ at: this.pending.at, fn: () => this.onSong(s) });
        this.pending = null;
        continue;
      }
      break;
    }
    // 時が来た知らせを出す
    const due = this.events.filter((e) => e.at <= now);
    if (due.length) {
      this.events = this.events.filter((e) => e.at > now);
      for (const e of due) e.fn();
    }
  }

  private place(sg: RadioSong, n: number, t: number) {
    const st = STATIONS[sg.station];
    const loopSteps = BARS * 16;
    const secIdx = Math.floor(n / loopSteps);
    const section = sg.sections[secIdx];
    const bar = Math.floor(n / 16) % BARS;
    const s = n % 16;
    const chord = sg.chords[bar];
    const mix = MIX[st.style][section];
    // 後奏は 1 組の間に少しずつ下げる
    const fade = section === "outro" ? 1 - 0.75 * ((n % loopSteps) / loopSteps) : 1;
    const v = (l: RadioLayer) => (mix[l] ?? 0) * fade;
    const STEP = sg.step;
    if (st.style === "mellow") {
      if ((s === 0 || s === 8) && v("keys")) for (const m of chord.tones) this.keys(m, t, STEP * 8, 0.03 * v("keys") * (s === 8 ? 0.7 : 1), 1.1);
      if ((s === 0 || s === 10) && v("bass")) this.pluck("bass", chord.root + (s === 10 ? 7 : 0), t, STEP * (s === 0 ? 6 : 4), "triangle", 0.15 * v("bass"));
      if ((s === 4 || s === 12) && v("hat")) this.burst("hat", t, "bandpass", 5200, 0.6, 0.03 * v("hat"), 0.09);
      if ((s === 0 || (s === 10 && bar % 2 === 1)) && v("kick")) this.kick(t, 0.2 * v("kick"));
      if (s % 2 === 0 && v("lead")) this.lead(sg, bar, s, t, "triangle", 0.04 * v("lead"), 2200);
    } else if (st.style === "pop") {
      if ((s === 2 || s === 6 || s === 10 || s === 14) && v("stab")) for (const m of chord.tones.slice(0, 3)) this.pluck("stab", m + 12, t, STEP * 0.9, "square", 0.012 * v("stab"), 2400);
      if (s % 2 === 0 && v("bass")) this.pluck("bass", chord.root + (s === 6 || s === 14 ? 12 : 0), t, STEP * 1.6, "sawtooth", 0.11 * v("bass"), 800);
      if (s % 4 === 0 && v("kick")) this.kick(t, 0.24 * v("kick"));
      if ((s === 4 || s === 12) && v("clap")) this.burst("clap", t, "bandpass", 1500, 0.9, 0.09 * v("clap"), 0.11);
      if (s % 2 === 0 && v("hat")) this.burst("hat", t, "highpass", 7500, 0.7, (s % 4 === 2 ? 0.032 : 0.02) * v("hat"), 0.04);
      if (s % 2 === 0 && v("lead")) this.lead(sg, bar, s, t, "square", 0.032 * v("lead"), 2600);
    } else if (st.style === "chip") {
      // 8-bit 風（ゲーム機の音のような矩形波と三角波）: 和音を 16 分で上下に転がす・跳ねる低音・短い雑音の刻み・1 オクターブ上の短く切る旋律
      const arp = [0, 1, 2, 1];
      if (v("stab")) this.pluck("stab", chord.tones[arp[s % 4] % chord.tones.length] + 12, t, STEP * 0.8, "square", 0.011 * v("stab"), 3200);
      if (s % 4 === 0 && v("bass")) this.pluck("bass", chord.root + 12 + (s % 8 === 4 ? 12 : 0), t, STEP * 1.8, "triangle", 0.14 * v("bass"));
      if (s % 2 === 1 && v("hat")) this.burst("hat", t, "highpass", 7000, 0.7, 0.014 * v("hat"), 0.025);
      if ((s === 0 || s === 8) && v("kick")) this.burst("kick", t, "lowpass", 300, 0.8, 0.12 * v("kick"), 0.06);
      if (s % 2 === 0 && v("lead")) this.chipLead(sg, bar, s, t, 0.026 * v("lead"));
    } else if (st.style === "news") {
      // 声の後ろで邪魔にならないよう、小さく丸く
      if (s === 0 && v("keys")) for (const m of chord.tones) this.keys(m, t, STEP * 16, 0.014 * v("keys"), 2.6);
      if (s === 0 && v("bass")) this.pluck("bass", chord.root, t, STEP * 15, "sine", 0.08 * v("bass"), undefined, true);
    } else {
      if (s === 0 && v("keys")) for (const m of chord.tones) this.keys(m, t, STEP * 16, 0.028 * v("keys"), 2.2);
      // 鈴は決まった手順で、まばらに（同じ曲なら同じ所）
      if (v("bell") && s % 2 === 1 && hash(sg.index * 131 + sg.key, n) / 4294967296 < 0.1) {
        const m = chord.tones[hash(sg.index, n, 7) % chord.tones.length] + 24;
        this.bell("bell", m, t, 0.018 * v("bell"));
      }
      if (s === 0 && v("bass")) this.pluck("bass", chord.root, t, STEP * 15, "sine", 0.16 * v("bass"), undefined, true);
      if (s % 4 === 2 && v("hat")) this.burst("hat", t, "highpass", 8000, 0.7, 0.012 * v("hat"), 0.03);
      if (s % 2 === 0 && v("lead")) this.lead(sg, bar, s, t, "sine", 0.05 * v("lead"));
    }
  }

  private count(l: RadioLayer) {
    this.notes[l]++;
  }

  /** 旋律の 8 分音符 1 つ（伸ばす分を数えて長さにする） */
  private lead(sg: RadioSong, bar: number, s: number, t: number, wave: OscillatorType, peak: number, cut?: number) {
    const row = sg.melody[bar];
    const m = row[s / 2];
    if (m <= 0) return;
    let len = 1;
    while (s / 2 + len < 8 && row[s / 2 + len] === -2) len++;
    this.pluck("lead", m, t, sg.step * 2 * len, wave, peak, cut, true);
  }

  /** 8-bit 風の旋律の 8 分音符 1 つ（1 オクターブ上の矩形波。伸ばす音も短めに切って跳ねさせる） */
  private chipLead(sg: RadioSong, bar: number, s: number, t: number, peak: number) {
    const row = sg.melody[bar];
    const m = row[s / 2];
    if (m <= 0) return;
    let len = 1;
    while (s / 2 + len < 8 && row[s / 2 + len] === -2) len++;
    this.pluck("lead", m + 12, t, sg.step * (len > 1 ? 2 * len - 0.5 : 1.5), "square", peak, 4200);
  }

  /** 柔らかい鍵盤（正弦波と 1 オクターブ上の弱い音。打った後に減る） */
  private keys(midi: number, t: number, len: number, peak: number, decay: number, layer: RadioLayer = "keys") {
    const ctx = this.ctx;
    const dest = this.layers.get(layer)!;
    const end = t + len;
    for (const [mul, amp] of [[1, 1], [2, 0.2], [3, 0.05]] as const) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = hz(midi) * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * amp, t + 0.01);
      g.gain.setTargetAtTime(0.0001, t + 0.02, decay * (mul === 1 ? 0.5 : 0.25));
      g.gain.setTargetAtTime(0.0001, end, 0.15);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(end + 0.8);
    }
    this.count(layer);
  }

  private bell(layer: RadioLayer, midi: number, t: number, peak: number) {
    const ctx = this.ctx;
    for (const [mul, amp] of [[1, 1], [2.76, 0.25]] as const) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = hz(midi) * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * amp, t + 0.005);
      g.gain.setTargetAtTime(0.0001, t + 0.01, mul === 1 ? 0.5 : 0.15);
      o.connect(g).connect(this.layers.get(layer)!);
      o.start(t);
      o.stop(t + 2.5);
    }
    this.count(layer);
  }

  private pluck(layer: RadioLayer, midi: number, t: number, len: number, type: OscillatorType, peak: number, cut?: number, soft = false) {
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
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = cut;
      o.connect(f);
      node = f;
    }
    node.connect(g).connect(this.layers.get(layer)!);
    o.start(t);
    o.stop(t + len + 0.25);
    this.count(layer);
  }

  private kick(t: number, peak: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(this.layers.get("kick")!);
    o.start(t);
    o.stop(t + 0.25);
    this.count("kick");
  }

  private burst(layer: RadioLayer, t: number, type: BiquadFilterType, freq: number, q: number, peak: number, len: number) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, peak), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(this.layers.get(layer)!);
    src.start(t, Math.random() * 0.2);
    src.stop(t + len + 0.02);
    this.count(layer);
  }

  /** 曲の間の下地: 次の曲の初めの和音を、ごく小さく長く鳴らす（声の後ろ） */
  private bed(id: StationId, next: number, t: number) {
    const sg = song(id, next);
    if (STATIONS[id].style === "chip") {
      // 8-bit 風の下地（雑学の語りの後ろ。2026-12-03 ユーザーの指定「うっすら残す」）: 和音を 8 分で上下に転がす小さな矩形波と、拍ごとの三角波の低音。
      // BED_S（4 秒）ごとに次の曲の和音を 1 つずつ進める
      const chord = sg.chords[this.bedN++ % sg.chords.length];
      const up = [0, 1, 2, 1, 0, 2, 1, 2];
      for (let i = 0; i < 16; i++) this.pluck("bed", chord.tones[up[i % 8] % chord.tones.length] + 12, t + i * (BED_S / 16), BED_S / 16 * 0.7, "square", 0.0045, 2600);
      for (let i = 0; i < 4; i++) this.pluck("bed", chord.root + 12, t + i * (BED_S / 4), BED_S / 4 * 0.5, "triangle", 0.035);
      return;
    }
    const chord = sg.chords[0];
    for (const m of chord.tones) this.keys(m, t, BED_S + 0.6, 0.011, 2.4, "bed");
    this.pluck("bed", chord.root + 12, t, BED_S * 0.9, "sine", 0.03, undefined, true);
  }

  /** 声を流している間は下地を小さくする（at は AudioContext の秒） */
  duck(on: boolean, at = this.ctx.currentTime) {
    const level = on ? 0.35 : 1;
    this.layers.get("bed")!.gain.setTargetAtTime(level, Math.max(at, this.ctx.currentTime), 0.15);
    const ms = Math.max(0, (at - this.ctx.currentTime) * 1000);
    setTimeout(() => (this.bedLevel = level), ms);
  }

  /** 確認用: 下地の大きさ */
  get bedGain(): number {
    return this.bedLevel;
  }

  /** 曲の頭が来る前に、曲の間の下地を止める */
  private endBed(t: number) {
    const g = this.layers.get("bed")!.gain;
    g.setTargetAtTime(0, t - 0.6, 0.2);
    g.setTargetAtTime(this.bedLevel, t + 0.5, 0.05);
  }

  /** 局の合図（曲の間に 1 回。局ごとに違う 3〜4 音） */
  private jingle(t: number) {
    const id = this.station;
    if (!id) return;
    const st = STATIONS[id];
    const key = (st.keys[0] % 12) + 72;
    if (st.style === "chip") {
      // 8-bit 風の合図（短い矩形波を駆け上がる）
      st.jingle.forEach((d, i) => this.pluck("jingle", key + d, t + i * 0.09, 0.14, "square", 0.03, 4000));
      return;
    }
    const gapS = st.style === "night" ? 0.32 : st.style === "pop" ? 0.14 : 0.2;
    st.jingle.forEach((d, i) => this.bell("jingle", key + d, t + i * gapS, 0.05));
  }

  /** 選局の雑音（短い） */
  private static(t: number) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1400;
    f.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.03, t + 0.03);
    g.gain.setTargetAtTime(0.0001, t + TUNE_S - 0.1, 0.05);
    src.connect(f).connect(g).connect(this.out);
    src.start(t);
    src.stop(t + TUNE_S + 0.1);
  }
}
