// ラジオの話し手の声を流す係（声の草案 8 章・10 章）。前もって作った音声（public/radio/voice）を WebAudio で鳴らす。
// - 局を初めて点けた時に、台本（script.json）・目録（manifest.json）と、その局の声を後ろで読み込む（1 局 約 3 MB）
// - 雑学の局は全部を読まない（1 本 約 0.5 MB・数十本）。今と次の曲の間に語る本だけを読み、それより前の本は捨てる（声の草案 17 章）
// - 曲の間が来たら radio-script.ts で台詞を選び、曲の間の始まりからの時刻に置く。読み込めていない声は飛ばす（字幕だけ）
// - 声を切っている時も台詞は選ぶ（字幕に出すため）。音は置かない
// 音は BGM の系統に流す（音量は設定の BGM。ほかのアプリの音楽が流れている時は一緒に消える）。

import type { RadioBreak } from "./radio-synth.ts";
import { type RadioInfo, STATIONS, type StationId, gapAfter, radioAt, radioClock } from "./radio.ts";
import { type BreakMemo, type RadioScript, type VoiceCue, newMemo, pickTrivia, planBreak } from "./radio-script.ts";
import { res } from "../res.ts";
import { lang } from "../shared/i18n.ts";

interface Manifest {
  version: number;
  credits: string[];
  items: Record<string, { dur: number }>;
}
/** 英語の声の目録（public/radio/voice-en/manifest.json）。sourceVersion は元にした日本語の版 */
interface EnglishManifest {
  version: string;
  sourceVersion: number;
  credits: string[];
  items: Record<string, { dur: number }>;
}

const BASE = res("radio/voice/");
/**
 * 英語の声（2026-12-06。Codex の Dot が Kokoro-82M で作った。声の草案 21 章）。言語が英語の時だけ読む。
 * 日本語の時は英語の目録も声も読まない（日本語で遊ぶ人に英語の声を流さない。ユーザーの指定）。
 * 英語の目録の元の版が日本語の台本・目録の版と違う時（日本語を作り直した後など）は、英語の目録を使わず日本語の声を流す
 */
const EN_BASE = res("radio/voice-en/");

const getJson = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
/** 同時に読み込む数 */
const PARALLEL = 4;
/** 声の大きさ（曲と釣り合わせる。BGM の系統の中で） */
const VOICE_GAIN = 0.9;

/** 開いた声を持っておく長さ (s)【初期値】（1 回の曲の間の語りが入る長さ。約 35MB） */
const DECODED_KEEP_S = 180;

export class RadioVoice {
  readonly out: GainNode;
  /** 声を流す（設定の「ラジオの声」） */
  enabled = true;
  script: RadioScript | null = null;
  manifest: Manifest | null = null;
  /** 英語の声の目録（英語の時に読めて、版が合った時だけ） */
  english: EnglishManifest | null = null;
  /**
   * 読み込んだ声は圧縮したまま（m4a のバイト）持ち、鳴らす前に開く（2026-12-04）。前は読み込んだ声を全部開いて（1 秒 192KB）持ち続け、
   * ニュースの局だけで約 250MB、潮風で約 185MB になり、長く遊ぶと iPhone でアプリが落ちる元になっていた（ユーザーの報告「30 分〜1 時間でホーム画面に飛ばされる」）
   */
  private bytes = new Map<string, ArrayBuffer>();
  /** 開いた声（鳴らす分だけ。DECODED_KEEP_S 秒を超えたら古い物から捨てる） */
  private buffers = new Map<string, AudioBuffer>();
  /** 開いている途中の声 */
  private decoding = new Map<string, Promise<AudioBuffer | null>>();
  private wanted = new Set<StationId>();
  private memo = new Map<StationId, BreakMemo>();
  private playing: AudioBufferSourceNode[] = [];
  /** 置く時に声がまだ読めていなかった台詞（読めた時に、まだ先なら置く。雑学の本を局を点けた直後に読む時など） */
  private waiting: { key: string; at: number }[] = [];
  private meta: Promise<void> | null = null;
  /** 確認用: 鳴らした声の数・飛ばした（読み込めていない）数・読み込みに失敗した数 */
  readonly count = { played: 0, skipped: 0, failed: 0 };
  /** 曲の間の知らせの材料（雑学の本を季節で差し替えるのに使う。sound.ts が入れる） */
  info: () => RadioInfo | null = () => null;
  /** 確認用: 雑学の局で読み込んである本 */
  triviaLoaded: string[] = [];
  /** 雑学の局で今持っておく声（これに無い声は、読み終えても捨てる。前の読み込みが後から届いた時のため） */
  private triviaKeep: Set<string> | null = null;

  constructor(private ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = VOICE_GAIN;
  }

  /** 読み込んだ声の数 */
  get loaded(): number {
    return this.bytes.size;
  }

  /** 確認用: 開いて持っている声の長さ (s) */
  get decodedSeconds(): number {
    let t = 0;
    for (const b of this.buffers.values()) t += b.duration;
    return t;
  }

  /** 声を開く（開いた物は覚える。古い物から捨てて DECODED_KEEP_S 秒までにする） */
  private decode(key: string): Promise<AudioBuffer | null> {
    const have = this.buffers.get(key);
    if (have) {
      // 使った物を新しい側へ
      this.buffers.delete(key);
      this.buffers.set(key, have);
      return Promise.resolve(have);
    }
    const busy = this.decoding.get(key);
    if (busy) return busy;
    const raw = this.bytes.get(key);
    if (!raw) return Promise.resolve(null);
    // decodeAudioData はバイトを手放す（detach）ので、写しを渡す
    const p = this.ctx
      .decodeAudioData(raw.slice(0))
      .then((b) => {
        this.buffers.set(key, b);
        let total = this.decodedSeconds;
        for (const [k, v] of this.buffers) {
          if (total <= DECODED_KEEP_S || k === key) break;
          this.buffers.delete(k);
          total -= v.duration;
        }
        return b;
      })
      .catch(() => {
        this.count.failed++;
        return null;
      })
      .finally(() => this.decoding.delete(key));
    this.decoding.set(key, p);
    return p;
  }

  /** 台本と目録を読む（1 回だけ） */
  private loadMeta(): Promise<void> {
    this.meta ??= (async () => {
      const en = lang() === "en";
      const [s, m, e] = await Promise.all([
        getJson(`${BASE}script.json`),
        getJson(`${BASE}manifest.json`),
        en ? getJson(`${EN_BASE}manifest.json`).catch(() => null) : Promise.resolve(null),
      ]);
      this.script = s as RadioScript;
      this.manifest = m as Manifest;
      const ok = en && e && typeof e.version === "string" && e.items && e.sourceVersion === m.version && e.sourceVersion === s.version;
      this.english = ok ? (e as EnglishManifest) : null;
    })().catch((e) => {
      this.meta = null;
      throw e;
    });
    return this.meta;
  }

  /** 声の長さ (s)。英語の声がある台詞は英語の長さ */
  private dur(k: string): number | undefined {
    return (this.english?.items[k] ?? this.manifest?.items[k])?.dur;
  }

  /** 声のファイルの場所。英語の声は、英語の時に英語の目録にある台詞だけ */
  private url(station: StationId, k: string): string {
    if (this.english?.items[k] && lang() === "en") return `${EN_BASE}${station}/${k}.m4a?v=${encodeURIComponent(this.english.version)}`;
    return `${BASE}${station}/${k}.m4a?v=${this.manifest!.version}`;
  }

  /** 局の台本と声を後ろで読み込む（点けた時に呼ぶ） */
  async prepare(station: StationId) {
    if (this.wanted.has(station)) {
      // 雑学の局は、点け直した時に今の位置の本を読み直す（前に点けた時の本は古い）
      if (STATIONS[station].program === "trivia" && this.enabled && this.manifest) await this.fetchVoices(station);
      return;
    }
    this.wanted.add(station);
    try {
      await this.loadMeta();
    } catch {
      this.wanted.delete(station);
      return;
    }
    if (!this.enabled) return;
    await this.fetchVoices(station);
  }

  private async fetchVoices(station: StationId) {
    if (STATIONS[station].program === "trivia") {
      // 今流れている曲の後の曲の間と、その次の曲の間に語る本
      const i = radioAt(station, radioClock()).song.index;
      return this.fetchTrivia(station, [i, i + 1]);
    }
    const keys = Object.keys(this.manifest?.items ?? {}).filter((k) => k.startsWith(`${station}.`) && !this.bytes.has(`${station}/${k}`));
    return this.fetchKeys(station, keys);
  }

  /** 雑学の局: indexes 番目の曲の後に語る本の声を読み、それ以外の本の声は捨てる（覚えておくと 1 本で約 25 MB になる） */
  private async fetchTrivia(station: StationId, indexes: number[]) {
    const info = this.info();
    if (!this.script || !info) return;
    const dur = (k: string) => this.dur(k);
    const ids = indexes.map((i) => pickTrivia(this.script!, i, gapAfter(station, i), info, dur)).filter((t) => !!t);
    const keep = new Set(ids.flatMap((t) => t.parts.map((_, n) => `${station}/${t.id}.${n + 1}`)));
    this.triviaKeep = keep;
    for (const k of [...this.bytes.keys()]) if (k.startsWith(`${station}/`) && !keep.has(k)) this.bytes.delete(k);
    for (const k of [...this.buffers.keys()]) if (k.startsWith(`${station}/`) && !keep.has(k)) this.buffers.delete(k);
    this.triviaLoaded = ids.map((t) => t.id);
    const keys = [...keep].map((k) => k.slice(station.length + 1)).filter((k) => this.dur(k) !== undefined && !this.bytes.has(`${station}/${k}`));
    return this.fetchKeys(station, keys);
  }

  private async fetchKeys(station: StationId, keys: string[]) {
    let next = 0;
    const worker = async () => {
      while (next < keys.length) {
        const k = keys[next++];
        try {
          const buf = await fetch(this.url(station, k)).then((r) => {
            if (!r.ok) throw new Error(String(r.status));
            return r.arrayBuffer();
          });
          if (STATIONS[station].program === "trivia" && !this.triviaKeep?.has(`${station}/${k}`)) continue;
          const key = `${station}/${k}`;
          this.bytes.set(key, buf);
          // 待っている台詞があれば、開いて置く
          if (this.waiting.some((w) => w.key === key)) void this.decode(key).then((b) => b && this.late(key, b));
        } catch {
          this.count.failed++;
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
  }

  /** 声を入・切する。入れた時は点けている局の声を読み込む */
  setEnabled(on: boolean, station: StationId | null) {
    this.enabled = on;
    if (!on) this.stop();
    else if (station && this.manifest) void this.fetchVoices(station);
  }

  /** 曲の間が来た: 台詞を選び、声を置く。字幕に使う台詞を返す（台本がまだ無ければ空） */
  onBreak(station: StationId, b: RadioBreak, info: RadioInfo): VoiceCue[] {
    if (!this.script) return [];
    this.out.gain.setValueAtTime(VOICE_GAIN * (STATIONS[station].voiceLevel ?? 1), this.ctx.currentTime);
    const r = planBreak({
      script: this.script,
      station,
      index: b.index,
      cycle: b.cycle,
      gap: b.gap,
      info,
      memo: this.memo.get(station) ?? newMemo(),
      dur: (k) => this.dur(k),
    });
    this.memo.set(station, r.memo);
    // 雑学の局: 次の曲の間に語る本を、今のうちに読んでおく
    if (this.enabled && STATIONS[station].program === "trivia") void this.fetchTrivia(station, [b.index, b.index + 1]);
    if (this.enabled) {
      for (const c of r.cues) {
        // 字幕だけの行（声が無い）
        if (!c.key) continue;
        const buf = this.buffers.get(c.key);
        const at = b.at + c.at;
        if (at < this.ctx.currentTime) {
          this.count.skipped++;
          continue;
        }
        if (buf) {
          this.play(buf, at);
          continue;
        }
        // 開いていない声は、開けた時に間に合えば置く（最初の台詞は曲の間の 2 秒後なので、開くのは間に合う）。
        // まだ読めていない声は、読めた時に開いて置く
        this.waiting.push({ key: c.key, at });
        const key = c.key;
        if (this.bytes.has(key)) void this.decode(key).then((d) => d && this.late(key, d));
      }
    }
    return r.cues;
  }

  private play(buf: AudioBuffer, at: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.out);
    src.start(at);
    src.onended = () => (this.playing = this.playing.filter((p) => p !== src));
    this.playing.push(src);
    this.count.played++;
  }

  /** 読めた声を、待っていた台詞に置く（もう過ぎていれば飛ばす） */
  private late(key: string, buf: AudioBuffer) {
    if (!this.waiting.length) return;
    const now = this.ctx.currentTime;
    for (const w of this.waiting.filter((x) => x.key === key)) {
      if (w.at > now + 0.05) this.play(buf, w.at);
      else this.count.skipped++;
    }
    this.waiting = this.waiting.filter((x) => x.key !== key && x.at > now);
  }

  /** 置いた声を止める（局を替えた・切った時） */
  stop() {
    this.waiting = [];
    for (const s of this.playing) {
      try {
        s.stop();
      } catch {
        // まだ始まっていない・止まっている
      }
    }
    this.playing = [];
  }

  /** クレジット（ライセンスの画面とラジオのアプリに出す） */
  get credits(): string[] {
    return (this.english ?? this.manifest)?.credits ?? [];
  }
}
