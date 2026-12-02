// 雪の路面の自転車の確認（2026-11-30）。島で配達の自転車に乗り、雪と晴れで「ふつう」「急ぐ」を 40 秒ずつ走って、
// 速さと脚の残りを測る。知らせの文も拾う。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/snow-bike-check.mjs。結果は artifacts/snow-bike/result.json

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = "artifacts/snow-bike";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
for (const weather of ["snow", "clear"])
  for (const pace of [2, 3]) {
    const name = `${weather}-pace${pace}`;
    const page = await browser.newPage({ viewport: { width: 874, height: 342 } });
    page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
    await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=12&weather=${weather}&x=312.5&z=312.5`);
    await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
    await page.evaluate((pace) => window.__dev.game.setPace(pace), pace);
    await page.waitForTimeout(1500);
    const flash = await page.evaluate(() => document.querySelector(".flash")?.textContent ?? "");
    await page.waitForTimeout(40000);
    result[name] = await page.evaluate(() => {
      const gm = window.__dev.game;
      return { weather: gm.weatherNow.kind, speedKmh: Math.round(gm.ride.speed * 3.6 * 10) / 10, crr: gm.ride.bike.crr, legs: Math.round(gm.stamina.legsShare * 1000) / 10 };
    });
    result[name].flash = flash;
    if (pace === 2) await page.screenshot({ path: `${out}/${name}.png` });
    console.log(name, JSON.stringify(result[name]));
    await page.close();
  }
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
console.log("errors", result.errors.length);
await browser.close();
