// オフィス街の前の描画の重さ（島の草案 15.26）。はまなす島の決めた所に止まって、?perf=1 で n 秒のフレーム間隔と描画量を取る。
// 開発サーバーか vite preview が動いている前提（MAP_BASE、既定 5183）。node scripts/office-perf.mjs。結果は OUT（既定 artifacts/island/office）/perf.json。
// 30fps の上限は外す（fps30 = false）。QUALITY=light で軽量、VIEW=phone で横のスマホの大きさ（874×342）。TAG で結果の名前に付ける。

import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/island/office";
const SECONDS = Number(process.env.SECONDS || 8);
const quality = process.env.QUALITY || "standard";
const phone = process.env.VIEW === "phone";
const tag = process.env.TAG || "now";
mkdirSync(out, { recursive: true });

// 島めぐりの撮影と同じ所（scripts/island-tour.mjs）。cam は目と注視点（目は地面からの高さ）
const PLACES = [
  { name: "オフィス街（目の高さ）", at: { x: 8, z: -300 }, cam: { e: { x: 9, y: 1.7, z: -150 }, t: { x: 9, y: 25, z: -600 }, fov: 65 } },
  { name: "オフィス街（南東から）", at: { x: 60, z: -400 }, cam: { abs: true, e: { x: 420, y: 170, z: -60 }, t: { x: -20, y: 20, z: -450 }, fov: 55 } },
  { name: "碁盤の南（比べる所）", at: { x: 8, z: 500 }, cam: { e: { x: 9, y: 1.7, z: 650 }, t: { x: 9, y: 10, z: 300 }, fov: 65 } },
];

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = {};
for (const p of PLACES) {
  const page = await browser.newPage({ viewport: phone ? { width: 874, height: 342 } : { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&perf=1&quality=${quality}&x=${p.at.x}&z=${p.at.z}`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  const [ge, gt] = await page.evaluate((c) => window.__dev.groundAt([[c.e.x, c.e.z], [c.t.x, c.t.z]]), p.cam);
  const cam = p.cam.abs ? p.cam : { e: { ...p.cam.e, y: (ge ?? 0) + p.cam.e.y }, t: { ...p.cam.t, y: (gt ?? 0) + p.cam.t.y }, fov: p.cam.fov };
  await page.evaluate((c) => {
    const v = window.__dev.view;
    v._f = v.frame.bind(v);
    v._cam = c;
    v.frame = (e, t, f, cb) => v._f(v._cam.e, v._cam.t, v._cam.fov ?? 45, cb);
    window.__dev.game.settings.fps30 = false;
  }, cam);
  await page.waitForTimeout(5000);
  await page.evaluate(() => window.__dev.frames(true));
  await page.waitForTimeout(SECONDS * 1000);
  const r = await page.evaluate(() => {
    const d = window.__dev;
    const f = d.frames(true).sort((a, b) => a - b);
    const q = (x) => +(f[Math.floor(x * (f.length - 1))] ?? 0).toFixed(1);
    const s = d.view.stats();
    return { frames: f.length, p50: q(0.5), p95: q(0.95), max: q(1), triangles: s.triangles, calls: s.calls };
  });
  result[p.name] = { ...r, errors: errors.slice(0, 3) };
  console.log(p.name, JSON.stringify(result[p.name]));
  await page.close();
}
await browser.close();

const file = `${out}/perf.json`;
let all = {};
try {
  all = JSON.parse(readFileSync(file, "utf8"));
} catch {}
all[`${tag}-${quality}${phone ? "-phone" : ""}`] = { date: new Date().toISOString(), seconds: SECONDS, places: result };
writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`);
console.log(file);
