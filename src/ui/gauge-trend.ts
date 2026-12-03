// 走りの要点の棒（脚・体力・燃料）の増減と、札に出す短い字（配達の草案 44 章）。
// 棒の値の変わり方を画面の側でならして求める（sim には触れない）。DOM に依存しない。

import { L } from "../shared/i18n.ts";

/** これより小さい変わり方（1 秒あたりの割合）は「変わらない」とする。体力は「ゆっくり」で約 1e-4/s 減る */
const STILL = 2e-5;
/** 1 回の間（約 0.25 秒）にこれより大きく変わったら、食べた・当たったなどの一度きりの変化として、ならしを始め直す */
const JUMP = 0.02;
/** ならす時間 (s) */
const SMOOTH_S = 2;
/** 測る間 (s) */
const SAMPLE_S = 0.25;

export class GaugeTrend {
  private v = NaN;
  private t = 0;
  /** 1 秒あたりの変わり方（割合） */
  rate = 0;
  /** ならしを始め直した後、まだ 1 回も測っていない（最初の 1 回はそのまま使う。0 からならすと残りが長く出る） */
  private fresh = true;

  /** 値 v（0〜1）を時刻 t（秒）で入れる */
  push(v: number, t: number) {
    if (Number.isNaN(this.v) || t < this.t) {
      this.v = v;
      this.t = t;
      this.rate = 0;
      this.fresh = true;
      return;
    }
    const dt = t - this.t;
    if (dt < SAMPLE_S) return;
    const dv = v - this.v;
    this.v = v;
    this.t = t;
    // 長く止まっていた（一時停止・タブを隠した）後や、一度きりの変化は、ならしを始め直す
    if (dt > 2 || Math.abs(dv) > JUMP) {
      this.rate = 0;
      this.fresh = true;
      return;
    }
    if (this.fresh) {
      this.rate = dv / dt;
      this.fresh = false;
      return;
    }
    this.rate += (dv / dt - this.rate) * Math.min(1, dt / SMOOTH_S);
  }

  reset() {
    this.v = NaN;
    this.rate = 0;
    this.fresh = true;
  }
}

export type GaugeTone = "down" | "up" | "out" | "";

/**
 * 減り・戻りの激しさ（1〜3）を決める境。満タンから空まで（空から満タンまで）にかかる秒がこれより短ければ一段上。
 * 脚: 全力で約 125 秒・急ぐで約 500 秒に減る。止まると約 150 秒・ゆっくりで約 375 秒・ふつうで約 1000 秒で戻る。
 * 体力: 全力で約 60 分・急ぐで約 85 分・ふつうで約 118 分で減る
 */
const LEVEL_S = {
  legs: { down: [200, 700], up: [200, 500] },
  energy: { down: [4500, 6500], up: [4500, 6500] },
} as const;

/** 変わり方 rate（1 秒あたりの割合）の激しさ 1〜3 */
export function trendLevel(kind: "legs" | "energy", rate: number): 1 | 2 | 3 {
  const full = 1 / Math.abs(rate);
  const [a, b] = LEVEL_S[kind][rate < 0 ? "down" : "up"];
  return full < a ? 3 : full < b ? 2 : 1;
}

/**
 * 棒の右に出す字。kind: legs（脚）・energy（体力）・plain（燃料など。割合だけ）。
 * 脚・体力は、減っている時は ▼、戻っている時は ▲ だけを出し、激しさ（level 1〜3）は色の濃さで見せる（配達の草案 44.6）。
 * out は尽きて遅くなっている間（脚は 20% に戻るまで、体力は 0 の間）
 */
export function gaugeText(kind: "legs" | "energy" | "plain", v: number, rate: number, out: boolean): { text: string; tone: GaugeTone; level: number } {
  const pct = Math.max(0, Math.min(100, Math.round(v * 100)));
  if (kind === "plain") return { text: `${pct}%`, tone: "", level: 0 };
  if (out && kind === "legs") return { text: L("尽きた 20%まで遅い", "Spent: slow to 20%"), tone: "out", level: 0 };
  if (out && kind === "energy") return { text: L("尽きた 食事をとると戻る", "Empty: eat to refill"), tone: "out", level: 0 };
  if (rate < -STILL && v > 0) return { text: "▼", tone: "down", level: trendLevel(kind, rate) };
  if (rate > STILL && pct < 100) return { text: "▲", tone: "up", level: trendLevel(kind, rate) };
  return { text: "", tone: "", level: 0 };
}
