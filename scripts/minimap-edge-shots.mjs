// ミニマップの円の外の行き先が縁の線に重なるか、世界地図の縄張りが引いた縮尺だけで塗られるかの確かめ（2026-12-04 のユーザーの指定）。
// 開発サーバー（MAP_BASE、既定 5180）で、横 874×342＋左右 61px。結果は artifacts/minimap-edge/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/minimap-edge";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 996, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
const r = { errors: [] };
page.on("pageerror", (e) => r.errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => {
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.unlockCheckAt = Infinity;
});
// 注文を受けて、ミニマップをいちばん寄せる（行き先が円の外に出る）
let no = null;
for (let i = 0; i < 120 && !no; i++) {
  no = await page.evaluate(() => window.__dev.game.feed?.items?.[0]?.order?.no ?? null);
  if (!no) await page.waitForTimeout(250);
}
await page.evaluate((no) => {
  const g = window.__dev.game;
  if (no) g.acceptFromPhone(no);
  g.phone?.setOpen?.(false, false);
}, no);
// 始めの店の札を閉じ、受け取りから 600m ほど離れる（行き先が円の外に出る）
await page.locator(".btn", { hasText: "配達に戻る" }).click().catch(() => {});
const p0 = await page.evaluate(() => window.__dev.game.ride.pose());
await page.evaluate(({ x, z }) => window.__dev.teleport(x, z), { x: p0.x + 450, z: p0.z + 450 });
await page.waitForFunction(() => window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 60000, polling: 250 });
await page.locator(".btn", { hasText: "配達に戻る" }).click({ timeout: 2000 }).catch(() => {});
for (const [name, n] of [["near", 0], ["mid", 1], ["far", 4]]) {
  await page.evaluate((n) => {
    const mm = window.__dev.game.minimap;
    for (let i = 0; i < 8; i++) mm.step(-1);
    for (let i = 0; i < n; i++) mm.step(1);
  }, n);
  await page.waitForTimeout(800);
  r[name] = await page.evaluate(() => window.__dev.game.minimap.radiusM);
  // 縁の外の余白（6px）も入れて撮る
  const b = await page.locator(".minimap").boundingBox();
  await page.screenshot({ path: `${out}/minimap-${name}.png`, clip: { x: b.x - 10, y: b.y - 10, width: b.width + 20, height: b.height + 20 } });
}
await page.screenshot({ path: `${out}/screen.png` });
// 世界地図: 縄張りの札を入れて、寄った時・引き始め・島全体
await page.keyboard.press("KeyM");
await page.waitForSelector(".map-overlay:not(.hidden)");
const t = page.locator(".map-chip", { hasText: "縄張り" });
if (!(await t.evaluate((b) => b.classList.contains("on")))) await t.click();
for (const mpp of [3, 7, 12]) {
  await page.evaluate((mpp) => { const m = window.__dev.game.mapOverlay.map; m.setView(m.cx, m.cz, mpp); }, mpp);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/turf-${mpp}.png` });
}
await t.click();
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
await browser.close();
console.log(JSON.stringify(r, null, 2));
