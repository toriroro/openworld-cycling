// ホームとモードの詳細（App Store の草案 6.6、2026-12-02 ユーザーの指定）の確認。
// 1) オープニング → ホーム（モードのボタンだけ。記録・説明を並べない）→ デリバリーライバルズの詳細 → 戻る → サイクリングの詳細 → 戻る
//    → デリバリーライバルズの詳細の「はじめる」でフィールドへ。ホームの曲はホームの間だけ（曲のファイルが無ければ短い主題）。
// 2) サイクリング（保存の無い端末 = 開いた地区は中心だけ）: 詳細の「走れる地区 1 / 6」→ フィールドへ。閉じた地区へ走って入れないこと、
//    閉じた地区へはワープできないこと。
// 横 874×342 と左右の安全領域 61px。開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/home-mode-check.mjs。結果は artifacts/home-mode/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/home-mode";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const result = { errors: [] };
const save = () => writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
const SAFE = ":root { --safe-l: 61px !important; --safe-r: 61px !important; --safe-b: 8px !important; }";

const open = async (name, query) => {
  const page = await (await browser.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.routeWebSocket(/.*/, () => {});
  page.on("pageerror", (e) => result.errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|api|Failed to load resource/.test(m.text()) && result.errors.push(`${name}: ${m.text()}`));
  await page.goto(`${base}/?title=1&time=11&weather=clear&touch=1${query}`);
  await page.addStyleTag({ content: SAFE });
  await page.waitForSelector(".opening-status.ready", { timeout: 240000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${name}-0-opening.png` });
  await page.locator(".opening").click();
  await page.waitForSelector(".title-screen:not(.hidden)", { timeout: 30000 });
  await page.waitForTimeout(1500);
  return page;
};

/** 見えている画面: パネルが画面に収まるか、中を送る要があるか、出ている文 */
const screen = (page) =>
  page.evaluate(() => {
    const s = document.querySelector(".title-screen");
    const vis = [...s.querySelectorAll(".title-panel")].filter((p) => !p.classList.contains("hidden"));
    const p = vis[0];
    const b = p?.getBoundingClientRect();
    const buttons = [...(p?.querySelectorAll("button") ?? [])].map((x) => {
      const r = x.getBoundingClientRect();
      return { text: x.innerText.replace(/\n/g, " / "), h: Math.round(r.height), inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth };
    });
    return {
      panels: vis.map((x) => x.className),
      panel: b && { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) },
      scroll: s.scrollHeight > innerHeight + 1,
      rows: [...(p?.querySelectorAll(".title-row") ?? [])].map((r) => r.innerText.replace(/\n/g, ": ")),
      notes: [...(p?.querySelectorAll(".title-note, .mode-detail-points li") ?? [])].map((r) => r.innerText),
      buttons,
    };
  });

// 1. デリバリーライバルズ（保存の無い端末）
{
  const r = (result.delivery = {});
  const page = await open("delivery", "");
  r.home = await screen(page);
  r.soundHome = await page.evaluate(() => window.__dev.soundInfo());
  await page.screenshot({ path: `${out}/delivery-1-home.png` });
  await page.locator(".home-mode-delivery").click();
  await page.waitForTimeout(400);
  r.detail = await screen(page);
  await page.screenshot({ path: `${out}/delivery-2-detail.png` });
  await page.locator(".mode-back").click();
  await page.waitForTimeout(300);
  r.back = (await screen(page)).panels;
  await page.locator(".home-mode-cycling").click();
  await page.waitForTimeout(400);
  r.cyclingDetail = await screen(page);
  await page.screenshot({ path: `${out}/delivery-3-cycling-detail.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  r.escBack = (await screen(page)).panels;
  await page.locator(".home-mode-delivery").click();
  await page.waitForTimeout(300);
  await page.locator(".mode-detail .title-buttons .btn.primary").click();
  await page.waitForTimeout(2500);
  r.field = await page.evaluate(() => ({
    title: !document.querySelector(".title-screen").classList.contains("hidden"),
    hud: !document.querySelector(".hud-root").classList.contains("hidden"),
    mode: window.__dev.game.mode,
    paused: window.__dev.game.paused,
  }));
  r.soundField = (await page.evaluate(() => window.__dev.soundInfo())).home;
  await page.screenshot({ path: `${out}/delivery-4-field.png` });
  await page.context().close();
  save();
}

// 2. サイクリング（保存の無い端末。開いた地区は中心だけ）
{
  const r = (result.cycling = {});
  const page = await open("cycling", "&play=cycling");
  await page.locator(".home-mode-cycling").click();
  await page.waitForTimeout(400);
  r.detail = await screen(page);
  await page.screenshot({ path: `${out}/cycling-1-detail.png` });
  await page.locator(".mode-detail .title-buttons .btn.primary").click();
  await page.waitForFunction(() => window.__dev?.game.ride?.road, null, { timeout: 120000, polling: 250 });
  await page.waitForTimeout(1500);
  r.start = await page.evaluate(() => {
    const gm = window.__dev.game;
    const p = gm.ride.pose();
    return { mode: gm.mode, areas: [...gm.areas], gate: !!gm.ride.gate, at: gm.areaAt(p.x, p.z), x: Math.round(p.x), z: Math.round(p.z) };
  });
  // 閉じた地区（港・商店街）の住所の点と、起点へのワープの可否
  r.warp = await page.evaluate(() => {
    const gm = window.__dev.game;
    const pts = gm.addresses ? [...gm.addresses.byName.values()] : [];
    const pick = (id) => pts.find((p) => gm.areaAt(p.x, p.z) === id && gm.areaGateFn(p.x, p.z));
    const o = gm.view.world.origin;
    const out = { origin: gm.cyclingClosedAt(o.x, o.z) };
    for (const id of ["arcade", "port", "cape"]) {
      const p = pick(id);
      out[id] = p ? { name: p.name, closed: gm.cyclingClosedAt(p.x, p.z), note: gm.closedWarpNote(p.x, p.z) } : null;
    }
    return out;
  });
  await page.screenshot({ path: `${out}/cycling-2-field.png` });
  // 閉じた地区の手前に置いて走らせ、入らないこと（scripts/area-gate-check.mjs と同じ置き方）
  const approach = async (name, target, seconds) => {
    const placed = await page.evaluate((target) => {
      const gm = window.__dev.game;
      const ride = gm.ride;
      const gate = gm.areaGateFn;
      const me = ride.pose();
      const at2 = (r, s) => {
        const P = r.points;
        const n = P.length / 3;
        const f = Math.min(n - 1, Math.max(0, (s / r.length) * (n - 1)));
        const i = Math.min(n - 2, Math.floor(f));
        const t = f - i;
        return { x: r.origin[0] + P[i * 3] + (P[i * 3 + 3] - P[i * 3]) * t, z: r.origin[1] + P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * t };
      };
      let best = null;
      for (const r of ride.net.roads.values()) {
        if (r.kind === "cycleway" || r.length < 120) continue;
        for (let s = 10; s < r.length - 10; s += 10)
          for (const dir of [1, -1]) {
            const a = at2(r, s);
            const b = at2(r, s + dir * 60);
            if (gate(a.x, a.z) || !gate(b.x, b.z) || gm.areaAt(b.x, b.z) !== target) continue;
            const d = Math.hypot(a.x - me.x, a.z - me.z);
            if (!best || d < best.d) best = { road: r.id, s: Math.max(1, Math.min(r.length - 1, s - dir * 60)), dir, d, x: a.x, z: a.z };
          }
      }
      if (!best)
        for (const j of ride.net.junctions.values()) {
          const into = j.arms.some((a) => {
            const r = ride.net.roads.get(a.road);
            if (!r) return false;
            const q = at2(r, a.s + a.dir * 25);
            return gate(q.x, q.z) && gm.areaAt(q.x, q.z) === target;
          });
          if (!into) continue;
          for (const a of j.arms) {
            const r = ride.net.roads.get(a.road);
            if (!r || r.kind === "cycleway" || r.length < 100) continue;
            const s0 = a.s + a.dir * 80;
            const p0 = at2(r, s0);
            if (gate(p0.x, p0.z)) continue;
            const d = Math.hypot(p0.x - me.x, p0.z - me.z);
            if (!best || d < best.d) best = { road: r.id, s: s0, dir: -a.dir, d, x: p0.x, z: p0.z, junction: j.id };
          }
        }
      if (!best) return null;
      ride.turn = null;
      ride.upcoming = null;
      ride.setGoal(null);
      ride.pos = { road: best.road, s: best.s, dir: best.dir };
      ride.speed = 6;
      return best;
    }, target);
    const s = { name, target, placed, entered: false, flashes: [] };
    if (placed) {
      await page.keyboard.down("Space");
      for (let t = 0; t < seconds * 4; t++) {
        await page.waitForTimeout(250);
        const v = await page.evaluate(() => {
          const gm = window.__dev.game;
          const p = gm.ride.pose();
          return { inGate: gm.areaGateFn(p.x, p.z), turn: !!gm.ride.turn, v: +gm.ride.speed.toFixed(1), flash: document.querySelector(".flash.show:not(.hidden)")?.textContent ?? null, at: { x: Math.round(p.x), z: Math.round(p.z) } };
        });
        if (v.inGate && !v.turn) {
          s.entered = true;
          (s.inside ??= []).push(v.at);
        }
        if (v.flash && !s.flashes.includes(v.flash)) {
          s.flashes.push(v.flash);
          await page.screenshot({ path: `${out}/${name}-flash.png` });
        }
      }
      await page.keyboard.up("Space");
    }
    await page.screenshot({ path: `${out}/${name}-end.png` });
    r.steps = [...(r.steps ?? []), s];
    save();
  };
  await approach("cycling-3-arcade", "arcade", 25);
  await approach("cycling-4-port", "port", 25);
  // メニューの「ホームへ」で戻るとホームの曲に戻る
  r.soundField = (await page.evaluate(() => window.__dev.soundInfo())).home;
  await page.context().close();
  save();
}

console.log(JSON.stringify(result, null, 1));
await browser.close();
