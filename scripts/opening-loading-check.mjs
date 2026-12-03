// オープニングの読み込みの表示（読んだ量・段・誤り・前回途中で終わった回数）を確かめる。大きな素材を遅らせて読み込み中を撮る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/opening-loading-check.mjs。結果は artifacts/opening-loading/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/opening-loading";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true });
// 前の起動が途中で終わった、という状態にしておく。誤りも 1 つ起こす
await ctx.addInitScript(() => {
  if (!sessionStorage.getItem("seeded")) {
    localStorage.setItem("opening-unfinished", "2");
    sessionStorage.setItem("seeded", "1");
  }
  setTimeout(() => Promise.reject(new Error("試しの誤り")), 1500);
});
const page = await ctx.newPage();
await page.routeWebSocket(/.*/, () => {});
// 大きな素材を遅らせる（回線の遅い端末の代わり）
await page.route(/\.(bin|glb|jpg|m4a)(\?|$)/, async (r) => {
  await new Promise((ok) => setTimeout(ok, 7000));
  await r.continue();
});
await page.goto(`${base}/?title=1&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; }" });
await page.waitForTimeout(4000);
console.log("loading:", await page.locator(".opening-status").innerText(), "|", await page.locator(".opening-detail").innerText());
await page.screenshot({ path: `${out}/loading.png` });
await page.waitForSelector(".opening-status.ready", { timeout: 300000 });
console.log("ready:", await page.locator(".opening-status").innerText(), "| detail:", JSON.stringify(await page.locator(".opening-detail").innerText()), "| boot:", await page.evaluate(() => localStorage.getItem("opening-unfinished")));
await page.screenshot({ path: `${out}/ready.png` });
await browser.close();
