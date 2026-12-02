// D8b 段の道筋の確認（配達の草案 36 章。縦 402×680 タッチ）:
// はじめのマイページ（段の道筋・直近の稼ぎ）、リアキャリアを持った時のカットイン、開業して中堅にした時のマイページ。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/ux37-check.mjs。結果は artifacts/ux37。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/ux37";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
const snap = (name) => page.screenshot({ path: `${out}/${name}.png` });
const result = { errors };
// 段の道筋の欄は畳んであるので、閉じていれば開く（配達の草案 46 章）
const road = () => g(() => {
  const head = [...document.querySelectorAll(".my-page .w-fold-head")].find((e) => e.querySelector(".w-section-title")?.textContent === "段の道筋");
  if (head && head.getAttribute("aria-expanded") !== "true") head.click();
  return [...document.querySelectorAll(".my-page .career-step")].map((c) => `${c.querySelector(".w-chip, .chip")?.textContent ?? ""} ${c.querySelector(".w-card-title").textContent}`);
});

await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(2500);
// 前の日の稼ぎを入れておく（棒の見え方）
await g(() => {
  const gm = window.__dev.game;
  const today = gm.todayStats().day;
  gm.dayLog = [3, 2, 1].map((k, i) => ({ day: today - k, delivered: 4 + i * 3, earned: 2100 + i * 1800 }));
  gm.myPage.open(() => gm.myPageInfo());
});
await page.waitForTimeout(400);
result.start = await road();
await page.locator(".my-page .career-step").first().scrollIntoViewIfNeeded();
await snap("1-my-page-start");
await g(() => window.__dev.game.myPage.close());

// リアキャリアを持つとカットイン
await g(() => (window.__dev.game.gear = "carrier"));
await page.waitForFunction(() => document.querySelector(".cutin.show:not(.hidden)"), null, { timeout: 5000 }).catch(() => null);
result.cutin = await g(() => `${document.querySelector(".cutin-main")?.textContent} / ${document.querySelector(".cutin-sub")?.textContent}`);
await snap("2-cutin-carrier");

// 開業して、配達員 8 人・軽自動車にする
await g(() => {
  const gm = window.__dev.game;
  gm.wallet = 50_000;
  gm.delivered = 40;
  gm.openCompany();
});
await page.waitForTimeout(300);
await page.locator(".company-open .btn").first().click();
await page.waitForTimeout(1500);
result.cutinOpen = await g(() => `${document.querySelector(".cutin-main")?.textContent} / ${document.querySelector(".cutin-sub")?.textContent}`);
await g(() => {
  const gm = window.__dev.game;
  gm.companyPanel.close();
  const c = gm.market.own();
  c.cash = 420_000;
  gm.myPage.open(() => gm.myPageInfo());
});
await page.waitForTimeout(400);
result.company = await road();
result.nowRows = await g(() => [...document.querySelectorAll(".my-page .career-now .w-meter, .my-page .career-now .w-line")].map((e) => e.innerText.replace(/\n/g, " ")));
await page.locator(".my-page .career-now").scrollIntoViewIfNeeded();
await snap("3-my-page-company");
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
