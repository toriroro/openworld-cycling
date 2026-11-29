// はまなす島の名所と町の所々を撮る（島の草案 15 章）。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
// 名所 6 か所は斜め（名所の点から 70m）、ほかに島の全体を高い所から。出力: artifacts/island/tour/<名前>.png
//   node scripts/island-tour.mjs        ONLY=灯台 のように名前の一部で絞れる

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/island/tour";
mkdirSync(out, { recursive: true });
const file = await (await fetch(`${base}/data/island/landmarks-main.json`)).json();
// 浜の小物（島の草案 15.12）: 2 軒目の海の家と、ボートの溜まり（西寄りの 6 艘）の真ん中
const props = (await (await fetch(`${base}/data/island/props-main.json`)).json()).props;
const hut = props.filter((p) => p.kind === "beachhut")[1];
const pool = props.filter((p) => p.kind === "boat" && p.seed < 200);
const poolAt = { x: pool.reduce((a, p) => a + p.x, 0) / pool.length, z: pool.reduce((a, p) => a + p.z, 0) / pool.length };
const shots = [
  ...file.landmarks.map((l) => {
    const c = l.zone.reduce((a, v, i) => (i % 2 ? { ...a, z: a.z + v } : { ...a, x: a.x + v }), { x: 0, z: 0 });
    const n = l.zone.length / 2;
    return { name: l.name, start: { x: l.x, z: l.z }, at: { x: c.x / n, z: c.z / n }, dist: l.kind === "lighthouse" ? 60 : l.kind === "arcadegate" ? 35 : 75 };
  }),
  { name: "全体（南から）", start: { x: 40, z: -8 }, at: { x: 0, z: -300 }, cam: { e: { x: 200, y: 2600, z: 4600 }, t: { x: 0, y: 0, z: -200 }, fov: 50 } },
  { name: "中心（北東から）", start: { x: 40, z: -8 }, at: { x: 0, z: 0 }, cam: { e: { x: 700, y: 420, z: -900 }, t: { x: 0, y: 0, z: 0 }, fov: 50 } },
  { name: "港（北から）", start: { x: 0, z: 2195 }, at: { x: -500, z: 2100 }, cam: { e: { x: -350, y: 220, z: 1700 }, t: { x: -450, y: 0, z: 2150 }, fov: 55 } },
  // 森の山（島の草案 15.6・15.7）。rel: 目と注視点の高さを、その点の地面からの高さで書く
  { name: "森の山（町の北の端から）", start: { x: 0, z: -1100 }, at: { x: 0, z: -1100 }, cam: { rel: true, e: { x: 0, y: 14, z: -1000 }, t: { x: 200, y: 25, z: -2050 }, fov: 55 } },
  { name: "森の林道（目の高さ）", start: { x: 40, z: -1520 }, at: { x: 40, z: -1520 }, cam: { rel: true, e: { x: 30, y: 1.7, z: -1470 }, t: { x: 180, y: 4, z: -1660 }, fov: 60 } },
  { name: "森の山（東の肩から）", start: { x: 900, z: -2070 }, at: { x: 900, z: -2070 }, cam: { rel: true, e: { x: 1150, y: 30, z: -1850 }, t: { x: 200, y: 20, z: -2050 }, fov: 55 } },
  // 海の家とボート（島の草案 15.12）。目は海側の斜め上から
  { name: "なぎさ町の海の家", start: { x: -2432, z: 1970 }, at: hut, cam: { rel: true, e: { x: hut.x + hut.fx * 22 + hut.fz * 10, y: 7, z: hut.z + hut.fz * 22 - hut.fx * 10 }, t: { x: hut.x, y: 1.5, z: hut.z }, fov: 55 } },
  { name: "なぎさ町のボート", start: { x: -2432, z: 1970 }, at: poolAt, cam: { rel: true, e: { x: poolAt.x + 20, y: 6, z: poolAt.z + 22 }, t: { x: poolAt.x, y: 0.5, z: poolAt.z }, fov: 55 } },
  { name: "なぎさ町の砂浜（目の高さ）", start: { x: -2432, z: 1970 }, at: hut, cam: { rel: true, e: { x: hut.x + hut.fx * 30 - hut.fz * 40, y: 1.7, z: hut.z + hut.fz * 30 + hut.fx * 40 }, t: { x: hut.x, y: 2, z: hut.z }, fov: 60 } },
  // 南西の砂浜となぎさ町（島の草案 15.11）
  { name: "なぎさ町の砂浜（海から）", start: { x: -2432, z: 1970 }, at: { x: -2432, z: 1970 }, cam: { rel: true, e: { x: -2720, y: 30, z: 2260 }, t: { x: -2400, y: 0, z: 1930 }, fov: 55 } },
  { name: "なぎさ町の海沿いの道（目の高さ）", start: { x: -2432, z: 1970 }, at: { x: -2432, z: 1970 }, cam: { rel: true, e: { x: -2425, y: 1.7, z: 1975 }, t: { x: -2480, y: 1.5, z: 1910 }, fov: 60 } },
  { name: "なぎさ町の砂浜（波打ち際から）", start: { x: -2432, z: 1970 }, at: { x: -2432, z: 1970 }, cam: { rel: true, e: { x: -2500, y: 1.7, z: 2030 }, t: { x: -2380, y: 3, z: 1960 }, fov: 60 } },
  { name: "丘の住宅（東から）", start: { x: -1600, z: -1000 }, at: { x: -2000, z: -1100 }, cam: { e: { x: -1450, y: 200, z: -900 }, t: { x: -2000, y: 50, z: -1100 }, fov: 55 } },
].filter((s) => !process.env.ONLY || s.name.includes(process.env.ONLY));

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear&x=${s.start.x}&z=${s.start.z}`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.evaluate(() => {
    const v = window.__dev.view;
    v._f = v.frame.bind(v);
    v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 45, cb) : v._f(e, t, f, cb));
    for (const e of document.body.children) if (e.id !== "view" && !e.contains(document.getElementById("view"))) e.style.visibility = "hidden";
  });
  await page.waitForTimeout(3000);
  const gy = await page.evaluate(({ x, z }) => window.__dev.groundAt([[x, z]])[0] ?? 0, s.at);
  let cam = s.cam ?? { e: { x: s.at.x + s.dist * 0.7, y: gy + s.dist * 0.5, z: s.at.z + s.dist * 0.7 }, t: { x: s.at.x, y: gy + 4, z: s.at.z }, fov: 55 };
  if (cam.rel) {
    const [ge, gt] = await page.evaluate((c) => window.__dev.groundAt([[c.e.x, c.e.z], [c.t.x, c.t.z]]), cam);
    cam = { e: { ...cam.e, y: (ge ?? 0) + cam.e.y }, t: { ...cam.t, y: (gt ?? 0) + cam.t.y }, fov: cam.fov };
  }
  await page.evaluate((c) => (window.__dev.view._cam = c), cam);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/${s.name}.png` });
  console.log(`${out}/${s.name}.png`, errors.length ? errors.slice(0, 3) : "");
  await page.close();
}
await browser.close();
