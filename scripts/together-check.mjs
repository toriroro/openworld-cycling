// 島で一緒に走る（島で一緒に走る草案）の確認: 2 つの端末（ブラウザの文脈 A・B）でログインし、同じ部屋に入る。
// A は配達で走り続け、B は A の少し先へワープして止まり、A が来るのを見る。
// 測る物: B が描いた A の位置と、A の実際の位置のずれ（部屋の時刻でそろえる）、A が送った数（理由ごと）、画面。
// 先に: npm run build、npm run db:migrate:local、wrangler dev（.claude/launch.json の worker、8791）。node scripts/together-check.mjs。
// 結果は artifacts/online/together。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.API_BASE || "http://localhost:8791";
const out = process.env.OUT || "artifacts/online/together";
const runS = Number(process.env.RUN_S || 60);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const errors = [];
const result = { errors };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
const stamp = Date.now().toString(36);
const pw = "check horse 2026";

async function device(name) {
  const context = await browser.newContext({ viewport: { width: 874 + 122, height: 342 + 60 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/status of 40[19]|Failed to load resource/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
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

const quiet = (page) =>
  page.evaluate(() => {
    const g = window.__dev.game;
    g.coach?.setOff?.(true);
    g.stageGuide?.close?.();
    g.unlockCheckAt = Infinity;
    g.phone?.setOpen?.(false, false);
    // ログインの後は、アカウントの画面から戻ったままの一時停止になっていることがある
    g.settingsPanel?.close?.();
    g.paused = false;
  }).then(async () => {
    for (const b of await page.getByRole("button", { name: "閉じる" }).all()) if (await b.isVisible().catch(() => false)) await b.click().catch(() => {});
    await page.evaluate(() => (window.__dev.game.paused = false));
  });

/** 毎フレーム、部屋の時刻と、自分の位置・見えているほかの人の位置を溜める */
const startLog = (page) =>
  page.evaluate(() => {
    const g = window.__dev.game;
    const log = (window.__tlog = { me: [], others: [] });
    const step = () => {
      const t = g.together;
      if (t && t.clock.samples > 0) {
        const now = t.clock.now(performance.now());
        const p = g.ride?.pose();
        if (p) log.me.push([now, p.x, p.z]);
        for (const o of g.togetherNow ?? []) log.others.push([now, o.id, o.x, o.z]);
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

const status = (page) => page.evaluate(() => {
  const t = window.__dev.game.together;
  return { status: t.status, id: t.id, count: t.count(), stats: t.stats, offset: Math.round(t.clock.offset), samples: t.clock.samples, drawn: window.__dev.game.togetherView.drawn };
});

// A: 配達で走る
const A = await device("A");
await A.goto(`${base}/?notitle=1&play=delivery&time=11&weather=clear`);
await ready(A);
await register(A, `tgA${stamp}`.slice(0, 16));
await quiet(A);
await A.evaluate(() => window.__dev.game.setPace?.(3));

// B: サイクリングで入る
const B = await device("B");
await B.goto(`${base}/?notitle=1&play=cycling&time=11&weather=clear`);
await ready(B);
await register(B, `tgB${stamp}`.slice(0, 16));
await quiet(B);
await B.evaluate(() => window.__dev.game.setPace?.(0));
await B.waitForFunction(() => window.__dev.game.together.status === "on", null, { timeout: 30000 }).catch(() => null);
await A.waitForFunction(() => window.__dev.game.together.status === "on", null, { timeout: 30000 }).catch(() => null);
result.join = { A: await status(A), B: await status(B) };
save();

// B を A の 160m 先へワープさせて止める
const spot = await A.evaluate(() => {
  const pts = window.__dev.game.ride.pathAhead(160, 4);
  const p = pts[pts.length - 1];
  return { x: p.x, z: p.z };
});
await B.evaluate(({ x, z }) => window.__dev.teleport(x, z), spot);
await B.waitForFunction(() => window.__dev.game.ride?.road && window.__dev.state().settled, null, { timeout: 60000, polling: 250 });
await B.evaluate(() => window.__dev.game.setPace?.(0));
await quiet(B);
// B を A の方へ向ける（向こうから来るのを見る）
await B.waitForTimeout(1500);
result.turned = await B.evaluate((a) => {
  const g = window.__dev.game;
  const p = g.ride.pose();
  if (p.dx * (a.x - p.x) + p.dz * (a.z - p.z) < 0) return g.ride.uTurn();
  return "facing";
}, await A.evaluate(() => window.__dev.game.ride.pose()));
await B.waitForTimeout(2500);
await B.evaluate(() => window.__dev.game.setPace?.(0));
await startLog(A);
await startLog(B);
const sent0 = (await status(A)).stats.sent;
for (let i = 0; i < 10; i++) {
  await B.waitForTimeout(800);
  await B.screenshot({ path: `${out}/B-sees-A-${i}.png` });
  const [bPose, aPose] = await Promise.all([B.evaluate(() => window.__dev.game.ride.pose()), A.evaluate(() => window.__dev.game.ride.pose())]);
  (result.shots ??= []).push({ i, b: [bPose.x, bPose.z, bPose.dx, bPose.dz].map((v) => Math.round(v * 100) / 100), a: [aPose.x, aPose.z].map((v) => Math.round(v)), drawn: (await status(B)).drawn.map((d) => [Math.round(d.x), Math.round(d.z)]) });
}
await A.screenshot({ path: `${out}/A-sees-B.png` });
await A.waitForTimeout(Math.max(0, runS * 1000 - 7000));
const aStat = await status(A);
result.after = { A: aStat, B: await status(B), sentPerMin: Math.round(((aStat.stats.sent - sent0) / runS) * 60 * 10) / 10 };

// ずれ: B が描いた A（id は A の番号）と、A の実際の位置を、部屋の時刻でそろえて比べる
const aLog = await A.evaluate(() => window.__tlog.me);
const bLog = await B.evaluate(() => window.__tlog.others);
const aId = aStat.id;
const errs = [];
let j = 0;
for (const [t, id, x, z] of bLog) {
  if (id !== aId) continue;
  while (j + 1 < aLog.length && aLog[j + 1][0] < t) j++;
  const a = aLog[j], b = aLog[j + 1];
  if (!a || !b || a[0] > t) continue;
  const k = (t - a[0]) / Math.max(1, b[0] - a[0]);
  const ax = a[1] + (b[1] - a[1]) * k, az = a[2] + (b[2] - a[2]) * k;
  errs.push(Math.hypot(ax - x, az - z));
}
errs.sort((p, q) => p - q);
const pct = (q) => (errs.length ? Math.round(errs[Math.min(errs.length - 1, Math.floor(errs.length * q))] * 100) / 100 : null);
result.error = { samples: errs.length, p50: pct(0.5), p90: pct(0.9), p99: pct(0.99), max: pct(1) };

// 表示しないにすると切れる
await B.evaluate(() => {
  const g = window.__dev.game;
  g.settings.others = false;
});
await B.waitForTimeout(1500);
result.offB = await status(B);
await A.waitForTimeout(500);
result.offA = await status(A);
save();
await browser.close();
console.log(JSON.stringify(result, null, 2));
