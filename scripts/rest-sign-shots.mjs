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
  // 2026-12-02: 看板を柱 1 本の高い物（板の中心 3.85m）にしたので、近くからは少し離れて見上げ、
  // もう 1 枚は道の上の自転車の目の高さ（約 14m 手前）から撮る（road）
  for (const [tag, k, far, out_, ey, ty] of [["front", 1, 6, 1.2, 2.2, 2.9], ["back", -1, 6, 1.2, 2.2, 2.9], ["road", 1, 14, 4.5, 2.0, 2.4]]) {
    const e = { x: s.x + nx * far * k - s.fx * out_, y: s.y + ey, z: s.z + nz * far * k - s.fz * out_ };
    await page.evaluate((c) => (window.__dev.view._cam = c), { e, t: { x: s.x, y: s.y + ty, z: s.z }, fov: 45 });
    await page.waitForTimeout(1500);
    const f = `${out}/${kind}-${tag}.png`;
    await page.screenshot({ path: f });
    console.log(f);
  }
}
await browser.close();
