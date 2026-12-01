// ラジオの話し手の声を流す係（声の草案 8 章・10 章）。前もって作った音声（public/radio/voice）を WebAudio で鳴らす。
// - 局を初めて点けた時に、台本（script.json）・目録（manifest.json）と、その局の声を後ろで読み込む（1 局 約 3 MB）
// - 曲の間が来たら radio-script.ts で台詞を選び、曲の間の始まりからの時刻に置く。読み込めていない声は飛ばす（字幕だけ）
// - 声を切っている時も台詞は選ぶ（字幕に出すため）。音は置かない
// 音は BGM の系統に流す（音量は設定の BGM。ほかのアプリの音楽が流れている時は一緒に消える）。

import type { RadioBreak } from "./radio-synth.ts";
import type { RadioInfo, StationId } from "./radio.ts";
import { type BreakMemo, type RadioScript, type VoiceCue, newMemo, planBreak } from "./radio-script.ts";

interface Manifest {
  version: number;
  credits: string[];
  items: Record<string, { dur: number }>;
}

const BASE = `${import.meta.env?.BASE_URL ?? "/"}radio/voice/`;
/** 同時に読み込む数 */
const PARALLEL = 4;
/** 声の大きさ（曲と釣り合わせる。BGM の系統の中で） */
const VOICE_GAIN = 0.9;

export class RadioVoice {
  readonly out: GainNode;
  /** 声を流す（設定の「ラジオの声」） */
  enabled = true;
  script: RadioScript | null = null;
  manifest: Manifest | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private wanted = new Set<StationId>();
  private memo = new Map<StationId, BreakMemo>();
  private playing: AudioBufferSourceNode[] = [];
  private meta: Promise<void> | null = null;
  /** 確認用: 鳴らした声の数・飛ばした（読み込めていない）数・読み込みに失敗した数 */
  readonly count = { played: 0, skipped: 0, failed: 0 };

  constructor(private ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = VOICE_GAIN;
  }

  /** 読み込んだ声の数 */
  get loaded(): number {
    return this.buffers.size;
  }

  /** 台本と目録を読む（1 回だけ） */
  private loadMeta(): Promise<void> {
    this.meta ??= (async () => {
      const [s, m] = await Promise.all([fetch(`${BASE}script.json`).then((r) => r.json()), fetch(`${BASE}manifest.json`).then((r) => r.json())]);
      this.script = s as RadioScript;
      this.manifest = m as Manifest;
    })().catch((e) => {
      this.meta = null;
      throw e;
    });
    return this.meta;
  }

  /** 局の台本と声を後ろで読み込む（点けた時に呼ぶ） */
  async prepare(station: StationId) {
    if (this.wanted.has(station)) return;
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
    const keys = Object.keys(this.manifest?.items ?? {}).filter((k) => k.startsWith(`${station}.`) && !this.buffers.has(`${station}/${k}`));
    let next = 0;
    const worker = async () => {
      while (next < keys.length) {
        const k = keys[next++];
        try {
          const buf = await fetch(`${BASE}${station}/${k}.m4a?v=${this.manifest!.version}`).then((r) => {
            if (!r.ok) throw new Error(String(r.status));
            return r.arrayBuffer();
          });
          this.buffers.set(`${station}/${k}`, await this.ctx.decodeAudioData(buf));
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
    const items = this.manifest?.items ?? {};
    const r = planBreak({
      script: this.script,
      station,
      index: b.index,
      cycle: b.cycle,
      gap: b.gap,
      info,
      memo: this.memo.get(station) ?? newMemo(),
      dur: (k) => items[k]?.dur,
    });
    this.memo.set(station, r.memo);
    if (this.enabled) {
      for (const c of r.cues) {
        // 字幕だけの行（声が無い）
        if (!c.key) continue;
        const buf = this.buffers.get(c.key);
        const at = b.at + c.at;
        if (!buf || at < this.ctx.currentTime) {
          this.count.skipped++;
          continue;
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.out);
        src.start(at);
        src.onended = () => (this.playing = this.playing.filter((p) => p !== src));
        this.playing.push(src);
        this.count.played++;
      }
    }
    return r.cues;
  }

  /** 置いた声を止める（局を替えた・切った時） */
  stop() {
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
    return this.manifest?.credits ?? [];
  }
}
