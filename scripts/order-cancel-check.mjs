// 受けた注文をやめる（罰金）と、経路の引けない届け先を作らない、を確かめる（2026-12-03 のユーザーの指摘）。
// 開発サーバー前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。結果は artifacts/order-cancel/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/order-cancel";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; }" });
await page.evaluate(() => localStorage.removeItem("owc:hud-places"));
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.deliveryArea && window.__dev.game.feed?.items?.length, null, { timeout: 240000, polling: 250 });
await page.click(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await page.waitForTimeout(500);
// 1) 届け先: 商店街まで開いた時、東 9 丁目（止まる道が東町の側）は候補から外れる
const reach = await page.evaluate(() => {
  const g = window.__dev.game;
  g.areas = new Set(["center", "arcade"]);
  g.openPts = null;
  const names = ["北3条東9丁目", "北5条東9丁目", "北7条東9丁目", "北5条東8丁目"];
  const res = {};
  for (const n of names) {
    const p = g.deliveryArea.points.find((x) => x.name === n);
    res[n] = p ? g.placeReachable(p) : "no point";
  }
  const left = g.openPoints().filter((p) => names.slice(0, 3).includes(p.name)).map((p) => p.name);
  // 注文を 200 件作って、届け先・受け取りに引けない所が無いか
  let made = 0, bad = 0;
  for (let i = 0; i < 200; i++) {
    let o = null;
    for (let k = 0; k < 4; k++) {
      o = g.appOrder(g.ride.pose().x, g.ride.pose().z, 90000 + i, 12345 + i);
      if (!o || g.orderReachable(o)) break;
      o = null;
    }
    if (!o) continue;
    made++;
    if (names.slice(0, 3).includes(o.dropoff.name)) bad++;
  }
  g.areas = new Set(["center"]);
  g.openPts = null;
  return { res, leftInOpenPoints: left, made, toEast9: bad };
});
// 2) やめる: 注文を受けて、配達中のタブで「注文をやめる」→ 聞かれたら「続ける」／「やめる」
await page.evaluate(() => {
  const g = window.__dev.game;
  g.acceptFromPhone(g.feed.items[0].order.no);
  g.phone.setOpen(true, false);
  g.phone.setTab("active");
});
await page.waitForTimeout(600);
const before = await page.evaluate(() => ({ money: window.__dev.game.money, held: window.__dev.game.deliveries.length, reward: window.__dev.game.deliveries[0]?.order.reward }));
await page.screenshot({ path: `${out}/1-active.png` });
await page.click(".phone-cancel");
await page.waitForTimeout(300);
const askText = await page.locator(".phone-cancel-ask").innerText();
await page.screenshot({ path: `${out}/2-ask.png` });
// 「続ける」で元に戻り、もう一度開いて「やめる」
await page.click(".phone-cancel-no");
await page.waitForTimeout(300);
const keptHeld = await page.evaluate(() => window.__dev.game.deliveries.length);
await page.click(".phone-cancel");
await page.waitForTimeout(300);
await page.click(".phone-cancel-yes");
await page.waitForTimeout(500);
const after = await page.evaluate(() => ({ money: window.__dev.game.money, held: window.__dev.game.deliveries.length }));
await page.screenshot({ path: `${out}/3-canceled.png` });
const res = { reach, before, askText, keptHeld, after, errors };
writeFileSync(`${out}/result.json`, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2));
await browser.close();
