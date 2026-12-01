// 走りの要点の棒（脚・体力・燃料）の増減と、札に出す短い字（配達の草案 44 章）。
// 棒の値の変わり方を画面の側でならして求める（sim には触れない）。DOM に依存しない。

import { L } from "../shared/i18n.ts";
import { PACE_SHARE } from "../shared/stamina.ts";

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

/** 残りの時間の字。1 分未満は秒、それより上は分（あと 118分 のように、分だけで比べやすくする） */
export function fmtLeft(s: number): string {
  if (s < 60) return L(`${Math.max(1, Math.ceil(s))}秒`, `${Math.max(1, Math.ceil(s))} s`);
  return L(`${Math.ceil(s / 60)}分`, `${Math.ceil(s / 60)} min`);
}

/**
 * 棒の右に出す字。kind: legs（脚）・energy（体力）・plain（燃料など。尽きた時の字を出さない）。
 * out は尽きて遅くなっている間（脚は 20% に戻るまで、体力は 0 の間）
 */
export function gaugeText(kind: "legs" | "energy" | "plain", v: number, rate: number, out: boolean): { text: string; tone: GaugeTone } {
  const pct = Math.max(0, Math.min(100, Math.round(v * 100)));
  if (out && kind === "legs") return { text: L("尽きた 20%まで遅い", "Spent: slow to 20%"), tone: "out" };
  if (out && kind === "energy") return { text: L("尽きた 食べると戻る", "Empty: eat to refill"), tone: "out" };
  if (rate < -STILL && v > 0) {
    const left = v / -rate;
    // 10 時間より長く持つ時は残りを出さない
    if (left < 36000) return { text: L(`▼ あと ${fmtLeft(left)}`, `▼ ${fmtLeft(left)} left`), tone: "down" };
    return { text: `▼ ${pct}%`, tone: "down" };
  }
  if (rate > STILL && pct < 100) return { text: L("▲ 戻る", "▲ refilling"), tone: "up" };
  return { text: `${pct}%`, tone: "" };
}

/** ペースの脚への効き目: up は戻る、down は減る、down2 は早く減る。legsMul は脚に数える倍率（雪の路面） */
export function paceLegsMark(pace: number, legsMul = 1): "up" | "down" | "down2" {
  const share = (PACE_SHARE[pace] ?? 0) * legsMul;
  if (share > 1.3) return "down2";
  if (share > 1) return "down";
  return "up";
}
