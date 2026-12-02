// 店の仕入れの確かめ（業態の草案 16 章）: はまなす島で開業して軽自動車に乗り、配達アプリに出る
// 「運輸・店の仕入れ」（東の工業地帯の工場・倉庫 → 市街地の店）を受け、経路の案内で走って届け、報酬・運輸の売上・荷主との取引に入るかを見る。
// あわせて、車の注文を 300 件作って、店の仕入れの割合と受け取り・届け先の場所を数える。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/supply-check.mjs。結果は artifacts/supply/（result.json と画面）。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/supply";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 402 }, deviceScaleFactor: 2 })).newPage();
// 開発サーバーの自動の読み込み直しをつながない（同じフォルダのほかの作業の書き換えで状態が戻らないように）
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
const result = { errors };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));

await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road && window.__dev.game.market && window.__dev.game.streetWork, null, { timeout: 240000, polling: 250 }).catch(async (e) => {
  // 同じフォルダのほかの作業の書きかけでページが読めない時は、頁の誤りを残して止める
  result.note = `読み込めなかった: ${e.message.split("\n")[0]}`;
  save();
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
  process.exit(1);
});
await page.waitForTimeout(1500);

// 地区は全部開いて、はじめの 3 件も済んだ頃。開業して軽自動車に乗る
await g(() => {
  const gm = window.__dev.game;
  for (const a of gm.areaRules.areas) gm.areas.add(a.id);
  gm.openPts = null;
  gm.delivered = 40;
  gm.onTime = 40;
  gm.wallet = 2_000_000;
  gm.openCompany();
});
await page.waitForTimeout(300);
await page.locator(".company-open .btn").first().click();
await page.waitForTimeout(300);
result.drive = await g(() => {
  const gm = window.__dev.game;
  gm.market.own().fleet = { kei: 1 };
  gm.companyPanel.close();
  return gm.chooseDrive("kei");
});
await page.waitForTimeout(500);
result.start = await g(() => {
  const gm = window.__dev.game;
  const p = gm.ride.pose();
  return { driving: gm.driving, company: gm.market.own()?.name ?? null, x: Math.round(p.x), z: Math.round(p.z), industry: gm.view.world.delivery.industry };
});

// 車の注文を作って数える（配達アプリと同じ作り方。今いる所から）
result.sample = await g(() => {
  const gm = window.__dev.game;
  const p = gm.ride.pose();
  const kinds = {};
  const supply = [];
  const t0 = performance.now();
  for (let no = 100000; no < 100300; no++) {
    const o = gm.appOrder(p.x, p.z, no, 4242);
    if (!o) {
      kinds.none = (kinds.none ?? 0) + 1;
      continue;
    }
    kinds[o.kind] = (kinds[o.kind] ?? 0) + 1;
    if (o.kind === "supply") {
      const at = (x, z) => gm.addresses.at(x, z);
      supply.push({ from: o.pickup.name, to: o.dropoff.name, fromX: Math.round(o.pickup.bx), toGrid: at(o.dropoff.bx, o.dropoff.bz)?.jo !== undefined, km: Math.round(o.distance / 100) / 10, approachKm: Math.round(o.approach / 100) / 10, reward: o.reward, limitMin: Math.round(o.limit / 6) / 10 });
    }
  }
  const ms = Math.round(performance.now() - t0);
  const depots = [...new Set(supply.map((s) => s.from.replace(/（.*/, "")))];
  return { kinds, ms, supplyCount: supply.length, depotKinds: depots, allPickupsEast: supply.every((s) => s.fromX >= 1000), allDropsGrid: supply.every((s) => s.toGrid), examples: supply.slice(0, 8) };
});
console.log("sample", JSON.stringify(result.sample.kinds), result.sample.ms, "ms");
save();

// 配達アプリに店の仕入れが出るまで待つ（止まったまま、時計 6 倍）
await g(() => {
  const gm = window.__dev.game;
  gm.appOn = true;
  gm.timeScale = 6;
  gm.deliveryGuide = "route";
  gm.setPace(0);
});
const wait0 = Date.now();
let order = null;
while (Date.now() - wait0 < 8 * 60_000) {
  order = await g(() => {
    const gm = window.__dev.game;
    const it = gm.feed.items.find((i) => i.order.kind === "supply");
    return it ? { no: it.order.no, from: it.order.pickup.name, to: it.order.dropoff.name, reward: it.order.reward, limit: it.order.limit, km: Math.round(it.order.distance / 100) / 10 } : null;
  });
  if (order) break;
  await page.waitForTimeout(1000);
}
result.waitSec = Math.round((Date.now() - wait0) / 1000);
result.order = order;
if (!order) {
  result.note = "配達アプリに店の仕入れが出なかった";
  save();
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
  process.exit(1);
}
// 始めの所の店（燃料店など）の画面が開いていれば閉じて、配達アプリの一覧を写す
await g(() => window.__dev.game.restCard.hide());
await page.waitForTimeout(1200);
result.phoneText = await g(() => document.querySelector(".phone")?.innerText ?? "");
await page.screenshot({ path: `${out}/1-phone.png` });

// 受けて走る
const before = await g(() => {
  const gm = window.__dev.game;
  const s = gm.market.state;
  return { money: gm.money, wallet: gm.wallet, delivered: gm.delivered, isle: s.player.days.reduce((a, d) => a + Object.values(d.isle ?? {}).reduce((x, y) => x + y, 0), 0), ties: { ...(gm.market.own()?.ties ?? {}) } };
});
result.before = before;
await g((no) => {
  const gm = window.__dev.game;
  gm.acceptFromPhone(no);
  gm.setPace(3);
}, order.no);
result.accepted = await g(() => window.__dev.game.deliveries.map((d) => ({ no: d.order.no, kind: d.order.kind, phase: d.phase, target: d.target.name })));
const run0 = Date.now();
let picked = false;
let shotPick = false;
while (Date.now() - run0 < 12 * 60_000) {
  const s = await g(() => {
    const gm = window.__dev.game;
    if (gm.stop) gm.depart();
    const d = gm.deliveries[0];
    const p = gm.ride.pose();
    return { holding: gm.deliveries.length, phase: d?.phase ?? null, delivered: gm.delivered, t: gm.ride.time, x: Math.round(p.x), z: Math.round(p.z), toTarget: d ? Math.round(Math.hypot(d.target.x - p.x, d.target.z - p.z)) : null };
  });
  if (s.phase === "dropoff" && !picked) {
    picked = true;
    result.pickedAt = s;
  }
  if (picked && !shotPick) {
    shotPick = true;
    await page.screenshot({ path: `${out}/2-picked.png` });
  }
  if (s.delivered > before.delivered) {
    result.deliveredAt = s;
    break;
  }
  await page.waitForTimeout(1000);
}
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/3-delivered.png` });
result.after = await g(() => {
  const gm = window.__dev.game;
  const s = gm.market.state;
  return {
    money: gm.money,
    wallet: gm.wallet,
    delivered: gm.delivered,
    isle: s.player.days.reduce((a, d) => a + Object.values(d.isle ?? {}).reduce((x, y) => x + y, 0), 0),
    ties: { ...(gm.market.own()?.ties ?? {}) },
    panel: document.querySelector(".delivery-panel")?.innerText ?? "",
    last: gm.dayLog?.at?.(-1) ?? null,
  };
});
result.ok = !!result.deliveredAt && result.after.isle > before.isle;
save();
console.log(JSON.stringify(result, null, 2));
await browser.close();
