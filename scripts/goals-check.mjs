// 遊びの目的の見せ方（App Store の草案 3.1）: 地区が全部開いた後の配達アプリの帯（次の段の進み具合）、今日の目当ての手当、マイページの「今日の目当て」と段の道筋の最後（本土へ渡れる）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。日本語と英語、横 874×342。node scripts/goals-check.mjs。結果は artifacts/goals/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/goals";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
for (const lang of ["ja", "en"]) {
  const r = (result[lang] = {});
  const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => result.errors.push(`${lang}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${lang}: ${m.text()}`));
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&lang=${lang}`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(1500);
  // 地区を全部開き、届けた件数を進める（開業の前）
  await page.evaluate(() => {
    const gm = window.__dev.game;
    for (const a of gm.areaRules.areas) gm.areas.add(a.id);
    gm.delivered = 25;
    gm.wallet = 12000;
  });
  await page.waitForTimeout(1500);
  r.tip = await page.evaluate(() => document.querySelector(".phone-tip:not(.hidden)")?.textContent ?? null);
  await page.screenshot({ path: `${out}/${lang}-tip.png` });
  // 今日の目当て: 数を満たして手当を払う。2 回目は払わない
  r.goals = await page.evaluate(() => {
    const gm = window.__dev.game;
    const ds = gm.todayStats();
    Object.assign(ds, { delivered: 9, earned: 5000, onTime: 9, newPlaces: 3 });
    const w0 = gm.wallet;
    gm.payDailyGoals();
    const w1 = gm.wallet;
    gm.payDailyGoals();
    return { kinds: gm.dailyGoals().map((g) => `${g.title}:${g.done}`), paid1: w1 - w0, paid2: gm.wallet - w1, flash: document.querySelector(".flash, .hud-flash")?.textContent ?? null };
  });
  // 保存して読み直しても払った記録が残る
  r.saved = await page.evaluate(() => window.__dev.game.saveData?.()?.work?.day ?? null).catch(() => null);
  await page.evaluate(() => window.__dev.game.myPage.open(() => window.__dev.game.myPageInfo()));
  await page.waitForTimeout(600);
  // 今日の目当てと段の道筋の欄は畳んであるので開く（配達の草案 46 章）
  await page.evaluate(() => {
    for (const head of document.querySelectorAll(".my-page .w-fold-head"))
      if (["今日の目当て", "段の道筋", "Today's goals", "Career path"].includes(head.querySelector(".w-section-title")?.textContent ?? "") && head.getAttribute("aria-expanded") !== "true") head.click();
  });
  r.myPage = await page.evaluate(() => {
    const secs = [...document.querySelectorAll(".my-page-body .w-section, .my-page-body section")].map((s) => s.textContent.slice(0, 60));
    const career = [...document.querySelectorAll(".career-step .w-card-title")].map((e) => e.textContent);
    const daily = [...document.querySelectorAll(".daily-goal .w-card-title")].map((e) => e.textContent);
    return { daily, careerLast: career.at(-1), sections: secs.length };
  });
  await page.screenshot({ path: `${out}/${lang}-mypage.png` });
  await page.evaluate(() => (document.querySelector(".my-page-body").scrollTop = 0));
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
