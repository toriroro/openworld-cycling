// 長く遊んだ時のメモリの伸びの確かめ（2026-12-04 のユーザーの報告「30 分〜1 時間遊ぶとホーム画面に飛ばされる」）。
// 開発サーバー（MAP_BASE、既定 5180）で配達を自動で続け、SOAK_MIN 分（既定 30）のあいだ 30 秒ごとに、
// JS のヒープ・three.js の geometry／texture／program の数・場面の物の数・DOM の数・ラジオの声（読み込んだ数・開いて持っている秒）を記録する。ラジオは 10 分ごとに局を替える。結果は artifacts/memory-soak/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/memory-soak";
const minutes = Number(process.env.SOAK_MIN || 30);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, args: ["--enable-precise-memory-info", "--js-flags=--expose-gc", "--autoplay-policy=no-user-gesture-required"] });
const page = await (await browser.newContext({ viewport: { width: 996, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
const r = { errors: [], samples: [] };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 1));
page.on("pageerror", (e) => r.errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.locator(".btn", { hasText: "配達に戻る" }).click({ timeout: 3000 }).catch(() => {});
await page.evaluate(() => {
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.unlockCheckAt = Infinity;
  g.deliveryGuide = "route";
  // ラジオも点ける（局は 10 分ごとに替える。声の読み込みのメモリも見る）
  g.radioApp.set("news");
});
const STATIONS = ["news", "shiokaze", "trivia", "chill"];
const sample = () =>
  page.evaluate(() => {
    globalThis.gc?.();
    const g = window.__dev.game;
    const v = g.view;
    const ri = v.renderer.info;
    let objects = 0;
    v.scene?.traverse?.(() => objects++);
    const m = performance.memory;
    return {
      heapMB: m ? Math.round(m.usedJSHeapSize / 1048576) : null,
      geometries: ri.memory.geometries,
      textures: ri.memory.textures,
      programs: ri.programs?.length ?? null,
      objects,
      dom: document.getElementsByTagName("*").length,
      audio: document.getElementsByTagName("audio").length,
      station: g.radioApp.station,
      voices: g.sound.voice?.loaded ?? null,
      voiceDecodedS: g.sound.voice ? Math.round(g.sound.voice.decodedSeconds) : null,
      delivered: g.delivered,
      pos: (() => { const p = g.ride?.pose(); return p ? [Math.round(p.x), Math.round(p.z)] : null; })(),
    };
  });
const t0 = Date.now();
let next = 0;
while (Date.now() - t0 < minutes * 60_000) {
  // 注文を受けて全力で届け続ける（止まったら走り出す）
  await page.evaluate(() => {
    const g = window.__dev.game;
    g.paused = false;
    document.querySelectorAll(".rest-card .btn, .delivery-panel .btn").forEach((b) => /配達に戻る|閉じる/.test(b.textContent) && b.click());
    if (!g.deliveries.length) {
      const no = g.feed?.open?.()[0]?.order?.no;
      if (no) g.acceptFromPhone(no);
    }
    if (g.stop) g.depart?.();
    g.setPace?.(4);
  }).catch((e) => r.errors.push(`step: ${e}`));
  const want = STATIONS[Math.floor((Date.now() - t0) / 600_000) % STATIONS.length];
  await page.evaluate((st) => window.__dev.game.radioApp.station !== st && window.__dev.game.radioApp.set(st), want).catch(() => {});
  if (Date.now() - t0 >= next) {
    const s = await sample().catch((e) => ({ error: String(e) }));
    r.samples.push({ min: Math.round((Date.now() - t0) / 6000) / 10, ...s });
    save();
    next += 30_000;
  }
  await page.waitForTimeout(1000);
}
save();
await browser.close();
console.log(JSON.stringify({ errors: r.errors.slice(0, 5), first: r.samples[1], last: r.samples.at(-1) }, null, 1));
