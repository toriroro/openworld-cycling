// 交通の車が横断歩道の上で止まらないかの確かめ（2026-12-04 のユーザーの報告「車が停止線の前で停車するようになっている」。
// 夜の交差点で、交差点を抜けた先の横断歩道をふさいだまま止まっていた。配達の草案 50 章）。
// 開発サーバー（MAP_BASE、既定 5180）で配達を走り続け、0.5 秒ごとに、止まっている車（0.3m/s 未満）の車体が
// 横断歩道（印のある腕の口の外 CROSSWALK_FROM〜CROSSWALK_TO、道の幅いっぱい）に掛かっていないかを数える。
// 入る側（接続点へ向かう車）と出る側（接続点から出てきた車）を分け、同じ車・同じ横断歩道は 1 回と数える。
// 最後に信号のある交差点の近くへ移って止まり、横 996×342（874×342＋左右 61px）で写す。結果は artifacts/crosswalk-stop/。
// 同じ作業ツリーでほかの作業がファイルを書き換えると開発サーバーが頁を読み直すので、読み直されたら仕掛けを置き直し、数は Node の側で足す。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/crosswalk-stop";
const seconds = Number(process.env.RUN_S || 180);
const hour = Number(process.env.HOUR || 18);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 996, height: 342 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=${hour}&weather=clear`);
const ready = async () => {
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.locator(".btn", { hasText: "配達に戻る" }).click({ timeout: 3000 }).catch(() => {});
};

// 0.5 秒ごとに数える仕掛けを置く
const install = () => page.evaluate(async () => {
  const shapeMod = await import("/src/sim/junction-shape.ts");
  const netMod = await import("/src/sim/road-network.ts");
  const CW0 = shapeMod.CROSSWALK_FROM ?? 0.8;
  const CW1 = shapeMod.CROSSWALK_TO ?? 4.8;
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.unlockCheckAt = Infinity;
  g.setPace(4);
  const net = g.roads.net;
  // 横断歩道の四角（中心・道に沿う向き・半分の長さ・半分の幅）。接続点ごとに作って覚える
  const cache = new Map();
  const walksOf = (j) => {
    const key = j.id + "|" + j.arms.length;
    let w = cache.get(key);
    if (w) return w;
    w = [];
    const sh = shapeMod.junctionShape(net, j);
    for (const a of sh.arms) {
      const m = j.cross?.[j.arms.indexOf(a.arm)];
      if (!m) continue;
      const s = a.mouthS + a.arm.dir * ((CW0 + CW1) / 2);
      if (s < 0 || s > a.road.length) continue;
      const p = netMod.sampleRoad(a.road, s);
      w.push({ x: p.x, z: p.z, tx: p.dx, tz: p.dz, half: (CW1 - CW0) / 2, hw: a.hw, ox: a.ox, oz: a.oz, id: j.id + ":" + j.arms.indexOf(a.arm) });
    }
    cache.set(key, w);
    return w;
  };
  const S = (window.__cw = { samples: 0, stoppedSamples: 0, onWalkSamples: 0, seen: new Set(), fresh: [], junctionsWithWalks: 0, stopT: new Map(), longest: 0 });
  const tick = () => {
    if (g.paused || !g.traffic) return;
    const list = [];
    for (const j of net.junctions.values()) if (j.cross) list.push(j);
    S.junctionsWithWalks = list.length;
    S.samples++;
    // 止まり続けている長さ（交差点の先の空きを待つ決まりで動けなくなっていないか）。荷を届けている車・事故の車は除く
    const live = new Set();
    for (const v of g.traffic.vehicles) {
      if (v.speed >= 0.3 || v.parcel?.at != null || v.crash || v.busStop) continue;
      live.add(v.id);
      const t = (S.stopT.get(v.id) ?? 0) + 0.5;
      S.stopT.set(v.id, t);
      S.longest = Math.max(S.longest, t);
    }
    for (const id of [...S.stopT.keys()]) if (!live.has(id)) S.stopT.delete(id);
    for (const v of g.traffic.vehicles) {
      if (v.speed >= 0.3) continue;
      S.stoppedSamples++;
      const why = v.crash ? "crash" : v.parcel?.at != null ? "parcel" : v.busStop ? "bus" : "traffic";
      let hit = null;
      for (const j of list) {
        if (Math.abs(j.x - v.x) > 40 || Math.abs(j.z - v.z) > 40) continue;
        for (const w of walksOf(j)) {
          // 車体の 5×3 の点のどれかが横断歩道の四角に入るか
          for (const fl of [-0.5, -0.25, 0, 0.25, 0.5])
            for (const fw of [-0.5, 0, 0.5]) {
              const px = v.x + v.dx * v.length * fl - v.dz * v.width * fw;
              const pz = v.z + v.dz * v.length * fl + v.dx * v.width * fw;
              const rx = px - w.x, rz = pz - w.z;
              const a = rx * w.tx + rz * w.tz;
              const b = -rx * w.tz + rz * w.tx;
              if (Math.abs(a) <= w.half && Math.abs(b) <= w.hw) hit = w;
            }
          if (hit) break;
        }
        if (hit) break;
      }
      if (!hit) continue;
      S.onWalkSamples++;
      // 車の向きが腕の外向きと同じなら出る側
      const side = v.dx * hit.ox + v.dz * hit.oz > 0 ? "exit" : "entry";
      const key = `${v.id}|${hit.id}`;
      if (S.seen.has(key)) continue;
      S.seen.add(key);
      S.fresh.push({ side, why, type: v.type, turn: !!v.turn, x: Math.round(v.x), z: Math.round(v.z), walk: hit.id });
    }
  };
  setInterval(tick, 500);
});

// Node の側で足す数。drain は頁の数を読んで空にする（頁が読み直されていたら null）
const total = { samples: 0, stoppedSamples: 0, onWalkSamples: 0, events: {}, examples: [], reloads: 0, junctionsWithWalks: 0, longestStopS: 0 };
const drain = () =>
  page.evaluate(() => {
    const S = window.__cw;
    if (!S) return null;
    const r = { samples: S.samples, stoppedSamples: S.stoppedSamples, onWalkSamples: S.onWalkSamples, fresh: S.fresh, junctionsWithWalks: S.junctionsWithWalks, longest: S.longest };
    S.samples = S.stoppedSamples = S.onWalkSamples = 0;
    S.fresh = [];
    return r;
  }).catch(() => null);
const add = (r) => {
  if (!r) return;
  total.samples += r.samples;
  total.stoppedSamples += r.stoppedSamples;
  total.onWalkSamples += r.onWalkSamples;
  total.junctionsWithWalks = Math.max(total.junctionsWithWalks, r.junctionsWithWalks);
  total.longestStopS = Math.max(total.longestStopS, r.longest);
  for (const e of r.fresh) {
    const k = `${e.side}:${e.why}`;
    total.events[k] = (total.events[k] ?? 0) + 1;
    if (total.examples.length < 30) total.examples.push(e);
  }
};
const keepGoing = async () => {
  const r = await drain();
  if (r) return add(r);
  // 読み直された: 用意ができるのを待って置き直す
  total.reloads++;
  await ready();
  await install();
};
await ready();
await install();
for (let i = 0; i < seconds / 5; i++) {
  await page.waitForTimeout(5000);
  await keepGoing();
  await page.evaluate(() => {
    const g = window.__dev.game;
    g.paused = false;
    if (g.stop) g.depart?.();
    g.setPace(4);
  }).catch(() => {});
}
const result = { ...total, traffic: await page.evaluate(() => window.__dev.game.traffic.stats).catch(() => null) };

// 横断歩道のある腕の停止線で先頭に止まっている車の 18m 後ろへ自転車を移し（交通は消さない）、止まって写す。見つかるまで 30 秒まで待つ
let shot = null;
for (let i = 0; i < 30 && !shot; i++) {
  shot = await page.evaluate(() => {
    const g = window.__dev?.game;
    const ride = g?.ride;
    if (!ride) return null;
    const p = ride.pose();
    for (const v of g.traffic.vehicles) {
      const pl = v.plan;
      if (v.speed > 0.1 || v.turn || !pl || !(pl.back > 5) || pl.go) continue;
      const lineS = pl.lineS ?? pl.entryS;
      const toLine = (lineS - v.pos.s) * v.pos.dir - v.length / 2 - pl.back;
      if (toLine > 1.2 || Math.hypot(v.x - p.x, v.z - p.z) > 400) continue;
      const road = g.roads.net.roads.get(v.pos.road);
      const s = v.pos.s - v.pos.dir * 18;
      if (!road || s < 1 || s > road.length - 1) continue;
      ride.pos = { road: v.pos.road, s, dir: v.pos.dir };
      ride.speed = 0;
      g.setPace(0);
      return { id: v.id, type: v.type, toLine: Math.round(toLine * 100) / 100, back: pl.back };
    }
    return null;
  }).catch(() => null);
  if (!shot) await page.waitForTimeout(1000);
}
if (shot) {
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/stopline-${hour}h.png` });
}
await keepGoing();
result.withScreenshotWait = { onWalkSamples: total.onWalkSamples, events: { ...total.events } };
result.shot = shot;
result.errors = errors;
writeFileSync(`${out}/result-${hour}h.json`, JSON.stringify(result, null, 2));
await browser.close();
console.log(JSON.stringify({ ...result, examples: result.examples.slice(0, 8) }));
