// 町の見た目の一斉点検（町の見た目の草案 4 章、App Store の草案 3.5）: 配達の範囲の全部を、区切りごとに移りながら数える。
//  1. 建物のはみ出し: 描いている路面（走る道・走らない車の道）と歩道の上に、建物の壁・部品が人の高さ（面から 2.3m）より低く来ている所。
//     建物の三角形を 0.5m の格子に落とし（面の内側だけ）、面の高さと比べる。屋根・庇など 2.3m より上は「上にかかる」として別に数える。
//     建物と一緒に描く敷地の地面（上向きで面の高さの ±0.5m）が路面・歩道に重なる所も別に数える。
//  2. 歩道の切れ目: 走る道の左右を 2m ごとに、道の端から外へ 0.3〜4m に歩道の面があるか見て、
//     前後に歩道があるのに途切れる所（道の端の 10m・ほかの道の口・トンネルと橋を除く）を数える。
//     片側の歩道が 2〜8 割だけある道の側（混ざっている側）も数える。
// 建物は近くの区画だけ細部まで描くので、点検の間は細部を描く距離を近くの範囲と同じにする。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/field-sweep-check.mjs。結果は artifacts/field-sweep/。
// STEP=m（区切りの間隔、既定 340）、LIMIT=n（区切りの数を絞る）、ONLY=i,j;i,j（区切りの番号）。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/field-sweep";
const STEP = Number(process.env.STEP || 340);
const LIMIT = Number(process.env.LIMIT || Infinity);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
const ready = () => page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && !(window.__dev.view.realBuildings?.pending), null, { timeout: 240000, polling: 250 });
await ready();
const area = await page.evaluate(() => {
  const a = window.__dev.game.deliveryArea;
  return { x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1 };
});
const tiles = [];
for (let i = 0; area.x0 + i * STEP < area.x1; i++)
  for (let j = 0; area.z0 + j * STEP < area.z1; j++) tiles.push({ i, j, cx: area.x0 + (i + 0.5) * STEP, cz: area.z0 + (j + 0.5) * STEP });
const only = process.env.ONLY ? new Set(process.env.ONLY.split(";")) : null;
const todo = tiles.filter((t) => !only || only.has(`${t.i},${t.j}`)).slice(0, LIMIT);
const result = { area, step: STEP, tiles: [], errors };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));

// 1 区切り。ほかのセッションが src を書き換えると開発サーバーが読み込み直し、ページの中身が消える。
// その時は例外になるので、読み込み直してから同じ区切りをやり直す（最大 3 回）
async function runTile(t) {
  const t0 = Date.now();
  await page.evaluate(({ cx, cz }) => {
    const rb = window.__dev.view.realBuildings;
    if (rb) {
      rb.detailRange = rb.nearRange;
      rb.refresh();
    }
    window.__dev.game.teleport(cx, cz);
  }, t);
  const ok = await ready().then(() => true).catch(() => false);
  if (!ok) {
    result.tiles.push({ i: t.i, j: t.j, skipped: true });
    return;
  }
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__dev.setPaused(true));
  await ready().catch(() => null);
  const r = await page.evaluate(
    async ({ cx, cz, half }) => {
      const THREE = await import("/node_modules/.vite/deps/three.js");
      const d = window.__dev;
      const v = d.view;
      v.scene.updateMatrixWorld(true);
      const ox = v.originX, oz = v.originZ;
      const inTile = (x, z) => Math.abs(x - cx) <= half && Math.abs(z - cz) <= half;
      const near = (x, z, m) => Math.abs(x - cx) <= half + m && Math.abs(z - cz) <= half + m;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
      const triangles = (o, fn) => {
        const g = o.geometry;
        const pos = g.getAttribute("position");
        if (!pos) return;
        const idx = g.index;
        const n = idx ? idx.count / 3 : pos.count / 3;
        const groups = g.groups ?? [];
        for (let k = 0; k < n; k++) {
          const i0 = idx ? idx.getX(k * 3) : k * 3, i1 = idx ? idx.getX(k * 3 + 1) : k * 3 + 1, i2 = idx ? idx.getX(k * 3 + 2) : k * 3 + 2;
          a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld);
          b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld);
          c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld);
          if (!near(a.x + ox, a.z + oz, 30) && !near(b.x + ox, b.z + oz, 30) && !near(c.x + ox, c.z + oz, 30)) continue;
          let mat = 0;
          for (const q of groups) if (k * 3 >= q.start && k * 3 < q.start + q.count) mat = q.materialIndex;
          fn([a.x + ox, a.y, a.z + oz, b.x + ox, b.y, b.z + oz, c.x + ox, c.y, c.z + oz], mat);
        }
      };
      // ---- 面（路面・歩道）の 0.5m の格子: 一番上の高さと種類 ----
      const C = 0.5;
      const surf = new Map();
      // 格子の番号（負の座標でも読み戻せるように 50000 を足す）
      const key = (i, j) => (i + 50000) * 1e5 + (j + 50000);
      const unkey = (k) => [Math.floor(k / 1e5) - 50000, (k % 1e5) - 50000];
      const raster = (t, fn) => {
        const [ax, ay, az, bx, by, bz, qx, qy, qz] = t;
        const den = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
        if (Math.abs(den) < 1e-6) return false;
        for (let i = Math.floor(Math.min(ax, bx, qx) / C); i <= Math.floor(Math.max(ax, bx, qx) / C); i++)
          for (let j = Math.floor(Math.min(az, bz, qz) / C); j <= Math.floor(Math.max(az, bz, qz) / C); j++) {
            const x = (i + 0.5) * C, z = (j + 0.5) * C;
            const w0 = ((bz - qz) * (x - qx) + (qx - bx) * (z - qz)) / den;
            const w1 = ((qz - az) * (x - qx) + (ax - qx) * (z - qz)) / den;
            const w2 = 1 - w0 - w1;
            if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
            fn(i, j, w0 * ay + w1 * by + w2 * qy);
          }
        return true;
      };
      const upward = (t) => {
        e1.set(t[3] - t[0], t[4] - t[1], t[5] - t[2]);
        e2.set(t[6] - t[0], t[7] - t[1], t[8] - t[2]);
        e1.cross(e2);
        const len = e1.length();
        return len > 1e-8 && Math.abs(e1.y) / len >= 0.7;
      };
      v.scene.traverseVisible((o) => {
        if (!o.isMesh || o.isInstancedMesh) return;
        let kind = null;
        if (o.name === "road") kind = "road";
        else if (o.name === "real-streets") kind = "street";
        else if (/sidewalk/.test(o.name)) kind = "walk";
        if (!kind) return;
        triangles(o, (t, mat) => {
          if (!upward(t)) return;
          // 走らない道の材質: 0 車の道・1 小道・2 歩道。小道は数えない
          const k = kind === "street" ? (mat === 2 ? "walk" : mat === 0 ? "street" : null) : kind;
          if (!k) return;
          raster(t, (i, j, y) => {
            const cur = surf.get(key(i, j));
            if (!cur || y > cur.y) surf.set(key(i, j), { y, k: cur && cur.k !== k && Math.abs(cur.y - y) < 0.4 ? cur.k : k });
          });
        });
      });
      // ---- 建物の三角形の 0.5m の格子: 壁・部品の一番下、敷地の地面の高さ ----
      const wall = new Map();
      const lot = new Map();
      const minIn = (m, i, j, y) => {
        const k = key(i, j);
        const cur = m.get(k);
        if (cur === undefined || y < cur) m.set(k, y);
      };
      const rb = v.realBuildings;
      let buildingTris = 0;
      if (rb)
        rb.group.traverse((o) => {
          if (!o.isMesh || o.isInstancedMesh || /far/.test(o.name) || !o.visible) return;
          triangles(o, (t) => {
            buildingTris++;
            const y0 = Math.min(t[1], t[4], t[7]);
            const y1 = Math.max(t[1], t[4], t[7]);
            if (upward(t) && y1 - y0 < 0.6) {
              // 上向きで平ら: 屋根・床・敷地の地面。高さで分けるのは面と比べる時
              raster(t, (i, j, y) => minIn(lot, i, j, y));
              return;
            }
            // 壁・斜めの面: 辺に沿って 0.5m ごとに格子へ落とす（真上から見ると線になるため）
            if (!raster(t, (i, j, y) => minIn(wall, i, j, y))) {
              for (const [p, q] of [[0, 3], [3, 6], [6, 0]]) {
                const L = Math.hypot(t[q] - t[p], t[q + 2] - t[p + 2]);
                const n = Math.max(1, Math.ceil(L / 0.25));
                for (let s = 0; s <= n; s++) {
                  const u = s / n;
                  minIn(wall, Math.floor((t[p] + (t[q] - t[p]) * u) / C), Math.floor((t[p + 2] + (t[q + 2] - t[p + 2]) * u) / C), y0);
                }
              }
            }
          });
        });
      // ---- 1. 建物のはみ出し ----
      // 面の内側（上下左右の格子にも面がある）だけを数える。道・歩道の端の 0.5m に立つ壁は数えない
      const hits = { block: [], over: [], lot: [] };
      const lotDy = { under: 0, on: 0 };
      for (const [k, s] of surf) {
        const [i, j] = unkey(k);
        const x = (i + 0.5) * C, z = (j + 0.5) * C;
        if (!inTile(x, z)) continue;
        if (!surf.has(key(i + 1, j)) || !surf.has(key(i - 1, j)) || !surf.has(key(i, j + 1)) || !surf.has(key(i, j - 1))) continue;
        const w = wall.get(k);
        if (w !== undefined && w > s.y - 5 && w < s.y + 2.3) hits.block.push({ x, z, k: s.k, dy: +(w - s.y).toFixed(2) });
        else if (w !== undefined && w >= s.y + 2.3 && w < s.y + 6) hits.over.push({ x, z, k: s.k, dy: +(w - s.y).toFixed(2) });
        const l = lot.get(k);
        if (l !== undefined && Math.abs(l - s.y) < 0.5 && (w === undefined || w > s.y + 2.3)) {
          // 面より上なら見えている（下なら面に隠れる）
          if (l > s.y + 0.003) {
            lotDy.on++;
            hits.lot.push({ x, z, k: s.k, dy: +(l - s.y).toFixed(2) });
          } else lotDy.under++;
        }
      }
      const surfCount = { road: 0, street: 0, walk: 0 };
      for (const [k, s] of surf) {
        const [i, j] = unkey(k);
        if (inTile((i + 0.5) * C, (j + 0.5) * C)) surfCount[s.k]++;
      }
      // ---- 2. 歩道の切れ目 ----
      const walkAt = (x, z) => surf.get(key(Math.floor(x / C), Math.floor(z / C)))?.k === "walk";
      const roadAt = (x, z) => {
        const k = surf.get(key(Math.floor(x / C), Math.floor(z / C)))?.k;
        return k === "road" || k === "street";
      };
      const sideGaps = [];
      const mixed = [];
      let sideSamples = 0;
      for (const road of d.roads.net.roads.values()) {
        if (road.kind === "cycleway") continue;
        const P = road.points, n = P.length / 3, hw = road.width / 2;
        const rox = road.origin[0], roz = road.origin[1];
        let anyIn = false;
        for (let q = 0; q < n && !anyIn; q++) anyIn = inTile(P[q * 3] + rox, P[q * 3 + 2] + roz);
        if (!anyIn) continue;
        const seg = road.length / (n - 1);
        for (const side of [1, -1]) {
          // 道に沿って 2m ごと: 1 歩道あり、0 無し、-1 数えない
          const st = [];
          for (let q = 0; q + 1 < n; q++) {
            const ax = P[q * 3] + rox, az = P[q * 3 + 2] + roz, bx = P[q * 3 + 3] + rox, bz = P[q * 3 + 5] + roz;
            const L = Math.hypot(bx - ax, bz - az);
            if (L < 1e-6) continue;
            const tx = (bx - ax) / L, tz = (bz - az) / L;
            const steps = Math.max(1, Math.round(L / 2));
            for (let s = 0; s < steps; s++) {
              const u = (s + 0.5) / steps;
              const x0 = ax + (bx - ax) * u, z0 = az + (bz - az) * u;
              const sAt = (q + u) * seg;
              // 道の右（-tz, tx）が side 1
              const nx = -tz * side, nz = tx * side;
              let state = 0;
              if (sAt < 10 || road.length - sAt < 10 || road.spans.some((p) => (p.kind === "tunnel" || p.kind === "bridge") && sAt >= p.from - 4 && sAt <= p.to + 4)) state = -1;
              else {
                for (let off = hw + 0.3; off <= hw + 4; off += 0.6) if (walkAt(x0 + nx * off, z0 + nz * off)) state = 1;
                // ほかの道の口（歩道の外側の 1.5m にも路面がある）
                if (state === 0 && roadAt(x0 + nx * (hw + 1.5), z0 + nz * (hw + 1.5))) state = -1;
              }
              st.push({ state, x: x0 + nx * (hw + 1.5), z: z0 + nz * (hw + 1.5), in: inTile(x0, z0) });
            }
          }
          const counted = st.filter((p) => p.state >= 0 && p.in);
          sideSamples += counted.length;
          const yes = counted.filter((p) => p.state === 1).length;
          if (counted.length >= 10 && yes / counted.length > 0.2 && yes / counted.length < 0.8)
            mixed.push({ road: road.id, side, share: +(yes / counted.length).toFixed(2), x: +st[st.length >> 1].x.toFixed(1), z: +st[st.length >> 1].z.toFixed(1), len: counted.length * 2 });
          // 前後に歩道がある「無し」の続き（数えない所はまたいでよい）
          let last = -1;
          for (let q = 0; q < st.length; q++) {
            if (st[q].state !== 1) continue;
            if (last >= 0 && q - last > 1) {
              const run = st.slice(last + 1, q);
              const no = run.filter((p) => p.state === 0);
              if (no.length >= 2 && no.length === run.filter((p) => p.state !== -1).length && run.every((p) => p.state === 0)) {
                const mid = run[run.length >> 1];
                if (mid.in) sideGaps.push({ road: road.id, side, len: run.length * 2, x: +mid.x.toFixed(1), z: +mid.z.toFixed(1) });
              }
            }
            last = q;
          }
        }
      }
      const cluster = (list, cell = 8) => {
        const m = new Map();
        for (const f of list) {
          const k = `${Math.round(f.x / cell)},${Math.round(f.z / cell)}`;
          const c = m.get(k) ?? m.set(k, { x: f.x, z: f.z, k: f.k, n: 0, dy: f.dy }).get(k);
          c.n++;
          if (f.dy !== undefined && f.dy < c.dy) c.dy = f.dy;
        }
        return [...m.values()].sort((p, q) => q.n - p.n);
      };
      const pose = d.rideInfo();
      return {
        at: { x: Math.round(pose.x), z: Math.round(pose.z) },
        buildingTris,
        cell: C,
        surf: surfCount,
        block: { cells: hits.block.length, byKind: hits.block.reduce((o, h) => ((o[h.k] = (o[h.k] ?? 0) + 1), o), {}), places: cluster(hits.block).slice(0, 40) },
        over: { cells: hits.over.length, places: cluster(hits.over).slice(0, 10) },
        lot: { under: lotDy.under, cells: hits.lot.length, byKind: hits.lot.reduce((o, h) => ((o[h.k] = (o[h.k] ?? 0) + 1), o), {}), places: cluster(hits.lot).slice(0, 20) },
        sidewalk: { samples: sideSamples, gaps: sideGaps.sort((p, q) => q.len - p.len), mixed: mixed.sort((p, q) => Math.abs(p.share - 0.5) - Math.abs(q.share - 0.5)) },
      };
    },
    { cx: t.cx, cz: t.cz, half: STEP / 2 },
  );
  await page.evaluate(() => window.__dev.setPaused(false));
  result.tiles.push({ i: t.i, j: t.j, cx: t.cx, cz: t.cz, ms: Date.now() - t0, ...r });
  console.log(`${t.i},${t.j} 建物 ${r.block.cells} 敷地 ${r.lot.cells} 歩道の切れ目 ${r.sidewalk.gaps.length} 混ざり ${r.sidewalk.mixed.length} (${Math.round((Date.now() - t0) / 1000)}s)`);
  save();
}
for (const t of todo) {
  for (let attempt = 0; ; attempt++) {
    try {
      await runTile(t);
      break;
    } catch (e) {
      if (attempt >= 2) throw e;
      console.log(`${t.i},${t.j} やり直し（${String(e).slice(0, 120)}）`);
      await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
      await ready();
    }
  }
}
// 全体の集計
const sum = (f) => result.tiles.reduce((s, t) => s + (t.skipped ? 0 : f(t)), 0);
result.total = {
  tiles: result.tiles.length,
  skipped: result.tiles.filter((t) => t.skipped).length,
  blockCells: sum((t) => t.block.cells),
  blockByKind: result.tiles.reduce((o, t) => {
    for (const [k, n] of Object.entries(t.block?.byKind ?? {})) o[k] = (o[k] ?? 0) + n;
    return o;
  }, {}),
  overCells: sum((t) => t.over.cells),
  lotCells: sum((t) => t.lot.cells),
  surf: result.tiles.reduce((o, t) => {
    for (const [k, n] of Object.entries(t.surf ?? {})) o[k] = (o[k] ?? 0) + n;
    return o;
  }, {}),
  sidewalkGaps: sum((t) => t.sidewalk.gaps.length),
  sidewalkGapM: sum((t) => t.sidewalk.gaps.reduce((s, g) => s + g.len, 0)),
  mixedSides: sum((t) => t.sidewalk.mixed.length),
};
save();
console.log(JSON.stringify(result.total, null, 1));
if (errors.length) console.log(errors.slice(0, 10));
await browser.close();
