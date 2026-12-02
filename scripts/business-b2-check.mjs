// B-2 の画面の確認（業態の草案 7 章）: 島で開業して中堅にし、軽バンを 3 台買って 2 台を運輸に回し、世界を 10 日進める。
// 経営の画面の「運輸」のタブ（車・見込み・荷主と取引）、収支、順位の画面の島内の運輸のタブを撮る。
// 縦 402×680 と横 874×342（左右 61px）。開発サーバーが動いている前提（MAP_BASE、既定 5180）。結果は artifacts/business/b2/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/business/b2";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };

for (const [label, vp, pad] of [
  ["portrait", { width: 402, height: 680 }, 0],
  ["landscape", { width: 874, height: 342 }, 61],
]) {
  const page = await (await browser.newContext({ viewport: vp, hasTouch: true, isMobile: label === "portrait" })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => result.errors.push(`${label}: ${e}`));
  page.on("console", (m) => m.type() === "error" && result.errors.push(`${label}: ${m.text()}`));
  const g = (fn, arg) => page.evaluate(fn, arg);
  const snap = (name) => page.screenshot({ path: `${out}/${label}-${name}.png` });
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.market && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  if (pad) await page.addStyleTag({ content: `:root { --safe-l: ${pad}px !important; --safe-r: ${pad}px !important; --safe-b: 8px !important; }` });

  // 世界の経済を 10 日前から作り直し、10 日前に開業して中堅にし、軽バンを 2 台運輸に回して今日まで進める
  result[label] = await g(async () => {
    const E = await import("/src/shared/economy.ts");
    const I = await import("/src/shared/isle.ts");
    const gm = window.__dev.game;
    const m = gm.market;
    const today = gm.worldToday();
    const start = today - 10;
    const s = E.createEconomy(m.arena, m.state.seed, start);
    m.state = s;
    // 作り直した経済の割り振りを使う（Market の控えは前の経済の物）
    m.cache.clear();
    const free = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, s, x.name, null)).sort((a, b) => b.base - a.base);
    const at = free[Math.floor(free.length * 0.3)];
    const c = E.openCompany(m.arena, s, start, at.name, E.nameChoices(s, start)[0], 3_000_000);
    s.player.company = c.id;
    for (let d = 0; d < 3; d++) for (const a of E.applicants(s, c, start - d)) E.hire(s, c, start - d, a.id);
    for (let i = 0; i < 3; i++) E.buyVehicle(c, "van");
    E.setIsleCars(c, "van", 2);
    for (let d = start; d < today; d++) {
      c.seen = d;
      E.advance(m.arena, s, d);
    }
    m.touch(today);
    // 昨日までの縄張りも作り直した経済で（商圏の「昨日から」）
    m.yesterday = m.compute(today - 1);
    const ships = I.isleShippers(m.arena, s.seed);
    return {
      depot: at.name,
      zones: [...new Set(m.arena.zone)].map((z) => `${z} ${m.arena.zoneName(z)}`),
      shippers: ships.map((x) => `${x.name} ${x.chome} ${x.loads}件 ${x.rate}円`),
      ties: c.ties,
      isled: c.isled,
      npcCars: s.companies.filter((x) => !x.player && x.isleCars).map((x) => `${x.name} ${JSON.stringify(x.isleCars)}`),
    };
  });
  await page.waitForTimeout(2500);
  await g(() => window.__dev.game.openCompany("isle"));
  await page.waitForTimeout(300);
  await snap("1-isle");
  result[label].isleTab = await g(() => document.querySelector(".company .stamp-list").innerText.split("\n").filter(Boolean).slice(0, 40));
  await g(() => document.querySelector(".company .stamp-list").scrollTo(0, 99999));
  await page.waitForTimeout(150);
  await snap("2-isle-bottom");
  await page.locator(".company .ranking-tab", { hasText: "収支" }).click();
  await page.waitForTimeout(150);
  await g(() => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.includes("締めた日"))?.scrollIntoView({ block: "start" }));
  await snap("3-ledger");
  result[label].ledger = await g(() => [...document.querySelectorAll(".company .w-card")].map((e) => e.innerText).filter((t) => /運輸/.test(t)).slice(0, 2));
  await page.locator(".company .stamp-head .btn").first().click();
  await g(() => window.__dev.game.openRanking());
  const panel = ".ranking:not(.company)";
  await page.locator(`${panel} .ranking-groups .ranking-tab`, { hasText: "島内の運輸" }).click();
  await page.waitForTimeout(150);
  await snap("4-ranking-isle");
  result[label].rankingIsle = await g((p) => document.querySelector(`${p} .ranking-list`).innerText.split("\n").filter(Boolean).slice(0, 16), panel);
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
