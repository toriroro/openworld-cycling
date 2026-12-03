// ラジオの紹介（序盤の案内）と、スマホの見出しの下のラジオの 1 行を確かめる（2026-12-03 のユーザーの指定）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。node scripts/radio-intro-check.mjs。結果は artifacts/radio-intro/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/radio-intro";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; }" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
// アプリを選ぶ札は先に答える
await page.waitForSelector(".join-card .join-choice", { timeout: 20000 }).catch(() => {});
await page.click(".join-card .join-choice").catch(() => {});
// 1 件届け終えた所にする（ほかの案内は済んだことにする）
await page.evaluate(() => {
  const g = window.__dev.game;
  for (const id of ["pace", "order", "handoff"]) g.coach.seen?.add?.(id);
  g.delivered = 1;
});
await page.waitForFunction(() => document.querySelector(".coach-bubble .coach-text")?.textContent?.includes("ラジオ"), null, { timeout: 20000 }).catch(() => {});
const bubble = await page.evaluate(() => document.querySelector(".coach-bubble .coach-text")?.textContent ?? null);
await page.screenshot({ path: `${out}/intro.png` });
// まどろみを点けて、見出しの下の 1 行（畳んだ時）
await page.evaluate(() => window.__dev.game.radioApp.set("chill"));
await page.waitForTimeout(9000);
const ticker = await page.evaluate(() => {
  const t = document.querySelector(".phone-ticker");
  return t ? { text: t.textContent, h: t.getBoundingClientRect().height, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight || "14")) } : null;
});
await page.screenshot({ path: `${out}/ticker.png` });
console.log(JSON.stringify({ bubble, ticker, errors }, null, 2));
await browser.close();
