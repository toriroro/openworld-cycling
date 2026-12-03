// 出前アプリの得意（アプリの奪い合いの草案 13 章）: 島で、所属のアプリごとに配達アプリの注文（自転車）を 80 件ずつ作り、種類の割合と距離を数える。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/app-style-check.mjs。結果は artifacts/app-style/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/app-style";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 } })).newPage();
await page.routeWebSocket(/.*/, () => {});
page.on("pageerror", (e) => result.errors.push(String(e)));
await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => window.__dev.game.coach?.setOff(true));
result.apps = await page.evaluate(() => {
  const gm = window.__dev.game;
  gm.delivered = 40;
  // 地区を全部開く（届け先を島全体にする）
  for (const a of gm.areaRules.areas) gm.areas.add(a.id);
  const p = gm.ride.pose();
  const rows = [];
  for (const c of gm.market.state.companies.filter((x) => x.closed === null)) {
    gm.market.state.player.company = c.id;
    const n = { city: 0, errand: 0, far: 0, island: 0, none: 0, made: 0 };
    let dist = 0;
    for (let no = 1; no <= 80; no++) {
      const o = gm.appOrder(p.x, p.z, 9000 + no, 12345 + no * 7);
      if (!o) continue;
      n.made++;
      dist += o.distance;
      n[gm.orderClass(o) ?? "none"]++;
    }
    rows.push({ name: c.name, style: c.style, ...n, meanDistance: Math.round(dist / Math.max(1, n.made)) });
  }
  return rows;
});
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
