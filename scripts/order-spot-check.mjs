// 自転車の注文が作れない所の点検（島の草案 15.14・15.15）。配達の範囲の走る道に 40m おきに点を置き、
// そこにいる時に配達アプリが自転車の注文（出前）を作れるかを、注文の番号を変えて N 回試す。地区は全部開いた状態。
// - before … 15.14 で直す前の作り方（近くに店があれば店からだけ作る。店が縁にしか無いと作れない）
// - after  … 今の作り方（店から作れなければ丁目・番地から）
// 店までの距離は店の前の道の点まで（受け取りの範囲 200〜800m を見るのと同じ）。どちらかが 1 回も作れなかった点を数え、まとまり（200m の升目）ごとに一覧にする。車の大きい荷・常連の店の注文は見ない。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。WORLD=hokkaido（札幌、既定）か island。結果は artifacts/order-spots/<WORLD>.json。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const WORLD = process.env.WORLD || "hokkaido";
const STEP = Number(process.env.STEP || 40);
const N = Number(process.env.N || 12);
const out = "artifacts/order-spots";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=${WORLD}&fresh=1&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.streetWork && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => window.__dev.setTimeScale(0));

const result = await page.evaluate(
  async ({ STEP, N }) => {
    const D = await import("/src/shared/delivery.ts");
    const W = await import("/src/shared/work-places.ts");
    const gm = window.__dev.game;
    for (const a of gm.areaRules.areas) gm.areas.add(a.id);
    gm.openPts = null;
    gm.delivered = 40;
    const pts = gm.openPoints();
    const sw = gm.streetWork;
    // 建物は走っている所の周りの頁しか読んでいないので、配達の範囲（と店を探す 800m）の頁を全部読む
    const A = gm.deliveryArea;
    await gm.view.world.local.buildings.ensure({ x0: A.x0 - 900, z0: A.z0 - 900, x1: A.x1 + 900, z1: A.z1 + 900 });
    const pages = gm.view.world.local.buildings.loadedPages;
    // 走る道の上の点（配達の範囲の内、開いた地区）
    const samples = [];
    for (const r of gm.roads.net.roads.values()) {
      const P = r.points;
      let carry = 0;
      for (let i = 3; i < P.length; i += 3) {
        const ax = P[i - 3] + r.origin[0], az = P[i - 1] + r.origin[1];
        const bx = P[i] + r.origin[0], bz = P[i + 2] + r.origin[1];
        const L = Math.hypot(bx - ax, bz - az);
        for (let s = carry; s < L; s += STEP) samples.push([ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L, r.name || r.id]);
        carry = (((carry - L) % STEP) + STEP) % STEP;
      }
      // 道の終わり（行き止まりの先など）も入れる
      const n = P.length - 3;
      samples.push([P[n] + r.origin[0], P[n + 2] + r.origin[1], r.name || r.id]);
    }
    const inside = samples.filter(([x, z]) => gm.inDeliveryArea(x, z) && gm.inOpenArea(x, z));
    const seed = 12345;
    const rows = [];
    let shopEdge = 0;
    for (const [x, z, road] of inside) {
      const shops = sw.shopPlaces(x, z, 800, W.MEAL_SIGNS).filter((s) => gm.inOpenArea(s.x, s.z));
      const dist = shops.map((s) => Math.round(Math.hypot(s.x - x, s.z - z)));
      const inRange = dist.filter((d) => d >= D.PICKUP_RANGE[0] && d <= D.PICKUP_RANGE[1]).length;
      if (shops.length && !inRange) shopEdge++;
      let before = 0, after = 0;
      for (let no = 1; no <= N; no++) {
        const old = D.makeOrder(pts, x, z, no, seed, shops.length ? { pickups: shops } : {});
        const now = (shops.length ? D.makeOrder(pts, x, z, no, seed, { pickups: shops }) : null) ?? D.makeOrder(pts, x, z, no, seed, {});
        if (old) before++;
        if (now) after++;
      }
      if (!before || !after) rows.push({ x: Math.round(x), z: Math.round(z), road, shops: dist, inRange, before, after });
    }
    // 200m の升目でまとめ、近い住所の名前を添える
    const cells = new Map();
    for (const r of rows) {
      const k = `${Math.floor(r.x / 200)},${Math.floor(r.z / 200)}`;
      const c = cells.get(k) ?? { x: r.x, z: r.z, n: 0, beforeDead: 0, afterDead: 0, roads: new Set(), shops: r.shops, inRange: r.inRange };
      c.n++;
      if (!r.before) c.beforeDead++;
      if (!r.after) c.afterDead++;
      c.roads.add(r.road);
      cells.set(k, c);
    }
    const near = (x, z) => pts.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b), pts[0]);
    const groups = [...cells.values()].map((c) => {
      const p = near(c.x, c.z);
      return { at: [c.x, c.z], near: `${p.name}（${Math.round(Math.hypot(p.x - c.x, p.z - c.z))}m）`, points: c.n, beforeDead: c.beforeDead, afterDead: c.afterDead, shopsAt: c.shops, shopsInRange: c.inRange, roads: [...c.roads].slice(0, 4) };
    });
    groups.sort((a, b) => b.beforeDead + b.afterDead - (a.beforeDead + a.afterDead));
    return {
      pages,
      samples: inside.length,
      shopOnlyAtEdge: shopEdge,
      beforeDead: rows.filter((r) => !r.before).length,
      afterDead: rows.filter((r) => !r.after).length,
      groups,
    };
  },
  { STEP, N },
);
result.world = WORLD;
result.step = STEP;
result.tries = N;
result.errors = errors;
writeFileSync(`${out}/${WORLD}.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ world: WORLD, pages: result.pages, samples: result.samples, shopOnlyAtEdge: result.shopOnlyAtEdge, beforeDead: result.beforeDead, afterDead: result.afterDead, groups: result.groups.length, errors: errors.length }));
for (const g of result.groups.slice(0, 15)) console.log(JSON.stringify(g));
await browser.close();
