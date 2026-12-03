// パトカーと信号無視（2026-12-03 のユーザーの指定）: 町を巡回するパトカーがいて、自分の車が赤信号で接続点へ入る所を
// 近くのパトカーに見られると、その場で反則金を払う。自転車は対象にしない。
// DOM に依存しない純粋な関数。分岐に関わる計算は加減乗除と比べるだけ（モック 4.2）。

import { CAR } from "./world/signal.ts";

/** パトカーの数値【初期値】（試して直す） */
export const POLICE = {
  /** 車を出す範囲（標準 500m・軽量 320m）の中に出しておく台数 */
  near: 2,
  nearLight: 1,
  /** 接続点からこの距離 (m) の中のパトカーに見られる */
  sight: 70,
  /** 反則金 (円) */
  fine: 5000,
  /** 続けて取られない間 (s) */
  cooldownS: 60,
  /** 赤になってこの秒より後に入ったら信号無視（変わった瞬間は見逃す） */
  graceS: 1,
} as const;

/** 接続点へ入った時の灯（now）と graceS 秒前の灯（before）から、信号無視か。信号の無い所は null */
export const ranRed = (now: number | null, before: number | null) => now === CAR.red && before === CAR.red;

/** (x, z) から sight の中にパトカーがいるか */
export function policeSees(x: number, z: number, cars: readonly { type: string; x: number; z: number }[], sight: number = POLICE.sight): boolean {
  for (const c of cars) if (c.type === "police" && (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z) <= sight * sight) return true;
  return false;
}
