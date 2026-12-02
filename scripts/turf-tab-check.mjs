// 商圏のタブの画面の確認（経営と縄張り争いの草案 19.3、S-1）: 島で開業して中堅（7 人）・営業所 2 か所にし、
// 経営の画面の上の「商圏」の札から商圏のタブを開く。小さな地図・接戦の丁目・広げる手を撮り、地図を押して丁目を選ぶ、
// 「地図で見る」を押す。英語でも 1 枚。世界地図の札で縄張りが始めは外れているかも見る。縦 402×680 と横 874×342（左右 61px）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。結果は artifacts/rivalry/turf/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/rivalry/turf";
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
    // 開業して、この 3 週に営業所の周りへ自分で届けた形にする（件数が溜まり、丁目を持つ）
    const c = E.openCompany(m.arena, s, today, at.name, E.nameChoices(s, today)[0], 2_000_000);
    s.player.company = c.id;
    for (let d = 0; d < 5 && c.crew.length < 7; d++) for (const a of E.applicants(s, c, today - d)) if (c.crew.length < 7) c.crew.push({ ...a, no: c.crew.length + 1 });
    c.staff = c.crew.length;
    const second = free.find((x) => x.name !== at.name && Math.hypot(x.x - at.x, x.z - at.z) > 1200);
    E.openDepot(m.arena, s, c, second.name);
    E.putFlyer(c, c.depots[0], today);
    // 営業所の近くの丁目へ、この 3 週に自分で届けた
    const near = m.arena.chomes.filter((x) => Math.hypot(x.x - at.x, x.z - at.z) < 500);
    for (let d = 20; d >= 0; d--) for (const x of near) for (let k = 0; k < 2; k++) E.recordPlayer(s, today - d, x.name, 500);
    m.touch(today);
    const t = m.now;
    const me = t.entities.find((e) => e.id === c.id);
    return { depot: at.name, second: second.name, chomes: me?.chomes ?? 0, area: me?.area ?? 0 };
  });
  await page.waitForTimeout(1500);
  await g(() => window.__dev.game.openCompany());
  await page.waitForTimeout(300);
  // 上の「商圏」の札から開く
  await page.locator(".company .w-kpi-link").click();
  await page.waitForTimeout(400);
  await snap("1-turf");
  result[label].tabSelected = await g(() => document.querySelector(".company .ranking-tab.selected")?.textContent);
  // 地図の真ん中を押す（丁目を選ぶ）
  const cv = page.locator(".turf-canvas");
  const box = await cv.boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  result[label].picked = await page.locator(".turf-info").innerText();
  await snap("2-picked");
  const list = page.locator(".company .ranking-list");
  // 接戦の丁目の「地図で見る」
  const show = page.getByRole("button", { name: "地図で見る" }).first();
  if (await show.count()) {
    await show.click();
    await page.waitForTimeout(300);
    result[label].shown = await page.locator(".turf-info").innerText();
    await snap("3-show-on-map");
  }
  await list.evaluate((e) => (e.scrollTop = e.scrollHeight));
  await page.waitForTimeout(200);
  await snap("4-end");
  result[label].text = await list.innerText();
  // 縦横とも、地図と一覧が枠からはみ出さないか
  result[label].fits = await g(() => {
    const p = document.querySelector(".company").getBoundingClientRect();
    const m = document.querySelector(".turf-map").getBoundingClientRect();
    return { panel: [Math.round(p.left), Math.round(p.right), Math.round(p.top), Math.round(p.bottom)], map: [Math.round(m.width), Math.round(m.height)], inside: m.left >= p.left - 1 && m.right <= p.right + 1, vw: innerWidth, vh: innerHeight, panelInside: p.left >= 0 && p.right <= innerWidth && p.top >= 0 && p.bottom <= innerHeight };
  });
  // 英語
  if (label === "portrait") {
    await g(async () => {
      const I = await import("/src/shared/i18n.ts");
      I.setLang("en");
      window.__dev.game.companyPanel.refresh();
    });
    await page.waitForTimeout(300);
    await list.evaluate((e) => (e.scrollTop = 0));
    await snap("5-en");
    result[label].en = await list.innerText();
    await g(async () => {
      const I = await import("/src/shared/i18n.ts");
      I.setLang("ja");
    });
  }
  await page.locator(".company .stamp-head .btn").click();
  // 世界地図の札: 縄張りが外れているか
  await g(() => window.__dev.game.toggleMap());
  await page.waitForTimeout(800);
  result[label].mapChips = await g(() => [...document.querySelectorAll(".map-chip")].map((b) => `${b.textContent}:${b.classList.contains("on") ? "on" : "off"}`));
  result[label].storedLayers = await g(() => localStorage.getItem("owc:map-layers2"));
  await snap("6-map");
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, portrait: { ...result.portrait, text: undefined, en: undefined }, landscape: { ...result.landscape, text: undefined } }, null, 2));
await browser.close();
