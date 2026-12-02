// 自転車の注文が作れない所の点検（島の草案 15.14〜15.16）。配達の範囲の走る道に 40m おきと道の終わりに点を置き、
// そこにいる時に配達アプリが自転車の注文（出前）を作れるかを、注文の番号を変えて N 回まで試す。
// - before … 15.14 で直す前の作り方（近くに店があれば店からだけ作る。店が範囲の外だけだと作れない）
// - after  … 今の作り方（店から作れなければ丁目・番地から）
// 店までの距離は店の前の道の点まで（受け取りの範囲 200〜800m を見るのと同じ）。
// 地区の開き方（15.16）: はじめの地区 ＋ ほかの地区のどの組み合わせも（開ける順は遊ぶ人が選ぶので、どの組み合わせにもなりうる）。
// それぞれ、その時に開いている地区の中の点だけを見る（開いていない地区では注文が来ない）。届け先・店も開いた地区の物だけ。
// はじめの 3 件（受け取り 0〜400m・届け先 300〜900m）は、ほかの地区を 1 つまで開いた組み合わせで見る（3 件目までに開けるのは 1 つまで）。
// 作れなかった点を、まとまり（200m の升目）ごとに一覧にする。車の大きい荷・常連の店の注文は見ない。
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
await page.goto(`${base}/?world=${WORLD}&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.streetWork && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => window.__dev.setTimeScale(0));

const result = await page.evaluate(
  async ({ STEP, N }) => {
    const D = await import("/src/shared/delivery.ts");
    const W = await import("/src/shared/work-places.ts");
    const AR = await import("/src/shared/areas.ts");
    const gm = window.__dev.game;
    const rules = gm.areaRules;
    const sw = gm.streetWork;
    const A = gm.deliveryArea;
    // 建物は走っている所の周りの頁しか読んでいないので、配達の範囲（と店を探す 800m）の頁を全部読む
    await gm.view.world.local.buildings.ensure({ x0: A.x0 - 900, z0: A.z0 - 900, x1: A.x1 + 900, z1: A.z1 + 900 });
    const pages = gm.view.world.local.buildings.loadedPages;
    // 走る道の上の点（配達の範囲の内）と、その点の地区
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
    const points = [];
    for (const [x, z, road] of samples) {
      if (!gm.inDeliveryArea(x, z)) continue;
      const area = gm.areaAt(x, z);
      if (!area) continue;
      // 近くの出前の店（どの地区の店か、店の前の道の点までの距離）
      const shops = sw.shopPlaces(x, z, 800, W.MEAL_SIGNS).map((s) => ({ s, area: gm.areaAt(s.x, s.z), d: Math.round(Math.hypot(s.x - x, s.z - z)) }));
      points.push({ x, z, road, area, shops });
    }
    const all = A.points;
    const areaOfPt = new Map(all.map((p) => [p, rules.areaOf(p)]));
    const seed = 12345;
    // N 回までに 1 回でも作れれば true
    const tryMake = (make) => {
      for (let no = 1; no <= N; no++) if (make(no)) return true;
      return false;
    };
    const others = rules.areas.map((a) => a.id).filter((id) => id !== rules.start);
    const sets = [];
    for (let m = 0; m < 1 << others.length; m++) sets.push([rules.start, ...others.filter((_, i) => m & (1 << i))]);
    const near = (x, z) => all.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b), all[0]);
    const cases = [];
    for (const set of sets) {
      const open = new Set(set);
      const pts = all.filter((p) => open.has(areaOfPt.get(p)));
      for (const first of [false, true]) {
        if (first && set.length > 2) continue;
        const range = first ? { pickupRange: AR.FIRST_PICKUP, dropRange: AR.FIRST_DROP } : {};
        let n = 0, beforeDead = 0, afterDead = 0;
        const rows = [];
        for (const p of points) {
          if (!open.has(p.area)) continue;
          n++;
          const shops = p.shops.filter((s) => open.has(s.area)).map((s) => s.s);
          const before = tryMake((no) => D.makeOrder(pts, p.x, p.z, no, seed, { ...(shops.length ? { pickups: shops } : {}), ...range }));
          const after = before || tryMake((no) => (shops.length ? D.makeOrder(pts, p.x, p.z, no, seed, { pickups: shops, ...range }) : null) ?? D.makeOrder(pts, p.x, p.z, no, seed, range));
          if (!before) beforeDead++;
          if (!after) afterDead++;
          if (!after) rows.push({ x: Math.round(p.x), z: Math.round(p.z), road: p.road, shopsAt: p.shops.filter((s) => open.has(s.area)).map((s) => s.d) });
        }
        // 200m の升目でまとめ、近い住所の名前を添える
        const cells = new Map();
        for (const r of rows) {
          const k = `${Math.floor(r.x / 200)},${Math.floor(r.z / 200)}`;
          const c = cells.get(k) ?? { at: [r.x, r.z], points: 0, roads: new Set(), shopsAt: r.shopsAt };
          c.points++;
          c.roads.add(r.road);
          cells.set(k, c);
        }
        const groups = [...cells.values()].map((c) => {
          const q = near(c.at[0], c.at[1]);
          return { at: c.at, near: `${q.name}（${Math.round(Math.hypot(q.x - c.at[0], q.z - c.at[1]))}m）`, points: c.points, shopsAt: c.shopsAt, roads: [...c.roads].slice(0, 4) };
        });
        groups.sort((a, b) => b.points - a.points);
        cases.push({ open: set, first, points: n, beforeDead, afterDead, groups });
      }
    }
    return { pages, samples: points.length, cases };
  },
  { STEP, N },
);
result.world = WORLD;
result.step = STEP;
result.tries = N;
result.errors = errors;
writeFileSync(`${out}/${WORLD}.json`, JSON.stringify(result, null, 2));
const sum = (k, f) => result.cases.filter(f).reduce((s, c) => s + c[k], 0);
const worst = (f) => result.cases.filter(f).sort((a, b) => b.afterDead - a.afterDead)[0];
console.log(JSON.stringify({ world: WORLD, pages: result.pages, samples: result.samples, cases: result.cases.length, errors: errors.length }));
for (const first of [false, true]) {
  const f = (c) => c.first === first;
  const w = worst(f);
  console.log(JSON.stringify({ first, cases: result.cases.filter(f).length, beforeDead: sum("beforeDead", f), afterDead: sum("afterDead", f), casesWithAfterDead: result.cases.filter((c) => f(c) && c.afterDead).length, worst: w && { open: w.open, points: w.points, afterDead: w.afterDead } }));
}
for (const c of result.cases) if (c.beforeDead || c.afterDead) console.log(`${c.first ? "はじめ" : "ふつう"} ${c.open.join("+")}: 点 ${c.points}、直す前 ${c.beforeDead}、今 ${c.afterDead}${c.groups.length ? "  " + c.groups.slice(0, 3).map((g) => `${g.near}×${g.points}[${g.shopsAt}]`).join(" / ") : ""}`);
await browser.close();
