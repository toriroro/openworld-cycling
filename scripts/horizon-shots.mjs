// 海の水平線のちらつきを確かめる（2026-12-01）。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
// 島の海岸に立って沖を見る。続けて何枚か撮り、水平線のあたりの画素が枚ごとに変わるかを数える（ちらつき = 止まった視点で色が変わる）。
//   node scripts/horizon-shots.mjs
// 出力: artifacts/horizon/<向き>-<n>.png と、枚ごとの差の数

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/horizon";
mkdirSync(out, { recursive: true });
const W = 874;
const H = 342;

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=${process.env.TIME || 11}&weather=${process.env.WEATHER || "cloudy"}`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => {
  const v = window.__dev.view;
  v._f = v.frame.bind(v);
  v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 60, cb) : v._f(e, t, f, cb));
  for (const e of document.body.children) if (e.id !== "view" && !e.contains(document.getElementById("view"))) e.style.visibility = "hidden";
});
// 海岸を探す: 島の真ん中から 4 方向へ、描いている面の高さが 0 を下回る最初の所
const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const coasts = await page.evaluate((dirs) => {
  const res = [];
  for (const [dx, dz] of dirs) {
    const pts = [];
    for (let d = 200; d < 3200; d += 20) pts.push([dx * d, dz * d]);
    const t = window.__dev.view.heights;
    const hs = pts.map(([x, z]) => t.height(x, z));
    const i = hs.findIndex((h) => h < 0.3);
    if (i > 0) res.push({ dx, dz, x: pts[i - 1][0], z: pts[i - 1][1], y: Math.max(0, hs[i - 1]) });
  }
  return res;
}, dirs);
console.log("海岸", JSON.stringify(coasts));
await page.waitForTimeout(3000);
for (const c of coasts) {
  const cam = { e: { x: c.x, y: c.y + 1.6, z: c.z }, t: { x: c.x + c.dx * 100, y: c.y + 1.6, z: c.z + c.dz * 100 }, fov: 60 };
  await page.evaluate((c) => (window.__dev.view._cam = c), cam);
  await page.waitForTimeout(2500);
  const tag = `${c.dx},${c.dz}`.replace(/-/g, "m");
  // 止まった視点で 6 枚。違う画素の数を数える（地平線の帯だけ: 画面の中ほど ±40px）
  const diffs = await page.evaluate(async () => {
    const cv = document.getElementById("view");
    const grab = () =>
      new Promise((r) =>
        requestAnimationFrame(() => {
          const t = document.createElement("canvas");
          t.width = cv.width;
          t.height = cv.height;
          const g = t.getContext("2d");
          g.drawImage(cv, 0, 0);
          const y0 = Math.floor(cv.height / 2 - 40);
          r(g.getImageData(0, y0, cv.width, 80).data);
        }),
      );
    let prev = await grab();
    const n = [];
    for (let k = 0; k < 6; k++) {
      // 雲の流れで変わらないよう、カメラをごく少しずつ動かす代わりに同じ所で何フレームか待つ
      await new Promise((r) => setTimeout(r, 120));
      const cur = await grab();
      let d = 0;
      for (let i = 0; i < cur.length; i += 4) if (Math.abs(cur[i] - prev[i]) + Math.abs(cur[i + 1] - prev[i + 1]) + Math.abs(cur[i + 2] - prev[i + 2]) > 24) d++;
      n.push(d);
      prev = cur;
    }
    return n;
  });
  // 少し動く時（漕いでいる時）のちらつき: 0.3m ずつ前へ
  const moving = [];
  for (let k = 0; k < 4; k++) {
    const m = { ...cam, e: { ...cam.e, x: cam.e.x + c.dz * k * 0.3, z: cam.e.z + c.dx * k * 0.3 }, t: { ...cam.t, x: cam.t.x + c.dz * k * 0.3, z: cam.t.z + c.dx * k * 0.3 } };
    await page.evaluate((c) => (window.__dev.view._cam = c), m);
    await page.waitForTimeout(400);
    const name = `${out}/${tag}-${k}.png`;
    await page.screenshot({ path: name });
    moving.push(name);
  }
  console.log(tag, "止めて変わった画素", diffs.join(","), moving[0]);
}
console.log("誤り", errors.slice(0, 5));
await browser.close();
