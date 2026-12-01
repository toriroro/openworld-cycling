// ゲーム内ラジオ（App Store の草案 7.13）。局・曲の型と、曲を番号（種）から作る手順、実時刻から今の曲を出す手順。
// WebAudio・DOM に依存しない純粋な関数だけを置く（音を置くのは radio-synth.ts）。外部の音素材は使わず、曲は合成で作る。
// 今流れている曲は実時刻（Date.now）から決める。後で共有世界にした時、同じ局を点けた人は同じ曲の同じ所を聞ける。

import { hash, hashString } from "../shared/world/hash.ts";

export type StationId = "shiokaze" | "machikado" | "yofuke";
/** 天気（src/shared/world/weather.ts の WeatherKind と同じ値） */
export type WeatherCode = "clear" | "cloudy" | "fog" | "rain" | "snow";
export const STATION_IDS: readonly StationId[] = ["shiokaze", "machikado", "yofuke"];

/** 局の性格。音の置き方（radio-synth.ts）がこれで変わる */
export type RadioStyle = "mellow" | "pop" | "night";

/** 曲の区切り（8 小節の組ごと）: 前奏（和音だけ）・A（＋低音・刻み・拍）・B（＋旋律）・後奏（和音だけで減る） */
export type Section = "intro" | "a" | "b" | "outro";

type Quality = "M" | "m" | "M7" | "m7" | "sus";
const QUALITY: Record<Quality, number[]> = { M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus: [0, 5, 7] };

export interface StationDef {
  id: StationId;
  name: { ja: string; en: string };
  style: RadioStyle;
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
    name: { ja: "しおかぜ FM", en: "Shiokaze FM" },
    style: "mellow",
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
  machikado: {
    id: "machikado",
    name: { ja: "まちかど POP", en: "Machikado Pop" },
    style: "pop",
    bpm: [108, 124],
    keys: [64, 62, 65, 67],
    progs: [
      [[5, "M7"], [7, "M"], [4, "m7"], [9, "m"]],
      [[0, "M"], [7, "M"], [9, "m"], [5, "M"]],
      [[9, "m"], [5, "M"], [0, "M"], [7, "M"]],
      [[0, "M"], [9, "m"], [5, "M"], [7, "M"]],
    ],
    sections: ["intro", "a", "b", "a", "b", "b", "outro"],
    density: 0.62,
    jingle: [0, 7, 12, 16],
    titles: [
      ["信号が青になったら", "When the Light Turns Green"],
      ["駅前ダッシュ", "Station Dash"],
      ["サイダーの泡", "Soda Bubbles"],
      ["週末パレード", "Weekend Parade"],
      ["角を曲がれば", "Round the Corner"],
      ["晴れのち晴れ", "Sunny Then Sunny"],
      ["速達ハート", "Express Heart"],
      ["商店街スカイ", "Arcade Sky"],
    ],
    artists: [
      ["早瀬リコ", "Riko Hayase"],
      ["サンデー・ベル", "Sunday Bell"],
      ["三丁目ボーイズ", "Sanchome Boys"],
    ],
  },
  yofuke: {
    id: "yofuke",
    name: { ja: "よふけ", en: "Yofuke Night" },
    style: "night",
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
/** 曲の間（合図・話し手の一言・次の曲の紹介）の長さ（秒）。声の草案 3 章 */
export const GAP_S = 14;
/** トークの入る長い曲の間（秒）。合図 1.6 秒＋トーク（いちばん長い物で約 42.4 秒）＋曲の紹介（約 5.4 秒）が収まる長さ。声の草案 13.1・13.9 */
export const LONG_GAP_S = 52;
/** 長い曲の間を置く曲（2・5・8 曲目の後） */
export const TALK_AFTER: readonly number[] = [1, 4, 7];

/** index 番目の曲の後の曲の間（秒）。局ごとに決め打ち（声の長さで延び縮みさせない。実時刻で並びを決めるため） */
export function gapAfter(index: number): number {
  const i = ((index % SONGS_PER_STATION) + SONGS_PER_STATION) % SONGS_PER_STATION;
  return TALK_AFTER.includes(i) ? LONG_GAP_S : GAP_S;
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
  const i = ((index % SONGS_PER_STATION) + SONGS_PER_STATION) % SONGS_PER_STATION;
  const r = rng(hashString(`radio:${station}:${i}`));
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
    title: { ja: st.titles[i % st.titles.length][0], en: st.titles[i % st.titles.length][1] },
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
  const k = `${station}:${index}`;
  let s = cache.get(k);
  if (!s) {
    s = makeSong(station, index);
    cache.set(k, s);
  }
  return s;
}

/** 局の 1 巡り（全部の曲と曲の間）の長さ（秒） */
export function cycleSeconds(station: StationId): number {
  let t = 0;
  for (let i = 0; i < SONGS_PER_STATION; i++) t += song(station, i).dur + gapAfter(i);
  return t;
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
  let t = sec + shift - cycle * cyc;
  for (let i = 0; i < SONGS_PER_STATION; i++) {
    const s = song(station, i);
    if (t < s.dur + gapAfter(i)) return { song: s, t, gap: t >= s.dur, cycle };
    t -= s.dur + gapAfter(i);
  }
  // 丸めの誤差で外れた時は最後の曲の終わり
  const last = song(station, SONGS_PER_STATION - 1);
  return { song: last, t: last.dur + gapAfter(SONGS_PER_STATION - 1) - 0.001, gap: true, cycle };
}

/** ラジオの時計のずれ（秒）。確認用に曲の間の手前へ飛ぶ時だけ使う（radioJumpTo） */
let clockShift = 0;

/** ラジオの時計（実時刻の秒。曲の並びはこれで決める） */
export function radioClock(): number {
  return Date.now() / 1000 + clockShift;
}

/**
 * 確認用: ラジオの時計を進め、局の次の曲の間（long なら長い曲の間）の lead 秒前にする。進めた秒を返す。
 * 耳で聞いて確かめる時に使う（ラジオのアプリの J・K のキー。URL に radiojump を付けた時だけ）
 */
export function radioJumpTo(station: StationId, long: boolean, lead = 5): number {
  const now = radioClock();
  const cyc = cycleSeconds(station);
  for (let s = 0.25; s < cyc * 2; s += 0.25) {
    const p = radioAt(station, now + s);
    const left = p.song.dur - p.t;
    if (!p.gap && left <= lead && left > lead - 0.25 && (!long || gapAfter(p.song.index) === LONG_GAP_S)) {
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
