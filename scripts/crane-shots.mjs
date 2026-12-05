// 工事中のタワークレーンを撮る（町並みの草案 3 章）。腕が敷地の外（道路・隣）へ出ていないかを見る。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
//   node scripts/crane-shots.mjs [枚数]
//   VIEW=street,top,above,side で撮る向きを絞る。AT=x,z で起点（既定 375,330）、R で探す半径（既定 900）、TOWNDAY=N で N 日先の町並み。OUT で出力先（既定 artifacts/townscape/crane）
// 5 階以上で足場が立っている（進み具合 0.25 以上）工事中の敷地を近い順に選び、道路の側の目の高さと、上から撮る

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const per = Number(process.argv[2] || 3);
const out = process.env.OUT || "artifacts/townscape/crane";
const [ax, az] = (process.env.AT || "375,330").split(",").map(Number);
const radius = Number(process.env.R || 900);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&x=${ax}&z=${az}${process.env.TOWNDAY ? `&townday=${process.env.TOWNDAY}` : ""}`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.view.realBuildings, null, { timeout: 240000, polling: 250 });
const list = await page.evaluate(
  ({ ax, az, radius }) => {
    const d = window.__dev;
    d.setPaused(true);
    const v = d.view;
    v._f = v.frame.bind(v);
    v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 50, cb) : v._f(e, t, f, cb));
    for (const e of document.body.children) if (e.id !== "view" && !e.contains(document.getElementById("view"))) e.style.visibility = "hidden";
    const D = v.realBuildings.data.data, R = 16, n = D.length / R;
    const res = [];
    for (let k = 0; k < n; k++) {
      const o = k * R;
      const r = Math.hypot(D[o] - ax, D[o + 1] - az);
      if (r > radius) continue;
      const b = v.realBuildings.now(k);
      if (b.site === undefined || b.site < 0.25 || b.floors < 5) continue;
      res.push({ x: b.x, z: b.z, w: b.w, d: b.d, h: b.h, angle: b.angle, top: b.top, gap: b.gap, front: b.front, floors: b.floors, site: b.site, r });
    }
    return res.sort((p, q) => p.r - q.r);
  },
  { ax, az, radius },
);
console.log("クレーンのある工事中", list.length);
for (const [k, b] of list.slice(0, per).entries()) {
  const zx = -Math.sin(b.angle) * b.front, zz = Math.cos(b.angle) * b.front; // 道路の向き
  const ux = Math.cos(b.angle), uz = Math.sin(b.angle);
  const all = {
    // 道路の向かいの歩道から、目の高さで見上げる
    street: { e: { x: b.x + zx * (b.d / 2 + b.gap + 14) - ux * 18, y: b.top + 1.6, z: b.z + zz * (b.d / 2 + b.gap + 14) - uz * 18 }, t: { x: b.x, y: b.top + b.h * 0.7, z: b.z } },
    // 道路の側の高い所から見下ろす（腕と道路の位置が分かる）
    top: { e: { x: b.x + zx * 55 + ux * 25, y: b.top + b.h + 40, z: b.z + zz * 55 + uz * 25 }, t: { x: b.x, y: b.top + b.h * 0.5, z: b.z } },
    // 道路の側から急な角度で見下ろす（囲いと腕の位置を比べる。下が道路の側。真上にすると頁が読み直される）
    above: { e: { x: b.x + zx * 30, y: b.top + b.h + 75, z: b.z + zz * 30 }, t: { x: b.x, y: b.top, z: b.z }, fov: 40 },
    // 横から（道路と平行に。左が道路の側になるとは限らない。腕の長さと道路の位置を比べる）
    side: { e: { x: b.x + ux * 80 + zx * 10, y: b.top + b.h + 10, z: b.z + uz * 80 + zz * 10 }, t: { x: b.x + zx * 5, y: b.top + b.h * 0.7, z: b.z + zz * 5 }, fov: 50 },
  };
  const views = process.env.VIEW ? Object.fromEntries(Object.entries(all).filter(([n]) => process.env.VIEW.split(",").includes(n))) : all;
  for (const [name, { e, t, fov = 58 }] of Object.entries(views)) {
    await page.evaluate(({ e, t, fov }) => (window.__dev.view._cam = { e, t, fov }), { e, t, fov });
    await page.waitForTimeout(800);
    await page.waitForFunction(() => window.__dev?.state().settled, null, { timeout: 120000, polling: 250 });
    await page.waitForTimeout(1500);
    const file = `${out}/crane-${k}-${name}.png`;
    await page.screenshot({ path: file });
    console.log(file, b.floors, "階", Math.round(b.w), "x", Math.round(b.d), `工事 ${b.site.toFixed(2)}`);
  }
}
console.log(JSON.stringify({ errors: errors.slice(0, 5) }));
await browser.close();
