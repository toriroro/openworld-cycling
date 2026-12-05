// 雑学の局（はまなす雑学室。声の草案 17 章）の確認。数値と画面写真だけで、音を聞いての確認ではない。
// 雑学の局の曲は本と本の間の 8-bit 風の間奏（2026-12-03）。頁の時計（Date.now）を進めて、次の本の曲の間の少し前に合わせて待つ:
//   1. 声を入れて: 読み込んだのが今と次の本だけか → 段落を鳴らした数・飛ばした数・曲の題名の 1 行（♪ 題 — 歌い手、曲の間）が出ないか・間奏の 1 行・今の 1 行（語り手と題）
//   2. 声を切って: 段落が字幕で出る
//   3. 時計を大きく進めて点け直す: 読み込む本が替わり、前の本の声を捨てる
//   4. 語りの途中で点ける: 次の本まで黙らず、次の段落から読む
// 使い方: 開発の頁を開いておき（MAP_BASE、既定 5180）、npx tsx scripts/radio-trivia-check.mjs。結果は artifacts/radio-trivia/ に（OUT で替える）。
// TRIVIA_MATCH=long で長めの雑学（trivia.radio.long.*）だけを選ぶ。RADIO_LANG=en で英語の画面にする（声を切った時の英語の字幕を見る）

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { radioAt, cycleSeconds, gapAfter, triviaAt } from "../src/audio/radio.ts";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/radio-trivia";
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
// 開発の頁は、同じ作業ツリーのほかの変更で読み直されることがある。読み直されたら数え、その回をやり直す
let navs = 0;
page.on("framenavigated", (f) => f === page.mainFrame() && navs++);
async function setup() {
  await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
  await page.keyboard.press("Shift");
  await page.waitForTimeout(2500);
  const close = page.locator("button:visible", { hasText: /^(閉じる|Close)$/ });
  if (await close.count()) await close.first().click();
  await page.evaluate(() => {
    window.__dev.game.coach?.setOff(true);
    window.__dev.game.phone.setOpen(true, false);
    window.__dev.game.phone.setApp("radio");
  });
}
await page.goto(`${base}/?play=delivery&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1${process.env.RADIO_LANG ? `&lang=${process.env.RADIO_LANG}` : ""}`);
await setup();

const radio = () => page.evaluate(() => window.__dev.soundInfo().radio);
const real = async () => (await page.evaluate(() => Date.now() - window.__dt * 1000)) / 1000;

const MATCH = process.env.TRIVIA_MATCH ?? "";

/** 今から after 秒より先で、次の本の始まりの lead 秒前になる時計のずれ（秒）と、その本の曲の番号。mid なら本の始まりから mid 秒の所 */
async function nextEnd(lead, after = 0, mid = 0) {
  const r = await real();
  const cyc = cycleSeconds("trivia");
  for (let s = after; s < after + cyc; s += 0.25) {
    const p = radioAt("trivia", r + s + lead);
    const g = p.t - p.song.dur;
    // TRIVIA_MATCH があれば、id にその語を含む本だけを選ぶ（長めの雑学を確かめる時は TRIVIA_MATCH=long。2026-12-05）
    if (p.gap && g >= 0 && g < 0.3 && (!MATCH || triviaAt(p.song.index)?.id.includes(MATCH))) return { dt: s + (mid ? lead + mid : 0), index: p.song.index };
  }
  throw new Error("見つからない");
}

async function runCase(name, opts = {}) {
  for (let tries = 0; tries < 3; tries++) {
    const n0 = navs;
    try {
      await runOnce(name, opts);
    } catch (e) {
      if (navs === n0) throw e;
    }
    if (navs === n0) return;
    console.log(`${name}: 頁が読み直された。やり直す`);
    result.cases = result.cases.filter((c) => c.name !== name);
    await setup();
  }
}

async function runOnce(name, { voice = true, after = 0, wait, mid = 0 } = {}) {
  await page.evaluate(([v]) => window.__dev.game.sound.setRadioVoice(v), [voice]);
  const { dt, index } = await nextEnd(mid ? 0 : 25, after, mid);
  const piece = triviaAt(index);
  await page.evaluate(([d]) => {
    window.__dt = d;
    // 時計を替えたので選局し直す（実時刻から置き直し、雑学の本を読み直す）
    window.__dev.game.radioApp.set(null);
    window.__dev.game.radioApp.set("trivia");
  }, [dt]);
  // 本の始まりまでの 25 秒で、今と次の本の声を読み込む（途中で点けた時は待たずに数え始める）
  if (!mid) await page.waitForTimeout(8000);
  const r0 = await radio();
  const pre = r0.voice;
  const notes0 = r0.notes;
  const before = pre;
  const timeline = [];
  const span = wait ?? Math.ceil((mid ? 0 : 17) + gapAfter("trivia", index) + 3);
  const t0 = Date.now();
  while (Date.now() - t0 < span * 1000) {
    await page.waitForTimeout(2000);
    const r = await radio();
    // 頁が読み直された時など、ラジオの値が無い時は数えない
    if (!r) {
      timeline.push({ s: Math.round((Date.now() - t0) / 100) / 10, missing: true });
      continue;
    }
    const ticker = await page.evaluate(() => document.querySelector(".phone-ticker")?.textContent ?? null);
    timeline.push({ s: Math.round((Date.now() - t0) / 100) / 10, bed: r.bed, now: r.now ? `${r.now.title} ${r.now.section ?? "曲の間"}` : null, ticker });
    if (timeline.length === 14) await page.screenshot({ path: `${out}/${name}.png` });
  }
  const r1 = await radio();
  const after2 = r1.voice;
  const notes = Object.fromEntries(Object.keys(r1.notes).map((k) => [k, r1.notes[k] - (notes0[k] ?? 0)]).filter(([, n]) => n));
  const row = {
    name,
    voice,
    index,
    piece: piece?.id,
    parts: piece?.parts.length,
    gap: Math.round(gapAfter("trivia", index) * 10) / 10,
    loadedTrivia: pre.trivia,
    loadedFiles: pre.loaded,
    played: after2.played - before.played,
    skipped: after2.skipped - before.skipped,
    failed: after2.failed,
    bedLowSamples: timeline.filter((x) => x.bed < 1).length,
    songTickers: timeline.filter((x) => /♪ (?!間奏)|曲の間/.test(x.ticker ?? "")).length,
    interludeTickers: timeline.filter((x) => /♪ 間奏/.test(x.ticker ?? "")).length,
    missingSamples: timeline.filter((x) => x.missing).length,
    notes,
    tickers: [...new Set(timeline.map((x) => x.ticker).filter(Boolean))],
  };
  result.cases.push(row);
  console.log(`${name}: 本 ${row.piece}（${row.parts} 段落・曲の間 ${row.gap} 秒）読み込んだ本 ${JSON.stringify(row.loadedTrivia)}・声 ${row.loadedFiles} 本 / 鳴らした ${row.played}・飛ばした ${row.skipped}・失敗 ${row.failed}・下地を下げていた見本 ${row.bedLowSamples}・曲の題名の 1 行の見本 ${row.songTickers}・間奏の 1 行の見本 ${row.interludeTickers}・ラジオの値が無かった見本 ${row.missingSamples}`);
  console.log(`  置いた音: ${JSON.stringify(row.notes)}`);
  for (const s of row.tickers) console.log(`  1 行: ${s.slice(0, 80)}`);
  writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
}

await runCase("voice-on");
await runCase("voice-off", { voice: false, wait: 50 });
// 1 日先へ（読み込む本が替わり、前の本を捨てる）
await runCase("next-day", { after: 86400, wait: 45 });
// 語りの途中（本の始まりから 40 秒の所）で点ける: 次の段落から読む
await runCase("join-mid", { mid: 40, wait: 45 });
console.log(`頁の誤り ${result.errors.length}`);
for (const e of result.errors.slice(0, 5)) console.log("  " + e);
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
await browser.close();
