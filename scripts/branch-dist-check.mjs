// 分岐までの表示が U ターンの枠に収まるか（横 874×342＋左右 61px。2026-12-05 のユーザーの報告「枠からはみ出している」）。開発サーバー（MAP_BASE、既定 5180）。結果は artifacts/hud-dock/branch-dist-*.png
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = "artifacts/hud-dock";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.evaluate(() => window.__dev.game.coach?.setOff(true));
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.waitForTimeout(800);
await p.evaluate(() => window.__dev.game.setPace(2));
await p.waitForFunction(() => document.querySelector(".phone-head")?.getBoundingClientRect().width > 0, null, { timeout: 20000 }).catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 1000 }).catch(() => {});
const shots = [];
for (let i = 0; i < 3; i++) {
  await p.waitForFunction(() => { const e = document.querySelector(".branch"); return e && !e.classList.contains("hidden") && e.classList.contains("docked") && e.querySelector(".choice"); }, null, { timeout: 120000 });
  await p.waitForTimeout(300);
  const m = await p.evaluate(() => {
    const d = document.querySelector(".branch-dist").getBoundingClientRect();
    const u = document.querySelector(".uturn")?.getBoundingClientRect();
    const spans = [...document.querySelectorAll(".branch-dist span")].map((s) => { const r = s.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), s.textContent]; });
    return { dist: [Math.round(d.left), Math.round(d.right), Math.round(d.top), Math.round(d.bottom)], uturn: u && [Math.round(u.left), Math.round(u.right)], spans, phoneOpen: !document.querySelector(".phone")?.classList.contains("closed") };
  });
  shots.push(m);
  await p.screenshot({ path: `${out}/branch-dist-${i}.png` });
  if (i === 0) await p.evaluate(() => window.__dev.game.phone.setOpen(false, false));
  await p.waitForFunction(() => document.querySelector(".branch")?.classList.contains("hidden"), null, { timeout: 120000 }).catch(() => {});
}
console.log(JSON.stringify(shots));
await b.close();
