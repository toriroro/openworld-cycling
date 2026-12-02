// 段で開く仕組み（開放の草案）: 新しく始めた配達で、段ごとにメニューの釦・地図の絞り込み・店・頼み事・帯が出るか、所属の問いかけが出て選べるかを確かめる。
// 届けた件数・地区は __dev.game を直に書き換えて進める（走って届けるのは first-minutes-check.mjs）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342。node scripts/unlock-check.mjs。結果は artifacts/unlock/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/unlock";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { steps: [], errors: [] };
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
await page.routeWebSocket(/.*/, () => {});
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
// 説明役の吹き出しは出さない（重なって写真が読みにくい）
await page.evaluate(() => window.__dev.game.coach?.setOff(true));
await page.waitForTimeout(1500);

const look = () =>
  page.evaluate(() => {
    const gm = window.__dev.game;
    const btn = (label) => {
      const b = [...document.querySelectorAll(".menu button")].find((x) => x.textContent?.trim() === label);
      return b ? !b.classList.contains("hidden") : null;
    };
    return {
      stage: gm.unlockStage,
      feat: gm.feat,
      buttons: { 装備: btn("装備"), 順位: btn("順位"), 経営: btn("経営"), マイページ: btn("マイページ"), 配達: btn("配達") },
      tip: document.querySelector(".phone-tip:not(.hidden)")?.textContent ?? null,
      rests: gm.restStops.length,
      join: !!document.querySelector(".join-card"),
      joinChoices: [...document.querySelectorAll(".join-card .join-choice")].map((b) => b.textContent),
      company: gm.market.state.player.company,
    };
  });
const step = async (name, fn) => {
  if (fn) await page.evaluate(fn);
  await page.waitForTimeout(2500);
  const r = { name, ...(await look()) };
  result.steps.push(r);
  await page.evaluate(() => window.__dev.game.hud.toggleMenu(true));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${result.steps.length - 1}-${name}-menu.png` });
  await page.evaluate(() => window.__dev.game.hud.toggleMenu(false));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${result.steps.length - 1}-${name}.png` });
  writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
};

await step("start");
await step("trouble", () => (window.__dev.game.delivered = 3));
await step("areas", () => (window.__dev.game.delivered = 6));
await step("turf", () => {
  const gm = window.__dev.game;
  gm.delivered = 8;
  for (const a of gm.areaRules.areas.slice(0, 3)) gm.areas.add(a.id);
});
await step("join", () => {
  const gm = window.__dev.game;
  gm.delivered = 15;
  if (gm.ride) gm.ride.speed = 0;
  gm.setPace?.(0);
  // 店の前で止まっていると店の札が開き、問いかけを待たせる
  gm.restCard.onClose();
});
// 問いかけで 1 つ目の業者を選ぶ
const picked = await page.evaluate(() => {
  const b = document.querySelector(".join-card .join-choice");
  b?.click();
  return b?.textContent ?? null;
});
result.picked = picked;
await step("rise");
// 地図の絞り込みの札
await page.evaluate(() => window.__dev.game.toggleMap?.());
await page.waitForTimeout(1500);
result.mapChips = await page.evaluate(() => [...document.querySelectorAll(".map-chip")].filter((b) => !b.classList.contains("hidden")).map((b) => b.textContent));
await page.screenshot({ path: `${out}/map.png` });
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
