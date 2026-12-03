// 車の操作の画面（2026-12-03 のユーザーの指定）: ラジオは右下の角、分岐の案内と加減速の列、「休む」、3 本目の体力の棒。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。node scripts/car-hud-check.mjs。結果は artifacts/car-hud/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = "artifacts/car-hud";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=21&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
// 始めは自転車店から出てくる所なので、出終わってから車に乗る
await p.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000 }).catch(() => {});
await p.evaluate(() => {
  const gm = window.__dev.game;
  gm.coach?.setOff(true);
  gm.ownCar = true;
  gm.ownDrive = true;
});
await p.waitForTimeout(1500);
await p.evaluate(() => {
  window.__dev.game.phone.setOpen(false, false);
  window.__dev.game.radioApp.set("trivia");
  window.__dev.game.setPace(4);
});
await p.waitForFunction(() => { const e = document.querySelector(".branch"); return e && !e.classList.contains("hidden") && e.querySelector(".choice"); }, null, { timeout: 120000 }).catch(() => {});
await p.waitForTimeout(500);
await p.screenshot({ path: `${out}/1-car.png` });
const why = await p.evaluate(() => { const g = window.__dev.game; return { speed: g.ride?.speed, pace: g.manual?.pace, shopOut: g.shopOut, restAction: !!g.restAction, shops: g.feat?.shops, watching: g.watching, mode: g.mode, driving: g.driving, stop: !!g.stop, paused: g.paused }; });
console.log(JSON.stringify(why));
const e0 = await p.evaluate(() => window.__dev.game.stamina.energyShare);
await p.waitForTimeout(10000);
const e1 = await p.evaluate(() => window.__dev.game.stamina.energyShare);
const rect = (s) => p.evaluate((q) => { const e = document.querySelector(q)?.getBoundingClientRect(); return e && e.width ? [e.left, e.top, e.right, e.bottom].map(Math.round) : null; }, s);
const boxes = { radio: await rect(".car-radio"), pace: await rect(".pace-bar"), branch: await rect(".branch"), rest: await rect(".rest-btn"), energyGauge: await p.evaluate(() => document.querySelector(".gauge-care:not(.hidden)")?.textContent ?? null) };
console.log(JSON.stringify({ boxes, energyDrop10s: +(e0 - e1).toFixed(5), errors }));
await b.close();
