// ラジオの曲の間に話す台詞を、台本から選んで並べる（声の草案 3 章・13.1）。WebAudio・DOM に依存しない純粋な関数。
// 声を流すのは radio-voice.ts。台本は scripts/radio-voice-build.mjs が public/radio/voice/script.json に書き出す。
// - ふつうの曲の間: 合図 → 声 1（その時の話題）→ … → 次の曲の紹介（曲の頭の少し前に終わるように置く）
// - 長い曲の間（radio.ts の gapAfter）: 合図 → トーク（話し手と相方）→ … → 次の曲の紹介
// 選ぶ乱数は局・何巡り目・曲の番号から決める（同じ条件なら、ほかの人とも同じ台詞）。最近使った物は避ける。

import { hashString } from "../shared/world/hash.ts";
import { type RadioInfo, SONGS_PER_STATION, type StationId, type WeatherCode, GAP_S } from "./radio.ts";

export type Speaker = "host" | "partner";
export type TimeBand = "morning" | "noon" | "evening" | "night" | "late";

export interface ScriptLine {
  id: string;
  station: StationId;
  kind: "ident" | "time" | "weather_now" | "weather_change" | "goals" | "ride" | "song_intro";
  when?: string;
  text: string;
  en: string;
}
export interface ScriptTalk {
  id: string;
  station: StationId;
  kind: "talk";
  when: "mail" | "town" | "song" | "delivery";
  fit?: { time?: TimeBand[]; weather?: WeatherCode[]; season?: ("snow" | "green")[] };
  parts: { speaker: Speaker; text: string; en: string }[];
}
export interface RadioScript {
  version: number;
  /** 局ごとの話し手と相方の名前 */
  names: Record<StationId, Record<Speaker, { ja: string; en: string }>>;
  lines: (ScriptLine | ScriptTalk)[];
}

/** 曲の間に置く声 1 つ */
export interface VoiceCue {
  /** 声のファイルの名前（public/radio/voice/{局}/{key}.m4a） */
  key: string;
  /** 曲の間の始まりからの秒 */
  at: number;
  /** 長さ（秒） */
  dur: number;
  speaker: Speaker;
  text: { ja: string; en: string };
}

/** 前の曲の間の様子（話題の変わり目を知るため。聞いている人ごと） */
export interface BreakMemo {
  band: TimeBand | null;
  next: WeatherCode | null;
  allDone: boolean;
  /** 何回目の曲の間か（3 回に 1 回の名乗り・話題の回し） */
  count: number;
  /** 最近使った台詞（新しい順） */
  recent: string[];
}
export const newMemo = (): BreakMemo => ({ band: null, next: null, allDone: false, count: 0, recent: [] });

/** 合図が鳴り終わって声を始める時（曲の間の始まりからの秒。合図は 0.6 秒から 3〜4 音） */
export const VOICE_FROM_S = 2.0;
/** 声と声の間（秒） */
export const VOICE_SPACE_S = 0.4;
/** トークの発言の間（秒） */
export const PART_SPACE_S = 0.3;
/** 曲の紹介を終えてから曲の頭までの秒 */
export const INTRO_LEAD_S = 0.6;
/** 避ける最近の台詞の数 */
const RECENT = 10;

export function timeBand(hour: number): TimeBand {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h < 5) return "late";
  if (h < 10) return "morning";
  if (h < 16) return "noon";
  if (h < 19) return "evening";
  return "night";
}

/** 読み込めていない声の長さの見込み（文字の数から。声を切っている時の字幕の長さにも使う） */
export function estimateDur(text: string): number {
  return Math.max(1.5, [...text].length * 0.17 + 0.4);
}

function choose<T extends { id: string }>(list: T[], seed: string, recent: readonly string[]): T | null {
  if (!list.length) return null;
  const fresh = list.filter((l) => !recent.includes(l.id));
  const from = fresh.length ? fresh : list;
  return from[hashString(seed) % from.length];
}

export interface PlanInput {
  script: RadioScript;
  station: StationId;
  /** 終わった曲の番号（次の曲はその次） */
  index: number;
  cycle: number;
  /** 曲の間の長さ（秒） */
  gap: number;
  info: RadioInfo;
  memo: BreakMemo;
  /** 声の長さ（目録に無ければ undefined） */
  dur: (key: string) => number | undefined;
}

/** 曲の間に話す声を選んで並べる。memo は書き換えずに次の物を返す */
export function planBreak(p: PlanInput): { cues: VoiceCue[]; memo: BreakMemo } {
  const { script, station, info } = p;
  const seed = `${station}:${p.cycle}:${p.index}`;
  const recent = p.memo.recent;
  const mine = script.lines.filter((l) => l.station === station);
  const lines = mine.filter((l): l is ScriptLine => l.kind !== "talk");
  const pick = (kind: ScriptLine["kind"], when?: string) =>
    choose(
      lines.filter((l) => l.kind === kind && (when === undefined || l.when === when)),
      `${seed}:${kind}:${when ?? ""}`,
      recent,
    );
  const len = (key: string, text: string) => p.dur(key) ?? estimateDur(text);
  const band = timeBand(info.hour);
  const allDone = !!info.goals && info.goals.all > 0 && info.goals.done >= info.goals.all;
  const used: string[] = [];

  // 次の曲の紹介（曲の頭の少し前に終わるように置く）
  const next = (p.index + 1) % SONGS_PER_STATION;
  const intro = pick("song_intro", String(next));
  const introDur = intro ? len(intro.id, intro.text) : 0;
  const introAt = p.gap - INTRO_LEAD_S - introDur;
  const cues: VoiceCue[] = [];
  let t = VOICE_FROM_S;

  if (p.gap > GAP_S) {
    // 長い曲の間: トーク。条件（fit）が今に合う物か、条件の無い物から選ぶ。入りきらない物は外す
    const season = info.snowSeason ? "snow" : "green";
    const talks = mine.filter((l): l is ScriptTalk => l.kind === "talk");
    const fits = (k: ScriptTalk) =>
      (!k.fit?.time || k.fit.time.includes(band)) && (!k.fit?.weather || (!!info.kind && k.fit.weather.includes(info.kind))) && (!k.fit?.season || k.fit.season.includes(season));
    const talkLen = (k: ScriptTalk) => k.parts.reduce((a, q, i) => a + len(`${k.id}.${i + 1}`, q.text) + (i ? PART_SPACE_S : 0), 0);
    const ok = talks.filter((k) => fits(k) && VOICE_FROM_S + talkLen(k) + VOICE_SPACE_S <= introAt);
    // 条件の付いた物（今だけ合う話）を先に
    const fitted = ok.filter((k) => k.fit && !recent.includes(k.id));
    const talk = choose(fitted.length ? fitted : ok, `${seed}:talk`, recent);
    if (talk) {
      talk.parts.forEach((q, i) => {
        const key = `${talk.id}.${i + 1}`;
        const d = len(key, q.text);
        cues.push({ key: `${station}/${key}`, at: t, dur: d, speaker: q.speaker, text: { ja: q.text, en: q.en } });
        t += d + PART_SPACE_S;
      });
      used.push(talk.id);
    }
  } else {
    // ふつうの曲の間: 声 1 を次の順で 1 つ（声の草案 3 章）
    let line: ScriptLine | null = null;
    const forecast = info.nextKind ?? null;
    if (forecast && forecast !== p.memo.next) line = pick("weather_change", forecast);
    else if (allDone && !p.memo.allDone) line = pick("goals", "all_done");
    else if (p.memo.band && band !== p.memo.band) line = pick("time", band);
    else if (p.memo.count % 3 === 0) line = pick("ident");
    else {
      const turn = Math.floor(p.memo.count / 3) + p.memo.count;
      const opts: (() => ScriptLine | null)[] = [
        () => (info.kind ? pick("weather_now", info.kind) : null),
        () => (info.goals && !allDone ? pick("goals", info.goals.done > 0 ? "some" : "none") : null),
        () => pick("ride", hashString(`${seed}:ride`) % 2 ? "any" : info.car ? "car" : "bike"),
        () => pick("time", band),
      ];
      for (let k = 0; k < opts.length && !line; k++) line = opts[(turn + k) % opts.length]();
    }
    if (line) {
      const d = len(line.id, line.text);
      // 曲の紹介と重なるなら声 1 を落とす
      if (!intro || t + d + VOICE_SPACE_S <= introAt) {
        cues.push({ key: `${station}/${line.id}`, at: t, dur: d, speaker: "host", text: { ja: line.text, en: line.en } });
        used.push(line.id);
        t += d + VOICE_SPACE_S;
      }
    }
  }
  if (intro && introAt >= t - VOICE_SPACE_S + PART_SPACE_S) {
    cues.push({ key: `${station}/${intro.id}`, at: introAt, dur: introDur, speaker: "host", text: { ja: intro.text, en: intro.en } });
    used.push(intro.id);
  }
  return {
    cues,
    memo: {
      band,
      next: info.nextKind ?? null,
      allDone,
      count: p.memo.count + 1,
      recent: [...used.reverse(), ...recent].slice(0, RECENT),
    },
  };
}
