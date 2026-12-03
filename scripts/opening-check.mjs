// オープニング・BGM・効果音・設定（音量の系統・ライセンス・サポート・プライバシー）の確認（App Store の草案 3.3・3.4・6 章）。
// 縦 402×680 と横 874×342（左右の安全領域 61px）。保存の無い新しい端末として開く。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
// node scripts/opening-check.mjs。結果は artifacts/opening。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/opening";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, args: ["--autoplay-policy=user-gesture-required"] });
const result = { errors: [] };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const r = (result[name] = {});
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${name}: ${m.text()}`));
  const snap = (n) => page.screenshot({ path: `${out}/${name}-${n}.png` });
  const sound = () => page.evaluate(() => window.__dev.soundInfo());

  // 1. オープニング（読み込み中 → はじめる）
  await page.goto(`${base}/?title=1&time=11&weather=clear&touch=1`);
  if (name === "landscape") await page.addStyleTag({ content: SAFE });
  await page.waitForSelector(".opening", { timeout: 30000 });
  r.loadingText = await page.locator(".opening-status").innerText();
  await snap("1-opening-loading");
  await page.waitForSelector(".opening-status.ready", { timeout: 240000 });
  await page.waitForTimeout(900);
  r.readyText = await page.locator(".opening-status").innerText();
  r.openingBox = await page.evaluate(() => {
    const b = (s) => document.querySelector(s)?.getBoundingClientRect();
    const e = b(".opening-emblem");
    const n = b(".opening-name");
    const st = b(".opening-status");
    return { emblem: [Math.round(e.top), Math.round(e.bottom)], name: [Math.round(n.top), Math.round(n.bottom)], status: [Math.round(st.top), Math.round(st.bottom)], overlap: n.bottom > st.top, h: innerHeight };
  });
  r.soundBefore = await sound();
  await snap("2-opening-ready");
  // 2. 触れる → ホーム。主題と BGM（ホーム）が鳴る
  await page.locator(".opening").click();
  await page.waitForTimeout(3000);
  r.openingGone = (await page.locator(".opening").count()) === 0;
  r.homeVisible = await page.locator(".title-screen:not(.hidden)").count();
  r.soundHome = await sound();
  await snap("3-home");
  // 3. 設定の画面: 音量の系統・ボタンの音・ライセンス・サポート・プライバシー
  await page.locator(".home-foot .btn", { hasText: "設定" }).click();
  await page.waitForTimeout(400);
  r.settingsRows = await page.evaluate(() => [...document.querySelectorAll(".settings-panel .menu-row")].map((e) => e.innerText.split("\n")[0]));
  r.settingsButtons = await page.evaluate(() => [...document.querySelectorAll(".settings-buttons .btn")].map((b) => b.textContent));
  await snap("4-settings");
  await page.evaluate(() => {
    const row = [...document.querySelectorAll(".settings-panel .menu-row")].find((e) => e.innerText.startsWith("BGM"));
    const sel = row.querySelector("select");
    sel.value = "0";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(200);
  r.bgmOff = (await sound()).buses;
  await page.evaluate(() => {
    const row = [...document.querySelectorAll(".settings-panel .menu-row")].find((e) => e.innerText.startsWith("BGM"));
    const sel = row.querySelector("select");
    sel.value = "0.6";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  // 4. ライセンス
  await page.locator(".settings-buttons .btn", { hasText: "ライセンス" }).click();
  await page.waitForTimeout(800);
  r.license = await page.evaluate(() => {
    const t = document.querySelector(".license-panel").innerText;
    return { three: t.includes("three.js authors") && t.includes("MIT"), assets: t.includes("Poly Haven"), len: t.length };
  });
  await snap("5-license");
  await page.locator(".license-panel .btn", { hasText: "閉じる" }).click();
  // サポート・プライバシーは外のブラウザで開く（ここでは押した時に開く URL を見る）
  r.legalUrls = await page.evaluate(() => {
    const seen = [];
    const orig = window.open;
    window.open = (u) => (seen.push(u), null);
    for (const b of document.querySelectorAll(".settings-buttons .btn")) if (b.textContent === "サポート" || b.textContent === "プライバシー") b.click();
    window.open = orig;
    return seen;
  });
  await page.locator(".settings-panel .stamp-head .btn", { hasText: "閉じる" }).click();
  // 5. デリバリーライバルズを始める → 注文を待つ → 受注（効果音・BGM の層が変わる）
  await page.locator(".home-mode-delivery").click();
  await page.locator(".mode-detail .title-buttons .btn").first().click();
  await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  r.soundRide = await sound();
  const took = await page.evaluate(async () => {
    const gm = window.__dev.game;
    for (let i = 0; i < 60; i++) {
      const o = gm.feed?.items?.[0]?.order;
      if (o) {
        gm.acceptFromPhone(o.no);
        return o.no;
      }
      await new Promise((res) => setTimeout(res, 500));
    }
    return null;
  });
  r.took = took;
  await page.waitForTimeout(3000);
  r.soundOrder = await sound();
  await snap("6-order");
  // 6. 届け先へ向かう場面（受け取った事にして）と、期限が少ない時
  r.carry = await page.evaluate(async () => {
    const gm = window.__dev.game;
    const d = gm.deliveries[0];
    if (!d) return null;
    d.phase = "dropoff";
    await new Promise((res) => setTimeout(res, 3000));
    const a = window.__dev.soundInfo().music;
    return { scene: a.scene, notes: a.notes };
  });
  // 7. 効果音を 1 つずつ鳴らす（鳴らせる状態か）
  r.sfx = await page.evaluate(async () => {
    const s = window.__dev.game.sound;
    const out = {};
    for (const n of ["pickup", "deliver", "deliver-fast", "deliver-late", "coin", "stage", "checkpoint", "hit"]) {
      s.play(n);
      await new Promise((res) => setTimeout(res, 250));
      out[n] = Math.round(window.__dev.soundInfo().rms * 1000) / 1000;
    }
    return { played: window.__dev.soundInfo().played, rms: out };
  });
  save();
  await page.context().close();
}

// サポート・プライバシーの頁（開発サーバーでは .html を付けて開く）
{
  const page = await (await browser.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2 })).newPage();
  for (const p of ["support", "privacy"]) {
    await page.goto(`${base}/legal/${p}.html`);
    await page.waitForTimeout(300);
    result[`page-${p}`] = await page.evaluate(() => ({ title: document.title, h1: document.querySelector("h1")?.textContent, css: getComputedStyle(document.body).maxWidth, todo: [...document.body.innerText.matchAll(/【[^】]+】/g)].map((m) => m[0]), overflow: document.documentElement.scrollWidth > innerWidth }));
    await page.screenshot({ path: `${out}/legal-${p}.png`, fullPage: true });
  }
}

await browser.close();
save();
console.log(JSON.stringify(result, null, 2));
