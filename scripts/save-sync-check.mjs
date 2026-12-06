// 端末の保存とサーバーの保存の食い違いを選ぶ画面と、選んだ後の再確認の確かめ（2026-12-06 のユーザーの指定）。
// サーバーは使わず、/api/me・/api/save を Playwright で返す（ログインした状態は端末の保存に置く。パスワードは使わない）。横 874×342＋左右 61px:
//   0. 本物の保存を 1 つ作る（サーバーの保存なし → ゲームが保存を書く）。それを元に、この端末とサーバーの中身を作る
//   A. 起動の時に食い違う・この端末が新しい: 選ぶ画面で、この端末の方が先（左）・「新しい」の印。勧めていない方（サーバー）を押すと
//      再確認に「勧めた方ではない」が出る・「上書きする」はすぐには押せない → 戻る → この端末の方 → 上書きする → サーバーへ送る（baseRev = サーバーの rev）
//   B. 起動の時に食い違う・サーバーが新しい（前の版の同期の記録で、changedAt が無い）: サーバーの方が先。ゲームが保存し続けても
//      この端末の「最後に変わった」は進まず、勧める方が入れ替わらない。選んで上書きすると読み込み直して、サーバーの所持金になる
//   C. 遊んでいる間: 所持金が動いた保存は 8 秒の間で送る（30 秒を待たない）
//   D. 食い違って見えても、サーバーの方が進んでいない（この端末 153 件・383.7 km、サーバー 151 件・378.1 km）: 選ぶ画面を出さず、
//      この端末の保存でサーバーを上書きする（baseRev = サーバーの rev）。2026-12-06 のユーザーの報告と指定
// 開発サーバーが動いている前提（MAP_BASE、既定 5186）。node scripts/save-sync-check.mjs。結果は artifacts/save-sync。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5186";
const out = process.env.OUT || "artifacts/save-sync";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const r = { errors: [] };
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";
const account = { loginId: "tester01", regNo: 1, createdAt: Date.now() - 86400000 };
const URL0 = `${base}/?notitle=1&time=11&weather=clear&touch=1`;

/** api: { get(): SaveResponse, put(body): {status, json} } */
async function device(name, seed, api) {
  const ctx = await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true });
  await ctx.addInitScript(
    ({ account, seed }) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("owc:auth", JSON.stringify({ token: "test-token", account }));
      for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
    },
    { account, seed },
  );
  const page = await ctx.newPage();
  page.on("pageerror", (e) => r.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/status of 40[19]|Failed to load resource/.test(m.text()) && r.errors.push(`${name}: ${m.text()}`));
  const log = [];
  await page.route("**/api/me", (rt) => rt.fulfill({ json: { account } }));
  await page.route("**/api/save**", async (rt) => {
    const req = rt.request();
    if (req.method() === "PUT") {
      const body = JSON.parse(req.postData() || "{}");
      log.push({ t: Date.now(), m: "PUT", baseRev: body.baseRev, money: body.data?.worlds && Object.values(body.data.worlds).map((w) => w?.work?.money) });
      const res = api.put(body);
      return rt.fulfill({ status: res.status, json: res.json });
    }
    log.push({ t: Date.now(), m: "GET", have: new URL(req.url()).searchParams.get("have") });
    return rt.fulfill({ json: api.get() });
  });
  await page.goto(URL0);
  await page.addStyleTag({ content: SAFE });
  return { ctx, page, log };
}
const ready = (page) => page.waitForFunction(() => window.__dev?.game?.loaded && window.__dev.state().ready, null, { timeout: 180000, polling: 250 });
const panelText = (page) => page.evaluate(() => document.querySelector(".account")?.innerText ?? "");
const cards = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".account .sync-card")].map((c) => ({ side: c.dataset.side, cls: c.className, text: c.innerText.replace(/\n+/g, " / ") })),
  );
// 起動の時の帯（配達圏を広げる、など）が消えるまで待ってから撮る
const waitChoice = (page) => page.waitForSelector(".account:not(.hidden) .sync-card", { timeout: 120000 }).then(() => page.waitForTimeout(5000));

// 0. 本物の保存を作る
const d0 = await device("seed", {}, { get: () => ({ rev: 0 }), put: () => ({ status: 200, json: { rev: 1, updatedAt: Date.now() } }) });
await ready(d0.page);
await d0.page.evaluate(() => window.__dev.save());
const stored = await d0.page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^owc:save[^@]*@r1$/.test(k))));
await d0.ctx.close();
const [saveKey, saveJson] = Object.entries(stored)[0] ?? [];
if (!saveKey) throw new Error("保存ができなかった");
const world = saveKey === "owc:save@r1" ? "generated" : saveKey.replace(/^owc:save-|@r1$/g, "");
r.world = world;
const baseSave = JSON.parse(saveJson);
const variant = (money, delivered, savedAt, odometer = baseSave.odometer) => ({ ...baseSave, savedAt: new Date(savedAt).toISOString(), odometer, work: { ...baseSave.work, money, delivered } });
const now = Date.now();
const H = 3600_000;

// A. この端末が新しい
{
  const local = variant(5550, 8, now - 2 * 60_000, 18_400);
  const server = variant(7770, 12, now - 2 * H, 24_100);
  let serverRev = 4;
  const puts = [];
  const A = await device(
    "A",
    { [saveKey]: local, "owc:sync@r1": { rev: 3, dirty: true, syncedAt: now - 3 * H, changedAt: now - 2 * 60_000 } },
    {
      get: () => ({ rev: serverRev, updatedAt: now - 2 * H, data: { v: 1, worlds: { [world]: server } } }),
      put: (body) => {
        puts.push(body.baseRev);
        if (body.baseRev !== serverRev) return { status: 409, json: { error: "conflict", rev: serverRev, updatedAt: now - 2 * H, data: { v: 1, worlds: { [world]: server } } } };
        serverRev++;
        return { status: 200, json: { rev: serverRev, updatedAt: Date.now() } };
      },
    },
  );
  await waitChoice(A.page);
  await A.page.waitForTimeout(600);
  r.A = { cards: await cards(A.page), panel: await panelText(A.page) };
  await A.page.screenshot({ path: `${out}/A-1-choice.png` });
  // 勧めていない方（サーバー）を押す
  await A.page.locator('.sync-card[data-side="server"] .btn').click();
  await A.page.waitForSelector(".sync-confirm");
  r.A.confirmServer = { panel: await panelText(A.page), okDisabledAtOnce: await A.page.locator(".sync-confirm .btn.danger").isDisabled() };
  await A.page.screenshot({ path: `${out}/A-2-confirm-not-suggested.png` });
  await A.page.waitForTimeout(1000);
  r.A.confirmServer.okDisabledLater = await A.page.locator(".sync-confirm .btn.danger").isDisabled();
  // 戻る → この端末の方
  await A.page.locator(".sync-confirm .btn", { hasText: "戻る" }).click();
  await A.page.waitForSelector(".sync-card .btn");
  r.A.backToChoice = (await cards(A.page)).map((c) => c.side);
  await A.page.locator('.sync-card[data-side="local"] .btn').click();
  await A.page.waitForSelector(".sync-confirm");
  r.A.confirmLocal = await panelText(A.page);
  await A.page.screenshot({ path: `${out}/A-3-confirm-local.png` });
  await A.page.waitForTimeout(1000);
  await A.page.locator(".sync-confirm .btn.danger").click();
  await A.page.waitForFunction(() => !document.querySelector(".account .sync-card"), null, { timeout: 30000 });
  await A.page.waitForFunction(() => /同期済み|まで同期済み/.test(document.querySelector(".account")?.innerText ?? ""), null, { timeout: 30000 }).catch(() => {});
  r.A.after = { panel: (await panelText(A.page)).split("\n").slice(0, 8), puts, serverRev };
  await A.page.screenshot({ path: `${out}/A-4-after.png` });
  await A.ctx.close();
}

// B. サーバーが新しい
{
  const local = variant(5550, 8, now - 3 * H, 18_400);
  const server = variant(7770, 12, now - 10 * 60_000, 24_100);
  const B = await device(
    "B",
    // 前の版の同期の記録（changedAt が無い）: 食い違った時の保存の時刻で止まるか
    { [saveKey]: local, "owc:sync@r1": { rev: 3, dirty: true, syncedAt: now - 4 * H } },
    {
      get: () => ({ rev: 4, updatedAt: now - 10 * 60_000, data: { v: 1, worlds: { [world]: server } } }),
      put: () => ({ status: 409, json: { error: "conflict", rev: 4, updatedAt: now - 10 * 60_000, data: { v: 1, worlds: { [world]: server } } } }),
    },
  );
  await waitChoice(B.page);
  await B.page.waitForTimeout(600);
  r.B = { cards: await cards(B.page) };
  await B.page.screenshot({ path: `${out}/B-1-choice.png` });
  // ゲームの保存が何度か入ってから（10 秒ごと）も同じか
  await B.page.evaluate(() => window.__dev.save());
  await B.page.waitForTimeout(1500);

  await B.page.locator('.sync-card[data-side="server"] .btn').click();
  await B.page.waitForSelector(".sync-confirm");
  r.B.confirm = await panelText(B.page);
  // 再確認は描き直すので、勧める方が入れ替わっていれば「勧めた方ではない」が出る
  r.B.stable = !r.B.confirm.includes("勧めた方");
  await B.page.screenshot({ path: `${out}/B-2-confirm-server.png` });
  await B.page.waitForTimeout(1000);
  await Promise.all([B.page.waitForEvent("load", { timeout: 60000 }), B.page.locator(".sync-confirm .btn.danger").click()]);
  await ready(B.page);
  r.B.after = { money: await B.page.evaluate(() => window.__dev.game.money), accountOpen: await B.page.evaluate(() => !document.querySelector(".account")?.classList.contains("hidden")) };
  await B.page.screenshot({ path: `${out}/B-3-after.png` });
  await B.ctx.close();
}

// C. 遊んでいる間に所持金が動いたら、8 秒の間で送る
{
  let rev = 4;
  const C = await device(
    "C",
    { [saveKey]: baseSave, "owc:sync@r1": { rev: 4, dirty: false, syncedAt: now - 60_000 } },
    { get: () => ({ rev, updatedAt: now - 60_000 }), put: () => ({ status: 200, json: { rev: ++rev, updatedAt: Date.now() } }) },
  );
  await ready(C.page);
  await C.page.evaluate(() => window.__dev.setPaused(true));
  // 1 回目（起動の後に初めて送る）
  await C.page.evaluate(async () => {
    window.__dev.game.money += 1000;
    await window.__dev.save();
  });
  await C.page.waitForFunction(() => true);
  const t0 = Date.now();
  await C.page.waitForTimeout(3000);
  const firstPuts = C.log.filter((l) => l.m === "PUT").length;
  // 2 回目: 送ってすぐにまた所持金が動く → 8 秒の間（30 秒ではない）
  const t1 = Date.now();
  await C.page.evaluate(async () => {
    window.__dev.game.money += 500;
    await window.__dev.save();
  });
  await C.page.waitForTimeout(12_000);
  const puts = C.log.filter((l) => l.m === "PUT");
  r.C = { firstPuts, putsAfter12s: puts.length, gapsMs: puts.map((p) => p.t - t0), secondAfterMs: puts[1] ? puts[1].t - t1 : null };
  await C.ctx.close();
}

// D. サーバーが遅れているだけ: 選ぶ画面を出さずに上書き
{
  const local = variant(0, 153, now - 60_000, 383_700);
  const server = variant(0, 151, now - 60_000, 378_100);
  let serverRev = 4;
  const puts = [];
  const D = await device(
    "D",
    { [saveKey]: local, "owc:sync@r1": { rev: 3, dirty: true, syncedAt: now - 2 * 60_000, changedAt: now - 60_000 } },
    {
      get: () => ({ rev: serverRev, updatedAt: now - 60_000, data: { v: 1, worlds: { [world]: server } } }),
      put: (body) => {
        puts.push(body.baseRev);
        if (body.baseRev !== serverRev) return { status: 409, json: { error: "conflict", rev: serverRev, updatedAt: now - 60_000, data: { v: 1, worlds: { [world]: server } } } };
        serverRev++;
        return { status: 200, json: { rev: serverRev, updatedAt: Date.now() } };
      },
    },
  );
  await ready(D.page);
  await D.page.waitForTimeout(6000);
  r.D = {
    choiceShown: await D.page.evaluate(() => !!document.querySelector(".account .sync-card")),
    puts,
    serverRev,
    sync: await D.page.evaluate(() => JSON.parse(localStorage.getItem("owc:sync@r1") ?? "null")),
  };
  await D.page.screenshot({ path: `${out}/D-1-no-choice.png` });
  await D.ctx.close();
}

writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
await browser.close();
