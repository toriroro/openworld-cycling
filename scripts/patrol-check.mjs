// 島を巡回するパトカーの確かめ（2026-12-04 のユーザーの指定「突然出現するのではなく、島内を巡回してほしい」）。
// 開発サーバー（MAP_BASE、既定 5180）で配達を走り続け、巡回の台数・範囲の外での動き・車として出た時の自分からの距離を記録する。
// 始めの 3 秒（範囲の中を埋める時）の後に、範囲（500m）の内側で急に出た物が無いかを見る。結果は artifacts/patrol/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/patrol";
const seconds = Number(process.env.RUN_S || 120);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 996, height: 342 } })).newPage();
const r = { errors: [], appear: [], moved: null, samples: [] };
page.on("pageerror", (e) => r.errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.locator(".btn", { hasText: "配達に戻る" }).click({ timeout: 3000 }).catch(() => {});
await page.evaluate(() => {
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.unlockCheckAt = Infinity;
  g.setPace(4);
  // 車として出た瞬間の、自分からの距離を溜める
  const t = g.traffic;
  const seen = new Set();
  window.__appear = [];
  const t0 = performance.now();
  const tick = () => {
    const p = g.ride?.pose();
    for (const v of t.vehicles) if (v.type === "police" && !seen.has(v.id)) {
      seen.add(v.id);
      if (p) window.__appear.push({ s: Math.round((performance.now() - t0) / 100) / 10, d: Math.round(Math.hypot(v.x - p.x, v.z - p.z)) });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const snap = () => page.evaluate(() => window.__dev.game.traffic.patrols.map((p) => ({ ...p, s: Math.round(p.s) })));
const first = await snap();
for (let i = 0; i < seconds / 5; i++) {
  await page.waitForTimeout(5000);
  const s = await page.evaluate(() => {
    const g = window.__dev.game;
    g.paused = false;
    if (g.stop) g.depart?.();
    g.setPace(4);
    return { live: g.traffic.patrols.filter((p) => p.live !== null).length, n: g.traffic.patrols.length, policeCars: g.traffic.vehicles.filter((v) => v.type === "police").length };
  });
  r.samples.push(s);
}
const last = await snap();
r.count = first.length;
r.moved = first.map((p, i) => (p.road !== last[i].road || p.s !== last[i].s ? 1 : 0)).reduce((a, b) => a + b, 0);
// 巡回の 1 台の 650m ほど手前へ移り、近づいてきて車として出るか（出た時の距離）と、範囲の外へ出たら巡回に戻るかを見る
const spot = await page.evaluate(() => {
  const g = window.__dev.game;
  const p = g.traffic.patrols[0];
  const road = g.roads.net.roads.get(p.road);
  const ahead = Math.max(0, Math.min(road.length, p.s + p.dir * 40));
  const pts = road.points;
  const a = pts[Math.min(pts.length - 1, Math.floor((ahead / road.length) * (pts.length - 1)))];
  return { x: a.x, z: a.z };
});
await page.evaluate(({ x, z }) => window.__dev.teleport(x, z), spot);
await page.waitForFunction(() => window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 60000, polling: 250 });
await page.evaluate(() => window.__dev.game.setPace(0));
await page.waitForTimeout(4000);
r.afterTeleport = await page.evaluate(() => {
  const g = window.__dev.game;
  const p = g.ride.pose();
  return g.traffic.vehicles.filter((v) => v.type === "police").map((v) => Math.round(Math.hypot(v.x - p.x, v.z - p.z)));
});
r.appear = await page.evaluate(() => window.__appear);
r.suddenNear = r.appear.filter((a) => a.s > 3 && a.d < 400);
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
await browser.close();
console.log(JSON.stringify({ afterTeleport: r.afterTeleport, errors: r.errors, count: r.count, moved: r.moved, appear: r.appear, suddenNear: r.suddenNear, samples: r.samples.slice(0, 6) }));
