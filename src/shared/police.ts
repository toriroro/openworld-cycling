// パトカーと信号無視（2026-12-03 のユーザーの指定）: 町を巡回するパトカーがいて、自分の車が赤信号で接続点へ入る所を
// パトカーに見られると、その場で反則金を払う。見られるのは、パトカーのいる 1 区画（前と後ろの接続点の間の道）の両端の
// 接続点だけ（小地図の赤い☆で避けられるように）。自転車は対象にしない。
// DOM に依存しない純粋な関数。分岐に関わる計算は加減乗除と比べるだけ（モック 4.2）。

import { CAR } from "./world/signal.ts";

/** パトカーの数値【初期値】（試して直す） */
export const POLICE = {
  /**
   * 島を巡回するパトカーの台数【初期値】（2026-12-04 のユーザーの指定で、範囲の中に保つ形から島の巡回に替えた。前は範囲の中に 2 台・軽量 1 台）。
   * 範囲の外でも道路をたどって走り、範囲に入った時だけ見える
   */
  fleet: 5,
  fleetLight: 3,
  /** 反則金 (円) */
  fine: 5000,
  /** パトカーがこの距離 (m) の中にいる間は、自動運転が信号を守る（2026-12-03 のユーザーの指定） */
  spotM: 200,
  /** 続けて取られない間 (s) */
  cooldownS: 60,
  /** 赤になってこの秒より後に入ったら信号無視（変わった瞬間は見逃す） */
  graceS: 1,
} as const;

/** 接続点へ入った時の灯（now）と graceS 秒前の灯（before）から、信号無視か。信号の無い所は null */
export const ranRed = (now: number | null, before: number | null) => now === CAR.red && before === CAR.red;

/** 道路の上の位置（道路・道のり） */
export interface RoadSpot {
  road: string;
  s: number;
}

/**
 * パトカーのいる区画の両端の接続点（道のり s の前と後ろでいちばん近い接続点）。
 * list はその道路の上の接続点（道のりの順。RoadNetwork.junctionsOn）
 */
export function blockEnds(s: number, list: readonly { junction: { id: string }; s: number }[]): string[] {
  let back: string | null = null;
  let front: string | null = null;
  for (const j of list) {
    if (j.s <= s) back = j.junction.id;
    else if (front === null) front = j.junction.id;
  }
  return [back, front].filter((x): x is string => x !== null);
}

/** 接続点 junction が、どれかのパトカーの区画の端か（そこへ赤で入ると見られる） */
export function policeSees(junction: string, police: readonly RoadSpot[], junctionsOn: (road: string) => readonly { junction: { id: string }; s: number }[]): boolean {
  for (const p of police) if (blockEnds(p.s, junctionsOn(p.road)).includes(junction)) return true;
  return false;
}
