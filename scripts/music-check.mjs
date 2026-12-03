// BGM の曲の切り替えの確認（App Store の草案 7.10）。
// デリバリーライバルズで 注文を待つ → 受注（受け取りへ）→ 受け取った事にする（届け先へ）→ 届けた事にする（注文を外す）→ 自分の車に乗る → 受注 → 届け先へ → 降りる → 中堅の業者 → 個人に戻す、
// の順に、鳴っている曲・場面・層ごとの音の数（その間に置いた数）・曲の出口の大きさ・切り替えの拍のずれを記録する。
// 最後に、BGM の音量「切」と、ほかのアプリの音楽が流れている時（owc:other-audio）に BGM の系統が 0 になることを見る。
// 最後に、晴れ・雨・雪の日を開いて音色（高い音を削る所・層の倍率・旋律の音色）を読む。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/music-check.mjs（ONLY=weather で雨・雪だけ）。結果は artifacts/music/result.json。
// 音を聞いての確認ではない（数値だけ）。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/music";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, hasTouch: true })).newPage();
const result = { errors: [], steps: [] };
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
if (process.env.ONLY !== "weather") {
await page.goto(`${base}/?play=delivery&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.game?.ride?.road && window.__dev.game.market, null, { timeout: 240000 });
// 最初の操作で音が始まる
await page.mouse.click(437, 120);
await page.evaluate(() => {
  window.__dev.game.appOn = true;
});
await page.waitForTimeout(2500);

const info = async () => { const s = await page.evaluate(() => window.__dev.soundInfo()); if (!s.music) throw new Error("音が始まっていない: " + JSON.stringify(s)); return s; };
page.on("framenavigated", (f) => f === page.mainFrame() && result.errors.push("頁を読み直した: " + f.url()));
let last = (await info()).music.notes;
/** 場面を変えてから wait ミリ秒待ち、その間に置いた音の数を層ごとに出す */
const step = async (name, fn, wait = 4000) => {
  const before = await info();
  if (fn) await page.evaluate(fn);
  await page.waitForTimeout(wait);
  const s = await info();
  const m = s.music;
  const delta = Object.fromEntries(Object.entries(m.notes).map(([k, v]) => [k, v - (last[k] ?? 0)]).filter(([, v]) => v > 0));
  last = m.notes;
  const sw = m.switches[0] && m.switches[0].asked >= (before.music.switches[0]?.asked ?? -1) && m.switches !== before.music.switches && m.switches.length > before.music.switches.length ? m.switches[0] : null;
  const row = { name, scene: m.scene, track: m.track, gains: Object.fromEntries(Object.entries(m.tracks).map(([k, v]) => [k, v.gain])), layers: delta, switched: sw, bgmGain: s.bgmGain };
  result.steps.push(row);
  return row;
};

await step("注文を待つ", null, 3000);
await step("受注 → 受け取りへ", async () => {
  const gm = window.__dev.game;
  for (let i = 0; i < 60; i++) {
    const o = gm.feed?.items?.[0]?.order;
    if (o) return gm.acceptFromPhone(o.no);
    await new Promise((r) => setTimeout(r, 500));
  }
});
await step("受け取った事にする → 届け先へ", () => {
  window.__dev.game.deliveries[0].phase = "dropoff";
});
await step("届けた事にする（注文を外す）→ 注文を待つ", () => {
  window.__dev.game.deliveries.splice(0);
});
await step("自分の車（中古の軽）に乗る", () => {
  const gm = window.__dev.game;
  gm.ownCar = true;
  gm.ownDrive = true;
});
await step("車で受注 → 受け取りへ", async () => {
  const gm = window.__dev.game;
  for (let i = 0; i < 60; i++) {
    const o = gm.feed?.items?.[0]?.order;
    if (o && !gm.feed.items[0].block) return gm.acceptFromPhone(o.no);
    if (o) return gm.acceptFromPhone(o.no);
    await new Promise((r) => setTimeout(r, 500));
  }
});
await step("車で届け先へ", () => {
  const d = window.__dev.game.deliveries[0];
  if (d) d.phase = "dropoff";
});
await step("届けた事にする・車を降りる → 注文を待つ", () => {
  const gm = window.__dev.game;
  gm.deliveries.splice(0);
  gm.ownDrive = false;
});
// 中堅: 開業の画面から業者を作り、配達員を 7 人にする
await page.evaluate(() => {
  const gm = window.__dev.game;
  gm.wallet = 2_000_000;
  gm.delivered = 40;
  gm.openCompany();
});
await page.waitForTimeout(400);
await page.locator(".company-open .btn").first().click();
await page.waitForTimeout(400);
await page.evaluate(() => window.__dev.game.companyPanel.close());
await step("開業した（個人。配達員 1 人）", null, 3000);
await step("配達員 7 人（中堅）", () => {
  const c = window.__dev.game.market.own();
  c.staff = 7;
});
await step("中堅で受注 → 受け取りへ", async () => {
  const gm = window.__dev.game;
  for (let i = 0; i < 60; i++) {
    const o = gm.feed?.items?.[0]?.order;
    if (o) return gm.acceptFromPhone(o.no);
    await new Promise((r) => setTimeout(r, 500));
  }
});
await step("中堅で届け先へ・期限が少ない", () => {
  const gm = window.__dev.game;
  const d = gm.deliveries[0];
  if (d) {
    d.phase = "dropoff";
    d.remaining = () => 30;
  }
});
await step("配達員 1 人（個人）に戻す・注文を外す", () => {
  const gm = window.__dev.game;
  gm.deliveries.splice(0);
  gm.market.own().staff = 1;
});

// BGM の音量「切」と、ほかのアプリの音楽
await page.evaluate(() => window.__dev.game.sound.setBuses({ bgm: 0, sfx: 1, env: 1 }));
await page.waitForTimeout(500);
result.bgmOff = (await info()).bgmGain;
await page.evaluate(() => window.__dev.game.sound.setBuses({ bgm: 0.6, sfx: 1, env: 1 }));
await page.waitForTimeout(800);
result.bgmBack = (await info()).bgmGain;
await page.evaluate(() => window.dispatchEvent(new CustomEvent("owc:other-audio", { detail: { playing: true } })));
await page.waitForTimeout(1800);
result.otherAudio = (await info()).bgmGain;
await page.evaluate(() => window.dispatchEvent(new CustomEvent("owc:other-audio", { detail: { playing: false } })));
await page.waitForTimeout(3000);
result.otherAudioOff = (await info()).bgmGain;
result.allSwitches = (await info()).music.switches;

}
// 雨・雪の音色（App Store の草案 7.11）: 天候を決めて開き、降る量が追いついてから音色の値を読む
result.weather = {};
for (const w of ["clear", "rain", "snow"]) {
  const p2 = await (await browser.newContext({ viewport: { width: 874, height: 342 }, hasTouch: true })).newPage();
  p2.on("pageerror", (e) => result.errors.push(`${w}: ${e}`));
  await p2.goto(`${base}/?play=delivery&fresh=1&unlock=all&notitle=1&time=11&weather=${w}&touch=1`);
  await p2.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
  await p2.mouse.click(437, 120);
  await p2.waitForTimeout(6000);
  const s = await p2.evaluate(() => {
    const i = window.__dev.soundInfo();
    const env = window.__dev.view.env;
    return { envRain: +env.rain.toFixed(2), envSnow: +env.snow.toFixed(2), track: i.music.track, timbre: i.music.timbre, notes: i.music.notes };
  });
  result.weather[w] = s;
  await p2.context().close();
}
console.log(JSON.stringify(result.weather, null, 1));

await browser.close();
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
for (const s of result.steps) console.log(`${s.name}: ${s.track}/${s.scene} 出口 ${JSON.stringify(s.gains)} 層 ${JSON.stringify(s.layers)}${s.switched ? ` 切替 ${s.switched.from}→${s.switched.to} 待ち ${(s.switched.at - s.switched.asked).toFixed(2)}s 拍のずれ ${s.switched.offBeat}s` : ""}`);
console.log({ bgmOff: result.bgmOff, bgmBack: result.bgmBack, otherAudio: result.otherAudio, otherAudioOff: result.otherAudioOff, errors: result.errors });
