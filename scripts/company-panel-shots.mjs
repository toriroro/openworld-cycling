// 経営の画面の確認（2026-12-04 のユーザーの指定）。配達員の顔と名前（ のユーザーの指定「配達員の顔が見れたら愛着が湧いて良さそう」「顔に加え名前が欲しい」）。
// 開業して 2 日分の応募を雇い、経営の画面の「配達員」のタブ（雇った人と今日の応募）を横 874×342（左右 61px）で撮る。
// 顔の作りの見本として、id を変えた顔を 24 人分並べた絵も撮る。開発サーバー（MAP_BASE、既定 5180）。値段ごとの今日の見込み（収支のタブ）も撮る。結果は artifacts/company-panel/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/company-panel";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [] };
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
page.on("pageerror", (e) => r.errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.market && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
// 世界の時計を昼（12 時ごろ）へずらす（配達員が働いている時間。空の ?time=11 は世界の時計を変えない）
r.clock = await page.evaluate(async () => {
  const W = await import("/src/shared/world/weather.ts");
  const gm = window.__dev.game;
  for (let k = 0; k < 400; k++) {
    const h = W.worldHour(Date.now() + gm.clockOffset);
    if (h >= 11.5 && h < 12.5) return Math.round(h * 10) / 10;
    gm.clockOffset += 60_000;
  }
  return null;
});
r.crew = await page.evaluate(async () => {
  const E = await import("/src/shared/economy.ts");
  const gm = window.__dev.game;
  const m = gm.market;
  const s = m.state;
  const today = gm.worldToday();
  let c = m.own();
  if (!c) {
    // 営業所は今いる所の近くに（小地図に配達員が出るように）
    const p = gm.ride.pose();
    const d = (x) => (x.x - p.x) ** 2 + (x.z - p.z) ** 2;
    const at = m.arena.chomes.filter((x) => !E.depotCheck(m.arena, s, x.name, null)).sort((a, b) => d(a) - d(b))[0];
    c = E.openCompany(m.arena, s, today, at.name, E.nameChoices(s, today)[0], 2_000_000);
    s.player.company = c.id;
  }
  for (let d = 1; d <= 2; d++) for (const a of E.applicants(s, c, today - d)) E.hire(s, c, today - d, a.id);
  m.touch(today);
  return c.crew.length;
});
await page.waitForTimeout(4500);
await page.evaluate(() => window.__dev.game.openCompany("crew"));
await page.waitForTimeout(600);
await page.evaluate(() => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.trim() === "配達員")?.scrollIntoView({ block: "start" }));
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/1-crew.png` });
await page.evaluate(() => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.includes("応募"))?.scrollIntoView({ block: "start" }));
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/2-applicants.png` });
r.names = await page.evaluate(() => [...document.querySelectorAll(".company .w-card-title")].map((e) => e.textContent).slice(0, 10));
// 働く辺り: 全員の札と地図、地図を押した後（今日の見込みの変わり方）
await page.evaluate(() => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.trim() === "働く辺り")?.scrollIntoView({ block: "start" }));
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/5-areas.png` });
const cv = page.locator(".company .area-map canvas");
const box = await cv.boundingBox();
if (box) await page.mouse.click(box.x + box.width * 0.58, box.y + box.height * 0.35);
await page.waitForTimeout(400);
r.areaNote = await page.evaluate(() => document.querySelector(".company .area-note")?.textContent ?? null);
await page.evaluate(() => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.trim() === "働く辺り")?.scrollIntoView({ block: "start" }));
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/6-area-set.png` });
// 1 人だけ別の辺りへ（2 人目を選んで地図を押す）
await page.locator(".company .area-who-btn").nth(2).click();
await page.waitForTimeout(300);
const cv2 = page.locator(".company .area-map canvas");
await cv2.scrollIntoViewIfNeeded();
const box2 = await cv2.boundingBox();
if (box2) await cv2.click({ position: { x: box2.width * 0.42, y: box2.height * 0.7 } });
await page.waitForTimeout(400);
r.areas = await page.evaluate(() => {
  const c = window.__dev.game.market.own();
  return { all: c.area ?? null, crew: c.crew.map((x) => x.area ?? null), note: document.querySelector(".company .area-note")?.textContent ?? null, who: [...document.querySelectorAll(".company .area-who-btn.on")].map((e) => e.textContent) };
});
await page.evaluate(() => [...document.querySelectorAll(".company .company-sub")].find((e) => e.textContent.trim() === "働く辺り")?.scrollIntoView({ block: "start" }));
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/7-area-one.png` });
// 世界地図と小地図の配達員
await page.evaluate(() => window.__dev.game.companyPanel.close?.());
await page.locator(".company .btn", { hasText: "閉じる" }).first().click().catch(() => {});
await page.evaluate(() => document.querySelectorAll(".rest-card .btn").forEach((b) => /閉じる/.test(b.textContent) && b.click()));
// 小地図: 指示を消して営業所（今いる所の近く）の周りで働かせ、コーチの吹き出しも閉じる
r.minimapCrew = await page.evaluate(async () => {
  const E = await import("/src/shared/economy.ts");
  const gm = window.__dev.game;
  const m = gm.market;
  const c = m.own();
  E.setArea(m.arena, c, null, null);
  gm.coach?.setOff?.(true);
  const p = gm.ride.pose();
  return gm.crewMarks().map((x) => Math.round(Math.hypot(x.x - p.x, x.z - p.z)));
});
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/8-minimap.png` });
r.marks = await page.evaluate(() => ({ turf: window.__dev.game.feat?.turf, n: window.__dev.game.crewMarks().length }));
await page.evaluate(() => window.__dev.game.toggleMap());
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/9-worldmap.png` });
// 配達員の辺りを拡大（名前が出る）
await page.evaluate(() => {
  const gm = window.__dev.game;
  const p = gm.crewMarks()[0];
  const map = gm.mapOverlay.map;
  map.cx = p.x;
  map.cz = p.z;
  map.mpp = 2;
  map.dirty = true;
});
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/10-worldmap-zoom.png` });
await page.evaluate(() => window.__dev.game.toggleMap());
// 値段ごとの今日の見込み
await page.evaluate(() => window.__dev.game.openCompany("ledger"));
await page.waitForTimeout(400);
await page.evaluate(() => document.querySelector(".company .price-table")?.closest(".w-card")?.scrollIntoView({ block: "start" }));
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/4-price.png` });
r.price = await page.evaluate(() => [...document.querySelectorAll(".company .price-row")].map((e) => e.innerText.replace(/s+/g, " ")));
// 見出しの帯を掴んで右へ動かす（運転しながら道が見えるように）
const head = page.locator(".company .stamp-head");
const hb = await head.boundingBox();
await page.mouse.move(hb.x + 120, hb.y + 20);
await page.mouse.down();
await page.mouse.move(hb.x + 260, hb.y + 30, { steps: 8 });
await page.mouse.move(hb.x + 420, hb.y + 40, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);
r.moved = await page.evaluate(() => document.querySelector(".company").style.translate);
await page.screenshot({ path: `${out}/11-moved.png` });
// 2 回押すと真ん中に戻る
const hb2 = await head.boundingBox();
await page.mouse.click(hb2.x + 120, hb2.y + 20);
await page.mouse.click(hb2.x + 120, hb2.y + 20);
await page.waitForTimeout(200);
r.reset = await page.evaluate(() => document.querySelector(".company").style.translate);
// 順位表からスカウト: 売上 1 週の順で、個人配達員の行を開く → スカウト
await page.locator(".company .btn", { hasText: "閉じる" }).first().click().catch(() => {});
await page.evaluate(() => window.__dev.game.openRanking());
await page.waitForTimeout(400);
await page.locator(".ranking:not(.company) .ranking-tab", { hasText: "売上 1 週" }).first().click();
await page.waitForTimeout(300);
const solo = page.locator(".ranking:not(.company) .ranking-item", { has: page.locator(".ranking-face") }).first();
r.soloName = await solo.locator(".ranking-name-text").textContent();
await solo.locator(".ranking-row").click();
await page.waitForTimeout(300);
await solo.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${out}/12-scout.png` });
await solo.locator(".ranking-join").click();
await page.waitForTimeout(500);
r.scouted = await page.evaluate((n) => window.__dev.game.market.own().crew.some((x) => x.id === "solo:" + n), r.soloName);
r.stillListed = await page.evaluate((n) => [...document.querySelectorAll(".ranking:not(.company) .ranking-name-text")].some((e) => e.textContent === n), r.soloName);
await page.evaluate(() => window.__dev.game.openCompany("crew"));
await page.waitForTimeout(400);
await page.evaluate((n) => [...document.querySelectorAll(".company .w-card-title")].find((e) => e.textContent.startsWith(n))?.closest(".w-card")?.scrollIntoView({ block: "center" }), r.soloName);
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/13-scouted-crew.png` });
// 見本: 24 人の顔
await page.evaluate(async () => {
  const { crewFaceSvg } = await import("/src/ui/crew-face.ts");
  const { crewName } = await import("/src/shared/crew-looks.ts");
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;inset:0;z-index:99999;background:#111;display:grid;grid-template-columns:repeat(12,1fr);gap:8px;padding:12px;color:#ddd;font:11px sans-serif;text-align:center";
  for (let i = 0; i < 24; i++) {
    const id = `a${100 + i}-${i % 3}`;
    const cell = document.createElement("div");
    cell.innerHTML = `<span class="crew-face" style="display:inline-block;width:52px;height:52px">${crewFaceSvg(12345, id)}</span><div>${crewName(12345, id).ja}</div>`;
    box.appendChild(cell);
  }
  document.body.appendChild(box);
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/3-lineup.png` });
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
await browser.close();
console.log(JSON.stringify(r, null, 1));
