// 配達の草案 39 章の確認: 「横」（幅寄せ）の演出。
// 走っている配達員の右横へ自分を置いて左へ寄る操作をし、当たった後の画面を数枚撮る。
// 衝撃の印・減った数と体力の棒・よろけ・画面の揺れ・音・相手の一言が出るかを、画面と状態で確かめる。
// 縦 402×680 と横 874×342（概要: スマホの見える大きさ）。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
// node scripts/ux42-check.mjs。結果は artifacts/ux42。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/ux42";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && result.errors.push(`${name}: ${m.text()}`));
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(`${base}/?world=hokkaido&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  // 音を始める（最初の操作）。案内の吹き出しは出さない
  await page.mouse.click(vp.width / 2, 40);
  await g(() => window.__dev.game.coach?.setOff(true));
  await g(() => window.__dev.game.setPace(2));
  await page.waitForFunction(() => window.__dev.game.traffic.vehicles.some((v) => v.type === "courier" && !v.turn && v.speed > 3), null, { timeout: 90000, polling: 250 }).catch(() => null);
  const r = {};
  // 何回か押す（同じ相手は 2 秒あける）
  for (let k = 0; k < 3; k++) {
    const hit = await g(async () => {
      const gm = window.__dev.game;
      const ride = gm.ride;
      const p0 = ride.pose();
      const c = gm.traffic.vehicles.filter((v) => v.type === "courier" && !v.turn && v.speed > 3).sort((a, b) => Math.hypot(a.x - p0.x, a.z - p0.z) - Math.hypot(b.x - p0.x, b.z - p0.z))[0];
      if (!c) return null;
      ride.pos = { road: c.pos.road, s: c.pos.s, dir: c.pos.dir };
      ride.offset = c.offset + 1.1;
      ride.laneShift = ride.offset + ride.road.width / 4;
      ride.speed = c.speed;
      await new Promise((res) => setTimeout(res, 600));
      const e0 = c.energy;
      gm.input.push("lane-left");
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      return { id: c.id, energyBefore: e0, energyAfter: c.energy, fx: window.__dev.view.yoseFx.stats(), talk: gm.talkToast?.text ?? null, sound: window.__dev.game.sound.played.slice(-1)[0] ?? null };
    });
    r[`hit${k}`] = hit;
    if (!hit) break;
    // 当たった直後から、印・数・棒・よろけの移り変わり
    for (const [i, ms] of [
      [0, 0],
      [1, 250],
      [2, 600],
    ]) {
      if (ms) await page.waitForTimeout(ms - (i === 2 ? 250 : 0));
      if (k === 0) await page.screenshot({ path: `${out}/${name}-${i}.png` });
    }
    r[`hit${k}`].after = await g(() => window.__dev.view.yoseFx.stats());
    await page.waitForTimeout(2300);
  }
  r.flash = await g(() => document.querySelector(".flash")?.textContent ?? null);
  result[name] = r;
  save();
  await page.close();
}
console.log(JSON.stringify(result, null, 1));
await browser.close();
