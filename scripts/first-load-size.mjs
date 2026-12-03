// 初回の読み込みの量と時間（アプリの奪い合いの草案 16 章、薄い殻）: 保存もキャッシュも無い新しい端末として、
// オープニングの「はじめる」が出るまで・ホームまで・島で走り出すまでに、何をどれだけ読むかを数える。
// 既定は本番（MAP_BASE）。回線を絞る時は SLOW=1（下り 1.6MB/s 相当）。node scripts/first-load-size.mjs。結果は artifacts/first-load/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "https://delivery-rivals.kaerukun-dev.workers.dev";
const out = "artifacts/first-load";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
await page.routeWebSocket(/.*/, () => {});
const cdp = await ctx.newCDPSession(page);
await cdp.send("Network.enable");
if (process.env.SLOW) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: 1.6e6, uploadThroughput: 5e5 });
const reqs = new Map();
const t0 = Date.now();
cdp.on("Network.requestWillBeSent", (e) => reqs.set(e.requestId, { url: e.request.url, start: Date.now() - t0 }));
cdp.on("Network.loadingFinished", (e) => {
  const r = reqs.get(e.requestId);
  if (r) Object.assign(r, { bytes: e.encodedDataLength, end: Date.now() - t0 });
});
const marks = {};
await page.goto(`${base}/?title=1&touch=1`);
await page.waitForSelector(".opening-status.ready", { timeout: 600000 });
marks.openingReady = Date.now() - t0;
await page.locator(".opening").click();
await page.waitForSelector(".title-screen:not(.hidden)", { timeout: 600000 });
marks.home = Date.now() - t0;
await page.waitForTimeout(3000);
marks.homeSettled = Date.now() - t0;
const done = [...reqs.values()].filter((r) => r.bytes != null);
const group = (until) => {
  const g = {};
  for (const r of done.filter((r) => r.start <= until)) {
    const u = new URL(r.url);
    const key = u.pathname.split("/").slice(0, u.pathname.startsWith("/data/") ? 4 : 3).join("/");
    g[key] = g[key] ?? { n: 0, kb: 0 };
    g[key].n++;
    g[key].kb += r.bytes / 1024;
  }
  return Object.fromEntries(Object.entries(g).sort((a, b) => b[1].kb - a[1].kb).map(([k, v]) => [k, { n: v.n, kb: Math.round(v.kb) }]));
};
const sum = (until) => Math.round(done.filter((r) => r.start <= until).reduce((a, r) => a + r.bytes, 0) / 1024);
const top = done.sort((a, b) => b.bytes - a.bytes).slice(0, 25).map((r) => ({ url: r.url.replace(base, ""), kb: Math.round(r.bytes / 1024), start: r.start, end: r.end }));
const result = { base, slow: !!process.env.SLOW, marks, kbToOpeningReady: sum(marks.openingReady), kbToHomeSettled: sum(marks.homeSettled), byPath: group(marks.homeSettled), top };
writeFileSync(`${out}/result${process.env.SLOW ? "-slow" : ""}.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
