// 夜の窓の明かり（2026-12-03 のユーザーの指定）: 21 時・1 時半・3 時半・昼を撮る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。node scripts/window-lights-shots.mjs。結果は artifacts/window-lights/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = "artifacts/window-lights";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const errors = [];
for (const t of (process.env.HOURS ?? "21,1.5,3.5,13").split(",").map(Number)) {
  const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await p.routeWebSocket(/.*/, () => {});
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=${t}&weather=clear&touch=1`);
  await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
  await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
  await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
  await p.click(".join-card .join-choice").catch(() => {});
  await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
  await p.evaluate(() => window.__dev.game.phone.setOpen(false, false));
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${out}/h${String(t).replace(".", "_")}.png` });
  await p.context().close();
}
console.log(JSON.stringify({ errors }));
await b.close();
