// ゲーム内ラジオ（App Store の草案 7.13）。局・曲の型と、曲を番号（種）から作る手順、実時刻から今の曲を出す手順。
// WebAudio・DOM に依存しない純粋な関数だけを置く（音を置くのは radio-synth.ts）。外部の音素材は使わず、曲は合成で作る。
// 今流れている曲は実時刻（Date.now）から決める。後で共有世界にした時、同じ局を点けた人は同じ曲の同じ所を聞ける。

import { hash, hashString } from "../shared/world/hash.ts";
import TRIVIA_PLAN from "./radio-trivia-plan.json";
import TRIVIA_PLAN_EN from "./radio-trivia-plan-en.json";
import { lang } from "../shared/i18n.ts";

// 局は 3 つ（2026-12-01 のユーザーの決定。声の草案 14 章）: 雑学の局・ニュースの局・チルの曲の局。
// お便りの局（しおかぜ便り）は 2026-12-02 に隠して雑学の局（はまなす雑学室）に替えた（声の草案 15 章・17 章）。定義と台本は残す
export type StationId = "shiokaze" | "trivia" | "news" | "chill";
/** 天気（src/shared/world/weather.ts の WeatherKind と同じ値） */
export type WeatherCode = "clear" | "cloudy" | "fog" | "rain" | "snow";
export const STATION_IDS: readonly StationId[] = ["trivia", "news", "chill"];

/** 局の性格。音の置き方（radio-synth.ts）がこれで変わる。news は読み上げの後ろの静かな下地の音だけ */
export type RadioStyle = "mellow" | "pop" | "night" | "news" | "chip";
/** 局の番組の形（話し手の声の置き方。radio-script.ts）: お便り（曲＋一言＋お便り）・ニュース（下地の音の上で読み続ける）・チル（曲だけ、たまに名乗り）・雑学（曲の間ごとに 1 本語る） */
export type Program = "letters" | "news" | "chill" | "trivia";

/** 曲の区切り（8 小節の組ごと）: 前奏（和音だけ）・A（＋低音・刻み・拍）・B（＋旋律）・後奏（和音だけで減る） */
export type Section = "intro" | "a" | "b" | "outro";

type Quality = "M" | "m" | "M7" | "m7" | "sus";
const QUALITY: Record<Quality, number[]> = { M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus: [0, 5, 7] };

export interface StationDef {
  id: StationId;
  name: { ja: string; en: string };
  style: RadioStyle;
  program: Program;
  /** 曲の間の長さ（秒） */
  gap: number;
  /** 曲の大きさの倍率（省くと 1） */
  musicLevel?: number;
  /** 声の大きさの倍率（省くと 1） */
  voiceLevel?: number;
  /**
   * 語りが中心の局（雑学。2026-12-03 ユーザーの指定）。曲は本と本の間の短い間奏（アイキャッチ。8 小節・約 11 秒）で、
   * 曲の題名は知らせない。語っている間は局の性格の下地をうっすら鳴らす。語りの途中で点けたら、今の本の次の段落から読む
   */
  talkMain?: true;
  /** トークの入る長い曲の間の長さ（秒）と、それを置く曲（その曲の後） */
  talkGap?: number;
  talkAfter?: readonly number[];
  /** 速さの幅（拍/分） */
  bpm: [number, number];
  /** 調の主音（MIDI 番号。旋律の高さの基準） */
  keys: number[];
  /** 和音の進み（4 小節。主音からの半音の数と和音の種類） */
  progs: [number, Quality][][];
  /** 曲の並び（8 小節の組ごと） */
  sections: Section[];
  /** 旋律の音の多さ（8 分音符 1 つに音を置く割合） */
  density: number;
  /** 曲の間の合図（主音からの半音の数） */
  jingle: number[];
  titles: [string, string][];
  artists: [string, string][];
}

export const STATIONS: Record<StationId, StationDef> = {
  shiokaze: {
    id: "shiokaze",
    name: { ja: "しおかぜ便り", en: "Shiokaze Letters" },
    style: "mellow",
    program: "letters",
    // 曲の間（14 秒）: 合図・一言・曲の紹介。2 曲に 1 回の長い曲の間（64 秒）: お便りのトーク（発言の間を 1 秒あけて、約 50 秒まで）・曲の紹介
    gap: 14,
    talkGap: 64,
    talkAfter: [1, 3, 5, 7],
    bpm: [70, 84],
    keys: [62, 65, 67, 60],
    progs: [
      [[0, "M7"], [5, "M7"], [0, "M7"], [5, "M7"]],
      [[2, "m7"], [7, "M"], [0, "M7"], [9, "m7"]],
      [[5, "M7"], [4, "m7"], [2, "m7"], [7, "sus"]],
      [[0, "M7"], [9, "m7"], [2, "m7"], [7, "M"]],
    ],
    sections: ["intro", "a", "b", "b", "outro"],
    density: 0.42,
    jingle: [0, 4, 7, 12],
    titles: [
      ["朝の港", "Morning Harbor"],
      ["坂の上の喫茶", "Café up the Slope"],
      ["夕凪", "Evening Calm"],
      ["洗濯日和", "Laundry Weather"],
      ["灯台まで", "To the Lighthouse"],
      ["午後の窓", "Afternoon Window"],
      ["青い自転車", "Blue Bicycle"],
      ["潮だまり", "Tide Pool"],
    ],
    artists: [
      ["潮見ハル", "Haru Shiomi"],
      ["波止場トリオ", "Pier Trio"],
      ["小森ナギ", "Nagi Komori"],
    ],
  },
  trivia: {
    id: "trivia",
    name: { ja: "はまなす雑学室", en: "Hamanasu Trivia Room" },
    // 8-bit 風のかわいい音（2026-12-03 ユーザーの指定「雑学研究室みたいな 8-bit 風のピコピコかわいい BGM」）
    style: "chip",
    program: "trivia",
    // 曲の間に雑学を 1 本（2〜3 分）。曲の間の長さは本の長さで決まる（gapAfter）。gap は台本の無い時だけ。
    // 曲は本と本の間の間奏（talkMain。8 小節を速めに、約 11 秒）。語り終えてから次を語り始めるまで 約 15 秒（2.5＋間奏＋2）
    gap: 14,
    talkMain: true,
    bpm: [176, 188],
    keys: [60, 62, 65, 67],
    progs: [
      [[0, "M"], [7, "M"], [9, "m"], [5, "M"]],
      [[0, "M"], [5, "M"], [7, "M"], [0, "M"]],
      [[5, "M"], [7, "M"], [4, "m"], [9, "m"]],
      [[0, "M"], [9, "m"], [5, "M"], [7, "sus"]],
    ],
    sections: ["b"],
    density: 0.6,
    jingle: [0, 4, 7, 12],
    titles: [
      ["朝の港", "Morning Harbor"],
      ["坂の上の喫茶", "Café up the Slope"],
      ["夕凪", "Evening Calm"],
      ["洗濯日和", "Laundry Weather"],
      ["灯台まで", "To the Lighthouse"],
      ["午後の窓", "Afternoon Window"],
      ["青い自転車", "Blue Bicycle"],
      ["潮だまり", "Tide Pool"],
    ],
    artists: [
      ["潮見ハル", "Haru Shiomi"],
      ["波止場トリオ", "Pier Trio"],
      ["小森ナギ", "Nagi Komori"],
    ],
  },
  news: {
    id: "news",
    name: { ja: "はまなす島ニュース", en: "Hamanasu Island News" },
    style: "news",
    program: "news",
    // 「曲」は読み上げの後ろで鳴る静かな下地の音（約 85 秒）。題名はその間に読む中身（コーナー）。
    // 曲の間（5 秒）に合図を鳴らし、次のコーナーの読み上げを曲の間から下地の終わりまで並べる（radio-script.ts）
    gap: 5,
    bpm: [64, 70],
    keys: [60, 62, 57, 65],
    progs: [
      [[0, "M7"], [5, "M7"], [9, "m7"], [5, "M7"]],
      [[2, "m7"], [5, "M7"], [0, "M7"], [7, "sus"]],
      [[5, "M7"], [0, "M7"], [5, "M7"], [7, "sus"]],
      [[9, "m7"], [5, "M7"], [2, "m7"], [7, "sus"]],
    ],
    sections: ["a", "a", "b"],
    density: 0,
    jingle: [0, 7, 12],
    titles: [
      ["島の話題", "Island news"],
      ["天気と道", "Weather and roads"],
      ["島の話題", "Island news"],
      ["景況", "Business"],
      ["島の話題", "Island news"],
      ["天気と道", "Weather and roads"],
      ["島の話題", "Island news"],
      ["景況", "Business"],
    ],
    artists: [["はまなす島ニュース", "Hamanasu Island News"]],
  },
  chill: {
    id: "chill",
    name: { ja: "まどろみ", en: "Madoromi" },
    style: "night",
    program: "chill",
    // 曲の間（7 秒）は合図だけ。3 回に 1 回、話し手が小声で名乗る
    gap: 7,
    // 静かな曲に対して時報などの声が大きく聞こえるので、曲を上げて声を下げる（2026-12-03 のユーザーの指定。iPhone で聞いて）
    musicLevel: 1.3,
    voiceLevel: 0.6,
    bpm: [60, 72],
    keys: [57, 60, 62, 55],
    progs: [
      [[0, "M7"], [9, "m7"], [5, "M7"], [7, "sus"]],
      [[9, "m7"], [5, "M7"], [2, "m7"], [4, "m7"]],
      [[0, "M7"], [4, "m7"], [5, "M7"], [5, "M7"]],
      [[2, "m7"], [5, "M7"], [9, "m7"], [7, "sus"]],
    ],
    sections: ["a", "b", "b", "outro"],
    density: 0.26,
    jingle: [12, 7, 4],
    titles: [
      ["街灯", "Streetlight"],
      ["最終バス", "Last Bus"],
      ["眠らない港", "Harbor Awake"],
      ["雪の音", "Sound of Snow"],
      ["遠い踏切", "Distant Crossing"],
      ["月の坂", "Moon Slope"],
      ["午前二時", "2 A.M."],
      ["静かな交差点", "Quiet Crossing"],
    ],
    artists: [
      ["夜光", "Yakoh"],
      ["霧島レイ", "Rei Kirishima"],
      ["灯", "Akari"],
    ],
  },
};

/** 1 局の曲の数【初期値】 */
export const SONGS_PER_STATION = 8;
/** 1 組の小節の数 */
export const BARS = 8;

// ---- 雑学の局の並び（声の草案 17 章） ----
// 曲の間ごとに雑学を 1 本語る。曲の間の長さは、その本の声の長さで決める（ほかの局のように決め打ちにしない）。
// 声を読む前に並びを決められるよう、本ごとの段落の長さはアプリに入れておく（radio-trivia-plan.json。scripts/radio-voice-build.mjs が書く）。
// 並び: 本を決まった手順で混ぜた順に回す。1 巡り = 曲 8 × 本 N の組（曲の番号は 0〜8N-1。曲は番号 % 8、本は番号 % N）。
// 1 巡りの長さは決まっているので、実時刻から今の位置を決められる（同じ局を点けた人は同じ本の同じ所を聞く）

/** 合図の後、語り始めるまで（秒）。radio-script.ts の VOICE_FROM_S と同じ */
export const TRIVIA_HEAD_S = 2.0;
/** 段落と段落の間（秒）【初期値】 */
export const TRIVIA_PARA_S = 1.4; // 2026-12-03 のユーザーの指定「一文ごとに少し間を」で 0.8 から延ばした
/** 語り終えてから次の曲まで（秒）【初期値】 */
export const TRIVIA_TAIL_S = 2.5;

export interface TriviaFit {
  time?: string[];
  season?: string[];
}
/** 雑学の本の並びに使う物（段落ごとの声の長さ） */
export interface TriviaPlanPiece {
  id: string;
  fit?: TriviaFit;
  parts: number[];
}

/** 段落の長さの並びから、曲の間の長さ（秒） */
export function triviaGap(parts: readonly number[]): number {
  return TRIVIA_HEAD_S + parts.reduce((a, d) => a + d, 0) + TRIVIA_PARA_S * Math.max(0, parts.length - 1) + TRIVIA_TAIL_S;
}

/** 雑学の本の順（決まった手順で混ぜる。本が増えると順も替わる） */
export const TRIVIA_ORDER: readonly TriviaPlanPiece[] = [...(TRIVIA_PLAN.pieces as TriviaPlanPiece[])].sort(
  (a, b) => hashString(`trivia-order:${a.id}`) - hashString(`trivia-order:${b.id}`) || (a.id < b.id ? -1 : 1),
);

// 英語のラジオ（2026-12-06。Codex の Dot の受け渡し 2026-12-06-radio-en。声の草案 21 章）。
// 英語の時だけ使う。日本語の時は TRIVIA_ORDER をそのまま使い、日本語の局の進み方は前と同じ。
// 英語の版の元（sourceVersion）が日本語の版と違えば、英語の並びは日本語と同じにする（古い長さで曲の間を決めない）。
const EN_FRESH = TRIVIA_PLAN_EN.sourceVersion === TRIVIA_PLAN.version;
const EN_PARTS = new Map((EN_FRESH ? TRIVIA_PLAN_EN.pieces : []).map((p) => [p.id, p.parts]));
/** 英語では語らない本（日本語の言葉・食べ物が分からないと伝わらない 11 本） */
const EN_EXCLUDED = new Set(EN_FRESH ? TRIVIA_PLAN_EN.excluded : []);
/** 今の言語で語ってよい本か */
export function triviaAllowed(id: string): boolean {
  return lang() !== "en" || !EN_EXCLUDED.has(id);
}
const TRIVIA_ORDER_EN: readonly TriviaPlanPiece[] = TRIVIA_ORDER.filter((p) => !EN_EXCLUDED.has(p.id)).map((p) => {
  const en = EN_PARTS.get(p.id);
  if (!en || en.length !== p.parts.length) return p;
  // 英語の声を読めずに日本語の声へ戻っても曲にかぶらないよう、長い方の間を取る
  return triviaGap(en) >= triviaGap(p.parts) ? { ...p, parts: en } : p;
});

const mod = (i: number, n: number) => ((i % n) + n) % n;

/** index 番目の曲の後に語る雑学の本（並びの上の本。季節に合わない時の差し替えは radio-script.ts） */
export function triviaAt(index: number): TriviaPlanPiece | null {
  const order = lang() === "en" ? TRIVIA_ORDER_EN : TRIVIA_ORDER;
  return order.length ? order[mod(index, order.length)] : null;
}

/** 局の 1 巡りの曲の数（雑学の局は 曲 8 × 本の数） */
export function slotsOf(station: StationId): number {
  const length = (lang() === "en" ? TRIVIA_ORDER_EN : TRIVIA_ORDER).length;
  return STATIONS[station].program === "trivia" && length ? SONGS_PER_STATION * length : SONGS_PER_STATION;
}

/** index 番目の曲の後が、トークの入る長い曲の間か */
export function isTalkGap(station: StationId, index: number): boolean {
  return !!STATIONS[station].talkAfter?.includes(mod(index, SONGS_PER_STATION));
}

/**
 * index 番目の曲の後の曲の間（秒）。局ごとに決め打ち（声の長さで延び縮みさせない。実時刻で並びを決めるため）。声の草案 3 章・13.1・14 章。
 * 雑学の局は、その曲の後に語る本の長さ（声の草案 17 章）
 */
export function gapAfter(station: StationId, index: number): number {
  const st = STATIONS[station];
  if (st.program === "trivia") {
    const p = triviaAt(index);
    if (p) return triviaGap(p.parts);
  }
  return isTalkGap(station, index) ? (st.talkGap ?? st.gap) : st.gap;
}

export interface RadioSong {
  station: StationId;
  /** 局の中の番号（0〜SONGS_PER_STATION-1） */
  index: number;
  title: { ja: string; en: string };
  artist: { ja: string; en: string };
  bpm: number;
  key: number;
  /** 小節ごとの和音（MIDI 番号。主音の周り）と低音 */
  chords: { tones: number[]; root: number }[];
  /** 旋律（小節ごとに 8 分音符 8 つ。-1 は休み、-2 は前の音を伸ばす） */
  melody: number[][];
  sections: Section[];
  /** 16 分音符 1 つの長さ（秒） */
  step: number;
  /** 曲の長さ（秒） */
  dur: number;
}

/** 決まった手順の乱数（種が同じなら同じ並び。0 以上 1 未満） */
function rng(seed: number) {
  let n = 0;
  return () => hash(seed, n++) / 4294967296;
}

const PENTA = [0, 2, 4, 7, 9];

/** 局の n 番目の曲を作る（同じ局・番号なら同じ曲） */
export function makeSong(station: StationId, index: number): RadioSong {
  const st = STATIONS[station];
  const i = mod(index, slotsOf(station));
  // 曲そのもの（題・音）は 8 曲を回す。雑学の局の番号は 8 曲 × 本の数まであるので、曲は番号 % 8 で作る
  const m = i % SONGS_PER_STATION;
  const r = rng(hashString(`radio:${station}:${m}`));
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const bpm = st.bpm[0] + Math.round(r() * (st.bpm[1] - st.bpm[0]));
  const key = pick(st.keys);
  const prog = pick(st.progs);
  const artist = pick(st.artists);
  // 8 小節: 進みを 2 回。2 回目の終わりは主音へ戻る和音にする（終わった感じを出す）
  const bars = [...prog, ...prog.slice(0, 3), [0, prog[0][1] === "m" || prog[0][1] === "m7" ? "M" : prog[0][1]] as [number, Quality]];
  const chords = bars.map(([deg, q]) => {
    // 和音は主音の 1 オクターブ下あたりに置き、高すぎる時は下げる
    let base = key - 12 + deg;
    if (base > key - 5) base -= 12;
    return { tones: QUALITY[q].map((x) => base + 12 + x), root: base - 12 };
  });
  // 旋律: 陽音階（5 つの音）を 2 オクターブ、主音の上に並べる
  const scale: number[] = [];
  for (let o = 0; o < 2; o++) for (const p of PENTA) scale.push(key + 12 * o + p);
  scale.push(key + 24);
  let at = Math.floor(scale.length / 3);
  const melody: number[][] = [];
  for (let b = 0; b < BARS; b++) {
    const row: number[] = [];
    const tones = chords[b].tones.map((m) => ((m % 12) + 12) % 12);
    for (let s = 0; s < 8; s++) {
      const strong = s === 0 || s === 4;
      const last = b === BARS - 1;
      if (last && s === 0) {
        // 終わりの小節は主音を伸ばす
        at = scale.indexOf(key + 12) >= 0 ? scale.indexOf(key + 12) : 5;
        row.push(scale[at]);
        continue;
      }
      if (last) {
        row.push(s < 4 ? -2 : -1);
        continue;
      }
      const prev = row[s - 1] ?? -1;
      const play = r() < st.density + (strong ? 0.25 : 0);
      if (!play) {
        row.push(prev !== -1 && r() < 0.6 ? -2 : -1);
        continue;
      }
      // 1〜2 段ずつ上下に動く。強い拍では和音の音へ寄せる
      const move = Math.floor(r() * 5) - 2;
      at = Math.max(0, Math.min(scale.length - 1, at + move));
      if (strong) {
        let best = at;
        for (let d = 0; d <= 2; d++) {
          for (const k of [at - d, at + d]) {
            if (k >= 0 && k < scale.length && tones.includes(scale[k] % 12)) {
              best = k;
              d = 3;
              break;
            }
          }
        }
        at = best;
      }
      row.push(scale[at]);
    }
    melody.push(row);
  }
  const step = 60 / bpm / 4;
  const dur = st.sections.length * BARS * 16 * step;
  return {
    station,
    index: i,
    title: { ja: st.titles[m % st.titles.length][0], en: st.titles[m % st.titles.length][1] },
    artist: { ja: artist[0], en: artist[1] },
    bpm,
    key,
    chords,
    melody,
    sections: st.sections,
    step,
    dur,
  };
}

/** 曲を作る（覚えておく。同じ曲を何度も作らない） */
const cache = new Map<string, RadioSong>();
export function song(station: StationId, index: number): RadioSong {
  index = mod(index, slotsOf(station));
  const k = `${station}:${index}`;
  let s = cache.get(k);
  if (!s) {
    s = makeSong(station, index);
    cache.set(k, s);
  }
  return s;
}

/** 局の 1 巡りの、曲ごとの頭の時刻（巡りの頭からの秒。最後に 1 巡りの長さ）。覚えておく */
const startsCache = new Map<string, number[]>();
function starts(station: StationId): number[] {
  const cacheKey = lang() + ":" + station;
  let a = startsCache.get(cacheKey);
  if (!a) {
    a = [0];
    for (let i = 0; i < slotsOf(station); i++) a.push(a[i] + song(station, i).dur + gapAfter(station, i));
    startsCache.set(cacheKey, a);
  }
  return a;
}

/** 局の 1 巡り（全部の曲と曲の間）の長さ（秒） */
export function cycleSeconds(station: StationId): number {
  const a = starts(station);
  return a[a.length - 1];
}

export interface RadioPosition {
  song: RadioSong;
  /** 曲の頭からの秒（dur 以上なら曲の間） */
  t: number;
  /** 曲の間（合図と知らせ）にいる */
  gap: boolean;
  /** 局の何巡り目か（台詞を選ぶ種に使う） */
  cycle: number;
}

/** 実時刻（秒）に、その局で流れている曲と位置。局ごとに始まりをずらす */
export function radioAt(station: StationId, sec: number): RadioPosition {
  const cyc = cycleSeconds(station);
  const shift = hashString(`radio-shift:${station}`) % 997;
  const cycle = Math.floor((sec + shift) / cyc);
  const t = sec + shift - cycle * cyc;
  // 頭の時刻の並びから二分探しで曲を引く（雑学の局は 1 巡りに曲が数百ある）
  const a = starts(station);
  let lo = 0;
  let hi = a.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (a[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  const s = song(station, lo);
  const into = t - a[lo];
  if (into < s.dur + gapAfter(station, lo)) return { song: s, t: into, gap: into >= s.dur, cycle };
  // 丸めの誤差で外れた時は最後の曲の終わり
  const n = slotsOf(station) - 1;
  const last = song(station, n);
  return { song: last, t: last.dur + gapAfter(station, n) - 0.001, gap: true, cycle };
}

/** ラジオの時計のずれ（秒）。確認用に曲の間の手前へ飛ぶ時だけ使う（radioJumpTo） */
let clockShift = 0;

/** ラジオの時計（実時刻の秒。曲の並びはこれで決める） */
export function radioClock(): number {
  return Date.now() / 1000 + clockShift;
}

/**
 * 確認用: ラジオの時計を進め、局の次の曲の間（long ならトークの入る長い曲の間。無い局はふつうの曲の間）の lead 秒前にする。進めた秒を返す。
 * 耳で聞いて確かめる時に使う（ラジオのアプリの J・K のキー。URL に radiojump を付けた時だけ）
 */
export function radioJumpTo(station: StationId, long: boolean, lead = 5): number {
  const now = radioClock();
  const cyc = cycleSeconds(station);
  for (let s = 0.25; s < cyc * 2; s += 0.25) {
    const p = radioAt(station, now + s);
    const left = p.song.dur - p.t;
    if (!p.gap && left <= lead && left > lead - 0.25 && (!long || !STATIONS[station].talkAfter || isTalkGap(station, p.song.index))) {
      clockShift += s;
      return s;
    }
  }
  return 0;
}

/** 選局の順（切 → 局 1 → 局 2 → 局 3 → 切）。dir は 1 か -1 */
export function nextStation(cur: StationId | null, dir: 1 | -1 = 1): StationId | null {
  const all: (StationId | null)[] = [null, ...STATION_IDS];
  const i = all.indexOf(cur);
  return all[(i + dir + all.length) % all.length];
}

/** 保存の文字から局を読む（知らない値は切） */
export function parseStation(v: string | null | undefined): StationId | null {
  // 隠したお便りの局を覚えていた端末は、同じ所に置いた雑学の局にする
  if (v === "shiokaze") return "trivia";
  return STATION_IDS.includes(v as StationId) ? (v as StationId) : null;
}

/** 曲の間の知らせの材料（src/game.ts が集める） */
export interface RadioInfo {
  /** 今の天気・1 時間後に変わる天気（台詞を選ぶのに使う。radio-script.ts） */
  kind?: WeatherCode;
  nextKind?: WeatherCode | null;
  /** 雪の季節（冬） */
  snowSeason?: boolean;
  /** 車に乗っている */
  car?: boolean;
  /** 業者の動き（直近の日の速報。種類と、画面に出す 1 行）。配達の遊び方でなければ null（ニュースの局の景況。radio-script.ts） */
  econ?: { kind: import("../shared/news.ts").NewsKind; text: string }[] | null;
  /** 世界の時刻（時、0〜24） */
  hour: number;
  /** 今の天気（「晴れ」など） */
  weather: string;
  /** 1 時間後の天気が今と違えば、その天気 */
  next: string | null;
  /** 今日の目当て（済んだ数と全部）。配達をしていなければ null */
  goals: { done: number; all: number } | null;
}

/** 曲の間の知らせ（1 行、日本語と英語）。短く事実だけ（CLAUDE.md の画面の文言） */
export function breakNotice(station: StationId, info: RadioInfo, en: (ja: string) => string = (x) => x): { ja: string; en: string } {
  const h = Math.floor(info.hour) % 24;
  const m = Math.floor((info.hour - Math.floor(info.hour)) * 60);
  const clock = `${h}:${String(m).padStart(2, "0")}`;
  const st = STATIONS[station].name;
  const ja: string[] = [st.ja, clock, info.weather];
  const e: string[] = [st.en, clock, en(info.weather)];
  if (info.next) {
    const at = (h + 1) % 24;
    ja.push(`${at} 時ごろから${info.next}`);
    e.push(`${en(info.next)} from about ${at}:00`);
  }
  if (info.goals) {
    ja.push(`今日の目当て ${info.goals.done} / ${info.goals.all}`);
    e.push(`Today's goals ${info.goals.done} / ${info.goals.all}`);
  }
  return { ja: ja.join("　"), en: e.join("  ") };
}
