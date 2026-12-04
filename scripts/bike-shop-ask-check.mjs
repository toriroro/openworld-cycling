// 地図で自転車店を押すと前まで行って止まり、「店に入る」かを聞く確かめ（2026-12-04 のユーザーの指定）。
// 横 874×342＋左右 61px で、島のはじめの所（自転車店）から道へ出て、いちばん近い自転車店（はじめの店でもよい）から 60m 以上離れてから:
//   1. 地図を開いて自転車店を押す（地図の onTap を直に呼ぶ）→ 着いて止まり、入るかを聞く札（「店に入る」だけ）が出て、店先の視点（shopOut）に替わらないか（撮る）
//   2. 「店に入る」を押すと、品書きの札（リアキャリア・整備、「配達に戻る」）と店先の視点に替わるか（撮る）
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/bike-shop-ask-check.mjs。結果は artifacts/bike-shop-ask。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/bike-shop-ask";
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
await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
// 段の説明・出前アプリを選ぶ札・はじめの案内を閉じる
const closeAll = async () => {
  for (let i = 0; i < 30 && (await g(() => !!document.querySelector(".stage-guide"))); i++) {
    await g(() => [...document.querySelectorAll(".stage-guide button")].filter((b) => b.getClientRects().length).at(-1)?.click());
    await page.waitForTimeout(150);
  }
  await g(() => document.querySelector(".join-card .join-choice")?.click());
  for (let i = 0; i < 4; i++) await g(() => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.getClientRects().length)?.click());
};
await closeAll();
const r = { errors };
const shops = () =>
  g(() => {
    const gm = window.__dev.game;
    const p = gm.ride.pose();
    return gm
      .restsForMap()
      .filter((s) => s.kind === "bike" && gm.roads.net.roads.has(s.road))
      .map((s) => ({ id: s.id, x: s.x, z: s.z, d: Math.round(Math.hypot(s.roadX - p.x, s.roadZ - p.z)) }))
      .sort((a, b) => a.d - b.d);
  });
// 60m 以上離れるまで「ふつう」で走る
await g(() => window.__dev.game.setPace(2));
const t0 = Date.now();
while (Date.now() - t0 < 60000 && ((await shops())[0]?.d ?? 0) < 60) {
  await closeAll();
  await page.waitForTimeout(500);
}
const target = (await shops())[0];
r.target = target;
// 地図を開いて自転車店を押す
r.tapped = await g((t) => {
  const gm = window.__dev.game;
  gm.toggleMap();
  const mo = gm.mapOverlay;
  const tap = mo.map?.opts?.game?.onTap;
  if (!tap) return { error: "no onTap" };
  tap(t.x, t.z);
  if (mo.isOpen) mo.close();
  return { goal: gm.restGoal?.id ?? null, enter: gm.restGoalEnter, note: gm.mapNote?.text ?? null };
}, target);
const state = () =>
  g(() => {
    const gm = window.__dev.game;
    const card = document.querySelector(".rest-card");
    return {
      goal: gm.restGoal?.id ?? null,
      speed: +gm.ride.speed.toFixed(1),
      shopOut: gm.shopOut?.phase ?? null,
      card:
        card && !card.classList.contains("hidden")
          ? { title: card.querySelector(".offer-title")?.textContent, items: [...card.querySelectorAll(".rest-item .rest-name")].map((e) => e.textContent), close: card.querySelector(".delivery-buttons .btn")?.textContent }
          : null,
    };
  });
const t1 = Date.now();
let s;
while (Date.now() - t1 < 120000) {
  s = await state();
  if (s.card) break;
  await closeAll();
  await page.waitForTimeout(500);
}
r.seconds = Math.round((Date.now() - t1) / 1000);
await page.waitForTimeout(800);
r.arrived = await state();
await page.screenshot({ path: `${out}/1-ask.png` });
// 「店に入る」
await g(() => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.textContent.includes("店に入る"))?.click());
await page.waitForTimeout(1500);
r.entered = await state();
await page.screenshot({ path: `${out}/2-entered.png` });
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
