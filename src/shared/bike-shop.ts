// 自転車店で買う自転車と、手を入れる物（ヘルメット・ホイール）。自転車・車を店で買う草案（2026-12-04）の S1。
// 持っている物（ガレージ）・値段・走りへの効き・見た目の決め事を置く（お金の計算は src/shared の純粋な関数。配達の草案 7.1）。
// DOM・Three.js に依存しない。

import type { BikeFrame, HelmetShape, RimDepth } from "./outfit.ts";

/** 自転車の型。light は初めから持つ軽量のロード */
export type BikeId = "light" | "chromoly" | "aero" | "ebike";
export const BIKE_IDS: readonly BikeId[] = ["light", "chromoly", "aero", "ebike"];


export interface BikeModel {
  id: BikeId;
  name: string;
  nameEn: string;
  /** 値段 (円)。初めの自転車は 0 */
  price: number;
  frame: BikeFrame;
  /** 重さの差 (kg)。初めの自転車との差 */
  massAdd: number;
  /** 空気抵抗の面積 CdA (m²) */
  cda: number;
  /** 傷み（タイヤの空気・チェーン・ブレーキ）の速さの倍率 */
  wearMul: number;
  /** 電動のアシスト: この速さ (km/h) までは脚・体力の減りを drain 倍にする。無ければ null */
  assist: { kmh: number; drain: number } | null;
  /** 札に出す効きの短い説明 */
  note: string;
  noteEn: string;
}

/**
 * 自転車【初期値】（草案 2.1、2026-12-04 にユーザーが値段を決めた）。CdA 0.32 は今までの自転車（src/sim/bicycle.ts の DEFAULT_BIKE）。
 * 電動のアシストは、ゲームのペースの速さ（ゆっくり 30・ふつう 40 km/h）に合わせて 40 km/h まで（草案の 24 km/h では、どのペースでも効かない）
 */
export const BIKES: Record<BikeId, BikeModel> = {
  light: { id: "light", name: "軽量のロード", nameEn: "Lightweight road bike", price: 0, frame: "climb", massAdd: 0, cda: 0.32, wearMul: 1, assist: null, note: "初めの自転車", noteEn: "Your first bike" },
  chromoly: { id: "chromoly", name: "クロモリ", nameEn: "Chromoly", price: 100_000, frame: "steel", massAdd: 2, cda: 0.32, wearMul: 0.6, assist: null, note: "傷みにくい（0.6 倍）・2kg 重い", noteEn: "Wears 40% slower, 2 kg heavier" },
  aero: { id: "aero", name: "エアロ", nameEn: "Aero", price: 200_000, frame: "aero", massAdd: 0, cda: 0.3, wearMul: 1, assist: null, note: "空気抵抗が少ない（平地で約 1km/h 速い）", noteEn: "Less drag (about 1 km/h faster on the flat)" },
  ebike: { id: "ebike", name: "電動アシスト自転車", nameEn: "E-bike", price: 80_000, frame: "ebike", massAdd: 8, cda: 0.33, wearMul: 1, assist: { kmh: 40, drain: 0.6 }, note: "40km/h まで脚・体力の減り 0.6 倍・8kg 重い", noteEn: "Legs and energy drain x0.6 up to 40 km/h, 8 kg heavier" },
};

/** 手を入れる物 */
export type PartId = "aeroHelmet" | "aeroWheels" | "lightWheels";
export const PART_IDS: readonly PartId[] = ["aeroHelmet", "aeroWheels", "lightWheels"];
/** 付ける所（同じ所には 1 つだけ） */
export type PartSlot = "helmet" | "wheels";

export interface BikePart {
  id: PartId;
  name: string;
  nameEn: string;
  price: number;
  slot: PartSlot;
  /** CdA の差 (m²) */
  cdaAdd: number;
  /** 重さの差 (kg) */
  massAdd: number;
  note: string;
  noteEn: string;
}

/** 手を入れる物【初期値】（草案 2.2） */
export const PARTS: Record<PartId, BikePart> = {
  aeroHelmet: { id: "aeroHelmet", name: "エアロヘルメット", nameEn: "Aero helmet", price: 30_000, slot: "helmet", cdaAdd: -0.005, massAdd: 0, note: "空気抵抗が少し減る", noteEn: "Slightly less drag" },
  aeroWheels: { id: "aeroWheels", name: "エアロホイール", nameEn: "Aero wheels", price: 80_000, slot: "wheels", cdaAdd: -0.008, massAdd: 0, note: "空気抵抗が減る（深いリム）", noteEn: "Less drag (deep rims)" },
  lightWheels: { id: "lightWheels", name: "軽いホイール", nameEn: "Light wheels", price: 60_000, slot: "wheels", cdaAdd: 0, massAdd: -1, note: "1kg 軽い（上り・漕ぎ出し）", noteEn: "1 kg lighter (climbs, starts)" },
};

/** 持っている自転車と手を入れる物、乗っている自転車と付けている物 */
export interface BikeGarage {
  bikes: BikeId[];
  ride: BikeId;
  parts: PartId[];
  /** 付けている物（付ける所ごと。null は初めの物） */
  helmet: PartId | null;
  wheels: PartId | null;
}

export const FRESH_GARAGE: BikeGarage = { bikes: ["light"], ride: "light", parts: [], helmet: null, wheels: null };

/** 保存から読む（壊れた値・知らない物は捨てる。初めの自転車はいつも持っている） */
export function garageFromJSON(x: unknown): BikeGarage {
  const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
  const bikes = new Set<BikeId>(["light"]);
  if (Array.isArray(r.bikes)) for (const b of r.bikes) if (BIKE_IDS.includes(b as BikeId)) bikes.add(b as BikeId);
  const parts = new Set<PartId>();
  if (Array.isArray(r.parts)) for (const p of r.parts) if (PART_IDS.includes(p as PartId)) parts.add(p as PartId);
  const ride = BIKE_IDS.includes(r.ride as BikeId) && bikes.has(r.ride as BikeId) ? (r.ride as BikeId) : "light";
  const worn = (v: unknown, slot: PartSlot): PartId | null => (PART_IDS.includes(v as PartId) && parts.has(v as PartId) && PARTS[v as PartId].slot === slot ? (v as PartId) : null);
  return { bikes: BIKE_IDS.filter((b) => bikes.has(b)), ride, parts: PART_IDS.filter((p) => parts.has(p)), helmet: worn(r.helmet, "helmet"), wheels: worn(r.wheels, "wheels") };
}

/** 走りへの効き: 重さの差 (kg)、CdA、傷みの倍率、電動のアシスト */
export function bikeSpec(g: BikeGarage): { massAdd: number; cda: number; wearMul: number; assist: BikeModel["assist"] } {
  const b = BIKES[g.ride];
  let massAdd = b.massAdd;
  let cda = b.cda;
  for (const id of [g.helmet, g.wheels]) {
    if (!id) continue;
    massAdd += PARTS[id].massAdd;
    cda += PARTS[id].cdaAdd;
  }
  return { massAdd, cda: Math.round(cda * 10000) / 10000, wearMul: b.wearMul, assist: b.assist };
}

/** 電動のアシスト: 速さ (m/s) で、脚・体力に数える出力の倍率 */
export function assistDrain(g: BikeGarage, speed: number): number {
  const a = BIKES[g.ride].assist;
  return a && speed * 3.6 <= a.kmh ? a.drain : 1;
}

/** 自転車を買えるか。買えなければ理由 */
export function buyBikeBlock(g: BikeGarage, id: BikeId, money: number): string | null {
  if (g.bikes.includes(id)) return "持っている";
  if (money < BIKES[id].price) return "所持金が足りない";
  return null;
}

/** 自転車を買って乗る（買えなければそのまま） */
export function buyBike(g: BikeGarage, id: BikeId, money: number): { garage: BikeGarage; paid: number } {
  if (buyBikeBlock(g, id, money)) return { garage: g, paid: 0 };
  return { garage: { ...g, bikes: BIKE_IDS.filter((b) => b === id || g.bikes.includes(b)), ride: id }, paid: BIKES[id].price };
}

/** 持っている自転車に乗り換える */
export function rideBike(g: BikeGarage, id: BikeId): BikeGarage {
  return g.bikes.includes(id) ? { ...g, ride: id } : g;
}

/** 手を入れる物を買えるか。買えなければ理由 */
export function buyPartBlock(g: BikeGarage, id: PartId, money: number): string | null {
  if (g.parts.includes(id)) return "持っている";
  if (money < PARTS[id].price) return "所持金が足りない";
  return null;
}

/** 手を入れる物を買って付ける（同じ所の物は外す） */
export function buyPart(g: BikeGarage, id: PartId, money: number): { garage: BikeGarage; paid: number } {
  if (buyPartBlock(g, id, money)) return { garage: g, paid: 0 };
  const parts = PART_IDS.filter((p) => p === id || g.parts.includes(p));
  return { garage: { ...g, parts, [PARTS[id].slot]: id }, paid: PARTS[id].price };
}

/** 持っている物を付ける・外す（付けていれば外して初めの物に戻す） */
export function togglePart(g: BikeGarage, id: PartId): BikeGarage {
  if (!g.parts.includes(id)) return g;
  const slot = PARTS[id].slot;
  return { ...g, [slot]: g[slot] === id ? null : id };
}

/** 見た目: フレームの形、リムの高さ、ヘルメットの形（配達では装いの代わりにこれで描く） */
export function garageLook(g: BikeGarage): { frame: BikeFrame; wheels: RimDepth; helmet: HelmetShape } {
  return {
    frame: BIKES[g.ride].frame,
    wheels: g.wheels === "aeroWheels" ? "deep" : g.wheels === "lightWheels" ? "low" : "mid",
    helmet: g.helmet === "aeroHelmet" ? "aero" : "road",
  };
}
