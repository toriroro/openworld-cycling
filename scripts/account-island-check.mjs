// 島の世界でのログインとセーブの同期の確認（2026-12-04 のユーザーの報告「ログインを押した後、この画面から進まなくなり、
// 開き直したらログインはできていたが、これまでのデータがリセットされて初期からスタートする」）。
// A: 島でアカウントを作ってログアウト → B: 別の端末で、島のゲストの保存（所持金）を作ってからログイン →
// ログインの画面が先へ進むまでの時間・ゲストの保存を移すかを聞くか・移した後の所持金・サーバーへ送れたか・読み込み直した後の所持金。
// 先に: npm run build（dist/data/hokkaido は消す）、npm run db:migrate:local、wrangler dev（.claude/launch.json の worker、8791）。
// node scripts/account-island-check.mjs。結果は artifacts/online/island-login。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.API_BASE || "http://localhost:8791";
const out = process.env.OUT || "artifacts/online/island-login";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const errors = [];
const result = { errors };
const id = `isl${Date.now().toString(36)}`.slice(0, 16);
const pw = "check horse 2026";
const URL0 = `${base}/?notitle=1&time=11&weather=clear`;

async function device(name) {
  const context = await browser.newContext({ viewport: { width: 996, height: 342 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  page.on("response", (r) => r.url().includes("/api/save") && (result.saveCalls ??= []).push(`${name} ${r.request().method()} ${r.status()}`));
  page.on("console", (m) => m.type() === "error" && !/status of 40[19]/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  return page;
}
const ready = (page) => page.waitForFunction(() => window.__dev?.game?.loaded && window.__dev.state().ready, null, { timeout: 180000, polling: 250 });
const load = async (page, url = URL0) => {
  await page.goto(url);
  await ready(page);
  // 初めての時の出前アプリを選ぶカード
  await page.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
  await page.click(".join-card .join-choice").catch(() => {});
  await page.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
};
const money = (page) => page.evaluate(() => window.__dev.game.money);
const setMoney = (page, n) =>
  page.evaluate(async (n) => {
    window.__dev.game.money = n;
    await window.__dev.save();
  }, n);
const openAccount = async (page) => {
  // メニュー → 設定 → アカウント（設定の画面の中のボタン）
  await page.click(".menu-btn");
  await page.getByRole("button", { name: "設定", exact: true }).first().click();
  await page.locator(".stamp-book:not(.hidden)").getByRole("button", { name: "アカウント", exact: true }).click();
  await page.waitForTimeout(300);
};
const panel = (page) => page.evaluate(() => document.querySelector(".account").innerText);
const keys = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => /save|sync|auth/.test(k)).sort());
const reloaded = (page) => page.waitForEvent("load", { timeout: 60000 }).then(() => ready(page));

// 1. A: 島でアカウントを作る（ゲストの保存は作らない）→ ログアウト
const A = await device("A");
await load(A, `${URL0}&fresh=1`);
await openAccount(A);
const reg = A.locator(".account-form").nth(1);
await reg.locator("input").nth(0).fill(id);
await reg.locator("input").nth(1).fill(pw);
await reg.locator("input").nth(2).fill(pw);
await reg.getByRole("button", { name: "作ってログイン" }).click();
await A.waitForFunction(() => !document.querySelector(".account .account-error.working"), null, { timeout: 60000 });
await A.waitForTimeout(500);
result.aRegistered = await panel(A);
const out1 = A.getByRole("button", { name: "ログアウト" });
if (await out1.count()) await Promise.all([A.waitForEvent("load", { timeout: 60000 }).catch(() => null), out1.click()]);
await A.close();

// 2. B: 島のゲストで所持金を作る
const B = await device("B");
await load(B);
await setMoney(B, 54321);
result.bGuestMoney = await money(B);
result.bGuestKeys = await keys(B);

// 3. B: ログイン → 先へ進むまでの時間
await openAccount(B);
const lf = B.locator(".account-form").first();
await lf.locator("input").nth(0).fill(id);
await lf.locator("input").nth(1).fill(pw);
const t0 = Date.now();
const nav = B.waitForEvent("load", { timeout: 60000 }).then(() => "reload").catch(() => null);
await lf.getByRole("button", { name: "ログイン" }).click();
const how = await Promise.race([
  nav,
  B.waitForFunction(() => !document.querySelector(".account .account-error.working"), null, { timeout: 60000, polling: 100 }).then(() => "panel"),
]).catch((e) => `stuck: ${e.message.split("\n")[0]}`);
result.loginMs = Date.now() - t0;
result.loginHow = how;
if (how === "reload") await ready(B);
await B.waitForTimeout(800);
result.afterLoginPanel = await panel(B).catch(() => "");
await B.screenshot({ path: `${out}/1-after-login.png` });
const take = B.getByRole("button", { name: "このアカウントへ移す" });
if (await take.count()) {
  result.askedTakeGuest = true;
  await take.click();
  await B.waitForTimeout(1500);
}
result.afterLoginMoney = await money(B);
result.afterLoginKeys = await keys(B);

// 4. B: すぐ送る → サーバーの保存の中身
await B.evaluate(() => window.__dev.setPaused(true));
const send = B.getByRole("button", { name: "今すぐ送る" });
if (await send.count()) {
  await send.click();
  await B.waitForTimeout(2500);
}
result.signedInPanel = await panel(B).catch(() => "");
result.server = await B.evaluate(async () => {
  const a = JSON.parse(localStorage.getItem("owc:auth") ?? "{}");
  const r = await fetch("/api/save?have=-1", { headers: { authorization: `Bearer ${a.token}` } });
  const j = await r.json();
  return { rev: j.rev, worlds: Object.keys(j.data?.worlds ?? {}), islandMoney: j.data?.worlds?.island?.work?.money ?? null };
});

// 5. B: 開き直す → 所持金
await load(B);
result.reopenMoney = await money(B);
await B.screenshot({ path: `${out}/2-reopen.png` });

// 6. C: 別の端末で、島のゲストの保存（所持金 11111）を作ってからログイン。アカウントの保存（54321）もあるので、どちらで続けるかを聞く → 移す
const C = await device("C");
await load(C);
await setMoney(C, 11111);
await openAccount(C);
const cf = C.locator(".account-form").first();
await cf.locator("input").nth(0).fill(id);
await cf.locator("input").nth(1).fill(pw);
await cf.getByRole("button", { name: "ログイン" }).click();
await C.waitForSelector("text=このアカウントへ移す", { timeout: 30000 }).catch(() => null);
result.cPrompt = await panel(C).catch(() => "");
await C.screenshot({ path: `${out}/3-both-saves.png` });
if (await C.getByRole("button", { name: "このアカウントへ移す" }).count()) {
  await C.getByRole("button", { name: "このアカウントへ移す" }).click();
  await C.waitForTimeout(2500);
}
result.cMoney = await money(C);
result.cServer = await C.evaluate(async () => {
  const a = JSON.parse(localStorage.getItem("owc:auth") ?? "{}");
  const j = await (await fetch("/api/save?have=-1", { headers: { authorization: `Bearer ${a.token}` } })).json();
  return { rev: j.rev, islandMoney: j.data?.worlds?.island?.work?.money ?? null };
});
await load(C);
result.cReopenMoney = await money(C);

writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
