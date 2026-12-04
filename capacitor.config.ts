// iOS アプリ版（Capacitor）の設定。APP_REMOTE が無ければ、遊びに要る物を全部入れた一式（dist-app。scripts/build-app.mjs）を同梱する
// （アプリの奪い合いの草案 16 章。2026-12-03 のユーザーの決定）。
//
// 公開サイトを読む形（APP_REMOTE=1。2026-12-03 に試し用として作り、2026-12-04 のユーザーの決定「いちど、この殻のアプリで審査に出してみたい」
// 「直してから出す」で App Store に出す版もこの形にした。却下されたら直す）: 画面と処理も毎回 APP_SITE から読む。デプロイすれば、
// ビルドし直さずにアプリにも届く（アプリを完全に終えて開き直した時）。読み先は 2 つ（docs/ios-release.md）:
//   本番 https://delivery-rivals.….workers.dev（App Store に出す版）・試し用 https://delivery-rivals-dev.….workers.dev（TestFlight の内部テスト）
// サイトが読めない時（電波が無い・サーバーが落ちた）は、アプリに入れた offline.html（scripts/app-offline.html）を出す。
import type { CapacitorConfig } from "@capacitor/cli";

const REMOTE = process.env.APP_REMOTE === "1";
const SITE = (process.env.APP_SITE || "https://delivery-rivals.kaerukun-dev.workers.dev").replace(/\/+$/, "");

const config: CapacitorConfig = {
  // App Store Connect に登録するバンドル ID（登録後は変えられない。2026-12-03 のユーザーの決定: delivery-rivals に揃える。
  // Capacitor は「-」を受け付けない（Android と共通の規則）ので、続けて書く）
  appId: "dev.kaerukun.deliveryrivals",
  appName: "デリバリーライバルズ",
  webDir: "dist-app",
  backgroundColor: "#14181c",
  ios: {
    // 画面の端（ノッチ・ホームバー）は CSS の safe-area で避ける
    contentInset: "never",
    scrollEnabled: false,
    backgroundColor: "#14181c",
  },
  ...(REMOTE ? { server: { url: `${SITE}/`, errorPath: "offline.html" } } : {}),
};

export default config;
