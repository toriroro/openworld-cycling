// 開業のカットインがメニュー・経営の画面より前に出るか（2026-12-03）。経営の画面で開業し、0.5 秒後を撮る。
// MAP_BASE（既定 5180）。node scripts/cutin-front-check.mjs。結果は artifacts/cutin/
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
mkdirSync("artifacts/cutin", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000 });
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
await p.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000 }).catch(() => {});
await p.evaluate(() => { const gm = window.__dev.game; gm.coach?.setOff(true); gm.wallet = 2_000_000; gm.delivered = 40; gm.openCompany(); });
await p.waitForTimeout(500);
await p.locator(".company-open .btn").first().click();
await p.waitForTimeout(500);
await p.screenshot({ path: "artifacts/cutin/open.png" });
const state = await p.evaluate(() => ({ own: !!window.__dev.game.market.own(), cut: document.querySelector(".cutin")?.className, z: getComputedStyle(document.querySelector(".cutin")).zIndex }));
console.log(JSON.stringify({ state, errors }));
await b.close();
