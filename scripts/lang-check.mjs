// 英語の画面の確認（英語の名前の草案 7 章）。?lang=en で、オープニング・ホーム・設定・操作・配達の走行中を撮り、
// 英語の表に無かった文言（window.__dev.missingEn）を書き出す。縦 402×680 と横 874×342（左右の安全領域 61px）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/lang-check.mjs。結果は artifacts/lang。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/lang";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const r = (result[name] = {});
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true, locale: "en-US" })).newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${name}: ${m.text()}`));
  const snap = (n) => page.screenshot({ path: `${out}/${name}-${n}.png` });

  await page.goto(`${base}/?title=1&lang=en&time=11&weather=clear&touch=1&play=delivery`);
  if (name === "landscape") await page.addStyleTag({ content: SAFE });
  await page.waitForSelector(".opening-status.ready", { timeout: 240000 });
  await page.waitForTimeout(900);
  r.htmlLang = await page.evaluate(() => document.documentElement.lang);
  r.opening = await page.locator(".opening").innerText();
  await snap("1-opening");
  await page.locator(".opening").click();
  await page.waitForTimeout(1500);
  r.home = await page.locator(".title-screen").innerText();
  await snap("2-home");
  await page.locator(".home-foot .btn", { hasText: "Settings" }).click();
  await page.waitForTimeout(400);
  r.settings = await page.locator(".settings-panel").innerText();
  await snap("3-settings");
  await page.locator(".settings-panel .stamp-head .btn").click();
  await page.locator(".home-foot .btn", { hasText: "Controls" }).click();
  await page.waitForTimeout(300);
  await snap("4-controls");
  await page.locator(".help-panel .btn").click();
  await page.locator(".home-mode-delivery").click();
  await page.locator(".mode-detail .title-buttons .btn").first().click();
  await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  await snap("5-ride");
  r.where = await page.evaluate(() => document.querySelector(".hud")?.innerText?.slice(0, 400) ?? null);
  await page.locator(".menu-btn").click();
  await page.waitForTimeout(300);
  await snap("6-menu");
  r.missing = await page.evaluate(() => window.__dev.missingEn());
  // 日本語に戻す（覚えた言語を消す）
  await page.evaluate(() => localStorage.clear());
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ errors: result.errors, missing: result.portrait.missing.length, htmlLang: result.portrait.htmlLang }));
await browser.close();
