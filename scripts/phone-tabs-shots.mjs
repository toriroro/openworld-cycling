// 配達アプリの画面の見本（2026-12-02）: 注文の一覧・カードを開いた所・配達中・記録・ホーム画面・畳んだ所を、横 874×342＋左右 61px で撮る。
// 全体の写真と、スマホの所だけを切り出した写真を残す。
// MAP_BASE=http://localhost:5183 OUT=artifacts/ride-ui/phone-tabs node scripts/phone-tabs-shots.mjs
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5183";
const out = process.env.OUT ?? "artifacts/ride-ui/phone-tabs";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
await p.goto(`${base}/?fresh=1&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.evaluate(() => window.__dev.game.coach?.setOff(true));
await p.evaluate(() => window.__dev.game.setPace(2));
await p.evaluate(() => window.__dev.game.phone.setOpen(true, false));
// 注文が 3 件ほど届くまで走る
await p.waitForFunction(() => document.querySelectorAll(".phone-list:not(.phone-pane) .phone-item:not(.gone)").length >= 3, null, { timeout: 120000 }).catch(() => {});
await p.waitForTimeout(700);
const shot = async (name) => {
  await p.screenshot({ path: `${out}/${name}.png` });
  const r = await p.evaluate(() => { const e = document.querySelector(".phone").getBoundingClientRect(); return { x: e.left, y: e.top, width: e.width, height: e.height }; });
  await p.screenshot({ path: `${out}/${name}-zoom.png`, clip: { x: r.x - 6, y: r.y - 6, width: r.width + 12, height: r.height + 12 } });
};
await shot("1-orders");
// カードを押して開く（「受ける」が出る）
await p.evaluate(() => document.querySelector(".phone-list:not(.phone-pane) .phone-item:not(.gone):not(.here)")?.click());
await p.waitForTimeout(400);
await shot("2-orders-open");
// 選んだ注文の受け取り・届け先が小地図に出ている所（小地図の所を切り出す）と、地図を開いた所
const mm = await p.evaluate(() => { const e = document.querySelector(".minimap-wrap").getBoundingClientRect(); return { x: e.left - 8, y: e.top - 8, width: e.width + 16, height: e.height + 16 }; });
await p.screenshot({ path: `${out}/2-orders-open-minimap.png`, clip: mm });
await p.evaluate(() => document.querySelector(".minimap").click());
await p.waitForTimeout(2500);
await p.screenshot({ path: `${out}/2-orders-open-map.png` });
await p.evaluate(() => window.__dev.game.mapOverlay.close());
await p.waitForTimeout(500);
// 受けて、配達中のタブ
await p.evaluate(() => document.querySelector(".phone-item.open .phone-ok")?.click());
await p.waitForTimeout(500);
await p.evaluate(() => window.__dev.game.phone.setTab("active"));
await p.waitForTimeout(1200);
await shot("3-active");
await p.evaluate(() => window.__dev.game.phone.setTab("record"));
await p.waitForTimeout(1200);
await shot("4-record");
await p.evaluate(() => window.__dev.game.phone.setTab("orders"));
await p.evaluate(() => window.__dev.game.phone.showHome(true));
await p.waitForTimeout(500);
await shot("5-home");
await p.evaluate(() => { window.__dev.game.phone.setApp("delivery"); window.__dev.game.phone.setOpen(false, false); });
await p.waitForTimeout(500);
await shot("6-folded");
await b.close();
