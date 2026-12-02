// はまなす島の配達の確かめ（島の草案 15 章）: スマホの大きさで、はじめから島で配達を始められるか、
// 今いる所の番地、名所 6 か所の読み込み、地区（6 つ）、マイページの実績の一覧、長距離の便の行き先（本土へのフェリー便）を見る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/island-check.mjs。結果は artifacts/island/check。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/island/check";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = {};
for (const [name, vp, safe] of [
  ["portrait", { width: 402, height: 680 }, 0],
  ["landscape", { width: 874, height: 342 }, 61],
]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const g = (fn, arg) => page.evaluate(fn, arg);
  // 世界を指定しない（配達の既定が島か）
  await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  if (safe) await page.addStyleTag({ content: `:root{--safe-l:${safe}px;--safe-r:${safe}px}` });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await page.waitForFunction(() => (window.__dev.view.landmarks?.list.length ?? 0) > 0, null, { timeout: 60000, polling: 250 }).catch(() => {});
  const r = await g(() => {
    const gm = window.__dev.game;
    const v = window.__dev.view;
    return {
      world: v.world.id,
      label: v.world.label,
      mode: gm.mode,
      points: gm.deliveryArea.points.length,
      outsidePoints: gm.deliveryArea.points.filter((p) => p.jo === undefined).length,
      landmarks: (v.landmarks?.list ?? []).map((l) => l.name),
      areas: gm.areaRules.areas.map((a) => `${a.name}（${a.stopName || "はじめから"}）`),
      opened: [...gm.areas],
      hudAddress: document.querySelector(".road-name")?.textContent ?? null,
    };
  });
  await page.screenshot({ path: `${out}/${name}-ride.png` });
  // マイページ（実績）
  await g(() => window.__dev.game.myPage.open(() => window.__dev.game.myPageInfo()));
  await page.waitForTimeout(500);
  const my = await g(() => {
    const t = document.querySelector(".my-page")?.innerText ?? "";
    return { hasAchievements: t.includes("実績"), achievements: window.__dev.game.myPageInfo().achievements.map((a) => `${a.done ? "済" : "未"} ${a.title}`) };
  });
  await g(() => {
    const b = document.querySelector(".my-page-body");
    const sec = [...document.querySelectorAll(".my-page .w-section, .my-page section, .my-page .section")].find((e) => e.textContent.startsWith("実績"));
    if (sec) sec.scrollIntoView();
    else if (b) b.scrollTop = b.scrollHeight;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}-mypage.png` });
  await g(() => window.__dev.game.myPage.close());
  result[name] = { ...r, ...my, errors };
  await page.context().close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
