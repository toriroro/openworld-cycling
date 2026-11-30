// 問い合わせの窓口（App Store の草案 7.8。D1 は node:sqlite の写し）。
import { describe, expect, it } from "vitest";
import { serveApi } from "../worker/api.ts";
import { SUPPORT_LIMITS } from "../worker/support.ts";
import { memoryD1 } from "./d1-shim.ts";

const ORIGIN = "https://example.test";
const NOW = 1_800_000_000_000;
const env = () => ({ DB: memoryD1(), PASSWORD_PEPPER: "0123456789abcdef0123456789abcdef-pepper" });

async function send(e: ReturnType<typeof env>, body: unknown, opts: { ip?: string; now?: number } = {}) {
  const res = await serveApi(
    new Request(ORIGIN + "/api/support", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": opts.ip ?? "203.0.113.5", "User-Agent": "test-agent" }, body: JSON.stringify(body) }),
    e,
    opts.now ?? NOW,
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe("問い合わせ", () => {
  it("ログインなしで送れて、D1 に置く", async () => {
    const e = env();
    const r = await send(e, { kind: "bug", body: "届け先に着いても届かない\n2 回目", replyTo: "me@example.com", appInfo: "0.1.0 iPhone 15" });
    expect(r.status).toBe(201);
    expect(r.body.no).toBe(1);
    const row = await e.DB.prepare("SELECT kind, body, reply_to, app_info, user_agent FROM support_messages").first();
    expect(row).toEqual({ kind: "bug", body: "届け先に着いても届かない\n2 回目", reply_to: "me@example.com", app_info: "0.1.0 iPhone 15", user_agent: "test-agent" });
  });

  it("形の悪い物は断る", async () => {
    const e = env();
    expect((await send(e, { kind: "spam", body: "こんにちは、これは本文" })).status).toBe(400);
    expect((await send(e, { kind: "question", body: "短い" })).status).toBe(400);
    expect((await send(e, { kind: "question", body: "あ".repeat(SUPPORT_LIMITS.bodyMax + 1) })).status).toBe(400);
    expect((await send(e, { kind: "question", body: "返信先が変な形", replyTo: "not an email" })).status).toBe(400);
    expect(await e.DB.prepare("SELECT COUNT(*) AS n FROM support_messages").first()).toEqual({ n: 0 });
  });

  it("罠の欄が埋まっていたら受けたふりをして置かない", async () => {
    const e = env();
    const r = await send(e, { kind: "other", body: "宣伝の文です。宣伝の文です。", website: "http://spam.example" });
    expect(r.status).toBe(201);
    expect(await e.DB.prepare("SELECT COUNT(*) AS n FROM support_messages").first()).toEqual({ n: 0 });
  });

  it("同じ接続元からは 1 時間に 5 件まで。1 年より古い物は消える", async () => {
    const e = env();
    await e.DB.prepare("INSERT INTO support_messages (created_at, kind, body) VALUES (?1, 'other', 'old message')").bind(NOW - SUPPORT_LIMITS.keepMs - 1).run();
    for (let i = 0; i < SUPPORT_LIMITS.byIp.max; i++) expect((await send(e, { kind: "question", body: `質問 ${i} 件目です` })).status).toBe(201);
    expect((await send(e, { kind: "question", body: "6 件目の質問です" })).status).toBe(429);
    expect((await send(e, { kind: "question", body: "別の接続元の質問" }, { ip: "198.51.100.1" })).status).toBe(201);
    expect((await send(e, { kind: "question", body: "1 時間後の質問です" }, { now: NOW + SUPPORT_LIMITS.byIp.windowMs + 1 })).status).toBe(201);
    expect(await e.DB.prepare("SELECT COUNT(*) AS n FROM support_messages WHERE body = 'old message'").first()).toEqual({ n: 0 });
  });

  it("止めるスイッチ all で止まる", async () => {
    const e = { ...env(), ONLINE_STOP: "all" };
    expect((await send(e, { kind: "question", body: "止まっている時の質問" })).status).toBe(503);
  });
});
