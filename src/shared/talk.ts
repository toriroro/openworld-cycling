// NPC の言葉（配達の草案 38.2・38.6）: 今ある仕事の場面に、その場の人の言葉を 1 行足す。
// 決まった文の表から、人の種・場面・結果で選ぶ（同じ人は同じ言い方。乱数を使わない。後でサーバーでも同じ物が出る）。
// 中身はその場の事実（頼み事・行き先・期限・結果・値段）に結びつける。物語の地の文・標語は置かない（CLAUDE.md の画面の文言）。

import type { OrderKind } from "./delivery.ts";

export type TalkScene = "request" | "ship" | "pickup" | "dropoff" | "rest" | "shoved";

export interface TalkInput {
  scene: TalkScene;
  /** 人の種（同じ人・同じ注文なら同じ値） */
  seed: number;
  kind?: OrderKind;
  /** 届け先・受け取り先の名前 */
  dest?: string;
  /** 期限 (分) */
  minutes?: number;
  /** その店から届けた件数（受け取る前の数） */
  count?: number;
  /** 常連になる件数 */
  regularAt?: number;
  /** 期限に対してかかった時間の割合（受け渡し） */
  share?: number;
  /** 遅れた分 (分、遅れていなければ 0) */
  lateMin?: number;
  /** 品の名前と値段（体力を戻す店） */
  item?: string;
  price?: number;
  /** 「横」で押された配達員の、押された後の体力（0〜100） */
  energy?: number;
}

export interface Talk {
  /** 話す人の立場（名前の代わり） */
  who: string;
  line: string;
}

/** 忘れ物の品（種で選ぶ） */
const FORGOT_ITEMS = ["鍵", "財布", "弁当", "傘", "充電器", "定期入れ"];

/** 種と場面から 0 以上の整数（三角関数を使わない。モック仕様 4.2） */
export function talkHash(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

const pick = <T>(list: readonly T[], seed: number, salt: number): T => list[talkHash(seed, salt) % list.length];

function fill(t: string, i: TalkInput, item = "") {
  return t
    .replaceAll("{dest}", i.dest ?? "")
    .replaceAll("{min}", String(i.minutes ?? ""))
    .replaceAll("{late}", String(i.lateMin ?? ""))
    .replaceAll("{item}", item || i.item || "")
    .replaceAll("{price}", (i.price ?? 0).toLocaleString("ja-JP"));
}

/** 場面の言葉。言葉の無い場面（車の大きい荷など）は null */
export function talkLine(i: TalkInput): Talk | null {
  switch (i.scene) {
    case "request": {
      if (i.kind === "forgot") {
        const item = pick(FORGOT_ITEMS, i.seed, 1);
        return { who: "頼む人", line: fill(pick(["{dest}まで、この{item}を届けてほしい。{min} 分以内で", "{item}を忘れていった人がいて。{dest}まで頼める？ {min} 分以内だと助かる"], i.seed, 2), i, item) };
      }
      if (i.kind === "shopping") return { who: "頼む人", line: fill(pick(["{dest}で頼んである物を受け取って、ここまで持ってきて。{min} 分以内で", "{dest}の品を取ってきてほしい。ここで待ってる。{min} 分以内で"], i.seed, 2), i) };
      if (i.kind === "papers") return { who: "頼む人", line: fill(pick(["この書類を{dest}へ。{min} 分以内に着かないと間に合わない", "急ぎの書類。{dest}まで {min} 分以内でお願い"], i.seed, 2), i) };
      return null;
    }
    case "ship":
      return { who: "家の人", line: fill(pick(["この箱を{dest}まで。{min} 分以内でお願い", "{dest}宛ての荷物、頼めるかな。{min} 分以内で"], i.seed, 2), i) };
    case "pickup": {
      const n = i.count ?? 0;
      const at = i.regularAt ?? 3;
      if (n >= at) return { who: "店の人", line: fill(pick(["いつもありがとう。{dest}まで頼むよ", "また来てくれた。{dest}までお願い"], i.seed, 3), i) };
      if (n === at - 1) return { who: "店の人", line: fill(`うちから ${at} 件目だね。届けてくれたら、次から直接頼むよ`, i) };
      return { who: "店の人", line: fill(pick(["できてるよ。{dest}までお願い", "はい、これ。{dest}までね", "お待たせ。{dest}まで頼むね"], i.seed, 3), i) };
    }
    case "dropoff": {
      if ((i.lateMin ?? 0) > 0) return { who: "受け取る人", line: fill(pick(["{late} 分遅れたね。受け取りました", "待ってたよ。{late} 分遅れか。どうも"], i.seed, 4), i) };
      if ((i.share ?? 1) < 0.5) return { who: "受け取る人", line: pick(["もう着いたの？ 早いね。ありがとう", "早い。助かりました"], i.seed, 4) };
      return { who: "受け取る人", line: pick(["ありがとう、受け取りました", "どうも、ご苦労さま", "はい、確かに"], i.seed, 4) };
    }
    case "rest":
      return { who: "店の人", line: fill(pick(["{item}ですね。{price} 円です", "{item}、{price} 円になります"], i.seed, 5), i) };
    case "shoved": {
      // 「横」で押された配達員（配達の草案 39 章）。count はこの人を押した回数（今回を含む）。
      // 1 回目と、体力が尽きた時は必ず。ほかは 3 回に 1 回ほど（種と回数で決まる）
      const n = i.count ?? 1;
      if ((i.energy ?? 100) <= 0) return { who: "配達員", line: pick(["もう脚が残ってない。ゆっくり行くよ", "勘弁して。もう速く走れない"], i.seed, 6) };
      if (n > 1 && talkHash(i.seed, 60 + n) % 3 !== 0) return null;
      if (n >= 3) return { who: "配達員", line: pick(["何回押すんだ！", "しつこいな、もう！"], i.seed, 6 + n) };
      return { who: "配達員", line: pick(["危ないな！", "うわっ、寄りすぎ！", "ちょっと、押さないで！"], i.seed, 6 + n) };
    }
  }
}

/** 話す人の見た目（顔の色。種で選ぶ。画面で小さい顔を描く） */
export interface TalkLook {
  skin: string;
  hair: string;
  shirt: string;
}

const SKINS = ["#f2d3b6", "#e8c09c", "#d9a97f", "#f5dcc6"];
const HAIRS = ["#2b2420", "#4a3628", "#6b6b6b", "#1c1c1c", "#8a5a3a", "#c9c2b8"];
const SHIRTS = ["#3d6fb6", "#c4483e", "#3f8f5a", "#d9a63a", "#6b4f9e", "#3b3b3b", "#e6e6e6", "#2f7f8f"];

export function talkLook(seed: number): TalkLook {
  return { skin: pick(SKINS, seed, 11), hair: pick(HAIRS, seed, 12), shirt: pick(SHIRTS, seed, 13) };
}
