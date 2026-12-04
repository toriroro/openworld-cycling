// 配達アプリの注文のカードが、札の多い時に縦に伸びないかの確かめ（2026-12-04 のユーザーの指摘）。
// 開発サーバー（MAP_BASE、既定 5180）で、横 874×342＋左右 61px（タッチ）。札の多い注文を一覧に並べて撮る。結果は artifacts/phone-card/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/phone-card";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 996, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
const r = { errors: [] };
page.on("pageerror", (e) => r.errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.feed?.items?.length, null, { timeout: 240000, polling: 250 });
await page.locator(".btn", { hasText: "配達に戻る" }).click({ timeout: 3000 }).catch(() => {});
r.cards = await page.evaluate(() => {
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.paused = true;
  const o = g.feed.items[0].order;
  const big = { ...o, no: 900001, reward: 12450, kind: "supply", source: "isle", car: true, big: true };
  const mid = { ...o, no: 900002, reward: 2450, car: true };
  const it = (order, more) => ({ order, remain: 97, life: 120, fromHere: 800, block: null, taken: false, here: false, sameWay: false, contested: false, home: false, talk: null, ...more });
  g.phone.setOpen(true, false);
  // ゲームの毎フレームの更新で一覧が戻らないよう、ここで入れた物だけにする
  const up = g.phone.update.bind(g.phone);
  g.phone.update = () => {};
  up([it(big, { sameWay: true, home: true }), it(mid, { sameWay: true }), it(o, {})], "");
  return [...document.querySelectorAll(".phone-item")].slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().height));
});
await page.waitForTimeout(400);
const b = await page.locator(".phone").boundingBox();
await page.screenshot({ path: `${out}/cards.png`, clip: { x: b.x - 6, y: b.y - 6, width: b.width + 12, height: Math.min(342 - b.y + 6, b.height + 12) } });
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
await browser.close();
console.log(JSON.stringify(r));
