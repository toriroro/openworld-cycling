// 問い合わせの頁の確認（App Store の草案 7.8）。wrangler dev（ビルドした dist、ローカルの D1）か本番に向けて、
// 縦 402×680 で頁を開き、短すぎる内容が断られること、送ると受付番号が出ることを見る。
// BASE（既定 http://127.0.0.1:8791）。本番に向ける時は SEND=0 にすると送らずに頁だけ見る。結果は artifacts/contact。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.BASE || "http://127.0.0.1:8791";
const sendIt = process.env.SEND !== "0";
const out = process.env.OUT || "artifacts/contact";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
const result = { errors: [] };
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && result.errors.push(m.text()));

for (const p of ["support", "privacy"]) {
  await page.goto(`${base}/legal/${p}`);
  result[p] = await page.evaluate(() => ({ status: document.title, links: [...document.querySelectorAll("nav a")].map((a) => a.textContent), todo: /【[^】]+】/.test(document.body.innerText), overflow: document.documentElement.scrollWidth > innerWidth }));
  await page.screenshot({ path: `${out}/${p}.png`, fullPage: true });
}
await page.goto(`${base}/legal/contact?v=0.1.0`);
result.contact = await page.evaluate(() => ({
  appInfo: document.getElementById("appInfo").value,
  trapVisible: document.querySelector(".trap").getBoundingClientRect().left >= 0,
  overflow: document.documentElement.scrollWidth > innerWidth,
}));
await page.screenshot({ path: `${out}/contact-empty.png`, fullPage: true });
await page.fill("#body", "短い");
await page.click("#send");
await page.waitForTimeout(300);
result.short = await page.locator("#result").innerText();
if (sendIt) {
  await page.selectOption("#kind", "bug");
  await page.fill("#body", "確かめの送信です（contact-check）。届け先の前で止まると、届いたことにならない時がある。");
  await page.fill("#replyTo", "check@example.com");
  await page.click("#send");
  await page.waitForFunction(() => /送りました|送れません/.test(document.getElementById("result").textContent), null, { timeout: 15000 });
  result.sent = await page.locator("#result").innerText();
  result.afterReset = await page.evaluate(() => ({ body: document.getElementById("body").value, count: document.getElementById("count").textContent }));
  await page.screenshot({ path: `${out}/contact-sent.png`, fullPage: true });
}
await browser.close();
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
