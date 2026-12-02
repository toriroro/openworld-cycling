// 地図の工場・倉庫の印の確かめ（業態の草案 16 章）: はまなす島の地区を全部開き、東の工業地帯の西の縁に立って、
// 小地図と世界地図（印だけの縮尺・名前の出る縮尺）を撮る。日本語と英語（?lang=en）。印の数も数える。
// 開発サーバーか vite preview が動いている前提（MAP_BASE、既定 5183）。node scripts/plant-marks-check.mjs。結果は artifacts/island/plants/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/island/plants";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = {};
for (const lang of ["ja", "en"]) {
  const page = await (await browser.newContext({ viewport: { width: 874, height: 402 }, deviceScaleFactor: 2 })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&lang=${lang}&x=1000&z=-150`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road && window.__dev.game.streetWork, null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(1500);
  // 地区を開く前（はじめの地区だけ）と、全部開いた後の印の数
  const r = await g(() => {
    const gm = window.__dev.game;
    const before = gm.plantMarks().length;
    for (const a of gm.areaRules.areas) gm.areas.add(a.id);
    gm.openPts = null;
    gm.restCard?.hide?.();
    const list = gm.plantMarks();
    const p = gm.ride.pose();
    const kinds = {};
    for (const m of list) kinds[m.name] = (kinds[m.name] ?? 0) + 1;
    return { before, after: list.length, kinds, allEast: list.every((m) => m.x >= 1000), at: { x: Math.round(p.x), z: Math.round(p.z) }, near700: list.filter((m) => Math.hypot(m.x - p.x, m.z - p.z) < 700).length };
  });
  // 小地図は半径 700m
  await g(() => {
    const mm = window.__dev.game.minimap;
    while (mm.radiusM < 700) mm.step(1);
    while (mm.radiusM > 700) mm.step(-1);
  });
  // 地区を開いた知らせが消えてから、配達アプリの画面を閉じて小地図を撮る
  await page.waitForTimeout(4000);
  await g(() => window.__dev.game.phone.setOpen(false, false));
  await page.waitForTimeout(1200);
  const box = await page.locator(".minimap").first().boundingBox();
  await page.screenshot({ path: `${out}/${lang}-1-minimap.png`, clip: box ? { x: box.x - 8, y: box.y - 8, width: box.width + 16, height: box.height + 16 } : undefined });
  // 世界地図: 印だけ（6 m/px）と、名前の出る縮尺（2.5 m/px）
  for (const [i, mpp] of [[2, 6], [3, 2.5]]) {
    await g((mpp) => {
      const gm = window.__dev.game;
      if (!gm.mapOverlay.isOpen) gm.toggleMap();
      const p = gm.ride.pose();
      gm.mapOverlay.map.setView(p.x + 250 * (mpp / 6), p.z, mpp);
    }, mpp);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${lang}-${i}-map-${mpp}.png` });
  }
  result[lang] = { ...r, errors: errors.slice(0, 5) };
  console.log(lang, JSON.stringify(result[lang]));
  await page.close();
}
writeFileSync(`${out}/result.json`, `${JSON.stringify(result, null, 2)}\n`);
await browser.close();
