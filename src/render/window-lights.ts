// 夜の窓の明かり（2026-12-03 のユーザーの指定）: 夜は建物の窓から明かりが漏れる。深夜 0 時を回ると家の明かりが少しずつ消え、
// 3 時には真っ暗。明け方は早起きの家から少し点く。暗さ（daylight）で強さを決め、昼は光らせない。
// 窓ごとの乱数（buildings.ts の aLit）がこの割合より小さい窓だけ点くので、割合を下げると窓が 1 つずつ消える。

/** 時刻ごとの点いている窓の割合【初期値】 */
export const WINDOW_LIGHTS = {
  /** 夕方から 0 時まで */
  evening: 0.6,
  /** 0 時から減らし始めて、off の時に 0 */
  off: 3,
  /** 明け方に点き始める時刻と、その後の割合 */
  wake: 5,
  morning: 0.3,
  /** 光の強さ（真っ暗な時） */
  strength: 0.6,
} as const;

/** 時刻 hour（0〜24）の、点いている窓の割合（0〜1） */
export function windowShare(hour: number): number {
  const W = WINDOW_LIGHTS;
  if (hour < W.off) return W.evening * (1 - hour / W.off);
  if (hour < W.wake) return 0;
  if (hour < W.wake + 1) return W.morning * (hour - W.wake);
  if (hour < 12) return W.morning;
  if (hour < 17) return W.morning + ((W.evening - W.morning) * (hour - 12)) / 5;
  return W.evening;
}

/** 点いている割合と光の強さ。daylight は Environment の昼の明るさ（1 が昼、0 が夜） */
export function windowLights(hour: number, daylight: number): { share: number; strength: number } {
  const dark = Math.min(1, Math.max(0, (0.6 - daylight) / 0.45));
  return { share: windowShare(hour), strength: WINDOW_LIGHTS.strength * dark };
}
