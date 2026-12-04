// 店の中の確かめ（自転車・車を店で買う草案 S3、2026-12-05）。横 874×342＋左右 61px で:
//   A. 自転車店: はじめの店先（入っている）→ 部屋を見渡してカウンターへ寄る → 自転車の頁（並んだ自転車）→ 電動を買う（その自転車へ寄り、店の人の一言）
//      → 手を入れる頁（壁のヘルメット・ホイール）→ エアロホイール → 整備に戻る（修理台の自転車が電動・深いリム）→ 配達に戻る（店先へ出る）
//   B. 整備工場: 自転車で行く（リフトに客の車）→ 中古車の頁（並べた車）→ 軽を譲ってもらう（その車へ寄り、一言）→ 給油・整備に戻る（リフトに自分の軽）
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/shop-interior-check.mjs。結果は artifacts/shop-interior。PART=A・B で一部だけ。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/shop-interior";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const errors = [];
const r = { errors };
const part = (p) => !process.env.PART || process.env.PART.includes(p);

async function open() {
  const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
  await page.addStyleTag({ content: ":root{--safe-l:61px;--safe-r:61px}" });
  await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
  await page.waitForTimeout(1500);
  return page;
}
const g = (page, fn, arg) => page.evaluate(fn, arg);
async function closeGuides(page) {
  for (let i = 0; i < 30 && (await g(page, () => !!document.querySelector(".stage-guide"))); i++) {
    await g(page, () =>
      [...document.querySelectorAll(".stage-guide button")]
        .filter((b) => b.getClientRects().length)
        .at(-1)
        ?.click(),
    );
    await page.waitForTimeout(150);
  }
  await g(page, () => document.querySelector(".join-card .join-choice")?.click());
  for (let i = 0; i < 4; i++) await g(page, () => [...document.querySelectorAll(".coach-bubble button")].find((b) => b.getClientRects().length)?.click());
}
const state = (page) =>
  g(page, () => {
    const gm = window.__dev.game;
    const c = document.querySelector(".rest-card");
    const b = document.querySelector(".shop-say");
    return {
      inside: gm.shopWas,
      spot: gm.shopRoom?.focused ?? null,
      card: !!c && !c.classList.contains("hidden"),
      kind: gm.restCard.stop?.kind ?? null,
      items: [...(c?.querySelectorAll(".rest-item .rest-name") ?? [])].map((e) => e.textContent),
      say: b && !b.classList.contains("hidden") ? b.textContent : null,
      money: Math.round(gm.money),
      driving: gm.driving ?? null,
      shopOut: gm.shopOut?.phase ?? null,
    };
  });
const press = (page, text) => g(page, (t) => [...document.querySelectorAll(".rest-card .rest-item")].find((b) => b.querySelector(".rest-name")?.textContent === t)?.click(), text);
const shot = async (page, name, wait = 1800) => {
  await page.waitForTimeout(wait);
  // 視点が寄り終えるまで待つ（ヘッドレスは描画が遅い）
  await page.waitForFunction(() => !window.__dev.game.shopRoom || !window.__dev.game.shopWas || window.__dev.game.shopRoom.arrived, null, { timeout: 15000, polling: 200 }).catch(() => {});
  await page.screenshot({ path: `${out}/${name}.png` });
  return state(page);
};

if (part("A")) {
  const page = await open();
  await page.waitForFunction(() => !document.querySelector(".rest-card")?.classList.contains("hidden"), null, { timeout: 30000, polling: 200 }).catch(() => {});
  await closeGuides(page);
  // 見渡す所（入ってすぐ）とカウンター
  r.a0 = await shot(page, "a0-enter", 300);
  r.a1 = await shot(page, "a1-counter", 2500);
  await g(page, () => (window.__dev.game.wallet = 400_000));
  await press(page, "自転車を買う・乗り換える");
  r.a2 = await shot(page, "a2-bikes");
  await press(page, "電動アシスト自転車");
  r.a3 = await shot(page, "a3-ebike");
  await press(page, "整備・リアキャリアに戻る");
  await page.waitForTimeout(200);
  await press(page, "手を入れる（ヘルメット・ホイール）");
  r.a4 = await shot(page, "a4-parts");
  await press(page, "エアロホイール");
  r.a5 = await shot(page, "a5-wheels");
  await press(page, "エアロヘルメット");
  r.a5b = await shot(page, "a5b-helmet");
  await press(page, "整備・リアキャリアに戻る");
  r.a6 = await shot(page, "a6-stand", 2500);
  // 札の外を押しても町の物を押さない
  r.tap = await g(page, () => window.__dev.game.tapAt(0, 0));
  r.fps = await g(
    page,
    () =>
      new Promise((res) => {
        let n = 0;
        const t0 = performance.now();
        const f = () => (++n, performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)));
        requestAnimationFrame(f);
      }),
  );
  r.stats = await g(page, () => {
    const s = window.__dev.game.view.renderer.info.render;
    return { calls: s.calls, triangles: s.triangles };
  });
  await g(page, () => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
  r.a7 = await shot(page, "a7-out", 1500);
  await page.context().close();
}

if (part("B")) {
  const page = await open();
  await closeGuides(page);
  await g(page, () => {
    const gm = window.__dev.game;
    gm.restCard.hide();
    gm.leaveShop();
    gm.wallet = 50_000;
  });
  await page.waitForFunction(() => !window.__dev.game.shopOut, null, { timeout: 30000, polling: 200 }).catch(() => {});
  const st = await g(page, () => {
    const gm = window.__dev.game;
    const p = gm.ride.pose();
    const d = (s) => Math.hypot(s.roadX - p.x, s.roadZ - p.z);
    const s = gm
      .restsForMap()
      .filter((s) => s.kind === "garage")
      .sort((a, b) => d(a) - d(b))[0];
    if (!s) return null;
    if (d(s) > 40) gm.teleport(s.roadX, s.roadZ);
    return s.id;
  });
  r.garage = st;
  await page.waitForFunction(() => window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 120000, polling: 250 });
  await page.waitForTimeout(1200);
  await closeGuides(page);
  await g(
    page,
    (id) => {
      const gm = window.__dev.game;
      gm.restCard.hide();
      const s = gm.restsForMap().find((x) => x.id === id);
      if (s) gm.goToRest(s);
    },
    st,
  );
  await page.waitForFunction(() => window.__dev.game.restCard.stop?.kind === "garage" && window.__dev.game.shopWas === "garage", null, { timeout: 60000, polling: 200 }).catch(() => {});
  r.b0 = await shot(page, "b0-enter", 300);
  r.b1 = await shot(page, "b1-lift", 2500);
  await press(page, "中古車を買う");
  r.b2 = await shot(page, "b2-cars");
  await press(page, "中古の軽自動車（譲ってもらう）");
  r.b3 = await shot(page, "b3-kei", 1200);
  await closeGuides(page);
  await page.waitForTimeout(1500);
  await press(page, "給油・整備に戻る");
  r.b4 = await shot(page, "b4-own-kei", 2500);
  await g(page, () => document.querySelector(".rest-card .delivery-buttons .btn")?.click());
  r.b5 = await shot(page, "b5-out", 1200);
  await page.context().close();
}

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
console.log(JSON.stringify(r, null, 1));
await browser.close();
