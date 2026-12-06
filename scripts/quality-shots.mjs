// 画質の 4 段（高・中・軽・省エネ。2026-12-06 のユーザーの指定）の見た目と描く量の確かめ。
// 島の同じ所を段ごとに撮り、1 フレームの三角形・描画命令・描画の画素・地形の遠さを記す。最後に設定の画面のつまみを撮り、
// つまみを動かすと名前が変わり、離すと画質が変わるかを見る。横 874×342＋左右 61px（端末の画素の倍率 3 で iPhone に寄せる）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/quality-shots.mjs。結果は artifacts/quality。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/quality";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [], levels: {} };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";

async function open(q) {
  const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 3, hasTouch: true });
  const page = await ctx.newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => r.errors.push(`${q}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|status of 40/.test(m.text()) && r.errors.push(`${q}: ${m.text()}`));
  await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear&touch=1&quality=${q}`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.addStyleTag({ content: SAFE });
  await page.evaluate(() => window.__dev.setPaused?.(true));
  // 遠くの地形・建物の読み込みを待つ
  await page.waitForTimeout(9000);
  return { ctx, page };
}

const info = (page) =>
  page.evaluate(() => {
    const v = window.__dev.game.view;
    const i = v.renderer.info.render;
    const size = v.renderer.getDrawingBufferSize(new (v.camera.position.constructor)());
    return {
      quality: v.quality,
      triangles: i.triangles,
      calls: i.calls,
      buffer: `${size.x}×${size.y}`,
      pixelRatio: v.renderer.getPixelRatio(),
      shadows: v.renderer.shadowMap.enabled,
      terrainFar: v.terrain.ranges.far,
      traffic: window.__dev.game.traffic.options,
    };
  });

for (const q of (process.env.LEVELS || "high,standard,light,eco").split(",")) {
  const { ctx, page } = await open(q);
  r.levels[q] = await info(page);
  await page.screenshot({ path: `${out}/${q}.png` });
  if (q === "standard") {
    // 設定の画面のつまみ
    await page.evaluate(() => window.__dev.game.settingsPanel.open());
    await page.waitForTimeout(500);
    const range = page.locator(".settings-panel input.quality-range");
    await range.scrollIntoViewIfNeeded();
    const label = () => page.evaluate(() => document.querySelector(".settings-panel input.quality-range")?.nextElementSibling?.textContent);
    r.slider = { start: { value: await range.inputValue(), label: await label() } };
    await page.screenshot({ path: `${out}/settings-standard.png` });
    // 一番左（省エネ）へ動かして離す
    await range.evaluate((el) => {
      el.value = "0";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    r.slider.whileMoving = { label: await label(), applied: await page.evaluate(() => window.__dev.game.view.quality) };
    await range.evaluate((el) => el.dispatchEvent(new Event("change", { bubbles: true })));
    await page.waitForTimeout(800);
    r.slider.released = { label: await label(), applied: await page.evaluate(() => window.__dev.game.view.quality), saved: await page.evaluate(() => window.__dev.game.settings.quality) };
    await page.screenshot({ path: `${out}/settings-eco.png` });
  }
  await ctx.close();
}

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
