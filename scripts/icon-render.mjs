// アイコンの SVG（public/assets/icon/app-icon.svg）から PNG を書き出す（App Store の草案 7.1）。
// 1024px は App Store・Xcode 用（透明の層を持たせない）。180px はホーム画面に置く時の apple-touch-icon。
// node scripts/icon-render.mjs

import sharp from "sharp";
import { readFileSync } from "node:fs";

const dir = "public/assets/icon";
const svg = readFileSync(`${dir}/app-icon.svg`);
for (const [size, name] of [
  [1024, "app-icon-1024.png"],
  [180, "apple-touch-icon.png"],
]) {
  await sharp(svg, { density: (72 * size) / 120 })
    .resize(size, size)
    .flatten({ background: "#0f4f63" })
    .removeAlpha()
    .png()
    .toFile(`${dir}/${name}`);
  const m = await sharp(`${dir}/${name}`).metadata();
  console.log(name, `${m.width}x${m.height}`, `channels=${m.channels}`, `alpha=${m.hasAlpha}`);
}
