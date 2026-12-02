// B-1 の画面の確認（業態の草案 7 章）: 島で開業して中堅にし、2 トンを 3 台持たせ、経営の画面の「便」のタブの
// 今日の申し込み（入札の札とボタン）と、入札した後（勝ち・負け）、順位の画面の長距離のタブ、速報を撮る。
// 世界は 6 週進めてから開業する（NPC の便が出そろうように）。縦 402×680 と横 874×342（左右 61px）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。結果は artifacts/business/b1/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/business/b1";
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

  // 世界の経済を 6 週進めてから、空いた丁目に開業。配達員を 3 日分雇って中堅にし、2 トンを 3 台買う
  result[label] = await g(async () => {
    const E = await import("/src/shared/economy.ts");
    const gm = window.__dev.game;
    const m = gm.market;
    const today = gm.worldToday();
    const s = m.state;
    // 世界の日を 6 週前に戻した経済を作り直して今日まで進める（NPC の便を出す）
    const fresh = E.createEconomy(m.arena, s.seed, today - 42);
    E.advance(m.arena, fresh, today - 1);
    m.state = fresh;
    // 作り直した経済の割り振りを使う（Market の控えは前の経済の物）
    m.cache.clear();
    const free = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, fresh, x.name, null)).sort((a, b) => b.base - a.base);
    const at = free[Math.floor(free.length * 0.3)];
    const c = E.openCompany(m.arena, fresh, today, at.name, E.nameChoices(fresh, today)[0], 5_000_000);
    fresh.player.company = c.id;
    for (let d = 0; d < 3; d++) for (const a of E.applicants(fresh, c, today - d)) E.hire(fresh, c, today - d, a.id);
    for (let i = 0; i < 3; i++) E.buyVehicle(c, "truck");
    m.touch(today);
    const npc = fresh.companies.filter((x) => !x.player && x.closed === null).map((x) => ({ name: x.name, staff: x.staff, hauls: (x.hauls ?? []).length, fleet: x.fleet ?? {}, trust: Math.round(x.trust * 100) / 100 }));
    return { depot: at.name, staff: c.staff, npc };
  });
  await page.waitForTimeout(2500);
  // 便のタブ（行き先の道を調べ終わるまで待つ）
  await g(() => window.__dev.game.openCompany("freight"));
  await page.waitForFunction(() => /入札 100%/.test(document.querySelector(".company")?.innerText ?? ""), null, { timeout: 60000, polling: 250 }).catch(() => (result[label].noOffers = true));
  const scrollTo = (text) => g((t) => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.includes(t))?.scrollIntoView({ block: "start" }), text);
  await scrollTo("の申し込み");
  await page.waitForTimeout(200);
  await snap("1-offers");
  result[label].offers = await g(() => [...document.querySelectorAll(".company .w-card")].filter((e) => /入札/.test(e.innerText)).map((e) => e.innerText.split("\n").filter(Boolean)));
  // 申し込みに 100% で順に入札する（勝ち・負けの両方を見る）
  result[label].bids = await g(async () => {
    const F = await import("/src/shared/freight.ts");
    const gm = window.__dev.game;
    const m = gm.market;
    const c = m.own();
    const today = gm.worldToday();
    const dests = gm.destsFor(c.depots[0]);
    const out = [];
    for (const o of F.freightOffers(m.state, c, today, dests)) {
      const why = F.bidCheck(c, today, o);
      if (why) {
        out.push({ id: o.id, big: o.big, why });
        continue;
      }
      const rivals = F.rivalBids(m.state, today, o.id).map((b) => `${b.name} ${b.score.toFixed(3)}`);
      const mine = F.playerScore(m.state, c, today, o, 1).toFixed(3);
      const r = F.bidContract(m.state, c, today, gm.nowMs(), dests, o.id, 1);
      out.push({ id: o.id, mine, rivals, won: !!r.won, to: r.to ?? null });
    }
    m.touch(today);
    gm.companyPanel.refresh();
    return out;
  });
  await page.waitForTimeout(300);
  await scrollTo("の申し込み");
  await page.waitForTimeout(200);
  await snap("2-after-bids");
  result[label].afterBids = await g(() => {
    const subs = [...document.querySelectorAll(".company .company-sub")];
    const i = subs.findIndex((e) => e.textContent.includes("の申し込み"));
    const list = document.querySelector(".company .stamp-list") ?? document.querySelector(".company");
    const text = list.innerText;
    return i >= 0 ? text.slice(text.indexOf(subs[i].textContent)).split("\n").filter(Boolean).slice(0, 20) : [];
  });
  await page.locator(".company .stamp-head .btn").first().click();
  // 順位の長距離のタブと速報
  await g(() => window.__dev.game.openRanking());
  const panel = ".ranking:not(.company)";
  await page.locator(`${panel} .ranking-groups .ranking-tab`, { hasText: "長距離" }).click();
  await page.locator(`${panel} .ranking-tabs:not(.ranking-groups) .ranking-tab`, { hasText: "運賃 1 週" }).click();
  await page.waitForTimeout(150);
  await snap("3-ranking-long");
  result[label].rankingLong = await g((p) => document.querySelector(`${p} .ranking-list`).innerText.split("\n").filter(Boolean).slice(0, 16), panel);
  await page.locator(`${panel} .ranking-groups .ranking-tab`, { hasText: "速報" }).click();
  await page.waitForTimeout(150);
  await snap("4-news");
  result[label].news = await g((p) => document.querySelector(`${p} .ranking-list`).innerText.split("\n").filter(Boolean).slice(0, 12), panel);
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
