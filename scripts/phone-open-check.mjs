// 配達アプリを開いた時の見出しと右の印の大きさ（配達の草案 44.6）。node scripts/phone-open-check.mjs
import { chromium } from "@playwright/test";
const out = "artifacts/ride-ui/after";
const b = await chromium.launch({ channel: "chrome" });
for (const [n, vp, safe] of [["portrait", { width: 402, height: 680 }, 0], ["landscape", { width: 874, height: 342 }, 61]]) {
  const p = await (await b.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await p.routeWebSocket(/.*/, () => {});
  await p.goto("http://localhost:5180/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1");
  if (safe) await p.addStyleTag({ content: `:root{--safe-l:${safe}px !important;--safe-r:${safe}px !important}` });
  await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000 });
  await p.evaluate(() => window.__dev.game.coach?.setOff(true));
  await p.evaluate(() => window.__dev.game.setPace(2));
  await p.waitForFunction(() => document.querySelector(".phone-head")?.getBoundingClientRect().width > 0, null, { timeout: 60000 });
  await p.evaluate(() => document.querySelector(".phone-head").click());
  await p.waitForTimeout(600);
  const r = await p.evaluate(() => [".phone-head", ".phone-apps-btn"].map((s) => { const e = document.querySelector(s).getBoundingClientRect(); return `${s} ${Math.round(e.width)}x${Math.round(e.height)}`; }));
  console.log(n, r);
  await p.screenshot({ path: `${out}/${n}-5-phone-open.png` });
  await p.close();
}
await b.close();
