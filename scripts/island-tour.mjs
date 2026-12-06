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
  { name: "港（北から）", start: { x: -500, z: 1540 }, at: { x: -500, z: 1450 }, cam: { e: { x: -350, y: 220, z: 1050 }, t: { x: -450, y: 0, z: 1500 }, fov: 55 } },
  // 森の山（島の草案 15.6・15.7）。rel: 目と注視点の高さを、その点の地面からの高さで書く
  { name: "森の山（町の北の端から）", start: { x: 0, z: -1100 }, at: { x: 0, z: -1100 }, cam: { rel: true, e: { x: 0, y: 14, z: -1000 }, t: { x: 200, y: 25, z: -1520 }, fov: 55 } },
  { name: "森の林道（目の高さ）", start: { x: 150, z: -1350 }, at: { x: 150, z: -1350 }, cam: { rel: true, e: { x: 110, y: 1.7, z: -1300 }, t: { x: 180, y: 4, z: -1400 }, fov: 60 } },
  { name: "森の山（東の肩から）", start: { x: 700, z: -1500 }, at: { x: 700, z: -1500 }, cam: { rel: true, e: { x: 950, y: 30, z: -1350 }, t: { x: 200, y: 20, z: -1520 }, fov: 55 } },
  // 海の家とボート（島の草案 15.12）。目は海側の斜め上から
  { name: "なぎさ町の海の家", start: { x: -1613, z: 1354 }, at: hut, cam: { rel: true, e: { x: hut.x + hut.fx * 22 + hut.fz * 10, y: 7, z: hut.z + hut.fz * 22 - hut.fx * 10 }, t: { x: hut.x, y: 1.5, z: hut.z }, fov: 55 } },
  { name: "なぎさ町のボート", start: { x: -1613, z: 1354 }, at: poolAt, cam: { rel: true, e: { x: poolAt.x + 20, y: 6, z: poolAt.z + 22 }, t: { x: poolAt.x, y: 0.5, z: poolAt.z }, fov: 55 } },
  { name: "なぎさ町の砂浜（目の高さ）", start: { x: -1613, z: 1354 }, at: hut, cam: { rel: true, e: { x: hut.x + hut.fx * 30 - hut.fz * 40, y: 1.7, z: hut.z + hut.fz * 30 + hut.fx * 40 }, t: { x: hut.x, y: 2, z: hut.z }, fov: 60 } },
  // 南西の砂浜となぎさ町（島の草案 15.11）
  { name: "なぎさ町の砂浜（海から）", start: { x: -1613, z: 1354 }, at: { x: -1613, z: 1354 }, cam: { rel: true, e: { x: -1873, y: 30, z: 1614 }, t: { x: -1583, y: 0, z: 1314 }, fov: 55 } },
  { name: "なぎさ町の海沿いの道（目の高さ）", start: { x: -1613, z: 1354 }, at: { x: -1613, z: 1354 }, cam: { rel: true, e: { x: -1606, y: 1.7, z: 1359 }, t: { x: -1661, y: 1.5, z: 1294 }, fov: 60 } },
  { name: "なぎさ町の砂浜（波打ち際から）", start: { x: -1613, z: 1354 }, at: { x: -1613, z: 1354 }, cam: { rel: true, e: { x: -1688, y: 1.7, z: 1419 }, t: { x: -1568, y: 3, z: 1344 }, fov: 60 } },
  // 碁盤の外側（2026-11-30 に外ほど道と建物を少なくした所）: 南東の真上と、北東を斜めに
  { name: "碁盤の外側（南東、上から）", start: { x: 1000, z: 1000 }, at: { x: 875, z: 875 }, cam: { rel: true, e: { x: 880, y: 520, z: 880 }, t: { x: 875, y: 0, z: 875 }, fov: 50 } },
  { name: "碁盤の縁（北東、斜め上から）", start: { x: 900, z: -900 }, at: { x: 900, z: -900 }, cam: { rel: true, e: { x: 1500, y: 260, z: -1500 }, t: { x: 850, y: 0, z: -850 }, fov: 50 } },
  { name: "丘の住宅（東から）", start: { x: -1360, z: -250 }, at: { x: -1490, z: -250 }, cam: { e: { x: -1050, y: 180, z: -100 }, t: { x: -1490, y: 20, z: -250 }, fov: 55 } },
  // オフィス街（15.25）: 南東の斜め上から、中央通の北
  { name: "オフィス街（南東から）", start: { x: 60, z: -400 }, at: { x: 0, z: -400 }, cam: { e: { x: 420, y: 170, z: -60 }, t: { x: -20, y: 20, z: -450 }, fov: 55 } },
  { name: "オフィス街（目の高さ）", start: { x: 8, z: -300 }, at: { x: 8, z: -300 }, cam: { rel: true, e: { x: 9, y: 1.7, z: -150 }, t: { x: 9, y: 25, z: -600 }, fov: 65 } },
  // 東の工業地帯（15.23）
  { name: "東の工業地帯（北から）", start: { x: 1450, z: 0 }, at: { x: 1350, z: 0 }, cam: { e: { x: 1350, y: 260, z: -700 }, t: { x: 1350, y: 0, z: 100 }, fov: 55 } },
  // 南と東の港（15.27）
  { name: "南の港（沖から）", start: { x: -500, z: 1540 }, at: { x: -300, z: 1580 }, cam: { e: { x: -300, y: 260, z: 2450 }, t: { x: -330, y: 0, z: 1600 }, fov: 60 } },
  { name: "南の港の荷役の岸壁", start: { x: -400, z: 1540 }, at: { x: -400, z: 1590 }, cam: { e: { x: -230, y: 45, z: 1700 }, t: { x: -400, y: 4, z: 1590 }, fov: 55 } },
  { name: "南の港の漁船と魚市場", start: { x: -900, z: 1540 }, at: { x: -1000, z: 1600 }, cam: { e: { x: -930, y: 9, z: 1590 }, t: { x: -1040, y: 2, z: 1612 }, fov: 55 } },
  { name: "フェリー乗り場", start: { x: 0, z: 1540 }, at: { x: 15, z: 1640 }, cam: { e: { x: 90, y: 22, z: 1545 }, t: { x: 10, y: 6, z: 1650 }, fov: 55 } },
  { name: "東の港（南東の沖から）", start: { x: 1810, z: 600 }, at: { x: 1850, z: 650 }, cam: { e: { x: 2300, y: 170, z: 1300 }, t: { x: 1840, y: 0, z: 640 }, fov: 55 } },
  { name: "東の港のクレーン（港の道から）", start: { x: 1810, z: 600 }, at: { x: 1850, z: 600 }, cam: { e: { x: 1812, y: 5, z: 450 }, t: { x: 1865, y: 22, z: 600 }, fov: 60 } },
  // 港の中の道（15.27。ユーザーの指定 2026-12-06）: 東の岸壁の前の道（クレーンの脚の間）と、南の魚市場の裏の輪
  { name: "港の中の道・東の岸壁（地上から）", start: { x: 1857, z: 600 }, at: { x: 1857, z: 600 }, cam: { e: { x: 1856, y: 3.5, z: 455 }, t: { x: 1858, y: 6, z: 640 }, fov: 60 } },
  { name: "港の中の道・東の岸壁（上から）", start: { x: 1857, z: 600 }, at: { x: 1857, z: 600 }, cam: { e: { x: 1990, y: 140, z: 330 }, t: { x: 1845, y: 0, z: 620 }, fov: 55 } },
  { name: "港の中の道・魚市場の裏（地上から）", start: { x: -1020, z: 1587 }, at: { x: -1020, z: 1587 }, cam: { e: { x: -860, y: 3.5, z: 1591 }, t: { x: -1040, y: 3, z: 1578 }, fov: 60 } },
  { name: "港の中の道・魚市場の裏（上から）", start: { x: -1020, z: 1587 }, at: { x: -1020, z: 1587 }, cam: { e: { x: -880, y: 110, z: 1760 }, t: { x: -960, y: 0, z: 1570 }, fov: 55 } },
  { name: "東の港（北から）", start: { x: 1810, z: 600 }, at: { x: 1800, z: 650 }, cam: { e: { x: 1750, y: 280, z: -200 }, t: { x: 1820, y: 0, z: 700 }, fov: 55 } },
].filter((s) => !process.env.ONLY || s.name.includes(process.env.ONLY));

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&x=${s.start.x}&z=${s.start.z}`);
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
