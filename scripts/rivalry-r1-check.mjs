// R-1 の画面の確認（経営と縄張り争いの草案 4 章）: 島で開業し、近くの接戦の丁目へ自分の配達を入れて世界の時計を進め、
// カットイン・順位の速報のタブ・経営の画面の上の欄・地図の接戦の縞と取った丁目の印を撮る。縦 402×680 と横 874×342（左右 61px）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。結果は artifacts/rivalry/r1/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/rivalry/r1";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const DAY = (24 * 3600 * 1000) / 7;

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

  // 開業: 空いた丁目を注文の多さで並べた上から 3 割の所。配達員は今日の応募を全部雇う
  await g(async () => {
    const E = await import("/src/shared/economy.ts");
    const m = window.__dev.game.market;
    const today = m.state.day + 1;
    const free = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, m.state, x.name, null)).sort((a, b) => b.base - a.base);
    const at = free[Math.floor(free.length * 0.3)];
    const c = E.openCompany(m.arena, m.state, today, at.name, E.nameChoices(m.state, today)[0], 400000);
    m.state.player.company = c.id;
    for (const a of E.applicants(m.state, c, today)) E.hire(m.state, c, today, a.id);
    m.touch(today);
  });
  // 開業の段のカットインが済むのを待ってから進める
  await page.waitForTimeout(2500);
  // 営業所から近い順に 3 丁目へ、その丁目の 1 番の件数 + 5 件ぶん届けたことにして、世界の時計を 2 日進める
  const r = await g(async () => {
    const E = await import("/src/shared/economy.ts");
    const N = await import("/src/shared/news.ts");
    const gm = window.__dev.game;
    const m = gm.market;
    const today = m.state.day + 1;
    const c = m.own();
    const at = m.arena.chomes[m.arena.index.get(c.depots[0])];
    const near = m.arena.chomes.map((x, i) => ({ x, i, d: Math.hypot(x.x - at.x, x.z - at.z) })).sort((p, q) => p.d - q.d).slice(1, 4);
    for (const { x, i } of near) for (let k = 0; k < Math.ceil(m.now.lead[i]) + 5; k++) E.recordPlayer(m.state, today, x.name, 500);
    gm.clockOffset += (2 * 24 * 3600 * 1000) / 7;
    return { depot: at.name, targets: near.map((n) => n.x.name), x: at.x, z: at.z, before: N.rivalLine(m.arena, m.now, c.id) };
  });
  result[label] = r;
  // 走る画面の 1 秒ごとの更新で日が締まり、カットインが出る
  await page.waitForFunction(() => /縄張り|順位/.test(document.querySelector(".cutin.show")?.textContent ?? ""), null, { timeout: 20000, polling: 100 }).catch(() => (result[label].noCutIn = true));
  await snap("1-cutin");
  result[label].cutin = await g(() => document.querySelector(".cutin")?.textContent ?? null);
  result[label].mineNews = await g(() => (window.__dev.game.market.state.news ?? []).filter((n) => n.mine).map((n) => `${n.day} ${n.text}`));
  // 順位の速報のタブ
  await g(() => window.__dev.game.openRanking());
  await page.getByRole("button", { name: "速報", exact: true }).click();
  await page.waitForTimeout(200);
  await snap("2-ranking-news");
  result[label].rankingNote = await g(() => document.querySelector(".ranking:not(.company) .ranking-note").innerText);
  result[label].rankingNews = await g(() => document.querySelector(".ranking:not(.company) .ranking-list").innerText.split("\n").slice(0, 12));
  await page.locator(".ranking:not(.company) .stamp-head .btn").click();
  // 経営の画面の上の欄
  await g(() => window.__dev.game.openCompany());
  await page.waitForTimeout(200);
  await snap("3-company-note");
  result[label].companyNote = await g(() => document.querySelector(".company .company-note").innerText);
  await page.locator(".company .stamp-head .btn").click();
  // 地図（取った丁目の周り）
  await g((p) => {
    const gm = window.__dev.game;
    gm.toggleMap();
    gm.mapOverlay.map.setView(p.x, p.z, 4);
  }, r);
  await page.waitForTimeout(800);
  await snap("4-map");
  result[label].marks = await g(() => window.__dev.game.market.marks().length);
  await g(() => window.__dev.game.toggleMap());
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
