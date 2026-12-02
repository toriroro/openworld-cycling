// 装備の札（自転車の絵で部位ごとの具合）と、リアキャリアを自転車店で買う流れの確かめ（2026-12-03。配達の草案 22.6 の 49 の続き）。
// 横 874×342＋左右 61px で、島のはじめの所（自転車店の前）から:
//   1. 傷んだ自転車・背負い鞄で装備の札を開く（撮る）
//   2. 店を出て、所持金がリアキャリアの値段に届いた時の案内の吹き出し（撮る）
//   3. 装備の札の「近くの自転車店へ」→ 自転車店に着いて札が出る（撮る）→ リアキャリアを買う（撮る）
//   4. リアキャリアを付けた後の装備の札（撮る）
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/gear-card-shots.mjs。結果は artifacts/gear-card。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/gear-card";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const vp = { width: 874, height: 342 };
const safe = 61;
const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: `:root{--safe-l:${safe}px;--safe-r:${safe}px}` });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
await page.waitForTimeout(1000);
const r = { errors };
const fits = () =>
  g(() => {
    const el = document.querySelector(".delivery-panel");
    const b = el.getBoundingClientRect();
    return { open: !el.classList.contains("hidden"), gear: el.classList.contains("gear"), box: [b.left, b.top, b.right, b.bottom].map(Math.round), scroll: el.scrollHeight > el.clientHeight + 1, buttons: [...el.querySelectorAll(".delivery-buttons .btn")].map((x) => x.textContent), rows: [...el.querySelectorAll(".stop-rows dt")].map((d) => `${d.textContent}: ${d.nextElementSibling.textContent}`), labels: [...el.querySelectorAll(".gear-bike-label")].map((l) => l.textContent), rack: el.querySelector(".gear-bike-rack")?.dataset.has };
  });

// 1. 傷んだ自転車・背負い鞄（所持金は値段の手前）。店の札は閉じて道に出る
await g(() => {
  const gm = window.__dev.game;
  // 段の説明（傷みで「困りごと」の段が開く）は別の台本で見るので、ここでは段を先に進めておく
  gm.unlockStage = 7;
  gm.stageGuidePending = null;
  gm.money = 5200;
  gm.gear = "bag";
  gm.care = { tire: 0.45, chain: 0.71, brake: 0.22 };
});
await page.locator(".rest-card .delivery-buttons .btn").first().click();
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 20000, polling: 100 }).catch(() => {});
await g(() => window.__dev.game.openGear());
await page.waitForTimeout(300);
r.gearBag = await fits();
await page.screenshot({ path: `${out}/1-gear-bag.png` });
await page.locator(".delivery-panel .delivery-buttons .btn", { hasText: "閉じる" }).click();

// 2. 所持金が届いた時の案内（ほかの案内は出し済みにする）
await g(() => {
  const gm = window.__dev.game;
  const c = gm.coach;
  for (const id of ["pace", "order", "handoff", "legs", "energy", "area", "branch", "car", "open"]) c.seen.add(id);
  // 出ている案内（ペースなど）は閉じて、リアキャリアの案内を待つ
  document.querySelector(".coach-ok")?.click();
  gm.money = 9000;
});
r.coach = await page
  .waitForFunction(() => {
    const t = document.querySelector(".coach-bubble:not(.hidden) .coach-text")?.textContent ?? "";
    return t.includes("リアキャリア") ? t : null;
  }, null, { timeout: 20000, polling: 200 })
  .then((h) => h.jsonValue(), () => null);
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/2-coach-carrier-shop.png` });
await g(() => document.querySelector(".coach-ok")?.click());

// 3. 装備の札から自転車店へ向かい、着いたら札が出る
await g(() => window.__dev.game.openGear());
await page.waitForTimeout(300);
r.gearRich = await fits();
await page.locator(".delivery-panel .delivery-buttons .btn", { hasText: "近くの自転車店へ" }).click();
r.goal = await g(() => window.__dev.game.restGoal?.kind ?? null);
r.shopCard = await page
  .waitForFunction(
    () => {
      const c = document.querySelector(".rest-card");
      return c && !c.classList.contains("hidden") && window.__dev.game.restCard.stop?.kind === "bike" ? [...c.querySelectorAll(".rest-item")].map((b) => b.textContent) : null;
    },
    null,
    { timeout: 120000, polling: 250 },
  )
  .then((h) => h.jsonValue(), () => null);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/3-shop-card.png` });
await g(() => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.textContent.includes("リアキャリア"))?.click());
await page.waitForTimeout(400);
r.bought = await g(() => ({ gear: window.__dev.game.gear, money: Math.round(window.__dev.game.money) }));
await page.screenshot({ path: `${out}/4-shop-bought.png` });

// 4. 付けた後の装備の札（店を出てから）
await page.waitForTimeout(2500);
await page.locator(".rest-card .delivery-buttons .btn").last().click();
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 20000, polling: 100 }).catch(() => {});
await g(() => window.__dev.game.openGear());
await page.waitForTimeout(300);
r.gearCarrier = await fits();
await page.screenshot({ path: `${out}/5-gear-carrier.png` });

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
