// 整備工場・中古車の店の確かめ（自転車・車を店で買う草案 S2、2026-12-04）と、何も無い所を押して着いたら止まる確かめ。
// 横 874×342＋左右 61px で:
//   A. 開業の前: 装備の札（「近くの整備工場へ」）→ 整備工場の札（自転車: 空気入れ・中古車を買う）→ 中古車の頁（譲ってもらう軽）→ 買って乗る
//      → 車で整備工場の札（給油・整備・付け替え・中古車）→ 燃料店の札（給油・空気だけ）
//   B. 開業の後: 中古車の頁（軽バン・2 トン）→ 軽バンを買って乗る（自分の車。業者の乗り物は増えない）
//   C. 注文が無い時: 自販機を押して向かい、途中で何も無い所を押す → 着いたら止まり、自販機へ引き直さない
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/car-shop-check.mjs。結果は artifacts/car-shop。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/car-shop";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const errors = [];
const r = { errors };

async function open() {
  const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  await page.addStyleTag({ content: ":root{--safe-l:61px;--safe-r:61px}" });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(1500);
  return page;
}
const g = (page, fn, arg) => page.evaluate(fn, arg);
/** はじめの自転車店の店先から道へ出る */
async function leaveShop(page) {
  await g(page, () => {
    const gm = window.__dev.game;
    gm.restCard.hide();
    gm.leaveShop();
  });
  await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(500);
}
/** 段の案内（車に初めて乗った時の案内など）だけ閉じる */
async function closeGuides(page) {
  for (let i = 0; i < 30 && (await g(page, () => !!document.querySelector(".stage-guide"))); i++) {
    await g(page, () => [...document.querySelectorAll(".stage-guide button")].filter((b) => b.getClientRects().length).at(-1)?.click());
    await page.waitForTimeout(150);
  }
}
async function closeAll(page) {
  for (let i = 0; i < 30 && (await g(page, () => !!document.querySelector(".stage-guide"))); i++) {
    await g(page, () => [...document.querySelectorAll(".stage-guide button")].filter((b) => b.getClientRects().length).at(-1)?.click());
    await page.waitForTimeout(150);
  }
  await g(page, () => document.querySelector(".join-card .join-choice")?.click());
  for (let i = 0; i < 4; i++) await g(page, () => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.getClientRects().length)?.click());
  await g(page, () => window.__dev.game.restCard.hide());
}
const card = (page) =>
  g(page, () => {
    const c = document.querySelector(".rest-card");
    const gm = window.__dev.game;
    return {
      open: !!c && !c.classList.contains("hidden"),
      kind: gm.restCard.stop?.kind ?? null,
      rows: [...(c?.querySelectorAll(".rest-rows dt") ?? [])].map((dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`),
      items: [...(c?.querySelectorAll(".rest-item") ?? [])].map((b) => [b.querySelector(".rest-name")?.textContent, b.querySelector(".rest-price")?.textContent, b.querySelector(".rest-why")?.textContent ?? ""].join(" | ")),
      note: c?.querySelector(".rest-note")?.textContent ?? "",
      money: Math.round(gm.money),
      driving: gm.driving ?? null,
    };
  });
const press = (page, text) => g(page, (t) => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.querySelector(".rest-name")?.textContent === t)?.click(), text);

/** いちばん近い kind の店へ移って、前で札を出す */
async function visit(page, kind) {
  const st = await g(page, (k) => {
    const gm = window.__dev.game;
    const p = gm.ride.pose();
    const d = (s) => Math.hypot(s.roadX - p.x, s.roadZ - p.z);
    const s = gm.restsForMap().filter((s) => s.kind === k).sort((a, b) => d(a) - d(b))[0];
    if (!s) return null;
    if (d(s) > 40) gm.teleport(s.roadX, s.roadZ);
    return { id: s.id, d: Math.round(d(s)) };
  }, kind);
  if (!st) return null;
  await page.waitForFunction(() => window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 120000, polling: 250 });
  await page.waitForTimeout(1200);
  await closeAll(page);
  await g(page, (id) => {
    const gm = window.__dev.game;
    const s = gm.restsForMap().find((x) => x.id === id) ?? gm.restStops.find((x) => x.id === id);
    if (s) gm.goToRest(s);
  }, st.id);
  await page.waitForFunction((k) => window.__dev.game.restCard.stop?.kind === k, kind, { timeout: 60000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(500);
  return st;
}

// PART=A・B・C で一部だけ（既定は全部）
const part = (p) => !process.env.PART || process.env.PART.includes(p);

// A. 開業の前
if (part("A")) {
  const page = await open();
  await closeAll(page);
  await leaveShop(page);
  await g(page, () => {
    const gm = window.__dev.game;
    gm.wallet = 50_000;
    gm.gear = "carrier";
  });
  await g(page, () => window.__dev.game.openGear());
  await page.waitForTimeout(300);
  r.gear = await g(page, () => ({ rows: [...document.querySelectorAll(".delivery-panel dt")].map((dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`), buttons: [...document.querySelectorAll(".delivery-panel button")].map((b) => b.textContent) }));
  await page.screenshot({ path: `${out}/a0-gear.png` });
  await g(page, () => window.__dev.game.deliveryPanel.hide());
  r.garageVisit = await visit(page, "garage");
  r.garageBike = await card(page);
  await page.screenshot({ path: `${out}/a1-garage-bike.png` });
  await press(page, "中古車を買う");
  await page.waitForTimeout(300);
  r.carsSolo = await card(page);
  await page.screenshot({ path: `${out}/a2-cars-solo.png` });
  await press(page, "中古の軽自動車（譲ってもらう）");
  await page.waitForTimeout(400);
  r.gotKei = { ...(await card(page)), ownCar: await g(page, () => window.__dev.game.ownCar) };
  await page.screenshot({ path: `${out}/a3-got-kei.png` });
  // 初めて車に乗ると車の案内が出る。閉じたら整備工場の札がまた出るか
  await page.waitForTimeout(1500);
  r.carGuide = await g(page, () => !!document.querySelector(".stage-guide"));
  await page.screenshot({ path: `${out}/a3b-car-guide.png` });
  await closeGuides(page);
  await page.waitForTimeout(1500);
  r.afterGuide = await card(page);
  await press(page, "給油・整備に戻る");
  await page.waitForTimeout(300);
  r.garageCar = await card(page);
  await page.screenshot({ path: `${out}/a4-garage-car.png` });
  await g(page, () => window.__dev.game.restCard.hide());
  r.fuelVisit = await visit(page, "car");
  r.fuelCar = await card(page);
  await page.screenshot({ path: `${out}/a5-fuel-car.png` });
  r.save = await g(page, () => window.__dev.game.save().then(() => true));
  await page.context().close();
}

// B. 開業の後
if (part("B")) {
  const page = await open();
  await closeAll(page);
  await leaveShop(page);
  r.company = await g(page, async () => {
    const E = await import("/src/shared/economy.ts");
    const gm = window.__dev.game;
    const m = gm.market;
    const today = m.state.day + 1;
    const free = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, m.state, x.name, null)).sort((a, b) => b.base - a.base);
    const c = E.openCompany(m.arena, m.state, today, free[0].name, E.nameChoices(m.state, today)[0], 400000);
    m.state.player.company = c.id;
    c.cash = 1_000_000;
    m.touch(today);
    return { name: c.name, fleet: { ...c.fleet } };
  });
  r.garageVisitB = await visit(page, "garage");
  await press(page, "中古車を買う");
  await page.waitForTimeout(300);
  r.carsCompany = await card(page);
  await page.screenshot({ path: `${out}/b1-cars-company.png` });
  await press(page, "中古の軽バン");
  await page.waitForTimeout(400);
  r.gotVan = { ...(await card(page)), company: await g(page, () => { const c = window.__dev.game.market.own(); return { cash: Math.round(c.cash), fleet: { ...c.fleet }, mine: c.mine, drive: c.drive }; }) };
  await page.screenshot({ path: `${out}/b2-got-van.png` });
  await page.context().close();
}

// C. 注文が無い時、何も無い所を押して着いたら止まる（前に押した自販機へ引き直さない）
if (part("C")) {
  const page = await open();
  await closeAll(page);
  await leaveShop(page);
  r.pin = await g(page, () => {
    const gm = window.__dev.game;
    gm.toggleMap();
    const mo = gm.mapOverlay;
    const tap = mo.map.opts.game.onTap;
    const p = gm.ride.pose();
    const d = (s) => Math.hypot(s.roadX - p.x, s.roadZ - p.z);
    const vend = gm.restsForMap().filter((s) => s.kind === "vending" && d(s) > 250 && d(s) < 900).sort((a, b) => d(a) - d(b))[0];
    if (vend) tap(vend.x, vend.z);
    const restGoal1 = gm.restGoal?.id ?? null;
    // 走る道の上で、店・自販機・頼み事の人から離れた所を探す
    const rests = gm.restsForMap();
    let spot = null;
    for (const road of gm.roads.net.roads.values()) {
      if (road.kind === "cycleway") continue;
      for (let i = 0; i + 2 < road.points.length; i += 3) {
        const pt = { x: road.origin[0] + road.points[i], z: road.origin[1] + road.points[i + 2] };
        const dd = Math.hypot(pt.x - p.x, pt.z - p.z);
        if (dd < 120 || dd > 220) continue;
        if (rests.some((s) => Math.hypot(s.x - pt.x, s.z - pt.z) < 60)) continue;
        if (gm.streetWork?.snap(pt.x, pt.z)) continue;
        spot = { x: pt.x, z: pt.z, d: Math.round(dd) };
        break;
      }
      if (spot) break;
    }
    if (spot) tap(spot.x, spot.z);
    if (mo.isOpen) mo.close();
    return { vend: vend ? { id: vend.id, d: Math.round(d(vend)) } : null, restGoal1, spot, restGoal2: gm.restGoal?.id ?? null, stopAtGoal: gm.stopAtGoal, deliveries: gm.deliveries.length };
  });
  await page.waitForFunction(() => window.__dev.game.ride.goalReached, null, { timeout: 120000, polling: 250 }).catch(() => {});
  await page.waitForTimeout(4000);
  const a = await g(page, () => { const gm = window.__dev.game; const p = gm.ride.pose(); return { x: p.x, z: p.z, speed: gm.ride.speed, pace: gm.manual.pace, goal: gm.ride.goal, goalReached: gm.ride.goalReached, restGoal: gm.restGoal?.id ?? null }; });
  await page.waitForTimeout(6000);
  const b = await g(page, () => { const gm = window.__dev.game; const p = gm.ride.pose(); return { x: p.x, z: p.z, speed: gm.ride.speed, pace: gm.manual.pace, goal: gm.ride.goal, restGoal: gm.restGoal?.id ?? null }; });
  r.pinArrive = { a, b, moved: Math.round(Math.hypot(b.x - a.x, b.z - a.z) * 10) / 10, toSpot: r.pin.spot ? Math.round(Math.hypot(a.x - r.pin.spot.x, a.z - r.pin.spot.z)) : null };
  await page.screenshot({ path: `${out}/c1-pin-stopped.png` });
  await page.context().close();
}

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
