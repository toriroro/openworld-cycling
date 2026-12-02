// 世界地図の確認（2026-12-01）: 拡大した時に道路が道幅で描かれるか、上の札で地図に出す物を絞り込めるか。
// 縦 402×680 と横 874×342（左右 61px）。島の新しい端末として開く。開発サーバーが動いている前提（MAP_BASE、既定 5180）。
// node scripts/map-layers-check.mjs。結果は artifacts/map-layers。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/map-layers";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const r = (result[name] = {});
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  if (name === "landscape") await page.addStyleTag({ content: SAFE });
  await page.keyboard.press("KeyM");
  await page.waitForSelector(".map-overlay:not(.hidden)");
  const setMpp = (mpp) => page.evaluate((mpp) => { const m = window.__dev.game.mapOverlay.map; m.setView(m.cx, m.cz, mpp); }, mpp);
  const chips = () => page.evaluate(() => [...document.querySelectorAll(".map-chip")].map((b) => `${b.textContent}${b.classList.contains("on") ? "●" : "○"}`).join(" "));
  const shot = async (n) => {
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${out}/${name}-${n}.png` });
  };
  r.chipBox = await page.evaluate(() => {
    const b = document.querySelector(".map-chip").getBoundingClientRect();
    const row = document.querySelector(".map-layers");
    return { h: Math.round(b.height), scroll: row.scrollWidth > row.clientWidth };
  });
  await setMpp(1.2);
  await shot("1-zoom-roads");
  await setMpp(3);
  await shot("2-default");
  // 始めは縄張りだけ外れている（経営と縄張り争いの草案 19.3）
  r.initial = await chips();
  // 全部を出してから全部を消して、住所だけ
  await page.locator(".map-chip", { hasText: "全部" }).click();
  r.all = await chips();
  await page.locator(".map-chip", { hasText: "全部" }).click();
  await page.locator(".map-chip", { hasText: "住所" }).click();
  r.addressOnly = await chips();
  await setMpp(2);
  await shot("3-address-only");
  // 住所を消して、店と名所
  await page.locator(".map-chip", { hasText: "住所" }).click();
  await page.locator(".map-chip", { hasText: /^店$/ }).click();
  await page.locator(".map-chip", { hasText: "名所" }).click();
  r.shopSpot = await chips();
  await setMpp(4);
  await shot("4-shop-spot");
  // 閉じて開き直しても絞り込みが残る
  await page.locator(".map-bar .btn", { hasText: "閉じる" }).click();
  await page.keyboard.press("KeyM");
  await page.waitForSelector(".map-overlay:not(.hidden)");
  r.reopened = await chips();
  r.stored = await page.evaluate(() => localStorage.getItem("owc:map-layers2"));
  // 戻しておく
  await page.locator(".map-chip", { hasText: "全部" }).click();
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
