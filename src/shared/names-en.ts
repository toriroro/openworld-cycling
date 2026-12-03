// 英語版の名前の表（英語の名前の草案 docs/history/specs/2026-11-30-english-names-draft.md。2026-11-30 のユーザーの決定で「意味を訳す」形）。
// 保存データ・サーバーには日本語の名前（今の識別子）のまま持ち、画面に出す時だけここで英語にする。遊んでいる最中に機械翻訳はかけない。
// DOM・Three.js に依存しない。

import type { SHOP_SIGNS } from "./work-places.ts";

/**
 * 業者の名前。出前アプリ（src/shared/economy.ts の COMPANY_NAMES。後ろの語: デリ Deli・出前 Delivery）と、
 * 前の業者の名前（2026-12-03 まで。保存に残る。後ろの語: 配送 Delivery・便 Courier・急便 Express・運輸 Transport・急送 Rush）
 */
export const COMPANY_NAMES_EN: Readonly<Record<string, string>> = {
  かもめデリ: "Gull Deli",
  ラッコ出前: "Sea Otter Delivery",
  しまごはん: "Island Meals",
  こんぶデリ: "Kelp Deli",
  ゆきうさぎ出前: "Snow Hare Delivery",
  シマフクロウ出前: "Fish Owl Delivery",
  ほたてデリ: "Scallop Deli",
  あおぞらデリ: "Blue Sky Deli",
  まりもデリ: "Marimo Deli",
  ひぐま出前: "Brown Bear Delivery",
  じゃがいもデリ: "Potato Deli",
  ほしぞら出前: "Starry Sky Delivery",
  すずらん配送: "Lily Bell Delivery",
  はまなす便: "Beach Rose Courier",
  ななかまど急便: "Rowan Express",
  えぞりす運輸: "Red Squirrel Transport",
  しらかば便: "White Birch Courier",
  こぶし配送: "Magnolia Delivery",
  ハスカップ便: "Haskap Courier",
  雪あかり便: "Snowglow Courier",
  ルピナス配送: "Lupine Delivery",
  きたきつね急送: "North Fox Rush",
  オオワシ便: "Sea Eagle Courier",
  ふきのとう配送: "Spring Sprout Delivery",
  ライラック便: "Lilac Courier",
  えぞまつ運輸: "Spruce Transport",
  シマエナガ便: "Snow Fairy Courier",
  流氷急便: "Drift Ice Express",
};

/** 店の種類（src/shared/work-places.ts の SHOP_SIGNS） */
export const SHOP_SIGNS_EN: Readonly<Record<(typeof SHOP_SIGNS)[number], string>> = {
  酒店: "Liquor Store",
  薬局: "Pharmacy",
  書店: "Bookstore",
  理容室: "Barbershop",
  美容室: "Hair Salon",
  食堂: "Diner",
  そば処: "Soba House",
  電器店: "Electronics Store",
  金物店: "Hardware Store",
  生花店: "Florist",
  歯科医院: "Dental Clinic",
  内科医院: "Medical Clinic",
  学習塾: "Cram School",
  寿司: "Sushi Bar",
  焼肉: "Yakiniku Grill",
  居酒屋: "Izakaya",
  米穀店: "Rice Shop",
  青果店: "Greengrocer",
  茶舗: "Tea Shop",
  ラーメン: "Ramen Shop",
  スナック: "Snack Bar",
  クリーニング: "Dry Cleaner",
  精肉店: "Butcher",
  鮮魚店: "Fish Market",
  洋品店: "Clothing Store",
  "時計・眼鏡": "Watches & Glasses",
  文具店: "Stationery Store",
  自転車店: "Bike Shop",
  写真館: "Photo Studio",
  燃料店: "Fuel Dealer",
  釣具店: "Tackle Shop",
  種苗店: "Seed Shop",
};

/** 島の町（番地だけの所）。岬町は実在の都市と同じ名前（Cape Town）を避けて Capeside */
export const TOWN_NAMES_EN: Readonly<Record<string, string>> = {
  北山町: "North Hill",
  東町: "East Town",
  西町: "West Town",
  南町: "South Town",
  岬町: "Capeside",
  緑ヶ丘: "Green Hill",
  なぎさ町: "Shoreside",
  港町: "Harbor Town",
};

/** 島・通り・名所（public/data/island/landmarks-main.json）・長距離の便の行き先（src/shared/world/island.ts の ISLAND_FREIGHT） */
export const PLACE_NAMES_EN: Readonly<Record<string, string>> = {
  はまなす島: "Hamanasu Island",
  中央通: "Central Avenue",
  本町通: "Main Street",
  すずらん横丁: "Lily Lane",
  すずらん横丁の門: "Lily Lane Gate",
  時鐘館: "Clock Tower Hall",
  浜梨神社: "Hamanashi Shrine",
  凪ヶ岬灯台: "Calm Cape Lighthouse",
  浜風れんが倉庫: "Seabreeze Brick Warehouse",
  潮見ヶ丘展望台: "Tidewatch Hill Lookout",
  フェリー乗り場: "Ferry Terminal",
  "本土・北の港（フェリー）": "Mainland North Port (Ferry)",
  "本土・南の港（フェリー）": "Mainland South Port (Ferry)",
};

const GRID = /^(北|南)(\d+)条(東|西)(\d+)丁目(?:(\d+)番地)?$/;
const BANCHI = /^(.+?)(\d+)番地(?:(\d+)番地)?$/;

/**
 * 住所を英語にする。碁盤の丁目は札幌の英語の案内と同じ略し方（南1条東1丁目3番地 → S1 E1-3）、
 * 番地だけの町は町の名前を訳して数を後ろに置く（北山町27番地 → North Hill 27）。表に無い物は日本語のまま返す
 */
export function addressEn(ja: string): string {
  const g = GRID.exec(ja);
  if (g) return `${g[1] === "北" ? "N" : "S"}${g[2]} ${g[3] === "東" ? "E" : "W"}${g[4]}${g[5] ? `-${g[5]}` : ""}`;
  const b = BANCHI.exec(ja);
  if (b && TOWN_NAMES_EN[b[1]]) return `${TOWN_NAMES_EN[b[1]]} ${b[2]}${b[3] ? `-${b[3]}` : ""}`;
  return TOWN_NAMES_EN[ja] ?? PLACE_NAMES_EN[ja] ?? ja;
}

/** 喫茶店の名前（「喫茶店（住所）」。北海道の草案の決まりで一般名と住所） */
const CAFE = /^喫茶店（(.+)）$/;

/** 業者・店・地名・住所のどれでも英語にする。表に無い物は日本語のまま返す */
export function nameEn(ja: string): string {
  const cafe = CAFE.exec(ja);
  if (cafe) return `Café (${addressEn(cafe[1])})`;
  return COMPANY_NAMES_EN[ja] ?? (SHOP_SIGNS_EN as Record<string, string>)[ja] ?? addressEn(ja);
}
