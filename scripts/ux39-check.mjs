// 個人の中古の軽自動車と、2 トンの運転の確認（配達の草案 36.8 の 74・75。縦 402×680 タッチ）:
// A. 開業の前に「装備」で中古の軽自動車を買って乗る（同時に 2 件・車の注文を受けられる）。開業すると業者の車になる。
// B. 業者の 2 トンに乗る: 形、配達アプリは家具・家電と大きい荷だけ、家具・家電を受けて受け取りの円で止まり 60 秒の積み込み。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/ux39-check.mjs。結果は artifacts/ux39。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/ux39";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
const snap = (name) => page.screenshot({ path: `${out}/${name}.png` });
const result = { errors };
const panel = () => g(() => ({ rows: [...document.querySelectorAll(".delivery-panel dt")].map((e) => `${e.textContent} ${e.nextElementSibling.textContent}`), buttons: [...document.querySelectorAll(".delivery-panel .btn")].map((b) => `${b.textContent}${b.disabled ? "（押せない）" : ""}`) }));

await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(1500);

// ---- A. 個人の中古の軽自動車 ----
await g(() => {
  const gm = window.__dev.game;
  gm.wallet = 400_000;
  gm.delivered = 40;
  gm.openGear();
});
await page.waitForTimeout(300);
result.gearBefore = await panel();
await snap("1-gear");
await page.locator(".delivery-panel .btn", { hasText: "中古の軽自動車を買う" }).click();
await page.waitForTimeout(300);
await page.locator(".delivery-panel .btn", { hasText: "軽自動車に乗る" }).click();
await page.waitForTimeout(500);
result.gearAfter = await panel();
result.personal = await g(() => {
  const gm = window.__dev.game;
  return { driving: gm.driving, carry: gm.carry(), money: gm.money, ownCar: gm.ownCar, myCar: gm.myPageInfo().gear, careerCar: gm.career().find((s) => s.id === "car").done };
});
await snap("2-gear-riding");
await page.locator(".delivery-panel .btn", { hasText: "閉じる" }).click();
await g(() => window.__dev.game.setPace(2));
await page.waitForTimeout(2500);
await snap("3-personal-kei");
// 開業すると業者の車になる
await g(() => window.__dev.game.setPace(0));
await page.waitForFunction(() => window.__dev.game.ride.speed < 0.3, null, { timeout: 20000 });
await g(() => window.__dev.game.openCompany());
await page.waitForTimeout(300);
await page.locator(".company-open .btn").first().click();
await page.waitForTimeout(500);
result.afterOpen = await g(() => {
  const gm = window.__dev.game;
  const c = gm.market.own();
  return { fleet: c.fleet, drive: c.drive, ownCar: gm.ownCar, driving: gm.driving, carry: gm.carry() };
});
await g(() => window.__dev.game.companyPanel.close());

// ---- B. 2 トン ----
await g(() => {
  const gm = window.__dev.game;
  const c = gm.market.own();
  c.cash = 2_000_000;
  c.fleet = { ...c.fleet, truck: 1 };
  // 届けた 40 件なら地区は全部開いている頃（36.7）
  for (const a of ['odori', 'eki', 'hokudai', 'susukino', 'east', 'west']) gm.areas.add(a);
  gm.chooseDrive("truck");
  gm.timeScale = 6;
  gm.feed.items = [];
  gm.feed.nextAt = 0;
  gm.phone.setOpen(false, false);
});
await page.waitForTimeout(500);
result.truck = await g(() => ({ driving: window.__dev.game.driving, carry: window.__dev.game.carry() }));
await g(() => window.__dev.game.setPace(2));
await page.waitForTimeout(2500);
await snap("4-truck");
await g(() => window.__dev.game.phone.setOpen(true, false));
await page.waitForFunction(() => window.__dev.game.feed.items.length >= 4, null, { timeout: 120000, polling: 500 }).catch(() => {});
result.truckFeed = await g(() => window.__dev.game.feed.items.map((i) => `${i.order.kind} ${i.order.reward}円 ${Math.round(i.order.distance)}m`));
await snap("5-truck-phone");
// 家具・家電を受けて、受け取りまで走る
const took = await g(() => {
  const gm = window.__dev.game;
  const o = gm.feed.items.find((i) => i.order.truck)?.order;
  if (!o) return null;
  gm.acceptFromPhone(o.no);
  return { no: o.no, pickup: o.pickup.name, limit: o.limit };
});
result.took = took;
if (took) {
  const t0 = await g(() => window.__dev.game.ride.time);
  const picked = await page.waitForFunction(() => window.__dev.game.deliveries[0]?.phase === "dropoff", null, { timeout: 240000, polling: 250 }).then(() => true).catch(() => false);
  result.pickup = { picked, sec: Math.round((await g(() => window.__dev.game.ride.time)) - t0), handover: await g(() => window.__dev.game.deliveries[0]?.handover ?? null) };
  await snap("6-truck-picked");
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
