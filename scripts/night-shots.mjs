// 夜の明るさの確認。島の同じ所・同じ時刻を、スマホの見える大きさ（縦 402×680、横 874×342＋左右 61px）で撮る。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。
//   OUT=artifacts/night/before node scripts/night-shots.mjs
// 組: 時刻（21・2・18・5・17・19 時、晴れ）、18 時の曇り、雨・雪（12・18・21 時）、21 時の曇り・霧、21 時の画質「軽量」。
// 視点は 2 つ（eye: 自転車の後ろの少し上、high: 斜め上 40m）。画面の部品は隠す。
// 出力: <OUT>/<組>-<視点>-<縦|横>.png と、画面の真ん中の帯の平均の明るさ（0〜255）を result.json に。

import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/night/shots";
mkdirSync(out, { recursive: true });
// 既定は南3条東3丁目の真ん中（いちばん近い道から始まる）
const X = process.env.X || "312.5";
const Z = process.env.Z || "312.5";
const CASES = [
  { name: "21h", time: 21, weather: "clear" },
  { name: "02h", time: 2, weather: "clear" },
  { name: "18h", time: 18, weather: "clear" },
  { name: "05h", time: 5, weather: "clear" },
  { name: "17h", time: 17, weather: "clear" },
  { name: "19h", time: 19, weather: "clear" },
  { name: "18h-cloudy", time: 18, weather: "cloudy" },
  { name: "12h", time: 12, weather: "clear" },
  { name: "21h-cloudy", time: 21, weather: "cloudy" },
  { name: "21h-fog", time: 21, weather: "fog" },
  { name: "21h-light", time: 21, weather: "clear", quality: "light" },
  // 雨・雪（2026-11-30）
  { name: "12h-rain", time: 12, weather: "rain" },
  { name: "12h-snow", time: 12, weather: "snow" },
  { name: "18h-rain", time: 18, weather: "rain" },
  { name: "21h-rain", time: 21, weather: "rain" },
  { name: "21h-snow", time: 21, weather: "snow" },
  { name: "21h-snow-light", time: 21, weather: "snow", quality: "light" },
].filter((c) => !process.env.ONLY || process.env.ONLY.split(",").includes(c.name));

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
// 前の結果に書き足す（ONLY で一部の組だけ撮り直す時のため）
const resultFile = `${out}/result.json`;
const result = existsSync(resultFile) ? JSON.parse(readFileSync(resultFile, "utf8")) : {};
for (const c of CASES) {
  const page = await (await browser.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const pos = X && Z ? `&x=${X}&z=${Z}` : "";
  await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&touch=1&time=${c.time}&weather=${c.weather}${c.quality ? `&quality=${c.quality}` : ""}${pos}`);
  const ready = () => page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
  await ready();
  await page.waitForTimeout(5000);
  // ほかの作業で頁が読み直された時は、もう一度待つ
  let pose = null;
  for (let i = 0; i < 5 && !pose; i++) {
    pose = await page
      .evaluate(() => {
        const q = window.__dev?.game?.ride?.pose();
        return q ? { x: q.x, y: q.y, z: q.z, dx: q.dx, dz: q.dz } : null;
      })
      .catch(() => null);
    if (!pose) {
      await ready();
      await page.waitForTimeout(4000);
    }
  }
  // 画面の部品は隠し、カメラを決める（3D の明るさを比べる。island-shots.mjs と同じ形）。
  // ほかの作業で頁が読み直されることがあるので、撮る度に確かめて入れ直す
  const setCam = async (view) => {
    if (!(await page.evaluate(() => !!window.__dev?.view?._f))) {
      await ready();
      await page.waitForTimeout(4000);
      await page.evaluate(() => {
        const v = window.__dev.view;
        v._f = v.frame.bind(v);
        v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 60, cb) : v._f(e, t, f, cb));
        window.__dev.setPaused(true);
      });
    }
    await page.evaluate(
      ({ view, p }) => {
        for (const e of document.body.children) if (e.id !== "view" && !e.contains(document.getElementById("view"))) e.style.visibility = "hidden";
        window.__dev.view._cam =
          view === "eye"
            ? { e: { x: p.x - p.dx * 6, y: p.y + 2.4, z: p.z - p.dz * 6 }, t: { x: p.x + p.dx * 30, y: p.y + 1, z: p.z + p.dz * 30 }, fov: 60 }
            : { e: { x: p.x - p.dx * 45 + p.dz * 25, y: p.y + 38, z: p.z - p.dz * 45 - p.dx * 25 }, t: { x: p.x + p.dx * 20, y: p.y, z: p.z + p.dz * 20 }, fov: 55 };
      },
      { view, p: pose },
    );
  };
  const shoot = async (tag) => {
    await page.waitForTimeout(2500);
    const file = `${out}/${c.name}-${tag}.png`;
    const buf = await page.screenshot({ path: file });
    // 画面の真ん中の帯（UI の少ない所）の平均の明るさ。撮った画像から測る
    const lum = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const t = document.createElement("canvas");
      t.width = 64;
      t.height = 64;
      const g = t.getContext("2d");
      g.drawImage(img, 0, img.height * 0.35, img.width, img.height * 0.4, 0, 0, 64, 64);
      const d = g.getImageData(0, 0, 64, 64).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      return Math.round((s / (d.length / 4)) * 10) / 10;
    }, `data:image/png;base64,${buf.toString("base64")}`);
    result[`${c.name}-${tag}`] = lum;
    writeFileSync(resultFile, JSON.stringify(result, null, 1));
    console.log(file, "明るさ", lum);
  };
  for (const v of ["eye", "high"]) {
    await setCam(v);
    await shoot(`${v}-縦`);
  }
  await page.setViewportSize({ width: 874, height: 342 });
  await page.addStyleTag({ content: ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }" });
  for (const v of ["eye", "high"]) {
    await setCam(v);
    await shoot(`${v}-横`);
  }
  if (errors.length) console.log(c.name, errors.slice(0, 3));
  await page.close();
}
await browser.close();
