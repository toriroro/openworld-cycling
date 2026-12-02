// 走る画面の「自転車の状態」とメニューの見え方（配達の草案 44 章）。スマホの大きさで撮る。
// 縦 402×680、横 874×342 で左右の安全領域 61px。ふだん・脚が尽きた時（体力 15%・自転車の傷み 40% も）・詳しい数字・メニューを開いた時。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/ride-ui-shots.mjs。OUT で出力先（既定 artifacts/ride-ui/after）。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/ride-ui/after";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };

for (const [name, vp, safe] of [
  ["portrait", { width: 402, height: 680 }, 0],
  ["landscape", { width: 874, height: 342 }, 61],
]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && result.errors.push(`${name}: ${m.text()}`));
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  if (safe) await page.addStyleTag({ content: `:root{--safe-l:${safe}px !important;--safe-r:${safe}px !important;--safe-b:8px !important}` });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await g(() => window.__dev.game.coach?.setOff(true));
  await g(() => window.__dev.game.setPace(2));
  await page.waitForTimeout(2500);
  const shot = async (k) => {
    await page.screenshot({ path: `${out}/${name}-${k}.png` });
    // 押す対象の大きさ（44px 未満を数える）
    result[`${name}-${k}`] = await g(() => {
      const small = [];
      for (const e of document.querySelectorAll(".hud-root button, .ride-status")) {
        if (e.closest(".hidden") || getComputedStyle(e).display === "none") continue;
        const b = e.getBoundingClientRect();
        if (b.width === 0 || b.top > innerHeight || b.left > innerWidth) continue;
        if (b.width < 44 || b.height < 44) small.push(`${(e.textContent || e.className).trim().slice(0, 12)} ${Math.round(b.width)}×${Math.round(b.height)}`);
      }
      return { small };
    });
  };
  await shot("1-ride");
  // 全力で漕いでいる所（脚・体力の ▼ が濃い。44.6）
  await g(() => window.__dev.game.setPace(4));
  await page.waitForTimeout(2500);
  await shot("1b-hard");
  // 全力で脚を使い切った所（脚が尽きた・体力が少ない）
  await g(() => {
    const gm = window.__dev.game;
    gm.setPace(4);
    gm.stamina.legs = 0;
    gm.stamina.exhausted = true;
    gm.stamina.energy = gm.stamina.p.energy * 0.15;
    // 自転車の傷みが 50% を下回った所（3 本目の棒）
    gm.care0 = { ...gm.care };
    for (const k of Object.keys(gm.care)) gm.care[k] = 0.4;
  });
  await page.waitForTimeout(1200);
  await shot("2-tired");
  await g(() => {
    const gm = window.__dev.game;
    gm.stamina.legs = gm.stamina.p.wPrime;
    gm.stamina.exhausted = false;
    gm.stamina.energy = gm.stamina.p.energy * 0.8;
    Object.assign(gm.care, gm.care0);
    gm.setPace(2);
  });
  await page.locator(".ride-status").click();
  await page.waitForTimeout(400);
  await shot("3-details");
  await page.locator(".ride-status").click();
  await page.locator(".menu-btn").click();
  await page.waitForTimeout(400);
  await shot("4-menu");
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
