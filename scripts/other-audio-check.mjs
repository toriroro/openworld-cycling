// ほかのアプリの音楽が流れている時に BGM を消す確認（App Store の草案 7.9）。
// iOS の包装が送る知らせ（window の CustomEvent "owc:other-audio"）を、ここで代わりに送って、BGM の系統の大きさを読む。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。結果は artifacts/other-audio/result.json。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/other-audio";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, hasTouch: true })).newPage();
const result = { errors: [] };
page.on("pageerror", (e) => result.errors.push(String(e)));
await page.goto(`${base}/?play=cycling&fresh=1&unlock=all&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
// 最初の操作で音が始まる
await page.mouse.click(437, 120);
await page.waitForTimeout(2500);
const info = () => page.evaluate(() => {
  const s = window.__dev.soundInfo();
  return { state: s.state, otherAudio: s.otherAudio, bgmGain: s.bgmGain, scene: s.music?.scene, notes: s.music ? Object.values(s.music.notes).reduce((a, b) => a + b, 0) : 0 };
});
const send = (playing) => page.evaluate((p) => window.dispatchEvent(new CustomEvent("owc:other-audio", { detail: { playing: p } })), playing);
result.audioSession = await page.evaluate(() => ("audioSession" in navigator ? navigator.audioSession.type : "なし"));
result.before = await info();
await send(true);
await page.waitForTimeout(1800);
result.otherPlaying = await info();
// 効果音は鳴る
await page.evaluate(() => window.__dev.game.sound.play("order"));
await page.waitForTimeout(150);
result.sfxWhileOther = await page.evaluate(() => Math.round(window.__dev.soundInfo().rms * 1000) / 1000);
await send(false);
await page.waitForTimeout(600);
result.afterHalf = await info();
await page.waitForTimeout(2600);
result.after = await info();
await browser.close();
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
