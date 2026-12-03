// 注文の取り合い: 一覧の注文がほかの配達員に取られた時の見え方（2026-12-03 のユーザーの指定）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。node scripts/order-race-check.mjs。結果は artifacts/order-race/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = "artifacts/order-race";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
await p.evaluate(() => window.__dev.game.coach?.setOff(true));
await p.evaluate(() => window.__dev.game.phone.setOpen(true, false));
// 一覧が 5 件たまるまで待つ
await p.waitForFunction(() => window.__dev.game.feed.open().length >= 5, null, { timeout: 120000, polling: 500 });
const no = await p.evaluate(() => {
  const f = window.__dev.game.feed;
  const x = f.open()[0];
  x.takeAt = 0;
  return x.order.no;
});
await p.waitForFunction((n) => window.__dev.game.feed.items.find((x) => x.order.no === n)?.takenAt !== undefined, no, { timeout: 5000 });
await p.waitForTimeout(300);
await p.screenshot({ path: `${out}/1-taken.png` });
const row = await p.evaluate(() => { const e = document.querySelector(".phone-item.taken"); return e ? e.querySelector(".phone-remain")?.textContent : null; });
await p.waitForTimeout(2600);
const gone = await p.evaluate((n) => !window.__dev.game.feed.items.some((x) => x.order.no === n), no);
await p.screenshot({ path: `${out}/2-gone.png` });
console.log(JSON.stringify({ no, row, gone, errors }));
await b.close();
