// 自分の車の経路の調べ（配達の草案 36.6）: 軽自動車で注文を 1 件だけ受け、2 秒（世界の 12 秒）ごとに位置・行き先・経路・円までの距離を記録する。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/car-route-probe.mjs。結果は artifacts/earn/probe.json。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
mkdirSync("artifacts/earn", { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(1500);
await g(() => {
  const gm = window.__dev.game;
  gm.wallet = 2_000_000;
  gm.delivered = 40;
  gm.openCompany();
});
await page.waitForTimeout(300);
await page.locator(".company-open .btn").first().click();
await page.waitForTimeout(300);
await g(() => {
  const gm = window.__dev.game;
  gm.market.own().fleet = { kei: 1 };
  gm.companyPanel.close();
  gm.chooseDrive("kei");
  gm.deliveryGuide = "route";
  gm.timeScale = 6;
  gm.appOn = true;
});
await page.waitForFunction(() => window.__dev.game.feed.items.length > 0, null, { timeout: 120000 });
const N = Number(process.env.N || 1);
await page.waitForFunction((n) => window.__dev.game.feed.items.length >= n, N, { timeout: 120000 });
const order = await g((n) => {
  const gm = window.__dev.game;
  const out = [];
  for (const it of gm.feed.items.slice(0, n)) {
    const o = it.order;
    gm.acceptFromPhone(o.no);
    out.push({ no: o.no, pickup: o.pickup.name, dropoff: o.dropoff.name, reward: o.reward });
  }
  gm.setPace(3);
  return out;
}, N);
const log = [];
for (let i = 0; i < Number(process.env.STEPS || 150); i++) {
  await page.waitForTimeout(2000);
  const s = await g(() => {
    const gm = window.__dev.game;
    const r = gm.ride;
    const p = r.pose();
    const d = gm.delivery;
    const z = d ? gm.zoneOf(d.target) : null;
    return {
      t: Math.round(r.time),
      road: r.pos.road,
      s: Math.round(r.pos.s),
      cls: r.road?.cls,
      v: Math.round(r.speed * 3.6),
      goal: r.goal ? [Math.round(r.goal.x), Math.round(r.goal.z)] : null,
      reached: r.goalReached,
      plan: r.plan ? { steps: r.plan.steps.length, goalRoad: r.plan.goal.road, goalS: Math.round(r.plan.goal.s) } : null,
      phase: d ? `${d.order.no}:${d.phase}` : null,
      held: gm.deliveries.map((x) => `${x.order.no}:${x.phase}`).join(","),
      zoneRoad: z?.road ?? null,
      zoneD: z ? Math.round(Math.hypot(p.x - z.zone.x, p.z - z.zone.z)) : null,
      delivered: gm.delivered,
      turn: !!r.turn,
      brake: gm.manual.brake,
    };
  });
  log.push(s);
  if (s.delivered >= 40 + N) break;
}
writeFileSync("artifacts/earn/probe.json", JSON.stringify({ errors, order, log }, null, 1));
console.log(JSON.stringify(order));
for (const s of log) console.log(JSON.stringify(s));
await browser.close();
