// 地図の「行き先を足す」で押した所に旗が立つかの確かめ（2026-12-05 のユーザーの報告「でたらめの場所にピンが刺さる」）。
// 横 874×342＋左右 61px、指で押す（touchscreen.tap）。注文を 3 つ持てる形にし、地図を動かしては閉じるのを 3 回してから開き直し、
// 地図の何も無い所・届け先の印を押して、1 回押すごとに 1 か所だけ足され、旗の画面の位置が押した所と合うかを比べる。
// 前は閉じた地図の受け手が残り、1 回押すと開いた回数だけ古い地図の位置で足されていた。結果は artifacts/waypoint-tap。
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/waypoint-tap-check.mjs

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/waypoint-tap";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 3, hasTouch: true, isMobile: false })).newPage();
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
const r = { errors, steps: [] };
// 注文を受ける（配達アプリの品を受ける。受けられるだけ）
r.took = await g(async () => {
  const gm = window.__dev.game;
  gm.carry = () => 3;
  for (let i = 0; i < 60 && gm.deliveries.length < 3; i++) {
    for (const it of gm.feed.open()) if (gm.deliveries.length < 3) gm.acceptFromPhone(it.order.no);
    await new Promise((res) => setTimeout(res, 500));
  }
  return gm.deliveries.length;
});
await closeAll();
// 地図を開いて動かして閉じる、を 3 回
for (const [dx, dz] of [
  [600, 300],
  [-500, 400],
  [300, -700],
]) {
  await g(() => window.__dev.game.toggleMap());
  await page.waitForTimeout(600);
  await g(([dx, dz]) => {
    const m = window.__dev.game.mapOverlay.map;
    m.cx += dx;
    m.cz += dz;
    m.mpp *= 0.6;
  }, [dx, dz]);
  await page.waitForTimeout(400);
  await g(() => window.__dev.game.mapOverlay.close());
  await page.waitForTimeout(300);
}
await g(() => window.__dev.game.toggleMap());
await page.waitForTimeout(1500);
await closeAll();
const screenOf = () =>
  g(() => {
    const gm = window.__dev.game;
    const m = gm.mapOverlay.map;
    const rc = document.querySelector(".map-canvas").getBoundingClientRect();
    const cssW = m.canvas.width / m.dpr;
    const cssH = m.canvas.height / m.dpr;
    const s = (p) => ({ x: Math.round(rc.left + (p.x - m.cx) / m.mpp + cssW / 2), y: Math.round(rc.top + (p.z - m.cz) / m.mpp + cssH / 2) });
    return { now: gm.wpNow ? s(gm.wpNow) : null, rest: gm.waypoints.map(s), goal: gm.ride.goal ? s(gm.ride.goal) : null, rect: { l: rc.left, t: rc.top, w: rc.width, h: rc.height, cssW, cssH }, marks: gm.mapOverlay.map.markHits.map((h) => ({ id: h.id, x: Math.round(rc.left + (h.x0 + h.x1) / 2), y: Math.round(rc.top + (h.y0 + h.y1) / 2) })) };
  });
r.before = await screenOf();
await page.screenshot({ path: `${out}/0-map.png` });
await page.locator(".map-bar .btn", { hasText: "行き先を足す" }).tap();
await page.waitForTimeout(300);
const taps = [
  [300, 120],
  [520, 230],
  [650, 110],
];
for (const [x, y] of taps) {
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(500);
  const s = await screenOf();
  r.steps.push({ tap: [x, y], count: 1 + s.rest.length, last: s.rest.at(-1) ?? s.now, note: await g(() => document.querySelector(".map-info")?.textContent) });
}
// 届け先の印を押す
const mk = r.before.marks[0];
if (mk) {
  await page.touchscreen.tap(mk.x, mk.y);
  await page.waitForTimeout(500);
  const s = await screenOf();
  r.steps.push({ tapMark: mk, count: 1 + s.rest.length, last: s.rest.at(-1) ?? s.now });
  // 同じ印をもう一度押しても足さない
  await page.touchscreen.tap(mk.x, mk.y);
  await page.waitForTimeout(500);
  const s2 = await screenOf();
  r.steps.push({ tapMarkAgain: mk, count: 1 + s2.rest.length, note: await g(() => document.querySelector(".map-info")?.textContent) });
}
r.after = await screenOf();
await page.screenshot({ path: `${out}/1-added.png` });
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
