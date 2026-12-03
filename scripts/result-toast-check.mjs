// 届けた時の左下の知らせ（result-toast.ts。2026-12-03 のユーザーの指定）を確かめる: カットインの間は待ち、済んだら左下に出る。
// 押すと届けた画面。残りの注文がある時（行き先の帯が出る）に重ならないか。開発サーバー前提（MAP_BASE、既定 5180）。
// 横 874×342＋左右 61px。結果は artifacts/result-toast/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/result-toast";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?play=delivery&fresh=1&unlock=all&time=11&weather=clear&touch=1&notitle=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; } .rest-card { display: none !important; }" });
await page.evaluate(() => localStorage.removeItem("hud-places"));
await page.waitForFunction(() => window.__dev?.game?.ride?.road && window.__dev.game.feed?.items?.length >= 2, null, { timeout: 240000 });
await page.click(".join-card .join-choice", { timeout: 5000 }).catch(() => {});
await page.waitForTimeout(500);
const box = (sel) => page.evaluate((s) => {
  const e = document.querySelector(s);
  if (!e || e.classList.contains("hidden")) return null;
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
}, sel);
// 注文を 2 件受け、1 件目を届けたことにする。同時にカットインを出す
await page.evaluate(() => {
  const g = window.__dev.game;
  for (const it of g.feed.items.slice(0, 3)) g.acceptFromPhone(it.order.no);
  const d = g.deliveries[0];
  d.phase = "dropoff";
  g.finishDelivery(d, { order: d.order, elapsed: 420, ridden: 1800, reward: d.order.reward, late: false, bonus: 0 });
  g.hud.cutIn("中央2丁目へ通れる", "注文も来る");
});
await page.waitForTimeout(600);
const duringCut = { toast: await box(".result-toast"), panel: await box(".delivery-panel") };
await page.screenshot({ path: `${out}/1-cutin.png` });
await page.waitForTimeout(1500);
const left = await page.evaluate(() => window.__dev.game.deliveries.length);
const after = { left, toast: await box(".result-toast"), strip: await box(".delivery-strip"), text: await page.evaluate(() => document.querySelector(".result-toast")?.textContent) };
// 行き先の帯（残りの注文がある時）を仮に出して、重ならないかを見る
after.stripForced = await page.evaluate(() => {
  const g = window.__dev.game;
  g.deliveryStrip.update({ phase: "dropoff", name: "北1条東3丁目", remaining: 300, note: "", more: 1 });
  const r = g.deliveryStrip.root.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
});
await page.screenshot({ path: `${out}/2-toast.png` });
await page.click(".result-toast");
await page.waitForTimeout(3200);
const opened = { panel: await box(".delivery-panel"), title: await page.evaluate(() => document.querySelector(".delivery-panel .stop-name")?.textContent) };
await page.screenshot({ path: `${out}/3-detail.png` });
// 押さなければ数秒で消える
await page.evaluate(() => {
  const g = window.__dev.game;
  g.deliveryPanel.hide();
  g.resultToast.show({ badge: "遅れ", reward: 280, elapsed: 900, ridden: 2400, today: 3 }, () => false);
});
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/4-late.png` });
await page.waitForTimeout(6500);
const gone = await box(".result-toast");
const res = { duringCut, after, opened, gone, errors };
writeFileSync(`${out}/result.json`, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2));
await browser.close();
