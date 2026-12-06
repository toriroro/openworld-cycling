import { chromium } from "@playwright/test";
const base = "http://localhost:5186";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
for (const hour of [11, 20]) {
  await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=${hour}&weather=clear`);
  await page.addStyleTag({ content: ":root{--safe-l:61px;--safe-r:61px}" });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.evaluate(() => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
  await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
  await page.evaluate(() => window.__dev.game.setPace(2));
  await page.waitForTimeout(9000);
  await page.evaluate(() => document.querySelectorAll(".stage-guide, .coach-bubble, .join-card").forEach((e) => (e.style.display = "none")));
  await page.screenshot({ path: `artifacts/codex-models/street-${hour}.png` });
}
console.log(JSON.stringify({ errors }));
await browser.close();
