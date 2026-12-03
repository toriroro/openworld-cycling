// 出前アプリを途中で替える（メニューの「アプリを替える」。2026-12-03 のユーザーの指定）を確かめる。
// 開発サーバー前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。結果は artifacts/app-switch/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/app-switch";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; }" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.waitForSelector(".join-card .join-choice", { timeout: 20000 });
await page.click(".join-card .join-choice");
const first = await page.evaluate(() => window.__dev.game.market.state.player.company);
await page.waitForTimeout(1500);
const btnVisible = await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.textContent?.includes("アプリを替える") && !b.classList.contains("hidden")));
await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("アプリを替える"))?.click());
await page.waitForSelector(".join-card .join-choice", { timeout: 5000 });
await page.screenshot({ path: `${out}/card.png` });
const currentMarked = await page.evaluate(() => document.querySelector(".join-choice.current .join-name")?.textContent ?? null);
await page.click(".join-card .join-choice:not(.current):not(.solo)");
const second = await page.evaluate(() => window.__dev.game.market.state.player.company);
console.log(JSON.stringify({ first, btnVisible, currentMarked, second, changed: first !== second, errors }, null, 2));
await browser.close();
