// ホームが画面に収まらない時に、上の見出しまでスクロールで戻れるかの確認（2026-12-01、スマホの縦・横で見出しが切れていた）。
// 遊んだ記録がある端末（両方の札に「続きから」とボタンが並び、背が高くなる）として開く。
// 縦 402×680・横 874×342（左右 61px）。開発サーバー（MAP_BASE、既定 5180）。結果は artifacts/home-fit。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/home-fit";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  // 1 度走って保存を作る
  await page.goto(`${base}/?world=island&notitle=1&time=11&weather=clear&touch=1`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.evaluate(() => window.__dev.game.save());
  await page.waitForTimeout(500);
  // 記録のある端末としてホームを開く
  await page.goto(`${base}/?world=island&title=1&time=11&weather=clear&touch=1`);
  if (await page.locator(".opening").count()) {
    await page.waitForSelector(".opening-status.ready", { timeout: 240000 });
    await page.locator(".opening").click();
    await page.waitForSelector(".opening", { state: "detached", timeout: 30000 });
  }
  await page.waitForSelector(".title-screen:not(.hidden)", { timeout: 240000 });
  if (name === "landscape") await page.addStyleTag({ content: SAFE });
  await page.waitForTimeout(500);
  const measure = () =>
    page.evaluate(() => {
      const s = document.querySelector(".title-screen");
      const head = document.querySelector(".home-head").getBoundingClientRect();
      const panel = document.querySelector(".home-panel").getBoundingClientRect();
      return { scrollTop: Math.round(s.scrollTop), scrollH: s.scrollHeight, viewH: innerHeight, headTop: Math.round(head.top), panelBottom: Math.round(panel.bottom), buttons: [...document.querySelectorAll(".home-card .btn")].map((b) => b.textContent) };
    });
  result[name] = { top: await measure() };
  await page.screenshot({ path: `${out}/${name}-top.png` });
  await page.evaluate(() => document.querySelector(".title-screen").scrollTo(0, 1e6));
  await page.waitForTimeout(300);
  result[name].bottom = await measure();
  await page.screenshot({ path: `${out}/${name}-bottom.png` });
  await ctx.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
