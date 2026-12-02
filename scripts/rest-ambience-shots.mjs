// ペースの列の「休む」（自販機・はらごしらえ）と、BGM をやめて足した環境音（雑踏・歩行者信号の誘導音・小鳥）の確かめ（2026-12-02）。
// 横 874×342＋左右 61px で、島のはじめの所から:
//   1. ペースの列に「休む」が出ているか（撮る）。押すと自販機・はらごしらえの列が出るか（撮る）
//   2. 「自販機」を押すと、いちばん近い自販機へ向かい、着いて止まり、自動で頼むか（restGoal → restAction。撮る）
//   3. 環境音の材料（雑踏・誘導音・小鳥）と、BGM が鳴っていないこと（music の出口の大きさ 0）
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/rest-ambience-shots.mjs。結果は artifacts/rest-ambience。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/rest-ambience";
const kind = process.env.KIND || "vending";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root{--safe-l:61px;--safe-r:61px}" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(1500);
// 自転車店の札が出るのを待ち、「配達に戻る」で道へ出る
await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
await page.waitForTimeout(500);
await page.locator(".rest-card .delivery-buttons .btn").first().click().catch(() => {});
await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
await page.waitForTimeout(800);
// はじめの説明の吹き出しを閉じる
for (let i = 0; i < 4; i++) await g(() => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.offsetParent)?.click());
const r = { errors };
r.bar = await g(() => {
  const b = document.querySelector(".rest-btn");
  const rc = b?.getBoundingClientRect();
  return { shown: !!b && !b.classList.contains("hidden"), rect: rc && [rc.x, rc.y, rc.width, rc.height].map(Math.round), vw: innerWidth };
});
await page.screenshot({ path: `${out}/1-pace-bar.png` });
await page.locator(".rest-btn").tap();
await page.waitForTimeout(300);
r.pick = await g(() => {
  const p = document.querySelector(".rest-pick");
  return { open: !!p && !p.classList.contains("hidden"), buttons: [...(p?.querySelectorAll("button") ?? [])].map((b) => { const rc = b.getBoundingClientRect(); return [b.textContent, Math.round(rc.x), Math.round(rc.y), Math.round(rc.right)]; }) };
});
await page.screenshot({ path: `${out}/2-rest-pick.png` });
await page.locator(".rest-pick-btn").nth(kind === "vending" ? 0 : 1).tap();
await page.waitForTimeout(300);
r.goal = await g(() => {
  const gm = window.__dev.game;
  const st = gm.restGoal;
  const p = gm.ride.pose();
  return st ? { kind: st.kind, name: st.name, dist: Math.round(Math.hypot(st.roadX - p.x, st.roadZ - p.z)), flash: document.querySelector(".flash")?.textContent ?? null } : { none: true, flash: document.querySelector(".hud-flash, .flash")?.textContent ?? null };
});
await page.screenshot({ path: `${out}/3-heading.png` });
// 着いて自動で頼むまで（最大 120 秒）。途中の環境音の材料も取る
const amb = [];
const t0 = Date.now();
while (Date.now() - t0 < 120000) {
  const s = await g(() => {
    const gm = window.__dev.game;
    return { action: !!gm.restAction, goal: !!gm.restGoal, speed: +gm.ride.speed.toFixed(1), amb: gm.ambience(false), music: gm.sound.stats().musicOut ?? null };
  });
  amb.push(s);
  if (s.action || !s.goal) break;
  await page.waitForTimeout(1000);
}
r.arrive = amb.at(-1);
r.seconds = Math.round((Date.now() - t0) / 1000);
r.ambience = {
  crowdMax: Math.max(...amb.map((a) => a.amb.crowd)),
  signalSeen: amb.filter((a) => a.amb.pedSignal).map((a) => a.amb.pedSignal).slice(0, 5),
  birdsMax: Math.max(...amb.map((a) => a.amb.birds)),
  musicOut: [...new Set(amb.map((a) => a.music))],
};
await page.screenshot({ path: `${out}/4-arrived.png` });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/5-resting.png` });
// 信号機の数と、点けて切ったラジオで BGM が戻らないこと
r.signals = await g(() => window.__dev.view.realSigns?.stats ?? null);
r.radioOff = await g(async () => {
  const s = window.__dev.game.sound;
  await s.start();
  s.setRadio("chill");
  s.setRadio(null);
  await new Promise((ok) => setTimeout(ok, 1500));
  const st = s.stats();
  return { musicOut: st.musicOut, musicScene: st.music?.scene ?? null };
});
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
