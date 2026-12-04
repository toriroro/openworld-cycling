// スマホの見出しの「7 件」（受けられる注文の数）を、ラジオ・ホームでは出さない確かめ（2026-12-04 のユーザーの指定）。
// 横 874×342＋左右 61px。配達アプリで件数が出ていること、ラジオに替えると消えること、戻すとまた出ることを見て撮る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/radio-count-check.mjs。結果は artifacts/radio-count。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/radio-count";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?fresh=1&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root{--safe-l:61px;--safe-r:61px}" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(1500);
await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
await g(() => document.querySelectorAll(".pace-btn")[2]?.click());
await page.waitForFunction(() => !!document.querySelector(".phone-item"), null, { timeout: 60000, polling: 300 }).catch(() => {});
for (let i = 0; i < 4; i++) await g(() => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.offsetParent)?.click());
const look = () =>
  g(() => {
    const c = document.querySelector(".phone-count");
    return { title: document.querySelector(".phone-title")?.textContent, count: c?.textContent, shown: !!c && getComputedStyle(c).display !== "none" };
  });
const r = { errors };
r.delivery = await look();
await page.screenshot({ path: `${out}/1-delivery.png` });
await g(() => window.__dev.game.phone.setApp("radio"));
await page.waitForTimeout(400);
r.radio = await look();
await page.screenshot({ path: `${out}/2-radio.png` });
await g(() => window.__dev.game.phone.setApp("delivery"));
await page.waitForTimeout(400);
r.back = await look();
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
