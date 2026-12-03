// メニューの「ホームへ」の速さと、ホームでラジオ・環境音が止まるかを確かめる（2026-12-03 のユーザーの指定）。
// 開発サーバー前提（MAP_BASE、既定 5180）。横 874×342。保存を遅い端末に見せるため、localStorage の書き込みを 1.5 秒待たせる版も測る。
// 結果は artifacts/home-return/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/home-return";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=island&notitle=1&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.click(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await page.mouse.click(437, 200);
await page.evaluate(async () => {
  const g = window.__dev.game;
  await g.sound.start();
  g.sound.setVolume(1, false);
  g.radioApp.set("chill");
});
await page.waitForTimeout(4000);
const rmsPlaying = await page.evaluate(() => window.__dev.soundInfo().rms);
// 保存を遅くする（端末の保存の待ちに見立てる）
const ms = await page.evaluate(async () => {
  const g = window.__dev.game;
  const orig = g.save.bind(g);
  g.save = async () => {
    await new Promise((r) => setTimeout(r, 1500));
    return orig();
  };
  const t0 = performance.now();
  g.showTitle();
  await new Promise((r) => requestAnimationFrame(() => r()));
  const shown = document.querySelector(".title-screen, .home, .title")?.checkVisibility?.() ?? null;
  return { toHomeMs: Math.round(performance.now() - t0), titleVisible: g.title.visible, shown };
});
await page.waitForTimeout(1500);
const rmsHome = await page.evaluate(() => window.__dev.soundInfo().rms);
// ラジオと環境音の出口の大きさ（ホームの曲は別の出口なので、全体の RMS には入る）
const gains = await page.evaluate(() => {
  const s = window.__dev.game.sound;
  return { radio: Math.round(s.radioBus.gain.value * 1000) / 1000, env: Math.round(s.buses.get("env").gain.value * 1000) / 1000 };
});
// ホームから続きへ戻ると、元の大きさに戻る
await page.evaluate(() => window.__dev.game.title.choose(window.__dev.game.title.mode, "continue"));
await page.waitForTimeout(1500);
const gainsBack = await page.evaluate(() => {
  const s = window.__dev.game.sound;
  return { radio: Math.round(s.radioBus.gain.value * 1000) / 1000, env: Math.round(s.buses.get("env").gain.value * 1000) / 1000 };
});
await page.screenshot({ path: `${out}/home.png` });
const res = { rmsPlaying, ...ms, rmsHome, gains, gainsBack, errors };
writeFileSync(`${out}/result.json`, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2));
await browser.close();
