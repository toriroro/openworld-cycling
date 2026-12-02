// 島と札幌を同じ視点で撮り比べる（島の草案 9 章 I-a）。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
// 丁目の真ん中（addresses.json の点）を、真上・斜め・目の高さで撮る。目の高さは起点（丁目の真ん中にいちばん近い道）から道の向きに見る。
//   node scripts/island-shots.mjs            既定の組（店の多い所・住宅の所）
//   PAIRS="island:南1条東1丁目,hokkaido:南1条西3丁目" node scripts/island-shots.mjs
// 出力: artifacts/island/shots/<世界>-<丁目>-<視点>.png

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/island/shots";
mkdirSync(out, { recursive: true });
const BASES = { island: "/data/island/main/", hokkaido: "/data/hokkaido/h2/" };
const pairs = (process.env.PAIRS || "island:南1条東1丁目,hokkaido:南1条西3丁目,island:南3条東3丁目,hokkaido:南9条西7丁目,island:北1条西1丁目,hokkaido:北1条西2丁目")
  .split(",")
  .map((s) => s.split(":"));
const views = (process.env.VIEW || "top,side,eye").split(",");

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
for (const [world, chome] of pairs) {
  const list = await (await fetch(`${base}${BASES[world]}addresses.json`)).json();
  const p = list.find((a) => a.name === chome);
  if (!p) {
    console.log(`${world} に ${chome} が無い`);
    continue;
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/?world=${world}&fresh=1&unlock=all&notitle=1&time=11&weather=clear&x=${p.x}&z=${p.z}`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.evaluate(() => {
    const v = window.__dev.view;
    v._f = v.frame.bind(v);
    v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 45, cb) : v._f(e, t, f, cb));
    // 画面の部品は隠す（3D の描画だけを比べる）
    for (const e of document.body.children) if (e.id !== "view" && !e.contains(document.getElementById("view"))) e.style.visibility = "hidden";
  });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.__dev.setPaused(true));
  const { x, z } = p;
  const gy = await page.evaluate(({ x, z }) => window.__dev.groundAt([[x, z]])[0] ?? window.__dev.rideInfo().y, { x, z });
  // 目の高さ: 起点（丁目の真ん中にいちばん近い道の上）から、道の向きに見る
  const pose = await page.evaluate(() => {
    const q = window.__dev.game.ride.pose();
    return { x: q.x, y: q.y, z: q.z, dx: q.dx, dz: q.dz };
  });
  for (const v of views) {
    const cam =
      v === "top"
        ? { e: { x, y: gy + 170, z: z + 0.01 }, t: { x, y: gy, z }, fov: 50 }
        : v === "eye"
          ? { e: { x: pose.x - pose.dx * 25, y: pose.y + 1.7, z: pose.z - pose.dz * 25 }, t: { x: pose.x + pose.dx * 40, y: pose.y + 3, z: pose.z + pose.dz * 40 }, fov: 60 }
          : { e: { x: x + 90, y: gy + 70, z: z + 90 }, t: { x, y: gy, z }, fov: 55 };
    await page.evaluate((c) => (window.__dev.view._cam = c), cam);
    await page.waitForTimeout(2500);
    const name = `${out}/${world}-${chome}-${v}.png`;
    await page.screenshot({ path: name });
    console.log(name);
  }
  if (errors.length) console.log(world, chome, errors.slice(0, 5));
  await page.close();
}
await browser.close();
