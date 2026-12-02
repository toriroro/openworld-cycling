import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STATIONS, TRIVIA_HEAD_S, TRIVIA_ORDER, TRIVIA_PARA_S, TRIVIA_TAIL_S, gapAfter, isTalkGap, radioAt, cycleSeconds, song, triviaAt } from "../src/audio/radio.ts";
import {
  type BreakMemo,
  type RadioScript,
  type ScriptLine,
  ECON_LINE_S,
  INTRO_LEAD_S,
  NEWS_CORNERS,
  NEWS_TAIL_S,
  NEWS_SPACE_S,
  BRIDGE_SPACE_S,
  TOPIC_PAUSE_S,
  PART_SPACE_S,
  VOICE_FROM_S,
  latestEcon,
  newMemo,
  pickTrivia,
  planBreak,
  timeBand,
} from "../src/audio/radio-script.ts";

const script = JSON.parse(readFileSync("public/radio/voice/script.json", "utf8")) as RadioScript;
const manifest = JSON.parse(readFileSync("public/radio/voice/manifest.json", "utf8")) as { items: Record<string, { dur: number }> };
const dur = (k: string) => manifest.items[k]?.dur;
const info = { hour: 15.5, weather: "晴れ", next: null, goals: { done: 1, all: 3 }, kind: "clear" as const, nextKind: null, snowSeason: false, car: false };
const station = "shiokaze" as const;
const { gap: GAP, talkGap: TALK_GAP } = STATIONS.shiokaze as { gap: number; talkGap: number };

/** 試しの台本（ニュースとチルの局。声の長さは字数から見込む） */
function fake(): RadioScript {
  const lines: ScriptLine[] = [];
  const add = (st: "news" | "chill", kind: ScriptLine["kind"], when: string | undefined, n: number, text: string, speaker?: "partner") => {
    for (let i = 1; i <= n; i++) lines.push({ id: `${st}.${kind}${when ? `.${when}` : ""}.${i}`, station: st, kind, ...(when ? { when } : {}), ...(speaker ? { speaker } : {}), text: `${text}${i}`, en: `${text}${i}` });
  };
  add("news", "ident", undefined, 3, "はまなす島ニュースです。");
  for (const c of ["town", "weather", "econ"]) {
    add("news", "corner", c, 3, `${c} のコーナーです。`);
    add("news", "outro", c, 2, `以上、${c} でした。`);
  }
  add("news", "news", "town", 36, "港の朝市に、今朝は早い時間から人が集まりました。ことしは魚の値が落ち着いています。");
  add("news", "news", "econ", 16, "商店街の売れ行きは、先週より少し増えたということです。");
  for (const w of ["clear", "cloudy", "fog", "rain", "snow"]) {
    add("news", "weather_now", w, 3, `いまの天気は ${w} です。`, "partner");
    add("news", "weather_change", w, 2, `このあと ${w} になりそうです。`, "partner");
  }
  for (const r of ["bike", "car", "any"]) add("news", "ride", r, 2, `道の様子です ${r}。`, "partner");
  for (const e of ["territory", "rank", "open", "close", "price", "freight", "quiet"]) add("news", "game_econ", e, 2, `配達の業者の動きです ${e}。`);
  add("chill", "ident", undefined, 8, "まどろみ。");
  return { version: 1, names: {}, lines };
}

describe("ラジオの台詞の並べ方（声の草案 3 章・13.1・14 章）", () => {
  it("お便りの局は 2 曲に 1 回トークの長い曲の間。ほかの局はトークの曲の間を持たない。1 巡りの長さは決まっている", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((i) => gapAfter("shiokaze", i))).toEqual([GAP, TALK_GAP, GAP, TALK_GAP, GAP, TALK_GAP, GAP, TALK_GAP]);
    for (const id of ["news", "chill"] as const) for (let i = 0; i < 8; i++) expect(isTalkGap(id, i)).toBe(false);
    const cyc = cycleSeconds("shiokaze");
    const a = radioAt("shiokaze", 1_800_000_000);
    expect(radioAt("shiokaze", 1_800_000_000 + cyc).cycle).toBe(a.cycle + 1);
  });

  it("お便りの局のふつうの曲の間: 声 1 と曲の紹介。紹介は曲の頭の 0.6 秒前に終わり、声は重ならず合図の後から", () => {
    let memo: BreakMemo = newMemo();
    for (let i = 0; i < 8; i++) {
      if (isTalkGap(station, i)) continue;
      const r = planBreak({ script, station, index: i, cycle: 5, gap: GAP, info, memo, dur });
      memo = r.memo;
      expect(r.cues.length).toBeGreaterThanOrEqual(1);
      const last = r.cues.at(-1)!;
      expect(last.key).toBe(`${station}/${station}.song_intro.${(i + 1) % 8}.1`);
      expect(last.at + last.dur).toBeCloseTo(GAP - INTRO_LEAD_S, 5);
      expect(r.cues[0].at).toBeGreaterThanOrEqual(VOICE_FROM_S);
      for (let k = 1; k < r.cues.length; k++) expect(r.cues[k].at).toBeGreaterThanOrEqual(r.cues[k - 1].at + r.cues[k - 1].dur);
      // 声のファイルが目録にある
      for (const c of r.cues) expect(dur(c.key.split("/")[1])).toBeGreaterThan(0);
    }
  });

  it("お便りの局の長い曲の間: 前置き・トーク 1 本（発言の間を 1 秒あける）と曲の紹介が収まる。条件の合わない話は選ばない", () => {
    const seen = new Set<string>();
    let memo = newMemo();
    for (let cycle = 0; cycle < 12; cycle++) {
      for (const i of [1, 3, 5, 7]) {
        const r = planBreak({ script, station, index: i, cycle, gap: TALK_GAP, info, memo, dur });
        memo = r.memo;
        const talk = r.cues.filter((c) => c.key.includes(".talk."));
        expect(talk.length).toBeGreaterThanOrEqual(3);
        expect(new Set(talk.map((c) => c.speaker))).toEqual(new Set(["host", "partner"]));
        for (let k = 1; k < talk.length; k++) expect(talk[k].at - (talk[k - 1].at + talk[k - 1].dur)).toBeCloseTo(PART_SPACE_S, 5);
        const id = talk[0].key.split("/")[1].replace(/\.\d+$/, "");
        seen.add(id);
        const t = script.lines.find((l) => l.id === id)!;
        // 話の前に、話の種類に合う前置きを一言（1 秒あけて話に入る）
        expect(r.cues[0].key.startsWith(`shiokaze/shiokaze.lead.${(t as { when?: string }).when}.`)).toBe(true);
        expect(talk[0].at - (r.cues[0].at + r.cues[0].dur)).toBeCloseTo(PART_SPACE_S, 5);
        // 夏の昼・晴れなので、雪の季節・夜だけの話は出ない
        if (t.kind === "talk") {
          expect(t.fit?.season?.includes("snow") ?? false).toBe(false);
          expect(t.fit?.time?.includes("night") ?? false).toBe(false);
        }
        // 話の後は、話の種類に合う締めの一言（少し長めの間をあけて）を置いてから曲の紹介へ
        const close = r.cues.findIndex((c) => c.key.includes(".close."));
        expect(close).toBe(r.cues.indexOf(talk.at(-1)!) + 1);
        expect(r.cues[close].key.startsWith(`shiokaze/shiokaze.close.${(t as { when?: string }).when}.`)).toBe(true);
        expect(r.cues[close].at - (talk.at(-1)!.at + talk.at(-1)!.dur)).toBeCloseTo(TOPIC_PAUSE_S, 5);
        const last = r.cues.at(-1)!;
        expect(last.key).toContain(".song_intro.");
        expect(last.at + last.dur).toBeLessThanOrEqual(TALK_GAP - INTRO_LEAD_S + 1e-6);
      }
    }
    // 最近 10 本を避けるので、続けて聞くと色々な話が出る
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });

  it("話題の順: 天気が変わる → 目当てが全部済んだ → 時間帯が変わった → 3 回に 1 回は名乗り", () => {
    const base = { script, station, index: 2, cycle: 3, gap: GAP, dur };
    const memo: BreakMemo = { ...newMemo(), band: "noon", count: 1 };
    const first = (r: ReturnType<typeof planBreak>) => r.cues[0].key.split("/")[1];
    expect(first(planBreak({ ...base, info: { ...info, nextKind: "rain" }, memo }))).toMatch(/weather_change\.rain/);
    expect(first(planBreak({ ...base, info: { ...info, goals: { done: 3, all: 3 } }, memo }))).toMatch(/goals\.all_done/);
    expect(first(planBreak({ ...base, info: { ...info, hour: 17 }, memo }))).toMatch(/time\.evening/);
    expect(first(planBreak({ ...base, info, memo: { ...memo, count: 3 } }))).toMatch(/ident/);
    // 同じ天気の知らせは、予報が変わらない限り続けて言わない
    expect(first(planBreak({ ...base, info: { ...info, nextKind: "rain" }, memo: { ...memo, next: "rain" } }))).not.toMatch(/weather_change/);
    // 同じ条件なら同じ台詞（ほかの人とも同じ）
    const a = planBreak({ ...base, info, memo });
    const b = planBreak({ ...base, info, memo });
    expect(a.cues.map((c) => c.key)).toEqual(b.cues.map((c) => c.key));
  });

  it("ニュースの局: コーナーの見出しから、下地の音が終わる手前まで読み続ける。声は重ならない", () => {
    const sc = fake();
    const gap = STATIONS.news.gap;
    const fdur = () => undefined;
    let memo = newMemo();
    for (let i = 0; i < 8; i++) {
      const next = (i + 1) % 8;
      const r = planBreak({ script: sc, station: "news", index: i, cycle: 2, gap, info: { ...info, nextKind: "rain", econ: [{ kind: "took", text: "A社が駅前を取った" }] }, memo, dur: fdur });
      memo = r.memo;
      const keys = r.cues.map((c) => c.key);
      const corner = NEWS_CORNERS[next];
      // 1 巡りの初めは名乗りから
      expect(keys[0]).toMatch(next === 0 ? /news\.ident/ : new RegExp(`news\\.corner\\.${corner}`));
      const end = gap + song("news", next).dur - NEWS_TAIL_S;
      const last = r.cues.at(-1)!;
      expect(last.at + last.dur).toBeLessThanOrEqual(end + 1e-6);
      // 下地の終わりの近くまで埋まる（記事 1 本ぶん以上の空きを残さない）
      expect(end - (last.at + last.dur)).toBeLessThan(20);
      for (let k = 1; k < r.cues.length; k++) expect(r.cues[k].at).toBeGreaterThanOrEqual(r.cues[k - 1].at + r.cues[k - 1].dur);
      // 1 回の中で同じ記事を読まない
      const voiced = keys.filter(Boolean);
      expect(new Set(voiced).size).toBe(voiced.length);
      if (corner === "weather") {
        // 天気と道は相方が読む。この先の天気が変わる時はそれも
        expect(keys.some((k) => /weather_now\.clear/.test(k))).toBe(true);
        expect(keys.some((k) => /weather_change\.rain/.test(k))).toBe(true);
        expect(r.cues.filter((c) => /weather_|ride/.test(c.key)).every((c) => c.speaker === "partner")).toBe(true);
      }
      if (corner === "econ") {
        // 業者の動き: 前置きを読み、中身は字幕だけの 1 行で出す
        const k = keys.findIndex((x) => /game_econ\.territory/.test(x));
        expect(k).toBeGreaterThan(0);
        expect(keys[k + 1]).toBe("");
        expect(r.cues[k + 1].text.ja).toBe("A社が駅前を取った");
        expect(r.cues[k + 1].dur).toBe(ECON_LINE_S);
        expect(keys.some((x) => /news\.news\.econ/.test(x))).toBe(true);
      }
    }
    // 配達をしていない時（econ が null）は業者の動きを読まない
    const r = planBreak({ script: sc, station: "news", index: 2, cycle: 2, gap, info: { ...info, econ: null }, memo: newMemo(), dur: fdur });
    expect(r.cues.some((c) => /game_econ/.test(c.key) || !c.key)).toBe(false);
  });

  it("ニュースの局（本物の台本と声）: 3 巡りの間、どの回も下地の終わり近くまで読み、記事は続けて同じ物を読まない", () => {
    let memo = newMemo();
    const read: string[] = [];
    for (let n = 0; n < 24; n++) {
      const i = n % 8;
      const next = (i + 1) % 8;
      const r = planBreak({ script, station: "news", index: i, cycle: 3 + Math.floor(n / 8), gap: STATIONS.news.gap, info: { ...info, econ: [{ kind: "took", text: "A社が駅前を取った" }] }, memo, dur });
      memo = r.memo;
      const end = STATIONS.news.gap + song("news", next).dur - NEWS_TAIL_S;
      const last = r.cues.at(-1)!;
      expect(last.at + last.dur).toBeLessThanOrEqual(end + 1e-6);
      // 記事は 110〜140 字・約 17〜20 秒（2026-12-02 に長くした）。つなぎと間を足した記事 1 本ぶん（約 25 秒）以上の空きを残さない
      expect(end - (last.at + last.dur)).toBeLessThan(25);
      for (const c of r.cues) if (c.key) expect(dur(c.key.split("/")[1])).toBeGreaterThan(0);
      for (const c of r.cues) if (/news\.news\./.test(c.key)) read.push(c.key);
    }
    // 直近 20 本の中で同じ記事を読まない
    for (let k = 0; k < read.length; k++) expect(read.slice(Math.max(0, k - 20), k)).not.toContain(read[k]);
  });

  it("ニュースの局（本物の台本と声）: 記事が替わる時は、少し長めの間とその記事のつなぎ（「続きまして、〜についてです」）を挟む", () => {
    let memo = newMemo();
    let bridged = 0;
    for (let n = 0; n < 16; n++) {
      const i = n % 8;
      const r = planBreak({ script, station: "news", index: i, cycle: 7 + Math.floor(n / 8), gap: STATIONS.news.gap, info: { ...info, nextKind: "rain", econ: [{ kind: "took", text: "A社が駅前を取った" }] }, memo, dur });
      memo = r.memo;
      const keys = r.cues.map((c) => c.key);
      keys.forEach((k, j) => {
        if (!/news\.news\./.test(k)) return;
        const prev = keys[j - 1] ?? "";
        // コーナーの見出しのすぐ後の記事は、つなぎ無し。ほかはその記事のつなぎが前にある
        if (/\.corner\.|\.ident\./.test(prev)) return;
        const id = k.split("/")[1];
        const b = script.lines.find((l) => l.kind === "bridge" && (l as ScriptLine).for === id)!;
        expect(prev).toBe(`news/${b.id}`);
        const pb = r.cues[j - 1];
        expect(r.cues[j].at - (pb.at + pb.dur)).toBeCloseTo(BRIDGE_SPACE_S, 5);
        const before = r.cues[j - 2];
        expect(pb.at - (before.at + before.dur)).toBeGreaterThanOrEqual(TOPIC_PAUSE_S - 1e-6);
        expect(pb.at - (before.at + before.dur)).toBeCloseTo(before.key ? NEWS_SPACE_S + TOPIC_PAUSE_S : NEWS_SPACE_S * 0.5 + TOPIC_PAUSE_S, 5);
        bridged++;
      });
      // 天気の局: 今の天気の後、この先の天気・道の前に相方のつなぎ
      if (NEWS_CORNERS[(i + 1) % 8] === "weather") {
        const w = keys.findIndex((k) => /weather_change\.rain/.test(k));
        if (w > 0 && /weather_now/.test(keys[w - 2] ?? "")) expect(keys[w - 1]).toMatch(/news\.bridge\.weather_change\./);
        expect(r.cues.filter((c) => /bridge\.(weather_change|ride)/.test(c.key)).every((c) => c.speaker === "partner")).toBe(true);
      }
    }
    expect(bridged).toBeGreaterThan(20);
  });

  it("チルの局: 3 回に 1 回だけ名乗る", () => {
    const sc = fake();
    let memo = newMemo();
    const said: number[] = [];
    for (let i = 0; i < 9; i++) {
      const r = planBreak({ script: sc, station: "chill", index: i % 8, cycle: 1, gap: STATIONS.chill.gap, info, memo, dur: () => undefined });
      memo = r.memo;
      if (r.cues.length) {
        said.push(i);
        expect(r.cues).toHaveLength(1);
        expect(r.cues[0].key).toMatch(/^chill\/chill\.ident\./);
        expect(r.cues[0].at + r.cues[0].dur).toBeLessThanOrEqual(STATIONS.chill.gap);
      }
    }
    expect(said).toEqual([0, 3, 6]);
  });

  it("景況の業者の動きは、直近の日の物を種類が重ならないよう新しい順に", () => {
    const news = [
      { day: 4, kind: "took" as const, text: "古い" },
      { day: 5, kind: "took" as const, text: "a" },
      { day: 5, kind: "lost" as const, text: "b" },
      { day: 5, kind: "price" as const, text: "c" },
    ];
    expect(latestEcon(news)).toEqual([
      { kind: "price", text: "c" },
      { kind: "lost", text: "b" },
    ]);
    expect(latestEcon([])).toEqual([]);
  });

  it("時間帯の区切り", () => {
    expect([0, 4.9, 5, 9.9, 10, 15.9, 16, 18.9, 19, 23.9].map(timeBand)).toEqual(["late", "late", "morning", "morning", "noon", "noon", "evening", "evening", "night", "night"]);
  });
});

describe("雑学の局（声の草案 17 章）", () => {
  // 台本は受け取った本から作る（声を作る前でも確かめられるように）。声の長さは並びの長さ（radio-trivia-plan.json）
  const voices = JSON.parse(readFileSync("assets-source/radio/voices.json", "utf8")).voices as Record<string, { genres?: string[] }>;
  const who = (g: string) => Object.keys(voices).find((k) => voices[k].genres?.includes(g))!.split(".")[1] as "kotoha" | "bungo";
  const files = readdirSync("assets-source/radio/trivia").filter((f) => f.endsWith(".json"));
  const trivia = files.flatMap((f) => JSON.parse(readFileSync(`assets-source/radio/trivia/${f}`, "utf8")).trivia) as { id: string; genre: string; title: string; fit?: { season?: ("snow" | "green")[] }; parts: { text: string; en: string }[] }[];
  const tscript: RadioScript = { version: 1, names: {}, lines: [], trivia: trivia.map((t) => ({ id: t.id, genre: t.genre, speaker: who(t.genre), title: t.title, ...(t.fit ? { fit: t.fit } : {}), parts: t.parts })) };
  const plan = new Map<string, number>(TRIVIA_ORDER.flatMap((p) => p.parts.map((d, i) => [`${p.id}.${i + 1}`, d] as [string, number])));
  const tdur = (k: string) => plan.get(k);
  const plan1 = (index: number, inf = info) => planBreak({ script: tscript, station: "trivia", index, cycle: 0, gap: gapAfter("trivia", index), info: inf, memo: newMemo(), dur: tdur });

  it("曲の間ごとに並びの本を 1 本、合図の後から段落の間を置いて語り、曲の間に収まる", () => {
    for (let i = 0; i < TRIVIA_ORDER.length; i++) {
      const slot = triviaAt(i)!;
      const piece = tscript.trivia!.find((t) => t.id === slot.id)!;
      if (piece.fit) continue;
      const r = plan1(i);
      expect(r.cues.length).toBe(piece.parts.length);
      expect(r.cues[0].at).toBe(TRIVIA_HEAD_S);
      expect(r.cues[0].key).toBe(`trivia/${piece.id}.1`);
      expect(r.cues.every((c) => c.speaker === piece.speaker && c.topic === piece.title)).toBe(true);
      for (let k = 1; k < r.cues.length; k++) expect(r.cues[k].at).toBeCloseTo(r.cues[k - 1].at + r.cues[k - 1].dur + TRIVIA_PARA_S, 6);
      const last = r.cues[r.cues.length - 1];
      expect(last.at + last.dur + TRIVIA_TAIL_S).toBeCloseTo(gapAfter("trivia", i), 6);
    }
  });

  it("ジャンルで語り手が分かれる（ことは: 生き物・自然・食べ物、文吾: 言葉など）", () => {
    expect(tscript.trivia!.filter((t) => t.genre === "animal").every((t) => t.speaker === "kotoha")).toBe(true);
    expect(tscript.trivia!.filter((t) => t.genre === "words").every((t) => t.speaker === "bungo")).toBe(true);
  });

  it("冬の本は雪の無い季節に流さず、収まる長さの別の本に替える", () => {
    const snowIdx = Array.from({ length: TRIVIA_ORDER.length }, (_, i) => i).find((i) => triviaAt(i)!.fit?.season?.includes("snow"));
    expect(snowIdx).toBeDefined();
    const i = snowIdx!;
    const green = pickTrivia(tscript, i, gapAfter("trivia", i), { ...info, snowSeason: false }, tdur)!;
    expect(green.id).not.toBe(triviaAt(i)!.id);
    expect(green.fit?.season?.includes("snow")).toBeFalsy();
    const r = plan1(i, { ...info, snowSeason: false });
    const last = r.cues[r.cues.length - 1];
    expect(last.at + last.dur).toBeLessThanOrEqual(gapAfter("trivia", i) - TRIVIA_TAIL_S + 1e-6);
    // 雪の季節ならそのまま
    expect(pickTrivia(tscript, i, gapAfter("trivia", i), { ...info, snowSeason: true }, tdur)!.id).toBe(triviaAt(i)!.id);
  });
});

describe("まどろみの時報（2026-12-02）", () => {
  const chillGap = STATIONS.chill.gap;
  const at = (hour: number, memo: BreakMemo, index = 0) => planBreak({ script, station: "chill", index, cycle: 1, gap: chillGap, info: { ...info, hour }, memo, dur });
  it("時が変わって最初の曲の間に「まどろみチャンネルです。〜時になりました。」。点けて最初の曲の間と、同じ時の間は言わない", () => {
    const first = at(13.2, newMemo());
    expect(first.cues.some((c) => c.key.includes("chill.hour"))).toBe(false);
    const same = at(13.6, first.memo, 1);
    expect(same.cues.some((c) => c.key.includes("chill.hour"))).toBe(false);
    const next = at(14.1, same.memo, 2);
    expect(next.cues.map((c) => c.key)).toEqual(["chill/chill.hour.14.1"]);
    expect(next.cues[0].text.ja).toBe("まどろみチャンネルです。午後二時になりました。");
    expect(next.cues[0].at + next.cues[0].dur).toBeLessThanOrEqual(chillGap);
    // 日をまたぐ
    expect(at(0.1, at(23.9, newMemo()).memo).cues.map((c) => c.key)).toEqual(["chill/chill.hour.0.1"]);
  });
  it("24 時間分の声が目録にあり、曲の間に収まる", () => {
    for (let h = 0; h < 24; h++) {
      const d = dur(`chill.hour.${h}.1`);
      expect(d).toBeGreaterThan(0);
      expect(VOICE_FROM_S + d!).toBeLessThanOrEqual(chillGap);
    }
  });
});
