// 信号機（都市と交通の草案 6.4、島の草案 I-c）の見た目の確かめ。島の中心の交差点（中央通 × 本町通）と、一般道との交差点を、
// スマホの大きさ（縦 402×680、横 874×342＋左右 61px）で、昼（11 時）と夜（21 時）に撮る。画質は標準と軽量。
// 描いた信号機・点いた灯の数と、描画命令の数（信号機の灯 real-signs:lamps の分）も記録する。
// 開発サーバーが動いている前提（MAP_BASE、既定 5183）。node scripts/signal-shots.mjs。結果は artifacts/signals。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5183";
const out = process.env.OUT || "artifacts/signals";
mkdirSync(out, { recursive: true });
// 撮る所: [名前, 目の位置 (x, 地面からの高さ, z), 見る所 (x, 地面からの高さ, z), 画角]
const VIEWS = [
  // 中央通を北へ走る自転車の目の高さから、中心の交差点（0, 0）の向こうの信号機（−7.1, −19.8）
  ["approach", [-4.5, 1.7, 30], [-3, 4.5, -20], 55],
  // 交差点の南東の歩道から、向かいの北西の角
  ["corner", [9, 1.6, 17], [-10, 4.5, -14], 55],
  // 本町通（z = 0）を東へ走って、一般道（東 4 丁目と 5 丁目の間、x = 500）との交差点。東へは左の車線（z < 0）。商店街の門が向こう側を隠すので、この向きの信号機は手前に置く
  ["sub", [455, 1.7, -3.5], [510, 4.2, -3], 55],
];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const result = {};
for (const [name, vp, safe] of [
  ["portrait", { width: 402, height: 680 }, 0],
  ["landscape", { width: 874, height: 342 }, 61],
])
  for (const quality of ["standard", "light"])
    for (const hour of [11, 21]) {
      if (quality === "light" && hour === 11 && name === "portrait") continue;
      const tag = `${name}-${quality}-${hour}h`;
      const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true })).newPage();
      await page.routeWebSocket(/.*/, () => {});
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=${hour}&weather=clear&touch=1&quality=${quality}&x=-4&z=60`);
      if (safe) await page.addStyleTag({ content: `:root{--safe-l:${safe}px;--safe-r:${safe}px}` });
      await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road, null, { timeout: 240000, polling: 250 });
      await page.evaluate(() => {
        const v = window.__dev.view;
        v._f = v.frame.bind(v);
        v.frame = (e, t, f, cb) => (v._cam ? v._f(v._cam.e, v._cam.t, v._cam.fov ?? 45, cb) : v._f(e, t, f, cb));
        window.__dev.setPaused(true);
      });
      // 画面の札・案内を隠して道を見せる
      await page.addStyleTag({ content: "body *{visibility:hidden!important} canvas{visibility:visible!important}" });
      const r = { errors, views: {} };
      // 中心の交差点の信号機の柱（近くの物を 1 つ選び、その車の灯器を 12m 手前の歩道から見上げる）
      r.near = await page.evaluate(() => {
        const s = window.__dev.view.realSigns;
        const S = s.signals;
        const list = [];
        for (let i = 0; i < S.length; i += 7) list.push(S.slice(i, i + 7).map((v) => +v.toFixed(2)));
        return list.filter((q) => Math.hypot(q[0], q[2]) < 40);
      });
      const pole = r.near.find((q) => q[2] < 0) ?? r.near[0];
      const views = [...VIEWS];
      if (pole) {
        const [x, , z, fx, fz, , reach] = pole;
        const hx = x + fz * reach, hz = z - fx * reach;
        views.push(["close", [hx + fx * 12 - fz * 3, 1.6, hz + fz * 12 + fx * 3], [x + fz * reach * 0.5, 4.2, z - fx * reach * 0.5], 45]);
      }
      for (const [view, e, t, fov] of views) {
        await page.evaluate(
          ([e, t, fov]) => {
            const v = window.__dev.view;
            const h = (x, z) => v.heights.height(x, z);
            v._cam = { e: { x: e[0], y: h(e[0], e[2]) + e[1], z: e[2] }, t: { x: t[0], y: h(t[0], t[2]) + t[1], z: t[2] }, fov };
          },
          [e, t, fov],
        );
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `${out}/${tag}-${view}.png` });
        r.views[view] = await page.evaluate(() => {
          const v = window.__dev.view;
          const s = v.realSigns;
          const info = v.renderer.info.render;
          return { signals: s?.stats.signals ?? null, lamps: s?.stats.lamps ?? null, lampCalls: s?.lamps.count ? 1 : 0, calls: info.calls, triangles: info.triangles };
        });
      }
      result[tag] = r;
      console.log(tag, JSON.stringify(r.views), errors.length ? errors.slice(0, 3) : "");
      await page.close();
    }
await browser.close();
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
