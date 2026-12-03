// ゲーム内ラジオの確認（App Store の草案 7.13）。数値と画面写真だけで、音を聞いての確認ではない。
// デリバリーライバルズで: BGM が鳴っている → スマートフォンのホーム画面 → ラジオのアプリ → 3 局を順に点ける（BGM が止まり、局の層の音が置かれる）
// → 曲の終わりが近い局で、曲の間（合図・知らせ）と次の曲を待つ → 車に乗ってカーオーディオで局を替える・切る（BGM に戻る）
// → BGM の音量「切」とほかのアプリの音楽でラジオも消える → 読み直しても同じ局 → 縦の画面 → サイクリングではラジオのアプリだけ → 雪の日の音色。
// 頁を開いておく前提（MAP_BASE、既定 5183）。node scripts/radio-check.mjs。結果は artifacts/radio/result.json と画面写真。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/radio";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [], steps: [], shots: [] };
const VIEWS = { landscape: { width: 874, height: 342 }, portrait: { width: 402, height: 680 } };
const IDS = ["trivia", "news", "chill"];

const open = async (query, view = "landscape") => {
  const page = await (await browser.newContext({ viewport: VIEWS[view], hasTouch: true })).newPage();
  page.on("pageerror", (e) => result.errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
  await page.goto(`${base}/?${query}`);
  await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
  // 最初の操作で音が始まる（画面を押すと店の札などに当たるのでキーで）
  await page.keyboard.press("Shift");
  await page.waitForTimeout(2500);
  // 始めの所が店の前だと札が開いてスマートフォンが隠れるので閉じる
  const close = page.locator("button:visible", { hasText: /^(閉じる|Close)$/ });
  if (await close.count()) await close.first().click();
  await page.waitForTimeout(800);
  return page;
};
const info = (page) =>
  page.evaluate(() => {
    const s = window.__dev.soundInfo();
    const r = window.__dev.game.radioApp;
    return { radio: s.radio, musicOut: s.musicOut, bgmGain: s.bgmGain, musicNotes: s.music?.notes, notices: r.notices.slice(0, 4), ticker: document.querySelector(".phone-ticker:not(.hidden)")?.textContent ?? null };
  });
const sum = (o) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
const delta = (a, b) => Object.fromEntries(Object.entries(b ?? {}).map(([k, v]) => [k, v - ((a ?? {})[k] ?? 0)]).filter(([, v]) => v > 0));
/** fn をしてから wait ミリ秒待ち、その間に置いたラジオと BGM の音の数を記録する */
const step = async (page, name, fn, wait = 4000) => {
  const a = await info(page);
  if (fn) await fn();
  await page.waitForTimeout(wait);
  const b = await info(page);
  const row = { name, station: b.radio?.station ?? null, now: b.radio?.now ?? null, radioLayers: delta(a.radio?.notes, b.radio?.notes), bgmNotes: sum(b.musicNotes) - sum(a.musicNotes), musicOut: b.musicOut, radioGain: b.radio?.gain, bgmGain: b.bgmGain, cut: b.radio?.cut, ticker: b.ticker, notices: b.notices };
  result.steps.push(row);
  console.log(`${name}: 局 ${row.station} ${row.now ? `${row.now.title}(${row.now.bpm}) ${row.now.t}/${row.now.dur}s ${row.now.section ?? "曲の間"}` : ""} ラジオ ${JSON.stringify(row.radioLayers)} BGM の音 ${row.bgmNotes} BGM の出口 ${row.musicOut} ラジオの出口 ${row.radioGain}`);
  return row;
};
const shot = async (page, name) => {
  const f = `${out}/${name}.png`;
  await page.screenshot({ path: f });
  result.shots.push(f);
};
const drive = async (page) => {
  await page.evaluate(() => {
    const gm = window.__dev.game;
    gm.ownCar = true;
    gm.ownDrive = true;
  });
  // はじめの説明の吹き出しはペースの列の上に重なるので閉じる（説明が続く間は何度か）
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(500);
    const ok = page.locator(".coach-bubble button:visible");
    if (!(await ok.count())) break;
    await ok.first().click();
  }
};

// ---- デリバリーライバルズ（横） ----
{
  const page = await open("play=delivery&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1");
  await page.evaluate(() => window.__dev.game.radioApp.set(null));
  await page.evaluate(() => window.__dev.game.phone.setOpen(true, false));
  await step(page, "ラジオ切（BGM が鳴る）", null, 3000);
  await page.locator(".phone-apps-btn").click();
  await page.waitForTimeout(400);
  await shot(page, "landscape-1-home");
  await page.locator(".phone-app-tile.app-radio").click();
  await page.waitForTimeout(400);
  await shot(page, "landscape-2-radio-off");
  for (const id of IDS) {
    await step(page, `${id} を点ける`, () => page.locator(`.radio-pick.pick-${id}`).click(), 5000);
    await shot(page, `landscape-3-radio-${id}`);
  }
  // 曲の終わりが近い局を選び、曲の間と次の曲を待つ（長くて 2 分半）
  const left = {};
  for (const id of IDS) {
    await page.evaluate((id) => window.__dev.game.radioApp.set(id), id);
    await page.waitForTimeout(700);
    const r = (await info(page)).radio.now;
    left[id] = r.gap ? 0 : r.dur - r.t;
  }
  const near = Object.entries(left).sort((a, b) => a[1] - b[1])[0];
  console.log("曲の終わりまで", left, "→", near[0]);
  await page.evaluate((id) => window.__dev.game.radioApp.set(id), near[0]);
  await page.waitForTimeout(500);
  const before = await info(page);
  await page.waitForTimeout(Math.max(0, near[1]) * 1000 + 1500);
  await shot(page, "landscape-4-break-notice");
  const mid = await info(page);
  await page.waitForTimeout(6000);
  const after = await info(page);
  result.songBreak = { station: near[0], waited: Math.round(near[1]), before: before.radio.now, inGap: mid.radio.now, after: after.radio.now, jingle: (after.radio.notes.jingle ?? 0) - (before.radio.notes.jingle ?? 0), notices: after.notices, ticker: mid.ticker };
  console.log("曲の間", JSON.stringify(result.songBreak));
  // 畳んだ時の 1 行
  await page.evaluate(() => window.__dev.game.phone.setOpen(false, false));
  await page.waitForTimeout(500);
  await shot(page, "landscape-5-folded-ticker");
  // 車に乗る → カーオーディオ
  await drive(page);
  await page.waitForTimeout(1500);
  result.carVisible = await page.locator(".car-radio:not(.hidden)").isVisible();
  await shot(page, "landscape-6-car-radio");
  await step(page, "車: ▶ で次の局", () => page.locator(".car-radio-next").click(), 4000);
  await step(page, "車: ◀ で前の局", () => page.locator(".car-radio-prev").click(), 4000);
  await step(page, "車: 電源を切る（BGM に戻る）", () => page.locator(".car-radio-power").click(), 4000);
  await shot(page, "landscape-7-car-radio-off");
  await step(page, "車: 電源を入れる（最後の局）", () => page.locator(".car-radio-power").click(), 4000);
  // BGM の音量「切」・ほかのアプリの音楽: ラジオも BGM の系統を通るので消える
  await page.evaluate(() => window.__dev.game.sound.setBuses({ bgm: 0, sfx: 1, env: 1 }));
  await page.waitForTimeout(600);
  result.bgmOff = (await info(page)).bgmGain;
  await page.evaluate(() => window.__dev.game.sound.setBuses({ bgm: 0.6, sfx: 1, env: 1 }));
  await page.waitForTimeout(800);
  result.bgmBack = (await info(page)).bgmGain;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("owc:other-audio", { detail: { playing: true } })));
  await page.waitForTimeout(1800);
  result.otherAudio = (await info(page)).bgmGain;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("owc:other-audio", { detail: { playing: false } })));
  await page.waitForTimeout(3000);
  result.otherAudioOff = (await info(page)).bgmGain;
  // 保存: 読み直すと同じ局
  const saved = (await info(page)).radio.station;
  await page.reload();
  await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
  await page.waitForTimeout(1500);
  result.saved = { before: saved, after: await page.evaluate(() => window.__dev.game.radioApp.station) };
  await page.evaluate(() => window.__dev.game.radioApp.set(null));
  await page.context().close();
}
// ---- 縦の画面 ----
{
  const page = await open("play=delivery&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1", "portrait");
  await page.evaluate(() => window.__dev.game.phone.setOpen(true, false));
  await page.locator(".phone-apps-btn").click();
  await page.waitForTimeout(400);
  await shot(page, "portrait-1-home");
  await page.locator(".phone-app-tile.app-radio").click();
  await page.locator(".radio-pick.pick-news").click();
  await page.waitForTimeout(1500);
  await shot(page, "portrait-2-radio");
  await drive(page);
  await page.waitForTimeout(1500);
  await shot(page, "portrait-3-car-radio");
  await page.evaluate(() => window.__dev.game.radioApp.set(null));
  await page.context().close();
}
// ---- サイクリング: ラジオのアプリだけ ----
{
  const page = await open("play=cycling&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1");
  await page.waitForTimeout(1000);
  result.cycling = await page.evaluate(() => ({
    phoneShown: !document.querySelector(".phone")?.classList.contains("hidden"),
    app: window.__dev.game.phone?.app,
    deliveryTile: !document.querySelector(".phone-app-tile.app-delivery")?.classList.contains("hidden"),
  }));
  await page.evaluate(() => window.__dev.game.phone.setOpen(true, false));
  await page.locator(".radio-pick.pick-trivia").click();
  await page.waitForTimeout(1500);
  await shot(page, "landscape-8-cycling-radio");
  await page.evaluate(() => window.__dev.game.radioApp.set(null));
  await page.context().close();
}
// ---- 雪の日: ラジオにも BGM と同じ音色 ----
{
  const page = await open("play=delivery&fresh=1&unlock=all&notitle=1&time=11&weather=snow&touch=1");
  await page.evaluate(() => window.__dev.game.radioApp.set("trivia"));
  await page.waitForTimeout(6000);
  result.snow = await page.evaluate(() => {
    const s = window.__dev.soundInfo();
    return { radioCut: s.radio.cut, musicCut: s.music.timbre.cut };
  });
  await page.evaluate(() => window.__dev.game.radioApp.set(null));
  await page.context().close();
}

await browser.close();
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log({ carVisible: result.carVisible, bgmOff: result.bgmOff, bgmBack: result.bgmBack, otherAudio: result.otherAudio, otherAudioOff: result.otherAudioOff, saved: result.saved, cycling: result.cycling, snow: result.snow, errors: result.errors });
