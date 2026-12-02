// はじめの案内の確認（配達の草案 38.3。縦 402×680 タッチと横 874×342）:
// 始めた時にペースのボタンが光って吹き出し → 押すと閉じる → 注文の札 → 受けると円の手前で受け渡しの案内 → 地区の帯 →
// リアキャリアが買える時はメニューのボタン、メニューを開くと「装備」のボタンへ移る。設定の「はじめの案内」。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/ux40-check.mjs。結果は artifacts/ux40。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/ux40";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = {};

async function run(name, viewport) {
  const page = await (await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const g = (fn, arg) => page.evaluate(fn, arg);
  const snap = (n) => page.screenshot({ path: `${out}/${name}-${n}.png` });
  const r = { errors, steps: [] };
  // 今出している案内と、吹き出し・輪が画面に収まっているか、輪が光らせる所を囲んでいるか
  const state = () =>
    g(() => {
      const gm = window.__dev.game;
      const b = document.querySelector(".coach-bubble:not(.hidden)")?.getBoundingClientRect();
      const ring = document.querySelector(".coach-ring:not(.hidden)")?.getBoundingClientRect();
      const inView = (x) => !!x && x.left >= 0 && x.top >= 0 && x.right <= innerWidth && x.bottom <= innerHeight;
      return {
        id: gm.coach.showing,
        text: document.querySelector(".coach-text")?.textContent ?? null,
        bubbleInView: inView(b),
        ringInView: inView(ring),
        overlap: !!(b && ring && b.left < ring.right && ring.left < b.right && b.top < ring.bottom && ring.top < b.bottom),
      };
    });
  const waitFor = (id, ms = 60000) =>
    page
      .waitForFunction((x) => window.__dev.game.coach?.showing === x, id, { timeout: ms, polling: 200 })
      .then(() => true)
      .catch(() => false);
  const record = async (n) => {
    const s = await state();
    r.steps.push({ step: n, ...s });
    await snap(n);
  };

  await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
  await g(() => window.__dev.game.phone.setOpen(true, false));

  // 1. ペース
  r.paceShown = await waitFor("pace", 15000);
  await record("1-pace");
  await page.locator(".pace-btn").nth(2).click();
  await page.waitForTimeout(400);
  r.paceClosed = (await state()).id !== "pace";

  // 2. 注文の札（注文が来るまで待つ）
  await g(() => (window.__dev.game.timeScale = 6));
  r.orderShown = await waitFor("order");
  await record("2-order");
  if (name === "landscape") {
    await browser.contexts().at(-1).close();
    return r;
  }
  await g(() => {
    const gm = window.__dev.game;
    gm.phone.onAccept(gm.feed.items[0].order.no);
  });
  await page.waitForTimeout(400);
  r.orderClosed = (await state()).id !== "order";

  // 3. 受け渡しの円（受け取りの円の 150m 手前）
  r.handoffShown = await waitFor("handoff", 180000);
  await record("3-handoff");
  r.handoffClosed = await page
    .waitForFunction(() => window.__dev.game.coach.showing !== "handoff", null, { timeout: 180000, polling: 200 })
    .then(() => true)
    .catch(() => false);

  // 4. 地区の帯（1 件届けたことにする）
  await g(() => (window.__dev.game.delivered = Math.max(1, window.__dev.game.delivered)));
  r.areaShown = await waitFor("area", 20000);
  await record("4-area");
  r.tipAtArea = await g(() => document.querySelector(".phone-tip")?.className + " " + document.querySelector(".phone-tip")?.textContent);
  if (r.areaShown) await page.locator(".coach-ok").click();
  await page.waitForTimeout(300);

  // 5. リアキャリア: メニューのボタン → メニューを開くと「装備」
  await g(() => {
    const gm = window.__dev.game;
    gm.wallet = 9000;
    gm.money = 9000;
  });
  r.carrierShown = await waitFor("carrier", 20000);
  await record("5-carrier-menu");
  await page.locator(".menu-btn").click();
  await page.waitForTimeout(500);
  r.carrierInMenu = await g(() => {
    const ring = document.querySelector(".coach-ring")?.getBoundingClientRect();
    const btn = [...document.querySelectorAll(".menu button")].find((b) => b.textContent === "装備")?.getBoundingClientRect();
    return !!(ring && btn && Math.abs(ring.left + 4 - btn.left) < 2 && Math.abs(ring.top + 4 - btn.top) < 2);
  });
  r.guideSelect = await g(() => [...document.querySelectorAll(".menu .menu-row")].some((row) => row.textContent.includes("はじめの案内")));
  await record("6-carrier-gear");
  await page.locator(".menu button", { hasText: /^装備$/ }).click();
  await page.waitForTimeout(500);
  r.carrierClosed = (await state()).id !== "carrier";
  r.saved = await g(() => localStorage.getItem("guide") ?? Object.keys(localStorage).filter((k) => k.includes("guide")).map((k) => localStorage.getItem(k)).join(" "));
  await browser.contexts().at(-1).close();
  return r;
}

result.portrait = await run("portrait", { width: 402, height: 680 });
result.landscape = await run("landscape", { width: 874, height: 342 });
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
