// 出前アプリごとの配達アプリの見た目と、自分のアプリの注文だけが届くことの確かめ（アプリの奪い合いの草案 19 章。2026-12-04）。
// 開発サーバー（MAP_BASE、既定 5180）で、横 874×342＋左右 61px。4 つのアプリに順に入り、配達アプリを開いて撮る。
// 自分のアプリの注文かの判定（myAppOrder）の数も数える。結果は artifacts/app-brand/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/app-brand";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 996, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
const r = { errors: [], apps: [] };
page.on("pageerror", (e) => r.errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.evaluate(() => {
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.unlockCheckAt = Infinity;
  g.joinCard?.hide?.();
  // 判定の数を数える
  const orig = g.myAppOrder.bind(g);
  window.__judge = { yes: 0, no: 0 };
  g.myAppOrder = (...a) => {
    const v = orig(...a);
    window.__judge[v ? "yes" : "no"]++;
    return v;
  };
});
await page.locator(".btn", { hasText: "配達に戻る" }).click({ timeout: 3000 }).catch(() => {});
const apps = await page.evaluate(() => window.__dev.game.market.state.companies.filter((c) => !c.player && c.closed === null).map((c) => ({ id: c.id, name: c.name, color: c.color, style: c.style })));
// 走り出す前に（開いた地区の中で）、アプリごとの割合を測る
for (const a of apps) {
  // 300 件の注文の候補を作り、自分のアプリの注文になる割合を、届け先が商圏か・ほかのアプリの丁目かで分ける
  a.rate = await page.evaluate((id) => {
    window.__dev.game.joinCompany(id);
    const g = window.__dev.game;
    const p = g.ride.pose();
    const t = { home: [0, 0], other: [0, 0] };
    for (let no = 100000; no < 100300; no++) {
      const o = g.appOrder(p.x, p.z, no, 12345);
      if (!o) continue;
      const k = g.homeDrop(o) ? "home" : "other";
      t[k][1]++;
      if (Object.getPrototypeOf(g).myAppOrder.call(g, o, 12345, no)) t[k][0]++;
    }
    return { home: `${t.home[0]}/${t.home[1]}`, other: `${t.other[0]}/${t.other[1]}`, avg: Math.round((g.market.now.mine?.avg ?? 0) * 100) / 100 };
  }, a.id);
}
for (const [i, a] of apps.entries()) {
  await page.evaluate((id) => {
    const g = window.__dev.game;
    g.joinCompany(id);
    g.phone.setApp("delivery");
    g.phone.setOpen(true, false);
    g.setPace?.(3);
  }, a.id);
  // 注文が 2 件ほど並ぶまで
  for (let k = 0; k < 80; k++) {
    const n = await page.evaluate(() => window.__dev.game.feed.items.length);
    if (n >= 2) break;
    await page.waitForTimeout(500);
  }
  // 1 件目を選んで開く
  await page.locator(".phone-item").first().click().catch(() => {});
  await page.waitForTimeout(600);
  const b = await page.locator(".phone").boundingBox();
  await page.screenshot({ path: `${out}/${i + 1}-${a.style}.png`, clip: { x: b.x - 6, y: b.y - 6, width: b.width + 12, height: Math.min(342 - b.y + 6, b.height + 12) } });
  a.title = await page.locator(".phone-title").innerText();
  a.home = await page.locator(".phone-kind.turf-home:not(.hidden)").count();
  a.judge = await page.evaluate(() => ({ ...window.__judge }));
  r.apps.push(a);
}
await page.screenshot({ path: `${out}/screen.png` });
// ホーム画面のアイコン
await page.evaluate(() => window.__dev.game.phone.showHome(true));
await page.waitForTimeout(300);
const hb = await page.locator(".phone").boundingBox();
await page.screenshot({ path: `${out}/home.png`, clip: { x: hb.x - 6, y: hb.y - 6, width: hb.width + 12, height: Math.min(342 - hb.y + 6, hb.height + 12) } });
// 個人に戻すと「配達アプリ」
await page.evaluate(() => {
  const g = window.__dev.game;
  g.phone.showHome(false);
  g.joinCompany(null);
});
await page.waitForTimeout(500);
r.individual = await page.locator(".phone-title").innerText();
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
await browser.close();
console.log(JSON.stringify(r, null, 2));
