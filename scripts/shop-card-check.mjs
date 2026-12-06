// 店の札と店の中の確かめ（2026-12-06 のユーザーの報告: 自転車店の中で走る時の部品が札と重なる、自転車の展示を見られない）。
// 横 874×342＋左右 61px、タッチの端末として:
//   A. 自転車店: 入った所（走る時の部品が隠れているか、札が画面の高さに収まるか）→ 札を下へ送って「自転車を買う・乗り換える」を指で押す
//      （並んだ自転車へ寄る）→ 整備に戻る → 「手を入れる」→ 配達に戻る（外へ出ると部品が戻るか）
//   B. 整備工場（自転車で行く）: 入った所 → 中古車の頁 → 閉じる
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/shop-card-check.mjs。結果は artifacts/shop-card。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/shop-card";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const errors = [];
const r = { errors };

const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
await page.routeWebSocket(/.*/, () => {});
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
const g = (fn, arg) => page.evaluate(fn, arg);
async function closeGuides() {
  for (let i = 0; i < 30 && (await g(() => !!document.querySelector(".stage-guide"))); i++) {
    await g(() => [...document.querySelectorAll(".stage-guide button")].filter((b) => b.getClientRects().length).at(-1)?.click());
    await page.waitForTimeout(150);
  }
  await g(() => document.querySelector(".join-card .join-choice")?.click());
  for (let i = 0; i < 4; i++) await g(() => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.getClientRects().length)?.click());
}
const visible = (sel) => g((s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden"), sel);
const look = async () => ({
  inShop: await g(() => window.__dev.game.shopWas),
  spot: await g(() => window.__dev.game.shopRoom?.focused ?? null),
  hud: { pace: await visible(".pace-bar"), branch: await visible(".branch"), touch: await visible(".touch-btn"), minimap: await visible(".minimap-wrap") },
  card: await g(() => {
    const c = document.querySelector(".rest-card");
    const b = c.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), inScreen: b.bottom <= innerHeight + 0.5, scrollH: c.scrollHeight, clientH: c.clientHeight, scrollTop: Math.round(c.scrollTop), items: [...c.querySelectorAll(".rest-name")].map((e) => e.textContent) };
  }),
});
const shot = async (name, wait = 1500) => {
  await page.waitForTimeout(wait);
  await page.waitForFunction(() => !window.__dev.game.shopRoom || !window.__dev.game.shopWas || window.__dev.game.shopRoom.arrived, null, { timeout: 15000, polling: 200 }).catch(() => {});
  await page.screenshot({ path: `${out}/${name}.png` });
  return look();
};
// 指で札を送るのは、ヘッドレスの Chrome では起きない（素の頁で overflow の箱を Input.synthesizeScrollGesture で引いても動かなかった。2026-12-06）。
// ここでは札を中で送って（scrollIntoView）、見えた項目を指で押す。指で送れるかは iPhone で確かめる
// 見えている項目を指で押す（JS の click ではなく、画面のその位置を押す。はみ出して押せないなら失敗する）
async function tapItem(name) {
  const loc = page.locator(".rest-card .rest-item", { has: page.locator(".rest-name", { hasText: name }) }).first();
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const b = await loc.boundingBox();
  if (!b || b.y + b.height / 2 > 342 || b.y < 0) return { tapped: false, box: b };
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  return { tapped: true };
}

// A. 自転車店（島のはじめの所は自転車店の前）
await page.waitForFunction(() => window.__dev.game.shopWas === "bike", null, { timeout: 30000, polling: 200 }).catch(() => {});
await closeGuides();
await g(() => (window.__dev.game.wallet = 400_000));
r.a1 = await shot("a1-bike-enter", 2500);
r.a2 = { tap: await tapItem("自転車を買う・乗り換える") };
r.a3 = await shot("a3-bikes");
r.a3.tapBack = await tapItem("整備・リアキャリアに戻る");
await page.waitForTimeout(500);
r.a4tap = await tapItem("手を入れる（ヘルメット・ホイール）");
r.a4 = await shot("a4-parts");
await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
await page.waitForTimeout(2500);
r.a5 = await look();
await page.screenshot({ path: `${out}/a5-out.png` });

// B. 整備工場（自転車で）
const st = await g(() => {
  const gm = window.__dev.game;
  gm.restCard.hide();
  gm.leaveShop?.();
  const p = gm.ride.pose();
  const d = (s) => Math.hypot(s.roadX - p.x, s.roadZ - p.z);
  const s = gm.restsForMap().filter((s) => s.kind === "garage").sort((a, b) => d(a) - d(b))[0];
  if (s && d(s) > 40) gm.teleport(s.roadX, s.roadZ);
  return s?.id ?? null;
});
r.garage = st;
await page.waitForFunction(() => window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 120000, polling: 250 });
await page.waitForTimeout(1200);
await closeGuides();
await g((id) => {
  const gm = window.__dev.game;
  gm.restCard.hide();
  const s = gm.restsForMap().find((x) => x.id === id);
  if (s) gm.goToRest(s);
}, st);
await page.waitForFunction(() => window.__dev.game.restCard.stop?.kind === "garage" && window.__dev.game.shopWas === "garage", null, { timeout: 60000, polling: 200 }).catch(() => {});
r.b1 = await shot("b1-garage-enter", 2500);
r.b2tap = await tapItem("中古車を買う");
r.b2 = await shot("b2-cars");
await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
await page.waitForTimeout(1500);
r.b3 = await look();

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
