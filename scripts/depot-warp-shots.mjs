// キャリアの籠・配達の「拠点へ」ワープ・戻った時に走り始める所（配達の草案 45 章）を、横 874×342（左右の安全領域 61px）で確かめる。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/depot-warp-shots.mjs。結果は artifacts/depot-warp/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/depot-warp";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const H = 3600_000;
const q = `world=island&notitle=1&time=11&weather=clear`;
const ready = (page) => page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.routeWebSocket(/.*/, () => {});
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
const safe = () => page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
const pos = () => page.evaluate(() => {
  const p = window.__dev.game.ride?.road ? window.__dev.game.ride.pose() : null;
  return p ? { x: Math.round(p.x), z: Math.round(p.z) } : null;
});
const warpBtn = () => page.evaluate(() => {
  const b = [...document.querySelectorAll(".map-bar .btn")].find((x) => /拠点へ|ワープ/.test(x.textContent));
  return b ? { text: b.textContent, disabled: b.disabled } : null;
});

// 1. はじめから。リアキャリアを付け、籠の色を空色にして後ろから撮る
await page.goto(`${base}/?${q}&fresh=1&unlock=all`);
await ready(page);
await safe();
await page.evaluate(() => {
  const gm = window.__dev.game;
  gm.gear = "carrier";
  gm.outfit = { ...gm.outfit, bike: { ...gm.outfit.bike, basketColor: "#5d9fd2" } };
  gm.player.setOutfit(gm.outfit);
});
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/1-basket-sky.png` });
// 籠の色の欄（業者の色の見本は縞）
await page.evaluate(() => window.__dev.game.input.push("outfit"));
await page.waitForTimeout(800);
await page.evaluate(() => {
  const row = [...document.querySelectorAll(".of-row")].find((r) => r.textContent.includes("キャリアの籠"));
  row?.scrollIntoView();
});
await page.waitForTimeout(500);
result.basketRow = await page.evaluate(() => {
  const row = [...document.querySelectorAll(".of-row")].find((r) => r.textContent.includes("キャリアの籠"));
  return row ? { swatches: row.querySelectorAll(".of-swatch").length, company: !!row.querySelector(".of-swatch-company") } : null;
});
await page.screenshot({ path: `${out}/2-outfit-basket-row.png` });
// 業者の色を選ぶ
await page.evaluate(() => [...document.querySelectorAll(".of-row")].find((r) => r.textContent.includes("キャリアの籠")).querySelector(".of-swatch-company").click());
result.basketCompany = await page.evaluate(() => window.__dev.game.outfit.bike.basketColor);
await page.evaluate(() => window.__dev.game.input.push("outfit"));
await page.waitForTimeout(800);

// 2. 業者に入っていない時の地図: 「拠点へ」は押せない
await page.evaluate(() => window.__dev.game.toggleMap());
await page.waitForTimeout(1500);
result.noCompany = await warpBtn();
await page.screenshot({ path: `${out}/3-map-no-company.png` });
await page.evaluate(() => window.__dev.game.toggleMap());

// 3. ほかの業者に入る → 「拠点へ」で営業所へ
const joined = await page.evaluate(() => {
  const m = window.__dev.game.market;
  const c = m.state.companies.find((x) => x.closed === null && !x.player && x.depots.length);
  m.state.player.company = c.id;
  return { name: c.name, depots: m.myDepots() };
});
result.joined = joined;
await page.evaluate(() => window.__dev.game.toggleMap());
await page.waitForTimeout(1500);
result.withCompany = await warpBtn();
await page.screenshot({ path: `${out}/4-map-company.png` });
await page.evaluate(() => [...document.querySelectorAll(".map-bar .btn")].find((x) => x.textContent === "拠点へ").click());
await page.waitForTimeout(800);
if (joined.depots.length > 1) {
  result.hint = await page.evaluate(() => document.querySelector(".map-info").textContent);
  const d = joined.depots[0];
  // 地図の上の d を押す代わりに、地図を押した時と同じ処理を呼ぶ
  await page.evaluate((d) => window.__dev.game.mapOverlay.map.opts.game.onTap(d.x, d.z), d);
}
await page.waitForFunction(() => window.__dev.game.ride?.road, null, { timeout: 60000 }).catch(() => null);
await page.waitForTimeout(2500);
const p1 = await pos();
result.afterWarp = { pos: p1, nearestDepot: Math.round(Math.min(...joined.depots.map((d) => Math.hypot(d.x - p1.x, d.z - p1.z)))) };
await page.screenshot({ path: `${out}/5-after-warp.png` });

// 4. 業者にいる時に読み直す → 本店の営業所から
await page.evaluate(async () => {
  const gm = window.__dev.game;
  gm.teleport(gm.view.world.origin.x, gm.view.world.origin.z);
});
await page.waitForFunction(() => window.__dev.game.ride?.road, null, { timeout: 60000 });
await page.waitForTimeout(1500);
result.beforeReload = await pos();
await page.evaluate(() => window.__dev.game.save());
await page.waitForTimeout(800);
await page.goto(`${base}/?${q}`);
await ready(page);
await safe();
await page.waitForTimeout(2500);
const p2 = await pos();
result.reloadCompany = { pos: p2, toHomeDepot: Math.round(Math.hypot(joined.depots[0].x - p2.x, joined.depots[0].z - p2.z)) };
await page.screenshot({ path: `${out}/6-reload-company.png` });

// 5. 業者を抜けて、保存した時刻を 5 時間前にずらして読み直す → おまかせの最後の所から
await page.evaluate(async () => {
  const gm = window.__dev.game;
  gm.market.state.player.company = null;
  await gm.save();
});
await page.addInitScript((ms) => {
  if (sessionStorage.getItem("shift")) return;
  sessionStorage.setItem("shift", "1");
  for (const k of Object.keys(localStorage)) {
    const v = localStorage.getItem(k);
    if (!v || !v.includes('"savedAt"')) continue;
    const d = JSON.parse(v);
    d.savedAt = new Date(Date.now() - ms).toISOString();
    localStorage.setItem(k, JSON.stringify(d));
  }
}, 5 * H);
await page.goto(`${base}/?${q}`);
await ready(page);
await safe();
await page.waitForTimeout(1500);
const p3 = await pos();
result.reloadOmakase = { pos: p3, moved: Math.round(Math.hypot(p3.x - p2.x, p3.z - p2.z)), report: await page.evaluate(() => !document.querySelector(".omakase-report").classList.contains("hidden")) };
await page.screenshot({ path: `${out}/7-omakase-report.png` });
await page.click(".omakase-close").catch(() => null);
const flash = page.waitForFunction(() => /おまかせの続き/.test(document.body.innerText), null, { timeout: 8000 }).then(() => true).catch(() => false);
result.reloadOmakase.note = await flash;
result.reloadOmakase.noteText = await page.evaluate(() => (document.body.innerText.match(/おまかせの続き[^\n]*/) ?? [""])[0]);
await page.screenshot({ path: `${out}/8-omakase-place.png` });

writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
