// 自販機で勝手に飲まず、品書きを出して選ばせる確かめ（2026-12-04 のユーザーの指定）と、はじめの案内の「矢印で右左折」（turn-arrows）。
// 横 874×342＋左右 61px で、島のはじめの所から:
//   1. 体力を 40% にして「休む」→「自販機」。着いて止まった時に飲む演出（restAction）が始まらず、自販機の品書きの札が出て、体力・所持金が変わらないか（撮る）
//   2. 札で「水」を押すと、札を閉じて 3 秒飲み（restAction）、払って体力が戻り、札が開き直すか（撮る）
//   3. 注文を受けて走り、交差点の手前で矢印のパネルが 2 つ以上出た時に、案内の吹き出し（turn-arrows）が出るか（撮る）
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/vending-pick-check.mjs。結果は artifacts/vending-pick。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/vending-pick";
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
await page.waitForTimeout(1500);
// 自転車店の札が出るのを待ち、「配達に戻る」で道へ出る
await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
await page.waitForTimeout(500);
await page.locator(".rest-card .delivery-buttons .btn").first().click().catch(() => {});
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
await page.waitForTimeout(800);
const closeBubbles = () => g(() => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.getClientRects().length)?.click());
for (let i = 0; i < 4; i++) await closeBubbles();
const r = { errors };
const state = () =>
  g(() => {
    const gm = window.__dev.game;
    const card = document.querySelector(".rest-card");
    return {
      action: gm.restAction ? { kind: gm.restAction.stop.kind, item: gm.restAction.item.name, keep: !!gm.restAction.keep } : null,
      goal: !!gm.restGoal,
      speed: +gm.ride.speed.toFixed(1),
      energy: Math.round(gm.stamina.energyShare * 100),
      money: Math.round(gm.money),
      card: card && !card.classList.contains("hidden") ? { title: card.querySelector(".offer-title")?.textContent, items: [...card.querySelectorAll(".rest-item .rest-name")].map((e) => e.textContent), note: card.querySelector(".rest-note")?.textContent } : null,
    };
  });

// 1. 体力 40% にして「休む」→「自販機」
await g(() => (window.__dev.game.stamina.energy = window.__dev.game.stamina.p.energy * 0.4));
await page.locator(".rest-btn").tap();
await page.waitForTimeout(300);
await page.locator(".rest-pick-btn").nth(0).tap();
await page.waitForTimeout(300);
r.before = await state();
const t0 = Date.now();
let s = r.before;
while (Date.now() - t0 < 120000) {
  s = await state();
  if (s.action || s.card || !s.goal) break;
  await page.waitForTimeout(500);
}
r.seconds = Math.round((Date.now() - t0) / 1000);
await page.waitForTimeout(1500);
r.arrived = await state();
await page.screenshot({ path: `${out}/1-arrived-menu.png` });

console.log(JSON.stringify({ before: r.before, arrived: r.arrived, seconds: r.seconds }));
// 2. 品書きで「水」を押す
const water = page.locator(".rest-card .rest-item", { hasText: "水" }).first();
if (await water.isVisible()) {
  // 段の説明の幕（unlock=all で出る）が上に重なるので、釦を直に押す
  await g(() => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.querySelector(".rest-name")?.textContent === "水")?.click());
  // 買う前の確認の札（2026-12-05）で「買う」
  await page.waitForTimeout(200);
  await g(() => document.querySelector(".confirm-ok")?.click());
  await page.waitForTimeout(1200);
  r.drinking = await state();
  await page.screenshot({ path: `${out}/2-drinking.png` });
  await page.waitForTimeout(2600);
  r.drank = await state();
  await page.screenshot({ path: `${out}/3-after-drink.png` });
}

// 3. 注文を受けて走り、矢印のパネルの案内を待つ
await g(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
// 漕ぎ出して自販機から離れる（札が開いている間はスマホを隠している）
await g(() => document.querySelectorAll(".pace-btn")[2]?.click());
await page.waitForTimeout(4000);
// 段の説明を閉じる
for (let i = 0; i < 30 && (await g(() => !!document.querySelector(".stage-guide"))); i++) {
  await g(() => [...document.querySelectorAll(".stage-guide button")].filter((b) => b.offsetParent).at(-1)?.click());
  await page.waitForTimeout(200);
}
await page.waitForFunction(() => !!document.querySelector(".phone-item"), null, { timeout: 60000, polling: 300 }).catch(() => {});
await g(() => {
  const gm = window.__dev.game;
  const o = gm.feed?.items?.[0]?.order;
  if (o) gm.acceptFromPhone(o.no);
  gm.setPace(2);
});
await page.waitForTimeout(800);
r.orders = await g(() => window.__dev.game.deliveries.length);
r.screen = await g(() => ({ stageGuide: !!document.querySelector(".stage-guide"), restCard: !document.querySelector(".rest-card")?.classList.contains("hidden"), phoneItems: document.querySelectorAll(".phone-item").length, phoneHidden: document.querySelector(".phone")?.className ?? null, coach: [...document.querySelectorAll(".coach-bubble")].filter((x) => x.offsetParent).map((x) => x.textContent) }));
console.log(JSON.stringify(r.screen));
const t1 = Date.now();
r.coachSeen = [];
while (Date.now() - t1 < 150000) {
  const c = await g(() => {
    const b = [...document.querySelectorAll(".coach-bubble")].find((x) => x.getClientRects().length);
    return { text: b?.querySelector(".coach-text")?.textContent ?? null, choices: document.querySelectorAll(".branch .choice").length, pace: window.__dev.game.manual.pace };
  });
  // 出前アプリを選ぶ札（開いている間は案内を出さない）は最初の物を選ぶ
  await g(() => document.querySelector(".join-card .join-choice")?.click());
  if (c.pace === 0) await g(() => document.querySelectorAll(".pace-btn")[2]?.click());
  if (c.text && !r.coachSeen.includes(c.text)) r.coachSeen.push(c.text);
  if (c.text?.includes("矢印")) {
    r.turnArrows = c;
    await page.screenshot({ path: `${out}/4-turn-arrows.png` });
    break;
  }
  if (c.text) await closeBubbles();
  await page.waitForTimeout(400);
}
if (!r.turnArrows)
  r.why = await g(() => {
    const gm = window.__dev.game;
    const c = gm.coach;
    return { coach: !!c, off: c?.off, seen: c ? [...c.seen] : null, cur: c?.cur?.step?.id ?? null, watching: gm.watching, paused: gm.paused, area: !!gm.deliveryArea, shopOut: !!gm.shopOut, stageGuide: gm.stageGuide?.isOpen, pending: gm.stageGuidePending, rest: gm.restCard.isOpen, panel: gm.deliveryPanel.isOpen, company: gm.companyPanel.isOpen, join: gm.joinCard?.isOpen, choices: document.querySelectorAll(".branch .choice").length, driving: !!gm.driving, deliveries: gm.deliveries.length };
  });
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
