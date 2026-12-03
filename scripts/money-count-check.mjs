// お金の数が増えていく見せ方の確認（App Store の草案 3.3.2、src/ui/count-up.ts）。
// デリバリーライバルズで始め、配達アプリの注文 1 件で「届けた」の画面を出し、報酬と所持金の数を 100ms ごとに読む。
// 縦 402×680 と横 874×342（左右 61px）。開発サーバーが動いている前提（MAP_BASE、既定 5183）。結果は artifacts/money-count。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/money-count";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const r = (result[name] = {});
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${name}: ${m.text()}`));
  await page.goto(`${base}/?play=delivery&fresh=1&unlock=all&time=11&weather=clear&touch=1`);
  if (name === "landscape") await page.addStyleTag({ content: SAFE });
  await page.waitForFunction(() => window.__dev?.game?.ride?.road && window.__dev.game.feed?.items?.length, null, { timeout: 240000 });
  await page.waitForTimeout(500);
  // 届けた画面を出す（注文は配達アプリの 1 件目。かかった時間などは仮の値）
  await page.evaluate(() => {
    const gm = window.__dev.game;
    const order = gm.feed.items[0].order;
    gm.paused = true;
    window.__moneyLog = [];
    gm.deliveryPanel.showResult({ order, elapsed: 420, ridden: 1800, reward: order.reward, late: false }, 12_340 + order.reward, 7, 6, []);
    const t0 = performance.now();
    const read = () => {
      const rows = [...document.querySelectorAll(".delivery-panel .stop-rows dt")];
      const v = (k) => rows.find((d) => d.textContent === k)?.nextElementSibling?.textContent;
      window.__moneyLog.push({ t: Math.round(performance.now() - t0), reward: v("報酬"), money: v("所持金") });
      if (performance.now() - t0 < 3000) setTimeout(read, 100);
    };
    read();
    window.__reward = order.reward;
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${out}/${name}-1-counting.png` });
  await page.waitForTimeout(2800);
  await page.screenshot({ path: `${out}/${name}-2-done.png` });
  r.reward = await page.evaluate(() => window.__reward);
  r.log = await page.evaluate(() => window.__moneyLog.filter((_, i) => i % 3 === 0 || i === window.__moneyLog.length - 1));
  r.plus = await page.locator(".money-plus").innerText().catch(() => null);
  await page.context().close();
}
await browser.close();
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
