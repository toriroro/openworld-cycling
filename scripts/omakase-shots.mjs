// おまかせ配達の報告（配達の草案 42.5）: 保存した時刻を 7 時間 12 分前にずらして読み直し、戻った時の報告が出て所持金に入るか、
// もう一度読み直しても二重に入らないか、24 時間で止まるかを、縦 402×680・横 874×342（左右の安全領域 61px）で撮る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/omakase-shots.mjs。結果は artifacts/omakase/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const lang = process.env.LANG_UI || "ja";
const out = "artifacts/omakase";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [] };
const H = 3600_000;
const q = `world=island&notitle=1&time=11&weather=clear&lang=${lang}`;
const ready = (page) => page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
const report = (page) =>
  page.evaluate(() => {
    const root = document.querySelector(".omakase-report");
    const card = document.querySelector(".omakase-card");
    if (!root || root.classList.contains("hidden")) return null;
    const r = card.getBoundingClientRect();
    const btn = card.querySelector(".omakase-close").getBoundingClientRect();
    return { text: card.innerText, card: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], fits: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, scrolls: card.scrollHeight > card.clientHeight + 1, button: [Math.round(btn.width), Math.round(btn.height)] };
  });

for (const [name, vp] of [
  ["portrait", { width: 402, height: 680 }],
  ["landscape", { width: 874, height: 342 }],
]) {
  const r = (result[name] = {});
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${name}: ${m.text()}`));
  const safe = () => (name === "landscape" ? page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" }) : null);

  // 1. はじめから少し進めた所で保存し、保存した時刻を 7 時間 12 分前にずらす
  await page.goto(`${base}/?${q}&fresh=1&unlock=all`);
  await ready(page);
  await page.evaluate(async () => {
    const gm = window.__dev.game;
    gm.wallet = 5000;
    gm.delivered = 12;
    gm.onTime = 12;
    await gm.save();
  });
  // 離れる時の保存（pagehide）で保存した時刻が今に戻るので、次に読み込んだ頁の始めに 1 回だけずらす
  await page.addInitScript((ms) => {
    if (sessionStorage.getItem("omakase-shift")) return;
    sessionStorage.setItem("omakase-shift", "1");
    for (const k of Object.keys(localStorage)) {
      const v = localStorage.getItem(k);
      if (!v || !v.includes('"savedAt"')) continue;
      const d = JSON.parse(v);
      d.savedAt = new Date(Date.now() - ms).toISOString();
      localStorage.setItem(k, JSON.stringify(d));
    }
  }, 7.2 * H);

  // 2. 読み直すと報告が出て、所持金・件数に入る
  await page.goto(`${base}/?${q}`);
  await ready(page);
  await safe();
  await page.waitForSelector(".omakase-report:not(.hidden)", { timeout: 30000 }).catch(() => null);
  await page.waitForTimeout(800);
  r.report = await report(page);
  r.after = await page.evaluate(() => ({ wallet: window.__dev.game.wallet, delivered: window.__dev.game.delivered, energy: Math.round(window.__dev.game.stamina.energyShare * 100) }));
  await page.screenshot({ path: `${out}/${name}-1-report.png` });
  if (r.report?.scrolls) {
    await page.evaluate(() => (document.querySelector(".omakase-card").scrollTop = 1e6));
    await page.screenshot({ path: `${out}/${name}-1-report-bottom.png` });
  }
  await page.click(".omakase-close");
  r.closed = (await report(page)) === null;
  await page.waitForTimeout(1500); // 保存を待つ

  // 3. もう一度読み直しても、二重に入らない
  await page.goto(`${base}/?${q}`);
  await ready(page);
  await page.waitForTimeout(1500);
  r.again = { report: (await report(page)) !== null, wallet: await page.evaluate(() => window.__dev.game.wallet) };

  // 4. 30 時間閉じていた: 24 時間で止める
  await safe();
  await page.evaluate((ms) => window.__dev.game.takeOmakase(Date.now() - ms), 30 * H);
  await page.waitForTimeout(500);
  r.capped = await report(page);
  await page.screenshot({ path: `${out}/${name}-2-capped.png` });
  await page.click(".omakase-close");

  // 5. 設定で切ると何も起きない
  r.off = await page.evaluate((ms) => {
    const gm = window.__dev.game;
    gm.settings.omakase = false;
    const w = gm.wallet;
    gm.takeOmakase(Date.now() - ms);
    gm.settings.omakase = true;
    return { shown: !document.querySelector(".omakase-report").classList.contains("hidden"), gained: gm.wallet - w };
  }, 5 * H);
  await ctx.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
await browser.close();
