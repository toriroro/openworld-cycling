// 雨の日の効き目の確認（2026-12-01）。島で配達アプリを入れて止まったまま 90 秒待ち、雨と晴れで、届いた注文の数と
// 1km あたりの報酬、自転車のブレーキの倍率を測る。知らせの文も拾う。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/rain-check.mjs。結果は artifacts/rain/result.json

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = "artifacts/rain";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
for (const weather of ["rain", "clear"]) {
  const page = await browser.newPage({ viewport: { width: 874, height: 342 } });
  page.on("pageerror", (e) => result.errors.push(`${weather}: ${e}`));
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=12&weather=${weather}&x=312.5&z=312.5`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.deliveryArea, null, { timeout: 240000, polling: 250 });
  await page.evaluate(() => {
    const gm = window.__dev.game;
    gm.appOn = true;
    gm.setPace(1);
  });
  await page.waitForTimeout(1500);
  const flash = await page.evaluate(() => document.querySelector(".flash")?.textContent ?? "");
  await page.evaluate(() => window.__dev.game.setPace(0));
  const no0 = await page.evaluate(() => window.__dev.game.orderNo);
  const seen = new Map();
  for (let i = 0; i < 90; i++) {
    const items = await page.evaluate(() => window.__dev.game.feed.items.map((x) => ({ no: x.order.no, reward: x.order.reward, km: Math.hypot(x.order.pickup.x - x.order.dropoff.x, x.order.pickup.z - x.order.dropoff.z) / 1000 })));
    for (const it of items) seen.set(it.no, it);
    await page.waitForTimeout(1000);
  }
  const no1 = await page.evaluate(() => window.__dev.game.orderNo);
  const list = [...seen.values()];
  result[weather] = {
    weather: await page.evaluate(() => window.__dev.game.weatherNow.kind),
    orders: no1 - no0,
    seen: list.length,
    yenPerOrder: Math.round(list.reduce((a, b) => a + b.reward, 0) / Math.max(1, list.length)),
    brake: await page.evaluate(() => window.__dev.game.ride.careBrake),
    flash,
  };
  console.log(weather, JSON.stringify(result[weather]));
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
console.log("errors", result.errors.length);
await browser.close();
