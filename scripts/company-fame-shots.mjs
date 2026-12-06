// 業者の画面の「地元の評判」（数字の札）と、商圏の地図の印の見本の確かめ（2026-12-06 のユーザーの指摘「文章で改行されて読みづらい。構造化した表示に」）。
// 島で開業して営業所 2 か所・営業所の近くへ自分で期限内に届けた形にし、営業所のタブと商圏のタブを撮る。横 874×342＋左右 61px。英語でも 1 枚ずつ。
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/company-fame-shots.mjs。結果は artifacts/company-fame。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/company-fame";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [] };

for (const lang of ["ja", "en"]) {
  const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => r.errors.push(`${lang}: ${e}`));
  page.on("console", (m) => m.type() === "error" && r.errors.push(`${lang}: ${m.text()}`));
  const g = (fn, arg) => page.evaluate(fn, arg);
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1${lang === "en" ? "&lang=en" : ""}`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.market && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
  r[lang] = await g(async () => {
    const E = await import("/src/shared/economy.ts");
    const m = window.__dev.game.market;
    const s = m.state;
    const today = s.day + 1;
    const free = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, s, x.name, null)).sort((a, b) => b.base - a.base);
    const at = free[Math.floor(free.length * 0.3)];
    const c = E.openCompany(m.arena, s, today, at.name, E.nameChoices(s, today)[0], 2_000_000);
    s.player.company = c.id;
    const second = free.find((x) => x.name !== at.name && Math.hypot(x.x - at.x, x.z - at.z) > 1200);
    E.openDepot(m.arena, s, c, second.name);
    // 営業所の近くの丁目へ、この 5 日に自分で期限内に届けた（地元の評判が付く）
    const near = m.arena.chomes.filter((x) => Math.hypot(x.x - at.x, x.z - at.z) < 600);
    for (let d = 4; d >= 0; d--) for (const x of near) E.recordPlayer(s, today - d, x.name, 500);
    m.touch(today);
    return { depot: at.name, fame: Object.keys(E.fameOf(s, c.id, today)).length };
  });
  await page.waitForTimeout(1200);
  await g(() => window.__dev.game.openCompany());
  await page.waitForTimeout(300);
  const tab = async (ja, en) => {
    await page.locator(".company .ranking-tab", { hasText: lang === "en" ? en : ja }).first().click();
    await page.waitForTimeout(500);
  };
  await tab("営業所", "Depots");
  r[lang].depots = await g(() => [...document.querySelectorAll(".company .w-kpi")].map((k) => k.innerText.replace(/\n+/g, " / ")));
  // 地元の評判の札が見える所まで送る
  await g(() => {
    const head = [...document.querySelectorAll(".company .company-sub")].find((e) => /地元の評判|Local reputation/.test(e.textContent));
    let list = head?.parentElement;
    while (list && list.scrollHeight <= list.clientHeight) list = list.parentElement;
    // 上の見出しの帯（会社の名前・閉じる）の下に来るように
    const bar = document.querySelector(".company .stamp-head")?.getBoundingClientRect().bottom ?? list?.getBoundingClientRect().top ?? 0;
    if (head && list) list.scrollTop += head.getBoundingClientRect().top - Math.max(bar, list.getBoundingClientRect().top) - 6;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${lang}-1-depots.png` });
  await tab("商圏", "Territory");
  // 地図の下の印の見本が見える所まで送る
  await g(() => document.querySelector(".company .turf-legend")?.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(400);
  r[lang].legend = await g(() => [...document.querySelectorAll(".company .turf-legend-item")].map((e) => e.innerText.replace(/\n+/g, " ")));
  await page.screenshot({ path: `${out}/${lang}-2-turf-legend.png` });
  await page.context().close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
