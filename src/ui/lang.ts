// 言語を決めて覚える（英語の名前の草案 7 章）。起動の時に、?lang=・覚えた物・端末の言語の順で決める。
// 変えたら覚えて読み込み直す（作った画面の文言を全部入れ直すより確か。遊び方の切り替えと同じ）。

import { platform } from "../platform/index.ts";
import { detectLang, type Lang, LANGS, setLang } from "../shared/i18n.ts";

export const LANG_KEY = "lang";

/** 言語を決める（オープニングを作る前に呼ぶ） */
export async function initLang(q: URLSearchParams): Promise<Lang> {
  const ql = q.get("lang");
  const stored = await platform.storage.load(LANG_KEY);
  const pick = (v: string | null) => LANGS.find((l) => l === v);
  // 自動操作のブラウザ（確認のスクリプト）は ?lang= が無ければ日本語（日本語のボタン名で押すため）
  const l = pick(ql) ?? pick(stored) ?? (navigator.webdriver ? "ja" : detectLang(navigator.languages ?? [navigator.language]));
  setLang(l);
  document.documentElement.lang = l;
  return l;
}

/** 言語を変える: 覚えて読み込み直す（?lang= は外す） */
export async function changeLang(l: Lang) {
  await platform.storage.save(LANG_KEY, l);
  const u = new URL(location.href);
  u.searchParams.delete("lang");
  location.href = u.toString();
}
