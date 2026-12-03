// 薄い殻の確かめ（アプリの奪い合いの草案 16 章）: 別のオリジンから配った殻（dist-app）が、素材を公開サイト（ここでは開発サーバー）から読んで
// ホームを出し、島で走り出せるか。ウェブ版（開発サーバー）のホームも横 874×342 で撮る。
// 使い方: APP_SITE=http://localhost:5180 node scripts/build-app.mjs のあと、dist-app を別の口（SHELL_BASE、既定 5190）で配って node scripts/app-shell-check.mjs。結果は artifacts/app-shell/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const web = process.env.MAP_BASE || "http://localhost:5180";
const shell = process.env.SHELL_BASE || "http://localhost:5190";
const out = "artifacts/app-shell";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = {};
for (const [key, base] of [["web", web], ["shell", shell]]) {
  const r = { errors: [], failed: [], hosts: {} };
  result[key] = r;
  const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2 })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => r.errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|WebSocket/.test(m.text()) && r.errors.push(m.text()));
  page.on("requestfailed", (q) => !/\/api\//.test(q.url()) && r.failed.push(q.url()));
  page.on("response", (q) => {
    const h = new URL(q.url()).host;
    r.hosts[h] = (r.hosts[h] ?? 0) + 1;
    if (q.status() >= 400 && !/\/api\//.test(q.url())) r.failed.push(`${q.status()} ${q.url()}`);
  });
  // オープニング（読み込み終わりまで）→ 触れてホーム。左右 61px の欠けを足す
  await page.goto(`${base}/?title=1&time=11&weather=clear&touch=1`);
  await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
  r.title = await page.title();
  r.opening = await page
    .waitForSelector(".opening-status.ready", { timeout: 240000 })
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(900);
  r.openingName = await page.locator(".opening-name").innerText().catch(() => null);
  await page.screenshot({ path: `${out}/${key}-opening.png` });
  await page.locator(".opening").click().catch(() => {});
  await page.waitForTimeout(3000);
  r.home = await page.locator(".title-screen:not(.hidden)").count();
  await page.screenshot({ path: `${out}/${key}-home.png` });
  // 島で走り出す（開発用の入口）
  await page.goto(`${base}/?world=island&fresh=1&notitle=1&time=11&weather=clear`);
  r.ready = await page
    .waitForFunction(() => window.__dev?.state().ready && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 500 })
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}/${key}-ride.png` });
  await page.close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
