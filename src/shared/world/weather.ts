// 世界の時計と天候（概要仕様 3.7）。時刻は世界共通、天候は場所と時刻から決まり、同じ場所・同じ時刻なら誰でも同じになる。
// 端末間で一致させるため、加減乗除と floor とハッシュだけで計算する（モック仕様 4.2。sin・cos・exp・pow を通さない）。
// 入力の時刻は Unix 時刻のミリ秒。モックでは端末の時計を使う（サーバーができたらサーバーの時刻に合わせる）。

import { hashUnit } from "./hash.ts";

const REAL_DAY_MS = 24 * 3600 * 1000;
/** 世界の時計の速さ: 現実の 1 日 = 世界の 1 週間（7 倍。配達の草案 17 章、2026-11-24 ユーザーの決定） */
export const GAME_SPEED = 7;
/** 世界の 1 日の長さ（実時間のミリ秒）= 約 3 時間 25 分 43 秒 */
export const DAY_MS = REAL_DAY_MS / GAME_SPEED;
/** 世界の 1 か月 = 4 週 = 28 日（現実の 4 日）。廃業の基準などの期間に使う（配達の草案 17 章） */
export const MONTH_DAYS = 28;
/** 日本時間の 0 時に世界の週が始まる（月曜 0 時）ようにずらす量 (ms) */
const JST_MS = 9 * 3600 * 1000;
export const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"] as const;

/** 世界の時計のミリ秒（Unix 時刻のミリ秒から。整数の掛け算と足し算だけなので端末で一致する） */
export function worldMs(ms: number): number {
  return (ms + JST_MS) * GAME_SPEED;
}

/**
 * 深夜 3〜6 時は、ほかの時間の 3 倍の速さで流れる（2026-12-03 のユーザーの指定）。
 * 1 日の長さと日の区切り（worldDay・dayStartMs）は変えず、1 日の中の時刻の割り振りだけを変える:
 * ほかの 21 時間は k = 11/12 の速さ、3〜6 時は 3k。21 / k + 3 / (3k) = 24 になる
 */
export const FAST_NIGHT = { from: 3, to: 6, rate: 3 } as const;
/** 時の割り振りを変える前の時刻（0〜24。実時間に比例する）から、世界の時刻へ */
export function hourOfLinear(l: number): number {
  const k = 11 / 12;
  const a = FAST_NIGHT.from / k; // 3 時になる所 = 36/11
  const b = a + (FAST_NIGHT.to - FAST_NIGHT.from) / (FAST_NIGHT.rate * k); // 6 時になる所 = 48/11
  if (l < a) return k * l;
  if (l < b) return FAST_NIGHT.from + FAST_NIGHT.rate * k * (l - a);
  return Math.min(FAST_NIGHT.to + k * (l - b), 24 - 1e-9);
}

/** 世界の時刻（時、0 以上 24 未満）。3〜6 時は速く流れる（hourOfLinear） */
export function worldHour(ms: number): number {
  const g = worldMs(ms);
  const r = g - Math.floor(g / REAL_DAY_MS) * REAL_DAY_MS;
  return hourOfLinear(r / 3600000);
}

/** 世界の日の通し番号（7 で割り切れる日が月曜）と曜日 */
export function worldDay(ms: number): { day: number; weekday: (typeof WEEKDAYS)[number] } {
  const day = Math.floor(worldMs(ms) / REAL_DAY_MS);
  return { day, weekday: WEEKDAYS[day - Math.floor(day / 7) * 7] };
}

/** 世界の日 day が始まる Unix 時刻のミリ秒（worldDay の逆。その日に入る最初の整数のミリ秒） */
export function dayStartMs(day: number): number {
  return Math.ceil((day * REAL_DAY_MS) / GAME_SPEED) - JST_MS;
}

/** 世界の 1 年 = 12 か月（現実の 48 日）。雨か雪かを決める季節に使う（2026-11-30 ユーザーの決定） */
export const YEAR_MONTHS = 12;
/** 雪の降る月（1 始まり）: 12〜3 月。ほかの月は雨 */
export const SNOW_MONTHS: readonly number[] = [12, 1, 2, 3];

/** 世界の月（1〜12）。世界の日を 28 日ずつ区切る */
export function worldMonth(ms: number): number {
  const m = Math.floor(worldDay(ms).day / MONTH_DAYS);
  return m - Math.floor(m / YEAR_MONTHS) * YEAR_MONTHS + 1;
}

/** 雪の季節か */
export function snowSeason(ms: number): boolean {
  return SNOW_MONTHS.includes(worldMonth(ms));
}

export type WeatherKind = "clear" | "cloudy" | "fog" | "rain" | "snow";

export const WEATHER_LABELS: Record<WeatherKind, string> = { clear: "晴れ", cloudy: "曇り", fog: "霧", rain: "雨", snow: "雪" };

export interface Weather {
  kind: WeatherKind;
  /** 雲の量 0〜1（描画に使う連続値） */
  cloud: number;
  /** 霧の濃さ 0〜1（描画に使う連続値） */
  fog: number;
  /** 降る量 0〜1（雨か雪かは kind。描画に使う連続値） */
  precip: number;
}

/** 決めた天候にする時の値（眺める乗り方などで画面だけ固定する時） */
export const FIXED_WEATHER: Record<WeatherKind, Weather> = {
  clear: { kind: "clear", cloud: 0.3, fog: 0, precip: 0 },
  cloudy: { kind: "cloudy", cloud: 0.92, fog: 0, precip: 0 },
  fog: { kind: "fog", cloud: 0.7, fog: 0.85, precip: 0 },
  rain: { kind: "rain", cloud: 0.95, fog: 0.15, precip: 0.8 },
  snow: { kind: "snow", cloud: 0.9, fog: 0.2, precip: 0.7 },
};

/** 曇り・霧・雨（雪）に分ける境目 */
export const CLOUDY_AT = 0.6;
export const FOG_AT = 0.5;
export const PRECIP_AT = 0.25;

// 雲: 24km の模様が東へ 5m/s で流れ、90 分で形を変える
const CLOUD_SCALE = 24000;
const CLOUD_PERIOD = 90 * 60 * 1000;
const WIND_X = 5 / 1000; // m/ms
const WIND_Z = 1.5 / 1000;
// 霧: 12km の模様、60 分で形を変える。朝に出やすい
const FOG_SCALE = 12000;
const FOG_PERIOD = 60 * 60 * 1000;

// 雨・雪: 16km の模様、75 分で形を変える。時間の 1 割ほど降る（2026-11-30 ユーザーの決定）
const PRECIP_SCALE = 16000;
const PRECIP_PERIOD = 75 * 60 * 1000;
/** 降り始める模様の値。PRECIP_AT を越える割合が 1 割ほどになるように合わせた（tests/weather.test.ts） */
const PRECIP_FROM = 0.33;

const SEED_CLOUD = 0x5eed01;
const SEED_FOG = 0x5eed02;
const SEED_PRECIP = 0x5eed03;

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** 3 次元の値ノイズ。-1〜1 */
function valueNoise3(seed: number, x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const u = fade(x - ix);
  const v = fade(y - iy);
  const w = fade(z - iz);
  const c = (a: number, b: number, d: number) => hashUnit(seed, ix + a, iy + b, iz + d);
  const x00 = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * u;
  const x10 = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * u;
  const x01 = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * u;
  const x11 = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return (y0 + (y1 - y0) * w) * 2 - 1;
}

/** 2 段の重ね合わせ。-1〜1 */
function field(seed: number, x: number, z: number, t: number): number {
  return (valueNoise3(seed, x, z, t) * 2 + valueNoise3(seed + 77, x * 2.03 + 5.1, z * 2.03 - 3.7, t * 1.7 + 0.37)) / 3;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 霧の出やすさ（時刻）: 深夜から朝 8 時までが 1、昼は 0、夕方から少しずつ上がる */
export function fogHourFactor(hour: number): number {
  if (hour < 8) return 1;
  if (hour < 11) return 1 - (hour - 8) / 3;
  if (hour < 18) return 0;
  return ((hour - 18) / 6) * 0.6;
}

/** 世界座標 (x, z) の、時刻 ms の天候 */
export function weatherAt(x: number, z: number, ms: number): Weather {
  const cx = (x - WIND_X * ms) / CLOUD_SCALE;
  const cz = (z - WIND_Z * ms) / CLOUD_SCALE;
  const px = (x - WIND_X * 0.8 * ms) / PRECIP_SCALE;
  const pz = (z - WIND_Z * 0.8 * ms) / PRECIP_SCALE;
  const pot = field(SEED_PRECIP, px, pz, ms / PRECIP_PERIOD) - PRECIP_FROM;
  const precip = clamp01(pot * 4);
  // 降る所は雲が厚い（降り始める少し前から雲を厚くしていく。急に変わらないように）
  const thick = 0.7 * clamp01((pot + 0.8) / 0.8) + 0.3 * precip;
  const cloud = Math.max(clamp01(0.5 + 1.15 * field(SEED_CLOUD, cx, cz, ms / CLOUD_PERIOD)), thick);
  const fx = (x - WIND_X * 0.4 * ms) / FOG_SCALE;
  const fz = (z - WIND_Z * 0.4 * ms) / FOG_SCALE;
  const fogPot = field(SEED_FOG, fx, fz, ms / FOG_PERIOD);
  // 雲が多いほど、朝ほど霧が出やすい
  const fog = clamp01((fogPot + 0.35 * fogHourFactor(worldHour(ms)) + 0.15 * cloud - 0.45) * 3);
  const kind: WeatherKind = precip >= PRECIP_AT ? (snowSeason(ms) ? "snow" : "rain") : fog >= FOG_AT ? "fog" : cloud >= CLOUDY_AT ? "cloudy" : "clear";
  return { kind, cloud, fog, precip };
}
