// 会社の事務所の段ごとの看板を撮る（町並みの草案 5 章）。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
//   node scripts/office-shots.mjs [段を , で絞る]
//   AT=x,z で本社の丁目の位置（既定 375,330）。OUT で出力先（既定 artifacts/townscape/office）。TIME で時刻（既定 11）
// 段: home, floor, floors, site（自社ビルの工事中）, tower

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const only = process.argv[2] ? process.argv[2].split(",") : null;
const out = process.env.OUT || "artifacts/townscape/office";
const [ax, az] = (process.env.AT || "375,330").split(",").map(Number);
const time = process.env.TIME || "11";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=${time}&weather=clear&x=${ax}&z=${az}`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.view.realBuildings, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => {
  const d = window.__dev;
  d.setPaused(true);
  const v = d.view;
  v._f = v.frame.bind(v);
  v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 50, cb) : v._f(e, t, f, cb));
  for (const e of document.body.children) if (e.id !== "view" && !e.contains(document.getElementById("view"))) e.style.visibility = "hidden";
  // 遊びの側からの事務所の指定を、ここで決めた物に差し替える
  const rb = v.realBuildings;
  rb._setTown = rb.setTown.bind(rb);
  rb.setTown = (day) => rb._setTown(day === null ? null : day + (window.__extra ?? 0), window.__office ?? null);
});
const STAGES = [
  ["home", "home", 0],
  ["floor", "floor", 0],
  ["floors", "floors", 0],
  ["site", "tower", 6],
  ["tower", "tower", 60],
];
for (const [label, stage, extra] of STAGES) {
  if (only && !only.includes(label)) continue;
  const b = await page.evaluate(
    async ({ stage, extra, ax, az }) => {
      const m = await import("/src/shared/company-office.ts");
      const rb = window.__dev.view.realBuildings;
      const today = rb.day ?? 145537;
      const at = m.pickOffice(stage, rb.data.data, rb.data.lots, ax, az, today);
      if (!at) return null;
      window.__extra = extra;
      window.__office = { stage, name: "みなと便", color: "#c8432f", office: { stage, x: at.x, z: at.z, since: today } };
      rb._setTown(today + extra, window.__office);
      const k = m.findLot(rb.data.data, at);
      const b = rb.now(k);
      const signs = rb.group.children.filter((c) => c.name === "company-office").length;
      return { signs, x: b.x, z: b.z, w: b.w, d: b.d, h: b.h, top: b.top, angle: b.angle, front: b.front, style: b.style, floors: b.floors, site: b.site };
    },
    { stage, extra, ax, az },
  );
  if (!b) {
    console.log(label, "建物が見つからない");
    continue;
  }
  const zx = -Math.sin(b.angle) * b.front, zz = Math.cos(b.angle) * b.front;
  const ux = Math.cos(b.angle), uz = Math.sin(b.angle);
  const tall = stage === "tower" && b.site === undefined;
  // 正面の斜め上から（手前の電柱・街路樹を越える高さ）
  const isSite = b.site !== undefined;
  const dist = tall ? Math.max(70, b.h * 1.1) : isSite ? 16 : Math.max(16, b.w * 0.8 + Math.min(b.h, 20) * 0.6);
  const lift = tall ? b.h * 0.45 : isSite ? 14 : Math.min(b.h, 14) * 0.6 + 5;
  const e = { x: b.x + zx * (b.d / 2 + dist) + ux * dist * 0.3, y: b.top + lift, z: b.z + zz * (b.d / 2 + dist) + uz * dist * 0.3 };
  const t = { x: b.x + zx * (b.d / 2), y: b.top + (tall ? b.h * 0.6 : Math.min(b.h * 0.45, 7)), z: b.z + zz * (b.d / 2) };
  await page.evaluate(({ e, t }) => (window.__dev.view._cam = { e, t, fov: 58 }), { e, t });
  await page.waitForTimeout(800);
  await page.waitForFunction(() => window.__dev.state().settled, null, { timeout: 120000, polling: 250 });
  await page.waitForTimeout(2000);
  const name = `${out}/${label}${time !== "11" ? `-t${time}` : ""}.png`;
  await page.screenshot({ path: name });
  console.log(name, b.style, b.floors, "階", Math.round(b.w), "x", Math.round(b.d), b.site !== undefined ? `工事 ${b.site.toFixed(2)}` : "", "看板", b.signs);
}
console.log(JSON.stringify({ errors: errors.slice(0, 5) }));
await browser.close();
