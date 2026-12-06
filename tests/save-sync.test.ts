// 端末の保存とサーバーの保存の同期の判断（src/shared/save-sync.ts。2026-12-06 のユーザーの指定）
import { describe, expect, it } from "vitest";
import type { CloudDoc } from "../src/shared/online.ts";
import { AHEAD_ODOMETER_M, docProgress, docSavedAt, isUrgentChange, NEAR_MS, nextPushAt, pickNewer, retryDelay, serverAhead, summarizeDoc, SYNC_TIMING } from "../src/shared/save-sync.ts";

const T = Date.parse("2026-12-06T05:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const save = (at: number, money: number, delivered: number, odometer = 1000) => ({ savedAt: iso(at), odometer, work: { money, delivered } });
const doc = (worlds: CloudDoc["worlds"]): CloudDoc => ({ v: 1, worlds });
const EMPTY = doc({});

describe("中身の要点", () => {
  it("世界ごとに所持金・届けた件数・距離・保存の時刻を読む", () => {
    const d = doc({ island: save(T, 12345, 7, 4200), generated: { odometer: "x" } });
    expect(summarizeDoc(d)).toEqual([
      { world: "generated", odometer: null, money: null, delivered: null, savedAt: 0 },
      { world: "island", odometer: 4200, money: 12345, delivered: 7, savedAt: T },
    ]);
  });
  it("いちばん新しい保存の時刻と、世界をまたいだ合計", () => {
    const d = doc({ island: save(T, 500, 3, 100), hokkaido: save(T + 5000, 200, 2, 50) });
    expect(docSavedAt(d)).toBe(T + 5000);
    expect(docProgress(d)).toEqual({ delivered: 5, money: 700, odometer: 150 });
    expect(docSavedAt(EMPTY)).toBe(0);
  });
});

describe("いつ送るか", () => {
  it("配達の件数かお金が動いたら早めに送る。距離だけなら急がない", () => {
    const p = { delivered: 3, money: 1000, odometer: 500 };
    expect(isUrgentChange(null, p)).toBe(true);
    expect(isUrgentChange(p, { ...p, odometer: 900 })).toBe(false);
    expect(isUrgentChange(p, { ...p, delivered: 4 })).toBe(true);
    expect(isUrgentChange(p, { ...p, money: 1200 })).toBe(true);
  });
  it("送ってから間を空ける。急ぐ時は短い間", () => {
    const now = T;
    expect(nextPushAt({ now, lastPushAt: 0, retryAt: 0, urgent: false })).toBe(now + SYNC_TIMING.debounceMs);
    expect(nextPushAt({ now, lastPushAt: now - 1000, retryAt: 0, urgent: false })).toBe(now - 1000 + SYNC_TIMING.gapMs);
    expect(nextPushAt({ now, lastPushAt: now - 1000, retryAt: 0, urgent: true })).toBe(now - 1000 + SYNC_TIMING.urgentGapMs);
    expect(SYNC_TIMING.urgentGapMs).toBeLessThan(SYNC_TIMING.gapMs);
  });
  it("送れなかった後は、送り直す時刻まで待つ。失敗が続くほど延ばし、上限で止める", () => {
    expect(nextPushAt({ now: T, lastPushAt: 0, retryAt: T + 20_000, urgent: true })).toBe(T + 20_000);
    expect(retryDelay(0)).toBe(SYNC_TIMING.retryMs[0]);
    expect(retryDelay(1)).toBeGreaterThan(retryDelay(0));
    expect(retryDelay(99)).toBe(SYNC_TIMING.retryMs[SYNC_TIMING.retryMs.length - 1]);
  });
});

describe("どちらが新しいか", () => {
  const server = doc({ island: save(T, 777, 10) });

  it("日時の新しい方を勧める", () => {
    const local = doc({ island: save(T + 10 * 60_000, 555, 8) });
    expect(pickNewer({ kind: "conflict", local, server })).toMatchObject({ pick: "local", reason: "newer", localAt: T + 600_000, serverAt: T });
    const older = doc({ island: save(T - 10 * 60_000, 555, 12) });
    expect(pickNewer({ kind: "conflict", local: older, server })).toMatchObject({ pick: "server", reason: "newer" });
  });

  it("この端末の「最後に変わった」時刻があれば、保存の時刻より先に使う（変わらない保存し直しで新しく見せない）", () => {
    const local = doc({ island: save(T + 10 * 60_000, 777, 10) });
    expect(pickNewer({ kind: "conflict", local, localChangedAt: T - 5 * 60_000, server })).toMatchObject({ pick: "server", reason: "newer", localAt: T - 300_000 });
  });

  it("この端末が前の同期から変わっていなければ、日時に関わらずサーバー", () => {
    const local = doc({ island: save(T + 3_600_000, 555, 8) });
    expect(pickNewer({ kind: "remote", local, server })).toMatchObject({ pick: "server", reason: "unchanged" });
  });

  it("片方が空なら、もう一方", () => {
    expect(pickNewer({ kind: "conflict", local: EMPTY, server })).toMatchObject({ pick: "server", reason: "only" });
    expect(pickNewer({ kind: "remote", local: server, server: EMPTY })).toMatchObject({ pick: "local", reason: "only" });
  });

  it("日時が近い（時計のずれの幅）なら、届けた件数、次に距離の多い方", () => {
    const near = T + NEAR_MS - 1;
    expect(pickNewer({ kind: "conflict", local: doc({ island: save(near, 0, 9) }), server })).toMatchObject({ pick: "server", reason: "progress" });
    expect(pickNewer({ kind: "conflict", local: doc({ island: save(T - 5000, 0, 11) }), server })).toMatchObject({ pick: "local", reason: "progress" });
    expect(pickNewer({ kind: "conflict", local: doc({ island: save(T - 5000, 0, 10, 2000) }), server })).toMatchObject({ pick: "local", reason: "progress" });
  });

  it("進み具合も同じなら新しい方、時刻まで同じならサーバー", () => {
    expect(pickNewer({ kind: "conflict", local: doc({ island: save(T + 5000, 0, 10) }), server })).toMatchObject({ pick: "local", reason: "newer" });
    expect(pickNewer({ kind: "conflict", local: doc({ island: save(T, 0, 10) }), server })).toMatchObject({ pick: "server", reason: "tie" });
  });

  it("サーバーの中身に保存の時刻が無ければ、サーバーが受けた時刻で比べる", () => {
    const bare = doc({ island: { work: { money: 1, delivered: 1 } } });
    expect(pickNewer({ kind: "conflict", local: doc({ island: save(T, 0, 0) }), server: bare, serverUpdatedAt: T + 3_600_000 })).toMatchObject({ pick: "server", reason: "newer", serverAt: T + 3_600_000 });
  });
});

describe("サーバーが先に進んでいるか（進んでいなければ、この端末の保存で上書きして選ぶ画面を出さない）", () => {
  it("同じ中身・サーバーの方が少し遅れている（送り遅れ）は、進んでいない", () => {
    // 2026-12-06 のユーザーの画面: この端末 153 件・383.7 km、サーバー 151 件・378.1 km
    expect(serverAhead(doc({ island: save(T, 0, 153, 383_700) }), doc({ island: save(T, 0, 151, 378_100) }))).toBe(false);
    expect(serverAhead(doc({ island: save(T, 0, 153, 383_700) }), doc({ island: save(T, 0, 153, 383_700) }))).toBe(false);
  });
  it("届けた件数が多いか、走った距離がはっきり長いと、先に進んでいる（ほかの端末で遊んだ）", () => {
    expect(serverAhead(doc({ island: save(T, 0, 10, 5000) }), doc({ island: save(T, 0, 11, 5000) }))).toBe(true);
    expect(serverAhead(doc({ island: save(T, 0, 10, 5000) }), doc({ island: save(T, 0, 10, 5000 + AHEAD_ODOMETER_M + 1) }))).toBe(true);
    expect(serverAhead(doc({ island: save(T, 0, 10, 5000) }), doc({ island: save(T, 0, 10, 5000 + AHEAD_ODOMETER_M) }))).toBe(false);
  });
  it("片方が空: サーバーが空なら進んでいない、この端末が空なら進んでいる", () => {
    expect(serverAhead(doc({ island: save(T, 0, 1) }), EMPTY)).toBe(false);
    expect(serverAhead(EMPTY, doc({ island: save(T, 0, 1) }))).toBe(true);
  });
});
