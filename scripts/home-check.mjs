// App Store の草案 6 章の確認: ホーム・設定の画面と、2 つの遊び方（デリバリーライバルズ・サイクリング）の行き来、
// サイクリングのチェックポイント（名所のそばを通る）・ワープ・NPC の配達員。
// 縦 402×680 と横 874×342（左右の安全領域 61px）。保存の無い新しい端末として開く。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
// node scripts/home-check.mjs。結果は artifacts/home。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/home";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";
const q = "title=1&time=11&weather=clear&touch=1";

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const r = (result[name] = {});
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${name}: ${m.text()}`));
  const style = () => (name === "landscape" ? page.addStyleTag({ content: SAFE }) : null);
  const snap = (n) => page.screenshot({ path: `${out}/${name}-${n}.png` });
  // ボタンを押す（ほかの札が上に重なっていても押す。重なっていたかは covered に残す）
  const press = async (sel, text) => {
    const hit = await page.evaluate(
      ({ sel, text }) => {
        const b = [...document.querySelectorAll(sel)].find((e) => !text || e.textContent.includes(text));
        if (!b) return "none";
        const rc = b.getBoundingClientRect();
        const top = document.elementFromPoint(rc.left + rc.width / 2, rc.top + rc.height / 2);
        b.click();
        return b.contains(top) ? "ok" : `covered by ${top?.className}`;
      },
      { sel, text },
    );
    (r.covered ??= []).push(`${sel} ${text ?? ""}: ${hit}`);
  };
  const home = async () => {
    // オープニング（App Store の草案 7.1）が出ていれば、読み終えるのを待って触れて閉じる
    if (await page.locator(".opening").count()) {
      await page.waitForSelector(".opening-status.ready", { timeout: 240000 });
      await page.locator(".opening").click();
      await page.waitForSelector(".opening", { state: "detached", timeout: 30000 });
    }
    await page.waitForSelector(".title-screen:not(.hidden)", { timeout: 240000 });
    await style();
    await page.waitForTimeout(300);
    return page.evaluate(() => ({
      head: document.querySelector(".home-head")?.innerText,
      cards: [...document.querySelectorAll(".home-mode")].map((c) => ({ text: c.innerText.split("\n").filter(Boolean), hidden: c.classList.contains("hidden"), over: c.getBoundingClientRect().bottom > innerHeight })),
      foot: [...document.querySelectorAll(".home-foot .btn")].map((b) => b.textContent),
      world: !!document.querySelector(".title-world"),
      scroll: document.querySelector(".title-screen").scrollHeight > innerHeight + 1,
    }));
  };
  // 1. 新しい端末で開く: ホーム（既定はデリバリーライバルズ）
  await page.goto(`${base}/?${q}`);
  r.home1 = await home();
  await snap("1-home");
  // 2. 設定の画面
  await page.locator(".home-foot .btn", { hasText: "設定" }).click();
  await page.waitForTimeout(300);
  r.settings = await page.evaluate(() => ({
    rows: [...document.querySelectorAll(".settings-panel .menu-row span:first-child")].map((e) => e.textContent),
    buttons: [...document.querySelectorAll(".settings-buttons .btn")].map((b) => b.textContent),
    above: getComputedStyle(document.querySelector(".settings-panel")).zIndex,
  }));
  await snap("2-settings");
  await page.locator(".settings-panel .stamp-head .btn").click();
  // 3. デリバリーライバルズを始める
  await page.locator(".home-mode-delivery").click();
  await page.locator(".mode-detail .btn", { hasText: "はじめる" }).click();
  await page.waitForFunction(() => window.__dev?.game.ride?.road && window.__dev.state().settled, null, { timeout: 240000, polling: 250 });
  r.delivery = await page.evaluate(() => ({ mode: window.__dev.game.mode, world: window.__dev.view.world.id }));
  await page.evaluate(() => window.__dev.game.coach?.setOff(true));
  await press(".menu-btn");
  await page.waitForTimeout(200);
  r.menu = await page.evaluate(() => [...document.querySelectorAll(".menu .btn")].map((b) => b.textContent));
  await snap("3-delivery-menu");
  // 走っている間の設定: 一時停止する
  await press(".menu .btn", "設定");
  r.pausedInSettings = await page.evaluate(() => window.__dev.game.paused);
  await page.locator(".settings-panel .stamp-head .btn").click();
  r.resumedAfterSettings = await page.evaluate(() => !window.__dev.game.paused);
  // 4. ホームへ → サイクリングを選ぶ（読み込み直して、そのまま始まる）
  await press(".menu-btn");
  await press(".menu .btn", "ホームへ");
  r.home2 = await home();
  await snap("4-home-after-delivery");
  await page.locator(".home-mode-cycling").click();
  await page.locator(".mode-detail .btn", { hasText: /続きから|はじめる/ }).first().click();
  await page.waitForFunction(() => window.__dev?.game?.mode === "cycling" && window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 240000, polling: 250 });
  r.cycling = await page.evaluate(() => ({ mode: window.__dev.game.mode, url: location.search, titleVisible: window.__dev.game.title.visible, paused: window.__dev.game.paused }));
  await style();
  // 5. NPC の配達員（デリバリーライバルズのほかの人）が島の町を走るか
  await page.waitForTimeout(4000);
  r.couriers = await page.evaluate(() => window.__dev.game.traffic.vehicles.filter((v) => v.type === "courier").length);
  // 6. チェックポイント: 名所の近くの道へワープして通り過ぎる（止まらない）
  const lms = await page.evaluate(() => window.__dev.landmarks());
  r.landmarks = lms.map((l) => l.name);
  const lm = lms.find((l) => /時鐘館/.test(l.name)) ?? lms[0];
  await page.evaluate(({ x, z }) => window.__dev.teleport(x + 20, z + 20), lm);
  await page.waitForFunction(() => window.__dev.game.ride?.road, null, { timeout: 60000, polling: 250 });
  await page.evaluate(() => {
    window.__dev.game.ride.speed = 6;
  });
  await page.waitForFunction(() => window.__dev.game.stamps.some((s) => s.poi.startsWith("landmark:")), null, { timeout: 15000, polling: 100 }).catch(() => null);
  await page.waitForTimeout(150);
  r.checkpoint = await page.evaluate(() => ({ stamps: window.__dev.game.stamps.filter((s) => s.poi.startsWith("landmark:")).map((s) => ({ name: s.name, visits: s.visits })), cutin: document.querySelector(".cutin")?.innerText, stop: !!window.__dev.game.stop }));
  await snap("5-checkpoint");
  // 7. チェックポイントの一覧（取った所にワープのボタン）
  await page.evaluate(() => window.__dev.game.openLandmarkBook());
  await page.waitForTimeout(200);
  r.book = await page.evaluate(() => ({ title: document.querySelector(".landmark-book .stamp-title")?.textContent, items: [...document.querySelectorAll(".landmark-book .stamp-item")].map((e) => e.innerText.replace(/\n+/g, " / ")) }));
  await snap("6-checkpoints");
  // ワープ: 取ったチェックポイントの「ワープ」を押す
  const before = await page.evaluate(() => window.__dev.game.ride?.pose());
  await page.locator(".landmark-book .btn", { hasText: "ワープ" }).first().click();
  await page.waitForTimeout(1500);
  r.warp = await page.evaluate((b) => {
    const p = window.__dev.game.ride?.pose();
    return p && b ? { moved: Math.round(Math.hypot(p.x - b.x, p.z - b.z)) } : null;
  }, before);
  // 8. もう一度ホーム（サイクリングの札に記録）
  await page.evaluate(() => window.__dev.game.showTitle());
  r.home3 = await home();
  await snap("7-home-cycling");
  save();
  await page.context().close();
}
await browser.close();
save();
console.log(JSON.stringify(result, null, 2));
