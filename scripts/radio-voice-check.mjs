// ラジオの話し手の声の確認（声の草案 3 章・13 章）。数値と画面写真だけで、音を聞いての確認ではない。
// 頁の時計（Date.now）を進めて、曲の終わりの少し前に合わせ、曲の間を待つ:
//   1. しおかぜ FM の 2 曲目の後（長い曲の間）: 合図 → トーク（さざなみとゲン）→ 曲の紹介。声を鳴らした数・字幕・下地の大きさ
//   2. まちかど POP の 3 曲目の後（ふつうの曲の間）: 声 1 と曲の紹介
//   3. 声を切って、よふけの 1 曲目の後: 声は鳴らさず、字幕だけ出る
// 使い方: 頁を開いておき（MAP_BASE）、npx tsx scripts/radio-voice-check.mjs（ONLY=chill-ident で一部だけ）。結果は artifacts/radio/voice-result.json と画面写真。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { radioAt, cycleSeconds } from "../src/audio/radio.ts";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = "artifacts/radio";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { errors: [], cases: [] };

const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, hasTouch: true })).newPage();
page.on("pageerror", (e) => result.errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(m.text()));
// 頁の時計をずらせるようにする（ラジオの曲の並びは実時刻で決まる）
await page.addInitScript(() => {
  const orig = Date.now.bind(Date);
  window.__dt = 0;
  Date.now = () => orig() + window.__dt * 1000;
});
await page.goto(`${base}/?play=delivery&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
await page.keyboard.press("Shift");
await page.waitForTimeout(2500);
const close = page.locator("button:visible", { hasText: /^(閉じる|Close)$/ });
if (await close.count()) await close.first().click();
await page.evaluate(() => window.__dev.game.phone.setOpen(true, false));

const radio = () => page.evaluate(() => window.__dev.soundInfo().radio);

/** 局の index 番目の曲の終わりの lead 秒前になる時計のずれ（秒） */
async function shiftTo(station, index, lead) {
  const real = (await page.evaluate(() => Date.now() - window.__dt * 1000)) / 1000;
  const cyc = cycleSeconds(station);
  for (let s = 0; s < cyc + 600; s += 0.25) {
    const p = radioAt(station, real + s);
    if (p.song.index === index && !p.gap && p.song.dur - p.t <= lead && p.song.dur - p.t > lead - 0.3) return s;
  }
  throw new Error("見つからない");
}

async function runCase(name, station, index, wait, { voice = true, app = false } = {}) {
  // ONLY=名前,名前 で一部の場合だけ回す
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) return;
  if (app) {
    // ラジオのアプリを開き、車に乗る（カーオーディオにも字幕が出る）
    await page.evaluate(() => {
      const gm = window.__dev.game;
      gm.ownCar = true;
      gm.ownDrive = true;
      gm.phone.setApp("radio");
    });
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(500);
      const ok = page.locator(".coach-bubble button:visible");
      if (!(await ok.count())) break;
      await ok.first().click();
    }
  }
  await page.evaluate(([v]) => {
    const s = window.__dev.game.sound;
    s.setRadioVoice(v);
  }, [voice]);
  // 局を点けて声を読み込み終えるのを待つ（しおかぜ・ニュースは 100 本余り、まどろみは 8 本）
  const had = (await radio())?.voice?.loaded ?? 0;
  await page.evaluate(([id]) => window.__dev.game.radioApp.set(id), [station]);
  if (voice) await page.waitForFunction((n) => (window.__dev.soundInfo().radio?.voice?.loaded ?? 0) >= n, had + (station === "chill" ? 8 : 90), { timeout: 120000 }).catch(() => console.log("声の読み込みを待ちきれなかった"));
  const dt = await shiftTo(station, index, 4);
  await page.evaluate(([d, id]) => {
    window.__dt = d;
    // 時計を替えたので選局し直す（実時刻から置き直す）
    window.__dev.game.radioApp.set(null);
    window.__dev.game.radioApp.set(id);
  }, [dt, station]);
  const before = (await radio()).voice;
  const timeline = [];
  const t0 = Date.now();
  while (Date.now() - t0 < wait * 1000) {
    await page.waitForTimeout(1000);
    const r = await radio();
    const ticker = await page.evaluate(() => document.querySelector(".phone-ticker")?.textContent ?? null);
    timeline.push({ s: Math.round((Date.now() - t0) / 100) / 10, bed: r.bed, now: r.now ? `${r.now.title} ${r.now.section ?? "曲の間"}` : null, ticker });
    if (timeline.length === 9) await page.screenshot({ path: `${out}/voice-${name}.png` });
  }
  const after = (await radio()).voice;
  const subtitles = [...new Set(timeline.map((x) => x.ticker).filter((x) => x && /: /.test(x)))];
  const row = { name, station, index, voice, played: after.played - before.played, skipped: after.skipped - before.skipped, failed: after.failed, loaded: after.loaded, bedLow: timeline.filter((x) => x.bed < 1).length, subtitles, timeline };
  result.cases.push(row);
  console.log(`${name}: 鳴らした声 ${row.played}・飛ばした ${row.skipped}・読み込んだ ${row.loaded}・下地を下げていた秒 ${row.bedLow}`);
  for (const s of subtitles) console.log(`  字幕 ${s}`);
}

if (!process.env.ONLY_APP) {
  await runCase("long-shiokaze", "shiokaze", 1, 60);
  await runCase("normal-shiokaze", "shiokaze", 2, 22);
  await runCase("off-chill", "chill", 0, 14, { voice: false });
  await runCase("news-weather", "news", 0, 40);
  await runCase("news-econ", "news", 2, 40);
  await runCase("chill-ident", "chill", 0, 14);
}
await runCase("app-car-shiokaze", "shiokaze", 2, 22, { app: true });
console.log(`頁の誤り ${result.errors.length}`);
for (const e of result.errors.slice(0, 5)) console.log("  " + e);
writeFileSync(`${out}/voice-result.json`, JSON.stringify(result, null, 1));
await browser.close();
