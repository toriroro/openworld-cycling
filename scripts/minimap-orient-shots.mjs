// 小地図の向き（2026-12-03）: 設定の「小地図の向き」を北が上（既定）・進む向きが上に切り替えて、横 874×342（左右の安全領域 61px）で撮る。
// 同じ位置・向きで止めて、小地図と画面全体、世界地図（北が上）を並べて比べる。読み直して設定が残るかも見る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/minimap-orient-shots.mjs。結果は artifacts/minimap-orient/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const lang = process.env.LANG_UI || "ja";
const out = "artifacts/minimap-orient";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const q = `world=island&notitle=1&time=11&weather=clear&lang=${lang}`;
const ready = (page) => page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });

const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.routeWebSocket(/.*/, () => {});
page.on("pageerror", (e) => result.errors.push(`${e}`));
page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
const safe = () => page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });

const orientSel = () =>
  page.evaluateHandle(() => [...document.querySelectorAll(".menu-row")].find((r) => /小地図の向き|Minimap orientation/.test(r.textContent))?.querySelector("select"));
// 設定の画面を開いて選び、閉じる（App Store の草案 6.2）
const setOrient = async (v, shot) => {
  await page.evaluate(() => window.__dev.game.settingsPanel.open());
  await page.waitForTimeout(300);
  const sel = await orientSel();
  await sel.scrollIntoViewIfNeeded();
  await sel.selectOption(v);
  if (shot) await page.screenshot({ path: shot });
  await page.evaluate(() => window.__dev.game.settingsPanel.close());
  await page.waitForTimeout(500);
};
const info = () =>
  page.evaluate(() => {
    const g = window.__dev.game;
    const p = g.ride.pose();
    const sel = [...document.querySelectorAll(".menu-row")].find((r) => /小地図の向き|Minimap orientation/.test(r.textContent))?.querySelector("select");
    // 進む向きの方位（北 0°、東 90°）。北は −z、東は +x
    const heading = ((Math.atan2(p.dx, -p.dz) * 180) / Math.PI + 360) % 360;
    return { orient: g.minimap.orient, select: sel?.value ?? null, saved: g.settings.minimapOrient, heading: Math.round(heading), x: Math.round(p.x), z: Math.round(p.z) };
  });

await page.goto(`${base}/?${q}&fresh=1&unlock=all`);
await ready(page);
await safe();
// 自転車店の札を閉じ、斜めの道へ移って止める（北・南・東・西のどれとも違う向きで比べるため）
await page.evaluate(() => window.__dev.depart());
let best = null;
for (const [x, z] of [[-700, 700], [700, 700], [-700, -700], [700, -700], [-1000, 200], [1000, -200], [300, 1000], [-300, -1000]]) {
  await page.evaluate(([x, z]) => window.__dev.teleport(x, z), [x, z]);
  await ready(page);
  await page.waitForTimeout(600);
  const h = await page.evaluate(() => {
    const p = window.__dev.game.ride.pose();
    return (((Math.atan2(p.dx, -p.dz) * 180) / Math.PI) + 360) % 360;
  });
  const off = Math.abs((h % 90) - 45);
  if (!best || off < best.off) best = { x, z, off };
  if (off < 20) break;
}
if (best.off >= 20) {
  await page.evaluate(([x, z]) => window.__dev.teleport(x, z), [best.x, best.z]);
  await ready(page);
}
await page.evaluate(() => window.__dev.depart());
await page.evaluate(() => window.__dev.setPaused(true));
await page.waitForTimeout(800);
// はじめの案内の吹き出しを閉じる（小地図に重なるので）
for (const b of await page.getByRole("button", { name: /分かった|Got it/ }).all()) await b.click().catch(() => {});
await page.waitForTimeout(300);

for (const v of ["north", "heading"]) {
  await setOrient(v, `${out}/${v}-settings.png`);
  result[v] = await info();
  await page.locator(".minimap-wrap").screenshot({ path: `${out}/${v}-minimap.png` });
  await page.screenshot({ path: `${out}/${v}-landscape.png` });
}
// 世界地図（北が上）と比べる
await page.evaluate(() => window.__dev.game.toggleMap());
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/world-map.png` });
await page.evaluate(() => window.__dev.game.toggleMap());

// 進む向きが上のまま保存して読み直し、残るか
await page.evaluate(() => window.__dev.game.save());
await page.waitForTimeout(500);
await page.goto(`${base}/?${q}&unlock=all`);
await ready(page);
await page.waitForTimeout(800);
result.reloaded = await info();

writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
