// 薄い殻を WebKit（iPhone の WebView と同じ系統のエンジン）で開き、オープニングの「読み込み中」から進むかと、画面の誤りを見る。
// SHELL_BASE（既定 5191）で dist-app を配っておく。node scripts/webkit-shell-check.mjs
import { webkit } from "@playwright/test";
const shell = process.env.SHELL_BASE || "http://localhost:5191";
const browser = await webkit.launch({ headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false })).newPage();
const log = [];
page.on("pageerror", (e) => log.push(`pageerror ${e}`));
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && log.push(`${m.type()} ${m.text()}`));
page.on("requestfailed", (q) => log.push(`failed ${q.url()} ${q.failure()?.errorText}`));
await page.goto(`${shell}/?title=1&touch=1`);
const ok = await page.waitForSelector(".opening-status.ready", { timeout: 90000 }).then(() => true, () => false);
console.log(JSON.stringify({ ok, status: await page.locator(".opening-status").innerText().catch(() => null), log: log.slice(0, 40) }, null, 2));
await page.screenshot({ path: "artifacts/app-shell/webkit-opening.png" });
await browser.close();
