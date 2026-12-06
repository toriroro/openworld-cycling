// 英語のラジオ（2026-12-06。声の草案 21 章）。日本語で遊ぶ人には、英語の目録も声も読まず、局の進み方も前と同じであること。
import { readFileSync, existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STATION_IDS, TRIVIA_ORDER, cycleSeconds, slotsOf, SONGS_PER_STATION, triviaAllowed, triviaAt } from "../src/audio/radio.ts";
import { RadioVoice } from "../src/audio/radio-voice.ts";
import { setLang } from "../src/shared/i18n.ts";
import PLAN from "../src/audio/radio-trivia-plan.json";
import PLAN_EN from "../src/audio/radio-trivia-plan-en.json";

const JA_MANIFEST = JSON.parse(readFileSync("public/radio/voice/manifest.json", "utf8"));
const JA_SCRIPT = JSON.parse(readFileSync("public/radio/voice/script.json", "utf8"));
const EN_MANIFEST = JSON.parse(readFileSync("public/radio/voice-en/manifest.json", "utf8"));

afterEach(() => {
  setLang("ja");
  vi.unstubAllGlobals();
});

/** fetch の代わり: 目録・台本は本物を返し、声は空のバイトを返す。読んだ URL を覚える */
function stubFetch() {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (u: string) => {
    urls.push(u);
    const path = u.split("?")[0];
    const body = path.endsWith("voice/script.json")
      ? JA_SCRIPT
      : path.endsWith("voice/manifest.json")
        ? JA_MANIFEST
        : path.endsWith("voice-en/manifest.json")
          ? EN_MANIFEST
          : null;
    return { ok: true, json: async () => body, arrayBuffer: async () => new ArrayBuffer(8) };
  });
  return urls;
}
const fakeCtx = () => ({ createGain: () => ({ gain: { value: 1, setValueAtTime() {} }, connect() {} }), currentTime: 0 }) as unknown as AudioContext;

describe("英語のラジオ（声の草案 21 章）", () => {
  it("日本語の時: 雑学の本の並び・1 巡りの長さは英語を入れる前と同じ（TRIVIA_ORDER のまま）。英語で外す本も語る", () => {
    setLang("ja");
    const n = TRIVIA_ORDER.length;
    for (let i = -3; i < n * 2; i++) expect(triviaAt(i)).toBe(TRIVIA_ORDER[((i % n) + n) % n]);
    expect(slotsOf("trivia")).toBe(SONGS_PER_STATION * n);
    for (const id of PLAN_EN.excluded) expect(triviaAllowed(id)).toBe(true);
    // 英語に切り替えて戻しても、日本語の 1 巡りの長さは変わらない（覚えておく表を言語で分けている）
    const ja = STATION_IDS.map((s) => cycleSeconds(s));
    setLang("en");
    STATION_IDS.map((s) => cycleSeconds(s));
    setLang("ja");
    expect(STATION_IDS.map((s) => cycleSeconds(s))).toEqual(ja);
  });

  it("英語の時: 日本語が分からないと伝わらない本は並びにも出さない", () => {
    setLang("en");
    const n = TRIVIA_ORDER.length - PLAN_EN.excluded.length;
    expect(slotsOf("trivia")).toBe(SONGS_PER_STATION * n);
    for (let i = 0; i < n; i++) expect(PLAN_EN.excluded).not.toContain(triviaAt(i)!.id);
    for (const id of PLAN_EN.excluded) expect(triviaAllowed(id)).toBe(false);
  });

  it("日本語の時: 英語の目録も英語の声も読まない", async () => {
    setLang("ja");
    const urls = stubFetch();
    const v = new RadioVoice(fakeCtx());
    for (const s of ["news", "chill"] as const) await v.prepare(s);
    expect(urls.length).toBeGreaterThan(10);
    expect(urls.filter((u) => u.includes("voice-en"))).toEqual([]);
    expect(v.english).toBeNull();
    expect(v.credits).toEqual(JA_MANIFEST.credits);
  });

  it("英語の時: 英語の目録を読み、声は英語の物を読む", async () => {
    setLang("en");
    const urls = stubFetch();
    const v = new RadioVoice(fakeCtx());
    await v.prepare("news");
    const voices = urls.filter((u) => u.includes(".m4a"));
    expect(voices.length).toBeGreaterThan(10);
    expect(voices.every((u) => u.includes("/radio/voice-en/news/"))).toBe(true);
    expect(v.credits).toEqual(EN_MANIFEST.credits);
  });

  it("英語の時でも、英語の目録の元の版が日本語と違えば英語の目録は使わない（日本語の声に戻る）", async () => {
    setLang("en");
    const real = EN_MANIFEST.sourceVersion;
    EN_MANIFEST.sourceVersion = real - 1;
    try {
      const urls = stubFetch();
      const v = new RadioVoice(fakeCtx());
      await v.prepare("news");
      expect(v.english).toBeNull();
      expect(urls.filter((u) => u.includes(".m4a") && u.includes("voice-en"))).toEqual([]);
    } finally {
      EN_MANIFEST.sourceVersion = real;
    }
  });

  it("英語の目録・雑学の並びは今の日本語の版から作ってある（日本語を作り直したら、英語の目録も作り直す）。声のファイルがそろう", () => {
    expect(EN_MANIFEST.sourceVersion).toBe(JA_MANIFEST.version);
    expect(EN_MANIFEST.sourceVersion).toBe(JA_SCRIPT.version);
    expect(PLAN_EN.sourceVersion).toBe(PLAN.version);
    const keys = Object.keys(EN_MANIFEST.items);
    expect(keys.length).toBeGreaterThan(1000);
    for (const k of keys) {
      expect(JA_MANIFEST.items[k]).toBeDefined();
      expect(existsSync(`public/radio/voice-en/${k.split(".")[0]}/${k}.m4a`)).toBe(true);
    }
    // 外した本の声は無い
    for (const id of PLAN_EN.excluded) expect(keys.some((k) => k.startsWith(`trivia/${id}.`) || k.startsWith(`${id}.`))).toBe(false);
  });
});
