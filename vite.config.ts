import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * 一式の版（アプリ内更新の草案 3 章の 1）: git の短いハッシュとビルドの時刻。開発サーバーでは "dev"。
 * 頁には __BUILD__ として埋め、本番ビルドでは同じ物を /version.json に出す（復帰時に見比べて「新しい版がある」を出す）
 */
function buildInfo(command: "build" | "serve") {
  if (command !== "build") return { id: "dev", time: 0 };
  let id = process.env.BUILD_ID ?? "";
  if (!id)
    try {
      id = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
    } catch {
      id = "local";
    }
  const time = Date.now();
  return { id: `${id}-${time.toString(36)}`, time };
}

function versionFile(info: { id: string; time: number }): Plugin {
  return {
    name: "owc-version",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify(info) });
    },
  };
}

/**
 * iOS アプリの殻のビルド（scripts/build-app.mjs が APP_SHELL=1 で呼ぶ）: 画面と処理（index.html・JS・CSS）だけを dist-app に出し、
 * public/ の素材は写さない（素材は公開サイトから読む。src/res.ts、アプリの奪い合いの草案 16 章）。開発用の地図の頁も入れない
 */
const APP_SHELL = process.env.APP_SHELL === "1";

export default defineConfig(({ command }) => {
  const info = buildInfo(command);
  return {
    define: { __BUILD__: JSON.stringify(info) },
    plugins: [versionFile(info)],
    // iOS 16 の WebView でも読めるように変換する（モック仕様 3.1【固定】、概要仕様 9.5 #2）
    build: {
      target: ["es2022", "safari16"],
      chunkSizeWarningLimit: 1200,
      ...(APP_SHELL ? { outDir: "dist-app", copyPublicDir: false } : {}),
      rollupOptions: {
        input: {
          main: resolve(import.meta.dirname, "index.html"),
          ...(APP_SHELL ? {} : { map: resolve(import.meta.dirname, "map.html") }),
        } as Record<string, string>,
      },
    },
    worker: { format: "es" },
  };
});
