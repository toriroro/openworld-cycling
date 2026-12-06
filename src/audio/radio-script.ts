// ラジオの話し手の台詞を、台本から選んで並べる（声の草案 3 章・13.1・14 章）。WebAudio・DOM に依存しない純粋な関数。
// 声を流すのは radio-voice.ts。台本は scripts/radio-voice-build.mjs が public/radio/voice/script.json に書き出す。
// 局の番組の形（radio.ts の program）で置き方が違う:
// - letters（しおかぜ便り）: ふつうの曲の間は 合図 → 一言 → 次の曲の紹介。2 曲に 1 回の長い曲の間は 合図 → トーク（お便りが主）→ 次の曲の紹介
// - news（はまなす島ニュース）: 曲の間の合図の後、次の「曲」（読み上げの後ろの下地の音）が終わるまで、そのコーナーの記事を読み続ける
// - chill（まどろみ）: 3 回に 1 回、合図の後に名乗るだけ。世界の時刻の「時」が変わってから最初の曲の間は、名乗りの代わりに時報（2026-12-02 ユーザーの指定）
// 選ぶ乱数は局・何巡り目・曲の番号から決める（同じ条件なら、ほかの人とも同じ台詞）。最近使った物は避ける。

import { type News, type NewsKind, newsText } from "../shared/news.ts";
import { hashString } from "../shared/world/hash.ts";
import { type RadioInfo, SONGS_PER_STATION, STATIONS, type StationId, TRIVIA_HEAD_S, TRIVIA_PARA_S, TRIVIA_TAIL_S, type WeatherCode, isTalkGap, song, triviaAllowed, triviaAt } from "./radio.ts";

/** 話す人: 局の話し手・相方と、雑学の局の語り手（ジャンルで分ける。声の草案 15.2） */
export type Speaker = "host" | "partner" | "kotoha" | "bungo";
export type TimeBand = "morning" | "noon" | "evening" | "night" | "late";
/** ニュースのコーナー（radio.ts の news 局の曲の題名と同じ並び） */
export type Corner = "town" | "weather" | "econ";
/** ゲームの業者の動き（速報の種類をまとめた物。景況のコーナーで読む前置きを選ぶ） */
export type EconTopic = "territory" | "rank" | "open" | "close" | "price" | "freight" | "quiet";

export interface ScriptLine {
  id: string;
  station: StationId;
  kind: "ident" | "hour" | "time" | "weather_now" | "weather_change" | "goals" | "ride" | "song_intro" | "lead" | "close" | "corner" | "news" | "bridge" | "game_econ" | "outro";
  when?: string;
  /** つなぎ（bridge）がつなぐ記事の id */
  for?: string;
  /** 話す人（無ければ話し手）。ニュースの局の天気と道は相方（気象の読み手） */
  speaker?: Speaker;
  /** その時だけ読む条件（ニュースの記事の季節の話など。トークと同じ） */
  fit?: Fit;
  text: string;
  en: string;
}
/** 台詞を流す条件（時間帯・天気・季節。無い欄は問わない） */
export interface Fit {
  time?: TimeBand[];
  weather?: WeatherCode[];
  season?: ("snow" | "green")[];
}
export interface ScriptTalk {
  id: string;
  station: StationId;
  kind: "talk";
  when: "mail" | "town" | "song" | "delivery";
  fit?: Fit;
  parts: { speaker: Speaker; text: string; en: string }[];
}
/** 雑学の本 1 本（声の草案 15 章。段落ごとに声がある: trivia/{id}.{段落の番号 1〜}） */
export interface ScriptTrivia {
  id: string;
  genre: string;
  speaker: Speaker;
  /** 題（日本語だけ） */
  title: string;
  fit?: Fit;
  parts: { text: string; en: string }[];
}
export interface RadioScript {
  version: number;
  /** 局ごとの話し手と相方の名前（相方のいない局は host だけ。雑学の局は語り手ごと） */
  names: Partial<Record<StationId, Partial<Record<Speaker, { ja: string; en: string }>>>>;
  lines: (ScriptLine | ScriptTalk)[];
  /** 雑学の局の本 */
  trivia?: ScriptTrivia[];
}

/** 曲の間に置く声 1 つ。key が空の物は声が無く、字幕だけ出す（景況のコーナーで読む業者の動きの 1 行） */
export interface VoiceCue {
  /** 声のファイルの名前（public/radio/voice/{局}/{key}.m4a） */
  key: string;
  /** 曲の間の始まりからの秒 */
  at: number;
  /** 長さ（秒） */
  dur: number;
  speaker: Speaker;
  text: { ja: string; en: string };
  /** 雑学の本の題（雑学の局の段落だけ。ラジオのアプリに出す） */
  topic?: string;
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
  /** 前の曲の間の世界の時刻の「時」（まどろみの時報。無ければまだ聞いていない） */
  hour?: number | null;
}
export const newMemo = (): BreakMemo => ({ band: null, next: null, allDone: false, count: 0, recent: [], hour: null });

/** 合図が鳴り終わって声を始める時（曲の間の始まりからの秒。合図は 0.6 秒から 3〜4 音） */
export const VOICE_FROM_S = 2.0;
/** 声と声の間（秒） */
export const VOICE_SPACE_S = 0.6;
/** トークの発言の間（秒）。掛け合いが詰まって聞こえないよう、相手の言葉の後に少し間を置く（2026-12-01 のユーザーの指定） */
export const PART_SPACE_S = 1.0;
/** ニュースの記事と記事の間（秒） */
export const NEWS_SPACE_S = 1.4;
/** 話題の替わり目に置く、ふだんより長い間（秒）。つなぎの一言の前に足す（2026-12-02 のユーザーの指定「意図的に少し間を開ける」） */
export const TOPIC_PAUSE_S = 0.9;
/** つなぎの一言と次の話の間（秒） */
export const BRIDGE_SPACE_S = 0.5;
/** ニュースの読み上げを終えてから、次の合図までの秒 */
export const NEWS_TAIL_S = 2.5;
/** 景況のコーナーで、業者の動きの 1 行（字幕だけ）を出しておく秒 */
export const ECON_LINE_S = 4.5;
/** 曲の紹介を終えてから曲の頭までの秒 */
export const INTRO_LEAD_S = 0.6;
/** 避ける最近の台詞の数（ニュースは 1 回に多く読むので多めに） */
const RECENT = 10;
// 話題のつなぎを入れて 1 回に読む記事が減った（2026-12-02）ので、記事 20 本ぶんを覚えるよう 40 にした
const RECENT_NEWS = 40;
/** ニュースの局のコーナーの並び（曲の番号ごと。radio.ts の題名と同じ） */
export const NEWS_CORNERS: readonly Corner[] = ["town", "weather", "town", "econ", "town", "weather", "town", "econ"];

/** 速報の種類 → 景況で読む前置きの種類 */
export const ECON_TOPIC: Record<NewsKind, EconTopic> = {
  took: "territory",
  lost: "territory",
  invade: "territory",
  retreat: "territory",
  raid: "territory",
  rank: "rank",
  top: "rank",
  opened: "open",
  depot: "open",
  kind: "open",
  hire: "open",
  closed: "close",
  depotClose: "close",
  sold: "close",
  buy: "close",
  price: "price",
  flyer: "price",
  haul: "freight",
  bid: "freight",
};

/** 景況で読む業者の動き: 直近の日の速報から、種類の違う物を新しい順に n 件（RadioInfo.econ） */
export function latestEcon(news: readonly News[], n = 2): { kind: NewsKind; text: string }[] {
  if (!news.length) return [];
  const day = Math.max(...news.map((x) => x.day));
  const out: { kind: NewsKind; text: string }[] = [];
  const seen = new Set<EconTopic>();
  for (let i = news.length - 1; i >= 0 && out.length < n; i--) {
    const x = news[i];
    if (x.day !== day || seen.has(ECON_TOPIC[x.kind])) continue;
    seen.add(ECON_TOPIC[x.kind]);
    out.push({ kind: x.kind, text: newsText(x.text) });
  }
  return out;
}

/** 世界の時刻（0〜24 の小数）の「時」 */
export const hourOf = (hour: number): number => ((Math.floor(hour) % 24) + 24) % 24;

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
  const prog = STATIONS[p.station].program;
  const r = prog === "news" ? planNews(p) : prog === "chill" ? planChill(p) : prog === "trivia" ? planTrivia(p) : planLetters(p);
  const band = timeBand(p.info.hour);
  const allDone = !!p.info.goals && p.info.goals.all > 0 && p.info.goals.done >= p.info.goals.all;
  return {
    cues: r.cues,
    memo: {
      band,
      next: p.info.nextKind ?? null,
      allDone,
      count: p.memo.count + 1,
      hour: hourOf(p.info.hour),
      recent: [...r.used.reverse(), ...p.memo.recent].slice(0, prog === "news" ? RECENT_NEWS : RECENT),
    },
  };
}

/** 台本から局の台詞を引く道具（planBreak の中で使う） */
function tools(p: PlanInput) {
  const { script, station } = p;
  const seed = `${station}:${p.cycle}:${p.index}`;
  const mine = script.lines.filter((l) => l.station === station);
  const lines = mine.filter((l): l is ScriptLine => l.kind !== "talk");
  const used: string[] = [];
  const ok = (l: ScriptLine) => !l.fit || fits(l.fit, p.info);
  const pick = (kind: ScriptLine["kind"], when?: string, salt = "") =>
    choose(
      lines.filter((l) => l.kind === kind && (when === undefined || l.when === when) && ok(l)),
      `${seed}:${kind}:${when ?? ""}${salt}`,
      [...used, ...p.memo.recent],
    );
  const len = (key: string, text: string) => p.dur(key) ?? estimateDur(text);
  const cue = (l: ScriptLine, at: number): VoiceCue => ({ key: `${station}/${l.id}`, at, dur: len(l.id, l.text), speaker: l.speaker ?? "host", text: { ja: l.text, en: l.en } });
  return { seed, mine, used, pick, len, cue };
}

/** 条件が今に合うか */
function fits(f: Fit, info: RadioInfo): boolean {
  const season = info.snowSeason ? "snow" : "green";
  return (!f.time || f.time.includes(timeBand(info.hour))) && (!f.weather || (!!info.kind && f.weather.includes(info.kind))) && (!f.season || f.season.includes(season));
}

/** お便りの局（声の草案 3 章・13 章） */
function planLetters(p: PlanInput): { cues: VoiceCue[]; used: string[] } {
  const { station, info } = p;
  const { seed, mine, used, pick, len, cue } = tools(p);
  const recent = p.memo.recent;
  const band = timeBand(info.hour);
  const allDone = !!info.goals && info.goals.all > 0 && info.goals.done >= info.goals.all;

  // 次の曲の紹介（曲の頭の少し前に終わるように置く）
  const next = (p.index + 1) % SONGS_PER_STATION;
  const intro = pick("song_intro", String(next));
  const introDur = intro ? len(intro.id, intro.text) : 0;
  const introAt = p.gap - INTRO_LEAD_S - introDur;
  const cues: VoiceCue[] = [];
  let t = VOICE_FROM_S;

  if (isTalkGap(station, p.index)) {
    // 長い曲の間: トーク。条件（fit）が今に合う物か、条件の無い物から選ぶ。入りきらない物は外す
    const talks = mine.filter((l): l is ScriptTalk => l.kind === "talk");
    const talkLen = (k: ScriptTalk) => k.parts.reduce((a, q, i) => a + len(`${k.id}.${i + 1}`, q.text) + (i ? PART_SPACE_S : 0), 0);
    // 曲からいきなり話に入らないよう、話の種類に合う前置きを一言（「さて、いただいたお便りを紹介していきます」。ユーザーの指定）
    const leadOf = (k: ScriptTalk) => pick("lead", k.when);
    const leadLen = (k: ScriptTalk) => {
      const l = leadOf(k);
      return l ? len(l.id, l.text) + PART_SPACE_S : 0;
    };
    const ok = talks.filter((k) => (!k.fit || fits(k.fit, info)) && VOICE_FROM_S + leadLen(k) + talkLen(k) + VOICE_SPACE_S <= introAt);
    // 条件の付いた物（今だけ合う話）を先に
    const fitted = ok.filter((k) => k.fit && !recent.includes(k.id));
    const talk = choose(fitted.length ? fitted : ok, `${seed}:talk`, recent);
    if (talk) {
      const lead = leadOf(talk);
      if (lead) {
        const c = cue(lead, t);
        cues.push(c);
        used.push(lead.id);
        t += c.dur + PART_SPACE_S;
      }
      talk.parts.forEach((q, i) => {
        const key = `${talk.id}.${i + 1}`;
        const d = len(key, q.text);
        cues.push({ key: `${station}/${key}`, at: t, dur: d, speaker: q.speaker, text: { ja: q.text, en: q.en } });
        t += d + PART_SPACE_S;
      });
      used.push(talk.id);
      // 話の後に締めの一言を置いてから曲の紹介へ（いきなり曲の紹介に移らないよう。2026-12-02 のユーザーの指定）。入らなければ置かない
      const close = pick("close", talk.when);
      if (close) {
        const at = t - PART_SPACE_S + TOPIC_PAUSE_S;
        const c = cue(close, at);
        if (!intro || at + c.dur + PART_SPACE_S <= introAt) {
          cues.push(c);
          used.push(close.id);
          t = at + c.dur + PART_SPACE_S;
        }
      }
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
      const c = cue(line, t);
      // 曲の紹介と重なるなら声 1 を落とす
      if (!intro || t + c.dur + VOICE_SPACE_S <= introAt) {
        cues.push(c);
        used.push(line.id);
        t += c.dur + VOICE_SPACE_S;
      }
    }
  }
  if (intro && introAt >= t - VOICE_SPACE_S + PART_SPACE_S) {
    cues.push(cue(intro, introAt));
    used.push(intro.id);
  }
  return { cues, used };
}

/** 雑学の本の声の長さ（段落ごと。目録に無ければ字数からの見込み） */
function triviaParts(t: ScriptTrivia, dur: (key: string) => number | undefined): number[] {
  return t.parts.map((q, i) => dur(`${t.id}.${i + 1}`) ?? estimateDur(q.text));
}

/**
 * index 番目の曲の後に語る雑学の本（声の草案 17 章）。並びの上の本（radio.ts の triviaAt）が今の季節・時間帯に合わない時は、
 * 合う本のうち曲の間に収まるいちばん長い物に替える（曲の間の長さは並びで決まっているので、短い分は下地の音だけになる）。
 * 声を読み込む係（radio-voice.ts）も、先に読む本をこれで決める
 */
export function pickTrivia(script: RadioScript, index: number, gap: number, info: RadioInfo, dur: (key: string) => number | undefined): ScriptTrivia | null {
  const all = (script.trivia ?? []).filter((t) => triviaAllowed(t.id));
  const slot = triviaAt(index);
  const planned = slot ? all.find((t) => t.id === slot.id) : undefined;
  const ok = (t: ScriptTrivia) => !t.fit || fits(t.fit, info);
  if (planned && ok(planned)) return planned;
  const room = gap - TRIVIA_HEAD_S - TRIVIA_TAIL_S;
  const len = (t: ScriptTrivia) => {
    const d = triviaParts(t, dur);
    return d.reduce((a, x) => a + x, 0) + TRIVIA_PARA_S * (d.length - 1);
  };
  const fit = all.filter((t) => ok(t) && len(t) <= room);
  if (!fit.length) return null;
  const best = Math.max(...fit.map(len));
  // 長さの近い物（1 秒以内）から、曲の番号で決まった手順で選ぶ
  const near = fit.filter((t) => len(t) >= best - 1);
  return near[hashString(`trivia-swap:${index}`) % near.length];
}

/** 雑学の局: 曲の間ごとに雑学を 1 本、段落ごとに間を置いて語る */
function planTrivia(p: PlanInput): { cues: VoiceCue[]; used: string[] } {
  const t = pickTrivia(p.script, p.index, p.gap, p.info, p.dur);
  if (!t) return { cues: [], used: [] };
  const d = triviaParts(t, p.dur);
  const cues: VoiceCue[] = [];
  let at = TRIVIA_HEAD_S;
  t.parts.forEach((q, i) => {
    // 曲の間からはみ出す段落は置かない（見込みの長さが外れた時）
    if (at + d[i] > p.gap - 0.5) return;
    cues.push({ key: `${p.station}/${t.id}.${i + 1}`, at, dur: d[i], speaker: t.speaker, text: { ja: q.text, en: q.en }, topic: t.title });
    at += d[i] + TRIVIA_PARA_S;
  });
  return { cues, used: [t.id] };
}

/** チルの曲の局: 3 回に 1 回、名乗るだけ */
function planChill(p: PlanInput): { cues: VoiceCue[]; used: string[] } {
  const { used, pick, cue } = tools(p);
  // 時報: 前の曲の間から「時」が変わった（点けて最初の曲の間は言わない）。台詞は chill.hour.{時}.1
  const hour = hourOf(p.info.hour);
  if (p.memo.hour != null && p.memo.hour !== hour) {
    const line = p.script.lines.find((l): l is ScriptLine => l.id === `chill.hour.${hour}.1`);
    if (line) {
      const c = cue(line, VOICE_FROM_S);
      if (c.at + c.dur <= p.gap) return { cues: [c], used };
    }
  }
  if (p.memo.count % 3 !== 0) return { cues: [], used };
  const line = pick("ident");
  if (!line) return { cues: [], used };
  const c = cue(line, VOICE_FROM_S);
  if (c.at + c.dur > p.gap) return { cues: [], used };
  used.push(line.id);
  return { cues: [c], used };
}

/** ニュースの局: 次のコーナーの記事を、下地の音が終わるまで読み続ける */
function planNews(p: PlanInput): { cues: VoiceCue[]; used: string[] } {
  const { station, info } = p;
  const { used, pick, cue, mine } = tools(p);
  const next = (p.index + 1) % SONGS_PER_STATION;
  const corner = NEWS_CORNERS[next];
  // 読み終える時（曲の間の始まりからの秒）: 曲の間＋次の下地の長さから、終わりの余白を引いた所
  const end = p.gap + song(station, next).dur - NEWS_TAIL_S;
  const cues: VoiceCue[] = [];
  let t = VOICE_FROM_S;
  /** 入るなら置いて進める */
  const put = (l: ScriptLine | null): boolean => {
    if (!l) return false;
    const c = cue(l, t);
    if (t + c.dur > end) return false;
    cues.push(c);
    used.push(l.id);
    t += c.dur + NEWS_SPACE_S;
    return true;
  };
  /**
   * 話題の替わり目: 少し長めの間を置き、つなぎの一言（「続きまして、〜についてです」）を読んでから次の話を読む（2026-12-02 のユーザーの指定）。
   * つなぎと話の両方が入る時だけ置く。つなぎが無ければ話だけ
   */
  const putAfter = (bridge: ScriptLine | null, l: ScriptLine | null, track = true): boolean => {
    if (!l) return false;
    if (!bridge) return put(l);
    const b0 = t + TOPIC_PAUSE_S;
    const b = cue(bridge, b0);
    const c = cue(l, b0 + b.dur + BRIDGE_SPACE_S);
    if (c.at + c.dur > end) return false;
    cues.push(b, c);
    // 記事ごとのつなぎは記事で決まるので、最近の台詞に数えない（数えると最近読んだ記事を覚える数が減る）
    used.push(...(track ? [bridge.id] : []), l.id);
    t = c.at + c.dur + NEWS_SPACE_S;
    return true;
  };
  const bridges = mine.filter((l): l is ScriptLine => l.kind === "bridge");
  /** コーナーの前置きのすぐ後か（その記事にはつなぎを置かない） */
  let fresh = true;
  /** 記事を読む。コーナーの前置きのすぐ後でなければ、記事ごとのつなぎを前に置く */
  const putArticle = (l: ScriptLine | null): boolean => {
    if (!l) return false;
    const ok = fresh ? put(l) : putAfter(bridges.find((b) => b.for === l.id) ?? null, l, false);
    if (ok) fresh = false;
    return ok;
  };
  /** 声の無い 1 行（業者の動き。字幕だけ） */
  const caption = (text: string): boolean => {
    if (t + ECON_LINE_S > end) return false;
    cues.push({ key: "", at: t, dur: ECON_LINE_S, speaker: "host", text: { ja: text, en: text } });
    t += ECON_LINE_S + NEWS_SPACE_S * 0.5;
    return true;
  };
  // 1 巡りの初めのコーナーは局の名乗りから
  if (next === 0) put(pick("ident"));
  put(pick("corner", corner));
  if (corner === "weather") {
    // 天気と道（相方）: 今の天気 → この先の天気（変わる時）→ 道の一言
    // 話題が替わる所（今の天気 → この先・道）には、相方のつなぎの一言を挟む
    const now = info.kind ? put(pick("weather_now", info.kind)) : false;
    if (info.nextKind) {
      const l = pick("weather_change", info.nextKind);
      if (now) putAfter(pick("bridge", "weather_change"), l);
      else put(l);
    }
    putAfter(pick("bridge", "ride"), pick("ride", info.car ? "car" : "bike"));
    put(pick("ride", "any"));
    fresh = cues.length === 0;
  } else if (corner === "econ") {
    // 景況: ゲームの業者の動き（配達の遊び方の時だけ。前置きを読み、中身の 1 行は字幕に出す）→ 島の景況の記事
    if (info.econ) {
      const items = info.econ.slice(0, 2);
      if (!items.length) put(pick("game_econ", "quiet"));
      for (const [i, n] of items.entries()) if (put(pick("game_econ", ECON_TOPIC[n.kind] ?? "quiet", `:${i}`))) caption(n.text);
      if (cues.some((c) => c.key.includes(".game_econ."))) fresh = false;
    }
    for (let k = 0; k < 6; k++) if (!putArticle(pick("news", "econ", `:${k}`))) break;
  }
  // 残りの時間は島の話題（入らなくなるまで）。記事が長くなり（2026-12-02。声の草案 19 章）長さに差があるので、
  // 入らない記事があってもすぐにはやめず、ほかの記事を 3 本まで試す（終わりの空きを短くする）
  for (let k = 0, miss = 0; k < 15 && miss < 3; k++) if (!putArticle(pick("news", "town", `:${k}`))) miss++;
  put(pick("outro", corner));
  return { cues, used };
}
