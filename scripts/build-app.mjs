// iOS アプリの殻を作る（アプリの奪い合いの草案 16 章。2026-12-03 のユーザーの決定「薄い殻＋素材は読み込み」）。
// 画面と処理（index.html・JS・CSS・version.json）だけを dist-app に出す。素材（public/ の assets・data・audio・radio）は
// 公開サイト（RES_BASE）から読むので同梱しない。API も同じ公開サイト（VITE_API_BASE）。
// 公開サイトの素材は、出ているアプリが読めるように後方互換を保つ（形を変える時は道を変えて、前の物を残す）。
// node scripts/build-app.mjs（npm run ios:sync の中で呼ぶ）。公開先を替える時は APP_SITE=https://… を付ける。
import { execSync } from "node:child_process";
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const site = (process.env.APP_SITE || "https://delivery-rivals.kaerukun-dev.workers.dev").replace(/\/+$/, "");
rmSync("dist-app", { recursive: true, force: true });
execSync("npx vite build", {
  stdio: "inherit",
  env: { ...process.env, APP_SHELL: "1", VITE_RES_BASE: `${site}/`, VITE_API_BASE: site },
});

// 残っていてはいけない物（素材のフォルダ）が無いことを確かめ、大きさを出す
for (const d of ["data", "audio", "radio", "legal"]) if (existsSync(join("dist-app", d))) throw new Error(`dist-app/${d} が入っている`);
let bytes = 0;
let files = 0;
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else {
      bytes += st.size;
      files++;
    }
  }
};
walk("dist-app");
console.log(`dist-app: ${files} ファイル、${(bytes / 1024 / 1024).toFixed(1)}MiB（素材は ${site}/ から読む）`);
