import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAP_S, LONG_GAP_S, STATION_IDS, gapAfter, radioAt, cycleSeconds } from "../src/audio/radio.ts";
import { type BreakMemo, type RadioScript, INTRO_LEAD_S, VOICE_FROM_S, newMemo, planBreak, timeBand } from "../src/audio/radio-script.ts";

const script = JSON.parse(readFileSync("public/radio/voice/script.json", "utf8")) as RadioScript;
const manifest = JSON.parse(readFileSync("public/radio/voice/manifest.json", "utf8")) as { items: Record<string, { dur: number }> };
const dur = (k: string) => manifest.items[k]?.dur;
const info = { hour: 15.5, weather: "晴れ", next: null, goals: { done: 1, all: 3 }, kind: "clear" as const, nextKind: null, snowSeason: false, car: false };

describe("ラジオの台詞の並べ方（声の草案 3 章・13.1）", () => {
  it("2・5・8 曲目の後だけ長い曲の間。1 巡りの長さは決まっていて、実時刻から何巡り目かが出る", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(gapAfter)).toEqual([GAP_S, LONG_GAP_S, GAP_S, GAP_S, LONG_GAP_S, GAP_S, GAP_S, LONG_GAP_S]);
    const cyc = cycleSeconds("shiokaze");
    const a = radioAt("shiokaze", 1_800_000_000);
    expect(radioAt("shiokaze", 1_800_000_000 + cyc).cycle).toBe(a.cycle + 1);
  });

  it("ふつうの曲の間: 声 1 と曲の紹介。紹介は曲の頭の 0.6 秒前に終わり、声は重ならず合図の後から", () => {
    for (const station of STATION_IDS) {
      let memo: BreakMemo = newMemo();
      for (let i = 0; i < 8; i++) {
        if (gapAfter(i) !== GAP_S) continue;
        const r = planBreak({ script, station, index: i, cycle: 5, gap: GAP_S, info, memo, dur });
        memo = r.memo;
        expect(r.cues.length).toBeGreaterThanOrEqual(1);
        const last = r.cues.at(-1)!;
        expect(last.key).toBe(`${station}/${station}.song_intro.${(i + 1) % 8}.1`);
        expect(last.at + last.dur).toBeCloseTo(GAP_S - INTRO_LEAD_S, 5);
        expect(r.cues[0].at).toBeGreaterThanOrEqual(VOICE_FROM_S);
        for (let k = 1; k < r.cues.length; k++) expect(r.cues[k].at).toBeGreaterThanOrEqual(r.cues[k - 1].at + r.cues[k - 1].dur);
        // 声のファイルが目録にある
        for (const c of r.cues) expect(dur(c.key.split("/")[1])).toBeGreaterThan(0);
      }
    }
  });

  it("長い曲の間: トーク 1 本（話し手と相方）と曲の紹介が収まる。条件の合わない話は選ばない", () => {
    for (const station of STATION_IDS) {
      const seen = new Set<string>();
      let memo = newMemo();
      for (let cycle = 0; cycle < 12; cycle++) {
        for (const i of [1, 4, 7]) {
          const r = planBreak({ script, station, index: i, cycle, gap: LONG_GAP_S, info, memo, dur });
          memo = r.memo;
          const talk = r.cues.filter((c) => c.key.includes(".talk."));
          expect(talk.length).toBeGreaterThanOrEqual(3);
          expect(new Set(talk.map((c) => c.speaker))).toEqual(new Set(["host", "partner"]));
          const id = talk[0].key.split("/")[1].replace(/\.\d+$/, "");
          seen.add(id);
          const t = script.lines.find((l) => l.id === id)!;
          // 夏の昼・晴れなので、雪の季節・夜だけの話は出ない
          if (t.kind === "talk") {
            expect(t.fit?.season?.includes("snow") ?? false).toBe(false);
            expect(t.fit?.time?.includes("night") ?? false).toBe(false);
          }
          const last = r.cues.at(-1)!;
          expect(last.key).toContain(".song_intro.");
          expect(last.at + last.dur).toBeLessThanOrEqual(LONG_GAP_S - INTRO_LEAD_S + 1e-6);
          for (let k = 1; k < r.cues.length; k++) expect(r.cues[k].at).toBeGreaterThanOrEqual(r.cues[k - 1].at + r.cues[k - 1].dur);
        }
      }
      // 最近 10 本を避けるので、続けて聞くと色々な話が出る
      expect(seen.size).toBeGreaterThanOrEqual(6);
    }
  });

  it("話題の順: 天気が変わる → 目当てが全部済んだ → 時間帯が変わった → 3 回に 1 回は名乗り", () => {
    const base = { script, station: "machikado" as const, index: 2, cycle: 3, gap: GAP_S, dur };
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

  it("時間帯の区切り", () => {
    expect([0, 4.9, 5, 9.9, 10, 15.9, 16, 18.9, 19, 23.9].map(timeBand)).toEqual(["late", "late", "morning", "morning", "noon", "noon", "evening", "evening", "night", "night"]);
  });
});
