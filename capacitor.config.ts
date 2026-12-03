// iOS アプリ版（Capacitor）の設定。画面と処理だけの殻（dist-app。scripts/build-app.mjs）を同梱し、素材は公開サイトから読む
// （アプリの奪い合いの草案 16 章。2026-12-03 のユーザーの決定）。
//
// 試し用（APP_REMOTE=1。2026-12-03 のユーザーの決定）: 画面と処理も毎回公開サイトから読む。デプロイすれば、ビルドし直さずに
// TestFlight のアプリにも届く（アプリを完全に終えて開き直した時）。審査の無い内部テスト（TestFlight の内部テスター）にだけ使う。
// App Store・外部テスターに出す版は使わない（サイトを包んだだけに見える・審査の後で中身が替わる、で断られうる。指針 4.2・2.5.2）。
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
  ...(REMOTE ? { server: { url: `${SITE}/` } } : {}),
};

export default config;
