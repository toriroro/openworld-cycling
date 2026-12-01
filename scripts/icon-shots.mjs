// アイコンの確かめ: legal の頁の頭の絵が読めるかと、小さい大きさで並べた絵（artifacts/icon/check/）。開発サーバー 5180 が動いている前提。
// node scripts/icon-shots.mjs
import { chromium } from "playwright";
import sharp from "sharp";
const base = "http://localhost:5180";
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await (await b.newContext({ viewport: { width: 402, height: 680 }, deviceScaleFactor: 2 })).newPage();
const errs = [];
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
p.on("requestfailed", (r) => errs.push("fail " + r.url()));
for (const n of ["support", "privacy", "en/support"]) {
  const r404 = [];
  p.on("response", (r) => r.status() >= 400 && r404.push(r.url()));
  await p.goto(`${base}/legal/${n}.html`);
  await p.waitForTimeout(600);
  const ok = await p.evaluate(() => [...document.querySelectorAll("img.icon")].map((i) => i.naturalWidth));
  console.log(n, "img", ok, "4xx", r404);
  await p.screenshot({ path: `artifacts/icon/check/legal-${n.replace("/", "-")}.png`, clip: { x: 0, y: 0, width: 402, height: 160 } });
}
console.log("errors", errs);
await b.close();
// 小さい大きさで並べる（ホーム画面 60px・設定 29px・favicon 32/16）
const src = "assets-source/icon/app-icon-source.webp";
const sizes = [180, 120, 60, 40, 29, 16];
const tiles = await Promise.all(sizes.map(async (s) => {
  const r = Math.round(s * 0.224);
  const mask = Buffer.from(`<svg width="${s}" height="${s}"><rect width="${s}" height="${s}" rx="${r}" ry="${r}"/></svg>`);
  return sharp(src).resize(s, s).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
}));
let x = 20; const comp = [];
for (let i = 0; i < sizes.length; i++) { comp.push({ input: tiles[i], left: x, top: 20 + (180 - sizes[i]) }); x += sizes[i] + 24; }
await sharp({ create: { width: x, height: 220, channels: 3, background: "#1c1c1e" } }).composite(comp).png().toFile("artifacts/icon/check/sizes.png");
