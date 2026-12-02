// B-3 の画面の確認（業態の草案 7 章）: 新しい経済（始めの 8 社に得意の業態がある）を 6 週進め、順位の画面の
// 全体（売上 1 週。業者の行の「得意」と業態の札）・島内の運輸・長距離のタブと速報を撮る。
// 縦 402×680 と横 874×342（左右 61px）。開発サーバーが動いている前提（MAP_BASE、既定 5180）。結果は artifacts/business/b3/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/business/b3";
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

  result[label] = await g(async () => {
    const E = await import("/src/shared/economy.ts");
    const gm = window.__dev.game;
    const m = gm.market;
    const today = gm.worldToday();
    const s = E.createEconomy(m.arena, m.state.seed, today - 42);
    for (let d = today - 42; d < today; d++) E.advance(m.arena, s, d);
    m.state = s;
    // 作り直した経済の割り振りを使う（Market の控えは前の経済の物）
    m.cache.clear();
    m.touch(today);
    // 昨日までの縄張りも作り直した経済で（商圏の「昨日から」）
    m.yesterday = m.compute(today - 1);
    return {
      npc: s.companies.filter((c) => c.closed === null).map((c) => ({ name: c.name, focus: E.focusOf(c), staff: c.staff, depots: c.depots.length, isleCars: c.isleCars ?? null, fleet: c.fleet ?? null, hauls: (c.hauls ?? []).length, bidRatio: c.bidRatio ?? null, cash: c.cash })),
      entities: m.now.entities.map((e) => `${e.name} ${e.line} 町${Math.round(e.byLine.town.week / 1000)}k 運${Math.round(e.byLine.island.week / 1000)}k 長${Math.round(e.byLine.long.week / 1000)}k`),
    };
  });
  await page.waitForTimeout(2500);
  await g(() => window.__dev.game.openRanking());
  const panel = ".ranking:not(.company)";
  const tab = (row, name) => page.locator(`${panel} ${row} .ranking-tab`, { hasText: name }).first().click();
  for (const [name, group, key] of [
    ["1-all-week", "全体", "売上 1 週"],
    ["2-isle-week", "島内の運輸", "運賃 1 週"],
    ["3-long-week", "長距離", "運賃 1 週"],
  ]) {
    await tab(".ranking-groups", group);
    await tab(".ranking-tabs:not(.ranking-groups)", key);
    await page.waitForTimeout(150);
    await snap(name);
    result[label][name] = await g((p) => document.querySelector(`${p} .ranking-list`).innerText.split("\n").filter(Boolean).slice(0, 20), panel);
  }
  await tab(".ranking-groups", "速報");
  await page.waitForTimeout(150);
  await snap("4-news");
  result[label].news = await g((p) => document.querySelector(`${p} .ranking-list`).innerText.split("\n").filter(Boolean).slice(0, 20), panel);
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
