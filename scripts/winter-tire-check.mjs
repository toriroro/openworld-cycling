// 雪の日の車と冬タイヤの確認（2026-11-30）。島で中古の軽自動車に乗り、雪（冬タイヤ無し・有り）と晴れで、
// 走りに渡す加速・ブレーキ・速さの倍率と、全力で 20 秒走った後の速さを測る。知らせの文も拾う。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/winter-tire-check.mjs。結果は artifacts/winter-tire/result.json

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = "artifacts/winter-tire";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
for (const [name, weather, winter] of [
  ["snow-no-winter", "snow", false],
  ["snow-winter", "snow", true],
  ["clear", "clear", false],
]) {
  const page = await browser.newPage({ viewport: { width: 874, height: 342 } });
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=12&weather=${weather}&x=312.5&z=312.5`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.evaluate((winter) => {
    const gm = window.__dev.game;
    gm.ownCar = true;
    gm.ownDrive = true;
    gm.modsNow("kei").winter = winter;
    gm.setPace(4);
  }, winter);
  await page.waitForTimeout(1500);
  const flash = await page.evaluate(() => document.querySelector(".flash")?.textContent ?? "");
  await page.waitForTimeout(20000);
  result[name] = await page.evaluate(() => {
    const gm = window.__dev.game;
    return { driving: gm.driving, weather: gm.weatherNow.kind, car: gm.ride.car, speedKmh: Math.round(gm.ride.speed * 3.6 * 10) / 10 };
  });
  result[name].flash = flash;
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name, JSON.stringify(result[name]));
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
console.log("errors", result.errors.length);
await browser.close();
