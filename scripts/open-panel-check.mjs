// 開業の画面の確認（配達の草案 36 の決め直し、2026-12-01）: 条件を満たす前は条件と「開業するとできること」だけ、
// 満たした後は今いる丁目・名前の欄・候補・開業する、が出るか。名前を自分で入れて開業し、業者の名前になるかも見る。
// 横 874×342（左右 61px）を主に、机の細い窓（402×680）も 1 枚。開発サーバーが動いている前提（MAP_BASE、既定 5183）。
// 結果は artifacts/company/open/。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/company/open";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };

for (const [label, vp, pad] of [
  ["landscape", { width: 874, height: 342 }, 61],
  ["narrow", { width: 402, height: 680 }, 0],
]) {
  const page = await (await browser.newContext({ viewport: vp, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => result.errors.push(`${label}: ${e}`));
  page.on("console", (m) => m.type() === "error" && result.errors.push(`${label}: ${m.text()}`));
  const g = (fn, arg) => page.evaluate(fn, arg);
  const snap = (name) => page.screenshot({ path: `${out}/${label}-${name}.png` });
  const list = page.locator(".company .ranking-list");
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.market && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  if (pad) await page.addStyleTag({ content: `:root { --safe-l: ${pad}px !important; --safe-r: ${pad}px !important; --safe-b: 8px !important; }` });
  const r = (result[label] = {});

  // 条件を満たす前
  await g(() => window.__dev.game.openCompany());
  await page.waitForTimeout(400);
  await snap("1-before");
  r.before = { input: await page.locator(".company-name-input").count(), text: await list.innerText() };
  await list.evaluate((e) => (e.scrollTop = e.scrollHeight));
  await page.waitForTimeout(200);
  await snap("2-before-end");
  await page.locator(".company .stamp-head .btn").click();

  // 条件を満たした後
  await g(() => {
    const gm = window.__dev.game;
    gm.money = 20_000;
    gm.delivered = 30;
    gm.openCompany();
  });
  await page.waitForTimeout(400);
  await snap("3-ready");
  const input = page.locator(".company-name-input");
  r.ready = { input: await input.count(), value: await input.inputValue().catch(() => null) };
  // 候補を押すと欄に入る
  const idea = page.locator(".company-name-idea").nth(1);
  const ideaText = await idea.textContent();
  await idea.click();
  r.ready.idea = { ideaText, value: await input.inputValue() };
  // 長すぎる名前・ほかの業者と同じ名前
  await input.fill("あいうえおかきくけこさ");
  r.ready.tooLong = { disabled: await page.locator(".company-open .btn").first().isDisabled(), why: await page.locator(".company-open .stamp-meta").first().textContent() };
  const rival = await g(() => window.__dev.game.market.state.companies.find((c) => c.closed === null).name);
  await input.fill(rival);
  r.ready.same = { disabled: await page.locator(".company-open .btn").first().isDisabled(), why: await page.locator(".company-open .stamp-meta").first().textContent() };
  // 自分で決めた名前
  await input.fill("ぺろ配送");
  await input.press("Enter");
  await list.evaluate((e) => (e.scrollTop = e.scrollHeight));
  await page.waitForTimeout(200);
  await snap("4-named");
  r.ready.named = { disabled: await page.locator(".company-open .btn").first().isDisabled(), why: await page.locator(".company-open .stamp-meta").first().textContent() };
  if (!r.ready.named.disabled) {
    await page.locator(".company-open .btn").first().click();
    await page.waitForTimeout(500);
    r.opened = await g(() => window.__dev.game.market.own()?.name ?? null);
    await snap("5-opened");
  }
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, landscape: { ...result.landscape, before: { ...result.landscape?.before, text: undefined } }, narrow: { ...result.narrow, before: { ...result.narrow?.before, text: undefined } } }, null, 2));
await browser.close();
