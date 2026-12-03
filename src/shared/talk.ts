// NPC の言葉（配達の草案 38.2・38.6）: 今ある仕事の場面に、その場の人の言葉を 1 行足す。
// 決まった文の表から、人の種・場面・結果で選ぶ（同じ人は同じ言い方。乱数を使わない。後でサーバーでも同じ物が出る）。
// 中身はその場の事実（頼み事・行き先・期限・結果・値段）に結びつける。物語の地の文・標語は置かない（CLAUDE.md の画面の文言）。

import type { OrderKind } from "./delivery.ts";
import { L, lang, nm, tr, yen } from "./i18n.ts";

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
  /** 今度届けると常連へ進む数（自転車は 2、車は 1。2026-12-03） */
  regularStep?: number;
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

/** 言葉の組（日本語・英語）。同じ並びの番号で選ぶので、どちらの言語でも同じ人は同じ言い方になる */
type Pair = readonly [ja: string, en: string];

/** 忘れ物の品（種で選ぶ） */
const FORGOT_ITEMS: readonly Pair[] = [
  ["鍵", "house key"],
  ["財布", "wallet"],
  ["弁当", "lunch box"],
  ["傘", "umbrella"],
  ["充電器", "phone charger"],
  ["定期入れ", "commuter pass"],
];

/** 種と場面から 0 以上の整数（三角関数を使わない。モック仕様 4.2） */
export function talkHash(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

const pick = <T>(list: readonly T[], seed: number, salt: number): T => list[talkHash(seed, salt) % list.length];
/** 組から今の言語の方 */
const say = (p: Pair): string => L(p[0], p[1]);
/** 立場と言葉（立場は今の言語で） */
const talk = (who: Pair, line: string): Talk => ({ who: say(who), line });

const ASKER: Pair = ["頼む人", "Client"];
const HOME: Pair = ["家の人", "Resident"];
const SHOP: Pair = ["店の人", "Shop staff"];
const RECEIVER: Pair = ["受け取る人", "Recipient"];
const RIDER: Pair = ["配達員", "Courier"];

function fill(t: string, i: TalkInput, item = "") {
  if (lang() === "en")
    return t
      .replaceAll("{dest}", nm(i.dest ?? ""))
      .replaceAll("{min}", String(i.minutes ?? ""))
      .replaceAll("{late}", String(i.lateMin ?? ""))
      .replaceAll("{item}", item || tr(i.item ?? ""))
      .replaceAll("{price}", yen(i.price ?? 0));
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
        const item = say(pick(FORGOT_ITEMS, i.seed, 1));
        const lines: Pair[] = [
          ["{dest}まで、この{item}を届けてほしい。{min} 分以内で", "Could you take this {item} to {dest}? Within {min} min, please."],
          ["{item}を忘れていった人がいて。{dest}まで頼める？ {min} 分以内だと助かる", "Someone left their {item} here. Can you get it to {dest}? {min} min would be great."],
        ];
        return talk(ASKER, fill(say(pick(lines, i.seed, 2)), i, item));
      }
      if (i.kind === "shopping") {
        const lines: Pair[] = [
          ["{dest}で頼んである物を受け取って、ここまで持ってきて。{min} 分以内で", "Pick up my order at {dest} and bring it here. Within {min} min."],
          ["{dest}の品を取ってきてほしい。ここで待ってる。{min} 分以内で", "Could you grab my things from {dest}? I'll wait here. {min} min, tops."],
        ];
        return talk(ASKER, fill(say(pick(lines, i.seed, 2)), i));
      }
      if (i.kind === "papers") {
        const lines: Pair[] = [
          ["この書類を{dest}へ。{min} 分以内に着かないと間に合わない", "These papers go to {dest}. If they're not there in {min} min, I'm done for."],
          ["急ぎの書類。{dest}まで {min} 分以内でお願い", "Rush papers! {dest} in {min} min, please."],
        ];
        return talk(ASKER, fill(say(pick(lines, i.seed, 2)), i));
      }
      return null;
    }
    case "ship": {
      const lines: Pair[] = [
        ["この箱を{dest}まで。{min} 分以内でお願い", "This box goes to {dest}. Within {min} min, please."],
        ["{dest}宛ての荷物、頼めるかな。{min} 分以内で", "Can you take this parcel to {dest}? Within {min} min."],
      ];
      return talk(HOME, fill(say(pick(lines, i.seed, 2)), i));
    }
    case "pickup": {
      const n = i.count ?? 0;
      const at = i.regularAt ?? 3;
      if (n >= at) {
        const lines: Pair[] = [
          ["いつもありがとう。{dest}まで頼むよ", "Thanks as always. {dest}, please!"],
          ["また来てくれた。{dest}までお願い", "You again! Good. This one's for {dest}."],
        ];
        return talk(SHOP, fill(say(pick(lines, i.seed, 3)), i));
      }
      if (n + (i.regularStep ?? 1) >= at) return talk(SHOP, fill(L("これを届けてくれたら、次から直接頼むよ", "Deliver this and we'll call you directly next time."), i));
      const lines: Pair[] = [
        ["できてるよ。{dest}までお願い", "All ready. {dest}, please."],
        ["はい、これ。{dest}までね", "Here you go. To {dest}!"],
        ["お待たせ。{dest}まで頼むね", "Sorry for the wait. {dest}, please."],
      ];
      return talk(SHOP, fill(say(pick(lines, i.seed, 3)), i));
    }
    case "dropoff": {
      if ((i.lateMin ?? 0) > 0) {
        const lines: Pair[] = [
          ["{late} 分遅れたね。受け取りました", "{late} min late. Well, I've got it."],
          ["待ってたよ。{late} 分遅れか。どうも", "I've been waiting. {late} min late... thanks, I guess."],
        ];
        return talk(RECEIVER, fill(say(pick(lines, i.seed, 4)), i));
      }
      if ((i.share ?? 1) < 0.5) {
        const lines: Pair[] = [
          ["もう着いたの？ 早いね。ありがとう", "Here already? That was quick. Thanks!"],
          ["早い。助かりました", "Wow, fast. You saved me!"],
        ];
        return talk(RECEIVER, say(pick(lines, i.seed, 4)));
      }
      const lines: Pair[] = [
        ["ありがとう、受け取りました", "Thanks, got it."],
        ["どうも、ご苦労さま", "Thanks. Good work!"],
        ["はい、確かに", "Yep, that's everything."],
      ];
      return talk(RECEIVER, say(pick(lines, i.seed, 4)));
    }
    case "rest": {
      const lines: Pair[] = [
        ["{item}ですね。{price} 円です", "One {item}? That's {price}."],
        ["{item}、{price} 円になります", "{item}. That'll be {price}."],
      ];
      return talk(SHOP, fill(say(pick(lines, i.seed, 5)), i));
    }
    case "shoved": {
      // 「横」で押された配達員（配達の草案 39 章）。count はこの人を押した回数（今回を含む）。
      // 1 回目と、体力が尽きた時は必ず。ほかは 3 回に 1 回ほど（種と回数で決まる）
      const n = i.count ?? 1;
      if ((i.energy ?? 100) <= 0) {
        const lines: Pair[] = [
          ["もう脚が残ってない。ゆっくり行くよ", "My legs are gone. I'm taking it slow."],
          ["勘弁して。もう速く走れない", "Give me a break. I can't go fast anymore."],
        ];
        return talk(RIDER, say(pick(lines, i.seed, 6)));
      }
      if (n > 1 && talkHash(i.seed, 60 + n) % 3 !== 0) return null;
      if (n >= 3) {
        const lines: Pair[] = [
          ["何回押すんだ！", "How many times are you gonna shove me?!"],
          ["しつこいな、もう！", "Knock it off already!"],
        ];
        return talk(RIDER, say(pick(lines, i.seed, 6 + n)));
      }
      const lines: Pair[] = [
        ["危ないな！", "Watch it!"],
        ["うわっ、寄りすぎ！", "Whoa, too close!"],
        ["ちょっと、押さないで！", "Hey, quit pushing!"],
      ];
      return talk(RIDER, say(pick(lines, i.seed, 6 + n)));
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
