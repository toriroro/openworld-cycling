// 走る画面の見直し（2026-12-02 ユーザーの指定）: 分岐の案内・届けた結果・開いた配達アプリと小地図を、横 874×342＋左右 61px で撮る。
// MAP_BASE=http://localhost:5183 OUT=artifacts/ride-ui/brush-after node scripts/ride-hud-brush-shots.mjs
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5183";
const out = process.env.OUT ?? "artifacts/ride-ui/brush-after";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const vp = { width: 874, height: 342 };
const safe = 61;
const p = await (await b.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: `:root{--safe-l:${safe}px !important;--safe-r:${safe}px !important}` });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.evaluate(() => window.__dev.game.coach?.setOff(true));
await p.evaluate(() => window.__dev.game.setPace(2));
await p.waitForFunction(() => document.querySelector(".phone-head")?.getBoundingClientRect().width > 0, null, { timeout: 60000 });
// 1. 畳んだ配達アプリで、分岐の案内が出るまで走る
await p.evaluate(() => window.__dev.game.phone.setOpen(false, false));
await p.waitForFunction(() => { const e = document.querySelector(".branch"); return e && !e.classList.contains("hidden") && e.querySelector(".choice"); }, null, { timeout: 120000 });
await p.waitForTimeout(400);
await p.screenshot({ path: `${out}/1-branch.png` });
// 2. 配達アプリを開く（注文の一覧）
await p.evaluate(() => window.__dev.game.phone.setOpen(true, false));
await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/2-phone-open.png` });
// 3. ラジオのアプリ
await p.evaluate(() => window.__dev.game.phone.setApp("radio"));
await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/3-phone-radio.png` });
await p.evaluate(() => window.__dev.game.phone.setApp("delivery"));
// 4. 届けた結果（見本の値）
await p.evaluate(() => {
  const r = { order: { kind: "meal", source: "app", dropoff: { name: "南1条東3丁目" }, limit: 250, reward: 310 }, elapsed: 85, late: false, ridden: 400, reward: 310 };
  window.__dev.game.deliveryPanel.showResult(r, 2470, 3, 2, [["受け取った店", "定食 まんぷく亭（南3東3） 1 件目（3 件で常連）"]]);
});
await p.waitForTimeout(2500);
await p.screenshot({ path: `${out}/4-result.png` });
const boxes = await p.evaluate(() => Object.fromEntries([".branch", ".road-name", ".uturn", ".minimap-wrap", ".phone", ".phone-list", ".touch-btn.brake", ".touch-left", ".touch-right", ".pace-bar", ".delivery-panel"].map((s) => { const e = document.querySelector(s)?.getBoundingClientRect(); return [s, e ? [e.left, e.top, e.right, e.bottom].map(Math.round) : null]; })));
console.log(boxes);
await b.close();
