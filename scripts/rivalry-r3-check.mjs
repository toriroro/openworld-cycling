// R-3 の画面の確認（経営と縄張り争いの草案 5 章）: 島で開業して中堅（7 人）にし、営業所を 2 か所にして、
// 1 か所に営業所ごとの値段とチラシを入れる。弱っている NPC（買える営業所）と空き営業所を 1 つずつ作り、
// 経営の画面の営業所のタブを撮る。配達アプリの「接戦」の札の数も数える。縦 402×680 と横 874×342（左右 61px）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。結果は artifacts/rivalry/r3/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/rivalry/r3";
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
    const m = window.__dev.game.market;
    const s = m.state;
    const today = s.day + 1;
    const free = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, s, x.name, null)).sort((a, b) => b.base - a.base);
    const at = free[Math.floor(free.length * 0.3)];
    const c = E.openCompany(m.arena, s, today, at.name, E.nameChoices(s, today)[0], 2_000_000);
    s.player.company = c.id;
    // 7 人（中堅）: 今日から前の日の応募を雇う
    for (let d = 0; d < 5 && c.crew.length < 7; d++) for (const a of E.applicants(s, c, today - d)) if (c.crew.length < 7) c.crew.push({ ...a, no: c.crew.length + 1 });
    c.staff = c.crew.length;
    const second = free.find((x) => x.name !== at.name && Math.hypot(x.x - at.x, x.z - at.z) > 1200);
    E.openDepot(m.arena, s, c, second.name);
    E.setDepotPrice(c, c.depots[0], 480);
    E.putFlyer(c, c.depots[0], today);
    // 自分で期限内に届けた（地元の評判）
    for (let i = 0; i < 4; i++) E.recordPlayer(s, today, at.name, 500);
    // 弱っている NPC と空き営業所
    const npc = s.companies.filter((x) => !x.player && x.closed === null);
    npc[npc.length - 1].negDays = 6;
    const v = free.find((x) => x.name !== at.name && x.name !== second.name && !E.depotCheck(m.arena, s, x.name, null));
    s.vacant = [...(s.vacant ?? []), { chome: v.name, until: today + 5, from: npc[0].name }];
    m.touch(today);
    return { depot: at.name, second: second.name, vacant: v.name, offers: E.buyOffers(s).length };
  });
  await page.waitForTimeout(2500);
  await g(() => window.__dev.game.openCompany());
  await page.getByRole("button", { name: "営業所", exact: true }).click();
  await page.waitForTimeout(300);
  await snap("1-depots");
  const list = page.locator(".company .ranking-list");
  await list.evaluate((e) => (e.scrollTop = e.scrollHeight / 2));
  await page.waitForTimeout(200);
  await snap("2-depots-mid");
  await list.evaluate((e) => (e.scrollTop = e.scrollHeight));
  await page.waitForTimeout(200);
  await snap("3-depots-end");
  result[label].text = await list.innerText();
  // 地元の評判の上乗せで、チラシ・値段を入れた営業所の見込みが変わったか
  result[label].estimate = await g(async () => {
    const E = await import("/src/shared/economy.ts");
    const m = window.__dev.game.market;
    const c = m.own();
    const today = m.state.day + 1;
    const now = E.estimate(m.arena, m.state, c, today);
    const plain = E.estimate(m.arena, m.state, c, today, { ...c, prices: {}, flyers: [] });
    return { served: Math.round(now.served + now.lost), plain: Math.round(plain.served + plain.lost) };
  });
  await page.locator(".company .stamp-head .btn").click();
  // 配達アプリの接戦の札（出ている注文のうち、届け先が接戦の丁目の数）
  await page.waitForTimeout(3000);
  result[label].contested = await g(() => ({ shown: document.querySelectorAll(".phone-kind.contested:not(.hidden)").length, rows: document.querySelectorAll(".phone-item").length }));
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, portrait: { ...result.portrait, text: undefined }, landscape: { ...result.landscape, text: undefined } }, null, 2));
await browser.close();
