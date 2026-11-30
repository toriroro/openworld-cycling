// 画面の言葉（日本語・英語）。英語の名前の草案 7 章。
// 決まった文言は日本語をそのまま鍵にして英語の表（i18n-en.ts）を引く（tr）。数を入れる文は L(日本語, 英語) で両方を書く。
// 業者・店・住所などの名前は names-en.ts（nm）。表に無い物は日本語のまま出す（足りない所を後から埋めていく）。
// 言語は起動の時に決め、遊んでいる間は変えない（変えたら読み込み直す。src/ui/lang.ts）。
// DOM・Three.js に依存しない。注文・業者・お金の計算はこれを使わない（画面に出す時だけ）。

import { UI_EN } from "./i18n-en.ts";
import { nameEn } from "./names-en.ts";

export type Lang = "ja" | "en";
export const LANGS: readonly Lang[] = ["ja", "en"];
/** 言語の選択肢の名前（どちらの言語の時もその言語の名前で出す） */
export const LANG_LABELS: Record<Lang, string> = { ja: "日本語", en: "English" };

let current: Lang = "ja";
const missing = new Set<string>();

export const lang = (): Lang => current;
export function setLang(l: Lang) {
  current = l;
}

/** 端末の言語（navigator.languages）から選ぶ。日本語なら日本語、ほかは英語 */
export function detectLang(tags: readonly string[]): Lang {
  for (const t of tags) {
    const k = t.toLowerCase();
    if (k.startsWith("ja")) return "ja";
    if (k.startsWith("en")) return "en";
  }
  return tags.length ? "en" : "ja";
}

/** 決まった文言を今の言語にする。英語の表に無い物は日本語のまま返し、足りない物として覚える */
export function tr(ja: string): string {
  if (current === "ja" || !ja) return ja;
  const en = UI_EN[ja];
  if (en !== undefined) return en;
  const n = nameEn(ja);
  if (n !== ja) return n;
  if (/[぀-ヿ一-鿿]/.test(ja)) missing.add(ja);
  return ja;
}

/** 数などを入れる文。両方の言語で書く */
export const L = (ja: string, en: string): string => (current === "en" ? en : ja);

/** 業者・店・住所・名所の名前 */
export const nm = (ja: string): string => (current === "en" ? nameEn(ja) : ja);

/** お金（円）。英語は ¥1,200 */
export const yen = (n: number): string => (current === "en" ? `¥${n.toLocaleString("en-US")}` : `${n.toLocaleString("ja-JP")} 円`);

/** 英語で出した時に、表に無かった文言（開発の確認用） */
export const missingEn = (): string[] => [...missing];
