// はじめの 1 時間の地区と、2 件以上・車の注文の確認（配達の草案 36.7・36.8。縦 402×680 タッチ）:
// はじめは大通だけ・配達アプリの帯「次の地区まで」、1 件届けると「地区を開ける」、帯を押すと寄る所へ経路、寄ると開く（手当・カットイン）、
// 地図の灰色の地区、注文が開いた地区の中だけ、車の注文（「車」の札・自転車では受けられない）、2 件目の「同じ方面」。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/ux38-check.mjs。結果は artifacts/ux38。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/ux38";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
const snap = (name) => page.screenshot({ path: `${out}/${name}.png` });
const result = { errors };
const tip = () => g(() => (document.querySelector(".phone-tip:not(.hidden)")?.textContent ?? null));
// 一覧の注文の受け取り・届け先の地区
const feedAreas = () =>
  g(async () => {
    const A = await import("/src/shared/areas.ts");
    const gm = window.__dev.game;
    const of = (pl) => {
      const p = gm.addresses.at(pl.x, pl.z);
      return p ? A.areaOf(p) : "?";
    };
    return gm.feed.items.map((i) => `${of(i.order.pickup)}→${of(i.order.dropoff)}${i.order.car ? "(車)" : ""}`);
  });

await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await g(() => {
  const gm = window.__dev.game;
  gm.timeScale = 6;
  gm.phone.setOpen(true, false);
});
await page.waitForTimeout(6000);
result.start = { areas: await g(() => [...window.__dev.game.areas]), tip: await tip(), feed: await feedAreas(), first: await g(() => window.__dev.game.feed.items.map((i) => Math.round(i.order.approach) + "/" + Math.round(i.order.distance))) };
await snap("1-start");

// 地図: 開いていない地区が灰色
await g(() => window.__dev.game.toggleMap());
await page.waitForTimeout(2500);
await snap("2-map-start");
await g(() => window.__dev.game.toggleMap());
await page.waitForTimeout(500);

// 1 件届けたことにする → 開けられる
await g(() => (window.__dev.game.delivered = 1));
await page.waitForTimeout(800);
result.openable = await tip();
await snap("3-openable");
// 帯を押すと、近い寄る所へ経路を引く
await page.locator(".phone-tip").click();
await page.waitForTimeout(500);
const goal = await g(() => {
  const gm = window.__dev.game;
  return { goal: gm.ride.goal, landmark: gm.goalLandmark?.name ?? null, note: gm.mapNote?.text ?? null };
});
result.routed = goal;
// 経路どおりに走って、寄る所で止まる（時計 6 倍）
const money0 = await g(() => window.__dev.game.money);
const t0 = await g(() => window.__dev.game.ride.time);
const opened = await page.waitForFunction(() => window.__dev.game.areas.size > 1, null, { timeout: 240000, polling: 250 }).then(() => true).catch(() => false);
result.rideSec = Math.round((await g(() => window.__dev.game.ride.time)) - t0);
await page.waitForTimeout(200);
result.visit = { opened, areas: await g(() => [...window.__dev.game.areas]), bonus: (await g(() => window.__dev.game.money)) - money0, cutin: await g(() => `${document.querySelector(".cutin-main")?.textContent} / ${document.querySelector(".cutin-sub")?.textContent}`), stop: await g(() => window.__dev.game.stop?.landmark?.name ?? window.__dev.game.stop?.cafe?.poi?.name ?? null) };
await snap("4-opened");
await g(() => window.__dev.game.stop && window.__dev.game.depart());
result.afterTip = await tip();

// 届けた件数を 10 件にして、車の注文が混ざるのを待つ（自転車では受けられない）
await g(() => {
  const gm = window.__dev.game;
  gm.delivered = 10;
  gm.feed.items = [];
  gm.feed.nextAt = 0;
});
const carOffer = await page.waitForFunction(() => window.__dev.game.feed.items.some((i) => i.order.car), null, { timeout: 90000, polling: 500 }).then(() => true).catch(() => false);
result.car = {
  seen: carOffer,
  feed: await feedAreas(),
  rows: await g(() => [...document.querySelectorAll(".phone-item")].filter((r) => r.querySelector(".car-only")).map((r) => `${r.querySelector(".phone-reward").textContent} ${r.querySelector(".phone-why")?.textContent ?? ""} ${r.querySelector(".phone-ok").disabled ? "（押せない）" : ""}`)),
};
await snap("5-car-order");

// 2 件目: リアキャリアにして 1 件受け、一覧の「同じ方面」と、2 件目の期限の足し
await page.waitForFunction(() => window.__dev.game.feed.items.filter((i) => !i.order.car).length >= 1, null, { timeout: 90000, polling: 500 });
await g(() => {
  const gm = window.__dev.game;
  gm.gear = "carrier";
  const o = gm.feed.items.find((i) => !i.order.car)?.order;
  if (o) gm.acceptFromPhone(o.no);
});
await page.waitForFunction(() => window.__dev.game.feed.items.filter((i) => !i.order.car).length >= 3, null, { timeout: 120000, polling: 500 }).catch(() => {});
result.second = await g(() => {
  const gm = window.__dev.game;
  const held = gm.deliveries.length;
  const rows = [...document.querySelectorAll(".phone-item")].map((r) => !r.querySelector(".same-way").classList.contains("hidden"));
  const o = gm.feed.items.find((i) => !i.order.car)?.order;
  if (!o) return { held, rows };
  const before = o.limit;
  gm.acceptFromPhone(o.no);
  const d = gm.deliveries[gm.deliveries.length - 1];
  return { held, rows, sameWay: rows.filter(Boolean).length, limitBefore: before, limitAfter: d.order.limit, cutin: document.querySelector(".cutin-sub")?.textContent };
});
await snap("6-second-order");
await g(() => window.__dev.game.toggleMap());
await page.waitForTimeout(2500);
await snap("7-map-opened");
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
