// アイコンの元の絵（assets-source/icon/app-icon-source.webp）から、使う大きさの PNG・webp を書き出す（App Store の草案 7.1）。
// 元の絵は外部の画像生成 AI で作った物（2026-12-01、ユーザーが用意。出どころは assets-source/icon/README.md）。
// 1024px は App Store・Xcode 用（透明の層を持たせない）。180px はホーム画面に置く時の
// apple-touch-icon と legal の頁の頭、64px・32px はページの favicon。
// node scripts/icon-render.mjs

import sharp from "sharp";
import fs from "node:fs";

const src = "assets-source/icon/app-icon-source.webp";
const dir = "public/assets/icon";
for (const [size, name] of [
  [1024, "app-icon-1024.png"],
  [180, "apple-touch-icon.png"],
  [64, "favicon-64.png"],
  [32, "favicon-32.png"],
]) {
  await sharp(src)
    .resize(size, size, { fit: "cover", kernel: "lanczos3" })
    .flatten({ background: "#3a8fd8" })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toFile(`${dir}/${name}`);
  const m = await sharp(`${dir}/${name}`).metadata();
  console.log(name, `${m.width}x${m.height}`, `channels=${m.channels}`, `alpha=${m.hasAlpha}`);
}

// オープニングの絵（画面では 180px まで。高密度の画面のため 512px）。最初に読むので軽い webp にする
await sharp(src).resize(512, 512, { kernel: "lanczos3" }).webp({ quality: 82 }).toFile(`${dir}/app-icon-512.webp`);
console.log("app-icon-512.webp", fs.statSync(`${dir}/app-icon-512.webp`).size, "bytes");
