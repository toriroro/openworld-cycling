// 「届けた」の記録を左下の小さな知らせにする案の画面イメージ（2026-12-03 のユーザーの依頼。実装の前に見せる）。
// 1) 今: カットインと「届けた」の画面が重なる 2) 案: 左下に概要がふっと出る（カットインは見える） 3) 案: 知らせを押すと詳しい画面
// 案の部品は頁に差し込んだ仮の物（ソースは変えていない）。開発サーバー前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/result-toast-mock";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await page.routeWebSocket(/.*/, () => {});
await page.goto(`${base}/?play=delivery&fresh=1&unlock=all&time=11&weather=clear&touch=1&notitle=1`);
await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
await page.evaluate(() => localStorage.removeItem("hud-places"));
await page.waitForFunction(() => window.__dev?.game?.ride?.road && window.__dev.game.feed?.items?.length, null, { timeout: 240000 });
await page.waitForSelector(".join-card .join-choice", { timeout: 5000 }).catch(() => {});
await page.click(".join-card .join-choice").catch(() => {});
await page.waitForTimeout(800);
// 自転車店の札は今回の話に関わらないので隠す
await page.addStyleTag({ content: ".rest-card { display: none !important; }" });
// 1) 今
await page.evaluate(() => {
  const gm = window.__dev.game;
  const order = gm.feed.items[0].order;
  window.__order = { reward: order.reward, drop: order.dropoff.name };
  gm.paused = true;
  gm.deliveryPanel.showResult({ order, elapsed: 420, ridden: 1800, reward: order.reward, late: false, bonus: 0 }, 12340 + order.reward, 7, 6, []);
  gm.hud.cutIn("中央2丁目へ通れる", "注文も来る。寄る所に寄ると手当 500 円");
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/1-now.png` });
// 2) 案: まずカットインだけ（届けた画面は出さない）
await page.evaluate(() => {
  const gm = window.__dev.game;
  gm.deliveryPanel.hide();
  gm.hud.cutIn("中央2丁目へ通れる", "注文も来る。寄る所に寄ると手当 500 円");
});
await page.waitForTimeout(450);
await page.screenshot({ path: `${out}/2-cutin.png` });
// 3) 案: カットインが済んだら、左下に概要がふっと出る（数秒で消える。押すと詳しく）
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const o = window.__order;
  const css = document.createElement("style");
  css.textContent = `
  .mock-toast { position: fixed; left: calc(var(--safe-l) + 10px); bottom: calc(var(--safe-b) + 78px); z-index: 12;
    display: flex; align-items: center; gap: 10px; padding: 8px 12px 8px 10px; border-radius: 14px;
    background: rgba(14,18,24,.86); color: #f1f3f5; font: 600 13px system-ui, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.35);
    border-left: 4px solid #5fd38a; }
  .mock-toast .t1 { font-size: 11px; color: #9fe2b6; }
  .mock-toast .money { font-size: 20px; color: #ffd34d; font-variant-numeric: tabular-nums; }
  .mock-toast .sub { font-size: 11px; color: #c8ced6; font-weight: 500; }
  .mock-toast .more { margin-left: 4px; padding: 6px 10px; border-radius: 10px; background: rgba(255,255,255,.12); font-size: 12px; }`;
  document.head.append(css);
  const t = document.createElement("div");
  t.className = "mock-toast";
  t.innerHTML = `<div><div class="t1">届けた・期限内</div><div class="money">+${o.reward.toLocaleString("ja-JP")} 円</div>
    <div class="sub">7 分・1.8 km・今日 7 件目</div></div><div class="more">詳しく ›</div>`;
  document.body.append(t);
});
await page.waitForTimeout(450);
await page.screenshot({ path: `${out}/3-toast.png` });
// 4) 案: 押すと詳しい画面（今の「届けた」の画面をそのまま出す。カットインは済んでいる）
await page.evaluate(() => {
  const gm = window.__dev.game;
  document.querySelector(".mock-toast")?.remove();
  document.querySelector(".cutin")?.classList.add("hidden");
  const order = gm.feed.items[0].order;
  order.reward = window.__order.reward;
  gm.deliveryPanel.showResult({ order, elapsed: 420, ridden: 1800, reward: order.reward, late: false, bonus: 0 }, 12340 + order.reward, 7, 6, []);
});
await page.waitForTimeout(3200);
await page.screenshot({ path: `${out}/4-detail.png` });
await browser.close();
