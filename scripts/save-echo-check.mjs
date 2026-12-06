// 送ったセーブがサーバーに届いたのに、返事を受け取る前にアプリが止まった時の確かめ（2026-12-06: アプリを開くたびに食い違いの確認が出た。
// ユーザーの報告）。サーバーは使わず、/api/me・/api/save を Playwright で返す（保存はするが返事を切る = 返事を受け取れない）。横 874×342＋左右 61px:
//   E. 裏に回る: ゲームが最後の保存を書いてから 1 回だけ送る（送る中身に、裏に回る直前の所持金が入っている）
//   F. 開き直す: サーバーの rev が 1 つ進んでいて中身が送った物と同じ → 食い違いの画面を出さず、同期済み
//   G. 返事を受け取れなかった後、開き直さずに次を送る（元の rev が古い → 409）→ 自分の物と分かり、残りを送り直す。画面は出さない
// 本当にほかの端末で進んだ時に画面を出すのは scripts/save-sync-check.mjs。
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/save-echo-check.mjs。結果は artifacts/save-sync/echo.json。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/save-sync";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [] };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";
const account = { loginId: "tester01", regNo: 1, createdAt: Date.now() - 86400000 };
const URL0 = `${base}/?notitle=1&time=11&weather=clear&touch=1`;

const server = { rev: 0, data: null, updatedAt: 0, drop: false };
const log = [];
const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true });
await ctx.addInitScript((account) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.setItem("owc:auth", JSON.stringify({ token: "test-token", account }));
}, account);
const page = await ctx.newPage();
page.on("pageerror", (e) => r.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/status of 40[19]|Failed to load resource|net::ERR_FAILED/.test(m.text()) && r.errors.push(m.text()));
await page.route("**/api/me", (rt) => rt.fulfill({ json: { account } }));
await page.route("**/api/save**", async (rt) => {
  const req = rt.request();
  if (req.method() === "PUT") {
    const body = JSON.parse(req.postData() || "{}");
    const money = body.data?.worlds && Object.values(body.data.worlds).map((w) => w?.work?.money);
    if (body.baseRev !== server.rev) {
      log.push({ m: "PUT", baseRev: body.baseRev, money, res: 409 });
      return rt.fulfill({ status: 409, json: { error: "conflict", rev: server.rev, updatedAt: server.updatedAt, data: server.data } });
    }
    server.rev++;
    server.data = body.data;
    server.updatedAt = Date.now();
    log.push({ m: "PUT", baseRev: body.baseRev, money, res: server.drop ? "保存したが返事を切った" : 200 });
    if (server.drop) return rt.abort("connectionreset");
    return rt.fulfill({ json: { rev: server.rev, updatedAt: server.updatedAt } });
  }
  const have = Number(new URL(req.url()).searchParams.get("have"));
  log.push({ m: "GET", have });
  if (!server.rev) return rt.fulfill({ json: { rev: 0 } });
  return rt.fulfill({ json: have === server.rev ? { rev: server.rev, updatedAt: server.updatedAt } : { rev: server.rev, updatedAt: server.updatedAt, data: server.data } });
});

const ready = () => page.waitForFunction(() => window.__dev?.game?.loaded && window.__dev.state().ready, null, { timeout: 180000, polling: 250 });
const setHidden = (h) =>
  page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { value: h ? "hidden" : "visible", configurable: true });
    Object.defineProperty(document, "hidden", { value: h, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, h);
const meta = () => page.evaluate(() => JSON.parse(localStorage.getItem("owc:sync@r1") || "null"));
const choiceShown = () => page.evaluate(() => !!document.querySelector(".account:not(.hidden) .sync-card"));
const money = () => page.evaluate(() => window.__dev.game.money);
const since = (n) => log.slice(n);

await page.goto(URL0);
await page.addStyleTag({ content: SAFE });
await ready();
await page.evaluate(() => window.__dev.save());
await page.waitForFunction(() => JSON.parse(localStorage.getItem("owc:sync@r1") || "{}").rev >= 1, null, { timeout: 90000 });
r.boot = { serverRev: server.rev, meta: await meta() };

// E. 裏に回る（返事は切る）
{
  await page.evaluate(() => (window.__dev.game.money += 1000));
  const want = await money();
  server.drop = true;
  const n = log.length;
  await setHidden(true);
  await page.waitForTimeout(3000);
  const puts = since(n).filter((x) => x.m === "PUT");
  r.E = { want, puts, onePut: puts.length === 1, latest: puts[0]?.money?.includes(want) ?? false, serverRev: server.rev, meta: await meta() };
}

// F. 開き直す
{
  server.drop = false;
  const n = log.length;
  await page.reload();
  await page.addStyleTag({ content: SAFE });
  await ready();
  await page.waitForTimeout(4000);
  const m = await meta();
  r.F = { log: since(n), choiceShown: await choiceShown(), meta: m, revMatches: m?.rev === server.rev, money: await money() };
  await page.screenshot({ path: `${out}/echo-F-reopen.png` });
}

// G. 返事を受け取れなかった後、開き直さずに次を送る
{
  await page.evaluate(() => (window.__dev.game.money += 500));
  server.drop = true;
  const n = log.length;
  await setHidden(true);
  await page.waitForTimeout(2500);
  server.drop = false;
  await setHidden(false);
  await page.evaluate(() => (window.__dev.game.money += 100));
  const want = await money();
  await setHidden(true);
  await page.waitForTimeout(3000);
  await setHidden(false);
  // 自分の物と分かった後、残り（+100）は次に裏に回る時に送る
  await setHidden(true);
  await page.waitForTimeout(3000);
  await setHidden(false);
  await page.waitForTimeout(1500);
  const m = await meta();
  r.G = { want, log: since(n), choiceShown: await choiceShown(), meta: m, revMatches: m?.rev === server.rev, serverMoney: server.data && Object.values(server.data.worlds).map((w) => w?.work?.money) };
  await page.screenshot({ path: `${out}/echo-G-after.png` });
}

r.ok = r.E.onePut && r.E.latest && !r.F.choiceShown && r.F.revMatches && !r.F.meta?.dirty && !r.G.choiceShown && r.G.revMatches && !r.G.meta?.dirty && (r.G.serverMoney ?? []).includes(r.G.want);
writeFileSync(`${out}/echo.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
