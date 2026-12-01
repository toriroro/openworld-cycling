// アプリ内更新の 1 層目: 設定とお知らせ（アプリ内更新の草案 1.1）と、版の見比べ（3 章の 1）
import { describe, expect, it } from "vitest";
import { activeNotices, buildTooOld, DEFAULT_LIVE_CONFIG, flagOn, newerBuild, parseBuildInfo, parseLiveConfig } from "../src/shared/live-config.ts";
import { serveApi } from "../worker/api.ts";
import { LIVE_CONFIG } from "../worker/live-config.ts";

describe("設定の読み取り", () => {
  it("壊れた物・知らない項目は捨て、既定の値に戻る", () => {
    expect(parseLiveConfig(null)).toEqual(DEFAULT_LIVE_CONFIG);
    expect(parseLiveConfig("x")).toEqual(DEFAULT_LIVE_CONFIG);
    const c = parseLiveConfig({
      flags: { radio: true, bad: "yes" },
      notices: [{ id: "a", ja: "お知らせ", en: "Notice", from: 10, until: 20 }, { id: "b" }, { ja: "id 無し" }, 3],
      minBuild: 100,
      future: { x: 1 },
    });
    expect(c.flags).toEqual({ radio: true });
    expect(c.notices).toEqual([{ id: "a", ja: "お知らせ", en: "Notice", from: 10, until: 20 }]);
    expect(c.minBuild).toBe(100);
  });

  it("お知らせは期間の中で、閉じていない物だけ", () => {
    const c = parseLiveConfig({ notices: [{ id: "a", ja: "A", from: 10, until: 20 }, { id: "b", ja: "B" }] });
    expect(activeNotices(c, 5).map((n) => n.id)).toEqual(["b"]);
    expect(activeNotices(c, 10).map((n) => n.id)).toEqual(["a", "b"]);
    expect(activeNotices(c, 20).map((n) => n.id)).toEqual(["b"]);
    expect(activeNotices(c, 15, new Set(["b"])).map((n) => n.id)).toEqual(["a"]);
  });

  it("機能の入・切は、設定に無ければ呼ぶ側の既定", () => {
    const c = parseLiveConfig({ flags: { radio: false } });
    expect(flagOn(c, "radio", true)).toBe(false);
    expect(flagOn(c, "other", true)).toBe(true);
  });

  it("一式の下限", () => {
    const c = parseLiveConfig({ minBuild: 1000 });
    expect(buildTooOld(c, 999)).toBe(true);
    expect(buildTooOld(c, 1000)).toBe(false);
    expect(buildTooOld(c, 0)).toBe(false); // 開発の版
    expect(buildTooOld(DEFAULT_LIVE_CONFIG, 1)).toBe(false);
  });
});

describe("版の見比べ", () => {
  it("公開中の版が違って新しい時だけ知らせる。開発の版では知らせない", () => {
    const cur = { id: "abc-1", time: 100 };
    expect(newerBuild(cur, parseBuildInfo({ id: "def-2", time: 200 }))).toBe(true);
    expect(newerBuild(cur, parseBuildInfo({ id: "abc-1", time: 100 }))).toBe(false);
    expect(newerBuild(cur, parseBuildInfo({ id: "old", time: 50 }))).toBe(false);
    expect(newerBuild({ id: "dev", time: 0 }, { id: "x", time: 1 })).toBe(false);
    expect(parseBuildInfo({ id: "x" })).toBeNull();
    expect(newerBuild(cur, null)).toBe(false);
  });
});

describe("GET /api/config", () => {
  it("D1 が無くても返し、端末で読める形", async () => {
    const res = await serveApi(new Request("https://example.test/api/config"), {}, 0);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    const body = await res.json();
    expect(parseLiveConfig(body)).toEqual(parseLiveConfig(LIVE_CONFIG));
  });

  it("アプリ（capacitor://localhost）から読める", async () => {
    const res = await serveApi(new Request("https://example.test/api/config", { headers: { Origin: "capacitor://localhost" } }), {}, 0);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("capacitor://localhost");
  });
});
