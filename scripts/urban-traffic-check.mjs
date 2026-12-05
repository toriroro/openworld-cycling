// 都心の混雑と注文（アプリの奪い合いの草案 21 章）の確かめ: はまなす島の何か所かへ移り、
// 車の量（交通の目標台数。都市度を掛けない形と掛けた形）、歩く人の数（上限 1.45・商店街の通りの上乗せ無しの形と、今の形）、
// 自転車の受け渡しの時間、注文の間隔の倍率を並べる。車と人は同じ場所・同じ時刻で、倍率だけを切り替えて数える（走らせた揺れが入らない）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/urban-traffic-check.mjs。結果は artifacts/urban-traffic/result.json

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/urban-traffic";
mkdirSync(out, { recursive: true });
const spots = [
  { name: "中心（起点）", x: 40, z: -8 },
  { name: "商店街の通り", x: 750, z: 0 },
  { name: "商店街の地区の裏（東6丁目・北2条）", x: 750, z: -250 },
  { name: "碁盤の中ほど（南6条）", x: 60, z: 750 },
  { name: "碁盤の縁（西10丁目）", x: -1200, z: 40 },
  { name: "港町", x: -937, z: 1398 },
];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 } })).newPage();
await page.routeWebSocket(/.*/, () => {});
const result = { spots: [], errors: [] };
page.on("pageerror", (e) => result.errors.push(String(e)));
const g = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });

for (const s of spots) {
  await g((p) => window.__dev.teleport(p.x, p.z), s);
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => window.__dev.state().settled, null, { timeout: 120000, polling: 250 });
  await page.waitForTimeout(1000);
  const row = await g(async (p) => {
    const ped = await import("/src/sim/pedestrians.ts");
    const isl = await import("/src/shared/world/island.ts");
    const del = await import("/src/shared/delivery.ts");
    const gm = window.__dev.game;
    const view = gm.view;
    const tr = gm.traffic;
    const pose = gm.ride.pose();
    const R = tr.options.radius;
    // 車: 目標台数（hourFactor・量の段も掛かる）。都市度なし → あり
    const urban = tr.urban;
    tr.urban = null;
    tr.scanRoads(pose.x, pose.z, R * 1.1);
    const carsOld = tr.target();
    tr.urban = urban;
    tr.scanRoads(pose.x, pose.z, R * 1.1);
    const carsNew = tr.target();
    // 人: 昼の割合 0.65、半径 180m。上限は大きくして素の数も見る
    const h = view.heights;
    const f = (x, z) => ped.crowdFactor(h.commercialCoverage(x, z), h.coverage(x, z));
    const inside = (x, z) => gm.inDeliveryArea(x, z);
    const t = gm.ride.time;
    const count = (crowd, max) => ped.walkersNear(gm.roads.net.roads.values(), pose.x, pose.z, 180, t, 0.65, max, { inside, crowd }).length;
    const oldCrowd = (x, z) => Math.min(1.45, f(x, z) * isl.islandCrowd(x, z));
    const newCrowd = (x, z) => view.crowdAt(x, z);
    const u = isl.islandUrban(pose.x, pose.z);
    return {
      at: { x: Math.round(pose.x), z: Math.round(pose.z) },
      urban: Math.round(u * 100) / 100,
      cars: { before: carsOld, after: carsNew, radius: R, max: tr.options.max },
      walkers: { before: count(oldCrowd, 1e4), after: count(newCrowd, 1e4), shownBefore: count(oldCrowd, 220), shownAfter: count(newCrowd, 220) },
      handoverBikeS: del.handoverWalk("bike", null, u),
      orderGap: Math.round(del.urbanGapFactor(u) * 100) / 100,
    };
  }, s);
  result.spots.push({ name: s.name, ...row });
  console.log(s.name, JSON.stringify(row));
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
if (result.errors.length) console.log("errors", result.errors);

// SHOTS=1: 中心と商店街の通りを、都市度を切った形（off）と今の形（on）で撮る（横 874×342、昼 11 時）。<場所>-<off|on>.png
if (process.env.SHOTS === "1") {
  for (const mode of ["off", "on"]) {
    const p2 = await (await browser.newContext({ viewport: { width: 874, height: 342 } })).newPage();
    await p2.routeWebSocket(/.*/, () => {});
    await p2.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
    await p2.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
    if (mode === "off")
      await p2.evaluate(async () => {
        const isl = await import("/src/shared/world/island.ts");
        const gm = window.__dev.game;
        gm.traffic.urban = null;
        gm.view.world.urban = undefined;
        gm.view.world.crowd = isl.islandCrowd;
      });
    // 案内の吹き出しを出さず、島の地区を全部開く（注文の帯に「まだ開いていない」を出さない）
    await p2.evaluate(() => {
      const gm = window.__dev.game;
      gm.coach?.setOff(true);
      for (const a of ["center", "arcade", "port", "hill", "forest", "cape"]) gm.areas.add(a);
    });
    // どちらも本町通の区画の真ん中（交わる道に寄せない）。中心は起点の前の整備工場の画面が開かないよう、中央通の西側で撮る
    for (const s of [{ name: "center", x: -190, z: 0 }, { name: "arcade", x: 690, z: 0 }]) {
      await p2.evaluate((p) => window.__dev.teleport(p.x, p.z), s);
      await p2.waitForTimeout(1500);
      await p2.waitForFunction(() => window.__dev.state().settled, null, { timeout: 120000, polling: 250 });
      // 移った直後は、近くの人をリアルな形で描く基準の位置が数秒遅れて付いてくる。20 秒待つ
      await p2.waitForTimeout(20000);
      // 店の中の画面が開いていたら閉じる
      await p2.evaluate(() => {
        const b = [...document.querySelectorAll("button, .btn")].find((e) => ["閉じる", "配達に戻る"].includes(e.textContent?.trim() ?? "") && e.offsetParent);
        b?.click();
      });
      await p2.waitForTimeout(1000);
      const name = s.name;
      await p2.screenshot({ path: `${out}/${name}-${mode}.png` });
      console.log("shot", name, mode, await p2.evaluate(() => window.__dev.game.traffic.vehicles.length));
    }
    await p2.close();
  }
}
await browser.close();
