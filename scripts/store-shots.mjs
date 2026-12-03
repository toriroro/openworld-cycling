// App Store のスクリーンショット（2026-12-03 のユーザーの指定）: iPhone 6.9 型の横向き 2868×1320（956×440 の 3 倍）。
// 左右の安全域 62px（Dynamic Island の側）。開発の頁・数値は出さない。
// MAP_BASE（既定 5180）。node scripts/store-shots.mjs [番号…]。結果は artifacts/store/
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = "artifacts/store";
mkdirSync(out, { recursive: true });
const only = process.argv.slice(2).map(Number);
const b = await chromium.launch({ channel: "chrome" });

async function start(time, extra = "") {
  const p = await (await b.newContext({ viewport: { width: 956, height: 440 }, deviceScaleFactor: 3, hasTouch: true })).newPage();
  await p.routeWebSocket(/.*/, () => {});
  await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=${time}&weather=clear&touch=1${extra}`);
  await p.addStyleTag({ content: ":root{--safe-l:62px !important;--safe-r:62px !important;--safe-b:10px !important}" });
  await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000 });
  await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
  await p.click(".join-card .join-choice").catch(() => {});
  await p.getByText("配達に戻る").click({ timeout: 3000 }).catch(() => {});
  await p.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000 }).catch(() => {});
  await p.evaluate(() => { const gm = window.__dev.game; gm.coach?.setOff(true); gm.carGuideSeen = true; gm.wallet = 12_400; });
  await p.waitForTimeout(1500);
  await clean(p);
  return p;
}
const g = (p, fn, arg) => p.evaluate(fn, arg);
// 段の説明・カットインが重ならないように、撮る前に閉じる
async function clean(p) {
  await g(p, () => { const gm = window.__dev.game; gm.stageGuidePending = null; gm.stageGuide?.hide(); gm.unlockCheckAt = performance.now() + 1e9; });
}
async function acceptNearest(p) {
  return g(p, () => {
    const gm = window.__dev.game;
    const pose = gm.ride.pose();
    const items = gm.feed.items.map((i) => i.order).sort((a, c) => Math.hypot(a.pickup.x - pose.x, a.pickup.z - pose.z) - Math.hypot(c.pickup.x - pose.x, c.pickup.z - pose.z));
    for (const o of items) { gm.acceptFromPhone(o.no); if (gm.deliveries.length) return o.no; }
    return null;
  });
}

const shots = {
  // 1. 自転車で町を走り、配達アプリに注文が並ぶ
  1: async () => {
    const p = await start(10);
    await p.waitForFunction(() => window.__dev.game.feed.items.length >= 3, null, { timeout: 120000 }).catch(() => {});
    await g(p, () => { const gm = window.__dev.game; gm.phone.setOpen(true, false); gm.setPace(3); });
    await p.waitForTimeout(6000);
    await clean(p);
    await p.screenshot({ path: `${out}/1-orders.png` });
  },
  // 2. 受注のカットイン
  2: async () => {
    const p = await start(15);
    await p.waitForFunction(() => window.__dev.game.feed.items.length >= 1, null, { timeout: 120000 }).catch(() => {});
    await g(p, () => { const gm = window.__dev.game; gm.phone.setOpen(false, false); gm.setPace(3); });
    await p.waitForTimeout(4000);
    await acceptNearest(p);
    await g(p, () => window.__dev.game.deliveryPanel?.hide?.());
    await p.waitForTimeout(450);
    await clean(p);
    await p.screenshot({ path: `${out}/2-accept.png` });
  },
  // 3. 車で届け先の前に駐め、人が歩いて渡す
  3: async () => {
    const p = await start(16);
    await g(p, () => { const gm = window.__dev.game; gm.ownCar = true; gm.ownDrive = true; gm.deliveryGuide = "route"; });
    await p.waitForTimeout(1500);
    await p.waitForFunction(() => window.__dev.game.feed.items.length >= 1, null, { timeout: 120000 }).catch(() => {});
    await acceptNearest(p);
    await g(p, () => { const gm = window.__dev.game; gm.phone.setOpen(false, false); gm.deliveryPanel?.hide?.(); gm.setPace(3); gm.timeScale = 3; });
    await p.waitForFunction(() => !!window.__dev.game.carErrand, null, { timeout: 240000, polling: 100 });
    await g(p, () => { window.__dev.game.timeScale = 1; });
    await p.waitForTimeout(2600);
    await clean(p);
    await p.screenshot({ path: `${out}/3-car.png` });
  },
  // 4. 夜の町（窓の明かり）
  4: async () => {
    const p = await start(20.5);
    await g(p, () => { const gm = window.__dev.game; gm.phone.setOpen(false, false); gm.setPace(3); });
    await p.waitForTimeout(9000);
    await clean(p);
    await p.screenshot({ path: `${out}/4-night.png` });
  },
  // 5. 地図（縄張り）
  5: async () => {
    const p = await start(11);
    await g(p, () => { const gm = window.__dev.game; gm.phone.setOpen(false, false); gm.toggleMap(); });
    await p.waitForTimeout(2500);
    for (const t of ["頼み事", "縄張り"]) {
      const c = p.getByText(t, { exact: true }).first();
      if (await c.isVisible().catch(() => false)) await c.click();
      await p.waitForTimeout(300);
    }
    await p.waitForTimeout(1500);
    await clean(p);
    await p.screenshot({ path: `${out}/5-map.png` });
  },
  // 6. 島のシェアの順位（経営は開いたばかりだと数字が 0 なので、順位にした）
  6: async () => {
    const p = await start(11);
    await g(p, () => { const gm = window.__dev.game; gm.phone.setOpen(false, false); gm.openRanking(); });
    await p.waitForTimeout(2500);
    await clean(p);
    await p.screenshot({ path: `${out}/6-ranking.png` });
  },
};
for (const [k, fn] of Object.entries(shots)) {
  if (only.length && !only.includes(Number(k))) continue;
  try { await fn(); console.log("ok", k); } catch (e) { console.log("ng", k, String(e).slice(0, 200)); }
}
await b.close();
