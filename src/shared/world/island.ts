// 初期の島（島の草案）。1.0 の舞台。変換データは北海道の世界と同じ形（scripts/hokkaido/build.ts island）で、
// 読み込み・描画・交通・配達は北海道の世界の物をそのまま使う。ここには島だけの決め事を置く。
// DOM・Three.js に依存しない。

/** 変換データの範囲の名前（public/data/island/<これ>/。名所は public/data/island/landmarks-<これ>.json） */
export const ISLAND_AREA = "main";
/** 変換データの置き場 */
export const ISLAND_BASE = `/data/island/${ISLAND_AREA}/`;
/** 保存データの generator に入れる値。道路の識別子が変わる変換をしたら上げる */
export const ISLAND_GENERATOR = 2;
/** はじめからの起点（基準線の交わる所の少し東。北1条東1丁目の南の辺） */
export const ISLAND_ORIGIN = { x: 40, z: -8 } as const;

/** 配達の範囲（世界座標）。島の全体（島の草案 3 章。陸は東西 約 6.5km・南北 約 5km） */
export const ISLAND_DELIVERY_BOX = { x0: -3400, z0: -2700, x1: 3800, z1: 2500 } as const;
/** 配達の範囲へ移る時の行き先の丁目（札幌の大通西4丁目にあたる） */
export const ISLAND_HOME = "南1条東1丁目";
/** 範囲の外にいる時の案内に出す、範囲の説明 */
export const ISLAND_DELIVERY_TEXT = "はまなす島の全体";
/**
 * 長距離の便の行き先: 本土へのフェリー便（島の草案 7 章）【初期値】。乗り場は港の岸壁の道の、中央通の突き当たり。
 * 船の分は、札幌の便の行き先（隣の町まで 30〜60 分）と同じくらいの手間になるように足す
 */
export const ISLAND_FREIGHT = [
  { name: "本土・北の港（フェリー）", x: 0, z: 2200, extraKm: 25, extraMin: 50 },
  { name: "本土・南の港（フェリー）", x: 0, z: 2200, extraKm: 45, extraMin: 90 },
];
