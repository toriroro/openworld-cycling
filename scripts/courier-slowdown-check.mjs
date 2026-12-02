// NPC の配達員（自転車）・離れていく車の近くで、自分の自転車（DRIVE=1 で自分の車）が減速していたことの確認。
// 配達員・車と同じ道・同じ向きに自分を置き、速さを 0.1 秒ごとに記録する（場面は下の scenes・driveScenes）。
// 跳ねた回数（ride.bump）・前の車へのブレーキ（carAheadBrake）が効いたフレーム数・速さの最小と平均を出す。
// DRIVE=1（kei）・van・truck は開業してその車に乗ってから測る。OLD=1 はページの中だけ前の車へのブレーキを直す前の形にする（比べるため）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/courier-slowdown-check.mjs。結果は artifacts/courier-slowdown（OUT で変える）。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/courier-slowdown";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));

const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 1, hasTouch: true })).newPage();
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && result.errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.mouse.click(437, 40);
await g(() => window.__dev.game.coach?.setOff(true));
await page.waitForFunction(() => window.__dev.game.traffic.vehicles.some((v) => v.type === "courier" && !v.turn && v.speed > 3), null, { timeout: 90000, polling: 250 }).catch(() => null);

// DRIVE=1（または kei）・van・truck: 開業して、その車に乗ってから測る。
// 軽自動車は乗り物のタブで買う（scripts/ux34-check.mjs と同じ手順）。軽バン・2 トンは業者の乗り物へ 1 台足して乗る（ブレーキの確かめには買う画面は関わらない）
const driveKind = process.env.DRIVE === "1" ? "kei" : process.env.DRIVE || null;
const drive = !!driveKind;
if (drive) {
  await g(() => {
    const gm = window.__dev.game;
    gm.wallet = 2_000_000;
    gm.delivered = 40;
    gm.openCompany();
  });
  await page.waitForTimeout(300);
  await page.locator(".company-open .btn").first().click();
  await page.waitForTimeout(400);
  if (driveKind === "kei") {
    await page.locator(".ranking-tab", { hasText: "乗り物" }).click();
    await page.waitForTimeout(300);
    await page.locator(".company-card", { hasText: "軽自動車" }).locator(".btn", { hasText: "買う" }).click();
    await page.waitForTimeout(300);
    await page.locator(".btn", { hasText: "軽自動車に乗る" }).click();
    await page.waitForTimeout(400);
  } else {
    result.chooseDrive = await g((k) => {
      const gm = window.__dev.game;
      const c = gm.market.own();
      c.fleet = { ...c.fleet, [k]: (c.fleet?.[k] ?? 0) + 1 };
      return gm.chooseDrive(k);
    }, driveKind);
  }
  await page.locator(".company .btn", { hasText: "閉じる" }).first().click();
  await page.waitForTimeout(800);
  result.driving = await g(() => ({ kind: window.__dev.game.driving, paused: window.__dev.game.paused }));
  console.log("driving", JSON.stringify(result.driving), result.chooseDrive ?? "");
}

// OLD=1: 前の車へのブレーキを、直す前（配達の草案 41 章の前）の形に差し替えて測る（比べるため。ソースは変えない）
if (process.env.OLD === "1")
  await g(() => {
    const gm = window.__dev.game;
    gm.carAheadBrake = function () {
      const ride = this.ride;
      if (!ride?.road || ride.speed < 0.5 || this.watching) return false;
      const p = ride.pose();
      const me = this.driving ? { kei: { length: 3.4, width: 1.48 }, van: { length: 3.4, width: 1.48 }, truck: { length: 6.2, width: 1.95 } }[this.driving] ?? { length: 3.4, width: 1.48 } : { length: 1.8, width: 0.6 };
      for (const v of this.traffic.vehicles) {
        const rx = v.x - p.x;
        const rz = v.z - p.z;
        const lon = rx * p.dx + rz * p.dz;
        if (lon <= 0 || lon > 40 || Math.abs(v.y - p.y) > 3) continue;
        const lat = -rx * p.dz + rz * p.dx;
        if (Math.abs(lat) > (v.width + me.width) / 2 + 0.3) continue;
        const along = Math.max(0, v.speed * (v.dx * p.dx + v.dz * p.dz));
        const gap = lon - (v.length + me.length) / 2;
        const closing = Math.max(0, ride.speed - along);
        if (gap < 2.5 + ride.speed * 1.0 + (closing * closing) / 5) return true;
      }
      return false;
    };
  });

// 記録の仕掛け: 跳ねた回数・前の車へのブレーキ
await g(() => {
  const gm = window.__dev.game;
  window.__slow = { bumps: [], aheadFrames: 0, aheadCourier: 0 };
  const ride = gm.ride;
  const bump = ride.bump.bind(ride);
  ride.bump = (...args) => {
    window.__slow.bumps.push({ speed: ride.speed, keep: args[2] ?? null });
    bump(...args);
  };
  const ahead = gm.carAheadBrake.bind(gm);
  gm.carAheadBrake = () => {
    const r = ahead();
    if (r) window.__slow.aheadFrames++;
    return r;
  };
});

// 場面: [名前, ペース, 相手から見た自分の前後 (m), 相手から見た自分の左右 (m。null は自分の既定の左右位置), 道幅の下限, 上限, 秒, 相手（courier・car）, 始めの速さ（相手の速さに掛ける）]
const scenes = [
  // 幅 5.6〜6.8m の道: 既定の左右位置では配達員と 0.6〜0.9m 離れていて当たらないが、前の車へのブレーキの幅（0.9m）には入る
  ["follow-narrow", 2, -15, null, 5.6, 6.8, 8],
  // 比べる物: 幅の広い道（配達員と 1m 以上離れる）
  ["follow-wide", 2, -15, null, 8, 99, 8],
  // 配達員の右横に並んで、箱が少し重なる（追い越しで横が触れる）
  ["side-touch", 2, 0, 0.5, 0, 99, 4],
  // 意図した減速が残っているか: 配達員の真後ろ（同じ左右位置）では、遅い配達員に追いついたら止まる（配達の草案 36.12）
  ["follow-inline", 2, -15, 0, 0, 99, 6],
  // 交通の車の真後ろ 7m に、車より遅く置く。車は離れていくので、当たらない（配達の草案 41.5）
  ["car-away", 1, -7, 0, 0, 99, 5, "car", 0.6],
];
// 自分の車: 離れていく車（ペース 1 = 30km/h）、遅い配達員の真後ろ（意図した減速）、自分より遅い車の真後ろ（意図した減速）
const driveScenes = [
  ["car-away", 1, -8, 0, 0, 99, 5, "car", 0.6],
  ["follow-inline", 3, -20, 0, 0, 99, 6],
  ["car-slow", 4, -25, 0, 0, 99, 6, "car", 1.4],
];
for (const [name, pace, lead, side, minW, maxW, secs, kind = "courier", start = 1] of (drive ? driveScenes : scenes)) {
  const r = await g(
    async ({ pace, lead, side, minW, maxW, secs, kind, start }) => {
      const gm = window.__dev.game;
      const ride = gm.ride;
      // 直線の長い道の上を走っている配達員を選ぶ
      const p0 = ride.pose();
      const list = gm.traffic.vehicles
        .filter((v) => (kind === "car" ? v.type !== "courier" && v.type !== "bus" && v.speed > 8 : v.type === "courier" && v.speed > 3) && !v.turn)
        .map((v) => ({ v, road: gm.roads.net.roads.get(v.pos.road) }))
        .map((x) => ({ ...x, room: x.road ? (x.v.pos.dir === 1 ? x.road.length - x.v.pos.s : x.v.pos.s) : 0, back: x.road ? (x.v.pos.dir === 1 ? x.v.pos.s : x.road.length - x.v.pos.s) : 0 }))
        .filter((x) => x.road && x.back > 20 && x.road.width >= minW && x.road.width <= maxW)
        .sort((a, b) => b.room - a.room);
      window.__slow.candidates = list.length;
      const c = list[0]?.v;
      if (!c) return { none: gm.traffic.vehicles.filter((v) => v.type === "courier").length };
      gm.setPace(pace);
      ride.pos = { road: c.pos.road, s: c.pos.s + c.pos.dir * lead, dir: c.pos.dir };
      ride.turn = null;
      ride.upcoming = null;
      ride.laneShift = side !== null ? c.offset + side + ride.road.width / 4 : 0;
      ride.offset = side !== null ? c.offset + side : ride.defaultOffset();
      ride.speed = c.speed * start;
      window.__slow.bumps = [];
      window.__slow.aheadFrames = 0;
      const trace = [];
      const t0 = performance.now();
      while (performance.now() - t0 < secs * 1000) {
        await new Promise((res) => setTimeout(res, 100));
        const p = ride.pose();
        const rel = (c.x - p.x) * p.dx + (c.z - p.z) * p.dz;
        const lat = -(c.x - p.x) * p.dz + (c.z - p.z) * p.dx;
        // 前 40m・左右 1.4m 以内の相手（ブレーキの元を見分ける）
        const ahead = gm.traffic.vehicles
          .map((o) => ({ o, lon: (o.x - p.x) * p.dx + (o.z - p.z) * p.dz, la: -(o.x - p.x) * p.dz + (o.z - p.z) * p.dx }))
          .filter((a) => a.lon > 0 && a.lon < 40 && Math.abs(a.la) < 1.4)
          .map((a) => `${a.o.type}${a.o === c ? "*" : ""}@${a.lon.toFixed(1)}/${a.la.toFixed(2)}`);
        trace.push({ ahead, t: Math.round(performance.now() - t0), v: +(ride.speed * 3.6).toFixed(1), courier: +(c.speed * 3.6).toFixed(1), rel: +rel.toFixed(1), lat: +lat.toFixed(2), road: ride.pos.road === c.pos.road });
      }
      const vs = trace.map((x) => x.v);
      return {
        courierId: c.id,
        roadWidth: ride.road.width,
        room: Math.round(list[0].room),
        playerOffset: +ride.offset.toFixed(2),
        courierOffset: +c.offset.toFixed(2),
        bumps: window.__slow.bumps.length,
        bumpSpeeds: window.__slow.bumps.map((b) => +(b.speed * 3.6).toFixed(1)),
        bumpKeep: window.__slow.bumps.map((b) => b.keep),
        aheadBrakeFrames: window.__slow.aheadFrames,
        minKmh: Math.min(...vs),
        meanKmh: +(vs.reduce((a, b) => a + b, 0) / vs.length).toFixed(1),
        trace,
      };
    },
    { pace, lead, side, minW, maxW, secs, kind, start },
  );
  result[name] = r;
  save();
  if (r) console.log(name, JSON.stringify({ ...r, trace: undefined }));
  else console.log(name, "配達員が見つからない");
}
await page.screenshot({ path: `${out}/last.png` });
save();
await browser.close();
