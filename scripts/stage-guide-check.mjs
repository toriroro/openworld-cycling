// 段が開いた時の説明（開放の草案 7 章）: 新しく始めた配達で、届けた件数を書き換えて段を進め、カットインの後に説明役の札が出るか、
// 枚を送れるか、出ている間に自転車が止まるか、メニューの「遊び方」から開いた段の説明を見られるかを確かめ、各枚を撮る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342。node scripts/stage-guide-check.mjs。結果は artifacts/stage-guide/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/stage-guide";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { stages: [], menu: null, errors: [] };
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
await page.routeWebSocket(/.*/, () => {});
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => window.__dev.game.coach?.setOff(true));
await page.waitForTimeout(6000);
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));

const card = () =>
  page.evaluate(() => {
    const el = document.querySelector(".stage-guide");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const ring = document.querySelector(".coach-ring:not(.hidden)");
    return {
      title: el.querySelector(".stage-guide-title")?.textContent ?? null,
      tabs: [...el.querySelectorAll(".stage-guide-tab")].map((b) => b.textContent),
      text: el.querySelector(".coach-text")?.textContent ?? null,
      marks: [...el.querySelectorAll(".stage-guide-mark")].map((m) => m.textContent),
      count: el.querySelector(".stage-guide-count")?.textContent ?? null,
      box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      fits: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      ring: !!ring,
      speed: +window.__dev.game.ride.speed.toFixed(2),
    };
  });

// 段 1・2・3・5・7 を順に開く（届けた件数・地区・業者の状態を書き換える）
const steps = [
  { stage: 1, set: "gm.delivered = 3" },
  { stage: 2, set: "gm.delivered = 6" },
  { stage: 3, set: "gm.delivered = 11; for (const a of ['arcade','port']) gm.areas.add(a)" },
  { stage: 5, set: "gm.delivered = 15; gm.joinAnswered = true" },
];
for (const st of steps) {
  await page.evaluate((code) => {
    const gm = window.__dev.game;
    gm.setPace(2);
    new Function("gm", code)(gm);
  }, st.set);
  const r = { stage: st.stage, pages: [], appeared: false };
  for (let i = 0; i < 40 && !(await card()); i++) await page.waitForTimeout(250);
  const first = await card();
  r.appeared = !!first;
  r.stageNow = await page.evaluate(() => window.__dev.game.unlockStage);
  if (first) {
    await page.waitForTimeout(1500);
    for (let k = 0; k < 6; k++) {
      const c = await card();
      if (!c) break;
      r.pages.push(c);
      await page.screenshot({ path: `${out}/stage${st.stage}-${k + 1}.png` });
      await page.locator(".stage-guide .stage-guide-next").click();
      await page.waitForTimeout(400);
    }
    r.closed = !(await card());
  }
  result.stages.push(r);
  save();
  await page.waitForTimeout(1500);
}
// メニューの「遊び方」
await page.evaluate(() => window.__dev.game.hud.toggleMenu(true));
await page.waitForTimeout(500);
await page.locator(".menu button", { hasText: "遊び方" }).click();
await page.waitForTimeout(600);
result.menu = await card();
await page.screenshot({ path: `${out}/menu.png` });
save();
console.log(JSON.stringify(result, null, 1));
await browser.close();
