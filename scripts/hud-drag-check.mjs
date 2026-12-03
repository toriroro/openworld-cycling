// 小地図とスマホを指で引いて動かす・＋－がいつも小地図の横にある・上の真ん中の時計を確かめる（2026-12-03 のユーザーの指定）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。node scripts/hud-drag-check.mjs。結果は artifacts/hud-drag/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/hud-drag";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const open = async (q) => {
  await page.goto(`${base}/?world=island&notitle=1&time=21&weather=clear&touch=1${q}`);
  await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; }" });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
  await page.click(".join-card .join-choice").catch(() => {});
  await page.waitForTimeout(1500);
};
const box = (sel) => page.evaluate((s) => {
  const e = document.querySelector(s);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(e).display };
}, sel);
const drag = async (sel, dx, dy) => {
  const b = await box(sel);
  const x = b.x + b.w / 2, y = b.y + Math.min(b.h / 2, 12);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10);
  await page.mouse.up();
  await page.waitForTimeout(300);
};
await open("&fresh=1");
await page.evaluate(() => localStorage.removeItem("hud-places"));
await open("&fresh=1");
const before = { clock: await page.evaluate(() => document.querySelector(".hud-clock")?.textContent), clockBox: await box(".hud-clock"), minimap: await box(".minimap-wrap"), zoom: await box(".minimap-zoom"), phone: await box(".phone") };
await page.screenshot({ path: `${out}/before.png` });
// 小地図を左下へ、スマホ（見出し）を左へ
await drag(".minimap-wrap", -560, 150);
const mapOpenAfterDrag = await page.evaluate(() => !document.querySelector(".map-overlay")?.classList.contains("hidden"));
await drag(".phone", -380, 60);
const after = { minimap: await box(".minimap-wrap"), zoom: await box(".minimap-zoom"), zoomRight: await page.evaluate(() => document.querySelector(".minimap-wrap")?.classList.contains("zoom-right")), phone: await box(".phone") };
await page.screenshot({ path: `${out}/after-drag.png` });
// 開き直しても同じ所
await open("");
const reload = { minimap: await box(".minimap-wrap"), phone: await box(".phone") };
await page.screenshot({ path: `${out}/after-reload.png` });
console.log(JSON.stringify({ before, mapOpenAfterDrag, after, reload, errors }, null, 2));
await browser.close();
