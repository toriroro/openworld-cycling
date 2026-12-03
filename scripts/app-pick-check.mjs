// 出前アプリを選ぶ札（アプリの奪い合いの草案 A-0）: 新しく始めた配達で、始めにアプリを選ぶ札が出て、4 つ並び、選ぶと所属になるかを確かめる。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342（左右 61px の欠けは含めない）。node scripts/app-pick-check.mjs。結果は artifacts/app-pick/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/app-pick";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const lang = process.env.LANG_EN ? "&lang=en" : "";
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
await page.routeWebSocket(/.*/, () => {});
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear${lang}`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
// 説明役の始めの吹き出しは閉じる（札はその後に出る）
await page.evaluate(() => window.__dev.game.coach?.setOff(true));
await page.waitForSelector(".join-card", { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(800);
result.before = await page.evaluate(() => ({
  card: !!document.querySelector(".join-card"),
  text: document.querySelector(".join-card .coach-text")?.textContent ?? null,
  choices: [...document.querySelectorAll(".join-card .join-choice")].map((b) => b.textContent),
  apps: window.__dev.game.market.state.companies.filter((c) => c.closed === null).map((c) => c.name),
  target: window.__dev.game.market.state.target ?? null,
  stage: window.__dev.game.unlockStage,
  // 札が画面の内に収まっているか
  box: (() => {
    const r = document.querySelector(".join-card")?.getBoundingClientRect();
    return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, vw: innerWidth, vh: innerHeight } : null;
  })(),
}));
await page.screenshot({ path: `${out}/card${lang ? "-en" : ""}.png` });
await page.click(".join-card .join-choice");
await page.waitForTimeout(800);
result.after = await page.evaluate(() => ({
  card: !!document.querySelector(".join-card"),
  company: window.__dev.game.market.state.player.company,
  name: window.__dev.game.market.state.companies.find((c) => c.id === window.__dev.game.market.state.player.company)?.name ?? null,
  joinAnswered: window.__dev.game.joinAnswered,
}));
await page.screenshot({ path: `${out}/after${lang ? "-en" : ""}.png` });
writeFileSync(`${out}/result${lang ? "-en" : ""}.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
