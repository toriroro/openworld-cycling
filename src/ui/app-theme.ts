// 出前アプリごとの配達アプリの見た目（アプリの奪い合いの草案 19.3）。
// 2026-12-04 に「アプリごとに見た目や色調に違いがあると分かりやすい」で地・カード・残り時間の棒・釦までアプリの色にしたが、
// 2026-12-05 のユーザーの指定「色味が強くて見づらい。アプリ内部の色はアプリごとで統一したい。アプリ名のフォントを変えるとかで差を出す」で、
// 中の色は全部のアプリで同じ（配達アプリの見た目）に戻し、アプリの色は印（アイコン）だけにした。差は名前の書体で出す（game.css の .ph-<得意>）。
// 名前は COMPANY_NAMES から変わるので、名前では決めない。

import type { AppStyle } from "../shared/app-style.ts";

export interface PhoneBrand {
  /** アプリの名前（日本語。画面では nm で英語にもする） */
  name: string;
  /** アプリの色（#rrggbb） */
  color: string;
  /** 得意（独立したてで決まっていなければ null）。名前の書体を決める */
  style: AppStyle | null;
}

/** 明るさの目安（0〜1） */
const lum = (hex: string) => {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? "12b866";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

/** アプリの印の CSS の変数（印の地の色と、印の目の色） */
export function phoneTheme(b: PhoneBrand): { vars: Record<string, string> } {
  const accent = /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : "#12b866";
  return { vars: { "--ph-accent": accent, "--ph-on-accent": lum(accent) > 0.62 ? "#1a1a1a" : "#ffffff" } };
}

/** phoneTheme の変数の名前（外す時に使う） */
export const PHONE_THEME_VARS = Object.keys(phoneTheme({ name: "", color: "#12b866", style: null }).vars);
