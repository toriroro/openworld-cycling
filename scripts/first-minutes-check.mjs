// はじめの 5 分（App Store の草案 3.2）: 保存の無い端末で、起動 → オープニング → ホーム → デリバリーライバルズ → 1 件目の注文 → 届ける、を実時間で測る。
// 目安【初期値】: 1 件目の注文まで 30 秒以内、1 件目を届けるまで 5 分以内。
// 時計は 1 倍のまま。人の手の代わりに: 注文が出たら 1 秒後に先頭の注文を受け、ペースは「ふつう」、行き先までの道は配達アプリの経路の案内。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。RUNS（既定 3）回、毎回新しい端末（保存なし）。横 874×342。
// node scripts/first-minutes-check.mjs。結果は artifacts/first-minutes/result.json。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const RUNS = Number(process.env.RUNS || 3);
const out = process.env.OUT || "artifacts/first-minutes";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { runs: [], errors: [] };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
const sec = (ms) => Math.round(ms / 100) / 10;

for (let run = 0; run < RUNS; run++) {
  const r = { run };
  result.runs.push(r);
  const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  // 開発サーバーの自動の読み込み直しをつながない（同じフォルダのほかの作業の書き換えで頁が戻らないように）
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => result.errors.push(`${run}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${run}: ${m.text()}`));
  const g = (fn, arg) => page.evaluate(fn, arg);

  const t0 = Date.now();
  await page.goto(`${base}/?title=1&time=11&weather=clear&touch=1`);
  await page.waitForSelector(".opening-status.ready", { timeout: 240000 });
  r.openingReady = sec(Date.now() - t0);
  await page.waitForTimeout(1000); // 人が絵を見て触れるまで
  await page.locator(".opening").click();
  await page.waitForSelector(".title-screen:not(.hidden)", { timeout: 30000 });
  r.homeShown = sec(Date.now() - t0);
  await page.waitForTimeout(1500); // ホームを読んで押すまで
  await page.locator(".home-mode-delivery").click();
  const label = await page.locator(".mode-detail .title-buttons .btn").first().innerText();
  r.homeButton = label;
  await page.locator(".mode-detail .title-buttons .btn").first().click();
  const tStart = Date.now();
  await page.waitForFunction(() => window.__dev?.game?.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
  r.rideReady = sec(Date.now() - t0);
  r.rideReadyFromHome = sec(Date.now() - tStart);
  const tRide = Date.now();

  // 説明役の吹き出しと、1 件目の注文が出るまで
  const bubbles = [];
  const seenBubble = new Set();
  const peekBubble = async () => {
    const txt = await g(() => [...document.querySelectorAll(".coach-bubble .coach-text")].filter((e) => e.offsetParent).map((e) => e.textContent?.trim()).filter(Boolean));
    for (const t of txt)
      if (!seenBubble.has(t)) {
        seenBubble.add(t);
        bubbles.push({ at: sec(Date.now() - tRide), text: t.slice(0, 80) });
      }
  };
  let order = null;
  while (Date.now() - tRide < 120_000) {
    await peekBubble();
    order = await g(() => {
      const o = window.__dev.game.feed?.items?.[0]?.order;
      return o ? { no: o.no, reward: o.reward, pickupM: Math.round(Math.hypot(o.pickup.x - window.__dev.game.ride.pose().x, o.pickup.z - window.__dev.game.ride.pose().z)), km: Math.round(o.distance / 100) / 10 } : null;
    });
    if (order) break;
    await page.waitForTimeout(250);
  }
  r.firstOrderShown = order ? sec(Date.now() - tRide) : null;
  r.firstOrder = order;
  if (!order) {
    await page.screenshot({ path: `${out}/run${run}-no-order.png` });
    r.bubbles = bubbles;
    save();
    await ctx.close();
    continue;
  }
  await page.waitForTimeout(1000); // 人が読んで押すまで
  await g((no) => {
    const gm = window.__dev.game;
    gm.acceptFromPhone(no);
    gm.deliveryGuide = "route";
    gm.setPace(2);
  }, order.no);
  r.accepted = sec(Date.now() - tRide);
  await page.screenshot({ path: `${out}/run${run}-accepted.png` });

  // 届けるまで（結果の画面・止まった画面は閉じて走り続ける）
  let picked = null;
  while (Date.now() - tRide < 600_000) {
    await peekBubble();
    const s = await g(() => {
      const gm = window.__dev.game;
      if (gm.stop) gm.depart();
      if (gm.manual?.pace === 0) gm.setPace(2);
      return { delivered: gm.delivered, phase: gm.deliveries[0]?.phase ?? null };
    });
    if (!picked && s.phase === "dropoff") picked = sec(Date.now() - tRide);
    if (s.delivered >= 1) break;
    await page.waitForTimeout(500);
  }
  r.pickedUp = picked;
  r.firstDelivered = (await g(() => window.__dev.game.delivered)) >= 1 ? sec(Date.now() - tRide) : null;
  r.firstDeliveredFromLaunch = r.firstDelivered === null ? null : Math.round((r.firstDelivered + r.rideReady) * 10) / 10;
  r.bubbles = bubbles;
  await page.screenshot({ path: `${out}/run${run}-delivered.png` });
  console.log(JSON.stringify({ run, openingReady: r.openingReady, rideReady: r.rideReady, firstOrderShown: r.firstOrderShown, firstDelivered: r.firstDelivered, order: r.firstOrder }));
  save();
  await ctx.close();
}
save();
console.log(`errors ${result.errors.length}`);
await browser.close();
