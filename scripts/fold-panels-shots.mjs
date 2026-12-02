// 順位とマイページの畳んだ形と開いた形（配達の草案 46 章）。横 874×342 と左右の安全領域 61px、机の細い窓 402×680。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/fold-panels-shots.mjs。OUT で出力先（既定 artifacts/fold-panels/after）。
// LANG=en で英語の画面。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/fold-panels/after";
const lang = process.env.LANG_UI || "ja";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };

for (const [name, vp, safe] of [
  ["landscape", { width: 874, height: 342 }, 61],
  ["portrait", { width: 402, height: 680 }, 0],
]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${name}: ${m.text()}`));
  await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1&lang=${lang}`);
  if (safe) await page.addStyleTag({ content: `:root{--safe-l:${safe}px !important;--safe-r:${safe}px !important;--safe-b:8px !important}` });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
  await page.evaluate(() => window.__dev.game.coach?.setOff(true));
  await page.waitForTimeout(1500);
  const r = (result[name] = {});
  // 押す対象の大きさ（44px 未満を数える）
  const small = (sel) =>
    page.evaluate((sel) => {
      const out = [];
      for (const e of document.querySelectorAll(`${sel} button`)) {
        const b = e.getBoundingClientRect();
        if (b.width === 0 || b.bottom < 0 || b.top > innerHeight) continue;
        if (b.width < 44 || b.height < 44) out.push(`${(e.textContent || e.className).trim().slice(0, 12)} ${Math.round(b.width)}×${Math.round(b.height)}`);
      }
      return out;
    }, sel);

  // 順位: 畳んだ形 → 1 位と「あなた」を開く
  await page.evaluate(() => window.__dev.game.openRanking());
  await page.waitForTimeout(500);
  r.rankingRows = await page.evaluate(() => [...document.querySelectorAll(".ranking-row")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
  r.rankingSmall = await small(".ranking");
  await page.screenshot({ path: `${out}/${name}-1-ranking.png` });
  await page.locator(".ranking-row").first().click();
  await page.waitForTimeout(300);
  r.rankingDetail = await page.evaluate(() => document.querySelector(".ranking-detail")?.innerText.replace(/\n+/g, " | ") ?? null);
  r.rankingSmallOpen = await small(".ranking");
  await page.screenshot({ path: `${out}/${name}-2-ranking-open.png` });
  await page.evaluate(() => [...document.querySelectorAll(".ranking-tab")].find((b) => b.dataset.key === "town")?.click());
  await page.evaluate(() => [...document.querySelectorAll(".ranking-tab")].find((b) => /売上 1 週|Sales 1 wk/.test(b.textContent))?.click());
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}-3-ranking-town-week.png` });
  await page.evaluate(() => window.__dev.game.rankingPanel.close());

  // マイページ: 畳んだ形 → 体の具合と段の道筋を開く
  await page.evaluate(() => window.__dev.game.myPage.open(() => window.__dev.game.myPageInfo()));
  await page.waitForTimeout(500);
  r.myPageHeads = await page.evaluate(() => [...document.querySelectorAll(".w-fold-head")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
  r.myPageSmall = await small(".my-page");
  await page.screenshot({ path: `${out}/${name}-4-mypage.png` });
  for (const t of ["体の具合", "段の道筋", "Condition", "Career path"]) {
    await page.evaluate((t) => [...document.querySelectorAll(".w-fold-head")].find((e) => e.querySelector(".w-section-title")?.textContent === t)?.click(), t);
  }
  await page.waitForTimeout(1300);
  r.myPageOpen = await page.evaluate(() => [...document.querySelectorAll(".w-fold.open .w-section-title")].map((e) => e.textContent));
  await page.screenshot({ path: `${out}/${name}-5-mypage-open.png` });
  await page.evaluate(() => window.__dev.game.myPage.close());
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
