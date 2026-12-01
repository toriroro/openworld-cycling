// 縦に持った時の「端末を横にする」の幕（2026-12-01 ユーザーの決定: 横画面だけ）の確認。
// 指で触る端末として縦 402×680 では幕が出て、横 874×342 と机の上の縦長の窓（マウス）では出ないこと。
// 開発サーバー（MAP_BASE、既定 5180）。結果は artifacts/rotate-hint。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/rotate-hint";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
for (const [name, opts] of [
  ["phone-portrait", { viewport: { width: 402, height: 680 }, hasTouch: true, isMobile: true }],
  ["phone-landscape", { viewport: { width: 874, height: 342 }, hasTouch: true, isMobile: true }],
  ["desktop-tall", { viewport: { width: 500, height: 800 } }],
]) {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: 2 });
  // 幕は自動操作のブラウザでは出さないので、ここだけふつうのブラウザのふりをする
  await ctx.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  await page.goto(`${base}/?world=island&title=1`);
  await page.waitForSelector(".rotate-hint", { state: "attached", timeout: 60000 });
  await page.waitForTimeout(1500);
  result[name] = await page.evaluate(() => {
    const e = document.querySelector(".rotate-hint");
    const r = e.getBoundingClientRect();
    return { shown: getComputedStyle(e).display !== "none", covers: r.width >= innerWidth && r.height >= innerHeight, text: e.innerText.replace(/\n/g, " / ") };
  });
  await page.screenshot({ path: `${out}/${name}.png` });
  await ctx.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
