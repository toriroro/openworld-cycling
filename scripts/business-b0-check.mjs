// B-0 の画面の確認（業態の草案 7 章）: 島で開業し、便の運賃を収支に入れた形にして、順位の画面の
// 全体（売上 1 週）・町の配達（売上 1 週）・長距離（運賃 1 か月）のタブを撮る。縦 402×680 と横 874×342（左右 61px）。
// 便の結果は手で入れる（直近 7 日、1 日 FSALES 円。既定 15 万円）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。結果は artifacts/business/b0/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/business/b0";
const FSALES = Number(process.env.FSALES || 150_000);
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

  // 開業（空いた丁目を注文の多さで並べた上から 3 割の所）。便の運賃を直近 7 日の収支に入れる
  result[label] = await g(async (fs) => {
    const E = await import("/src/shared/economy.ts");
    const N = await import("/src/shared/news.ts");
    const m = window.__dev.game.market;
    const today = m.state.day + 1;
    const free = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, m.state, x.name, null)).sort((a, b) => b.base - a.base);
    const at = free[Math.floor(free.length * 0.3)];
    const c = E.openCompany(m.arena, m.state, today, at.name, E.nameChoices(m.state, today)[0], 400000);
    m.state.player.company = c.id;
    for (const a of E.applicants(m.state, c, today)) E.hire(m.state, c, today, a.id);
    const row = (day) => ({ day, sales: 0, served: 0, lost: 0, own: 0, ownCount: 0, wages: 0, depots: 0, vehicles: 0, dist: 0, fsales: fs, fuel: 0, fee: 0, trips: 2, late: 0, dropped: 0, cash: c.cash });
    c.ledger = Array.from({ length: 7 }, (_, i) => row(today - 7 + i));
    m.touch(today);
    const me = m.now.entities.find((e) => e.id === c.id);
    return {
      depot: at.name,
      me: { name: me.name, line: me.line, salesWeek: me.salesWeek, byLine: me.byLine },
      order: N.salesOrder(m.now).map((i) => `${m.now.entities[i].name} ${m.now.entities[i].salesWeek} ${m.now.entities[i].line}`),
      rival: N.rivalLine(m.arena, m.now, c.id),
    };
  }, FSALES);
  await page.waitForTimeout(2500);
  await g(() => window.__dev.game.openRanking());
  const panel = ".ranking:not(.company)";
  const tab = (row, name) => page.locator(`${panel} ${row} .ranking-tab`, { hasText: name }).first().click();
  for (const [name, group, key] of [
    ["1-all-week", "全体", "売上 1 週"],
    ["2-town-week", "町の配達", "売上 1 週"],
    ["3-long-month", "長距離", "運賃 1 か月"],
  ]) {
    await tab(".ranking-groups", group);
    await tab(".ranking-tabs:not(.ranking-groups)", key);
    await page.waitForTimeout(150);
    await snap(name);
    result[label][name] = await g((p) => document.querySelector(`${p} .ranking-list`).innerText.split("\n").slice(0, 14), panel);
  }
  result[label].note = await g((p) => document.querySelector(`${p} .ranking-note`).innerText, panel);
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
