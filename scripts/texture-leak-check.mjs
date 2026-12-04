// GPU の texture が増え続ける元を探す（2026-12-04。memory-soak で 30 分に 50 → 207）。
// WebGL の createTexture・deleteTexture・texImage2D を見張り、生きている texture を「何から作ったか」（canvas を作った所の呼び出し元・画像の URL・数の配列）で数える。
// 開発サーバー（MAP_BASE、既定 5180）で配達を自動で続け、1 分目と RUN_MIN 分目（既定 6）を比べる。結果は artifacts/texture-leak/。
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = "artifacts/texture-leak";
const minutes = Number(process.env.RUN_MIN || 6);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: 996, height: 342 }, deviceScaleFactor: 2, hasTouch: true });
await ctx.addInitScript(() => {
  const where = () => (new Error().stack || "").split("\n").slice(3, 9).map((l) => l.trim().replace(/\?[^:)]*/g, "").replace(/https?:\/\/[^/]+/, "")).filter((l) => !/three\.module|deps\/three/.test(l)).slice(0, 3).join(" < ");
  const made = new WeakMap();
  const ce = Document.prototype.createElement;
  Document.prototype.createElement = function (tag, ...a) {
    const e = ce.call(this, tag, ...a);
    if (String(tag).toLowerCase() === "canvas") made.set(e, where());
    return e;
  };
  const OC = window.OffscreenCanvas;
  const bm = new WeakMap();
  const cib = window.createImageBitmap;
  window.createImageBitmap = function (...a) { const w = where(); return cib.apply(this, a).then((b) => (bm.set(b, w), b)); };
  const alive = new Map();
  window.__tex = alive;
  const desc = (src) => {
    if (!src) return "empty";
    if (src instanceof HTMLCanvasElement) return `canvas ${made.get(src) ?? "?"}`;
    if (OC && src instanceof OC) return "offscreen";
    if (src instanceof HTMLImageElement) return `image ${src.src.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*/, "")}`;
    if (typeof ImageBitmap !== "undefined" && src instanceof ImageBitmap) return "bitmap " + (bm.get(src) ?? "?");
    if (ArrayBuffer.isView(src)) return `data ${src.constructor.name}`;
    return String(src.constructor?.name);
  };
  for (const G of [WebGLRenderingContext, WebGL2RenderingContext]) {
    const p = G.prototype;
    const cur = new WeakMap();
    const ct = p.createTexture;
    p.createTexture = function () {
      const t = ct.call(this);
      alive.set(t, { what: "new", stack: where() });
      return t;
    };
    const dt = p.deleteTexture;
    p.deleteTexture = function (t) {
      alive.delete(t);
      return dt.call(this, t);
    };
    const bt = p.bindTexture;
    p.bindTexture = function (target, t) {
      cur.set(this, t);
      return bt.call(this, target, t);
    };
    for (const fn of ["texImage2D", "texStorage2D", "texImage3D", "texStorage3D", "compressedTexImage2D", "texSubImage2D"]) {
      const f = p[fn];
      if (!f) continue;
      p[fn] = function (...a) {
        const t = cur.get(this);
        const rec = t && alive.get(t);
        if (fn === "texSubImage2D") { if (rec && /^storage [0-9x]+$/.test(rec.what)) rec.what += " " + desc(a[a.length - 1]); }
        else if (rec && (rec.what === "new" || rec.what.startsWith("storage"))) {
          const last = a[a.length - 1];
          rec.what = fn.includes("Storage") ? `storage ${a[3]}x${a[4]}` : desc(ArrayBuffer.isView(last) || (last && typeof last === "object") ? last : null);
        }
        return f.apply(this, a);
      };
    }
  }
});
const page = await ctx.newPage();
const r = { errors: [] };
page.on("pageerror", (e) => r.errors.push(String(e)));
await page.goto(`${base}/?notitle=1&play=delivery&unlock=all&time=11&weather=clear&touch=1`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.locator(".btn", { hasText: "配達に戻る" }).click({ timeout: 3000 }).catch(() => {});
await page.evaluate(() => {
  const g = window.__dev.game;
  g.coach?.setOff?.(true);
  g.unlockCheckAt = Infinity;
  g.deliveryGuide = "route";
});
const count = () =>
  page.evaluate(() => {
    const m = {};
    for (const v of window.__tex.values()) m[v.what] = (m[v.what] ?? 0) + 1;
    return { info: window.__dev.game.view.renderer.info.memory.textures, total: window.__tex.size, by: m };
  });
const t0 = Date.now();
let at1 = null;
while (Date.now() - t0 < minutes * 60_000) {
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
  }).catch(() => {});
  if (!at1 && Date.now() - t0 > 60_000) at1 = await count();
  await page.waitForTimeout(1000);
}
const end = await count();
const keys = new Set([...Object.keys(at1?.by ?? {}), ...Object.keys(end.by)]);
r.grew = [...keys].map((k) => ({ k, a: at1?.by[k] ?? 0, b: end.by[k] ?? 0 })).filter((x) => x.b > x.a).sort((p, q) => q.b - q.a - (p.b - p.a));
r.at1 = { info: at1?.info, total: at1?.total };
r.end = { info: end.info, total: end.total };
writeFileSync(`${out}/result.json`, JSON.stringify(r, null, 2));
await browser.close();
console.log(JSON.stringify(r, null, 1));
