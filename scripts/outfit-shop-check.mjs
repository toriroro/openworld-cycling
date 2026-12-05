// 装いを分けた確かめ（2026-12-05 のユーザーの指定）。横 874×342＋左右 61px で、島のはじめの所（自転車店の中）から:
//   1. 自転車店の札に「色・見た目を変える」があり、押すと札が隠れて「自転車の見た目」の画面が出るか。フレームの色を選ぶと店の中の自転車の色が替わるか（撮る）。閉じると札へ戻るか
//   2. メニューの「装い」がライダーの行だけか（撮る）。設定に「交通量」の行が無く、交通は標準か
//   3. 車に乗ると、メニューから「装い」が消えるか
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/outfit-shop-check.mjs。結果は artifacts/outfit-shop。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/outfit-shop";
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
await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
await page.waitForTimeout(2500);
const r = { errors };
const card = () =>
  g(() => {
    const c = document.querySelector(".rest-card");
    return c && !c.classList.contains("hidden") ? { aside: c.classList.contains("aside"), visible: c.getClientRects().length > 0, items: [...c.querySelectorAll(".rest-item .rest-name")].map((e) => e.textContent) } : null;
  });
const panel = () =>
  g(() => {
    const p = document.querySelector(".outfit-panel");
    return p && !p.classList.contains("hidden") ? { title: p.querySelector(".of-title")?.textContent, rows: [...p.querySelectorAll(".of-label")].map((e) => e.textContent), locked: [...p.querySelectorAll(".of-locked")].map((e) => e.textContent) } : null;
  });

// 1. 自転車店
r.card0 = await card();
await g(() => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.querySelector(".rest-name")?.textContent === "色・見た目を変える")?.click());
await page.waitForTimeout(1500);
r.shopPanel = await panel();
r.cardWhileOpen = await card();
r.inside = await g(() => window.__dev.game.shopWas);
await page.screenshot({ path: `${out}/1-shop-look.png` });
r.frame0 = await g(() => window.__dev.game.outfit.bike.frameColor);
// フレームの色の行の 8 番目（青）
await g(() => {
  const row = [...document.querySelectorAll(".outfit-panel .of-row")].find((e) => e.querySelector(".of-label")?.textContent === "フレームの色");
  row?.querySelectorAll(".of-swatch")[7]?.click();
});
await page.waitForTimeout(800);
r.frame1 = await g(() => window.__dev.game.outfit.bike.frameColor);
await page.screenshot({ path: `${out}/2-shop-look-blue.png` });
await g(() => document.querySelector(".outfit-panel .of-close")?.click());
await page.waitForTimeout(600);
r.cardAfter = await card();
r.panelAfter = await panel();
await page.screenshot({ path: `${out}/3-shop-back.png` });

// 2. 店を出てメニューの「装い」
await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
for (let i = 0; i < 30 && (await g(() => !!document.querySelector(".stage-guide"))); i++) {
  await g(() => [...document.querySelectorAll(".stage-guide button")].filter((b) => b.getClientRects().length).at(-1)?.click());
  await page.waitForTimeout(150);
}
await g(() => document.querySelector(".join-card .join-choice")?.click());
for (let i = 0; i < 4; i++) await g(() => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.getClientRects().length)?.click());
const tiles = () => g(() => [...document.querySelectorAll(".menu-tile")].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()));
await g(() => window.__dev.game.hud.toggleMenu(true));
await page.waitForTimeout(400);
r.tilesBike = await tiles();
r.settingsRows = await g(() => [...document.querySelectorAll(".menu-row")].map((e) => e.firstElementChild?.textContent));
r.traffic = await g(() => window.__dev.game.traffic.level);
await g(() => [...document.querySelectorAll(".menu-tile")].find((b) => b.textContent.trim() === "装い")?.click());
await page.waitForTimeout(1200);
r.menuPanel = await panel();
await page.screenshot({ path: `${out}/4-menu-outfit.png` });
await g(() => document.querySelector(".outfit-panel .of-close")?.click());
await page.waitForTimeout(400);

// 3. 車に乗る
await g(() => {
  const gm = window.__dev.game;
  gm.ownCar = true;
  gm.ownDrive = true;
});
await page.waitForTimeout(1500);
r.driving = await g(() => window.__dev.game.driving);
await g(() => window.__dev.game.hud.toggleMenu(true));
await page.waitForTimeout(400);
r.tilesCar = await tiles();
await page.screenshot({ path: `${out}/5-menu-car.png` });

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
