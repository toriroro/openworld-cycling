// 荷物を持っている間は営業所へワープできないかの確かめ（2026-12-05 のユーザーの指定「ずるいので」）。横 874×342＋左右 61px で:
//   1. 開業して営業所を 1 つ持ち、注文を受けて受け取った形（届け先へ向かう）にし、地図の「拠点へ」を押す → 移らず「荷物を持っている間は…」が出るか（撮る）
//   2. 受け取る前（受け取りへ向かう）の形に戻して「拠点へ」を押す → 営業所へ移るか
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/depot-warp-cargo-check.mjs。結果は artifacts/depot-warp-cargo。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/depot-warp-cargo";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root{--safe-l:61px;--safe-r:61px}" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(1500);
await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
const closeAll = async () => {
  for (let i = 0; i < 30; i++) {
    const n = await g(() => {
      const b = [...document.querySelectorAll(".coach-bubble button, .stage-guide button")].filter((x) => x.getClientRects().length).at(-1);
      b?.click();
      return !!b;
    });
    if (!n) break;
    await page.waitForTimeout(150);
  }
  await g(() => document.querySelector(".join-card .join-choice")?.click());
};
await closeAll();
const r = { errors };
// 少し離れた所に営業所を 1 つだけ開く
r.company = await g(async () => {
  const E = await import("/src/shared/economy.ts");
  const gm = window.__dev.game;
  const m = gm.market;
  const s = m.state;
  const today = gm.worldToday();
  const p = gm.ride.pose();
  const d = (x) => (x.x - p.x) ** 2 + (x.z - p.z) ** 2;
  const at = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, s, x.name, null) && d(x) > 600 * 600).sort((a, b) => d(a) - d(b))[0];
  const c = E.openCompany(m.arena, s, today, at.name, E.nameChoices(s, today)[0], 5_000_000);
  s.player.company = c.id;
  m.touch(today);
  return { depots: gm.market.myDepots().map((x) => x.name), at: at.name };
});
// 注文を 1 つ受ける
r.took = await g(async () => {
  const gm = window.__dev.game;
  for (let i = 0; i < 60 && !gm.deliveries.length; i++) {
    for (const it of gm.feed.open()) if (!gm.deliveries.length) gm.acceptFromPhone(it.order.no);
    await new Promise((res) => setTimeout(res, 500));
  }
  return gm.deliveries.length;
});
await closeAll();
const pos = () => g(() => { const p = window.__dev.game.ride.pose(); return { x: Math.round(p.x), z: Math.round(p.z) }; });
const press = async () => {
  await g(() => window.__dev.game.toggleMap());
  await page.waitForTimeout(1200);
  await g(() => [...document.querySelectorAll(".map-bar .btn")].find((b) => b.textContent === "拠点へ")?.click());
  await page.waitForTimeout(400);
  return { open: await g(() => window.__dev.game.mapOverlay.isOpen), info: await g(() => document.querySelector(".map-info")?.textContent ?? null) };
};

// 1. 受け取った形
await g(() => (window.__dev.game.deliveries[0].phase = "dropoff"));
r.pos0 = await pos();
r.holding = await press();
await page.screenshot({ path: `${out}/1-holding.png` });
r.pos1 = await pos();
if (r.holding.open) await g(() => window.__dev.game.mapOverlay.close());
await page.waitForTimeout(300);

// 2. 受け取る前の形
await g(() => (window.__dev.game.deliveries[0].phase = "pickup"));
r.free = await press();
await page.waitForTimeout(1500);
r.pos2 = await pos();
r.flash = await g(() => document.querySelector(".flash")?.textContent ?? null);
await page.screenshot({ path: `${out}/2-free.png` });

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
