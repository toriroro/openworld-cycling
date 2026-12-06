// 保存データの形（モック仕様 7.3）。版番号つきの純粋なデータ。読み込む時は信用せず、壊れた項目は既定値で埋める。
// 保存先は platform の storage（ここでは扱わない）。

import { clampStage } from "./unlock.ts";
import { DEFAULT_OUTFIT, type Outfit, sanitizeOutfit } from "./outfit.ts";
import { POWER_MAX, POWER_MIN } from "../sim/power.ts";
import { AdventureLedger } from "../sim/adventure.ts";
import { type EconomyState, sanitizeEconomy } from "./economy.ts";
import { type BikeCare, careFromJSON } from "./bike-care.ts";
import { type BikeGarage, garageFromJSON } from "./bike-shop.ts";
import { type CarCare, carFromJSON, type CarMods, modsFromJSON } from "./car-care.ts";
import type { DriveKind } from "./economy.ts";
import { DAILY_KINDS, type DailyKind } from "./daily-goals.ts";

export const SAVE_VERSION = 1;
export const SAVE_KEY = "save";

export interface Stamp {
  /** 立ち寄り地点の識別子 */
  poi: string;
  name: string;
  /** 初めて来た日（YYYY-MM-DD） */
  date: string;
  /** 来た回数 */
  visits: number;
  x: number;
  z: number;
  elevation: number;
  /** 店の前の道路上の位置（再開地点に使う） */
  road: string;
  s: number;
}

export interface SaveSettings {
  power: number;
  /** ペダリングで体がぶれ始める出力 (W) */
  sway: number;
  /** 画質（高・中・軽・省エネ。src/render/quality.ts）。選んでいなければ null（端末に合わせた既定） */
  quality: "high" | "standard" | "light" | "eco" | null;
  /** 時刻: 世界の時計 / 画面だけ固定（固定の時は hour） */
  clock: "world" | "fixed";
  hour: number;
  /** 天候: 世界の天候 / 画面だけ固定 */
  weather: "world" | "clear" | "cloudy" | "fog" | "rain" | "snow";
  /** 交通量: なし / 少ない / 標準 */
  traffic: "off" | "few" | "normal";
  camera: string;
  volume: number;
  muted: boolean;
  /** 系統ごとの音量 0〜1（App Store の草案 3.4。BGM・効果音・環境音） */
  bgm: number;
  sfx: number;
  env: number;
  /** ボタンを押した時の音 */
  clicks: boolean;
  /** 眺める乗り方でフレームレートを 30 に抑える */
  fps30: boolean;
  /** 眺める乗り方の進路: 道なり / 未走行の道を優先 */
  watchRoute: "follow" | "unridden";
  /** 体重 (kg)・機材の重さ (kg)（トレーナー連携の草案 3.2） */
  bodyMass: number;
  bikeMass: number;
  /** トレーナーの勾配の効き 0〜1（草案 4.1） */
  trainerEffect: number;
  /** トレーナーで走る時の分岐: 自分で選ぶ / 道なり / 未走行の道を優先（草案 11 章の 4） */
  trainerRoute: "manual" | "follow" | "unridden";
  /** ほかの人（影）を表示する（島でほかの人と走る草案 3.4） */
  others: boolean;
  /** 閉じている間はおまかせで配達する（配達の草案 42 章の 90） */
  omakase: boolean;
  /** 小地図の向き: 北が上 / 進む向きが上（2026-12-03。前の保存に無い時は北が上） */
  minimapOrient: "north" | "heading";
}

/** 仕事（配達）の記録（配達の草案 14 章、D1）。受けている注文は保存しない */
export interface WorkSave {
  money: number;
  delivered: number;
  /** 期限に間に合った件数 */
  onTime: number;
  /** 脚と体力（Stamina.toJSON） */
  stamina: { legs: number; energy: number } | null;
  /** 配達の案内: 住所と地図だけ / 地図に行き先の印 / 経路を自動で引く */
  guide: "none" | "map" | "route";
  routeStyle: "short" | "flat" | "main";
  /** 配達アプリの知らせを受ける */
  app: boolean;
  /** 店ごとの届けた件数（店の識別子 → 件数。常連の判定。配達の草案 16 章） */
  regulars: Record<string, number>;
  /** 経済の場（業者・縄張り・プレイヤーの所属と配達の記録。配達の草案 18 章）。まだ作っていなければ null */
  economy: EconomyState | null;
  /** 自転車の装備（配達の草案 22.6 の 49） */
  gear: "bag" | "carrier";
  /** 自転車の傷み（配達の草案 29 章）。前の保存には無い（整備したてとして読む） */
  bike?: BikeCare;
  /** 持っている自転車と手を入れる物（自転車・車を店で買う草案 S1）。前の保存には無い（初めの自転車だけ） */
  garage?: BikeGarage;
  /** 世界の今日の数（マイページ・配達アプリの記録。配達の草案 32 章）。日が変わると 0 から */
  /** 今日の数。newPlaces・paid は今日の目当て（daily-goals.ts）の初めての届け先の数と、手当を払った目当て */
  day?: { day: number; delivered: number; earned: number; onTime: number; newPlaces?: number; paid?: DailyKind[] };
  /** 前の日までの日ごとの稼ぎ（古い順、14 日まで。配達の草案 36 章 D8b） */
  days?: { day: number; delivered: number; earned: number }[];
  /** 開いた地区（配達の草案 36.7）。無ければ届けた件数から決める（areasFromJSON） */
  areas?: string[];
  /** 開いたが、まだ寄る所に寄っていない地区（寄ると手当。地区の開放の草案） */
  areaVisit?: string[];
  /** 開業の前に個人で買った中古の軽自動車（配達の草案 36.8 の 74）。drive は乗っているか */
  ownCar?: { drive: boolean } | null;
  /** 自分の車の燃料と傷み（車の種類ごと。D7b、配達の草案 34 章）。無ければ満タン・整備したて */
  car?: Partial<Record<DriveKind, CarCare>>;
  /** 自分の車の付け替え（車の種類ごと。D7c、配達の草案 35 章） */
  carMods?: Partial<Record<DriveKind, CarMods>>;
  /** 実績の記録（島の草案 6 章）: 期限の半分で届けた件数、遅れ 0 の日の数と最後のその日、届けた丁目・番地、寄った名所 */
  record?: { fast: number; perfectDays: number; perfectDay: number; places: string[]; landmarks: string[] };
  /** 段で開く仕組み（開放の草案）: 届いた段と、所属の問いかけに答えたか。前の保存には無い（今の状態から決める。stageFromLegacy） */
  unlock?: { stage: number; joinAnswered: boolean; carGuide?: boolean; staffGuide?: boolean };
}

/** 仕事を始めた時の所持金 (円)【初期値】（最初から喫茶店で食べられるように） */
export const START_MONEY = 1000;

/** 店ごとの件数の記録。数の正しい物だけ、多い順に 2,000 店まで */
function sanitizeCounts(value: unknown): Record<string, number> {
  const out: [string, number][] = [];
  for (const [k, v] of Object.entries(rec(value))) if (k.length <= 24 && typeof v === "number" && Number.isFinite(v) && v >= 1) out.push([k, Math.min(1e6, Math.round(v))]);
  out.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(out.slice(0, 2000));
}

function sanitizeDay(v: unknown): WorkSave["day"] {
  const d = rec(v);
  if (typeof d.day !== "number") return undefined;
  return { day: Math.round(num(d.day, 0, -1e9, 1e9)), delivered: Math.round(num(d.delivered, 0, 0, 1e6)), earned: Math.round(num(d.earned, 0, -1e9, 1e9)), onTime: Math.round(num(d.onTime, 0, 0, 1e6)),
    newPlaces: Math.round(num(d.newPlaces, 0, 0, 1e6)),
    paid: Array.isArray(d.paid) ? DAILY_KINDS.filter((k) => (d.paid as unknown[]).includes(k)) : [],
  };
}

export function sanitizeWork(value: unknown): WorkSave {
  const w = rec(value);
  const st = rec(w.stamina);
  return {
    money: Math.round(num(w.money, START_MONEY, -1e9, 1e12)),
    delivered: Math.round(num(w.delivered, 0, 0, 1e9)),
    onTime: Math.round(num(w.onTime, 0, 0, 1e9)),
    stamina: typeof st.legs === "number" && typeof st.energy === "number" ? { legs: num(st.legs, 0, 0), energy: num(st.energy, 0, 0) } : null,
    guide: w.guide === "map" || w.guide === "route" ? w.guide : "none",
    routeStyle: w.routeStyle === "flat" || w.routeStyle === "main" ? w.routeStyle : "short",
    app: w.app !== false,
    regulars: sanitizeCounts(w.regulars),
    economy: w.economy ? sanitizeEconomy(w.economy) : null,
    gear: w.gear === "carrier" ? "carrier" : "bag",
    bike: careFromJSON(w.bike),
    garage: w.garage ? garageFromJSON(w.garage) : undefined,
    day: sanitizeDay(w.day),
    ownCar: w.ownCar && typeof w.ownCar === "object" ? { drive: rec(w.ownCar).drive === true } : undefined,
    unlock: w.unlock && typeof w.unlock === "object" ? { stage: clampStage(Number(rec(w.unlock).stage)), joinAnswered: rec(w.unlock).joinAnswered === true, carGuide: rec(w.unlock).carGuide === true, staffGuide: rec(w.unlock).staffGuide === true } : undefined,
    areas: Array.isArray(w.areas) ? w.areas.filter((x): x is string => typeof x === "string").slice(0, 16) : undefined,
    areaVisit: Array.isArray(w.areaVisit) ? w.areaVisit.filter((x): x is string => typeof x === "string").slice(0, 16) : undefined,
    days: Array.isArray(w.days)
      ? w.days
          .map((x) => sanitizeDay({ ...rec(x), onTime: 0 }))
          .filter((x): x is NonNullable<WorkSave["day"]> => !!x)
          .slice(-14)
          .map(({ day, delivered, earned }) => ({ day, delivered, earned }))
      : undefined,
    car: (() => {
      const c = rec(w.car);
      const out: Partial<Record<DriveKind, CarCare>> = {};
      for (const k of ["kei", "van", "truck"] as DriveKind[]) if (c[k]) out[k] = carFromJSON(c[k], k);
      return out;
    })(),
    carMods: (() => {
      const c = rec(w.carMods);
      const out: Partial<Record<DriveKind, CarMods>> = {};
      for (const k of ["kei", "van", "truck"] as DriveKind[]) if (c[k]) out[k] = modsFromJSON(c[k]);
      return out;
    })(),
    record: w.record
      ? (() => {
          const r = rec(w.record);
          const strs = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length <= 32))].slice(0, max) : []);
          return {
            fast: Math.round(num(r.fast, 0, 0, 1e9)),
            perfectDays: Math.round(num(r.perfectDays, 0, 0, 1e6)),
            perfectDay: Math.round(num(r.perfectDay, -1, -1, 1e9)),
            places: strs(r.places, 3000),
            landmarks: strs(r.landmarks, 64),
          };
        })()
      : undefined,
  };
}

export interface SaveData {
  version: number;
  /** 保存した時の世界生成の版（違えば道路の識別子が合わないことがある） */
  generator: number;
  savedAt: string;
  /** 現在地: 道路・道のり・向きと、道路が見つからない時のための世界座標 */
  pos: { road: string; s: number; dir: 1 | -1; x: number; z: number } | null;
  odometer: number;
  climb: number;
  time: number;
  ridden: Record<string, number[]>;
  stamps: Stamp[];
  settings: SaveSettings;
  outfit: Outfit;
  watching: boolean;
  /** 冒険の乗り方の帳簿（冒険の草案 6 章）。自由で始めた世界は null */
  adventure: ReturnType<AdventureLedger["toJSON"]> | null;
  /** 仕事（配達）の記録。無い保存データは null */
  work: WorkSave | null;
}

export const DEFAULT_SETTINGS: SaveSettings = {
  power: 180,
  // 体がぶれ始める出力 (W)。今までの既定（FTP 250W の 1.2 倍）と同じ
  sway: 300,
  quality: null,
  clock: "world",
  hour: 14.5,
  weather: "world",
  traffic: "normal",
  camera: "chase",
  volume: 0.3,
  muted: false,
  bgm: 0.6,
  sfx: 1,
  env: 1,
  clicks: true,
  fps30: true,
  watchRoute: "unridden",
  bodyMass: 75,
  bikeMass: 8,
  trainerEffect: 0.5,
  trainerRoute: "manual",
  others: true,
  omakase: true,
  minimapOrient: "north",
};

/** 体重・機材の重さの範囲（草案 3.2【初期値】） */
export const BODY_MASS = { min: 30, max: 150 } as const;
export const BIKE_MASS = { min: 5, max: 20 } as const;

const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v: unknown, d: string, max = 200) => (typeof v === "string" && v.length <= max ? v : d);
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function sanitizeSettings(value: unknown): SaveSettings {
  const s = rec(value);
  const d = DEFAULT_SETTINGS;
  return {
    power: num(s.power, d.power, POWER_MIN, POWER_MAX),
    sway: num(s.sway, d.sway, 100, POWER_MAX),
    quality: s.quality === "high" || s.quality === "standard" || s.quality === "light" || s.quality === "eco" ? s.quality : null,
    clock: s.clock === "fixed" ? "fixed" : "world",
    hour: num(s.hour, d.hour, 0, 24),
    weather: s.weather === "clear" || s.weather === "cloudy" || s.weather === "fog" || s.weather === "rain" || s.weather === "snow" ? s.weather : "world",
    traffic: s.traffic === "off" || s.traffic === "few" ? s.traffic : "normal",
    camera: str(s.camera, d.camera, 20),
    volume: num(s.volume, d.volume, 0, 1),
    muted: typeof s.muted === "boolean" ? s.muted : d.muted,
    bgm: num(s.bgm, d.bgm, 0, 1),
    sfx: num(s.sfx, d.sfx, 0, 1),
    env: num(s.env, d.env, 0, 1),
    clicks: typeof s.clicks === "boolean" ? s.clicks : d.clicks,
    fps30: typeof s.fps30 === "boolean" ? s.fps30 : d.fps30,
    watchRoute: s.watchRoute === "follow" || s.watchRoute === "unridden" ? s.watchRoute : d.watchRoute,
    bodyMass: num(s.bodyMass, d.bodyMass, BODY_MASS.min, BODY_MASS.max),
    bikeMass: num(s.bikeMass, d.bikeMass, BIKE_MASS.min, BIKE_MASS.max),
    trainerEffect: Math.round(num(s.trainerEffect, d.trainerEffect, 0, 1) * 10) / 10,
    trainerRoute: s.trainerRoute === "follow" || s.trainerRoute === "unridden" ? s.trainerRoute : "manual",
    others: typeof s.others === "boolean" ? s.others : d.others,
    omakase: typeof s.omakase === "boolean" ? s.omakase : d.omakase,
    minimapOrient: s.minimapOrient === "heading" ? "heading" : "north",
  };
}

function sanitizeStamp(v: unknown): Stamp | null {
  const s = rec(v);
  if (typeof s.poi !== "string" || typeof s.name !== "string") return null;
  return {
    poi: str(s.poi, "", 200),
    name: str(s.name, "", 100),
    date: str(s.date, "", 10),
    // 0 はサイクリングのチェックポイントを通っただけ（寄っていない。App Store の草案 6.3）
    visits: Math.round(num(s.visits, 1, 0, 1e6)),
    x: num(s.x, 0),
    z: num(s.z, 0),
    elevation: num(s.elevation, 0),
    road: str(s.road, "", 200),
    s: num(s.s, 0, 0),
  };
}

/** 保存データを読む。版が新しすぎる・壊れている時も、読める項目だけで作る。何もなければ null */
export function parseSave(text: string | null): SaveData | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const r = rec(raw);
  if (typeof r.version !== "number") return null;
  const p = rec(r.pos);
  const pos =
    typeof p.road === "string" && (p.dir === 1 || p.dir === -1)
      ? { road: str(p.road, "", 200), s: num(p.s, 0, 0), dir: p.dir as 1 | -1, x: num(p.x, 0), z: num(p.z, 0) }
      : null;
  return {
    version: SAVE_VERSION,
    generator: num(r.generator, 0),
    savedAt: str(r.savedAt, "", 40),
    pos,
    odometer: num(r.odometer, 0, 0),
    climb: num(r.climb, 0, 0),
    time: num(r.time, 0, 0),
    ridden: rec(r.ridden) as Record<string, number[]>,
    stamps: Array.isArray(r.stamps) ? r.stamps.map(sanitizeStamp).filter((s): s is Stamp => s !== null) : [],
    settings: sanitizeSettings(r.settings),
    outfit: r.outfit ? sanitizeOutfit(r.outfit) : DEFAULT_OUTFIT,
    watching: r.watching === true,
    adventure: AdventureLedger.fromJSON(r.adventure)?.toJSON() ?? null,
    work: r.work ? sanitizeWork(r.work) : null,
  };
}
