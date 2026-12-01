// 24 時間おまかせ配達（配達の草案 42 章）: 閉じていた間に、おまかせの自分が何をしていたかを、始めた時刻と戻った時刻からまとめて計算する。
// 裏では何も動かさない。同じ入力なら端末でもサーバーでも同じ結果になるように、加減乗除・floor・ハッシュだけで計算する
// （モック仕様 4.2。sin・cos・exp・pow を通さない）。DOM・端末の機能に依存しない。

import { hash, hashUnit } from "./world/hash.ts";
import { worldHour } from "./world/weather.ts";

/** 1 つの枠の長さ (ms)【初期値】 */
export const SLOT_MS = 10 * 60_000;
/** 計算する長さの上限 (ms)。超えた分は寝ていたとする（42.3） */
export const OMAKASE_MAX_MS = 24 * 3600_000;
/** これより短い留守は計算しない（22.1 の AWAY_MS と同じ） */
export const OMAKASE_MIN_MS = 10 * 60_000;

/** 自分で走った時の 1 時間の稼ぎ (円)。36.12 の測った値を丸めた【初期値】 */
export const SELF_HOURLY = { bag: 7400, carrier: 7800 } as const;
/** 自分で走った時の 1 時間の件数（36.12 の背負い鞄 16 件） */
export const SELF_ORDERS_PER_HOUR = 16;

/** おまかせの数値【初期値】（42.2・42.4。【要判断】92・94 は推奨どおり、2026-12-01） */
export const OMAKASE = {
  /** 体力のある時の枠の割合（残りはサボり） */
  work: 0.4,
  ride: 0.25,
  /** 配達の枠の 1 件あたりの件数の分かれ方: 0 件・1 件の上限（残りは 2 件）。平均 1.2 件 = 自分の 45% */
  orders0: 0.15,
  orders1: 0.65,
  /** 1 件の報酬のぶれ（0.8〜1.2 倍） */
  rewardSpread: 0.4,
  /** 始めてからこの時間を超えた枠は、配達の割合を半分にする */
  lazyAfterMs: 8 * 3600_000,
  /** 世界の夜（この時刻から朝の時刻まで）は、配達の割合をさらに半分にする */
  nightFrom: 22,
  nightTo: 6,
  /** 体力 (%) の増減 */
  energyWork: -3,
  energyRide: -4,
  energySlack: 4,
  /** 体力がこれを切ると店に入って食べる */
  eatBelow: 30,
  /** 食べた時の体力 (%) と値段（28.3 の牛丼の並・並と味噌汁・大盛） */
  eatEnergy: 35,
  meals: [480, 560, 620] as readonly number[],
  /** サボりの枠で飲み物を買う割合と、値段（自販機）・体力 */
  drinkShare: 0.15,
  drinks: [110, 130, 160] as readonly number[],
  drinkEnergy: 6,
  /** 道のり (m): 配達の枠は 500m + 1 件 1,400m、サイクリングの枠は 2.5〜4.5km（ゆっくり） */
  workBaseM: 500,
  workPerOrderM: 1400,
  rideMinM: 2500,
  rideSpanM: 2000,
} as const;

/** 枠の中身: w 配達、s サボり、r サイクリング、e 店で食べる */
export type OmakaseSlot = "w" | "s" | "r" | "e";

export interface OmakaseInput {
  /** 保存ごとの種（端末とサーバーで同じ物） */
  seed: number;
  /** 始めた時刻・戻った時刻（Unix ミリ秒） */
  from: number;
  to: number;
  gear: "bag" | "carrier";
  /** 始めた時の体力 (0〜100%) */
  energy: number;
}

export interface OmakaseResult {
  from: number;
  /** 計算した終わり（from + 枠の数 × 10 分） */
  to: number;
  /** 24 時間で止めた */
  capped: boolean;
  /** 枠の並び（1 文字 = 10 分） */
  slots: string;
  delivered: number;
  /** 報酬の合計 (円) */
  earned: number;
  /** 食べ物・飲み物の代金 (円) */
  food: number;
  /** 配達とサイクリングで走った道のり (m) */
  workM: number;
  rideM: number;
  /** 終わった時の体力 (0〜100%) */
  energy: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 枠 k（Unix 時刻を 10 分で割った通し番号）の、i 番目の乱数 [0, 1) */
const unit = (seed: number, k: number, i: number) => hashUnit(seed, k, i);

/**
 * おまかせの間を計算する（42 章）。from から to までの 10 分の枠を、24 時間まで順に決める。
 * 枠の乱数は「Unix 時刻の 10 分の通し番号」と種から引くので、同じ時刻を計算し直せば同じ結果になる
 */
export function runOmakase(input: OmakaseInput): OmakaseResult {
  const { seed, from, gear } = input;
  const span = Math.max(0, input.to - from);
  const out: OmakaseResult = { from, to: from, capped: span > OMAKASE_MAX_MS, slots: "", delivered: 0, earned: 0, food: 0, workM: 0, rideM: 0, energy: clamp(Math.round(input.energy), 0, 100) };
  if (span < OMAKASE_MIN_MS) return out;
  const n = Math.floor(Math.min(span, OMAKASE_MAX_MS) / SLOT_MS);
  const perOrder = SELF_HOURLY[gear] / SELF_ORDERS_PER_HOUR;
  const k0 = Math.floor(from / SLOT_MS);
  let energy = out.energy;
  const slots: OmakaseSlot[] = [];
  for (let i = 0; i < n; i++) {
    const k = k0 + i;
    const at = from + i * SLOT_MS;
    let work: number = OMAKASE.work;
    if (i * SLOT_MS >= OMAKASE.lazyAfterMs) work *= 0.5;
    const hour = worldHour(at);
    if (hour >= OMAKASE.nightFrom || hour < OMAKASE.nightTo) work *= 0.5;
    let kind: OmakaseSlot;
    if (energy < OMAKASE.eatBelow) kind = "e";
    else {
      const r = unit(seed, k, 0);
      kind = r < work ? "w" : r < work + OMAKASE.ride ? "r" : "s";
    }
    if (kind === "w") {
      const r = unit(seed, k, 1);
      const count = r < OMAKASE.orders0 ? 0 : r < OMAKASE.orders1 ? 1 : 2;
      for (let j = 0; j < count; j++) {
        const f = 1 - OMAKASE.rewardSpread / 2 + OMAKASE.rewardSpread * unit(seed, k, 2 + j);
        out.earned += Math.round((perOrder * f) / 10) * 10;
      }
      out.delivered += count;
      out.workM += OMAKASE.workBaseM + OMAKASE.workPerOrderM * count;
      energy += OMAKASE.energyWork;
    } else if (kind === "r") {
      out.rideM += OMAKASE.rideMinM + Math.floor(OMAKASE.rideSpanM * unit(seed, k, 1));
      energy += OMAKASE.energyRide;
    } else if (kind === "e") {
      out.food += OMAKASE.meals[hash(seed, k, 5) % OMAKASE.meals.length];
      energy += OMAKASE.eatEnergy;
    } else {
      energy += OMAKASE.energySlack;
      if (unit(seed, k, 1) < OMAKASE.drinkShare) {
        out.food += OMAKASE.drinks[hash(seed, k, 6) % OMAKASE.drinks.length];
        energy += OMAKASE.drinkEnergy;
      }
    }
    energy = clamp(energy, 0, 100);
    slots.push(kind);
  }
  out.slots = slots.join("");
  out.to = from + n * SLOT_MS;
  out.energy = energy;
  return out;
}

/** 枠の種類ごとの時間 (ms)。サボりには店で食べた枠も入れる */
export function omakaseTimes(r: OmakaseResult): { work: number; slack: number; ride: number } {
  let work = 0;
  let slack = 0;
  let ride = 0;
  for (const c of r.slots) {
    if (c === "w") work += SLOT_MS;
    else if (c === "r") ride += SLOT_MS;
    else slack += SLOT_MS;
  }
  return { work, slack, ride };
}

/** 差し引き (円) */
export const omakaseNet = (r: OmakaseResult): number => r.earned - r.food;

/** 同じ種類が続いたひとまとまり（報告の出来事。42.5） */
export interface OmakaseRun {
  kind: OmakaseSlot;
  from: number;
  to: number;
  /** サイクリングならその間の道のり (m)。ほかは 0 */
  rideM: number;
}

/**
 * 長く続いた出来事を max 個まで（時刻の順）: いちばん長いサイクリング 1 つと、残りは長いサボりから。
 * サイクリングの道のりは枠ごとの値を数え直す（runOmakase と同じ乱数）
 */
export function omakaseRuns(r: OmakaseResult, seed: number, max = 3): OmakaseRun[] {
  const runs: OmakaseRun[] = [];
  const k0 = Math.floor(r.from / SLOT_MS);
  let i = 0;
  while (i < r.slots.length) {
    const c = r.slots[i] as OmakaseSlot;
    let j = i;
    let m = 0;
    while (j < r.slots.length && r.slots[j] === c) {
      if (c === "r") m += OMAKASE.rideMinM + Math.floor(OMAKASE.rideSpanM * unit(seed, k0 + j, 1));
      j++;
    }
    if ((c === "r" || c === "s") && j - i >= 2) runs.push({ kind: c, from: r.from + i * SLOT_MS, to: r.from + j * SLOT_MS, rideM: m });
    i = j;
  }
  const longer = (a: OmakaseRun, b: OmakaseRun) => b.to - b.from - (a.to - a.from) || a.from - b.from;
  const ride = runs.filter((x) => x.kind === "r").sort(longer).slice(0, 1);
  const rest = runs.filter((x) => x.kind === "s").sort(longer);
  return [...ride, ...rest].slice(0, max).sort((a, b) => a.from - b.from);
}

/** 戻った時にいる所の種類（配達の草案 45 章）: 最後の枠でしていた事。food 店で食べていた、slack 自販機の前で休んでいた、ride 島を走っていた、work 配達の途中 */
export type OmakaseEnd = "food" | "slack" | "ride" | "work";

/** 最後の枠からいる所の種類と、候補から 1 つ選ぶための数（0 以上の整数。同じ結果なら同じ数）。枠が無ければ null */
export function omakaseEnd(r: OmakaseResult, seed: number): { kind: OmakaseEnd; pick: number } | null {
  const last = r.slots[r.slots.length - 1] as OmakaseSlot | undefined;
  if (!last) return null;
  const kind: OmakaseEnd = last === "e" ? "food" : last === "s" ? "slack" : last === "r" ? "ride" : "work";
  return { kind, pick: hash(seed, Math.floor(r.from / SLOT_MS) + r.slots.length, 0x3e0) >>> 0 };
}

/** 時間の帯（42.5）: 枠を size 個ずつまとめ、まとまりごとにいちばん多い種類（同じなら配達 → サイクリング → サボり）を返す */
export function omakaseBand(r: OmakaseResult, maxCells = 48): OmakaseSlot[] {
  const size = Math.max(1, Math.ceil(r.slots.length / maxCells));
  const out: OmakaseSlot[] = [];
  for (let i = 0; i < r.slots.length; i += size) {
    const c = { w: 0, r: 0, s: 0 };
    for (const x of r.slots.slice(i, i + size)) c[x === "e" ? "s" : (x as "w" | "r" | "s")]++;
    out.push(c.w >= c.r && c.w >= c.s ? "w" : c.r >= c.s ? "r" : "s");
  }
  return out;
}

/** 保存ごとの種（保存の鍵の文字列から。端末とサーバーで同じ物を使う） */
export { hashString as omakaseSeed } from "./world/hash.ts";
