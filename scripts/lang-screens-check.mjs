// 英語の画面を一つずつ開いて、画面に残る日本語を数える（英語の名前の草案 7 章）。?lang=en、横 874×342 と縦 402×680。
// 走り始めて注文を一つ受け、メニューのボタン（配達・経営・順位・マイページ・装備・地図・自転車と装い）を順に押して撮る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/lang-screens-check.mjs。結果は artifacts/lang/screens。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/lang/screens";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const BUTTONS = ["Delivery", "Business", "Ranking", "My page", "Gear", "Map", "Bike & outfit"];

/** 見えている文字のうち日本語を含む物（重ねない） */
const japaneseOnScreen = () =>
  [
    ...new Set(
      [...document.querySelectorAll("body *")]
        .filter((e) => e.childElementCount === 0 && e.offsetParent !== null && !e.closest("canvas") && /[぀-ヿ一-鿿]/.test(e.textContent ?? ""))
        .map((e) => (e.textContent ?? "").trim().slice(0, 60)),
    ),
  ].filter((t) => t && t !== "日本語" && t !== "言語 / Language");

for (const [name, vp] of [
  ["landscape", { width: 874, height: 342 }],
  ["portrait", { width: 402, height: 680 }],
]) {
  const r = (result[name] = { screens: {} });
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true, locale: "en-US" })).newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${name}: ${m.text()}`));
  await page.goto(`${base}/?lang=en&time=11&weather=clear&touch=1&play=delivery&notitle=1`);
  await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
  await page.waitForTimeout(3000);
  // 立ち寄りの画面などが開いていたら閉じる
  for (const b of await page.locator(".btn", { hasText: /^Close$/ }).all()) if (await b.isVisible()) await b.click().catch(() => {});
  r.took = await page.evaluate(async () => {
    const gm = window.__dev.game;
    for (let i = 0; i < 60; i++) {
      const o = gm.feed?.items?.[0]?.order;
      if (o) {
        gm.acceptFromPhone(o.no);
        return o.no;
      }
      await new Promise((res) => setTimeout(res, 500));
    }
    return null;
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${name}-0-ride.png` });
  r.screens.ride = await page.evaluate(japaneseOnScreen);
  for (const [i, label] of BUTTONS.entries()) {
    await page.locator(".menu-btn").click();
    await page.waitForTimeout(250);
    const btn = page.locator(".menu .btn", { hasText: label }).first();
    if (!(await btn.count()) || !(await btn.isVisible())) {
      r.screens[label] = "ボタンが無い";
      await page.keyboard.press("Escape");
      continue;
    }
    await btn.click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${name}-${i + 1}-${label.replace(/[^a-z]+/gi, "-")}.png` });
    r.screens[label] = await page.evaluate(japaneseOnScreen);
    // 閉じる（Close のボタンか Esc）
    let closed = false;
    for (const b of await page.locator(".btn", { hasText: /^(Close|Back)$/ }).all())
      if (!closed && (await b.isVisible())) {
        await b.click().catch(() => {});
        closed = true;
      }
    if (!closed) await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    if (await page.locator(".menu:not(.hidden)").count()) await page.locator(".menu-btn").click();
  }
  r.missing = await page.evaluate(() => window.__dev.missingEn());
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
const count = (r) => Object.values(r.screens).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
console.log(JSON.stringify({ errors: result.errors, japanese: { landscape: count(result.landscape), portrait: count(result.portrait) }, missing: result.landscape.missing.length }));
await browser.close();
