// どちらの世界で走るか（北海道の草案 2.1・2.2）。生成の世界と北海道の世界で、データの読み先・保存・起点・出典を分ける。

import { SAVE_KEY } from "./shared/save.ts";
import { GENERATOR_VERSION, ORIGIN } from "./shared/world/constants.ts";
import { HOKKAIDO_BASE, HOKKAIDO_GENERATOR, type HokkaidoWorld } from "./shared/world/hokkaido.ts";
import { res } from "./res.ts";
import { ISLAND_BASE, ISLAND_DELIVERY_BOX, ISLAND_DELIVERY_TEXT, ISLAND_FISH_MARKET, ISLAND_FREIGHT, ISLAND_GENERATOR, ISLAND_HOME, ISLAND_INDUSTRY, ISLAND_ORIGIN, islandCars, islandUrban, islandWalkers } from "./shared/world/island.ts";
import { D0_STREET_BOX } from "./shared/world/address.ts";
import { type AreaRules, ISLAND_AREA_RULES, SAPPORO_AREA_RULES } from "./shared/areas.ts";
import { project } from "./shared/geo/projection.ts";
import { loadHokkaidoWorld } from "./workers/hokkaido-load.ts";

/** island = 初期の島（島の草案）。変換データの形は北海道の世界と同じで、同じ読み込み・描画を使う */
export type WorldId = "generated" | "hokkaido" | "island";

/** 配達の範囲（世界ごと。配達の草案 13 章・島の草案 4 章） */
export interface DeliveryPlace {
  /** 範囲（世界座標） */
  box: { x0: number; z0: number; x1: number; z1: number };
  /** 範囲へ移る時の行き先の丁目 */
  home: string;
  /** 範囲の外にいる時に出す、範囲の説明 */
  text: string;
  /** 地区の決め事 */
  areas: AreaRules;
  /** 注文の行き先を碁盤の丁目だけにする（札幌。OSM の丁目の点には碁盤でない名前も混ざる） */
  gridOnly: boolean;
  /**
   * 長距離の便の行き先（配達の草案 22 章）。省くと世界の市町（札幌の周りの町）。
   * 島は本土へのフェリー便（島の草案 7 章）: 乗り場までの道のりに、船の分の距離と時間を足す
   */
  freight?: { name: string; x: number; z: number; extraKm: number; extraMin: number }[];
  /** 工場・倉庫の並ぶ所（店の仕入れの注文の受け取り。業態の草案 16 章）。無ければ店の仕入れは出ない */
  industry?: { x0: number; z0: number; x1: number; z1: number };
  /** 魚市場（止まる所と建物の中心）。周りで魚の注文が多く出る（島の草案 15.27）。無ければ出ない */
  fishMarket?: { x: number; z: number; bx: number; bz: number };
}

/**
 * 遊び方（配達の草案 28 章、App Store の草案 6 章）: メインのデリバリーライバルズ（配達して成り上がる。配達の範囲のある世界だけ）と、
 * サブのサイクリング（島を巡る。チェックポイント・ワープ・スタンプ・冒険・トレーナー・眺める）。既定はデリバリーライバルズ
 */
export type PlayMode = "delivery" | "cycling";
export const PLAY_KEY = "play";
export const PLAY_LABELS: Record<PlayMode, string> = { delivery: "デリバリーライバルズ", cycling: "サイクリング" };

/** 最後に選んだ世界を覚える保存の鍵 */
export const WORLD_KEY = "world";

export interface WorldChoice {
  id: WorldId;
  /** 植生・名前などの乱数（北海道の世界では地形・道路に使わない） */
  seed: number;
  /** 北海道の変換データの置き場 */
  base: string;
  /** 保存の鍵（世界ごとに分ける。道路の識別子が世界ごとに別物なので） */
  saveKey: string;
  /** はじめからの起点 */
  origin: { x: number; z: number };
  /** 保存データの generator（続きからの位置を使ってよいかの照合） */
  generator: number;
  /** 画面に出す名前 */
  label: string;
  /** メインスレッドで使う北海道の世界（高さ・道路の読み込みが Worker なしでもできるように） */
  local: HokkaidoWorld | null;
  /** 出典（画面に出す。北海道の草案 3.1・3.2） */
  attribution: { text: string; url: string }[];
  /** 配達のできる世界なら、その範囲 */
  delivery: DeliveryPlace | null;
  /** 歩く人の多さの、世界だけの倍率（島: 中心に集める。無ければ 1） */
  crowd?: (x: number, z: number) => number;
  /** 都市度（島: islandUrban。車の量・自転車の受け渡し・注文の間隔に使う。無い世界は今までどおり） */
  urban?: (x: number, z: number) => number;
  /** 車の量の、世界だけの倍率（島: islandCars。無い世界は今までどおり） */
  cars?: (x: number, z: number) => number;
}

export const WORLD_LABELS: Record<WorldId, string> = { generated: "生成の世界", hokkaido: "北海道（札幌）", island: "はまなす島" };

/** 世界ごとの保存の鍵（アカウントでログインしている時は、後ろに account.ts の scopeSuffix を付ける） */
export const SAVE_KEYS: Record<WorldId, string> = { generated: SAVE_KEY, hokkaido: `${SAVE_KEY}-hokkaido`, island: `${SAVE_KEY}-island` };

/** 変換データを読む世界（北海道・島）か */
export const isMapWorld = (w: WorldChoice | undefined | null): boolean => !!w?.local;

export function generatedWorld(seed: number): WorldChoice {
  return { id: "generated", seed, base: "", saveKey: SAVE_KEYS.generated, origin: { x: ORIGIN.x, z: ORIGIN.z }, generator: GENERATOR_VERSION, label: WORLD_LABELS.generated, local: null, attribution: [], delivery: null };
}

/** 北海道の世界（変換データを読む。読めなければ例外） */
export async function hokkaidoWorld(seed: number, base = res(HOKKAIDO_BASE)): Promise<WorldChoice> {
  const local = await loadHokkaidoWorld(base, seed, true);
  // 起点の周りの頁を先に読む（続きからの位置は、描く側が動いた先で読む）
  await local.ensureAround(240, 40);
  return {
    id: "hokkaido",
    seed,
    base,
    saveKey: SAVE_KEYS.hokkaido,
    // 大通公園の東の端（北緯 43.0596 度・東経 141.3530 度）
    origin: { x: 240, z: 40 },
    generator: HOKKAIDO_GENERATOR,
    label: WORLD_LABELS.hokkaido,
    local,
    attribution: [
      { text: "地図データ © OpenStreetMap contributors（ODbL）", url: "https://www.openstreetmap.org/copyright" },
      { text: "標高 国土地理院 標高タイルを加工して作成", url: "https://maps.gsi.go.jp/development/ichiran.html" },
      { text: "建物 3D都市モデル（Project PLATEAU）札幌市／国土交通省（CC BY 4.0）を加工して作成", url: "https://www.geospatial.jp/ckan/dataset/plateau-01100-sapporo-shi-2020" },
    ],
    delivery: (() => {
      const a = project(D0_STREET_BOX.north, D0_STREET_BOX.west);
      const b = project(D0_STREET_BOX.south, D0_STREET_BOX.east);
      return { box: { x0: a.x, z0: a.z, x1: b.x, z1: b.z }, home: "大通西4丁目", text: "大通の周り 約 4km 四方（北14条〜南16条、西20丁目〜東13丁目あたり）", areas: SAPPORO_AREA_RULES, gridOnly: true };
    })(),
  };
}

/** 初期の島（島の草案。変換データを読む。読めなければ例外）。データは自作なので出典は無い */
export async function islandWorld(seed: number, base = res(ISLAND_BASE)): Promise<WorldChoice> {
  const local = await loadHokkaidoWorld(base, seed, true);
  await local.ensureAround(ISLAND_ORIGIN.x, ISLAND_ORIGIN.z);
  return {
    id: "island",
    seed,
    base,
    saveKey: SAVE_KEYS.island,
    origin: { ...ISLAND_ORIGIN },
    generator: ISLAND_GENERATOR,
    label: WORLD_LABELS.island,
    local,
    attribution: [],
    delivery: { box: { ...ISLAND_DELIVERY_BOX }, home: ISLAND_HOME, text: ISLAND_DELIVERY_TEXT, areas: ISLAND_AREA_RULES, gridOnly: false, freight: ISLAND_FREIGHT, industry: { ...ISLAND_INDUSTRY }, fishMarket: { ...ISLAND_FISH_MARKET } },
    crowd: islandWalkers,
    urban: islandUrban,
    cars: islandCars,
  };
}

/** Worker の init に足す項目（島も北海道の世界と同じ読み方で、置き場だけ違う） */
export function workerInit(w: WorldChoice | undefined): { world?: "hokkaido"; base?: string } {
  return w?.local ? { world: "hokkaido", base: w.base } : {};
}
