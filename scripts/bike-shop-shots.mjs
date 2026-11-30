// 自転車店から道へ出る流れと店先の見た目、交差点の中での左右の操作（配達の草案 40 章）の確かめ。
// スマホの大きさ（縦 402×680、横 874×342＋左右 61px）で、島のはじめの所（自転車店の前）から:
//   1. 札が出ている間、店先に自転車を持って立っているか（撮る）
//   2. 「配達に戻る」を押すと、店先から車線まで押して歩き、乗って終わるか（途中を撮る。1 フレームごとの人の位置の動きの最大）
//   3. 走り出して交差点の曲がる線に入った所で右へ 2 回押し、曲がり終えるまでと出た後の 1 フレームの横の動きの最大（瞬間移動が無いか）
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/bike-shop-shots.mjs。結果は artifacts/bike-shop。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/bike-shop";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = {};
for (const [name, vp, safe] of [
  ["portrait", { width: 402, height: 680 }, 0],
  ["landscape", { width: 874, height: 342 }, 61],
]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(`${base}/?fresh=1&notitle=1&time=11&weather=clear&touch=1`);
  if (safe) await page.addStyleTag({ content: `:root{--safe-l:${safe}px;--safe-r:${safe}px}` });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  // 札（自転車店）が出るまで
  await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(1500);
  const r = { errors };
  r.card = await g(() => {
    const c = document.querySelector(".rest-card");
    return { open: !!c && !c.classList.contains("hidden"), title: c?.querySelector(".offer-title")?.textContent, close: [...(c?.querySelectorAll(".delivery-buttons .btn") ?? [])].map((b) => b.textContent) };
  });
  r.wait = await g(() => {
    const gm = window.__dev.game;
    const so = gm.shopOut;
    const p = gm.player.group.position;
    return { phase: so?.phase ?? null, stats: window.__dev.view.restStops.stats, player: [p.x, p.z].map((v) => +v.toFixed(2)) };
  });
  await page.screenshot({ path: `${out}/${name}-1-in-shop.png` });
  // 店先を近くで（札を一時的に隠して撮る）
  await g(() => document.querySelector(".rest-card")?.classList.add("hidden-shot"));
  await page.addStyleTag({ content: ".hidden-shot{visibility:hidden}" });
  await page.screenshot({ path: `${out}/${name}-2-shop-front.png` });
  await g(() => document.querySelector(".rest-card")?.classList.remove("hidden-shot"));
  // 1 フレームごとの人の位置を記録しながら「配達に戻る」を押す
  await g(() => {
    const gm = window.__dev.game;
    const log = (window.__walk = []);
    const tick = () => {
      const p = gm.player.group.position;
      log.push({ t: performance.now(), x: p.x, z: p.z, phase: gm.shopOut?.phase ?? "done", len: gm.shopOut?.path?.length ?? null, road: gm.ride.pos.road, st: gm.shopOut?.st.road });
      if (log.length < 600) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const btn = page.locator(".rest-card .delivery-buttons .btn").first();
  await btn.click();
  for (const [i, ms] of [[3, 700], [4, 900], [5, 1100]]) {
    await page.waitForTimeout(ms);
    await page.screenshot({ path: `${out}/${name}-${i}-walk.png` });
  }
  await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 15000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${name}-6-on-road.png` });
  r.walk = await g(() => {
    const log = window.__walk;
    // 1 フレームの動きの最大と、その時の速さ（フレームの間が空いた時と、本当に跳んだ時を分ける）
    let maxStep = 0;
    let maxAt = null;
    let walkFrames = 0;
    for (let i = 1; i < log.length; i++) {
      const d = Math.hypot(log[i].x - log[i - 1].x, log[i].z - log[i - 1].z);
      const moving = log[i].phase === "walk" || log[i - 1].phase === "walk" || log[i].phase === "mount" || (log[i - 1].phase === "mount" && log[i].phase === "done");
      if (moving && d > maxStep) {
        maxStep = d;
        maxAt = { from: log[i - 1].phase, to: log[i].phase, dtMs: +(log[i].t - log[i - 1].t).toFixed(1), speedMs: +(d / ((log[i].t - log[i - 1].t) / 1000)).toFixed(2) };
      }
      if (log[i].phase === "walk") walkFrames++;
    }
    const first = log.findIndex((e) => e.phase === "walk");
    const last = log.findLastIndex((e) => e.phase === "walk");
    const w = log.find((e) => e.len !== null);
    return { frames: log.length, pathM: w ? +w.len.toFixed(2) : null, sameRoad: w ? w.road === w.st : null, walkFrames, walkSeconds: first >= 0 ? +((log[last].t - log[first].t) / 1000).toFixed(2) : 0, maxStepM: +maxStep.toFixed(3), maxAt, endPhase: window.__dev.game.shopOut?.phase ?? "done" };
  });
  // 走り出して、交差点の曲がる線に入ったら右へ 2 回押す
  await g(() => window.__dev.game.setPace?.(2));
  r.junction = await g(
    () =>
      new Promise((resolve) => {
        const gm = window.__dev.game;
        const ride = gm.ride;
        let prev = null;
        let maxSide = 0;
        let pressed = false;
        let exitAt = null;
        const t0 = performance.now();
        const tick = () => {
          const p = ride.pose();
          if (prev) {
            const side = Math.abs(-prev.dz * (p.x - prev.x) + prev.dx * (p.z - prev.z));
            if (pressed) maxSide = Math.max(maxSide, side);
          }
          prev = p;
          if (ride.turn && !pressed) {
            ride.shiftLane(0.8);
            ride.shiftLane(0.8);
            pressed = true;
          }
          if (pressed && !ride.turn && exitAt === null) exitAt = performance.now();
          if ((exitAt !== null && performance.now() - exitAt > 1500) || performance.now() - t0 > 60000) {
            resolve({ pressed, maxSideStepM: +maxSide.toFixed(3), laneShift: ride.laneShift, offset: +ride.offset.toFixed(2), speedKmh: +(ride.speed * 3.6).toFixed(1) });
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  await page.screenshot({ path: `${out}/${name}-7-after-junction.png` });
  result[name] = r;
  await page.context().close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
