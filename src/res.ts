// 素材（public/ の assets・data・audio・radio）を読む先。
// ウェブ版は同じオリジン（BASE_URL）。iOS アプリは画面と処理だけを同梱し、素材は公開サイトから読む（ビルドの時の VITE_RES_BASE。
// アプリの奪い合いの草案 16 章・アプリ内更新の草案 1.2。2026-12-03 のユーザーの決定「薄い殻＋素材は読み込み」）。
// 素材を直す時はデプロイだけで済み、アプリの更新（審査）が要らない。

const env = (import.meta as { env?: Record<string, string | undefined> }).env;

/** 素材の頭（末尾は "/"） */
export const RES_BASE: string = (() => {
  const b = env?.VITE_RES_BASE || env?.BASE_URL || "/";
  return b.endsWith("/") ? b : `${b}/`;
})();

/** 素材の道（"assets/…" でも "/data/…" でも）を、読む先の URL にする */
export const res = (path: string): string => RES_BASE + path.replace(/^\/+/, "");
