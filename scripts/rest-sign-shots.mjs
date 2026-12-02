// 置き看板（チェーンの店・自転車店・燃料店）を近くから撮る。表（道の側の片方）と裏から。柱が字にかぶっていないかを見る（2026-12-01）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/rest-sign-shots.mjs。OUT で出力先（既定 artifacts/rest-signs）

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/rest-signs";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 874, height: 342 } });
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=12&weather=clear&x=312.5&z=312.5`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.restStops.length, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  const v = window.__dev.view;
  v._f = v.frame.bind(v);
  v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 50, cb) : v._f(e, t, f, cb));
  for (const e of document.body.children) if (e.id !== "view" && !e.contains(document.getElementById("view"))) e.style.visibility = "hidden";
  window.__dev.setPaused(true);
});
const stops = await page.evaluate(() => {
  const q = window.__dev.game.ride.pose();
  const out = {};
  for (const s of [...window.__dev.game.restStops].sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z)))
    if (s.kind !== "vending" && !out[s.kind]) out[s.kind] = { x: s.x, y: s.y, z: s.z, fx: s.fx, fz: s.fz };
  return out;
});
for (const [kind, s] of Object.entries(stops)) {
  // 板の面の法線は道の向き（建物の向き fx, fz と直交）。その向きの両側から撮る
  const nx = -s.fz, nz = s.fx;
  for (const [tag, k] of [["front", 1], ["back", -1]]) {
    const e = { x: s.x + nx * 4.5 * k - s.fx * 1.2, y: s.y + 1.9, z: s.z + nz * 4.5 * k - s.fz * 1.2 };
    await page.evaluate((c) => (window.__dev.view._cam = c), { e, t: { x: s.x, y: s.y + 1.8, z: s.z }, fov: 45 });
    await page.waitForTimeout(1500);
    const f = `${out}/${kind}-${tag}.png`;
    await page.screenshot({ path: f });
    console.log(f);
  }
}
await browser.close();
