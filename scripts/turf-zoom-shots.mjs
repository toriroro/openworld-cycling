// 世界地図の縄張りを、引いた・中くらい・寄った縮尺で撮る（2026-12-04。寄った時も持ち主の色が見えるか、凡例の左端が下のボタンに揃うか）。
// 開発サーバー（MAP_BASE、既定 5183）で、横 874×342＋左右 61px。結果は artifacts/turf-zoom/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = "artifacts/turf-zoom";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 996, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
const r = { errors: [], shots: [] };
page.on("pageerror", (e) => r.errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => {
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.unlockCheckAt = Infinity;
  g.joinCard?.hide?.();
  // 自分の商圏（白の縁）も写るように、いちばん丁目の多いアプリに入る
  const m = g.market;
  const ents = m.now.entities;
  const count = ents.map((_, i) => m.now.owner.filter((o) => o === i).length);
  const best = ents.map((e, i) => ({ e, n: count[i] })).filter((x) => !x.e.player).sort((a, b) => b.n - a.n)[0];
  if (best) g.joinCompany(best.e.id);
});
await page.locator(".btn", { hasText: "配達に戻る" }).click({ timeout: 3000 }).catch(() => {});
await page.keyboard.press("KeyM");
await page.waitForSelector(".map-overlay:not(.hidden)");
// 「縄張り」の札を入れる
const turfOn = await page.locator(".map-chip", { hasText: "縄張り" }).evaluate((b) => b.classList.contains("on"));
if (!turfOn) await page.locator(".map-chip", { hasText: "縄張り" }).click();
// 地図の中心は町の中心（場の真ん中）
const center = await page.evaluate(() => {
  const ra = window.__dev.game.market.arena.raster;
  return { x: ra.x0 + (ra.nx * ra.cell) / 2, z: ra.z0 + (ra.nz * ra.cell) / 2 };
});
for (const [name, mpp] of [
  ["far-12", 12],
  ["mid-7", 7],
  ["mid-4", 4],
  ["near-2", 2],
  ["near-1", 1],
]) {
  await page.evaluate(({ c, mpp }) => window.__dev.game.mapOverlay.map.setView(c.x, c.z, mpp), { c: center, mpp });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}/${name}.png` });
  r.shots.push(name);
}
// 凡例の左端と下のボタンの帯の左端
r.bar = await page.evaluate(() => {
  const b = document.querySelector(".map-bar").getBoundingClientRect();
  const i = document.querySelector(".map-info").getBoundingClientRect();
  return { barLeft: b.left, infoLeft: i.left, barTop: b.top };
});
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
await browser.close();
console.log(JSON.stringify(r, null, 2));
