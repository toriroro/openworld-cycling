// 小地図とスマホを動かせることの案内（はじめの案内 move-minimap・move-phone。2026-12-05 のユーザーの指定）が出て、動かすと閉じるか。
// 開発サーバー（MAP_BASE、既定 5180）。横 874×342＋左右 61px。結果は artifacts/hud-dock/move-guide-*.png
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = "artifacts/hud-dock";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 2000 }).catch(() => {});
// ほかの案内は済んだことにして、2 件届けた後にする
await p.evaluate(() => {
  const c = window.__dev.game.coach;
  for (const id of ["pace", "order", "handoff", "radio", "turf-orders", "legs", "energy", "area", "branch", "carrier-shop", "car", "open"]) c.seen.add(id);
  window.__dev.game.delivered = 2;
});
const shown = async () => p.evaluate(() => window.__dev.game.coach.current?.() ?? window.__dev.game.coach.showingId ?? null);
await p.waitForSelector(".coach-text", { timeout: 20000 }).catch(() => {});
await p.waitForTimeout(800);
const r = { errors };
r.first = await p.evaluate(() => document.querySelector(".coach-text")?.innerText ?? null);
await p.screenshot({ path: `${out}/move-guide-1.png` });
// 小地図を引いて動かす
const m = await p.evaluate(() => { const e = document.querySelector(".minimap-wrap").getBoundingClientRect(); return [e.left + e.width / 2, e.top + e.height / 2]; });
await p.mouse.move(m[0], m[1]);
await p.mouse.down();
await p.mouse.move(m[0] - 120, m[1] - 40, { steps: 8 });
await p.mouse.up();
await p.waitForTimeout(1500);
await p.evaluate(() => (window.__dev.game.delivered = 3));
await p.waitForTimeout(2500);
r.second = await p.evaluate(() => document.querySelector(".coach-text")?.innerText ?? null);
await p.screenshot({ path: `${out}/move-guide-2.png` });
console.log(JSON.stringify(r));
await b.close();
