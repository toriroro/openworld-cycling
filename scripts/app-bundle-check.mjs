// 素材を入れたアプリの一式（dist-app。scripts/build-app.mjs）が、電波の無い所でも起動して配達できるかの確かめ（docs/app-store-1.0.md 1 章）。
// dist-app を手元の口（BUNDLE_BASE、既定 5192。.claude/launch.json の app-bundle）で配り、ほかのホストへの要求をすべて断つ。
// オープニング → ホーム → デリバリーライバルズ → 1 件目の注文を受けて届けるまで。断った要求（ラジオ・API）の数も出す。
// 使い方: node scripts/build-app.mjs のあと node scripts/app-bundle-check.mjs。結果は artifacts/app-bundle/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.BUNDLE_BASE || "http://localhost:5192";
const out = "artifacts/app-bundle";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [], failedLocal: [], blocked: {} };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 });
const own = new URL(base).host;
await ctx.route("**/*", (route) => {
  const u = new URL(route.request().url());
  if (u.host === own || u.protocol === "data:" || u.protocol === "blob:") return route.continue();
  const key = `${u.host}${u.pathname.split("/").slice(0, 3).join("/")}`;
  r.blocked[key] = (r.blocked[key] ?? 0) + 1;
  return route.abort("internetdisconnected");
});
await ctx.routeWebSocket(/.*/, (ws) => ws.close());
const page = await ctx.newPage();
page.on("pageerror", (e) => r.errors.push(String(e)));
page.on("response", (q) => q.status() >= 400 && new URL(q.url()).host === own && r.failedLocal.push(`${q.status()} ${q.url()}`));
const g = (fn, arg) => page.evaluate(fn, arg);
const sec = (ms) => Math.round(ms / 100) / 10;

const t0 = Date.now();
await page.goto(`${base}/?title=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
r.opening = await page.waitForSelector(".opening-status.ready", { timeout: 240000 }).then(() => sec(Date.now() - t0)).catch(() => null);
await page.screenshot({ path: `${out}/1-opening.png` });
await page.locator(".opening").click();
r.home = await page.waitForSelector(".title-screen:not(.hidden)", { timeout: 30000 }).then(() => sec(Date.now() - t0)).catch(() => null);
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/2-home.png` });
await page.locator(".home-mode-delivery").click();
await page.locator(".mode-detail .title-buttons .btn").first().click();
r.ride = await page.waitForFunction(() => window.__dev?.game?.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 }).then(() => sec(Date.now() - t0)).catch(() => null);
save();
let order = null;
const tRide = Date.now();
while (!order && Date.now() - tRide < 120_000) {
  order = await g(() => window.__dev.game.feed?.items?.[0]?.order?.no ?? null);
  if (!order) await page.waitForTimeout(250);
}
r.order = order;
if (order) {
  await g((no) => {
    const gm = window.__dev.game;
    gm.acceptFromPhone(no);
    gm.deliveryGuide = "route";
    gm.setPace(2);
  }, order);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/3-accepted.png` });
  while (Date.now() - tRide < 600_000) {
    const done = await g(() => {
      const gm = window.__dev.game;
      if (gm.stop) gm.depart();
      if (gm.manual?.pace === 0) gm.setPace(2);
      return gm.delivered >= 1;
    });
    if (done) break;
    await page.waitForTimeout(500);
  }
  r.delivered = (await g(() => window.__dev.game.delivered)) >= 1 ? sec(Date.now() - tRide) : null;
  await page.screenshot({ path: `${out}/4-delivered.png` });
}
save();
await browser.close();
console.log(JSON.stringify(r, null, 2));
