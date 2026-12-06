// 画質の段（2026-12-06 のユーザーの指定: 今の標準を「中」として、高・中・軽・省エネの 4 段。設定のつまみで選ぶ）。
// 前は 標準/軽量 の 2 段（概要仕様 7 章）。保存の値は前と同じ "standard"（中）・"light"（軽）を使い、"high"・"eco" を足した。
// - lite: 今の軽量の作り（影なし・草木の上限を下げる・空の雲を粗く・名所を簡略に・自転車とライダーを簡略版に）
// - reach: 見える距離の倍率。lite の時は軽量の距離に、そうでなければ標準の距離に掛ける
// DOM に依存しない（tests/quality.test.ts）。

import { POLICE } from "../shared/police.ts";
import { TRAFFIC_LIGHT, TRAFFIC_STANDARD, type TrafficOptions } from "../sim/traffic/traffic.ts";
import type { TerrainRanges } from "./terrain-streamer.ts";

export type Quality = "high" | "standard" | "light" | "eco";

/** つまみの左（軽い）から右（細かい）へ */
export const QUALITIES: readonly Quality[] = ["eco", "light", "standard", "high"];

export const QUALITY_LABEL: Record<Quality, { ja: string; en: string }> = {
  eco: { ja: "省エネ", en: "Eco" },
  light: { ja: "軽", en: "Low" },
  standard: { ja: "中", en: "Medium" },
  high: { ja: "高", en: "High" },
};

export const isQuality = (v: unknown): v is Quality => typeof v === "string" && (QUALITIES as readonly string[]).includes(v);

export interface QualityProfile {
  /** 軽量の作り（影なし・細部を省く） */
  lite: boolean;
  /** 見える距離の倍率（lite なら軽量の距離に、そうでなければ標準の距離に掛ける） */
  reach: number;
  /** 描画の画素の倍率の上限（端末の devicePixelRatio をここで止める）と、そこに掛ける倍率 */
  pixelCap: number;
  pixelScale: number;
  /** 太陽の影の解像度（lite の時は影を描かない） */
  shadowMap: number;
  /** 地形の草の密度 */
  vegDensity: number;
  /** 低木・岩・草・牧草・作物の数の上限の倍率 */
  vegCount: number;
  /** 交通の範囲と台数、パトカーの台数 */
  traffic: TrafficOptions;
  police: number;
  /** 描く回数の上限（fps。null = 端末のまま） */
  maxFps: number | null;
}

export const QUALITY_PROFILES: Record<Quality, QualityProfile> = {
  high: {
    lite: false,
    reach: 1.35,
    pixelCap: 3,
    pixelScale: 1,
    shadowMap: 4096,
    vegDensity: 1.3,
    vegCount: 1.5,
    traffic: { radius: 600, max: 200 },
    police: POLICE.fleet + 1,
    maxFps: null,
  },
  standard: {
    lite: false,
    reach: 1,
    pixelCap: 2,
    pixelScale: 1,
    shadowMap: 2048,
    vegDensity: 1,
    vegCount: 1,
    traffic: TRAFFIC_STANDARD,
    police: POLICE.fleet,
    maxFps: null,
  },
  light: {
    lite: true,
    reach: 1,
    pixelCap: 1.5,
    pixelScale: 0.75,
    shadowMap: 0,
    vegDensity: 0.5,
    vegCount: 1,
    traffic: TRAFFIC_LIGHT,
    police: POLICE.fleetLight,
    maxFps: null,
  },
  // 2026-12-06 の iPhone での確かめ（ユーザー「省エネはガビガビすぎる。画質を少し戻して描画距離を短く」）:
  // 画素の倍率を 0.8 → 1.0（iPhone。軽は 1.125）に戻し、見える距離を 0.7 → 0.6 倍に縮めた
  eco: {
    lite: true,
    reach: 0.6,
    pixelCap: 1.5,
    pixelScale: 2 / 3,
    shadowMap: 0,
    vegDensity: 0.3,
    vegCount: 0.6,
    traffic: { radius: 260, max: 30 },
    police: Math.max(1, POLICE.fleetLight - 1),
    maxFps: 30,
  },
};

export const qualityProfile = (q: Quality): QualityProfile => QUALITY_PROFILES[q];

/** 描画の画素の倍率 */
export function pixelRatioFor(q: Quality, dpr: number): number {
  const p = QUALITY_PROFILES[q];
  return Math.min(dpr || 1, p.pixelCap) * p.pixelScale;
}

/** 地形の距離（標準・軽量の距離に reach を掛ける。縮める時も足もとの細かい地面の範囲 splitMid はそのまま） */
export function terrainRangesFor(q: Quality, standard: TerrainRanges, light: TerrainRanges): TerrainRanges {
  const p = QUALITY_PROFILES[q];
  const base = p.lite ? light : standard;
  if (p.reach === 1) return base;
  const out = { ...base };
  for (const k of Object.keys(out) as (keyof TerrainRanges)[]) if (!(k === "splitMid" && p.reach < 1)) out[k] = Math.round(base[k] * p.reach);
  return out;
}

/** 前の保存の値と URL の値を読む（無い・知らない値は null） */
export function parseQuality(v: unknown): Quality | null {
  return isQuality(v) ? v : null;
}
