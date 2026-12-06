// 遊んだ端末を 1 日 1 行だけ数える（src/shared/visit.ts・worker/visit.ts。D1 は node:sqlite の写し）
import { describe, expect, it } from "vitest";
import { formatVisit, parseVisit, VISIT_HEADER, VISIT_KEEP_DAYS, visitDay } from "../src/shared/visit.ts";
import { serveApi } from "../worker/api.ts";
import { recordVisit } from "../worker/visit.ts";
import { memoryD1 } from "./d1-shim.ts";

const DEV = "0f3c2a1e-7b6d-4e5f-9a8b-1c2d3e4f5a6b";
const NOW = Date.parse("2026-12-06T14:59:00Z"); // 日本時間 23:59

describe("見出しの形", () => {
  it("書いて読むと同じ。島で遊んでいない時は段と件数を送らない", () => {
    const v = { device: DEV, platform: "ios" as const, account: true, stage: 3, delivered: 42 };
    expect(parseVisit(formatVisit(v))).toEqual(v);
    const g = formatVisit({ ...v, account: false, stage: null, delivered: null });
    expect(g).toBe(`d=${DEV}&p=ios&a=0`);
    expect(parseVisit(g)).toMatchObject({ account: false, stage: null, delivered: null });
  });

  it("形の悪い ID は数えない。段は 0〜7 に収める", () => {
    expect(parseVisit("d=short&p=web")).toBeNull();
    expect(parseVisit("d=abc%20def%20ghi%20jkl%20mno&p=web")).toBeNull();
    expect(parseVisit(null)).toBeNull();
    expect(parseVisit(`d=${DEV}&p=android&s=99&n=5`)).toMatchObject({ platform: "web", stage: 7, delivered: 5 });
    expect(parseVisit(`d=${DEV}&s=-1&n=5`)).toMatchObject({ stage: null, delivered: null });
    expect(parseVisit(`d=${DEV}&s=2`)).toMatchObject({ stage: null, delivered: null });
  });

  it("日は日本時間で区切る", () => {
    expect(visitDay(NOW) + 1).toBe(visitDay(NOW + 60_000));
    expect(visitDay(NOW - 60_000)).toBe(visitDay(NOW));
  });
});

const req = (visit?: string, origin?: string) =>
  new Request("https://example.test/api/config", { headers: { ...(visit ? { [VISIT_HEADER]: visit } : {}), ...(origin ? { Origin: origin } : {}), "CF-Connecting-IP": "203.0.113.5" } });

describe("サーバーで置く", () => {
  it("設定の窓口で 1 日 1 行置く。2 回目は段が分かった時だけ書く", async () => {
    const DB = memoryD1();
    const rows = () => DB.prepare("SELECT day, device, platform, account, stage, delivered FROM device_days ORDER BY day").all().then((r) => r.results);
    const first = await serveApi(req(`d=${DEV}&p=web&a=0`), { DB }, NOW);
    expect(first.status).toBe(200);
    expect(await rows()).toEqual([{ day: visitDay(NOW), device: DEV, platform: "web", account: 0, stage: null, delivered: null }]);
    // 段が分かった最初の 1 回だけ書く
    await serveApi(req(`d=${DEV}&p=web&a=1&s=2&n=9`), { DB }, NOW);
    await serveApi(req(`d=${DEV}&p=web&a=1&s=3&n=20`), { DB }, NOW);
    expect((await rows()).filter((r) => r.device === DEV)).toEqual([{ day: visitDay(NOW), device: DEV, platform: "web", account: 1, stage: 2, delivered: 9 }]);
    // 次の日は別の行
    await serveApi(req(`d=${DEV}&p=web&a=1&s=3&n=20`), { DB }, NOW + 120_000);
    expect((await rows()).filter((r) => r.device === DEV)).toHaveLength(2);
  });

  it("同じ日の 2 回目で段が変わらなければ書かない", async () => {
    const DB = memoryD1();
    const v = `d=${DEV}&p=ios&a=0&s=1&n=4`;
    await recordVisit(req(v), DB, NOW, () => 1);
    const again = await DB.prepare(
      `INSERT INTO device_days (day, device, platform, account, stage, delivered) VALUES (?1, ?2, 'ios', 0, 2, 8)
       ON CONFLICT(day, device) DO UPDATE SET stage = excluded.stage, delivered = excluded.delivered, account = max(device_days.account, excluded.account)
       WHERE device_days.stage IS NULL AND excluded.stage IS NOT NULL`,
    )
      .bind(visitDay(NOW), DEV)
      .run();
    expect(again.meta.changes).toBe(0);
  });

  it("見出しが無い・形が悪い時は置かずに設定を返す。D1 が無くても返す", async () => {
    const DB = memoryD1();
    expect((await serveApi(req(), { DB }, NOW)).status).toBe(200);
    expect((await serveApi(req("d=bad"), { DB }, NOW)).status).toBe(200);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM device_days").first()).toEqual({ n: 0 });
    expect((await serveApi(req(`d=${DEV}`), {}, NOW)).status).toBe(200);
  });

  it("古い行はときどき消す", async () => {
    const DB = memoryD1();
    await DB.prepare("INSERT INTO device_days (day, device, platform) VALUES (?1, 'old-device-000000', 'web')").bind(visitDay(NOW) - VISIT_KEEP_DAYS - 1).run();
    await recordVisit(req(`d=${DEV}`), DB, NOW, () => 1);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM device_days").first()).toEqual({ n: 2 });
    await recordVisit(req(`d=${DEV}`), DB, NOW, () => 0);
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM device_days").first()).toEqual({ n: 1 });
  });

  it("アプリの WebView からの事前の問い合わせで X-Visit を許す", async () => {
    const res = await serveApi(new Request("https://example.test/api/config", { method: "OPTIONS", headers: { Origin: "capacitor://localhost" } }), {}, NOW);
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain("X-Visit");
  });
});
