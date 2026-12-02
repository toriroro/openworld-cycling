// 地区の開放（地区の開放の草案。2026-12-02 ユーザーの指定）: 新しく始めた配達で、まだ開いていない地区へ自分だけ入れないか、
// 当たった時に知らせが出るか、届けた件数で地区が開くと通れるようになるかを確かめる。
// 届けた件数は __dev.game を直に書き換え、境の手前へは走行の位置を書き換えて置く。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342。node scripts/area-gate-check.mjs。結果は artifacts/area-gate/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/area-gate";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { steps: [], errors: [] };
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
await page.routeWebSocket(/.*/, () => {});
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => window.__dev.game.coach?.setOff(true));
await page.waitForTimeout(1500);
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));

const look = () =>
  page.evaluate(() => {
    const gm = window.__dev.game;
    return {
      delivered: gm.delivered,
      areas: [...gm.areas],
      areaVisit: [...gm.areaVisit],
      gate: !!gm.ride?.gate,
      tip: document.querySelector(".phone-tip:not(.hidden)")?.textContent ?? null,
      flash: document.querySelector(".flash.show:not(.hidden)")?.textContent ?? null,
      cut: document.querySelector(".cut-in.show:not(.hidden), .cutin.show:not(.hidden)")?.textContent ?? null,
    };
  });

/**
 * 開いていない地区 target の境の手前（通れる所で、道の先 30〜60m が通れない所）を探し、そこに向きを合わせて置き、走らせる。
 * 走る間に通れない所へ入ったか、折り返したか、知らせを記録する
 */
const approach = async (name, target, seconds) => {
  const placed = await page.evaluate((target) => {
    const gm = window.__dev.game;
    const ride = gm.ride;
    const gate = gm.areaGateFn;
    const near = (x, z) => gm.areaAt(x, z);
    const me = ride.pose();
    const at2 = (r, s) => {
      const P = r.points;
      const n = P.length / 3;
      const f = Math.min(n - 1, Math.max(0, (s / r.length) * (n - 1)));
      const i = Math.min(n - 2, Math.floor(f));
      const t = f - i;
      return { x: r.origin[0] + P[i * 3] + (P[i * 3 + 3] - P[i * 3]) * t, z: r.origin[1] + P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * t };
    };
    let best = null;
    for (const r of ride.net.roads.values()) {
      if (r.kind === "cycleway" || r.length < 120) continue;
      const P = r.points;
      const n = P.length / 3;
      const at = (s) => {
        const f = Math.min(n - 1, Math.max(0, (s / r.length) * (n - 1)));
        const i = Math.min(n - 2, Math.floor(f));
        const t = f - i;
        return { x: r.origin[0] + P[i * 3] + (P[i * 3 + 3] - P[i * 3]) * t, z: r.origin[1] + P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * t };
      };
      for (let s = 10; s < r.length - 10; s += 10)
        for (const dir of [1, -1]) {
          const a = at(s);
          const b = at(s + dir * 60);
          if (gate(a.x, a.z) || !gate(b.x, b.z) || near(b.x, b.z) !== target) continue;
          const d = Math.hypot(a.x - me.x, a.z - me.z);
          if (!best || d < best.d) best = { road: r.id, s: Math.max(1, Math.min(r.length - 1, s - dir * 60)), dir, d, x: a.x, z: a.z };
        }
    }
    // 道の途中に境が無ければ（境が接続点の所）、通れない地区へ入る腕を持つ接続点の手前 80m に置く
    if (!best)
      for (const j of ride.net.junctions.values()) {
        const into = j.arms.some((a) => {
          const r = ride.net.roads.get(a.road);
          if (!r) return false;
          const q = at2(r, a.s + a.dir * 25);
          return gate(q.x, q.z) && near(q.x, q.z) === target;
        });
        if (!into) continue;
        for (const a of j.arms) {
          const r = ride.net.roads.get(a.road);
          if (!r || r.kind === "cycleway" || r.length < 100) continue;
          const s0 = a.s + a.dir * 80;
          const p0 = at2(r, s0);
          if (gate(p0.x, p0.z)) continue;
          const d = Math.hypot(p0.x - me.x, p0.z - me.z);
          if (!best || d < best.d) best = { road: r.id, s: s0, dir: -a.dir, d, x: p0.x, z: p0.z, junction: j.id };
        }
      }
    if (!best) return null;
    ride.turn = null;
    ride.upcoming = null;
    ride.setGoal(null);
    ride.pos = { road: best.road, s: best.s, dir: best.dir };
    ride.speed = 6;
    gm.setPace?.(2);
    return best;
  }, target);
  const r = { name, target, placed, entered: false, uTurns0: 0, uTurns: 0, flashes: [] };
  if (!placed) {
    result.steps.push(r);
    save();
    return r;
  }
  r.uTurns0 = await page.evaluate(() => window.__dev.game.ride.uTurns);
  let shot = false;
  for (let t = 0; t < seconds * 4; t++) {
    await page.waitForTimeout(250);
    const v = await page.evaluate(() => {
      const gm = window.__dev.game;
      const p = gm.ride.pose();
      const r = gm.ride;
      return { inGate: gm.areaGateFn(p.x, p.z), at: { road: r.pos.road, s: Math.round(r.pos.s), dir: r.pos.dir, turn: !!r.turn, x: Math.round(p.x), z: Math.round(p.z), v: +r.speed.toFixed(1) }, flash: document.querySelector(".flash.show:not(.hidden)")?.textContent ?? null, uTurns: r.uTurns };
    });
    if (v.inGate && !v.at.turn) {
      r.entered = true;
      (r.inside ??= []).push(v.at);
    }
    r.uTurns = v.uTurns;
    if (v.flash && !r.flashes.includes(v.flash)) r.flashes.push(v.flash);
    if (v.flash && !shot) {
      shot = true;
      await page.screenshot({ path: `${out}/${name}-flash.png` });
    }
  }
  await page.screenshot({ path: `${out}/${name}-end.png` });
  r.end = await look();
  result.steps.push(r);
  save();
  return r;
};

result.start = await look();
await page.screenshot({ path: `${out}/0-start.png` });
// 地図: 開いていない地区が暗く塗られる
await page.evaluate(() => window.__dev.game.toggleMap?.());
await page.waitForTimeout(2000);
await page.screenshot({ path: `${out}/1-map-start.png` });
await page.evaluate(() => window.__dev.game.toggleMap?.());
await page.waitForTimeout(500);

await approach("2-arcade-locked", "arcade", 25);
// 6 件届けると商店街が開く
await page.evaluate(() => (window.__dev.game.delivered = 6));
await page.waitForTimeout(1200);
result.opened = await look();
await page.screenshot({ path: `${out}/3-opened.png` });
await page.waitForTimeout(2500);
result.afterOpen = await look();
await page.screenshot({ path: `${out}/4-after-open.png` });
// 開いた後: 2 と同じ所から走らせ、商店街の中へ入れるか（曲がる腕は既定のまま。入れないなら道の先を選び直す）
{
  const p2 = result.steps[0].placed;
  const r = { name: "5-arcade-open", placed: p2, areasSeen: [] };
  if (p2) {
    await page.evaluate((p2) => {
      const gm = window.__dev.game;
      const ride = gm.ride;
      ride.turn = null;
      ride.upcoming = null;
      ride.pos = { road: p2.road, s: p2.s, dir: p2.dir };
      ride.speed = 6;
      gm.setPace?.(2);
    }, p2);
    for (let t = 0; t < 15 * 4; t++) {
      await page.waitForTimeout(250);
      const v = await page.evaluate(() => {
        const gm = window.__dev.game;
        const u = gm.ride.upcoming;
        // 商店街へ入る腕があれば選ぶ
        if (u && u.selected === null) {
          const i = u.choices.findIndex((c) => {
            const r = gm.ride.net.roads.get(c.arm.road);
            const q = r && window.__dev.game.ride.net.roads.get(c.arm.road);
            if (!q) return false;
            const P = q.points;
            const k = Math.min(P.length / 3 - 1, 5);
            return gm.areaAt(q.origin[0] + P[k * 3], q.origin[1] + P[k * 3 + 2]) === "arcade";
          });
          if (i >= 0) gm.ride.choose(i);
        }
        const p = gm.ride.pose();
        return { area: gm.areaAt(p.x, p.z), closed: u?.closed?.length ?? 0 };
      });
      if (v.area && !r.areasSeen.includes(v.area)) r.areasSeen.push(v.area);
    }
    await page.screenshot({ path: `${out}/5-arcade-open.png` });
  }
  result.steps.push(r);
  save();
}
await approach("6-port-locked", "port", 25);
await page.evaluate(() => window.__dev.game.toggleMap?.());
await page.waitForTimeout(2000);
await page.screenshot({ path: `${out}/7-map-opened.png` });
save();
console.log(JSON.stringify(result, null, 1));
await browser.close();
