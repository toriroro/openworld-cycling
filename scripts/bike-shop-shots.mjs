// 自転車店から道へ出る流れと店先の見た目、交差点の中での左右の操作（配達の草案 40 章）の確かめ。
// スマホの大きさ（縦 402×680、横 874×342＋左右 61px）で、島のはじめの所（自転車店の前）から:
//   1. 札が出ている間、店先に自転車を持って立っているか（撮る）
//   2. 「配達に戻る」を押すと、店先から車線まで押して歩き、乗って終わるか（歩道の途中・縁石を下りる所・車道に出た所で止めて撮る。
//      1 フレームごとの人の位置の動きの最大と、車輪・足の下と地面の高さの差。差は ground に、止めた所の値は shots に）
//   3. 走り出して交差点の曲がる線に入った所で右へ 2 回押し、曲がり終えるまでと出た後の 1 フレームの横の動きの最大（瞬間移動が無いか）
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/bike-shop-shots.mjs。結果は artifacts/bike-shop。
// 体の型を変えて確かめる時は BODY=woman（OUT も別にする）。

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
  const vpLabel = name;
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  if (safe) await page.addStyleTag({ content: `:root{--safe-l:${safe}px;--safe-r:${safe}px}` });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  // 札（自転車店）が出るまで
  await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
  // 体の型（BODY=woman など。体ごとに背丈が違い、自転車と人をまとめて縮める）
  if (process.env.BODY) {
    await g((body) => {
      const gm = window.__dev.game;
      gm.outfit = { ...gm.outfit, rider: { ...gm.outfit.rider, body } };
      gm.player.setOutfit(gm.outfit);
    }, process.env.BODY);
    await page.waitForFunction(() => window.__dev.game.player.rider.stats().ready, null, { timeout: 30000, polling: 200 });
  }
  await page.waitForTimeout(1500);
  const r = { errors, body: await g(() => ({ type: window.__dev.game.outfit.rider.body, scale: window.__dev.game.player.rider.bodyScale })) };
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
  await page.addStyleTag({ content: ".hidden-shot{visibility:hidden}[data-shot] :is(.pause-banner,.coach-bubble,.coach-ring){visibility:hidden!important}" });
  await page.screenshot({ path: `${out}/${name}-2-shop-front.png` });
  await g(() => document.querySelector(".rest-card")?.classList.remove("hidden-shot"));
  // 1 フレームごとの人の位置と、車輪・足と地面の高さの差を記録しながら「配達に戻る」を押す。
  // 車輪: 軸から下の弧（前後 ±R を 48 に刻む）の各点の高さ − その点の下の地面（歩道の上面・路面）の最小。負は埋まり、正は浮き。
  // 足: 足首の高さ − 立った時の足首の高さ − 足の下の地面（前へ出して上げている足は除く）。
  // 店先（歩き始め）・歩道の途中・縁石を下りる所・車道に出た所で止めて撮る
  await g(() => {
    const gm = window.__dev.game;
    const view = window.__dev.view;
    const V = gm.player.group.position.constructor;
    // 体の背丈に合わせて自転車と人をまとめて縮めて描くので、車輪の半径・足首の高さもその倍率で
    const K = gm.player.rider.bodyScale;
    const R = 0.336 * K;
    const log = (window.__walk = []);
    const ground = (x, z) => view.groundHeight(x + view.originX, z + view.originZ);
    const wheelGap = (wheel, fwd) => {
      const c = wheel.getWorldPosition(new V());
      let min = Infinity;
      for (let i = 0; i <= 48; i++) {
        const s = -R + (2 * R * i) / 48;
        const y = c.y - Math.sqrt(R * R - s * s);
        min = Math.min(min, y - ground(c.x + fwd.x * s, c.z + fwd.z * s));
      }
      return { gap: min, under: ground(c.x, c.z) };
    };
    const shots = [];
    window.__shots = shots;
    let base = null;
    const tick = () => {
      const p = gm.player.group.position;
      const so = gm.shopOut;
      const e = { t: performance.now(), x: p.x, z: p.z, phase: so?.phase ?? "done", len: so?.path?.length ?? null, road: gm.ride.pos.road, st: so?.st.road, walked: so?.walked ?? null };
      if (so && so.phase !== "mount") {
        const b = gm.player.bike;
        const fwd = new V(0, 0, 1).transformDirection(gm.player.group.matrixWorld);
        fwd.y = 0;
        fwd.normalize();
        const fr = wheelGap(b.frontWheel, fwd);
        const rr = wheelGap(b.rearWheel, fwd);
        e.front = fr.gap;
        e.rear = rr.gap;
        const rider = gm.player.rider;
        const ank = rider.standHeights.ankle * K;
        e.feet = ["l", "r"].map((k) => {
          const bone = rider.group.getObjectByName?.("foot_" + k);
          if (!bone) return null;
          const w = bone.getWorldPosition(new V());
          return w.y - ank - ground(w.x, w.z);
        });
        if (base === null) base = fr.under;
        e.fUnder = fr.under - base;
        e.rUnder = rr.under - base;
        const want = shots.length;
        const take = (name) => {
          shots.push({ name, walked: so.walked, front: e.front, rear: e.rear, pitchDeg: (Math.atan2(b.frontWheel.getWorldPosition(new V()).y - b.rearWheel.getWorldPosition(new V()).y, 0.989 * K) * 180) / Math.PI });
          gm.paused = true;
          window.__shotReady = name;
        };
        if (!window.__shotReady && so.phase === "walk") {
          if (want === 0 && so.walked >= 1.0) take("sidewalk");
          else if (want === 1 && b.frontWheel.getWorldPosition(new V()).y - b.rearWheel.getWorldPosition(new V()).y < -0.07 * K) take("curb");
          else if (want === 2 && e.rUnder < -0.1) take("road");
        }
      }
      log.push(e);
      if (log.length < 900) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const btn = page.locator(".rest-card .delivery-buttons .btn").first();
  await btn.click();
  for (const [i, name] of [[3, "sidewalk"], [4, "curb"], [5, "road"]]) {
    const ok = await page.waitForFunction((n) => window.__shotReady === n, name, { timeout: 15000, polling: 30 }).then(() => true, () => false);
    if (!ok) continue;
    await page.waitForTimeout(250);
    // 止めている間の「一時停止中」と案内の吹き出しは車輪に重なるので、撮る間だけ隠す
    await g(() => document.documentElement.setAttribute("data-shot", ""));
    await page.screenshot({ path: `${out}/${vpLabel}-${i}-walk-${name}.png` });
    await g(() => document.documentElement.removeAttribute("data-shot"));
    await g(() => {
      window.__dev.game.paused = false;
      window.__shotReady = null;
    });
  }
  r.shots = await g(() => window.__shots.map((s) => ({ ...s, walked: +s.walked.toFixed(2), front: +s.front.toFixed(3), rear: +s.rear.toFixed(3), pitchDeg: +s.pitchDeg.toFixed(1) })));
  await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 15000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${name}-6-on-road.png` });
  r.ground = await g(() => {
    const log = window.__walk.filter((e) => e.front !== undefined);
    const ws = log.filter((e) => e.phase === "walk");
    const all = (k) => ws.map((e) => e[k]);
    const feet = ws.flatMap((e) => e.feet.filter((v) => v !== null));
    const r3 = (v) => +v.toFixed(3);
    return {
      frames: ws.length,
      wheelGapM: { min: r3(Math.min(...all("front"), ...all("rear"))), max: r3(Math.max(...all("front"), ...all("rear"))) },
      footGapM: feet.length ? { min: r3(Math.min(...feet)) } : null,
      wait: log.length ? { front: r3(log[0].front), rear: r3(log[0].rear) } : null,
    };
  });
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
