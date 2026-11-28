// 初期の島（島の草案）。1.0 の舞台。変換データは北海道の世界と同じ形（scripts/hokkaido/build.ts island）で、
// 読み込み・描画・交通・配達は北海道の世界の物をそのまま使う。ここには島だけの決め事を置く。
// DOM・Three.js に依存しない。

/** 変換データの範囲の名前（public/data/island/<これ>/。名所は public/data/island/landmarks-<これ>.json） */
export const ISLAND_AREA = "main";
/** 変換データの置き場 */
export const ISLAND_BASE = `/data/island/${ISLAND_AREA}/`;
/** 保存データの generator に入れる値。道路の識別子が変わる変換をしたら上げる */
export const ISLAND_GENERATOR = 1;
/** はじめからの起点（基準線の交わる所の少し東。北1条東1丁目の南の辺） */
export const ISLAND_ORIGIN = { x: 40, z: -8 } as const;

/**
 * 配達の範囲（世界座標）。I-a 試作は中心の碁盤 1km 四方（いちばん外の道の中心線）。
 * 島の全体を作ったら広げる（島の草案 3 章: 配達できる所は約 4km 四方）
 */
export const ISLAND_DELIVERY_BOX = { x0: -500, z0: -500, x1: 500, z1: 500 } as const;
/** 配達の範囲へ移る時の行き先の丁目（札幌の大通西4丁目にあたる） */
export const ISLAND_HOME = "南1条東1丁目";
/** 範囲の外にいる時の案内に出す、範囲の説明 */
export const ISLAND_DELIVERY_TEXT = "島の中心の碁盤 約 1km 四方（北4条〜南4条、西4丁目〜東4丁目）";
