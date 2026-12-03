// 初めて車に乗った時の説明（2026-12-03 のユーザーの指定）: 中古の軽自動車に乗ると説明役が出るか。2 枚目（パトカー）を撮る。
// MAP_BASE（既定 5180）。node scripts/car-guide-check.mjs。結果は artifacts/car-errand/guide-*.png
import { chromium } from "@playwright/test";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
await p.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000 }).catch(() => {});
await p.evaluate(() => { const gm = window.__dev.game; gm.coach?.setOff(true); gm.phone.setOpen(false, false); gm.wallet = 20000; gm.buyUsedCar(); gm.ridePersonal(true); });
const shown = await p.waitForSelector(".stage-guide", { timeout: 8000 }).then(() => true).catch(() => false);
await p.screenshot({ path: "artifacts/car-errand/guide-1.png" });
const next = p.locator(".stage-guide button", { hasText: "次へ" }).first();
if (await next.isVisible().catch(() => false)) await next.click();
await p.waitForTimeout(300);
await p.screenshot({ path: "artifacts/car-errand/guide-2.png" });
console.log(JSON.stringify({ shown, text: await p.evaluate(() => document.querySelector(".stage-guide")?.textContent?.slice(0, 120)) }));
await b.close();
