// iOS アプリ版（Capacitor）の設定。画面と処理だけの殻（dist-app。scripts/build-app.mjs）を同梱し、素材は公開サイトから読む
// （アプリの奪い合いの草案 16 章。2026-12-03 のユーザーの決定）。
import type { CapacitorConfig } from "@capacitor/cli";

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
};

export default config;
