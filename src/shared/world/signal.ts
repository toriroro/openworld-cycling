// 信号の色（都市と交通の草案 6.4）。世界共通の時刻（秒）と、変換で決めた接続点の番号・腕の向きの組から決める。
// 誰の画面でも同じ色になる（保存はしない）。DOM・Three.js に依存しない。剰余と比べるだけで決める（モック仕様 4.2）。
//
// 1 周 SIGNAL_CYCLE 秒【初期値】。向きの組 0 と 1 が交互に青になり、間に黄と全赤を挟む:
//   組 0: 青 [0, 31) 黄 [31, 34) 赤 [34, 70)
//   組 1: 赤 [0, 35) 青 [35, 66) 黄 [66, 69) 赤 [69, 70)
// 歩行者の灯は、その腕を横切る人（もう一方の組と同じ向きに歩く）のため。もう一方の組の青の終わり 6 秒は青の点滅。

/** 1 周の秒【初期値】（草案 6.4 の 60〜90 秒の中） */
export const SIGNAL_CYCLE = 70;
const GREEN = 31;
const YELLOW = 3;
/** 組 1 の始まり（組 0 の黄の後に全赤 1 秒） */
const SECOND = 35;
/** 歩行者の青の点滅の長さ（秒）【初期値】 */
const PED_FLASH = 6;

export const CAR = { green: 0, yellow: 1, red: 2 } as const;
export const PED = { green: 0, off: 1, red: 2 } as const;

/** 変換が標識の値に入れる番号: 接続点の種（0〜999）と向きの組（0・1） */
export function signalCode(seed: number, axis: 0 | 1): number {
  return (Math.floor(seed) % 1000) * 2 + axis;
}

/** 周の中の位置（秒、0 以上 SIGNAL_CYCLE 未満） */
function phaseOf(t: number, code: number): number {
  const seed = Math.floor(code / 2);
  const u = (t + (seed % SIGNAL_CYCLE)) % SIGNAL_CYCLE;
  return u < 0 ? u + SIGNAL_CYCLE : u;
}

/** 組 axis が周の位置 u で青・黄・赤のどれか */
function carAt(u: number, axis: number): number {
  const start = axis === 0 ? 0 : SECOND;
  const d = u - start;
  if (d >= 0 && d < GREEN) return CAR.green;
  if (d >= GREEN && d < GREEN + YELLOW) return CAR.yellow;
  return CAR.red;
}

/** 車の灯（CAR の値）。code は signalCode の値、t は世界共通の時刻（秒） */
export function carLight(t: number, code: number): number {
  return carAt(phaseOf(t, code), code % 2);
}

/** 歩行者の灯（PED の値）。code の腕を横切って渡る人の灯（もう一方の組と同じ向きに歩く） */
export function pedLight(t: number, code: number): number {
  const u = phaseOf(t, code);
  const other = code % 2 === 0 ? 1 : 0;
  const start = other === 0 ? 0 : SECOND;
  const d = u - start;
  if (d >= 0 && d < GREEN - PED_FLASH) return PED.green;
  if (d >= GREEN - PED_FLASH && d < GREEN) return Math.floor(d * 2) % 2 === 0 ? PED.green : PED.off;
  return PED.red;
}
