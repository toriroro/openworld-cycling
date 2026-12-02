// NPC の言葉の確認（配達の草案 38.2。縦 402×680 タッチ）:
// A. 道端の頼み事の人の前で止まると、配達アプリの札の上に頼む人の顔・立場・言葉（行き先と期限が入る）。
// B. 配達アプリの出前を受けて、店で受け取ると店の人の言葉、届けると受け取る人の言葉（左の札、4.5 秒）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/ux41-check.mjs。結果は artifacts/ux41。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/ux41";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
const snap = (n) => page.screenshot({ path: `${out}/${n}.png` });
const result = { errors };

await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
// 案内は出さない（言葉の札だけを見る）
await g(() => {
  const gm = window.__dev.game;
  gm.coach.setOff(true);
  gm.phone.setOpen(true, false);
  for (const a of ["odori", "eki", "hokudai", "susukino", "east", "west"]) gm.areas.add(a);
  gm.delivered = 40;
});

// A. 頼み事の人の前へ動いて止まる
const found = await g(() => {
  const gm = window.__dev.game;
  const p = gm.ride.pose();
  gm.streetWork.forget();
  gm.streetWork.refresh(p.x, p.z, gm.ride.time, gm.worldUnix());
  const e = [...gm.streetWork.errands].sort((a, b) => Math.hypot(a.roadX - p.x, a.roadZ - p.z) - Math.hypot(b.roadX - p.x, b.roadZ - p.z))[0];
  if (!e) return null;
  gm.teleport(e.roadX, e.roadZ);
  gm.setPace(0);
  return { kind: e.kind, x: e.roadX, z: e.roadZ };
});
result.errand = found;
await page.waitForTimeout(800);
await g(() => {
  const gm = window.__dev.game;
  gm.setPace(0);
  gm.ride.speed = 0;
});
result.requestTalk = await page
  .waitForFunction(() => document.querySelector(".phone-talk")?.textContent ?? null, null, { timeout: 20000, polling: 200 })
  .then((h) => h.jsonValue())
  .catch(() => null);
await snap("1-request");
await g(() => window.__dev.game.closeCardOffer());

// B. 出前を受けて、受け取り・受け渡しの言葉
await g(() => (window.__dev.game.timeScale = 6));
await page.waitForFunction(() => window.__dev.game.feed.items.some((i) => i.order.pickup.kind === "shop" && !i.order.car), null, { timeout: 120000, polling: 250 });
result.order = await g(() => {
  const gm = window.__dev.game;
  const it = gm.feed.items.find((i) => i.order.pickup.kind === "shop" && !i.order.car);
  gm.phone.onAccept(it.order.no);
  return { pickup: it.order.pickup.name, dropoff: it.order.dropoff.name };
});
const toast = (ms) =>
  page
    .waitForFunction(() => window.__dev.game.talkToast?.text ?? null, null, { timeout: ms, polling: 100 })
    .then((h) => h.jsonValue())
    .catch(() => null);
result.pickupTalk = await toast(240000);
await snap("2-pickup");
await page.waitForFunction(() => !window.__dev.game.talkToast?.text, null, { timeout: 20000, polling: 200 }).catch(() => {});
result.dropoffTalk = await toast(300000);
await snap("3-dropoff");
result.toastBox = await g(() => {
  const r = document.querySelector(".talk-toast")?.getBoundingClientRect();
  const ph = document.querySelector(".phone:not(.hidden)")?.getBoundingClientRect();
  return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, overPhone: !!(ph && r.right > ph.left && r.bottom > ph.top && r.top < ph.bottom) } : null;
});
// C. 横 874×342: 言葉の札の置き場所（走りの数字の下。配達アプリ・ペースの列に重ならない）
{
  const lp = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await lp.routeWebSocket(/.*/, () => {});
  lp.on("pageerror", (e) => errors.push(String(e)));
  await lp.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  await lp.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
  result.landscape = await lp.evaluate(async () => {
    const gm = window.__dev.game;
    gm.coach.setOff(true);
    gm.phone.setOpen(true, false);
    const T = await import("/src/shared/talk.ts");
    gm.say(T.talkLine({ scene: "pickup", seed: 5, dest: "北1条西2丁目", count: 2, regularAt: 3 }), 5);
    const box = (s) => document.querySelector(s)?.getBoundingClientRect();
    const r = box(".talk-toast"), ph = box(".phone:not(.hidden)"), pace = box(".pace-bar"), st = box(".ride-status");
    const hit = (a, b) => !!(a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
    return { top: r.top, bottom: r.bottom, right: r.right, overPhone: hit(r, ph), overPace: hit(r, pace), overStatus: hit(r, st) };
  });
  await lp.screenshot({ path: `${out}/4-landscape.png` });
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
