// 分岐の案内を加減速のすぐ上へ・Uターンを「休む」の横へ・右上の時計・小地図は地図で出している物だけ（2026-12-03 のユーザーの指定）。
// 開発サーバーが動いている前提（MAP_BASE、既定 5180）。横 874×342＋左右 61px。node scripts/hud-dock-check.mjs。結果は artifacts/hud-dock/。
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = process.env.MAP_BASE ?? "http://localhost:5180";
const out = process.env.OUT ?? "artifacts/hud-dock";
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 874, height: 342 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
await p.routeWebSocket(/.*/, () => {});
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(`${base}/?fresh=1&unlock=all&notitle=1&time=11&weather=clear&touch=1`);
await p.addStyleTag({ content: ":root{--safe-l:61px !important;--safe-r:61px !important}" });
await p.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road, null, { timeout: 240000 });
await p.evaluate(() => window.__dev.game.coach?.setOff(true));
await p.waitForSelector(".join-card .join-choice", { timeout: 8000 }).catch(() => {});
await p.click(".join-card .join-choice").catch(() => {});
await p.waitForTimeout(800);
await p.evaluate(() => window.__dev.game.setPace(2));
await p.waitForFunction(() => document.querySelector(".phone-head")?.getBoundingClientRect().width > 0, null, { timeout: 20000 }).catch(async () => { await p.screenshot({ path: `${out}/0-stuck.png` }); console.log(await p.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.offsetWidth && getComputedStyle(e).position === "fixed").map((e) => e.className).slice(0, 20))); });
await p.evaluate(() => window.__dev.game.phone.setOpen(false, false));
await p.waitForFunction(() => { const e = document.querySelector(".branch"); return e && !e.classList.contains("hidden") && e.querySelector(".choice"); }, null, { timeout: 120000 });
await p.waitForTimeout(400);
await p.getByText("配達に戻る").click({ timeout: 1000 }).catch(() => {});
await p.waitForTimeout(400);
await p.screenshot({ path: `${out}/1-branch-docked.png` });
const rect = (s) => { const e = document.querySelector(s)?.getBoundingClientRect(); return e && e.width ? [e.left, e.top, e.right, e.bottom].map(Math.round) : null; };
const boxes = await p.evaluate((f) => { const rect = eval(f); return Object.fromEntries([".branch", ".pace-bar", ".pace-row", ".uturn", ".minimap-wrap", ".road-name", ".phone"].map((s) => [s, rect(s)])); }, rect.toString());
const docked = await p.evaluate(() => document.querySelector(".branch")?.classList.contains("docked"));
const uturnInPace = await p.evaluate(() => !!document.querySelector(".pace-row .uturn"));
// 小地図: 始めの組（住所・頼み事）と、全部出した時
const layers = await p.evaluate(() => [...window.__dev.game.mapOverlay.layers]);
await p.locator(".minimap-wrap").screenshot({ path: `${out}/3-minimap-default.png` });
await p.evaluate(() => { window.__dev.game.mapOverlay.layers = new Set(["address", "work", "shop", "vending", "spot", "plant"]); });
await p.waitForTimeout(800);
await p.locator(".minimap-wrap").screenshot({ path: `${out}/4-minimap-all.png` });
console.log(JSON.stringify({ layers, docked, uturnInPace, boxes, errors }, null, 1));
await b.close();
