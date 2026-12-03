// 車の受け渡しとパトカー（2026-12-03 のユーザーの指定）: 自分の車線に駐めて人が歩いて行き来する所、巡回するパトカー、
// 赤信号で入った時の反則金を確かめる。開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。
// node scripts/car-errand-check.mjs。結果は artifacts/car-errand/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = "artifacts/car-errand";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
const g = (fn, arg) => p.evaluate(fn, arg);
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
await p.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000 }).catch(() => {});
await g(() => {
  const gm = window.__dev.game;
  gm.coach?.setOff(true);
  gm.ownCar = true;
  gm.ownDrive = true;
  gm.deliveryGuide = "route";
});
await p.waitForTimeout(1500);
await p.waitForFunction(() => window.__dev.game.feed.items.length > 0, null, { timeout: 120000 });
const order = await g(() => {
  const gm = window.__dev.game;
  gm.phone.setOpen(false, false);
  const pose = gm.ride.pose();
  const items = gm.feed.items.map((i) => i.order).sort((a, b) => Math.hypot(a.pickup.x - pose.x, a.pickup.z - pose.z) - Math.hypot(b.pickup.x - pose.x, b.pickup.z - pose.z));
  for (const o of items) {
    gm.acceptFromPhone(o.no);
    if (gm.deliveries.length) return { no: o.no, pickup: o.pickup.name, dropoff: o.dropoff.name };
  }
  return null;
});
await g(() => {
  const gm = window.__dev.game;
  gm.deliveryPanel?.hide?.();
  gm.setPace(3);
  gm.timeScale = 3;
});
console.log("order", JSON.stringify(order));
// 受け渡しの歩きが始まるまで（2 回: 受け取りと渡す）
const shots = [];
for (let n = 0; n < 2; n++) {
  const ok = await p.waitForFunction(() => !!window.__dev.game.carErrand, null, { timeout: 240000, polling: 100 }).then(() => true).catch(() => false);
  if (!ok) break;
  const info = await g(() => {
    const gm = window.__dev.game;
    const r = gm.ride.road;
    const e = gm.carErrand;
    return { offset: +gm.ride.offset.toFixed(2), width: r?.width, ms: Math.round(e.ms), out: e.out, speed: +gm.ride.speed.toFixed(2), phase: gm.deliveries.map((d) => d.phase).join(",") };
  });
  await p.waitForTimeout(1800);
  await p.screenshot({ path: `${out}/${n + 1}-walk.png` });
  const held = await g(() => window.__dev.game.ride.speed);
  shots.push({ ...info, heldSpeed: +held.toFixed(2) });
  await p.waitForFunction(() => !window.__dev.game.carErrand, null, { timeout: 40000, polling: 100 });
}
console.log("errands", JSON.stringify(shots));
// パトカー
const police = await g(() => {
  const gm = window.__dev.game;
  const pose = gm.ride.pose();
  return gm.traffic.vehicles.filter((v) => v.type === "police").map((v) => Math.round(Math.hypot(v.x - pose.x, v.z - pose.z)));
});
console.log("police distances", JSON.stringify(police));
// いちばん近いパトカーのそばへ視点を寄せて撮る（車を置き換えて、そのパトカーの後ろに出る代わりに、上から見る）
// 反則金: 信号のある接続点で、今赤の向きを探し、パトカーをその接続点に置いて通った扱いにする
const fine = await g(() => {
  const gm = window.__dev.game;
  const rs = gm.view.realSigns;
  const pose = gm.ride.pose();
  const t = Date.now() / 1000;
  const js = [...gm.roads.net.junctions.values()].sort((a, b) => Math.hypot(a.x - pose.x, a.z - pose.z) - Math.hypot(b.x - pose.x, b.z - pose.z));
  for (const j of js.slice(0, 400)) {
    for (const [dx, dz] of j.arms.map((a) => {
      const r = gm.roads.net.roads.get(a.road);
      return r ? [-(r.points[a.s > 1 ? r.points.length - 3 : 3] - r.points[a.s > 1 ? r.points.length - 6 : 0]), 0] : [1, 0];
    })) void dx;
    for (const ang of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const dx = Math.cos((ang * Math.PI) / 4), dz = Math.sin((ang * Math.PI) / 4);
      const now = rs.carLightFacing(j.x, j.z, dx, dz, t, 35);
      const before = rs.carLightFacing(j.x, j.z, dx, dz, t - 1, 35);
      if (now === 2 && before === 2) {
        const pc = gm.traffic.vehicles.find((v) => v.type === "police");
        if (!pc) return { junction: j.id, light: now, police: false };
        const keep = { x: pc.x, z: pc.z };
        pc.x = j.x + 20;
        pc.z = j.z;
        gm.finedAt = -1e9;
        const m0 = gm.money;
        gm.passedJunction(j, dx, dz);
        const m1 = gm.money;
        pc.x = keep.x;
        pc.z = keep.z;
        // パトカーが遠ければ取られない
        gm.finedAt = -1e9;
        gm.passedJunction(j, dx, dz);
        return { junction: j.id, before: m0, after: m1, farAfter: gm.money, flash: document.querySelector(".hud-flash, .flash")?.textContent ?? null };
      }
    }
  }
  return { none: true, signals: rs?.stats };
});
console.log("fine", JSON.stringify(fine));
await p.waitForTimeout(400);
await p.screenshot({ path: `${out}/3-fine.png` });
console.log(JSON.stringify({ errors }));
await b.close();
