import { describe, expect, it } from "vitest";
import {
  BARS,
  SONGS_PER_STATION,
  gapAfter,
  STATIONS,
  STATION_IDS,
  TRIVIA_ORDER,
  breakNotice,
  cycleSeconds,
  makeSong,
  nextStation,
  parseStation,
  radioAt,
  radioClock,
  radioJumpTo,
  slotsOf,
  song,
  triviaAt,
  triviaGap,
} from "../src/audio/radio.ts";

describe("ゲーム内ラジオ（App Store の草案 7.13）", () => {
  it("同じ局・番号なら同じ曲を作る。局の型の範囲に収まる", () => {
    for (const id of STATION_IDS) {
      const st = STATIONS[id];
      for (let i = 0; i < SONGS_PER_STATION; i++) {
        const a = makeSong(id, i);
        expect(makeSong(id, i)).toEqual(a);
        expect(a.bpm).toBeGreaterThanOrEqual(st.bpm[0]);
        expect(a.bpm).toBeLessThanOrEqual(st.bpm[1]);
        expect(st.keys).toContain(a.key);
        expect(a.chords).toHaveLength(BARS);
        expect(a.melody).toHaveLength(BARS);
        for (const row of a.melody) expect(row).toHaveLength(8);
        // 曲の長さは 1 分半〜2 分半（ニュースの局の下地は 1 分強）。曲を流さない局（雑学。2026-12-03）は 0
        if (st.noSongs) expect(a.dur).toBe(0);
        else {
          expect(a.dur).toBeGreaterThan(st.program === "news" ? 60 : 90);
          expect(a.dur).toBeLessThan(160);
        }
        // 旋律の音は陽音階（主音から 0・2・4・7・9 半音）
        for (const row of a.melody) for (const m of row) if (m > 0) expect([0, 2, 4, 7, 9]).toContain((((m - a.key) % 12) + 12) % 12);
        // 終わりの小節は主音で始まる
        expect(a.melody[BARS - 1][0] % 12).toBe(a.key % 12);
      }
    }
  });

  it("局の中の曲は題名がそろって違い、局ごとに速さの幅が分かれる", () => {
    for (const id of STATION_IDS) {
      const titles = new Set(Array.from({ length: SONGS_PER_STATION }, (_, i) => song(id, i).title.ja));
      // ニュースの局の題名はコーナーの名前（繰り返す）
      expect(titles.size).toBe(id === "news" ? 3 : SONGS_PER_STATION);
      for (let i = 0; i < SONGS_PER_STATION; i++) expect(song(id, i).artist.en).toMatch(/^[\x20-\x7e]+$/);
    }
    // チルの局はお便りの局より遅め。ニュースの局の下地は旋律を持たない
    expect(STATIONS.chill.bpm[1]).toBeLessThanOrEqual(STATIONS.shiokaze.bpm[0] + 2);
    expect(STATIONS.news.density).toBe(0);
  });

  it("実時刻から今の曲と位置が決まり、時が進むと曲の間を挟んで次の曲へ移る", () => {
    for (const id of STATION_IDS) {
      const cyc = cycleSeconds(id);
      const t0 = 1_800_000_000;
      const a = radioAt(id, t0);
      const b = radioAt(id, t0 + cyc);
      expect(b.song.index).toBe(a.song.index);
      expect(b.t).toBeCloseTo(a.t, 3);
      // 1 巡りの間に全部の曲が 1 回ずつ流れる
      const seen = new Set<number>();
      let gaps = 0;
      let prevGap = false;
      let prevIndex = -1;
      for (let s = 0; s < cyc; s += 1) {
        const p = radioAt(id, t0 + s);
        seen.add(p.song.index);
        // 曲を流さない局は、曲の間が続けて並ぶ（番号が替わる所を数える）
        if (p.gap && (!prevGap || (STATIONS[id].noSongs && p.song.index !== prevIndex))) gaps++;
        prevGap = p.gap;
        prevIndex = p.song.index;
        if (STATIONS[id].noSongs) expect(p.gap).toBe(true);
        expect(p.t).toBeGreaterThanOrEqual(0);
        expect(p.t).toBeLessThan(p.song.dur + gapAfter(id, p.song.index));
      }
      expect(seen.size).toBe(slotsOf(id));
      expect(gaps).toBeGreaterThanOrEqual(slotsOf(id) - 1);
    }
    // 局ごとに始まりがずれる（同じ時刻に別の曲・別の所）
    const t = 1_800_000_123;
    const pos = STATION_IDS.map((id) => radioAt(id, t));
    expect(new Set(pos.map((p) => `${p.song.station}:${p.song.index}:${Math.round(p.t)}`)).size).toBe(3);
  });

  it("雑学の局は曲を流さない（2026-12-03 ユーザーの指定）: 本の曲の間が続けて並び、確認用の飛び先は次の本の始まりの手前", () => {
    expect(STATIONS.trivia.noSongs).toBe(true);
    for (let i = 0; i < 16; i++) expect(song("trivia", i).dur).toBe(0);
    // ほかの局は今まで通り曲を流す
    for (const id of ["news", "chill"] as const) expect(song(id, 0).dur).toBeGreaterThan(60);
    // 1 巡りの長さ = 本の曲の間の合計
    let sum = 0;
    for (let i = 0; i < slotsOf("trivia"); i++) sum += gapAfter("trivia", i);
    expect(cycleSeconds("trivia")).toBeCloseTo(sum, 3);
    // 次の本の始まりの 5 秒前へ飛ぶ
    const s = radioJumpTo("trivia", false, 5);
    expect(s).toBeGreaterThan(0);
    const p = radioAt("trivia", radioClock() + 5);
    expect(p.gap).toBe(true);
    expect(p.t).toBeLessThan(0.5);
  });

  it("選局の順は 切 → はまなす雑学室 → はまなす島ニュース → まどろみ → 切。保存の値を読む（前の局の値は切。隠したしおかぜ便りは雑学の局）", () => {
    expect(nextStation(null)).toBe("trivia");
    expect(nextStation("trivia")).toBe("news");
    expect(nextStation("chill")).toBe(null);
    expect(nextStation(null, -1)).toBe("chill");
    expect(nextStation("trivia", -1)).toBe(null);
    expect(parseStation("shiokaze")).toBe("trivia");
    expect(parseStation("news")).toBe("news");
    expect(parseStation("machikado")).toBe(null);
    expect(parseStation("off")).toBe(null);
    expect(parseStation(null)).toBe(null);
  });

  it("雑学の局: 曲の間は後に語る本の長さで決まり、1 巡りに全部の本が 8 回ずつ（曲を替えて）入る（声の草案 17 章）", () => {
    const n = TRIVIA_ORDER.length;
    expect(n).toBeGreaterThan(0);
    expect(slotsOf("trivia")).toBe(SONGS_PER_STATION * n);
    for (let i = 0; i < slotsOf("trivia"); i++) {
      const p = triviaAt(i)!;
      expect(gapAfter("trivia", i)).toBeCloseTo(triviaGap(p.parts), 6);
      // 曲は 8 曲を回す（同じ曲の題）
      expect(song("trivia", i).title.ja).toBe(song("trivia", i % SONGS_PER_STATION).title.ja);
      expect(song("trivia", i).index).toBe(i);
    }
    const ids = new Set(Array.from({ length: n }, (_, i) => triviaAt(i)!.id));
    expect(ids.size).toBe(n);
    // 1 本の曲の間は 2〜3 分ほど
    for (const p of TRIVIA_ORDER) {
      expect(triviaGap(p.parts)).toBeGreaterThan(90);
      expect(triviaGap(p.parts)).toBeLessThan(240);
    }
  });

  it("曲の間の知らせは時刻・天気・この先の天気・今日の目当てを 1 行に並べる", () => {
    const n = breakNotice("shiokaze", { hour: 15.5, weather: "晴れ", next: "雨", goals: { done: 2, all: 3 } }, (x) => ({ 晴れ: "Clear", 雨: "Rain" })[x] ?? x);
    expect(n.ja).toBe("しおかぜ便り　15:30　晴れ　16 時ごろから雨　今日の目当て 2 / 3");
    expect(n.en).toBe("Shiokaze Letters  15:30  Clear  Rain from about 16:00  Today's goals 2 / 3");
    const m = breakNotice("chill", { hour: 23.99, weather: "雪", next: null, goals: null });
    expect(m.ja).toBe("まどろみ　23:59　雪");
  });
});
