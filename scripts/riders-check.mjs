// 島でほかの人と走る（影。島でほかの人と走る草案 3 章）の確認: 2 つの端末（ブラウザの文脈 A・B）で、
// A（戦国デリバリー）でログインして島を走り、記録を送る → B（サイクリング）でログインして読むと、A の走りが影で走る。
// 再生の遅れ（本来 4 分半）は確かめのために 20 秒に縮める。
// 先に: npm run build、npm run db:migrate:local、wrangler dev（.claude/launch.json の worker、8791）。node scripts/riders-check.mjs。結果は artifacts/online/riders。

import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const base = process.env.API_BASE || "http://localhost:8791";
const out = process.env.OUT || "artifacts/online/riders";
mkdirSync(out, { recursive: true });
const vars = Object.fromEntries(
  readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const errors = [];
const result = { errors };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
const stamp = Date.now().toString(36);
const pw = "check horse 2026";

async function device(name, vp = { width: 1280, height: 720 }) {
  const context = await browser.newContext({ viewport: vp });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/status of 40[19]|Failed to load resource/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  await page.goto(`${base}/`);
  await page.fill("input[name=password]", vars.SITE_PASSWORD);
  await Promise.all([page.waitForNavigation(), page.press("input[name=password]", "Enter")]);
  return page;
}
const ready = (page) => page.waitForFunction(() => window.__dev?.game?.loaded && window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 240000, polling: 250 });

/** 設定 → アカウント → 新しく作ってログイン（ゲストの保存は移さない）。読み込み直しを待つ */
async function register(page, id) {
  await page.evaluate(() => window.__dev.game.settingsPanel.open());
  await page.locator(".settings-panel .btn", { hasText: "アカウント" }).click();
  const reg = page.locator(".account-form").nth(1);
  await reg.locator("input").nth(0).fill(id);
  await reg.locator("input").nth(1).fill(pw);
  await reg.locator("input").nth(2).fill(pw);
  const loaded = page.waitForEvent("load", { timeout: 120000 });
  await reg.getByRole("button", { name: "作ってログイン" }).click();
  const keep = page.getByRole("button", { name: "移さない" });
  await Promise.race([loaded, keep.waitFor({ timeout: 30000 }).then(() => keep.click()).catch(() => null)]);
  await loaded.catch(() => null);
  await ready(page);
}

// A: 戦国デリバリーで島を走る
const A = await device("A");
await A.goto(`${base}/?notitle=1&play=delivery&time=11&weather=clear`);
await ready(A);
await register(A, `rtA${stamp}`.slice(0, 16));
await A.evaluate(() => {
  window.__dev.game.coach?.setOff(true);
  window.__dev.game.setPace?.(3);
});
const a0 = await A.evaluate(() => ({ mode: window.__dev.game.mode, pos: window.__dev.game.ride.pose() }));
await A.waitForTimeout(40000);
result.a = { mode: a0.mode, start: a0.pos, end: await A.evaluate(() => window.__dev.game.ride.pose()), flush: await A.evaluate(() => window.__dev.flushTrack()) };
await A.screenshot({ path: `${out}/1-A-delivery.png` });
save();

// B: サイクリングで島に降りて、A の影を見る（遅れは確かめのため 20 秒）
const B = await device("B");
await B.goto(`${base}/?notitle=1&play=cycling&time=11&weather=clear`);
await ready(B);
await register(B, `rtB${stamp}`.slice(0, 16));
result.b = { mode: await B.evaluate(() => window.__dev.game.mode), fetch: await B.evaluate(() => window.__dev.fetchRiders()) };
// 影が 3 秒後に通る所へワープして止まる（ペースは「止まる」。影が後ろから来て横を追い抜く）
const spot = await B.evaluate(() => {
  const l = window.__dev.game.riderLink;
  l.lag = 20000;
  const g = l.ghosts(Date.now() + 3000).sort((a, b) => a.agoMin - b.agoMin)[0];
  return g ? { x: g.pose.x, z: g.pose.z } : null;
});
result.b.ghostAt = spot;
if (spot) {
  await B.evaluate(({ x, z }) => window.__dev.teleport(x, z), spot);
  await B.waitForFunction(() => window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 60000, polling: 250 });
  await B.evaluate(() => window.__dev.game.setPace?.(0));
  for (let i = 0; i < 4; i++) {
    await B.waitForTimeout(i ? 1300 : 2000);
    const info = await B.evaluate(() => window.__dev.ridersInfo());
    (result.b.drawn ??= []).push(info.drawn);
    await B.screenshot({ path: `${out}/2-B-ghost-${i}.png` });
  }
  result.b.info = await B.evaluate(() => window.__dev.ridersInfo());
}
// 表示しないにすると消える
await B.evaluate(() => {
  const s = [...document.querySelectorAll(".settings-panel select")].find((e) => [...e.options].some((o) => o.textContent === "表示しない"));
  s.value = "off";
  s.dispatchEvent(new Event("change"));
});
await B.waitForTimeout(500);
result.b.afterOff = await B.evaluate(() => window.__dev.ridersInfo().drawn.length);
save();
await browser.close();
console.log(JSON.stringify(result, null, 2));
