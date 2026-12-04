// 自転車店で自転車と手を入れる物を買う確かめ（自転車・車を店で買う草案 S1、2026-12-04）。
// 横 874×342＋左右 61px で、島のはじめの所（自転車店の札が出ている）から:
//   1. 札に「自転車を買う・乗り換える」「手を入れる」が出るか。自転車の頁（撮る）
//   2. （初めに所持金を 40 万円にして）電動を買う → 乗っている自転車・重さ・CdA が変わるか（店先の自転車を撮る）
//   3. 手を入れる頁でエアロホイールとエアロヘルメットを買う（撮る）
//   4. 装いの画面で、フレーム・リム・ヘルメットが字（自転車店で買う）になっているか
//   5. 「配達に戻る」で道へ出て、走る所を撮る。読み直して（fresh なし）買った物が残るか
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/bike-garage-check.mjs。結果は artifacts/bike-garage。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/bike-garage";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
const ready = async () => {
  await page.addStyleTag({ content: ":root{--safe-l:61px;--safe-r:61px}" });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(1500);
};
const closeAll = async () => {
  for (let i = 0; i < 30 && (await g(() => !!document.querySelector(".stage-guide"))); i++) {
    await g(() => [...document.querySelectorAll(".stage-guide button")].filter((b) => b.getClientRects().length).at(-1)?.click());
    await page.waitForTimeout(150);
  }
  await g(() => document.querySelector(".join-card .join-choice")?.click());
  for (let i = 0; i < 4; i++) await g(() => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.getClientRects().length)?.click());
};
const card = () =>
  g(() => {
    const c = document.querySelector(".rest-card");
    const gm = window.__dev.game;
    return {
      open: !!c && !c.classList.contains("hidden"),
      rows: [...(c?.querySelectorAll(".rest-rows dt") ?? [])].map((dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`),
      items: [...(c?.querySelectorAll(".rest-item") ?? [])].map((b) => [b.querySelector(".rest-name")?.textContent, b.querySelector(".rest-price")?.textContent, b.querySelector(".rest-why")?.textContent ?? ""].join(" | ")),
      note: c?.querySelector(".rest-note")?.textContent ?? "",
      money: Math.round(gm.money),
      garage: gm.garage,
      mass: gm.ride?.bike.mass,
      cda: gm.ride?.bike.cda,
      shopOut: gm.shopOut?.phase ?? null,
    };
  });
const press = (text) => g((t) => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.querySelector(".rest-name")?.textContent === t)?.click(), text);

await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await ready();
await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
await closeAll();
const r = { errors };
r.service = await card();
await g(() => (window.__dev.game.wallet = 400_000));
await press("自転車を買う・乗り換える");
await page.waitForTimeout(300);
r.bikesPage = await card();
await page.screenshot({ path: `${out}/1-bikes.png` });
await press("電動アシスト自転車");
await page.waitForTimeout(1200);
r.boughtEbike = await card();
await page.screenshot({ path: `${out}/2-ebike.png` });
await press("整備・リアキャリアに戻る");
await page.waitForTimeout(200);
await press("手を入れる（ヘルメット・ホイール）");
await page.waitForTimeout(200);
await press("エアロホイール");
await page.waitForTimeout(200);
await press("エアロヘルメット");
await page.waitForTimeout(1000);
r.parts = await card();
await page.screenshot({ path: `${out}/3-parts.png` });
// 装いの画面
r.outfit = await g(() => {
  const gm = window.__dev.game;
  gm.outfitPanel.open(gm.outfit);
  const locked = [...document.querySelectorAll(".outfit-panel .of-locked")].map((e) => e.textContent);
  gm.outfitPanel.close();
  return locked;
});
// 道へ出て走る
await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
await closeAll();
await g(() => window.__dev.game.setPace(2));
await page.waitForTimeout(6000);
await closeAll();
r.riding = await g(() => ({ speedKmh: Math.round(window.__dev.game.ride.speed * 3.6), cda: window.__dev.game.ride.bike.cda, mass: window.__dev.game.ride.bike.mass }));
await page.screenshot({ path: `${out}/4-riding.png` });
await g(() => window.__dev.game.save());
await page.waitForTimeout(800);
// 読み直す
await page.goto(`${base}/?unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await ready();
r.reloaded = await g(() => ({ garage: window.__dev.game.garage, cda: window.__dev.game.ride.bike.cda, mass: window.__dev.game.ride.bike.mass }));
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
