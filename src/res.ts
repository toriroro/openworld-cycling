// 素材（public/ の assets・data・audio・radio）を読む先。
// - ウェブ版: 同じオリジン（BASE_URL）。
// - iOS アプリ（既定。2026-12-03 のユーザーの決定、docs/app-store-1.0.md 1 章）: 素材はアプリの中（同じオリジン）から読み、
//   ラジオ（radio/）だけ公開サイトから読む（ビルドの時の VITE_RADIO_BASE）。
// - iOS アプリの薄い殻（APP_THIN=1）: 素材をすべて公開サイトから読む（ビルドの時の VITE_RES_BASE）。

const env = (import.meta as { env?: Record<string, string | undefined> }).env;

const slash = (b: string) => (b.endsWith("/") ? b : `${b}/`);

/** 素材の頭（末尾は "/"） */
export const RES_BASE: string = slash(env?.VITE_RES_BASE || env?.BASE_URL || "/");

/** ラジオの頭（末尾は "/"）。決めていなければ素材と同じ */
const RADIO_BASE: string = env?.VITE_RADIO_BASE ? slash(env.VITE_RADIO_BASE) : RES_BASE;

/** 素材の道（"assets/…" でも "/data/…" でも）を、読む先の URL にする */
export const res = (path: string): string => {
  const p = path.replace(/^\/+/, "");
  return (p.startsWith("radio/") ? RADIO_BASE : RES_BASE) + p;
};
