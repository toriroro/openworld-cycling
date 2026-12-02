// はまなす島を一周走る（島の草案 9 章の I-b「島を一周走れる」）。島を回る道の上の 8 か所を順に行き先にして、
// 自動で走らせる（配達アプリは閉じ、体力は毎回満たす）。走った跡・勾配・止まった所・画面のエラーを記録し、
// 行き先ごとに画面を撮る。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
//   node scripts/island-loop.mjs   → artifacts/island/loop/（result.json、<n>-<名前>.png）。跡の図は python scripts/island-loop-map.py

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/island/loop";
const SCALE = Number(process.env.SCALE || 8);
mkdirSync(out, { recursive: true });
// 島を回る道（陸の値 0.62 の線。島の草案 15 章）の上の 8 か所。東から時計回り（x = 東、z = 南）
const WAY = [
  ["東", 2660, 0],
  ["南東", 2240, 1865],
  ["南（港）", 0, 2200],
  ["南西", -2240, 1865],
  ["西", -2660, 0],
  ["北西", -2240, -1865],
  ["北（森の山）", 0, -2220],
  ["北東", 2240, -1865],
  ["東（戻る）", 2660, 0],
];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&x=${WAY[0][1]}&z=${WAY[0][2]}`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await g((scale) => {
  const gm = window.__dev.game;
  gm.appOn = false;
  gm.timeScale = scale;
  gm.setPace(3);
}, SCALE);
const result = { scale: SCALE, legs: [], trail: [], errors };
const pose = () =>
  g(() => {
    const gm = window.__dev.game;
    const r = gm.ride;
    // 体力・脚を満たす（走れるかだけを見る）
    gm.stamina.energy = gm.stamina.p.energy;
    gm.stamina.legs = gm.stamina.p.wPrime;
    gm.stamina.exhausted = false;
    const p = r.pose();
    return { t: r.time, x: p.x, y: p.y, z: p.z, v: r.speed, odo: r.odometer, grade: r.grade, cls: r.road?.cls ?? null, reached: r.goalReached };
  });
const start = await pose();
for (let k = 1; k < WAY.length; k++) {
  const [name, x, z] = WAY[k];
  const ok = await g(([x, z]) => window.__dev.game.ride.setGoal(x, z), [x, z]);
  const leg = { name, goal: [x, z], planned: ok, reached: false, km: 0, sec: 0, maxGrade: 0, stoppedSec: 0 };
  const p0 = await pose();
  let last = p0;
  let slowSince = null;
  const wall0 = Date.now();
  while (Date.now() - wall0 < 8 * 60_000) {
    await page.waitForTimeout(500);
    const p = await pose();
    result.trail.push([Math.round(p.x), Math.round(p.z), +p.y.toFixed(1), Math.round(p.v * 3.6), p.cls]);
    if (Math.abs(p.grade) > leg.maxGrade) leg.maxGrade = Math.abs(p.grade);
    // 止まったまま（1 km/h 未満）の時間
    if (p.v < 0.3) {
      slowSince ??= p.t;
      leg.stoppedSec = Math.max(leg.stoppedSec, p.t - slowSince);
    } else slowSince = null;
    last = p;
    if (p.reached) {
      leg.reached = true;
      break;
    }
    // 世界の中で 3 分止まったままなら、行き詰まったとして次へ
    if (leg.stoppedSec > 180) break;
  }
  leg.km = +((last.odo - p0.odo) / 1000).toFixed(2);
  leg.sec = Math.round(last.t - p0.t);
  leg.maxGrade = +leg.maxGrade.toFixed(3);
  leg.end = [Math.round(last.x), Math.round(last.z)];
  result.legs.push(leg);
  await page.screenshot({ path: `${out}/${k}-${name}.png` });
  console.log(JSON.stringify(leg));
}
const end = await pose();
result.total = { km: +((end.odo - start.odo) / 1000).toFixed(2), minutes: Math.round((end.t - start.t) / 60), reached: result.legs.filter((l) => l.reached).length, legs: result.legs.length };
writeFileSync(`${out}/result.json`, JSON.stringify(result));
console.log(JSON.stringify({ total: result.total, errors: errors.length }));
await browser.close();
