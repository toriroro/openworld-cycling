// 工事中のタワークレーンの腕の先・釣り合いの腕の端が、敷地の中に収まっているかを、島の実際の敷地で数える（町並みの草案 3 章）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。
//   node scripts/crane-check.mjs
//   AT=x,z で起点（既定 375,330）、R で探す半径（既定 3000）、TOWNDAY=N で N 日先の町並み

import { chromium } from "@playwright/test";

const base = process.env.MAP_BASE || "http://localhost:5183";
const [ax, az] = (process.env.AT || "375,330").split(",").map(Number);
const radius = Number(process.env.R || 3000);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&x=${ax}&z=${az}${process.env.TOWNDAY ? `&townday=${process.env.TOWNDAY}` : ""}`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.view.realBuildings, null, { timeout: 240000, polling: 250 });
const res = await page.evaluate(
  async ({ ax, az, radius }) => {
    const { craneLayout } = await import("/src/render/building/styles.ts");
    const { unit } = await import("/src/render/building/mesher.ts");
    const rb = window.__dev.view.realBuildings;
    const D = rb.data.data, n = D.length / 16;
    const out = { cranes: 0, outside: [], sample: [] };
    for (let k = 0; k < n; k++) {
      if (Math.hypot(D[k * 16] - ax, D[k * 16 + 1] - az) > radius) continue;
      const b = rb.now(k);
      if (b.site === undefined || b.floors < 5 || !b.lot) continue;
      // 敷地の u は (cos, sin)。建物の枠の U は front < 0 で逆（styles.ts の site と同じ直し）
      const L = b.front < 0 ? { ...b.lot, u0: -b.lot.u1, u1: -b.lot.u0 } : b.lot;
      const c = craneLayout(b.w / 2, b.d / 2, L, unit(b.seed, 3), unit(b.seed, 4));
      const ends = [c.sgn * (c.len + 0), -c.sgn * c.back].map((d) => (c.alongU ? [c.u + d, c.v] : [c.u, c.v + d]));
      out.cranes++;
      const bad = [[c.u, c.v], ...ends].some(([u, v]) => u < L.u0 - 1e-6 || u > L.u1 + 1e-6 || v < L.v0 - 1e-6 || v > L.v1 + 1e-6);
      if (bad) out.outside.push({ x: b.x, z: b.z, L, c });
      if (out.sample.length < 3) out.sample.push({ x: Math.round(b.x), z: Math.round(b.z), w: b.w, d: b.d, front: b.front, L, c });
    }
    return out;
  },
  { ax, az, radius },
);
console.log(JSON.stringify(res, null, 1));
await browser.close();
