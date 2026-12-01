// 版の一覧（アプリ内更新の草案 1.2・3 章の 3）。npm run build の最後（大きいファイルを分けた後）に動く。
// dist の全ファイルのハッシュ（SHA-256 の頭 32 文字）と大きさを dist/manifest.json に書く。版は vite.config.ts が出した dist/version.json から。
// ウェブ版では使わない。アプリにした時、端末は今の一覧と比べて、ハッシュの違うファイルだけを取る。
// 【仮定】nativeMin（この一式が要るネイティブの版）は包装を作るまで "0.0.0"。rules（注文・お金の計算の版）は package.json の版。

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const DIST = "dist";
const version = JSON.parse(readFileSync(join(DIST, "version.json"), "utf8"));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const SKIP = new Set(["manifest.json", "version.json"]);

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const files = {};
let bytes = 0;
for (const f of walk(DIST).sort()) {
  const path = relative(DIST, f).split(sep).join("/");
  if (SKIP.has(path)) continue;
  const buf = readFileSync(f);
  files[path] = { hash: createHash("sha256").update(buf).digest("hex").slice(0, 32), size: buf.length };
  bytes += buf.length;
}
const manifest = { bundle: version.id, time: version.time, nativeMin: "0.0.0", rules: pkg.version, files };
writeFileSync(join(DIST, "manifest.json"), JSON.stringify(manifest));
console.log(`manifest: ${Object.keys(files).length} ファイル、${(bytes / 1048576).toFixed(1)}MiB（版 ${version.id}）`);
