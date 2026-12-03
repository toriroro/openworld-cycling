// 車に乗っている時の装備の画面（2026-12-04 ユーザーの指定）と、住所の 2 行目に縄張りの名前が出ないことの確かめ。
// 開発サーバー（MAP_BASE、既定 5180）で、横 874×342＋左右 61px。結果は artifacts/gear-car/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/gear-car";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 996, height: 342 }, deviceScaleFactor: 2 })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
await page.waitForFunction(() => window.__dev?.game?.loaded && window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 240000, polling: 250 });
const r = { errors };
await page.evaluate(() => {
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.carGuideSeen = true;
  g.unlockCheckAt = Infinity;
  g.phone?.setOpen?.(false, false);
  g.feat.company = true;
  g.wallet = 50_000;
  g.ownCar = true;
  g.carCare.kei = { fuel: 6.5, tire: 0.82, oil: 0.45, brake: 0.2 };
  g.ridePersonal(true);
});
await page.waitForTimeout(1500);
r.sub = await page.locator(".where-sub").innerText().catch(() => null);
await page.screenshot({ path: `${out}/0-driving.png` });
await page.evaluate(() => window.__dev.game.openGear());
await page.waitForTimeout(500);
r.kei = await page.locator(".delivery-panel").innerText();
await page.screenshot({ path: `${out}/1-gear-kei.png` });
// 2 トンの絵（パネルに直接入れる）
await page.evaluate(() =>
  window.__dev.game.deliveryPanel.showCarGear({ name: "2 トン", car: { kind: "truck", color: "#2f7de1", fuel: 0.8, liters: 56, tire: 0.95, oil: 0.7, brake: 0.9 }, carry: 2, rangeKm: 448, winter: true, shelf: false, money: 120000, shop: true, note: "" }),
);
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/2-gear-truck.png` });
await page.evaluate(() =>
  window.__dev.game.deliveryPanel.showCarGear({ name: "軽バン", car: { kind: "van", color: "#e0662e", fuel: 0.15, liters: 5.2, tire: 0.5, oil: 0.9, brake: 0.66 }, carry: 4, rangeKm: 73, winter: false, shelf: true, money: 9000, shop: true, note: "" }),
);
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/3-gear-van.png` });
// 自転車に戻ると自転車の絵
await page.evaluate(() => window.__dev.game.deliveryPanel.hide());
await page.evaluate(() => window.__dev.game.openGear());
await page.locator(".delivery-panel .btn", { hasText: "自転車に戻る" }).click();
await page.waitForTimeout(500);
r.back = { driving: await page.evaluate(() => window.__dev.game.driving), bikePic: await page.locator(".delivery-panel .gear-bike-svg:not(.gear-car-svg)").count() };
await page.screenshot({ path: `${out}/4-back-to-bike.png` });
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
await browser.close();
console.log(JSON.stringify(r, null, 2));
