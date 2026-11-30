// 英語のサポート・問い合わせ・プライバシーの頁の確認（英語の名前の草案 7.6）。縦 402×680 で開き、
// 横にはみ出さないか、日本語の頁とのつなぎ、問い合わせの頁の版の欄（?v=）と英語の知らせを見る。送りはしない。
// 開発サーバーが動いている前提（BASE、既定 http://localhost:5183）。node scripts/legal-en-check.mjs。結果は artifacts/lang/legal。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/lang/legal";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2 })).newPage();
const result = { errors: [], pages: {} };
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && result.errors.push(m.text()));

for (const name of ["support", "contact", "privacy"]) {
  const q = name === "contact" ? "?v=0.1.0" : "";
  const res = await page.goto(`${base}/legal/en/${name}.html${q}`);
  await page.waitForLoadState("networkidle");
  const r = (result.pages[name] = { status: res?.status() });
  r.lang = await page.evaluate(() => document.documentElement.lang);
  r.overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  r.icon = await page.evaluate(() => document.querySelector("header .icon")?.naturalWidth > 0);
  r.css = await page.evaluate(() => getComputedStyle(document.body).fontFamily !== "" && !!document.styleSheets.length);
  r.japanese = await page.evaluate(() => (document.body.innerText.match(/[぀-ヿ一-鿿]+/g) ?? []).filter((t) => t !== "日本語"));
  r.jaLink = await page.evaluate(() => document.querySelector('nav a[lang="ja"]')?.getAttribute("href"));
  if (name === "contact") {
    r.appInfo = await page.inputValue("#appInfo");
    await page.fill("#body", "abc");
    await page.click("#send");
    r.tooShort = await page.innerText("#result");
  }
  await page.screenshot({ path: `${out}/en-${name}.png`, fullPage: true });
}
// 日本語の頁から英語へ
await page.goto(`${base}/legal/support.html`);
result.jaToEn = await page.evaluate(() => document.querySelector('nav a[lang="en"]')?.getAttribute("href"));
result.jaFaqLang = await page.evaluate(() => document.body.innerText.includes("言語 / Language"));
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
