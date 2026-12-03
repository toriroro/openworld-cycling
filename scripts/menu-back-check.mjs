// メニューから開いた画面の「メニューへ戻る」（2026-12-03 のユーザーの指定）: 装備・経営・順位・マイページを開き、戻るでメニューに戻るか。
// MAP_BASE（既定 5180）。横 874×342＋左右 61px。node scripts/menu-back-check.mjs。結果は artifacts/menu-back/
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = "artifacts/menu-back";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
await p.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000 }).catch(() => {});
await p.evaluate(() => { const gm = window.__dev.game; gm.coach?.setOff(true); gm.phone.setOpen(false, false); });
const res = [];
for (const label of ["装備", "経営", "順位", "マイページ"]) {
  await p.click(".menu-btn");
  await p.waitForTimeout(300);
  const tile = p.locator(".menu button", { hasText: label }).first();
  if (!(await tile.isVisible().catch(() => false))) { res.push({ label, tile: false }); await p.click(".menu-btn"); continue; }
  await tile.click();
  await p.waitForTimeout(600);
  const back = await p.locator(".menu-back:not(.hidden)").isVisible().catch(() => false);
  await p.screenshot({ path: `${out}/${label}.png` });
  if (back) await p.click(".menu-back");
  await p.waitForTimeout(300);
  const menu = await p.evaluate(() => window.__dev.game.hud.menuOpen);
  res.push({ label, back, menuAfter: menu });
  await p.evaluate(() => window.__dev.game.hud.toggleMenu(false));
}
console.log(JSON.stringify({ res, errors }));
await b.close();
