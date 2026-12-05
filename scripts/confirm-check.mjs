// 買う・売る・営業所を開く・閉じるの確認の札と、牛丼屋で品書きから選ぶ、足した行き先、配達の時刻・天候の確かめ（2026-12-05 のユーザーの指定）。
// 横 874×342＋左右 61px で、島のはじめの所から:
//   1. いちばん近い牛丼屋・定食屋へ向かい、着いても勝手に頼まず品書きが出るか。品を押すと確認の札が出て、「やめる」なら払わないか。「食べる」で店に入り（restAction）払うか
//   2. 経営: 営業所を 2 つにして「閉じる」・「営業所を開く」・乗り物の「買う」「売る」で確認の札が出て、「やめる」なら何も変わらないか。値段の表の「見込み」の断り
//   3. 地図の「行き先を足す」で 3 か所足し、番号の旗が出るか。1 か所目に着いたことにすると 2 か所目へ進むか
//   4. 配達の設定に時刻・天候の行が出ていないか
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/confirm-check.mjs。結果は artifacts/confirm。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/confirm";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root{--safe-l:61px;--safe-r:61px}" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(1500);
await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
await page.waitForTimeout(500);
await page.locator(".rest-card .delivery-buttons .btn").first().click().catch(() => {});
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
await page.waitForTimeout(800);
const closeOverlays = async () => {
  for (let i = 0; i < 30; i++) {
    const n = await g(() => {
      const b = [...document.querySelectorAll(".coach-bubble button, .stage-guide button")].filter((x) => x.getClientRects().length).at(-1);
      b?.click();
      return !!b;
    });
    if (!n) break;
    await page.waitForTimeout(150);
  }
};
await closeOverlays();
const r = { errors };
const confirmState = () =>
  g(() => {
    const v = document.querySelector(".confirm-veil");
    return v && !v.classList.contains("hidden") ? { title: v.querySelector(".confirm-title")?.textContent, lines: [...v.querySelectorAll(".confirm-lines div")].map((e) => e.textContent), ok: v.querySelector(".confirm-ok")?.textContent } : null;
  });
const state = () =>
  g(() => {
    const gm = window.__dev.game;
    const card = document.querySelector(".rest-card");
    return {
      action: gm.restAction ? { kind: gm.restAction.stop.kind, item: gm.restAction.item.name } : null,
      goal: !!gm.restGoal,
      speed: +gm.ride.speed.toFixed(1),
      money: Math.round(gm.money),
      card: card && !card.classList.contains("hidden") ? { title: card.querySelector(".offer-title")?.textContent, items: [...card.querySelectorAll(".rest-item .rest-name")].map((e) => e.textContent) } : null,
    };
  });

// 1. 牛丼屋・定食屋
r.shop = await g(() => {
  const gm = window.__dev.game;
  gm.stamina.energy = gm.stamina.p.energy * 0.4;
  const p = gm.ride.pose();
  const st = gm.restStops.filter((s) => (s.kind === "gyudon" || s.kind === "teishoku") && gm.roads.net.roads.has(s.road)).sort((a, b) => Math.hypot(a.roadX - p.x, a.roadZ - p.z) - Math.hypot(b.roadX - p.x, b.roadZ - p.z))[0];
  if (!st) return null;
  gm.goToRest(st);
  return { name: st.name, kind: st.kind, m: Math.round(Math.hypot(st.roadX - p.x, st.roadZ - p.z)) };
});
const t0 = Date.now();
let s = await state();
while (r.shop && Date.now() - t0 < 180000) {
  await closeOverlays();
  s = await state();
  if (s.action || s.card || !s.goal) break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);
await closeOverlays();
r.arrived = await state();
await page.screenshot({ path: `${out}/1-shop-menu.png` });
const first = r.arrived.card?.items[0];
if (first) {
  await g((n) => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.querySelector(".rest-name")?.textContent === n)?.click(), first);
  await page.waitForTimeout(300);
  r.shopConfirm = await confirmState();
  await page.screenshot({ path: `${out}/2-shop-confirm.png` });
  await page.locator(".confirm-cancel").click();
  await page.waitForTimeout(300);
  r.afterCancel = await state();
  await g((n) => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.querySelector(".rest-name")?.textContent === n)?.click(), first);
  await page.waitForTimeout(300);
  await page.locator(".confirm-ok").click();
  await page.waitForTimeout(1500);
  r.eating = await state();
  await page.waitForTimeout(4500);
  r.ate = await state();
  await page.screenshot({ path: `${out}/3-shop-after.png` });
  await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
}

// 2. 経営
r.company = await g(async () => {
  const E = await import("/src/shared/economy.ts");
  const gm = window.__dev.game;
  const m = gm.market;
  const s = m.state;
  const today = gm.worldToday();
  let c = m.own();
  const p = gm.ride.pose();
  const d = (x) => (x.x - p.x) ** 2 + (x.z - p.z) ** 2;
  if (!c) {
    const at = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, s, x.name, null)).sort((a, b) => d(a) - d(b))[0];
    c = E.openCompany(m.arena, s, today, at.name, E.nameChoices(s, today)[0], 5_000_000);
    s.player.company = c.id;
  }
  const at2 = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, s, x.name, c)).sort((a, b) => d(a) - d(b))[3];
  if (at2) E.openDepot(m.arena, s, c, at2.name);
  m.touch(today);
  return { depots: c.depots.length, cash: Math.round(c.cash) };
});
await g(() => window.__dev.game.openCompany("depots"));
await page.waitForTimeout(600);
const clickBtn = (text) => g((t) => [...document.querySelectorAll(".company .ranking-list .btn")].find((b) => b.textContent.trim() === t && !b.disabled)?.click(), text);
await clickBtn("閉じる");
await page.waitForTimeout(300);
r.closeConfirm = await confirmState();
await page.screenshot({ path: `${out}/4-depot-close-confirm.png` });
await page.locator(".confirm-cancel").click();
await page.waitForTimeout(200);
r.depotsAfterCancel = await g(() => window.__dev.game.market.own().depots.length);
await g(() => [...document.querySelectorAll(".company .ranking-list .btn")].find((b) => b.textContent.startsWith("営業所を開く"))?.click());
await page.waitForTimeout(300);
r.openConfirm = await confirmState();
await page.screenshot({ path: `${out}/5-depot-open-confirm.png` });
// 後ろを押して閉じる
await page.mouse.click(70, 20);
await page.waitForTimeout(200);
r.openAfterVeil = await confirmState();
await g(() => window.__dev.game.openCompany("vehicles"));
await page.waitForTimeout(400);
const fleet = () => g(() => ({ ...(window.__dev.game.market.own().fleet ?? {}) }));
r.fleet0 = await fleet();
await clickBtn("買う");
await page.waitForTimeout(300);
r.buyConfirm = await confirmState();
await page.screenshot({ path: `${out}/6-vehicle-buy-confirm.png` });
await page.locator(".confirm-ok").click();
await page.waitForTimeout(300);
r.fleet1 = await fleet();
await g(() => [...document.querySelectorAll(".company .ranking-list .btn")].find((b) => b.textContent.startsWith("売る") && !b.disabled)?.click());
await page.waitForTimeout(300);
r.sellConfirm = await confirmState();
await page.screenshot({ path: `${out}/7-vehicle-sell-confirm.png` });
await page.locator(".confirm-cancel").click();
await page.waitForTimeout(200);
r.fleet2 = await fleet();
await g(() => window.__dev.game.openCompany("ledger"));
await page.waitForTimeout(500);
await g(() => document.querySelector(".company .price-caption")?.scrollIntoView({ block: "start" }));
await page.waitForTimeout(200);
r.caption = await g(() => document.querySelector(".company .price-caption")?.textContent ?? null);
await page.screenshot({ path: `${out}/8-price-caption.png` });
await g(() => window.__dev.game.companyPanel.close());
await page.waitForTimeout(300);

// 3. 地図の「行き先を足す」
await g(() => window.__dev.game.mapOverlay.onClearGoal());
await g(() => window.__dev.game.toggleMap());
await page.waitForTimeout(1200);
await g(() => [...document.querySelectorAll(".map-bar .btn")].find((b) => b.textContent === "行き先を足す")?.click());
await page.waitForTimeout(200);
const cv = await page.locator(".map-canvas").boundingBox();
for (const [fx, fy] of [
  [0.62, 0.35],
  [0.7, 0.6],
  [0.4, 0.62],
]) {
  await page.mouse.click(cv.x + cv.width * fx, cv.y + cv.height * fy);
  await page.waitForTimeout(500);
}
await page.waitForTimeout(800);
r.stops = await g(() => {
  const gm = window.__dev.game;
  return { now: !!gm.wpNow, rest: gm.waypoints.length, goal: !!gm.ride.goal, info: document.querySelector(".map-info")?.textContent };
});
await page.screenshot({ path: `${out}/9-map-stops.png` });
// 1 か所目に着いたことにする
r.advance = await g(() => {
  const gm = window.__dev.game;
  const before = gm.waypoints[0] ? { x: Math.round(gm.waypoints[0].x), z: Math.round(gm.waypoints[0].z) } : null;
  gm.ride.goal = null;
  gm.ride.goalReached = true;
  gm.updateWaypoints(gm.ride);
  const g2 = gm.ride.goal;
  return { before, goal: g2 ? { x: Math.round(g2.x), z: Math.round(g2.z) } : null, rest: gm.waypoints.length };
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/10-map-advanced.png` });
await g(() => window.__dev.game.toggleMap());

// 4. 設定の時刻・天候
r.settingsRows = await g(() => [...document.querySelectorAll(".menu-row")].filter((e) => !e.classList.contains("hidden")).map((e) => e.firstElementChild?.textContent));

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
