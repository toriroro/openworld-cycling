// 払った時の見せ方の確認（src/ui/money-toast.ts）。デリバリーライバルズで始め、所持金を 2 回続けて減らす（店で払うのと同じ道）。
// 「−N 円」の札と、所持金が減っていく数を 100ms ごとに読む。縦 402×680 と横 874×342（左右 61px）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。結果は artifacts/money-pay。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/money-pay";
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
  await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
  await page.waitForTimeout(1500);
  r.start = await page.evaluate(() => window.__dev.game.money);
  await page.evaluate(() => {
    const gm = window.__dev.game;
    window.__payLog = [];
    const t0 = performance.now();
    const read = () => {
      const t = document.querySelector(".money-toast");
      window.__payLog.push({ t: Math.round(performance.now() - t0), shown: !t.classList.contains("hidden"), amount: t.querySelector(".money-toast-amount").textContent, value: t.querySelector(".money-toast-value").textContent });
      if (performance.now() - t0 < 3600) setTimeout(read, 100);
    };
    read();
    gm.money -= 300; // 店で 300 円
    setTimeout(() => (gm.money -= 120), 700); // 続けて自販機で 120 円
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}-1-first.png` });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${name}-2-merged.png` });
  await page.waitForTimeout(2600);
  r.end = await page.evaluate(() => window.__dev.game.money);
  r.log = await page.evaluate(() => window.__payLog.filter((_, i) => i % 3 === 0 || i === window.__payLog.length - 1));
  r.played = await page.evaluate(() => window.__dev.soundInfo().played ?? null);
  r.toastShown = await page.evaluate(() => window.__dev.game.moneyToast.shown);
  await page.context().close();
}
await browser.close();
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
