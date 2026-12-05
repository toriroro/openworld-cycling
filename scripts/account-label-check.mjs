// ホームのアカウントの行に「いつまでの保存を同期したか」が出るかの確かめ（2026-12-05 のユーザーの指定。前は「送る前」などの状態の名前）。
// サーバーは使わず、/api/me・/api/save を Playwright で返す（ログインした状態は端末の保存に置く。パスワードは使わない）。横 874×342＋左右 61px:
//   A. 送っていない分が無い（synced）: 最後に同期した時刻が出るか
//   B. 送っていない分がある（pending）: 送り終わるまでは前の時刻、送ったら新しい時刻になるか。アカウントの画面の「同期」の行も撮る
//   C. まだ一度も同期していない: 「まだ同期していない」
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/account-label-check.mjs。結果は artifacts/account-label。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/account-label";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [] };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";
const account = { loginId: "tester01", regNo: 1, createdAt: Date.now() - 86400000 };
const at = new Date(2026, 11, 5, 9, 30).getTime();

async function run(name, meta, putDelay) {
  const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true });
  await ctx.addInitScript(
    ({ account, meta }) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("owc:auth", JSON.stringify({ token: "test-token", account }));
      if (meta) localStorage.setItem("owc:sync@r1", JSON.stringify(meta));
    },
    { account, meta },
  );
  const page = await ctx.newPage();
  page.on("pageerror", (e) => r.errors.push(`${name}: ${e}`));
  let puts = 0;
  await page.route("**/api/me", (rt) => rt.fulfill({ json: { account } }));
  await page.route("**/api/save**", async (rt) => {
    if (rt.request().method() === "PUT") {
      puts++;
      await new Promise((res) => setTimeout(res, putDelay));
      return rt.fulfill({ json: { rev: 4 } });
    }
    return rt.fulfill({ json: { rev: meta?.rev ?? 0 } });
  });
  await page.goto(`${base}/?title=1&time=11&weather=clear&touch=1`);
  await page.addStyleTag({ content: SAFE });
  const label = () => page.evaluate(() => document.querySelector(".home-account")?.textContent ?? null);
  await page.waitForFunction(() => document.querySelector(".home-account")?.textContent?.includes("tester01"), null, { timeout: 120000, polling: 200 });
  // オープニングの幕を押して閉じる
  await page.locator(".opening").click({ timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector(".opening") || document.querySelector(".opening").getClientRects().length === 0 || getComputedStyle(document.querySelector(".opening")).opacity === "0", null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  const res = { first: await label() };
  await page.screenshot({ path: `${out}/${name}-1.png` });
  if (putDelay) {
    await page.waitForTimeout(putDelay + 2500);
    res.afterPut = await label();
    res.puts = puts;
    await page.screenshot({ path: `${out}/${name}-2.png` });
    await page.evaluate(() => document.querySelector(".home-account")?.click());
    await page.waitForTimeout(800);
    res.panel = await page.evaluate(() => document.querySelector(".account")?.innerText?.split("\n").slice(0, 12) ?? null);
    await page.screenshot({ path: `${out}/${name}-3-panel.png` });
  }
  r[name] = res;
  await ctx.close();
}

await run("A-synced", { rev: 3, dirty: false, syncedAt: at }, 0);
await run("B-pending", { rev: 3, dirty: true, syncedAt: at }, 4000);
await run("C-never", null, 0);
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
