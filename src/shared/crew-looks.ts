// 配達員の顔（2026-12-04 のユーザーの指定「配達員の顔が見れたら愛着が湧いて良さそう」）。
// 顔の形・髪・目・口・眼鏡などを、世界の種と配達員の id から決める（同じ人はいつも同じ顔。応募の時の顔のまま雇われる）。
// 能力（速さ）とは結び付けない。描くのは src/ui/crew-face.ts。DOM・Three.js に依存しない純粋な関数。

import { hash, hashString } from "./world/hash.ts";

export const SKIN = ["#f6d7bd", "#eec39f", "#dfa984", "#c98e68", "#a8714f"] as const;
export const HAIR_COLOR = ["#1c1a1a", "#2f241f", "#4a3426", "#6b4a33", "#8a8f99", "#a2643b"] as const;
export const HAIR = ["short", "side", "crop", "long", "bob", "bun", "buzz", "cap"] as const;
export const EYES = ["dot", "smile", "round", "sleepy"] as const;
export const MOUTH = ["smile", "grin", "flat", "open"] as const;
export const SHIRT = ["#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6", "#0ea5e9", "#64748b", "#ec4899"] as const;
export const BG = ["#dbeafe", "#fde68a", "#d1fae5", "#fce7f3", "#e0e7ff", "#fee2e2", "#e5e7eb", "#ccfbf1"] as const;

export interface CrewLooks {
  skin: string;
  hair: (typeof HAIR)[number];
  hairColor: string;
  eyes: (typeof EYES)[number];
  mouth: (typeof MOUTH)[number];
  /** 眼鏡 */
  glasses: boolean;
  /** 頬の赤み */
  blush: boolean;
  /** あごひげ（髪の短い人の一部） */
  beard: boolean;
  shirt: string;
  bg: string;
}

const pick = <T>(list: readonly T[], v: number): T => list[v % list.length];

/** 種と id から顔を決める */
export function crewLooks(seed: number, id: string): CrewLooks {
  const k = hashString(id);
  const r = (n: number) => hash(seed ^ 0xface, k, n);
  const hair = pick(HAIR, r(1));
  const short = hair === "short" || hair === "crop" || hair === "buzz" || hair === "cap";
  return {
    skin: pick(SKIN, r(2)),
    hair,
    // 白髪（灰色）は 6 人に 1 人より少なめにする
    hairColor: r(3) % 10 === 0 ? HAIR_COLOR[4] : pick(HAIR_COLOR.filter((_, i) => i !== 4), r(4)),
    eyes: pick(EYES, r(5)),
    mouth: pick(MOUTH, r(6)),
    glasses: r(7) % 4 === 0,
    blush: r(8) % 3 === 0,
    beard: short && r(9) % 5 === 0,
    shirt: pick(SHIRT, r(10)),
    bg: pick(BG, r(11)),
  };
}

/** 苗字（よくある物。北海道・東北に多い物を混ぜる）。[日本語, ローマ字] */
const SURNAMES: readonly [string, string][] = [
  ["佐藤", "Sato"], ["鈴木", "Suzuki"], ["高橋", "Takahashi"], ["田中", "Tanaka"], ["伊藤", "Ito"], ["渡辺", "Watanabe"],
  ["山本", "Yamamoto"], ["中村", "Nakamura"], ["小林", "Kobayashi"], ["加藤", "Kato"], ["吉田", "Yoshida"], ["山田", "Yamada"],
  ["佐々木", "Sasaki"], ["山口", "Yamaguchi"], ["松本", "Matsumoto"], ["井上", "Inoue"], ["木村", "Kimura"], ["林", "Hayashi"],
  ["斎藤", "Saito"], ["清水", "Shimizu"], ["菅原", "Sugawara"], ["工藤", "Kudo"], ["千葉", "Chiba"], ["阿部", "Abe"],
];
/** 名（よくある物）。[日本語, ローマ字] */
const GIVEN: readonly [string, string][] = [
  ["陽菜", "Hina"], ["結衣", "Yui"], ["美咲", "Misaki"], ["葵", "Aoi"], ["花", "Hana"], ["七海", "Nanami"],
  ["彩", "Aya"], ["真央", "Mao"], ["遥", "Haruka"], ["千尋", "Chihiro"], ["恵", "Megumi"], ["洋子", "Yoko"],
  ["陸", "Riku"], ["大翔", "Hiroto"], ["蓮", "Ren"], ["悠真", "Yuma"], ["颯太", "Sota"], ["拓海", "Takumi"],
  ["健太", "Kenta"], ["翔", "Sho"], ["誠", "Makoto"], ["浩二", "Koji"], ["和也", "Kazuya"], ["直樹", "Naoki"],
];

/** 配達員の名前（種と id から決める。同じ人はいつも同じ名前）。ja は「苗字 名」、en は「名 苗字」 */
export function crewName(seed: number, id: string): { ja: string; en: string } {
  // 順位表からスカウトした人は ID のまま（solo-riders.ts の SOLO_PREFIX）
  if (id.startsWith("solo:")) return { ja: id.slice(5), en: id.slice(5) };
  const k = hashString(id);
  const [sj, se] = SURNAMES[hash(seed ^ 0x4a3e, k, 1) % SURNAMES.length];
  const [gj, ge] = GIVEN[hash(seed ^ 0x4a3e, k, 2) % GIVEN.length];
  return { ja: `${sj} ${gj}`, en: `${ge} ${se}` };
}
