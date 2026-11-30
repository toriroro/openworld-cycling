// 初期の島（島の草案）。1.0 の舞台。変換データは北海道の世界と同じ形（scripts/hokkaido/build.ts island）で、
// 読み込み・描画・交通・配達は北海道の世界の物をそのまま使う。ここには島だけの決め事を置く。
// DOM・Three.js に依存しない。

/** 変換データの範囲の名前（public/data/island/<これ>/。名所は public/data/island/landmarks-<これ>.json） */
export const ISLAND_AREA = "main";
/** 変換データの置き場 */
export const ISLAND_BASE = `/data/island/${ISLAND_AREA}/`;
/** 保存データの generator に入れる値。道路の識別子が変わる変換をしたら上げる */
export const ISLAND_GENERATOR = 3;
/** はじめからの起点（基準線の交わる所の少し東。北1条東1丁目の南の辺） */
export const ISLAND_ORIGIN = { x: 40, z: -8 } as const;

/** 配達の範囲（世界座標）。島の全体（島の草案 3 章。陸は東西 約 4.1km・南北 約 3.5km。15.20・15.21・15.23 で縮めた）。なぎさ町の海沿いの丁目が縁から 150m より内に入るように（15.17） */
export const ISLAND_DELIVERY_BOX = { x0: -2350, z0: -2050, x1: 2450, z1: 2050 } as const;
/**
 * 東の工業地帯（島の草案 15.23・15.24）: 碁盤の東の端のまとめた区画（東9・10丁目。scripts/island/town.ts の INDUSTRY_I0）と、
 * 碁盤の外の東町（scripts/island/outskirts.ts の townOf。x 1,250〜1,620m）。この中の「strip」型の建物は工場・倉庫。
 * 店の仕入れの注文（業態の草案 16 章）の受け取りに使う
 */
export const ISLAND_INDUSTRY = { x0: 1000, z0: -2050, x1: 1620, z1: 2050 } as const;
/** 配達の範囲へ移る時の行き先の丁目（札幌の大通西4丁目にあたる） */
export const ISLAND_HOME = "南1条東1丁目";
/** 範囲の外にいる時の案内に出す、範囲の説明 */
export const ISLAND_DELIVERY_TEXT = "はまなす島の全体";
/**
 * 長距離の便の行き先: 本土へのフェリー便（島の草案 7 章）【初期値】。乗り場は港の岸壁の道の、中央通の突き当たり。
 * 船の分は、札幌の便の行き先（隣の町まで 30〜60 分）と同じくらいの手間になるように足す
 */
export const ISLAND_FREIGHT = [
  { name: "本土・北の港（フェリー）", x: 0, z: 1540, extraKm: 25, extraMin: 50 },
  { name: "本土・南の港（フェリー）", x: 0, z: 1540, extraKm: 45, extraMin: 90 },
];

/**
 * 歩く人の多さの島だけの倍率（ユーザーの指定 2026-11-29: 郊外は少なく、中心部に集める）【初期値】。
 * 町の込み具合の倍率（src/sim/pedestrians.ts の crowdFactor）に掛ける。中心からの離れ方は東西・南北の大きい方（碁盤の形に合わせる）。
 * 役場と商店街の辺り（中心から 400m）で 1.5、碁盤の縁（1,250m）で 0.6、碁盤の外（1,450m から）で 0.35。
 * 分岐に関わらない見た目の値だが、三角関数などは使わない
 */
export function islandCrowd(x: number, z: number): number {
  const d = Math.max(Math.abs(x - ISLAND_CENTER.x), Math.abs(z - ISLAND_CENTER.z));
  if (d <= 400) return 1.5;
  if (d <= 1250) return 1.5 - (0.9 * (d - 400)) / 850;
  if (d <= 1450) return 0.6 - (0.25 * (d - 1250)) / 200;
  return 0.35;
}

/** 碁盤の中心（中央通と本町通の交わる所） */
const ISLAND_CENTER = { x: 0, z: 0 } as const;

/** 浜の小物（島の草案 15.12）: 海の家とボート。名所ではない（立ち寄り・実績・地区に数えない）。DOM・Three.js に依存しない */
export interface IslandProp {
  kind: "beachhut" | "boat";
  x: number;
  /** 置く地面の高さ（生成の標高） */
  y: number;
  z: number;
  /** 正面（海の家）・舳先（ボート）の向き。水平の単位ベクトル */
  fx: number;
  fz: number;
  /** 見た目の種 */
  seed: number;
}

export interface IslandPropFile {
  version: 1;
  props: IslandProp[];
}

/** 浜の小物の置き場（変換データの範囲の隣。public/data/island/props-<範囲>.json） */
export const islandPropsUrl = (base: string) => `${base}../props-${ISLAND_AREA}.json`;
