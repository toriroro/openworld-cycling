// 地図の見える範囲と霧（開放の草案 8 章）を撮る: 新しく始めた配達で、始めてすぐと、しばらく走った後の地図（いちばん引いた所と寄った所）、配達アプリで注文を選んだ時の印、受けた注文の届け先の札（残り時間）。
// 横 874×342＋左右 61px。MAP_BASE=http://localhost:5183 OUT=artifacts/map-fog RIDE=60 node scripts/map-fog-shots.mjs
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5183";
const out = process.env.OUT ?? "artifacts/map-fog";
const rideS = Number(process.env.RIDE ?? 60);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.routeWebSocket(/.*/, () => {});
await p.goto(`${base}/?fresh=1&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.evaluate(() => window.__dev.game.coach?.setOff(true));
const openMap = async (name, zoomIn = 0) => {
  await p.evaluate(() => document.querySelector(".minimap").click());
  await p.waitForTimeout(2000);
  for (let i = 0; i < Math.abs(zoomIn); i++) {
    await p.evaluate((lb) => [...document.querySelectorAll(".map-overlay button")].find((e) => e.getAttribute("aria-label") === lb)?.click(), zoomIn > 0 ? "拡大" : "縮小");
    await p.waitForTimeout(500);
  }
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/${name}.png` });
  await p.evaluate(() => window.__dev.game.mapOverlay.close());
  await p.waitForTimeout(400);
};
await openMap("1-start");
// しばらく走る（ふつう。分岐は既定の向き）
await p.evaluate(() => window.__dev.game.setPace(3));
await p.waitForTimeout(rideS * 1000);
await openMap("2-after-ride");
await openMap("3-after-ride-zoom", 2);
// 配達アプリで注文を選ぶ（受け取り・届け先の針は霧の上）
await p.evaluate(() => window.__dev.game.phone.setOpen(true, false));
await p.waitForFunction(() => document.querySelector(".phone-list:not(.phone-pane) .phone-item:not(.gone)"), null, { timeout: 60000 }).catch(() => {});
await p.evaluate(() => document.querySelector(".phone-list:not(.phone-pane) .phone-item:not(.gone)")?.click());
await p.waitForTimeout(400);
await openMap("4-order-selected", -1);
// 受けて、受け取りを済ませたことにして届け先の札（届ける期限までの残り）を見る
await p.evaluate(() => window.__dev.game.phone.setOpen(true, false));
await p.waitForTimeout(300);
await p.evaluate(() => [...document.querySelectorAll(".phone-list:not(.phone-pane) .phone-ok")].find((e) => e.offsetParent && e.textContent.trim() === "受ける")?.click());
await p.waitForTimeout(800);
const picked = await p.evaluate(() => {
  const d = window.__dev.game.deliveries?.[0];
  if (!d) return false;
  if (d.phase === "pickup") d.handoff(window.__dev.game.ride.time, 0);
  return d.phase;
});
await openMap("5-accepted");
await openMap("6-accepted-wide", -1);
writeFileSync(`${out}/result.json`, JSON.stringify({ rideS, picked, errors }, null, 2));
console.log({ picked, errors });
await b.close();
