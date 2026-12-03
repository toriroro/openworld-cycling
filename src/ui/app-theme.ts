// 出前アプリごとの配達アプリの見た目（アプリの奪い合いの草案 19.3。2026-12-04 のユーザーの指定「アプリごとに見た目や色調に違いがあると分かりやすい」）。
// 色調はアプリの得意で決め、差し色はアプリの色（業者の色）にする。名前は COMPANY_NAMES から変わるので、名前では決めない。
// 返すのは CSS の変数（game.css の .phone.branded が使う）。

import type { AppStyle } from "../shared/app-style.ts";

export interface PhoneBrand {
  /** アプリの名前（日本語。画面では nm で英語にもする） */
  name: string;
  /** アプリの色（#rrggbb） */
  color: string;
  /** 得意（独立したてで決まっていなければ null） */
  style: AppStyle | null;
}

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? "12b866";
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const hex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
/** a を b へ t だけ寄せる */
const mix = (a: string, b: string, t: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};
/** 明るさの目安（0〜1） */
const lum = (c: string) => {
  const [r, g, b] = rgb(c);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

/** 色調（地・カード・字・札・線の色と角の丸さ、見出しの帯） */
interface Tone {
  dark: boolean;
  screen: string;
  card: string;
  ink: string;
  text: string;
  sub: string;
  chip: string;
  chipInk: string;
  line: string;
  here: string;
  radius: string;
  btnRadius: string;
  /** 見出しの帯: none（地のまま）・fill（アプリの色で塗る）・bar（濃い帯に差し色の下線） */
  head: "none" | "fill" | "bar";
}

function toneOf(style: AppStyle | null, accent: string): Tone {
  switch (style) {
    // 都心の出前: 夜の街の暗い画面、角の少ない四角
    case "city":
      return { dark: true, screen: "#14161b", card: "#22252d", ink: "#f4f5f7", text: "#d9dce2", sub: "#8f97a3", chip: "#30343e", chipInk: "#c9ced6", line: "#343843", here: "#3a2d1d", radius: "8px", btnRadius: "8px", head: "none" };
    // 島全般: 砂浜の明るい生成り、丸いカード、見出しはアプリの色の帯
    case "island":
      return { dark: false, screen: "#fbf4e4", card: "#fffdf8", ink: "#2a2015", text: "#3b3022", sub: "#85745c", chip: "#f2e6cd", chipInk: "#6b5a3f", line: "#eadcc0", here: "#fff1d6", radius: "18px", btnRadius: "999px", head: "fill" };
    // 個人の頼み事: アプリの色を薄く敷いた地、丸い札と釦
    case "errand":
      return { dark: false, screen: mix(accent, "#ffffff", 0.9), card: "#ffffff", ink: "#161a22", text: "#262b36", sub: "#6a7080", chip: mix(accent, "#ffffff", 0.84), chipInk: mix(accent, "#000000", 0.5), line: mix(accent, "#ffffff", 0.75), here: "#fff4e0", radius: "20px", btnRadius: "999px", head: "none" };
    // 遠距離: 物流の青灰色、角張ったカード、見出しは紺の帯
    case "far":
      return { dark: false, screen: "#e4e9ef", card: "#f8fafc", ink: "#0f1b2d", text: "#1d2a3d", sub: "#5a6a7f", chip: "#d9e1ea", chipInk: "#34465e", line: "#cfd8e3", here: "#fff3df", radius: "4px", btnRadius: "4px", head: "bar" };
    default:
      return { dark: false, screen: "#f3f4f6", card: "#ffffff", ink: "#0b0d10", text: "#1f2937", sub: "#6b7280", chip: "#eef0f3", chipInk: "#4b5563", line: "#e5e7eb", here: "#fff7e6", radius: "14px", btnRadius: "12px", head: "none" };
  }
}

/** アプリの見た目の CSS の変数と、暗い画面か */
export function phoneTheme(b: PhoneBrand): { dark: boolean; vars: Record<string, string> } {
  const accent = /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : "#12b866";
  const t = toneOf(b.style, accent);
  const l = lum(accent);
  const onAccent = l > 0.62 ? "#1a1a1a" : "#ffffff";
  // 地の上で読める差し色（明るい地では暗く、暗い地では明るく寄せる）
  const accentText = t.dark ? (l < 0.45 ? mix(accent, "#ffffff", 0.4) : accent) : l > 0.55 ? mix(accent, "#000000", 0.45) : accent;
  const headBg = t.head === "fill" ? accent : t.head === "bar" ? "#0f1b2d" : "transparent";
  const headInk = t.head === "fill" ? onAccent : t.head === "bar" ? "#ffffff" : t.ink;
  return {
    dark: t.dark,
    vars: {
      "--ph-screen": t.screen,
      "--ph-card": t.card,
      "--ph-ink": t.ink,
      "--ph-text": t.text,
      "--ph-sub": t.sub,
      "--ph-chip": t.chip,
      "--ph-chip-ink": t.chipInk,
      "--ph-line": t.line,
      "--ph-here": t.here,
      "--ph-radius": t.radius,
      "--ph-btn-radius": t.btnRadius,
      "--ph-accent": accent,
      "--ph-on-accent": onAccent,
      "--ph-accent-text": accentText,
      "--ph-accent-soft": t.dark ? mix(accent, t.screen, 0.7) : mix(accent, "#ffffff", 0.82),
      "--ph-accent-ink": t.dark ? mix(accent, "#ffffff", 0.5) : mix(accent, "#000000", 0.45),
      "--ph-head-bg": headBg,
      "--ph-head-ink": headInk,
      "--ph-head-line": t.head === "bar" ? accent : "transparent",
    },
  };
}

/** phoneTheme の変数の名前（外す時に使う） */
export const PHONE_THEME_VARS = Object.keys(phoneTheme({ name: "", color: "#12b866", style: null }).vars);
