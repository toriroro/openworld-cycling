// アプリ内更新の草案 3 章の確認: ホームに「新しい版がある」とお知らせの帯が出るか、閉じたお知らせが消えるか。
// 本番ビルド（npm run build）を vite preview（MAP_BASE、既定 5181）で配信している前提。
// /version.json と /api/config は Playwright で差し替える（公開中の版が新しい・お知らせが 1 件ある、の形）。
// 縦 402×680 と横 874×342（左右 61px）。結果は artifacts/live。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5181";
const out = "artifacts/live";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";
const config = { flags: {}, notices: [{ id: "t1", ja: "12/10 2:00〜3:00 はセーブの同期を止める", en: "Save sync is off Dec 10, 2:00–3:00" }], minBuild: null };

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const r = (result[name] = {});
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  await page.route("**/version.json", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "newer-build", time: Date.now() + 60000 }) }));
  await page.route("**/api/config", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(config) }));
  await page.goto(`${base}/?title=1&time=11&weather=clear&touch=1`);
  if (await page.locator(".opening").count()) {
    await page.waitForSelector(".opening-status.ready", { timeout: 240000 });
    await page.locator(".opening").click();
    await page.waitForSelector(".opening", { state: "detached", timeout: 30000 });
  }
  await page.waitForSelector(".title-screen:not(.hidden)", { timeout: 240000 });
  if (name === "landscape") await page.addStyleTag({ content: SAFE });
  await page.waitForSelector(".home-live:not(.hidden)", { timeout: 20000 }).catch(() => null);
  const rows = () => page.evaluate(() => [...document.querySelectorAll(".home-live-row")].map((e) => ({ text: e.innerText.replace(/\n/g, " / "), w: Math.round(e.getBoundingClientRect().width), over: e.getBoundingClientRect().right > innerWidth })));
  r.before = await rows();
  await page.screenshot({ path: `${out}/${name}-home.png` });
  await page.locator(".home-live-close").first().click();
  r.afterClose = await rows();
  r.stored = await page.evaluate(() => localStorage.getItem("owc:live-dismissed"));
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
