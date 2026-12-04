// 島の建物を型ごとに近くから撮る（町並みの草案）。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
//   node scripts/townscape-shots.mjs [型の名前で絞る] [型ごとの枚数]
//   AT=x,z で起点（既定は 南3条東3丁目 の辺り）。VIEW=front|street|top。OUT で出力先（既定 artifacts/townscape/shots）。TOWNDAY=N で N 日先の町並み
//   型の名前は今の建物の型。site は工事中、vacant は空き地
// front: 道路側の斜め前、目より少し高い所から。street: 歩道の上、目の高さで建物の並びに沿って。top: 斜め上から

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const only = process.argv[2] && process.argv[2] !== "-" ? process.argv[2].split(",") : null;
const per = Number(process.argv[3] || 2);
const viewKind = process.env.VIEW || "front";
const out = process.env.OUT || "artifacts/townscape/shots";
const [ax, az] = (process.env.AT || "375,330").split(",").map(Number);
const radius = Number(process.env.R || 260);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&x=${ax}&z=${az}${process.env.TOWNDAY ? `&townday=${process.env.TOWNDAY}` : ""}`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.view.realBuildings, null, { timeout: 240000, polling: 250 });
const STYLES = ["house", "oldhouse", "apartment", "mansion", "shop", "oldshop", "tenant", "strip", "office", "tower"];
const list = await page.evaluate(
  ({ ax, az, radius, STYLES }) => {
    const d = window.__dev;
    d.setPaused(true);
    const v = d.view;
    v._f = v.frame.bind(v);
    v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 50, cb) : v._f(e, t, f, cb));
    for (const e of document.body.children) if (e.id !== "view" && !e.contains(document.getElementById("view"))) e.style.visibility = "hidden";
    const data = v.realBuildings.data;
    const D = data.data, R = 16, n = D.length / R;
    const res = [];
    for (let k = 0; k < n; k++) {
      const o = k * R;
      const r = Math.hypot(D[o] - ax, D[o + 1] - az);
      if (r > radius) continue;
      // 今の建物（建て替え・工事中・空き地。町並みの草案 3 章）
      const b = v.realBuildings.now(k);
      const style = b.vacant ? "vacant" : b.site !== undefined ? "site" : b.style;
      res.push({ k, style, base: STYLES[D[o + 12]], x: b.x, z: b.z, w: b.w, d: b.d, h: b.h, angle: b.angle, top: b.top, gap: b.gap, front: b.front, floors: b.floors, site: b.site, r });
    }
    return res.sort((p, q) => p.r - q.r);
  },
  { ax, az, radius, STYLES },
);
const styles = [...new Set(list.map((b) => b.style))].sort();
const count = Object.fromEntries(styles.map((s) => [s, list.filter((b) => b.style === s).length]));
for (const style of styles) {
  if (only && !only.some((o) => style === o)) continue;
  const all = list.filter((b) => b.style === style);
  const m = Math.min(per, all.length);
  const picks = Array.from({ length: m }, (_, k) => all[Math.floor(((k + 0.5) * all.length) / m)]);
  for (const [k, b] of picks.entries()) {
    const zx = -Math.sin(b.angle) * b.front, zz = Math.cos(b.angle) * b.front; // 道路の向き
    const ux = Math.cos(b.angle), uz = Math.sin(b.angle);
    const dist = Math.max(10, b.w * 0.7 + b.h * 0.6);
    let e, t;
    if (viewKind === "top") {
      e = { x: b.x + zx * (b.d / 2 + dist * 0.8) + ux * dist * 0.5, y: b.top + b.h + dist * 0.7, z: b.z + zz * (b.d / 2 + dist * 0.8) + uz * dist * 0.5 };
      t = { x: b.x, y: b.top + b.h * 0.4, z: b.z };
    } else if (viewKind === "street") {
      // 歩道の上（建物の正面から gap + 1.5m）、建物の端から 14m 横から、並びに沿って見る
      const s = b.d / 2 + b.gap + 1.5;
      e = { x: b.x + zx * s - ux * (b.w / 2 + 14), y: b.top + 1.6, z: b.z + zz * s - uz * (b.w / 2 + 14) };
      t = { x: b.x + zx * (b.d / 2) + ux * 4, y: b.top + 2.5, z: b.z + zz * (b.d / 2) + uz * 4 };
    } else {
      e = { x: b.x + zx * (b.d / 2 + dist) + ux * dist * 0.45, y: b.top + 2.6, z: b.z + zz * (b.d / 2 + dist) + uz * dist * 0.45 };
      t = { x: b.x, y: b.top + Math.min(b.h * 0.5, 12), z: b.z };
    }
    await page.evaluate(({ e, t }) => (window.__dev.view._cam = { e, t, fov: 58 }), { e, t });
    await page.waitForTimeout(800);
    await page.waitForFunction(() => window.__dev.state().settled, null, { timeout: 120000, polling: 250 });
    await page.waitForTimeout(1500);
    const name = `${out}/${style}-${viewKind}-${k}.png`;
    await page.screenshot({ path: name });
    console.log(name, b.base, "→", b.style, b.floors, "階", Math.round(b.w), "x", Math.round(b.d), b.site !== undefined ? `工事 ${b.site.toFixed(2)}` : "");
  }
}
console.log(JSON.stringify({ count, errors: errors.slice(0, 5) }));
await browser.close();
