// 説明役の差分の絵を、外部の画像生成 AI で作った 1 枚の並べた絵（assets-source/guide/sheet-source.webp）から切り出す
// （説明役の草案 6 章）。7 体を透明の所で分け、行・列の順に差分の id を当てる。どの差分も同じ縮尺のまま、
// 足の下端と帽子の中心を揃えて同じ大きさの枠に置く（吹き出しで差分が替わっても絵が跳ねないように）。
// 書き出す物: public/assets/guide/<id>.webp（200px 角、透明あり）と、並べて見る artifacts/guide/sheet-check.png。
// node scripts/guide-render.mjs

import sharp from "sharp";
import { mkdirSync } from "node:fs";

const SRC = "assets-source/guide/sheet-source.webp";
const OUT = "public/assets/guide";
const SIZE = 200;
/** 並べた絵の行・列の順（左上から） */
const IDS = ["normal", "point", "explain", "worry", "happy", "surprise", "think"];

const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const A = (x, y) => data[(y * W + x) * 4 + 3];

// 透明でない所をつながりで分ける（8 近傍）。薄い残り（alpha 16 以下）は背景
const label = new Int32Array(W * H).fill(-1);
const comps = [];
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    if (label[y * W + x] !== -1 || A(x, y) <= 16) continue;
    const id = comps.length;
    const c = { id, n: 0, x0: x, x1: x, y0: y, y1: y };
    const stack = [y * W + x];
    label[y * W + x] = id;
    while (stack.length) {
      const p = stack.pop();
      const px = p % W, py = (p - px) / W;
      c.n++;
      if (px < c.x0) c.x0 = px;
      if (px > c.x1) c.x1 = px;
      if (py < c.y0) c.y0 = py;
      if (py > c.y1) c.y1 = py;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const qx = px + dx, qy = py + dy;
          if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
          const q = qy * W + qx;
          if (label[q] === -1 && A(qx, qy) > 16) {
            label[q] = id;
            stack.push(q);
          }
        }
    }
    comps.push(c);
  }
const bodies = comps.sort((a, b) => b.n - a.n).slice(0, IDS.length);
if (bodies.length !== IDS.length || bodies.at(-1).n < 5000) throw new Error(`体が ${IDS.length} つ見つからない`);
// 行（上端が近い物を同じ行）→ 列の順
bodies.sort((a, b) => (Math.abs(a.y0 - b.y0) < 150 ? a.x0 - b.x0 : a.y0 - b.y0));

// 揃える点: 足の下端（y1）と、帽子の中心（上から 20% の高さまでの透明でない所の x の平均）
for (const c of bodies) {
  let sx = 0, n = 0;
  const lim = c.y0 + Math.round((c.y1 - c.y0) * 0.2);
  for (let y = c.y0; y <= lim; y++)
    for (let x = c.x0; x <= c.x1; x++) if (label[y * W + x] === c.id) (sx += x), n++;
  c.ax = Math.round(sx / n);
}
const half = Math.max(...bodies.map((c) => Math.max(c.ax - c.x0, c.x1 - c.ax))) + 6;
const tall = Math.max(...bodies.map((c) => c.y1 - c.y0)) + 6;
const side = Math.max(half * 2, tall + 6);

mkdirSync(OUT, { recursive: true });
mkdirSync("artifacts/guide", { recursive: true });
const tiles = [];
for (let i = 0; i < bodies.length; i++) {
  const c = bodies[i];
  // その体の画素だけを、揃えた位置で正方形の枠へ写す
  const buf = Buffer.alloc(side * side * 4);
  const ox = Math.round(side / 2) - c.ax, oy = side - 6 - c.y1;
  for (let y = c.y0; y <= c.y1; y++)
    for (let x = c.x0; x <= c.x1; x++) {
      if (label[y * W + x] !== c.id) continue;
      const s = (y * W + x) * 4, d = ((y + oy) * side + (x + ox)) * 4;
      data.copy(buf, d, s, s + 4);
    }
  const img = sharp(buf, { raw: { width: side, height: side, channels: 4 } }).resize(SIZE, SIZE, { kernel: "lanczos3" });
  const file = `${OUT}/${IDS[i]}.webp`;
  await img.clone().webp({ quality: 88, alphaQuality: 100 }).toFile(file);
  tiles.push(await img.png().toBuffer());
  const { size } = await sharp(file).metadata().then(async () => ({ size: (await import("node:fs")).statSync(file).size }));
  console.log(IDS[i], `${c.x1 - c.x0 + 1}x${c.y1 - c.y0 + 1}`, "→", file, size, "bytes");
}
console.log("枠", side, "px →", SIZE);

// 並べて見る絵: 上は 200px、下は案内の吹き出しの 48px（暗い地と明るい地）
const small = await Promise.all(tiles.map((t) => sharp(t).resize(48, 48).png().toBuffer()));
const comp = [];
tiles.forEach((t, i) => comp.push({ input: t, left: 10 + i * 210, top: 10 }));
small.forEach((t, i) => comp.push({ input: t, left: 10 + i * 210 + 76, top: 225 }));
small.forEach((t, i) => comp.push({ input: t, left: 10 + i * 210 + 76, top: 285 }));
const bg = Buffer.from(
  `<svg width="${10 + IDS.length * 210}" height="345"><rect width="100%" height="100%" fill="#e9ecef"/><rect y="280" width="100%" height="65" fill="#1d232b"/></svg>`,
);
await sharp(bg).composite(comp).png().toFile("artifacts/guide/sheet-check.png");
console.log("artifacts/guide/sheet-check.png");
