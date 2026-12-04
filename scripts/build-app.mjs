// iOS アプリに入れる一式を dist-app に作る（node scripts/build-app.mjs。npm run ios:sync の中で呼ぶ）。
//
// 既定は「素材を入れる」形（2026-12-03 のユーザーの決定「アプリ内要素の更新の有無にかかわらず変わらないものはアプリに残して、
// 審査に出す」。docs/app-store-1.0.md 1 章）:
// - 入れる: 画面と処理（index.html・JS・CSS・version.json）、建物・人・乗り物の型（assets）、音（audio）、島のデータ（data/island）、
//   出典・サポートの頁（legal）。電波が無くても起動して遊べ、審査の指針 4.2（サイトを包んだだけ）・2.5.2（審査の後で中身が替わる）に当たらない。
// - 入れない: ラジオ（radio。よく足す。VITE_RADIO_BASE で公開サイトから読む）、API（VITE_API_BASE）。
// - 素材は、出ている公開サイト（APP_SITE）の目録（manifest.json）にある物を入れる。手元の public/ にハッシュの同じ物があればそれを写し、
//   無ければ（Actions では島のデータと音は git に無い）公開サイトから取る。アプリとサーバーの素材の版がそろう。
//
// APP_THIN=1: 前の「薄い殻」（2026-12-03 の初めの決定）。画面と処理だけを入れ、素材はすべて公開サイトから読む。
// APP_REMOTE=1（公開サイトを読む形、capacitor.config.ts）: 画面と処理も毎回 APP_SITE から読むので、ここで作る中身は使われない。
//   薄い殻と同じに小さく作り、サイトが読めない時の頁（offline.html、元は scripts/app-offline.html）を入れる。
//   2026-12-04 のユーザーの決定「いちど、この殻のアプリで審査に出してみたい」「直してから出す」で、App Store に出す版もこの形。
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const site = (process.env.APP_SITE || "https://delivery-rivals.kaerukun-dev.workers.dev").replace(/\/+$/, "");
const remote = process.env.APP_REMOTE === "1";
const thin = process.env.APP_THIN === "1" || remote;
/** 入れる素材の道の頭 */
const BUNDLE = ["assets/", "audio/", "data/island/", "legal/"];

rmSync("dist-app", { recursive: true, force: true });
execSync("npx vite build", {
  stdio: "inherit",
  env: {
    ...process.env,
    APP_SHELL: "1",
    // 素材を入れる時は、素材をアプリの中（同じオリジン）から読み、ラジオだけ公開サイトから
    ...(thin ? { VITE_RES_BASE: `${site}/` } : { VITE_RADIO_BASE: `${site}/` }),
    VITE_API_BASE: site,
  },
});

const sha = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 32);

if (!thin) {
  const res = await fetch(`${site}/manifest.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${site}/manifest.json が読めない（${res.status}）`);
  const manifest = await res.json();
  // assets/ の直下の .js・.css はウェブ版の画面と処理（vite の出力）なので入れない（アプリの物は vite build が出す）
  const want = Object.entries(manifest.files).filter(([p]) => BUNDLE.some((b) => p.startsWith(b)) && !/^assets\/[^/]+\.(js|css)$/.test(p));
  if (!want.some(([p]) => p.startsWith("data/island/"))) throw new Error("公開サイトの目録に島のデータが無い");
  let local = 0;
  let fetched = 0;
  // 取るのは 8 本ずつ
  for (let i = 0; i < want.length; i += 8) {
    await Promise.all(
      want.slice(i, i + 8).map(async ([p, info]) => {
        const src = join("public", p);
        let buf = existsSync(src) ? readFileSync(src) : null;
        if (buf && sha(buf) === info.hash) local++;
        else {
          const r = await fetch(`${site}/${p.split("/").map(encodeURIComponent).join("/")}`);
          if (!r.ok) throw new Error(`${p} が取れない（${r.status}）`);
          buf = Buffer.from(await r.arrayBuffer());
          if (sha(buf) !== info.hash) throw new Error(`${p} のハッシュが目録と違う`);
          fetched++;
        }
        const dst = join("dist-app", p);
        mkdirSync(dirname(dst), { recursive: true });
        writeFileSync(dst, buf);
      }),
    );
  }
  console.log(`素材: ${want.length} ファイル（手元 ${local}・公開サイト ${fetched}。目録の版 ${manifest.bundle}）`);
}

// サイトが読めない時の頁（capacitor.config.ts の server.errorPath）。読み先を書き入れる
const offline = readFileSync("scripts/app-offline.html", "utf8");
if (!offline.includes("__SITE__")) throw new Error("scripts/app-offline.html に __SITE__ が無い");
writeFileSync(join("dist-app", "offline.html"), offline.replaceAll("__SITE__", site));

// 入っていてはいけない物を確かめ、大きさを出す
const forbidden = thin ? ["data", "audio", "radio", "legal", "assets/buildings"] : ["radio", "data/hokkaido", "data/generated"];
for (const d of forbidden) if (existsSync(join("dist-app", d))) throw new Error(`dist-app/${d} が入っている`);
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
console.log(`dist-app: ${files} ファイル、${(bytes / 1024 / 1024).toFixed(1)}MiB（${remote ? `画面と処理も ${site}/ から読む` : thin ? `素材は ${site}/ から読む` : `ラジオと API は ${site}/`}）`);
