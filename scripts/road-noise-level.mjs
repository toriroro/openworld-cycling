// 走行音の大きさ（RMS）を、ほかの環境音と比べる（2026-12-03 のユーザーの指定「控えめに自転車と自動車のロードノイズ」）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。SoundSystem だけを頁に作り、状態を決めて 1.5 秒後の RMS を取る。
// 耳では確かめていない（数値の比べだけ）。node scripts/road-noise-level.mjs。結果は artifacts/road-noise/levels.json。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.MAP_BASE || "http://localhost:5180";
mkdirSync("artifacts/road-noise", { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.goto(`${base}/version.json`).catch(() => {});
await page.goto(`${base}/`);
const levels = await page.evaluate(async () => {
  const { SoundSystem } = await import("/src/audio/sound.ts");
  const s = new SoundSystem();
  await s.start();
  s.setVolume(1, false);
  const cases = {
    "止まっている": { speed: 0, surface: "paved", riding: true, vehicle: "bike" },
    "自転車 15km/h": { speed: 15 / 3.6, surface: "paved", riding: true, vehicle: "bike" },
    "自転車 25km/h": { speed: 25 / 3.6, surface: "paved", riding: true, vehicle: "bike" },
    "自転車 砂利 15km/h": { speed: 15 / 3.6, surface: "gravel", riding: true, vehicle: "bike" },
    "車 止まっている": { speed: 0, surface: "paved", riding: true, vehicle: "car" },
    "車 40km/h": { speed: 40 / 3.6, surface: "paved", riding: true, vehicle: "car" },
    "車 60km/h": { speed: 60 / 3.6, surface: "paved", riding: true, vehicle: "car" },
    "比べ: 近くの車 0.5": { speed: 0, surface: "paved", riding: true, vehicle: "bike", traffic: 0.5 },
    "比べ: 雨 0.5": { speed: 0, surface: "paved", riding: true, vehicle: "bike", rain: 0.5 },
  };
  const out = {};
  for (const [k, st] of Object.entries(cases)) {
    const t0 = performance.now();
    let sum = 0, n = 0;
    while (performance.now() - t0 < 2500) {
      s.update(st);
      await new Promise((r) => setTimeout(r, 50));
      if (performance.now() - t0 > 1500) {
        sum += s.stats().rms;
        n++;
      }
    }
    out[k] = Math.round((sum / n) * 10000) / 10000;
  }
  return out;
});
writeFileSync("artifacts/road-noise/levels.json", JSON.stringify(levels, null, 2));
console.log(levels);
await browser.close();
