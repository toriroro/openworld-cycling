// 英語のラジオの確認（声の草案 21 章）。日本語・英語で頁を開き、ニュースと雑学の局を点けて、読みに行った声の場所を数える。
// 日本語の時に radio/voice-en を 1 本も読まないこと、英語の時は声を radio/voice-en から読むことを確かめる。音を聞いての確認ではない。
// 使い方: 頁を開いておき（MAP_BASE）、npx tsx scripts/radio-en-check.mjs。結果は artifacts/radio-en/result.json。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { cycleSeconds, radioAt } from "../src/audio/radio.ts";
import { setLang } from "../src/shared/i18n.ts";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/radio-en";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = { cases: [] };

for (const lang of ["ja", "en"]) {
  const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, hasTouch: true, locale: lang === "en" ? "en-US" : "ja-JP" })).newPage();
  const errors = [];
  const urls = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // 頁の時計をずらせるようにする（ラジオの曲の並びは実時刻で決まる）
  await page.addInitScript(() => {
    const orig = Date.now.bind(Date);
    window.__dt = 0;
    Date.now = () => orig() + window.__dt * 1000;
  });
  page.on("request", (r) => r.url().includes("/radio/") && urls.push(r.url().replace(base, "")));
  await page.goto(`${base}/?play=delivery&fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1&lang=${lang}`);
  await page.waitForFunction(() => window.__dev?.game?.ride?.road, null, { timeout: 240000 });
  await page.keyboard.press("Shift");
  await page.waitForTimeout(2500);
  const close = page.locator("button:visible", { hasText: /^(閉じる|Close)$/ });
  if (await close.count()) await close.first().click();
  await page.evaluate(() => window.__dev.game.phone.setOpen(true, false));
  for (const station of ["news", "trivia"]) {
    await page.evaluate(([id]) => window.__dev.game.radioApp.set(id), [station]);
    await page.waitForFunction((n) => (window.__dev.soundInfo().radio?.voice?.loaded ?? 0) >= n, station === "news" ? 90 : 100, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(3000);
  }
  // 曲の間を待って、声を鳴らせたか（開けずに失敗していないか）と字幕を見る
  setLang(lang);
  const breaks = [];
  for (const [station, index, wait, lead] of [["news", 2, 40, 4], ["trivia", 0, 75, 9]]) {
    const real = (await page.evaluate(() => Date.now() - window.__dt * 1000)) / 1000;
    let dt = null;
    const cyc = cycleSeconds(station);
    for (let s = 0; s < cyc + 600 && dt === null; s += 0.25) {
      const p = radioAt(station, real + s);
      if (p.song.index === index && !p.gap && p.song.dur - p.t <= lead && p.song.dur - p.t > lead - 0.3) dt = s;
    }
    await page.evaluate(([d, id]) => {
      window.__dt = d;
      window.__dev.game.radioApp.set(null);
      window.__dev.game.radioApp.set(id);
    }, [dt, station]);
    const before = await page.evaluate(() => ({ ...window.__dev.soundInfo().radio.voice }));
    // 雑学の局は、時計をずらした先の本を読み込むのを少し待つ（曲の間はその後）
    const subs = new Set();
    for (let t = 0; t < wait; t++) {
      await page.waitForTimeout(1000);
      const tk = await page.evaluate(() => document.querySelector(".phone-ticker")?.textContent ?? null);
      if (tk && /: /.test(tk)) subs.add(tk.slice(0, 90));
      if (t === 12) await page.screenshot({ path: `${out}/${lang}-${station}-break.png` });
    }
    const after = await page.evaluate(() => ({ ...window.__dev.soundInfo().radio.voice }));
    breaks.push({ station, played: after.played - before.played, skipped: after.skipped - before.skipped, failed: after.failed, subtitles: [...subs].slice(0, 4) });
  }
  const info = await page.evaluate(() => window.__dev.soundInfo().radio?.voice ?? null);
  await page.screenshot({ path: `${out}/${lang}.png` });
  const m4a = urls.filter((u) => u.includes(".m4a"));
  const row = {
    lang,
    manifests: urls.filter((u) => u.includes("manifest.json")),
    voices: m4a.length,
    voicesEn: m4a.filter((u) => u.includes("/radio/voice-en/")).length,
    voicesJa: m4a.filter((u) => u.includes("/radio/voice/")).length,
    sample: m4a.slice(0, 3),
    breaks,
    info,
    errors,
  };
  result.cases.push(row);
  console.log(JSON.stringify({ ...row, info: undefined }));
  await page.context().close();
}
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
await browser.close();
