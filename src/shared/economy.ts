// 業者・シェア・縄張り・順位（配達の草案 6 章・14.5・17 章・18 章、D3）。一人用の段階では端末で回し、オンライン（D6）で同じ計算をサーバーへ移す。
// DOM・Three.js に依存しない。乱数はハッシュ、分岐に関わる計算は加減乗除と sqrt・floor・min・max だけ（モック 4.2）。
//
// 1 日（世界の時計の 1 日 = 現実の約 3 時間 26 分）ごとに:
//   1. 丁目ごとの注文の量を決め、業者の取りやすさ（信頼 × 営業所からの近さ × 配達員の数 × 値段）の比で分ける（6.3）
//   2. 配達員の数で運べる分だけ運び（あふれた分は失い、信頼が下がる）、売上と費用から資金が動く
//   3. 儲かれば配達員・営業所を増やし、運びきれなければ減らす。資金がマイナス、またはシェア 0.5% 未満が 1 か月（28 日）続けば廃業（17.1）
//   4. 業者が少なければ新しい個人業者が開業する（6.7 のスリザリオの形。上限あり）
// 縄張り: 丁目ごとに、直近 BALANCE.turfDays 日（2026-12-06 に 28 → 7 日）の配達の件数がいちばん多い業者が持つ（14.5・17.2）。プレイヤーの配達は所属の業者（無ければ「個人」）の件数に入る。

import type { CompanyOffice, OfficeStage } from "./company-office.ts";
import { L, nm, tr, yen } from "./i18n.ts";
import { type News, NEWS_DAYS, pushNews } from "./news.ts";
import { HANDS, isVacant, leaveVacant, newTemper, priceOf, RIVAL, rivalStep, type Temper, temperOf } from "./rivals.ts";
import { type Award, awardOf, HAUL, HAUL_TEMPER, type Haul, type HaulCtx, haulDay, type HaulDay, npcBids, npcTake, offerBase, pushAward } from "./hauls.ts";
import { DAY_MS } from "./world/weather.ts";
import { AREAS, ISLAND_AREAS } from "./areas.ts";
import { mineResale } from "./car-shop.ts";
import { crewName } from "./crew-looks.ts";
import { ISLE, type IsleCar, isleCarsOf, type IsleCtx, isleDay, type IsleDay, shipperNear } from "./isle.ts";
import { type AppStyle, isAppStyle, LINEUP_STYLES, nextStyle } from "./app-style.ts";
import { bidRatioOf, bidResult, type Focus, focusOf, LINE_RULES, lineCap, lineStep, nextFocus, npcSize, START_FOCUS } from "./lines.ts";

export { HANDS, priceOf };
// 試算の道具が同じ表を書き換えられるように（開発サーバーが読み込み先に印を付けると、別に読んだ rivals.ts は別物になる）
export { RIVAL, TEMPER_RULES, temperOf } from "./rivals.ts";
export { FREIGHT_RATE, HAUL, HAUL_TEMPER } from "./hauls.ts";
export { ISLE, ISLE_TEMPER } from "./isle.ts";
export { FOCUS_LABELS, focusOf, LINE_HANDS, LINE_RULES } from "./lines.ts";
import { hash, hashString, hashUnit } from "./world/hash.ts";

/** 1 か月（日） */
export const MONTH = 28;
/** 1 週（日） */
export const WEEK = 7;
/** 開いた時にまとめて細かく計算する上限（日）。それより前は営業所・配達員を変えずに資金だけ平均で進める（6.5・17.2） */
export const CATCHUP_FULL = 7;

/** 配達員 1 人が 1 日に運べる件数、日給 (円)、営業所 1 つの 1 日の費用 (円。25.3 の 61 で 6,000 → 4,000)、営業所からの 1km あたりの費用 (円)、標準の値段 (円)【初期値】 */
const PER_STAFF = 22;
const WAGE = 7000;
const DEPOT_COST = 4000;
const DIST_COST = 30;
export const BASE_PRICE = 520;
/** 業者の数の目安と上限（6.7）、廃業の基準（17.1）【初期値】。目安は始めの並び（EconomyState.target）があればその数（出前アプリは 4） */
const TARGET_COMPANIES = 8;
const MAX_COMPANIES = 12;
const LOW_SHARE = 0.005;

/**
 * 釣り合いの数値（草案 24・25 章で見直す物）。既定は D3〜D5 の値。試算（scripts/balance-sim.mjs）はここを書き換えて比べる。
 * staffRoot: 配達員の数の効き（4 = 4 乗根、2 = 平方根）。npcStaffMax: NPC 業者 1 社の配達員の上限。
 * npcDepotGap: NPC が営業所を開く時に、ほかの業者の営業所から離す距離 (m)。playerDepotGap: プレイヤーの業者の営業所からは、この距離 (m)。
 * shrinkUtil: NPC が配達員を減らし始める、運べる件数に対する使った割合。closeDays: 資金のマイナス・シェアの低さが続くと廃業する日数
 * playerDepotMax: プレイヤーの業者の営業所の上限（個人・中堅・大手。25.3 の 62 で 2・4・8 → 4・6・8）
 * turfDays: 縄張り（丁目の持ち主）と自分のアプリの取り分を数える日数（直近。1〜MONTH。売上の 1 か月は MONTH のまま）
 * 2026-12-06（アプリの奪い合いの草案 22 章）: npcStaffMax 30 → 20（NPC 4 社で注文を埋め切らず、新しく開いた業者の入る隙間を残す）、turfDays 28 → 7（商圏を取りやすく、手を抜くと取られやすく）
 */
export const BALANCE = { depotCost: DEPOT_COST, staffRoot: 4, npcStaffMax: 20, npcDepotGap: 300, playerDepotGap: 300, shrinkUtil: 0.6, closeDays: MONTH, playerDepotMax: [4, 6, 8], contractMax: [0, 8, 12], kindStaff: [7, 20], priceExp: 2 as 1.5 | 2, rideTrust: 0.001, turfDays: WEEK as number };

export type CompanyKind = "large" | "mid" | "solo";
export type Policy = "cheap" | "fast" | "wide";
export const KIND_LABELS: Record<CompanyKind, string> = { large: "大手", mid: "中堅", solo: "個人" };
export const POLICY_LABELS: Record<Policy, string> = { cheap: "安さ", fast: "速さ", wide: "広さ" };

/**
 * 業者の名前と色。2026-12-03 から業者を島の出前アプリとして見せる（アプリの奪い合いの草案 A-0）ので、新しく作る経済はアプリの名前にする
 * （架空。島の生き物・食べ物と「デリ」「出前」などを組み合わせた造語。実在のアプリの名前は使わない）。
 * 前の業者の名前（すずらん配送など）は保存に残っていることがあるので、英語の表（names-en.ts）には残す
 */
export const COMPANY_NAMES: readonly string[] = ["かもめデリ", "ラッコ出前", "しまごはん", "こんぶデリ", "ゆきうさぎ出前", "シマフクロウ出前", "ほたてデリ", "あおぞらデリ", "まりもデリ", "ひぐま出前", "じゃがいもデリ", "ほしぞら出前"];
/** 地図で見分けやすい 12 色（開いている業者どうしで重ならないように選ぶ） */
export const COMPANY_COLORS: readonly string[] = ["#e6194b", "#3c78d8", "#f2c200", "#3cb44b", "#911eb4", "#f58231", "#42d4f4", "#f032e6", "#8b5a2b", "#bfef45", "#000075", "#469990"];

export interface Company {
  id: string;
  name: string;
  color: string;
  policy: Policy;
  /** 営業所のある丁目の名前 */
  depots: string[];
  staff: number;
  cash: number;
  /** 信頼（0.5〜1.5） */
  trust: number;
  price: number;
  opened: number;
  /** 廃業した日（無ければ null） */
  closed: number | null;
  /** 1 日の利益のならし（直近の日ほど重い平均。円） */
  profit: number;
  /** 資金がマイナスの日、シェアが低い日が続いた数 */
  negDays: number;
  lowDays: number;
  /** プレイヤーが経営する業者（D4。配達の草案 21 章）。NPC の業者では無い */
  player?: boolean;
  crew?: Crew[];
  fleet?: Fleet;
  /** 日ごとの収支（直近 14 日） */
  ledger?: Ledger[];
  /** 経営者が最後に来た日 */
  seen?: number;
  /** 次の配達員の番号 */
  nextNo?: number;
  /** 今日・昨日に雇った・辞めてもらった応募の id（同じ人を応募に出し直さない） */
  taken?: string[];
  /** 廃業の理由 */
  reason?: string;
  /** 長距離の便の契約（D5。配達の草案 22 章。計算は freight.ts） */
  contracts?: Contract[];
  /** 経営者が自分で乗っている車（D7a。配達の草案 33 章）。その 1 台は配達員に割り当てない */
  drive?: DriveKind | null;
  /**
   * 経営者が整備工場で中古で買った自分の車（自転車・車を店で買う草案 S2。2026-12-04）。業者の乗り物（fleet）とは別で、
   * 配達員・運輸・便には回さず、1 日の費用も掛からない。前の保存には無い
   */
  mine?: DriveKind[];
  /** 全体指示: 配達員の働く辺り（丁目の名前）。個別の指示（Crew.area）の無い配達員はここで働く。無ければ営業所の周り（2026-12-04） */
  area?: string;
  /** 事務所の段と入っている建物（町並みの草案 5 章。company-office.ts）。前の保存には無い（次に見た時に決める） */
  office?: CompanyOffice;
  /** 便の日ごとの結果（締める前の分。締めると収支へ移す） */
  freight?: FreightDay[];
  /** 便を最後に進めた時刻（Unix ミリ秒） */
  freightAt?: number;
  /** NPC の気質・値下げの前の値段・押されなかった日数・営業所ごとの取り分の低い日数（経営と縄張り争いの草案 3 章。rivals.ts） */
  temper?: Temper;
  /** 出前アプリの得意（アプリの奪い合いの草案 13 章。app-style.ts）。前の保存の業者には無い（注文は今までどおり） */
  style?: AppStyle;
  basePrice?: number;
  /** 最後に値段を動かした日 */
  priced?: number;
  calm?: number;
  weak?: Record<string, number>;
  /** 営業所ごとの値段（営業所の丁目 → 円。無ければ price。草案 5.1） */
  prices?: Record<string, number>;
  /** チラシ（営業所の丁目と、効く最初と最後の日。草案 5.2） */
  flyers?: Flyer[];
  /** NPC の長距離の便と、日ごとの便の記録（直近 1 か月）、空いたトラックを抱えた日数（業態の草案 B-1。hauls.ts）。トラックは fleet に持つ */
  hauls?: Haul[];
  hauled?: HaulDay[];
  idle?: number;
  /** 島内の運輸（業態の草案 B-2。isle.ts）: 運輸に回している車、荷主ごとの取引の深さ（0〜1）、日ごとの運輸の記録（直近 1 か月） */
  isleCars?: Partial<Record<IsleCar, number>>;
  ties?: Record<string, number>;
  isled?: IsleDay[];
  /** NPC の得意の業態、長距離の入札の運賃の割合（負けて下げた値）、運輸で運べる数を超えた日の続き（業態の草案 B-3。lines.ts） */
  focus?: Focus;
  bidRatio?: number;
  isleFull?: number;
  /** 前の保存で、経営者の直下の枠を超えて配達員がいる（枠の外でも働く。超えた分が無くなると消える。雇用の草案 H8） */
  legacy?: boolean;
  /** 求人（雇用の草案 4.1）と、正社員の面接待ち（応募の id と期限の日。5.2） */
  ads?: JobAd[];
  interviews?: { id: string; until: number }[];
}

/** チラシ: その営業所の HANDS.flyerM の内で、取りやすさ HANDS.flyerFactor 倍（from〜until の日） */
export interface Flyer {
  depot: string;
  from: number;
  until: number;
}

/** 長距離の便の契約（22 章） */
export interface Contract {
  /** 申し込みの id（k<日>-<番号>） */
  id: string;
  shipper: string;
  cargo: string;
  /** 行き先の市町と、その中心の位置 */
  town: string;
  x: number;
  z: number;
  /** 出る営業所の丁目 */
  from: string;
  /** 片道の道のり (km) と時間（分。晴れ） */
  km: number;
  min: number;
  /** 世界の 1 日の便数と 1 便の運賃 (円)、1 便の荷の量（トン。22.6 の 51） */
  loads: number;
  rate: number;
  tons: number;
  /** 最初の荷が出る時刻（Unix ミリ秒）と、契約の荷の数（更新で増える） */
  t0: number;
  total: number;
  /** 次に積む荷の番号 */
  next: number;
  /** 付けたトラック（1 台に運転手 1 人） */
  runs: Run[];
  /** 走っている便（着いたら運賃が入る） */
  pending: Trip[];
  /** この契約の通算 */
  sum: { trips: number; late: number; dropped: number; sales: number };
}

/** トラック 1 台（車の段）の今の便: 出た時刻・着く時刻・営業所へ戻る時刻（Unix ミリ秒） */
export interface Run {
  v: TruckKind;
  out: number;
  arr: number;
  free: number;
}

export interface Trip {
  load: number;
  arrive: number;
  due: number;
  pay: number;
  late: boolean;
  accident: boolean;
}

/** 便の 1 日の結果 */
export interface FreightDay {
  day: number;
  sales: number;
  fuel: number;
  /** 落とした荷の違約金 */
  fee: number;
  trips: number;
  late: number;
  dropped: number;
}

/** 配達員（プレイヤーの業者。21.2） */
export interface Crew {
  id: string;
  no: number;
  /** 速さ（0.8〜1.25 倍） */
  speed: number;
  /** 日給 (円) */
  wage: number;
  /** 勤め始めた日 */
  since: number;
  /** リアキャリアを渡した（自転車の配達員だけ件数が増える。22.6 の 49） */
  carrier?: boolean;
  /** 応募だけ: 前に勤めていた業者（廃業した業者の配達員。草案 3.4） */
  from?: string;
  /** 個別指示: 働く辺り（丁目の名前。2026-12-04） */
  area?: string;
  /** アルバイトか正社員か（雇用の草案 2 章。2026-12-06）。無ければアルバイト */
  role?: "part" | "full";
  /** アルバイトだけ: 組の正社員の id（無ければ経営者の直下。雇用の草案 3.1） */
  lead?: string;
  /** 正社員だけ: 統率（組に入れられるアルバイトの数）・段取り（組のアルバイトの件数に掛ける上乗せ）・土地読み（0〜3 段）。採用するまで隠す（3.2） */
  cmd?: number;
  prep?: number;
  read?: number;
  /** 正社員だけ: 土地読みで決めた組の働く辺り（丁目。日の締めで決める。3.3） */
  zone?: string;
  /** 住まいの地区（求人を出した職業安定所の地区。4.1。areas.ts の島の地区の id） */
  home?: string;
}

/** 求人（雇用の草案 4.1）: 種類・出した職業安定所・その地区・効く最初と最後の日。near は、その地区に自分の営業所がある（来た人に土地勘） */
export interface JobAd {
  kind: "part" | "full";
  office: string;
  area: string;
  from: number;
  until: number;
  near?: boolean;
}

/** 町: 電動自転車・バイク・軽自動車・軽バン。長距離の便: truck（2 トン）・3 トン・10 トン（22.6 の 50） */
export type Vehicle = "ebike" | "moto" | "kei" | "van" | "truck" | "t3" | "t10";
export type TruckKind = "truck" | "t3" | "t10";
export type Fleet = Partial<Record<Vehicle, number>>;
/** 経営者が自分で乗れる車（D7a。配達の草案 29.5 の 68・33 章）。truck は 2 トン（便に付けていない物。36.8 の 75） */
export type DriveKind = "kei" | "van" | "truck";
export const DRIVE_KINDS: DriveKind[] = ["kei", "van", "truck"];
/**
 * 自分で乗る時に同時に持てる注文の数【初期値】。2 トンは大きい荷だけを運ぶ。
 * 2026-12-03（ユーザーの指定）: 大きい車ほど多く、軽 3・軽バン 5・2 トン 10（前は軽 3・軽バン 4・2 トン 2）
 */
export const DRIVE_CARRY: Record<DriveKind, number> = { kei: 3, van: 5, truck: 10 };

/** 自分で乗っている車が業者の乗り物の 1 台か（整備工場で買った自分の車に乗っていれば false。配達員・便に回す数から引かない） */
export function drivesFleet(c: Company, v: Vehicle): boolean {
  return c.drive === v && !c.mine?.includes(v);
}

/** 自分で乗れるか。乗れなければ理由 */
export function driveCheck(c: Company, v: DriveKind): string | null {
  if (c.mine?.includes(v)) return null;
  if (!(c.fleet?.[v] ?? 0)) return tr(v === "truck" ? "持っていない（便のタブか整備工場で買う）" : v === "van" ? "持っていない（乗り物のタブか整備工場で買う）" : "持っていない（乗り物のタブで買う）");
  if (v === "truck" && (c.fleet?.truck ?? 0) <= runsOfKind(c, "truck")) return tr("2 トンはどれも便に付けている");
  return null;
}

/** 自分で乗る車を決める（null で自転車に戻る） */
export function setDrive(c: Company, v: DriveKind | null): boolean {
  if (v && driveCheck(c, v)) return false;
  c.drive = v;
  return true;
}

/** 日ごとの収支 */
export interface Ledger {
  day: number;
  /** 配達員が運んだ売上と件数、あふれた件数 */
  sales: number;
  served: number;
  lost: number;
  /** 自分で届けた売上と件数 */
  own: number;
  ownCount: number;
  wages: number;
  depots: number;
  vehicles: number;
  dist: number;
  /** 長距離の便: 運賃、燃料、違約金、着いた便・遅れ・落とした荷の数（D5） */
  fsales: number;
  fuel: number;
  fee: number;
  trips: number;
  late: number;
  dropped: number;
  /** 締めた後の資金 */
  cash: number;
  /** 島内の運輸: 配達員が車で運んだ売上と荷の数（業態の草案 B-2。前の保存には無い） */
  isales?: number;
  iloads?: number;
}

/** 1 日の割り振りに使う、業者のその日の形 */
export interface Snap {
  id: string;
  depots: string[];
  staff: number;
  trust: number;
  price: number;
  policy: Policy;
  /** プレイヤーの業者だけ: 1 日に運べる件数、届く距離の倍率、給料と乗り物の 1 日の費用 (円) */
  cap?: number;
  reach?: number;
  daily?: number;
  /** 営業所ごとの値段（depots と同じ並び。全部 price なら無い） */
  prices?: number[];
  /** チラシの効いている営業所 */
  boost?: string[];
  /** 地元の評判（丁目 → 取りやすさの上乗せ。0.05 なら 1.05 倍。草案 5.3） */
  fame?: Record<string, number>;
  /** 働く辺りの指示（プレイヤーの業者だけ）: 丁目と、そこで働く配達員の運べる件数の割合（足して 1 以下。残りは営業所の周り） */
  work?: { at: string; w: number; r?: number }[];
}

/**
 * 履歴の 1 日: 業者の形と、地元の強みの持ち主（草案 19.2、R11 a）。home は丁目の並び（Arena.chomes）の 1 文字ずつで、
 * 前の日に締めた縄張りの持ち主の snaps の番号（"a" が 0）。持ち主が無ければ "."。丁目の数が場と合わなければ使わない
 */
export interface HistoryDay {
  day: number;
  snaps: Snap[];
  home?: string;
}

/** プレイヤーの 1 日の配達: 件数（"所属の業者の id|丁目の名前" → 件数。個人は "self"）と売上（業者の id → 円） */
export interface PlayerDay {
  day: number;
  counts: Record<string, number>;
  sales: Record<string, number>;
  /** 期限内に届けた件数（counts と同じ鍵。地元の評判。草案 5.3） */
  ontime?: Record<string, number>;
  /** 自分で運んだ運輸の荷（配達アプリの大きい荷・家具・家電）の売上（業者の id → 円。業態の草案 B-2）。丁目の件数には入れない */
  isle?: Record<string, number>;
  /** 届けた注文の種類ごとの件数（得意 → 件数。独立した自分のアプリの得意を決める。アプリの奪い合いの草案 13 章。app-style.ts） */
  styles?: Partial<Record<AppStyle, number>>;
}

export interface EconomyState {
  v: 1;
  seed: number;
  /** 計算済みの最後の日（世界の日の通し番号） */
  day: number;
  /** 業者の通し番号 */
  serial: number;
  lastOpen: number;
  companies: Company[];
  /** 直近 1 か月の日ごとの業者の形（縄張り・順位を計算し直すため） */
  history: HistoryDay[];
  player: { company: string | null; days: PlayerDay[] };
  /** 業者の数の目安（無ければ TARGET_COMPANIES。出前アプリの並びで作った経済は 4。アプリの奪い合いの草案 A-0） */
  target?: number;
  /** 速報（直近 28 日。経営と縄張り争いの草案 4.2。news.ts） */
  news?: News[];
  /** 空き営業所（廃業した業者の跡。7 日。3.4） */
  vacant?: { chome: string; until: number; from: string }[];
  /** 長距離の申し込みの取り手（直近 2 日。業態の草案 B-1。hauls.ts） */
  awarded?: Award[];
}

/** 中堅・大手になる配達員の数（BALANCE.kindStaff） */
export const kindOf = (staff: number): CompanyKind => (staff >= BALANCE.kindStaff[1] ? "large" : staff >= BALANCE.kindStaff[0] ? "mid" : "solo");

// ---- 経済の場（丁目の並び） ----

export interface ArenaChome {
  name: string;
  x: number;
  z: number;
  /** 1 日の注文の量の基本（件） */
  base: number;
  /** 面積 (m²。いちばん近い点で分けた領域を 20m の升で数える) */
  area: number;
}

/** 丁目の点を引く関数（AddressBook.at と同じ形） */
export type NearestChome = (x: number, z: number) => { name: string } | null;

/** 縄張りを塗る升（升ごとの丁目の番号。−1 は場の外） */
export interface ArenaRaster {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  idx: Int32Array;
}

export class Arena {
  readonly chomes: ArenaChome[];
  readonly index = new Map<string, number>();
  readonly raster: ArenaRaster;
  /** 丁目ごとの地区の id（島内の運輸の荷主と届け先。業態の草案 B-2） */
  readonly zone: string[];

  /**
   * points は場の中の丁目の点、rect は場の範囲、center は町の中心（注文が多い）。
   * zoneOf は丁目の地区（配達の地区。areas.ts）。無ければ場の範囲を東西 3・南北 2 に分ける
   */
  constructor(points: { name: string; x: number; z: number }[], rect: { x0: number; z0: number; x1: number; z1: number }, center: { x: number; z: number }, nearest: NearestChome, seed: number, cell = 20, zoneOf?: (p: { name: string; x: number; z: number }) => string) {
    const inside = points.filter((p) => p.x >= rect.x0 && p.x <= rect.x1 && p.z >= rect.z0 && p.z <= rect.z1).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    this.chomes = inside.map((p, i) => {
      const d = Math.sqrt((p.x - center.x) * (p.x - center.x) + (p.z - center.z) * (p.z - center.z));
      const near = Math.max(0, 1 - d / 3500);
      return { name: p.name, x: p.x, z: p.z, base: (0.8 + 4.2 * near) * (0.7 + 0.6 * hashUnit(seed ^ 0xa7e, i)), area: 0 };
    });
    this.chomes.forEach((c, i) => this.index.set(c.name, i));
    this.zone = this.chomes.map((c) => (zoneOf ? zoneOf(c) : gridZone(c, rect)));
    const nx = Math.ceil((rect.x1 - rect.x0) / cell);
    const nz = Math.ceil((rect.z1 - rect.z0) / cell);
    const idx = new Int32Array(nx * nz).fill(-1);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const p = nearest(rect.x0 + (i + 0.5) * cell, rect.z0 + (j + 0.5) * cell);
        const k = p ? this.index.get(p.name) : undefined;
        if (k === undefined) continue;
        idx[j * nx + i] = k;
        this.chomes[k].area += cell * cell;
      }
    this.raster = { x0: rect.x0, z0: rect.z0, cell, nx, nz, idx };
  }

  /** 地区の名前（配達の地区の名前。無ければ方角） */
  zoneName(z: string): string {
    return [...AREAS, ...ISLAND_AREAS].find((a) => a.id === z)?.name ?? GRID_ZONE_NAMES[z] ?? z;
  }
}

/** 地区の決め事が無い場の地区（東西 3・南北 2。北が z の小さい方） */
const GRID_ZONE_NAMES: Record<string, string> = { g0: "北西", g1: "北", g2: "北東", g3: "南西", g4: "南", g5: "南東" };
function gridZone(p: { x: number; z: number }, r: { x0: number; z0: number; x1: number; z1: number }): string {
  const i = Math.min(2, Math.max(0, Math.floor((3 * (p.x - r.x0)) / Math.max(1, r.x1 - r.x0))));
  const j = Math.min(1, Math.max(0, Math.floor((2 * (p.z - r.z0)) / Math.max(1, r.z1 - r.z0))));
  return `g${j * 3 + i}`;
}

// ---- 1 日の割り振り ----

export interface DayAlloc {
  day: number;
  ids: string[];
  /** 運んだ件数 [丁目 × 業者]（期待値。小数） */
  served: Float64Array;
  /** 業者ごとの売上・費用・運んだ件数・あふれた件数 */
  revenue: number[];
  cost: number[];
  total: number[];
  lost: number[];
  /** 場の注文の合計 */
  demand: number;
  /** 運べる件数のある業者（プレイヤー）だけ: 丁目ごとのあふれた件数（土地読みの辺りの決め方に使う。雇用の草案 3.3） */
  miss?: (Float64Array | null)[];
}

const weekdayFactor = (day: number) => {
  const w = day - Math.floor(day / 7) * 7;
  return w >= 5 ? 1.25 : 1;
};
/** 方針ごとの届く距離 (m)。乗り物の倍率を掛ける前 */
export const reachOf = (p: Policy) => (p === "wide" ? 600 : 400);

/**
 * 配達員の働く辺りの指示（2026-12-04 のユーザーの指定「どのエリア周辺で仕事するようにマップ上を指して指示。個別指示と全体指示」）【初期値】:
 * - range: 指示できるのは自分の営業所からこの距離 (m) の内の丁目（営業所を開かずに遠くの注文を取る抜け道にしない）
 * - reach: 指示した辺りの届く距離の倍率（営業所の届く距離に掛ける。一か所に固まって働くので狭め）
 */
export const AREA = { range: 1500, reach: 0.8 } as const;

/** その丁目を働く辺りに指示できるか（できなければ理由） */
export function areaCheck(arena: Arena, c: Company, chome: string): string | null {
  const p = arena.chomes[arena.index.get(chome) ?? -1];
  if (!p) return tr("配達の範囲の外");
  for (const d of c.depots) {
    const q = arena.chomes[arena.index.get(d) ?? -1];
    if (q && (q.x - p.x) * (q.x - p.x) + (q.z - p.z) * (q.z - p.z) <= AREA.range * AREA.range) return null;
  }
  return L(`営業所から ${(AREA.range / 1000).toFixed(1)}km より遠い`, `More than ${(AREA.range / 1000).toFixed(1)} km from your depots`);
}

/** 配達員 m の働く辺り（個別の指示、無ければ全体の指示、無ければ組の正社員が土地読みで決めた辺り。どれも無ければ null = 営業所の周り） */
export function areaOf(c: Company, m: Crew): string | null {
  return m.area ?? c.area ?? leadOf(c, m)?.zone ?? null;
}

/** 土地読み 3 段の組は、決めた辺りの届く距離をこの倍率に（雇用の草案 3.3）【初期値案】 */
export const READ_REACH = 1.15;

/** 配達員 m の働く辺りと届く距離の倍率（指示が無く、組の正社員の決めた辺りで働く時だけ倍率が付く） */
function workOf(c: Company, m: Crew): { at: string; r: number } | null {
  const manual = m.area ?? c.area;
  if (manual) return { at: manual, r: 1 };
  const l = leadOf(c, m);
  return l?.zone ? { at: l.zone, r: (l.read ?? 0) >= 3 ? READ_REACH : 1 } : null;
}

/** 働く辺りを指示する。id が null なら全体の指示（個別の指示は消す）。chome が null なら指示を消す（営業所の周り） */
export function setArea(arena: Arena, c: Company, id: string | null, chome: string | null): boolean {
  if (chome !== null && areaCheck(arena, c, chome)) return false;
  if (id === null) {
    if (chome) c.area = chome;
    else delete c.area;
    for (const m of c.crew ?? []) delete m.area;
    return true;
  }
  const m = c.crew?.find((x) => x.id === id);
  if (!m) return false;
  if (chome) m.area = chome;
  else delete m.area;
  return true;
}

/** home は地元の強みの持ち主（HistoryDay.home の形。無ければ地元の強み無し） */
export function allocate(arena: Arena, snaps: Snap[], day: number, seed: number, home?: string): DayAlloc {
  const C = arena.chomes.length;
  const useHome = !!home && home.length === C && HANDS.homeFactor !== 1;
  const K = snaps.length;
  const served = new Float64Array(C * K);
  const revenue = new Array<number>(K).fill(0);
  const cost = new Array<number>(K).fill(0);
  const total = new Array<number>(K).fill(0);
  const lost = new Array<number>(K).fill(0);
  const distKm = new Float64Array(C * K);
  const priceCell = new Float64Array(C * K);
  const depotPts: { x: number; z: number; price: number }[][] = snaps.map((s) =>
    s.depots.flatMap((n, j) => {
      const ch = arena.chomes[arena.index.get(n) ?? -1];
      return ch ? [{ x: ch.x, z: ch.z, price: s.prices?.[j] ?? s.price }] : [];
    }),
  );
  const boostPts = snaps.map((s) => (s.boost ?? []).map((n) => arena.chomes[arena.index.get(n) ?? -1]).filter(Boolean));
  // 働く辺りの指示（AREA）: その辺りと、そこで働く配達員の割合。割合の残りは営業所の周りで働く
  const workPts = snaps.map((s) =>
    (s.work ?? []).flatMap((w) => {
      const ch = arena.chomes[arena.index.get(w.at) ?? -1];
      return ch && w.w > 0 ? [{ x: ch.x, z: ch.z, w: w.w, r: w.r ?? 1 }] : [];
    }),
  );
  const workW = workPts.map((l) => Math.min(1, l.reduce((a, p) => a + p.w, 0)));
  const fm2 = HANDS.flyerM * HANDS.flyerM;
  const wk = weekdayFactor(day);
  let demand = 0;
  for (let c = 0; c < C; c++) {
    const ch = arena.chomes[c];
    const D = ch.base * wk * (0.8 + 0.4 * hashUnit(seed ^ 0xde3, c, day));
    demand += D;
    let sum = 0;
    const hk = useHome ? home!.charCodeAt(c) - 97 : -1;
    for (let k = 0; k < K; k++) {
      const s = snaps[k];
      let best = Infinity;
      let price = s.price;
      for (const d of depotPts[k]) {
        const dd = (d.x - ch.x) * (d.x - ch.x) + (d.z - ch.z) * (d.z - ch.z);
        if (dd < best) {
          best = dd;
          price = d.price;
        }
      }
      if (best === Infinity) continue;
      priceCell[c * K + k] = price;
      // チラシ（その営業所の近く）と地元の評判（丁目ごと）
      let push = 1;
      for (const b of boostPts[k]) if ((b.x - ch.x) * (b.x - ch.x) + (b.z - ch.z) * (b.z - ch.z) <= fm2) push = HANDS.flyerFactor;
      const fame = s.fame?.[ch.name];
      if (fame) push *= 1 + fame;
      // 地元の強み（前の日の持ち主。草案 19.2）
      if (hk === k) push *= HANDS.homeFactor;
      const dist = Math.sqrt(best);
      const R = reachOf(s.policy) * (s.reach ?? 1);
      const r = dist / R;
      const pr = BASE_PRICE / price;
      // 配達員の数は 4 乗根で効かせる（大きいほど小回りが利かない。6.7）
      // 近さは距離の 4 乗で落とす（営業所の周りが地元になる）
      const r2 = r * r;
      let near = 1 / (1 + r2 * r2);
      let far = dist;
      // 働く辺りの指示: 営業所の周りの近さに残りの割合を掛け、指示した辺りの近さ（届く距離は AREA.reach 倍）を割合ずつ足す。
      // 距離の費用・あふれの順は、いちばん効いている所（営業所か指示した辺り）からの距離
      const wl = workPts[k];
      if (wl.length) {
        const home = (1 - workW[k]) * near;
        let top = home;
        near = home;
        for (const p of wl) {
          const dw = Math.sqrt((p.x - ch.x) * (p.x - ch.x) + (p.z - ch.z) * (p.z - ch.z));
          const q = dw / (R * AREA.reach * p.r);
          const q2 = q * q;
          const g = p.w / (1 + q2 * q2);
          near += g;
          if (g > top) {
            top = g;
            far = dw;
          }
        }
      }
      distKm[c * K + k] = far / 1000;
      const a = s.trust * near * (BALANCE.staffRoot === 2 ? Math.sqrt(s.staff) : Math.sqrt(Math.sqrt(s.staff))) * (BALANCE.priceExp === 2 ? pr * pr : pr * Math.sqrt(pr)) * push;
      served[c * K + k] = a;
      sum += a;
    }
    if (sum <= 0) continue;
    for (let k = 0; k < K; k++) {
      const n = (D * served[c * K + k]) / sum;
      served[c * K + k] = n;
      total[k] += n;
    }
  }
  // 運べる分だけ、営業所に近い丁目から運ぶ（あふれた遠い分は失う）
  const miss: (Float64Array | null)[] = new Array(K).fill(null);
  for (let k = 0; k < K; k++) {
    const cap = snaps[k].cap ?? snaps[k].staff * PER_STAFF;
    if (total[k] > cap) {
      const mk = snaps[k].cap !== undefined ? new Float64Array(C) : null;
      miss[k] = mk;
      lost[k] = total[k] - cap;
      const order: number[] = [];
      for (let c = 0; c < C; c++) if (served[c * K + k] > 0) order.push(c);
      order.sort((p, q) => distKm[p * K + k] - distKm[q * K + k] || p - q);
      let left = cap;
      for (const c of order) {
        const n = served[c * K + k];
        const take = n < left ? n : left;
        served[c * K + k] = take;
        if (mk) mk[c] = n - take;
        left -= take;
      }
      total[k] = cap;
    }
    let far = 0;
    let rev = 0;
    for (let c = 0; c < C; c++) {
      far += served[c * K + k] * distKm[c * K + k];
      rev += served[c * K + k] * priceCell[c * K + k];
    }
    revenue[k] = rev;
    cost[k] = (snaps[k].daily ?? snaps[k].staff * WAGE) + snaps[k].depots.length * BALANCE.depotCost + far * DIST_COST;
  }
  return { day, ids: snaps.map((s) => s.id), served, revenue, cost, total, lost, demand, miss };
}

// ---- 1 日進める ----

/** 割り振りの覚え（履歴の 1 日ごと。同じ日の形なら同じ割り振り）。前の日の縄張りを毎日作るため */
const allocMemo = new WeakMap<HistoryDay, DayAlloc>();

/** 履歴の 1 日の割り振り（覚えがあればそれを使う） */
function allocOf(arena: Arena, s: EconomyState, h: HistoryDay): DayAlloc {
  let a = allocMemo.get(h);
  if (!a) {
    a = allocate(arena, h.snaps, h.day, s.seed, h.home);
    allocMemo.set(h, a);
  }
  return a;
}

/** end の日に締めた縄張りの、丁目ごとの持ち主の業者の id（無し・個人は null。地元の強み。草案 19.2、R11 a） */
function ownersAt(arena: Arena, s: EconomyState, end: number): (string | null)[] | null {
  if (HANDS.homeFactor === 1 || !s.history.some((h) => h.day <= end && h.day > end - MONTH)) return null;
  // 同じ形（日・履歴の終わり・業者・自分の配達の件数）なら前の答えを使う（見込みの計算で何度も呼ぶため）
  let n = 0;
  for (const d of s.player.days) if (d.day <= end) for (const v of Object.values(d.counts)) n += v;
  const key = `${end}|${active(s).map((c) => c.id).join(",")}|${n}|${BALANCE.turfDays}`;
  const last = s.history.at(-1);
  const memo = ownersMemo.get(s);
  if (memo && memo.key === key && memo.last === last) return memo.out;
  const cache = new Map<number, DayAlloc>();
  for (const h of s.history) if (h.day <= end && h.day > end - MONTH) cache.set(h.day, allocOf(arena, s, h));
  const t = territory(arena, s, end, cache);
  const out = Array.from(t.owner, (e) => (e < 0 || t.entities[e].id === SELF ? null : t.entities[e].id));
  ownersMemo.set(s, { key, last, out });
  return out;
}
const ownersMemo = new WeakMap<EconomyState, { key: string; last: HistoryDay | undefined; out: (string | null)[] }>();

/** end の日に締めた縄張りで、業者ごとに持っていた丁目の名前（地元の強み） */
export function homesAt(arena: Arena, s: EconomyState, end: number): Map<string, string[]> {
  const out = new Map<string, string[]>();
  ownersAt(arena, s, end)?.forEach((id, c) => {
    if (!id) return;
    const l = out.get(id);
    if (l) l.push(arena.chomes[c].name);
    else out.set(id, [arena.chomes[c].name]);
  });
  return out;
}

/** 地元の強みの持ち主を、その日の業者の並び ids に合わせて HistoryDay.home の形にする（持ち主が無ければ undefined） */
export function homeCode(arena: Arena, s: EconomyState, end: number, ids: string[]): string | undefined {
  const own = ownersAt(arena, s, end);
  if (!own) return undefined;
  const at = new Map(ids.map((id, k) => [id, k]));
  let any = false;
  const code = own
    .map((id) => {
      const k = id === null ? undefined : at.get(id);
      if (k === undefined || k >= 26) return ".";
      any = true;
      return String.fromCharCode(97 + k);
    })
    .join("");
  return any ? code : undefined;
}

function snapOf(st: EconomyState, c: Company, day: number): Snap {
  const s: Snap = { id: c.id, depots: [...c.depots], staff: c.staff, trust: c.trust, price: c.price, policy: c.policy };
  if (c.prices && c.depots.some((d) => priceOf(c, d) !== c.price)) s.prices = c.depots.map((d) => priceOf(c, d));
  const boost = (c.flyers ?? []).filter((f) => f.from <= day && f.until >= day && c.depots.includes(f.depot)).map((f) => f.depot);
  if (boost.length) s.boost = boost;
  if (st.player.company === c.id) {
    const fame = fameOf(st, c.id, day);
    if (Object.keys(fame).length) s.fame = fame;
  }
  if (!c.player) return s;
  const p = crewPlan(c, day);
  const out: Snap = { ...s, staff: c.crew?.length ?? 0, cap: Math.round(p.cap * 100) / 100, reach: Math.round(p.reach * 1000) / 1000, daily: p.wages + p.vehicles };
  // 働く辺りの指示: 辺りごとに、そこで働く配達員の運べる件数の割合
  if (p.cap > 0) {
    const w = new Map<string, { at: string; r: number; w: number }>();
    for (const sl of p.slots) {
      const a = workOf(c, sl.crew);
      if (!a) continue;
      const key = `${a.at}|${a.r}`;
      const e = w.get(key) ?? { ...a, w: 0 };
      e.w += sl.cap / p.cap;
      w.set(key, e);
    }
    if (w.size) out.work = [...w.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.r - b.r)).map((x) => ({ at: x.at, w: Math.round(x.w * 1000) / 1000, ...(x.r !== 1 ? { r: x.r } : {}) }));
  }
  return out;
}
const active = (s: EconomyState) => s.companies.filter((c) => c.closed === null);

/** 営業所を置く丁目を選ぶ: 注文が多く、自分の営業所から 800m 以上、ほかの業者の営業所から BALANCE.npcDepotGap（プレイヤーの業者からは playerDepotGap）以上離れた所 */
function pickDepot(arena: Arena, s: EconomyState, own: string[], salt: number): string | null {
  const taken = new Set(active(s).flatMap((c) => c.depots));
  const at = (n: string) => arena.chomes[arena.index.get(n) ?? -1];
  const pts = own.map(at).filter(Boolean);
  const mine = new Set(active(s).filter((c) => c.player).flatMap((c) => c.depots));
  const gapOf = (n: string) => (mine.has(n) ? BALANCE.playerDepotGap : BALANCE.npcDepotGap);
  const others = [...taken].filter((n) => !own.includes(n)).map((n) => ({ p: at(n), g: gapOf(n) })).filter((o) => o.p);
  let best: string | null = null;
  let bs = -Infinity;
  arena.chomes.forEach((ch, i) => {
    if (taken.has(ch.name)) return;
    let near = Infinity;
    for (const p of pts) near = Math.min(near, (p.x - ch.x) * (p.x - ch.x) + (p.z - ch.z) * (p.z - ch.z));
    // 自分の営業所から 800m 以上離す。最初の 1 つはどこでもよい
    if (pts.length && near < 800 * 800) return;
    for (const { p: o, g } of others) if ((o.x - ch.x) * (o.x - ch.x) + (o.z - ch.z) * (o.z - ch.z) < g * g) return;
    const score = ch.base * (0.6 + 0.8 * hashUnit(s.seed ^ 0xd3f, i, salt)) * (isVacant(s, ch.name, s.day + 1) ? 1.6 : 1);
    if (score > bs) {
      bs = score;
      best = ch.name;
    }
  });
  return best;
}

/** NPC が営業所を置ける丁目か: 空いていて、ほかの業者の営業所から BALANCE.npcDepotGap（プレイヤーの業者からは playerDepotGap）以上離れている */
function depotFree(arena: Arena, s: EconomyState, own: string[], name: string): boolean {
  const ch = arena.chomes[arena.index.get(name) ?? -1];
  if (!ch) return false;
  for (const c of active(s))
    for (const d of c.depots) {
      if (d === name) return false;
      if (own.includes(d)) continue;
      const o = arena.chomes[arena.index.get(d) ?? -1];
      const g = c.player ? BALANCE.playerDepotGap : BALANCE.npcDepotGap;
      if (o && (o.x - ch.x) * (o.x - ch.x) + (o.z - ch.z) * (o.z - ch.z) < g * g) return false;
    }
  return true;
}

/** 廃業にする: 速報に出し、営業所を空き営業所として残す（3.4） */
function closeCompany(s: EconomyState, c: Company, day: number) {
  c.closed = day;
  pushNews(s, { day, kind: "closed", co: c.id, mine: c.player || s.player.company === c.id, chomes: [...c.depots], text: `${c.name}が廃業（${c.reason}）${c.depots.length ? `。${c.depots.join("・")}の営業所が空いた（${RIVAL.vacantDays} 日）` : ""}` });
  leaveVacant(s, c, day);
}

function newCompany(arena: Arena, s: EconomyState, day: number, kind: CompanyKind, focus: Focus = "town", style?: AppStyle): Company | null {
  const used = new Set(active(s).map((c) => c.name));
  const usedColors = new Set(active(s).map((c) => c.color));
  const serial = s.serial++;
  const start = hash(s.seed ^ 0x4a3e, serial) % COMPANY_NAMES.length;
  let name: string | null = null;
  for (let i = 0; i < COMPANY_NAMES.length; i++) {
    const k = (start + i) % COMPANY_NAMES.length;
    if (!used.has(COMPANY_NAMES[k])) {
      name = COMPANY_NAMES[k];
      break;
    }
  }
  const color = COMPANY_COLORS.find((c) => !usedColors.has(c)) ?? null;
  if (!name || !color) return null;
  const u = (a: number) => hashUnit(s.seed ^ 0x4a3f, serial, a);
  const policy: Policy = u(1) < 0.34 ? "cheap" : u(1) < 0.67 ? "fast" : "wide";
  const temper = newTemper(serial);
  const [depotN, staff, cash] = kind === "large" ? [4, 24 + Math.floor(u(2) * 7), 3_000_000] : kind === "mid" ? [2, 8 + Math.floor(u(2) * 4), 800_000] : [1, 2 + Math.floor(u(2) * 2), 300_000];
  const c: Company = {
    id: `c${serial}`,
    name,
    color,
    policy,
    depots: [],
    staff,
    cash,
    trust: policy === "fast" ? 1.1 : 1,
    price: Math.round(BASE_PRICE * (policy === "cheap" ? 0.9 : policy === "fast" ? 1.1 : 1)),
    opened: day,
    closed: null,
    profit: 0,
    negDays: 0,
    lowDays: 0,
    temper,
    focus,
    ...(style ? { style } : {}),
  };
  // 得意の業態の元手（業態の草案 B-3）: 運輸は軽バン、長距離は 2 トン
  const k = kind === "large" ? 2 : kind === "mid" ? 1 : 0;
  if (LINE_RULES[focus].startCars[k]) c.isleCars = { van: LINE_RULES[focus].startCars[k] };
  if (LINE_RULES[focus].startTrucks[k]) c.fleet = { truck: LINE_RULES[focus].startTrucks[k] };
  for (let i = 0; i < depotN; i++) {
    const d = pickDepot(arena, s, c.depots, serial * 16 + i);
    if (d) c.depots.push(d);
  }
  return c.depots.length ? c : null;
}

/**
 * 始めの並び: 島の出前アプリ 4 つ（大手 2・中堅 2。大手は総合、中堅は町の配達。アプリの奪い合いの草案 A-0。2026-12-03）。
 * 得意は大手が都心の出前・島全般、中堅が個人の頼み事・遠距離（13 章。app-style.ts の LINEUP_STYLES）
 */
export const APP_LINEUP: readonly { kind: CompanyKind; focus: Focus; style?: AppStyle }[] = [
  { kind: "large", focus: "mixed", style: LINEUP_STYLES[0] },
  { kind: "large", focus: "mixed", style: LINEUP_STYLES[1] },
  { kind: "mid", focus: "town", style: LINEUP_STYLES[2] },
  { kind: "mid", focus: "town", style: LINEUP_STYLES[3] },
];
/** 前の並び: 8 社（大手 2・中堅 3・個人 3。得意は lines.ts の START_FOCUS）。仕組みの検査で使う */
export const OLD_LINEUP: readonly { kind: CompanyKind; focus: Focus }[] = (["large", "large", "mid", "mid", "mid", "solo", "solo", "solo"] as CompanyKind[]).map((kind, i) => ({ kind, focus: START_FOCUS[i] }));

/** 新しい経済を作る。始めの日の 1 か月前から進めて、始めから縄張りがある状態にする */
export function createEconomy(arena: Arena, seed: number, today: number, lineup: readonly { kind: CompanyKind; focus: Focus; style?: AppStyle }[] = APP_LINEUP): EconomyState {
  const s: EconomyState = { v: 1, seed, day: today - MONTH - 1, serial: 0, lastOpen: -1e9, companies: [], history: [], player: { company: null, days: [] } };
  if (lineup.length !== OLD_LINEUP.length) s.target = lineup.length;
  for (const { kind, focus, style } of lineup) {
    const c = newCompany(arena, s, s.day, kind, focus, style);
    if (c) s.companies.push(c);
  }
  advance(arena, s, today - 1);
  return s;
}

/** 長距離の取り合いに渡す数値（hauls.ts。業態の草案 B-1） */
export function haulCtx(): HaulCtx {
  return {
    max: (c) => lineCap(c, "hauls", kindOf),
    focus: focusOf,
    ratio: bidRatioOf,
    spare: (c) => (!c.player && focusOf(c) === "long" ? 1 : 0),
    truckFor: (tons) => TRUCK_KINDS.find((v) => (VEHICLES[v].tons ?? 0) >= tons) ?? "t10",
    spec: (v) => ({ price: VEHICLES[v].price, daily: VEHICLES[v].daily, fuel: VEHICLES[v].fuel ?? 40 }),
    wage: WAGE,
    month: MONTH,
    dayMs: DAY_MS,
  };
}

/** 島内の運輸に渡す数値（isle.ts。業態の草案 B-2） */
export function isleCtx(): IsleCtx {
  return {
    month: MONTH,
    wage: WAGE,
    spec: (v) => ({ price: VEHICLES[v].price, daily: VEHICLES[v].daily }),
    npcMax: (c) => lineCap(c, "isle", kindOf),
    focus: focusOf,
    temperOf,
    freeCrew: (c) => Math.max(0, (c.crew?.length ?? 0) - runsOf(c)),
  };
}

/** 島内の運輸を始められるか（できなければ理由）。中堅から（業態の草案 2 章） */
export function isleCheck(c: Company): string | null {
  return kindOf(c.staff) === "solo" ? L(`島内の運輸は中堅（配達員 ${BALANCE.kindStaff[0]} 人）から。今 ${c.staff} 人`, `Island transport needs Mid-size (${BALANCE.kindStaff[0]} couriers). Now ${c.staff}`) : null;
}

/** 運輸に回す車の数を決める（空いた車と、運転手に回せる配達員の数まで。業態の草案 B-2）。減らすのはいつでもできる */
export function setIsleCars(c: Company, v: IsleCar, n: number): boolean {
  if (n > (c.isleCars?.[v] ?? 0) && isleCheck(c)) return false;
  const spare = (c.fleet?.[v] ?? 0) - (drivesFleet(c, v) ? 1 : 0);
  const other = isleCarsOf(c) - (c.isleCars?.[v] ?? 0);
  const crew = Math.max(0, (c.crew?.length ?? 0) - runsOf(c) - other);
  const k = Math.max(0, Math.min(n, spare, crew));
  if (k === (c.isleCars?.[v] ?? 0) && n !== k) return false;
  const cars = { ...(c.isleCars ?? {}), [v]: k };
  if (!cars[v]) delete cars[v];
  if (Object.keys(cars).length) c.isleCars = cars;
  else delete c.isleCars;
  return k === n;
}

const HAUL_TEMPER_RATIO = (c: Company) => HAUL_TEMPER[temperOf(c)].ratio;

/** その日の申し込みを締める: プレイヤーが取っていない物は、点のいちばん高い NPC が取る（手を挙げた NPC が無ければ流れる） */
function awardDay(s: EconomyState, day: number, ctx: HaulCtx) {
  for (let i = 0; i < HAUL.offers; i++) {
    const b = offerBase(s.seed, day, i);
    const got = awardOf(s, b.id);
    const bids = npcBids(s, day, b, ctx, temperOf);
    // 入札の結果で、長距離・総合の NPC は運賃の割合を動かす（負けると下げ、勝つと戻す。業態の草案 B-3）
    const winner = got && !got.lost ? got.co : bids[0]?.id;
    for (const x of bids) {
      const o = s.companies.find((y) => y.id === x.id);
      if (o) bidResult(o, HAUL_TEMPER_RATIO(o), x.id === winner);
    }
    if (got && !got.lost) continue;
    const w = bids[0];
    const c = w && s.companies.find((x) => x.id === w.id);
    if (!c) continue;
    const h = npcTake(c, day, b, w.ratio, ctx);
    if (!got) pushAward(s, { id: b.id, day, co: c.id });
    pushNews(s, { day, kind: "haul", co: c.id, mine: !!got, text: `${c.name}が${b.shipper}の${b.cargo}の便を取った（1 日 ${b.loads} 便${b.big ? "・大口" : ""}・1 便 ${Math.round(h.rate / 1000).toLocaleString("ja-JP")} 千円）` });
  }
}

/** NPC の営業所の上限（大きさと得意の小さい方。運輸・長距離が得意の NPC は大きさに運転手も数える） */
const npcDepotMax = (c: Company) => {
  const k = kindOf(focusOf(c) === "town" || focusOf(c) === "mixed" ? c.staff : npcSize(c));
  return Math.min(k === "large" ? 8 : k === "mid" ? 4 : 2, LINE_RULES[focusOf(c)].depotMax);
};

/** 1 日進める（その日の割り振りを返す） */
export function stepDay(arena: Arena, s: EconomyState, frozen = false): DayAlloc {
  const day = s.day + 1;
  // 長距離の申し込みは、その日の業者の形のまま締める（プレイヤーの入札と同じ形。業態の草案 B-1）
  const hctx = haulCtx();
  if (!frozen) awardDay(s, day, hctx);
  const list = active(s);
  // 地元の強み: 前の日に締めた縄張りの持ち主（草案 19.2、R11 a）
  const snaps = list.map((c) => snapOf(s, c, day));
  const home = homeCode(arena, s, day - 1, snaps.map((x) => x.id));
  const today: HistoryDay = home ? { day, snaps, home } : { day, snaps };
  const a = allocate(arena, snaps, day, s.seed, home);
  allocMemo.set(today, a);
  // 島内の運輸（業態の草案 B-2）: 業者の形は締めの前のまま。プレイヤーの車と運転手の費用は収支の費用に入っている
  const isle = isleDay(arena, s, day, isleCtx(), frozen);
  const pd = s.player.days.find((x) => x.day === day);
  list.forEach((c, k) => {
    const ib = isle.get(c.id);
    const profit = a.revenue[k] - a.cost[k] + (c.player ? 0 : haulDay(s.seed, c, day, hctx)) + (ib ? ib.sales - ib.cost : 0);
    c.cash = Math.round(c.cash + profit);
    c.profit = Math.round(c.profit * 0.7 + profit * 0.3);
    const cap = snaps[k].cap ?? c.staff * PER_STAFF;
    const util = (a.total[k] + a.lost[k]) / Math.max(1, cap);
    // あふれると遅れが出て信頼が下がる。余裕があれば少しずつ戻る
    if (a.total[k] + a.lost[k] > 0) c.trust = Math.min(1.5, Math.max(0.5, c.trust + (a.lost[k] > 0 ? -0.03 * Math.min(1, a.lost[k] / Math.max(1, a.total[k])) : 0.004)));
    // プレイヤーが自分で届けた分もシェアに入れる
    let ownCount = 0;
    if (pd) for (const [key, n] of Object.entries(pd.counts)) if (key.startsWith(`${c.id}|`)) ownCount += n;
    const share = (a.total[k] + ownCount) / Math.max(1, a.demand);
    c.negDays = c.cash < 0 ? c.negDays + 1 : 0;
    // 運輸・長距離が得意の NPC は、町の配達の取り分が低くても廃業しない（業態の草案 B-3）
    c.lowDays = share < LOW_SHARE && (c.player || LINE_RULES[focusOf(c)].lowShare) ? c.lowDays + 1 : 0;
    if (c.player) {
      const p = crewPlan(c, day);
      const f = c.freight?.find((x) => x.day === day);
      c.freight = (c.freight ?? []).filter((x) => x.day > day);
      c.ledger = [
        ...(c.ledger ?? []),
        {
          day,
          sales: Math.round(a.revenue[k]),
          served: Math.round(a.total[k]),
          lost: Math.round(a.lost[k]),
          own: Math.round((pd?.sales[c.id] ?? 0) + (pd?.isle?.[c.id] ?? 0)),
          ownCount,
          wages: p.wages,
          depots: c.depots.length * BALANCE.depotCost,
          vehicles: p.vehicles,
          dist: Math.round(a.cost[k] - p.wages - p.vehicles - c.depots.length * BALANCE.depotCost),
          fsales: Math.round(f?.sales ?? 0),
          fuel: Math.round(f?.fuel ?? 0),
          fee: Math.round(f?.fee ?? 0),
          trips: f?.trips ?? 0,
          late: f?.late ?? 0,
          dropped: f?.dropped ?? 0,
          cash: c.cash,
          isales: ib?.sales ?? 0,
          iloads: Math.round((c.isled?.find((r) => r.day === day)?.loads ?? 0) * 10) / 10,
        },
      ].slice(-LEDGER_DAYS);
      // 正社員の応募は 3 日見えるので、雇った・断った人の id はその間残す（staff.ts の FULL.show）
      c.taken = (c.taken ?? []).filter((id) => applicantDay(id) >= day - 3);
      // 求人・面接待ちの期限（面接待ちの切れた人はほかの会社に決めた。雇用の草案 5.2）
      if (c.ads) c.ads = c.ads.filter((x) => x.until >= day);
      for (const iv of c.interviews ?? []) if (iv.until < day) pushNews(s, { day, kind: "hire", co: c.id, text: L(`${crewName(s.seed, iv.id).ja}さんはほかの会社に決めた（面接の期限切れ）`, `${crewName(s.seed, iv.id).en} took another job (interview expired)`) });
      if (c.interviews) c.interviews = c.interviews.filter((x) => x.until >= day);
      // 土地読み（3.3）と、前の保存の枠の外の人（H8: 枠を超えた分が無くなれば外す）
      pickZones(arena, s, c, a, k, day);
      if (c.legacy && teamsOf({ ...c, legacy: false }).idle.length === 0) delete c.legacy;
      // 経営者が来ない（17.5・21.1 の 39）: 1 か月で配達員が減り始め、2 か月で廃業
      const away = day - (c.seen ?? day);
      if (away > MONTH && c.crew?.length) {
        c.crew.pop();
        c.staff = c.crew.length;
      }
      if (away > 2 * MONTH) c.reason = "経営者が 2 か月来なかった";
    }
    if (c.negDays >= BALANCE.closeDays) c.reason = `資金がマイナスのまま ${BALANCE.closeDays === MONTH ? "1 か月" : `${BALANCE.closeDays} 日`}`;
    else if (c.lowDays >= BALANCE.closeDays) c.reason = `シェア 0.5% 未満のまま ${BALANCE.closeDays === MONTH ? "1 か月" : `${BALANCE.closeDays} 日`}`;
    if (c.reason) {
      c.closed = day;
      closeCompany(s, c, day);
      return;
    }
    if (frozen || c.player) return;
    const kind0 = kindOf(c.staff);
    const u = (salt: number) => hashUnit(s.seed ^ 0x9c0, hashString(c.id), day, salt);
    // 配達員: 運びきれない・余裕がない時は増やし、暇なら減らす
    // 配達員: 忙しくて儲かっていれば増やし、暇か赤字なら減らす
    // 配達員の上限は得意で変わる（運輸・長距離が得意の NPC は町の配達を広げすぎない。業態の草案 B-3）
    const staffMax = Math.min(BALANCE.npcStaffMax, LINE_RULES[focusOf(c)].staffMax);
    if (util > 0.9 && c.profit > 0 && c.cash > WAGE * 20 && c.staff < staffMax) c.staff += kindOf(c.staff) === "large" && u(1) < 0.5 ? 2 : 1;
    else if ((util < BALANCE.shrinkUtil || c.profit < 0 || c.staff > staffMax) && c.staff > 1 && u(2) < 0.5) c.staff -= 1;
    // 営業所: 資金に余裕があり忙しければ増やす。資金が尽きたら、2 つ以上あれば 1 つ閉じる
    const kind = kindOf(c.staff);
    const depotCash = kind === "large" ? 1_500_000 : kind === "mid" ? 600_000 : 400_000;
    // 運輸が得意の NPC は、町の配達の伸びでは出店しない（荷主の近くに出る。lines.ts の lineStep）
    const depotMax = focusOf(c) === "island" ? 0 : npcDepotMax(c);
    if (c.cash > depotCash && util > 0.8 && c.profit > 0 && c.depots.length < depotMax && u(3) < 0.15) {
      const d = pickDepot(arena, s, c.depots, day);
      if (d) {
        c.cash -= isVacant(s, d, day) ? RIVAL.depotPrice * RIVAL.vacantFactor : RIVAL.depotPrice;
        c.depots.push(d);
        if (s.vacant) s.vacant = s.vacant.filter((v) => v.chome !== d);
        pushNews(s, { day, kind: "depot", co: c.id, chomes: [d], text: `${c.name}が${d}に営業所` });
      }
    } else if (c.cash < 0 && c.depots.length > 1 && u(4) < 0.2) {
      const d = c.depots.pop()!;
      pushNews(s, { day, kind: "depotClose", co: c.id, chomes: [d], text: `${c.name}が${d}の営業所を閉じた` });
    }
    const kind1 = kindOf(c.staff);
    // 区分の境目で行き来する時に毎日出さない（同じ業者は 7 日に 1 行）
    if (kind1 !== kind0 && !(s.news ?? []).some((n) => n.kind === "kind" && n.co === c.id && n.day > day - WEEK)) pushNews(s, { day, kind: "kind", co: c.id, text: `${c.name}が${KIND_LABELS[kind1]}に（配達員 ${c.staff} 人）` });
  });
  // NPC の争い（経営と縄張り争いの草案 3 章。rivals.ts）。退く・身売りで営業所が無くなった業者は廃業
  if (!frozen) {
    const h7 = s.history.find((x) => x.day === day - WEEK);
    const hl = RIVAL.pressLong > 0 ? s.history.find((x) => x.day === day - RIVAL.longDays) : undefined;
    rivalStep(arena, s, a, h7 ? allocOf(arena, s, h7) : null, day, {
      pastLong: hl ? allocOf(arena, s, hl) : null,
      depotOk: (c, n) => depotFree(arena, s, c.depots, n),
      depotMax: npcDepotMax,
      closeDays: BALANCE.closeDays,
    });
    // 業態ごとの手（業態の草案 B-3。lines.ts）
    lineStep(arena, s, day, { kindOf, depotOk: (c, n) => depotFree(arena, s, c.depots, n), depotMax: npcDepotMax, depotPrice: RIVAL.depotPrice, truckPrice: VEHICLES.truck.price, buffer: HAUL.npcBuffer });
    for (const c of active(s)) if (c.reason && !c.player) closeCompany(s, c, day);
  }
  // 新しい業者（数が目安より少なく、前の開業から 2 週あいていれば。場の運べる量が注文の 1.3 倍を超えていれば出さない）
  const capAll = active(s).reduce((p, c) => p + (c.player ? (snaps.find((x) => x.id === c.id)?.cap ?? 0) : c.staff * PER_STAFF), 0);
  if (!frozen && capAll < 1.3 * a.demand && active(s).length < Math.min(MAX_COMPANIES, s.target ?? TARGET_COMPANIES) && day - s.lastOpen >= 2 * WEEK && hashUnit(s.seed ^ 0x0be, day) < 0.3) {
    // 出前アプリの経済（target がある）では、開いているアプリに無い得意で出す（13 章）
    const c = newCompany(arena, s, day, "solo", nextFocus(s), s.target ? nextStyle(active(s).map((x) => x.style), s.serial) : undefined);
    if (c) {
      s.companies.push(c);
      s.lastOpen = day;
      pushNews(s, { day, kind: "opened", co: c.id, chomes: [...c.depots], text: `${c.name}が開業（${c.depots.join("・")}、配達員 ${c.staff} 人）` });
    }
  }
  s.history.push(today);
  while (s.history.length > MONTH) s.history.shift();
  // 廃業して 2 か月たった業者は記録から外す
  s.companies = s.companies.filter((c) => c.closed === null || day - c.closed < 2 * MONTH);
  s.day = day;
  return a;
}

/**
 * until の日まで進める。CATCHUP_FULL より前の分は、営業所・配達員を変えずに進める（資金・信頼・廃業だけ動く）
 */
export function advance(arena: Arena, s: EconomyState, until: number, before?: (day: number) => void): number {
  let n = 0;
  while (s.day < until) {
    before?.(s.day + 1);
    stepDay(arena, s, until - s.day > CATCHUP_FULL);
    n++;
  }
  return n;
}

// ---- プレイヤーの配達 ----

/** プレイヤーが届けた（届け先の丁目・報酬）を記録する。所属・経営の業者があれば、期限内なら信頼が少し上がり、遅れると下がる（21.2） */
/** 届けた注文の種類を数える（独立した自分のアプリの得意。アプリの奪い合いの草案 13 章）。cls は app-style.ts の classifyOrder */
export function recordStyle(s: EconomyState, day: number, cls: AppStyle) {
  let d = s.player.days.find((x) => x.day === day);
  if (!d) {
    d = { day, counts: {}, sales: {} };
    s.player.days.push(d);
    s.player.days.sort((a, b) => a.day - b.day);
    while (s.player.days.length && s.player.days[0].day <= day - MONTH) s.player.days.shift();
  }
  const st = (d.styles ??= {});
  st[cls] = (st[cls] ?? 0) + 1;
}

/** 直近 1 か月に届けた注文の種類ごとの件数 */
export function styleCountsOf(s: EconomyState, day: number): Partial<Record<AppStyle, number>> {
  const out: Partial<Record<AppStyle, number>> = {};
  for (const d of s.player.days)
    if (d.day > day - MONTH && d.day <= day && d.styles) for (const [k, n] of Object.entries(d.styles) as [AppStyle, number][]) out[k] = (out[k] ?? 0) + n;
  return out;
}

/**
 * 自転車で期限内に届けた時の、業者の信頼（評価）の上がり方の倍率【初期値】。2026-12-03 のユーザーの指定
 * 「車が楽すぎる。まず自転車の利点を足す」で、自転車の配達は評価が付きやすくした（車は 1 倍のまま）
 */
export const BIKE_TRUST = 2;

export function recordPlayer(s: EconomyState, day: number, chome: string, reward: number, late = false, isle?: { arena: Arena; from: { x: number; z: number } }, bike = false) {
  const gain = BALANCE.rideTrust * (bike ? BIKE_TRUST : 1);
  let d = s.player.days.find((x) => x.day === day);
  if (!d) {
    d = { day, counts: {}, sales: {} };
    s.player.days.push(d);
    s.player.days.sort((a, b) => a.day - b.day);
    while (s.player.days.length && s.player.days[0].day <= day - MONTH) s.player.days.shift();
  }
  const co = s.player.company ?? "self";
  const c = s.companies.find((x) => x.id === s.player.company && x.closed === null);
  // 運輸の荷（業態の草案 B-2）: 丁目の件数・地元の評判には入れず、運輸の売上と、受け取りに近い荷主との取引に入れる
  if (isle) {
    (d.isle ??= {})[co] = (d.isle[co] ?? 0) + reward;
    const sh = shipperNear(isle.arena, s.seed, isle.from);
    if (c && sh) {
      const t = Math.round(Math.min(1, Math.max(0, (c.ties?.[sh.id] ?? 0) + (late ? -ISLE.ownTie : ISLE.ownTie))) * 1000) / 1000;
      c.ties = { ...(c.ties ?? {}), [sh.id]: t };
      if (!t) delete c.ties[sh.id];
    }
    if (c) c.trust = Math.min(1.5, Math.max(0.5, c.trust + (late ? -0.01 : gain)));
    return;
  }
  const key = `${co}|${chome}`;
  d.counts[key] = (d.counts[key] ?? 0) + 1;
  d.sales[co] = (d.sales[co] ?? 0) + reward;
  if (!late) (d.ontime ??= {})[key] = (d.ontime[key] ?? 0) + 1;
  if (c) c.trust = Math.min(1.5, Math.max(0.5, c.trust + (late ? -0.01 : gain)));
}

/**
 * 地元の評判（草案 5.3）: 業者 co で期限内に届けた件数を、届け先の丁目ごとに直近 HANDS.fameDays 日で数え、
 * 1 件 HANDS.famePer、丁目ごとに HANDS.fameMax まで（丁目 → 上乗せ）
 */
export function fameOf(s: EconomyState, co: string, day: number): Record<string, number> {
  const out: Record<string, number> = {};
  const pre = `${co}|`;
  for (const d of s.player.days) {
    if (d.day > day || d.day <= day - HANDS.fameDays || !d.ontime) continue;
    for (const [k, n] of Object.entries(d.ontime)) {
      if (!k.startsWith(pre)) continue;
      const ch = k.slice(pre.length);
      out[ch] = Math.min(HANDS.fameMax, Math.round(((out[ch] ?? 0) + n * HANDS.famePer) * 1000) / 1000);
    }
  }
  return out;
}

// ---- 縄張りと順位 ----

export const SELF = "self";

/**
 * 業態（業態の草案 2 章）: 町の配達（自転車・バイクの配達）、島内の運輸（B-2 で足す。今は 0）、長距離（便の運賃）。
 * 業者の業態は 1 か月の売上の割合で決まる（LINE_SHARE 以上を占める業態、どれも届かなければ総合。売上が無ければ町の配達）
 */
export type Line = "town" | "island" | "long";
export const LINES: Line[] = ["town", "island", "long"];
export type LineTag = Line | "mixed";
export const LINE_LABELS: Record<LineTag, string> = { town: "町の配達", island: "島内の運輸", long: "長距離", mixed: "総合" };
export const LINE_SHARE = 0.6;

/** 業態ごとの売上（直近 1 週・1 か月。円）から業態を決める。割合の比べは掛け算だけで行う */
export function lineOf(by: Record<Line, { week: number; month: number }>): LineTag {
  const total = LINES.reduce((p, l) => p + by[l].month, 0);
  if (total <= 0) return "town";
  for (const l of LINES) if (by[l].month >= LINE_SHARE * total) return l;
  return "mixed";
}

export interface Entity {
  id: string;
  name: string;
  color: string;
  kind: CompanyKind | "player";
  staff: number;
  /** 直近 1 週・1 か月の売上 (円)。全部の業態の合計（業態の草案 B-0） */
  salesWeek: number;
  salesMonth: number;
  /** 業態ごとの売上（直近 1 週・1 か月。円） */
  byLine: Record<Line, { week: number; month: number }>;
  /** 業態（lineOf） */
  line: LineTag;
  /** 持っている丁目の数と面積 (m²) */
  chomes: number;
  area: number;
}

export interface Territory {
  /** 窓の終わりの日 */
  day: number;
  /** 丁目ごとの持ち主（entities の番号。−1 は無し） */
  owner: Int16Array;
  /**
   * 丁目ごとの、自分（所属・経営の業者。個人の時は無し）の件数の取り分（0〜1。直近 BALANCE.turfDays 日に件数の無い丁目は NaN）と、
   * 件数のある丁目のならし。配達アプリに自分のアプリの注文が来る割合に使う（app-orders.ts。アプリの奪い合いの草案 19 章）
   */
  mine?: { share: Float32Array; avg: number };
  /** 丁目ごとの 2 番手（entities の番号。−1 は無し）と、1 番・2 番の件数（直近 1 か月。接戦を見る。news.ts） */
  runner: Int16Array;
  lead: Float32Array;
  second: Float32Array;
  entities: Entity[];
}

/**
 * 縄張りと順位を計算する。end の日までの直近 1 か月（end も含む）。allocs は日ごとの割り振り（無い日は history から作る）。
 * プレイヤーの配達は所属の業者（無ければ「あなた（個人）」）に足す
 */
export function territory(arena: Arena, s: EconomyState, end: number, cache: Map<number, DayAlloc>, playerName = "あなた（個人）"): Territory {
  const ents: Entity[] = [];
  const at = new Map<string, number>();
  const add = (id: string, name: string, color: string, kind: Entity["kind"], staff: number) => {
    at.set(id, ents.length);
    ents.push({ id, name, color, kind, staff, salesWeek: 0, salesMonth: 0, byLine: { town: { week: 0, month: 0 }, island: { week: 0, month: 0 }, long: { week: 0, month: 0 } }, line: "town", chomes: 0, area: 0 });
  };
  // NPC の従業員には便の運転手（トラックの台数）と運輸の車の運転手を足す
  for (const c of active(s)) add(c.id, c.name, c.color, kindOf(c.staff), c.staff + (s.player.company === c.id ? 1 : 0) + (c.hauls ?? []).reduce((p, h) => p + (h.from <= end && end <= h.until ? h.trucks : 0), 0) + (c.player ? 0 : isleCarsOf(c)));
  // 経営している間は「あなた（個人）」を並べない
  if (!ownCompany(s)) add(SELF, playerName, "#ffffff", "player", 0);
  const C = arena.chomes.length;
  const E = ents.length;
  const count = new Float64Array(C * E);
  // 件数を数える窓（BALANCE.turfDays）。売上は 1 か月のまま
  const turfFrom = end - Math.max(1, Math.min(MONTH, BALANCE.turfDays));
  for (const h of s.history) {
    if (h.day > end || h.day <= end - MONTH) continue;
    let a = cache.get(h.day);
    if (!a) {
      a = allocate(arena, h.snaps, h.day, s.seed, h.home);
      cache.set(h.day, a);
    }
    a.ids.forEach((id, k) => {
      const e = at.get(id);
      if (e === undefined) return;
      if (h.day > turfFrom) for (let c = 0; c < C; c++) count[c * E + e] += a.served[c * a.ids.length + k];
      ents[e].byLine.town.month += a.revenue[k];
      if (h.day > end - WEEK) ents[e].byLine.town.week += a.revenue[k];
    });
  }
  for (const d of s.player.days) {
    if (d.day > end || d.day <= end - MONTH) continue;
    for (const [key, n] of Object.entries(d.counts)) {
      const bar = key.indexOf("|");
      const e = at.get(key.slice(0, bar));
      const c = arena.index.get(key.slice(bar + 1));
      if (e === undefined || c === undefined || d.day <= turfFrom) continue;
      count[c * E + e] += n;
    }
    for (const [id, yen] of Object.entries(d.sales)) {
      const e = at.get(id);
      if (e === undefined) continue;
      ents[e].byLine.town.month += yen;
      if (d.day > end - WEEK) ents[e].byLine.town.week += yen;
    }
    // 自分で運んだ運輸の荷（業態の草案 B-2）
    for (const [id, yen] of Object.entries(d.isle ?? {})) {
      const e = at.get(id);
      if (e === undefined) continue;
      ents[e].byLine.island.month += yen;
      if (d.day > end - WEEK) ents[e].byLine.island.week += yen;
    }
  }
  // 長距離の便の運賃（締めた日は収支、締める前の日は freight。業態の草案 B-0）
  for (const c of active(s)) {
    const e = at.get(c.id);
    if (e === undefined) continue;
    const add = (day: number, yen: number) => {
      if (day > end || day <= end - MONTH || !yen) return;
      ents[e].byLine.long.month += yen;
      if (day > end - WEEK) ents[e].byLine.long.week += yen;
    };
    for (const l of c.ledger ?? []) add(l.day, l.fsales);
    for (const f of c.freight ?? []) if (f.day > s.day) add(f.day, f.sales);
    for (const h of c.hauled ?? []) add(h.day, h.sales);
    // 島内の運輸（業態の草案 B-2）
    for (const r of c.isled ?? []) {
      if (r.day > end || r.day <= end - MONTH) continue;
      ents[e].byLine.island.month += r.sales;
      if (r.day > end - WEEK) ents[e].byLine.island.week += r.sales;
    }
  }
  // 自分のアプリの丁目ごとの取り分（個人の時は作らない）
  let mine: Territory["mine"];
  const me = s.player.company ? at.get(s.player.company) : undefined;
  if (me !== undefined) {
    const share = new Float32Array(C).fill(NaN);
    let sum = 0;
    let n = 0;
    for (let c = 0; c < C; c++) {
      let all = 0;
      for (let e = 0; e < E; e++) all += count[c * E + e];
      if (all <= 0) continue;
      share[c] = count[c * E + me] / all;
      sum += share[c];
      n++;
    }
    mine = { share, avg: n ? sum / n : 0 };
  }
  const owner = new Int16Array(C).fill(-1);
  const runner = new Int16Array(C).fill(-1);
  const lead = new Float32Array(C);
  const second = new Float32Array(C);
  for (let c = 0; c < C; c++) {
    let best = -1;
    let bv = 0;
    let next = -1;
    let nv = 0;
    for (let e = 0; e < E; e++) {
      const v = count[c * E + e];
      if (v > bv) {
        next = best;
        nv = bv;
        bv = v;
        best = e;
      } else if (v > nv) {
        nv = v;
        next = e;
      }
    }
    owner[c] = best;
    runner[c] = next;
    lead[c] = bv;
    second[c] = nv;
    if (best >= 0) {
      ents[best].chomes++;
      ents[best].area += arena.chomes[c].area;
    }
  }
  for (const e of ents) {
    for (const l of LINES) {
      e.byLine[l].week = Math.round(e.byLine[l].week);
      e.byLine[l].month = Math.round(e.byLine[l].month);
    }
    e.salesWeek = LINES.reduce((p, l) => p + e.byLine[l].week, 0);
    e.salesMonth = LINES.reduce((p, l) => p + e.byLine[l].month, 0);
    e.line = lineOf(e.byLine);
  }
  return { day: end, owner, mine, runner, lead, second, entities: ents };
}

// ---- プレイヤーの業者（D4。配達の草案 21 章） ----

/** 開業の条件（21.1 の 31）、営業所を開く費用、収支を残す日数、値段の幅【初期値】 */
export const OPEN_MONEY = 15_000;
export const OPEN_DELIVERED = 30;
export const DEPOT_OPEN = 20_000;
/** 収支を残す日数（順位の 1 か月の便の運賃に使うため 1 か月。業態の草案 B-0。前は 14 日） */
const LEDGER_DAYS = MONTH;
/** 値段の下限（R-4 で 420 → 460 円。経営と縄張り争いの草案 16 章） */
export const PRICE_MIN = 460;
export const PRICE_MAX = 680;
export const PRICE_STEP = 20;
const APPLICANTS = 3;
export const MAX_CREW = 60;

/**
 * 乗り物（21.2・22.6）。own は配達員の自前の自転車。cap・reach は町の配達（1 人 1 日の件数・届く距離）。
 * トラックは長距離の便だけ: tons は積める量（トン）、fuel は 1 km の燃料 (円)
 */
export const VEHICLES: Record<Vehicle | "own", { label: string; price: number; daily: number; cap: number; reach: number; tons?: number; fuel?: number }> = {
  own: { label: "自前の自転車", price: 0, daily: 0, cap: PER_STAFF, reach: 1 },
  ebike: { label: "電動自転車", price: 80_000, daily: 300, cap: 28, reach: 1.15 },
  moto: { label: "バイク", price: 200_000, daily: 900, cap: 34, reach: 1.4 },
  kei: { label: "軽自動車", price: 600_000, daily: 1_500, cap: 32, reach: 1.3 },
  van: { label: "軽バン", price: 900_000, daily: 2_500, cap: 40, reach: 1.3 },
  truck: { label: "2 トン", price: 500_000, daily: 2_500, cap: 0, reach: 1, tons: 2, fuel: 40 },
  t3: { label: "3 トン", price: 1_600_000, daily: 3_500, cap: 0, reach: 1, tons: 3, fuel: 50 },
  t10: { label: "10 トン", price: 5_000_000, daily: 9_000, cap: 0, reach: 1, tons: 10, fuel: 80 },
};
/** 町の配達で割り当てる順（運べる件数の多い順） */
export const VEHICLE_KINDS: Vehicle[] = ["van", "moto", "kei", "ebike"];
/** 長距離の便のトラック（積める量の少ない順） */
export const TRUCK_KINDS: TruckKind[] = ["truck", "t3", "t10"];
/** トラックも含めた全部（費用・売る・保存） */
export const ALL_VEHICLES: Vehicle[] = [...VEHICLE_KINDS, ...TRUCK_KINDS];
/** リアキャリア（配達員に渡す。自前の自転車・電動自転車の件数が 1.15 倍）【初期値】 */
export const CARRIER_PRICE = 15_000;
export const CARRIER_FACTOR = 1.15;

export const ownCompany = (s: EconomyState): Company | null => s.companies.find((c) => c.player && c.closed === null && c.id === s.player.company) ?? null;
/** プレイヤーの業者の営業所の上限（BALANCE.playerDepotMax: 個人・中堅・大手） */
export const depotMax = (staff: number) => BALANCE.playerDepotMax[kindOf(staff) === "large" ? 2 : kindOf(staff) === "mid" ? 1 : 0];
/** 土地勘（勤めた日数で 28 日までに +20%） */
export const skillOf = (c: Crew, day: number) => Math.min(0.2, (Math.max(0, day - c.since) * 0.2) / MONTH);

// ---- アルバイトと正社員・組（雇用の草案 2・3 章。2026-12-06） ----

/** 経営者の直下に置ける人数（アルバイトと正社員を合わせて。H1）【初期値案】 */
export const DIRECT_MAX = 5;

export const isFull = (m: Crew) => m.role === "full";

/** 配達員 m の組の正社員（正社員なら本人。経営者の直下のアルバイトなら null） */
export function leadOf(c: Company, m: Crew): Crew | null {
  if (isFull(m)) return m;
  if (!m.lead) return null;
  const l = c.crew?.find((x) => x.id === m.lead);
  return l && isFull(l) ? l : null;
}

export interface Teams {
  /** 経営者の直下で働く人（正社員と直下のアルバイト） */
  direct: Crew[];
  /** 正社員ごとの組（組のアルバイト） */
  teams: { lead: Crew; members: Crew[] }[];
  /** 枠に入らず働いていないアルバイト（日給は掛かる） */
  idle: Crew[];
}

/**
 * 組の形（3.1）: 正社員は直下に、アルバイトは組の正社員の統率の数まで組に入り、入らない人は直下の空きへ。
 * どこにも入らない人は働かない（前の保存の業者は、枠を超えた分も直下で働く。H8）。古く勤めた人から入る
 */
export function teamsOf(c: Company): Teams {
  const all = [...(c.crew ?? [])].sort((a, b) => a.no - b.no);
  const fulls = all.filter(isFull);
  const teams = fulls.map((lead) => ({ lead, members: [] as Crew[] }));
  const direct: Crew[] = [...fulls];
  const idle: Crew[] = [];
  const rest: Crew[] = [];
  for (const m of all) {
    if (isFull(m)) continue;
    const t = m.lead ? teams.find((x) => x.lead.id === m.lead) : undefined;
    if (t && t.members.length < (t.lead.cmd ?? 0)) t.members.push(m);
    else rest.push(m);
  }
  for (const m of rest) {
    if (direct.length < DIRECT_MAX || c.legacy) direct.push(m);
    else idle.push(m);
  }
  return { direct, teams, idle };
}

/** 新しいアルバイトの入る所: 直下に空きがあれば null、無ければ空きのある組の正社員の id。どこにも空きが無ければ undefined */
export function partSeat(c: Company): string | null | undefined {
  const t = teamsOf({ ...c, legacy: false });
  if (t.direct.length < DIRECT_MAX) return null;
  return t.teams.find((x) => x.members.length < (x.lead.cmd ?? 0))?.lead.id;
}

/** アルバイトを雇えるか（できなければ理由） */
export function partCheck(c: Company): string | null {
  if ((c.crew?.length ?? 0) >= MAX_CREW) return L(`配達員は ${MAX_CREW} 人まで`, `Up to ${MAX_CREW} couriers`);
  if (partSeat(c) === undefined) return L(`チームに空きが無い（自分のチームは ${DIRECT_MAX} 人まで。正社員を雇うと、その人のチームを作れる）`, `No room (your own team holds ${DIRECT_MAX}. Hire full-time staff to start their teams)`);
  if (c.cash < 0) return tr("資金が足りない");
  return null;
}

/** 正社員を雇えるか（できなければ理由）。正社員は経営者の直下に入る */
export function fullCheck(c: Company): string | null {
  if ((c.crew?.length ?? 0) >= MAX_CREW) return L(`配達員は ${MAX_CREW} 人まで`, `Up to ${MAX_CREW} couriers`);
  if ((c.crew ?? []).filter(isFull).length >= DIRECT_MAX) return L(`正社員は自分のチームに ${DIRECT_MAX} 人まで`, `Up to ${DIRECT_MAX} full-time staff`);
  if (c.cash < 0) return tr("資金が足りない");
  return null;
}

/**
 * 正社員を雇う（面接で採用した人。値は staff.ts の fullOffer で決める）。
 * 働いていないアルバイト、次に直下のアルバイト（新しい人から）を、統率の数まで新しい組に入れる
 */
export function addFull(c: Company, m: Crew): boolean {
  if (fullCheck(c) || m.role !== "full") return false;
  const no = c.nextNo ?? 1;
  c.nextNo = no + 1;
  const lead: Crew = { ...m, no };
  delete lead.lead;
  const t = teamsOf({ ...c, legacy: false });
  const loose = [...t.idle, ...t.direct.filter((x) => !isFull(x)).reverse()];
  for (const x of loose.slice(0, lead.cmd ?? 0)) x.lead = lead.id;
  c.crew = [...(c.crew ?? []), lead];
  c.staff = c.crew.length;
  return true;
}

/** アルバイトを経営者の直下（lead が null）か正社員の組へ移せるか（できなければ理由） */
export function moveCheck(c: Company, id: string, lead: string | null): string | null {
  const m = c.crew?.find((x) => x.id === id);
  if (!m || isFull(m)) return L("移せない", "Can't move");
  const t = teamsOf({ ...c, legacy: false, crew: (c.crew ?? []).filter((x) => x !== m) });
  if (lead === null) return t.direct.length < DIRECT_MAX ? null : L(`自分のチームは ${DIRECT_MAX} 人まで`, `Your own team holds ${DIRECT_MAX}`);
  const team = t.teams.find((x) => x.lead.id === lead);
  if (!team) return L("移せない", "Can't move");
  return team.members.length < (team.lead.cmd ?? 0) ? null : L(`このチームは ${team.lead.cmd} 人まで`, `This team holds ${team.lead.cmd}`);
}

/** アルバイトを経営者の直下か正社員の組へ移す */
export function moveCrew(c: Company, id: string, lead: string | null): boolean {
  if (moveCheck(c, id, lead)) return false;
  const m = c.crew!.find((x) => x.id === id)!;
  if (lead) m.lead = lead;
  else delete m.lead;
  return true;
}

/** 求人（雇用の草案 4.1）【初期値案】: 費用・効く日数・アルバイトの求人の応募の数と速さの幅の下 */
export const AD = { partPrice: 10_000, fullPrice: 30_000, days: WEEK, partCount: 4, partSpeedMin: 0.95 } as const;

/** その日に効いている求人 */
export const adOn = (c: Company, kind: "part" | "full", day: number) => (c.ads ?? []).find((x) => x.kind === kind && x.from <= day && x.until >= day) ?? null;

/** 土地読みで辺りを決める時に、あふれを合わせる周りの距離 (m)【初期値案】。あふれは営業所から遠い所に出るので、指示できる 1.5km の内から届くよう広めに */
const ZONE_R = 800;

/** 土地読み（3.3）: 指示の無い組の働く辺りを、その日のあふれ（1 段から）と、7 日前より取り分の下がった丁目（2 段から）で決める */
function pickZones(arena: Arena, s: EconomyState, c: Company, a: DayAlloc, k: number, day: number) {
  const leads = (c.crew ?? []).filter(isFull).sort((x, y) => x.no - y.no);
  if (!leads.length) return;
  const C = arena.chomes.length;
  const K = a.ids.length;
  const miss = a.miss?.[k] ?? null;
  let drop: Float64Array | null = null;
  if (leads.some((m) => (m.read ?? 0) >= 2)) {
    const h7 = s.history.find((x) => x.day === day - WEEK);
    const b = h7 ? allocOf(arena, s, h7) : null;
    const kb = b ? b.ids.indexOf(c.id) : -1;
    const KB = b?.ids.length ?? 0;
    if (b && kb >= 0 && b.served.length === C * KB && a.served.length === C * K) {
      drop = new Float64Array(C);
      for (let i = 0; i < C; i++) {
        let sa = 0;
        let sb = 0;
        for (let j = 0; j < K; j++) sa += a.served[i * K + j];
        for (let j = 0; j < KB; j++) sb += b.served[i * KB + j];
        const now = sa > 0 ? a.served[i * K + k] / sa : 0;
        const was = sb > 0 ? b.served[i * KB + kb] / sb : 0;
        if (was > now) drop[i] = (was - now) * arena.chomes[i].base;
      }
    }
  }
  const used = new Set<string>();
  const ch = arena.chomes;
  const r2 = ZONE_R * ZONE_R;
  for (const m of leads) {
    const rd = m.read ?? 0;
    if (c.area || rd <= 0) {
      delete m.zone;
      continue;
    }
    // あふれ（と取り分の下がり）の多い所: 丁目ごとの量は薄く散るので、周り ZONE_R の内を合わせる
    const nz: number[] = [];
    const val = new Float64Array(C);
    for (let j = 0; j < C; j++) {
      val[j] = (miss ? miss[j] : 0) + (rd >= 2 && drop ? drop[j] : 0);
      if (val[j] > 0.01) nz.push(j);
    }
    // 0.3 件より小さい量では辺りを決めない（営業所の周りのまま）
    let best = -1;
    let bestV = 0.3;
    if (nz.length)
      for (let i = 0; i < C; i++) {
        let v = 0;
        for (const j of nz) if ((ch[i].x - ch[j].x) * (ch[i].x - ch[j].x) + (ch[i].z - ch[j].z) * (ch[i].z - ch[j].z) <= r2) v += val[j];
        if (v > bestV && !used.has(ch[i].name) && !areaCheck(arena, c, ch[i].name)) {
          best = i;
          bestV = v;
        }
      }
    if (best < 0) delete m.zone;
    else {
      m.zone = arena.chomes[best].name;
      used.add(m.zone);
    }
  }
}

export interface CrewSlot {
  crew: Crew;
  vehicle: Vehicle | "own";
  skill: number;
  /** 1 日に運べる件数 */
  cap: number;
}

/** 便に付けたトラックの数（= 運転手の数） */
export const runsOf = (c: Company) => (c.contracts ?? []).reduce((a, k) => a + k.runs.length, 0);

/**
 * 乗り物を速い配達員から割り当て、運べる件数・届く距離・1 日の費用を出す。
 * 便のトラックの運転手は、遅い配達員から回す（町の配達から外れる。22.1 の 43）
 */
export function crewPlan(c: Company, day: number): { slots: CrewSlot[]; drivers: Crew[]; idle: Crew[]; cap: number; reach: number; wages: number; vehicles: number } {
  // 組（雇用の草案 3 章）: 働くのは直下と組の人。組のアルバイトの件数には正社員の段取りを掛ける
  const t = teamsOf(c);
  const prep = new Map<string, number>();
  for (const tm of t.teams) for (const m of tm.members) prep.set(m.id, tm.lead.prep ?? 0);
  const all = [...t.direct, ...t.teams.flatMap((x) => x.members)].sort((a, b) => b.speed - a.speed || a.no - b.no);
  // 運転手: 便のトラックと、島内の運輸に回した車（業態の草案 B-2）。遅い配達員から
  const nd = Math.min(all.length, runsOf(c) + isleCarsOf(c));
  const crew = all.slice(0, all.length - nd);
  const drivers = all.slice(all.length - nd);
  const left: Record<Vehicle, number> = { ebike: c.fleet?.ebike ?? 0, moto: c.fleet?.moto ?? 0, kei: c.fleet?.kei ?? 0, van: c.fleet?.van ?? 0, truck: 0, t3: 0, t10: 0 };
  // 経営者が自分で乗っている車は配達員に割り当てない（33 章）
  if (c.drive && drivesFleet(c, c.drive) && left[c.drive] > 0) left[c.drive]--;
  // 運輸に回した車も町の配達に割り当てない
  for (const v of ["kei", "van"] as const) left[v] = Math.max(0, left[v] - (c.isleCars?.[v] ?? 0));
  const slots: CrewSlot[] = crew.map((m) => {
    const v = VEHICLE_KINDS.find((k) => left[k] > 0) ?? "own";
    if (v !== "own") left[v]--;
    const skill = skillOf(m, day);
    const bag = m.carrier && (v === "own" || v === "ebike") ? CARRIER_FACTOR : 1;
    return { crew: m, vehicle: v, skill, cap: VEHICLES[v].cap * bag * m.speed * (1 + skill) * (1 + (prep.get(m.id) ?? 0)) };
  });
  let cap = 0;
  let reach = 0;
  for (const sl of slots) {
    cap += sl.cap;
    reach += sl.cap * VEHICLES[sl.vehicle].reach;
  }
  let vehicles = 0;
  for (const k of ALL_VEHICLES) vehicles += (c.fleet?.[k] ?? 0) * VEHICLES[k].daily;
  return { slots, drivers, idle: t.idle, cap, reach: cap > 0 ? reach / cap : 1, wages: (c.crew ?? []).reduce((a, m) => a + m.wage, 0), vehicles };
}

/** 応募の id（a<日>-<番号>）の日 */
function applicantDay(id: string): number {
  const bar = id.indexOf("-", 2);
  const d = Number(id.slice(1, bar));
  return (id[0] === "a" || id[0] === "v" || id[0] === "f") && bar > 1 && Number.isFinite(d) ? d : -Infinity;
}

/**
 * その日のアルバイトの応募（世界の 1 日に 3 人。速さと日給が違う。雇った・辞めてもらった人は出さない）。
 * アルバイトの求人の効いている日は 4 人で、速さの幅の下が上がり、求人を出した地区の人が来る（雇用の草案 4.1）
 */
export function applicants(s: EconomyState, c: Company, day: number): Crew[] {
  const out: Crew[] = [];
  const taken = new Set([...(c.taken ?? []), ...(c.crew ?? []).map((m) => m.id)]);
  const ad = adOn(c, "part", day);
  const lo = ad ? AD.partSpeedMin : 0.8;
  for (let i = 0; i < (ad ? AD.partCount : APPLICANTS); i++) {
    const id = `a${day}-${i}`;
    if (taken.has(id)) continue;
    const u = (k: number) => hashUnit(s.seed ^ 0x5a1, day, i, k);
    const speed = Math.round((lo + (1.25 - lo) * u(1)) * 100) / 100;
    const wage = Math.round((6000 + (3000 * (speed - 0.8)) / 0.45 + 500 * u(2)) / 100) * 100;
    // 自分の営業所のある地区の安定所で出した求人で来た人は、初めから土地勘 +10%（勤めて 2 週の扱い）
    out.push({ id, no: 0, speed, wage, since: ad?.near ? day - 2 * WEEK : day, role: "part", ...(ad ? { home: ad.area } : {}) });
  }
  // 廃業した業者の配達員（3.4）: 廃業の次の日から 7 日、1 社 1 日 1 人、配達員の HANDS.veteranShare の人数まで。土地勘があり、勤めて 2 週の扱い
  for (const o of s.companies) {
    if (o.player || o.closed === null || day - o.closed < 1 || day - o.closed > RIVAL.vacantDays) continue;
    if (day - o.closed > Math.round(o.staff * HANDS.veteranShare)) continue;
    const id = `v${day}-${o.id}`;
    if (taken.has(id)) continue;
    const u = (k: number) => hashUnit(s.seed ^ 0x5a2, day, hashString(o.id), k);
    const speed = Math.round((0.95 + 0.25 * u(1)) * 100) / 100;
    out.push({ id, no: 0, speed, wage: Math.round((7000 + (3000 * (speed - 0.8)) / 0.45) / 100) * 100, since: day - 2 * WEEK, from: o.name, role: "part" });
  }
  return out;
}

/** 開業できるか（できなければ理由） */
export function openCheck(arena: Arena, s: EconomyState, chome: string | null, money: number, delivered: number): string | null {
  if (ownCompany(s)) return tr("経営中");
  if (money < OPEN_MONEY) return L(`所持金が ${OPEN_MONEY.toLocaleString("ja-JP")} 円に届いていない`, `Money below ${yen(OPEN_MONEY)}`);
  if (delivered < OPEN_DELIVERED) return L(`届けた数が ${OPEN_DELIVERED} 件に届いていない`, `Deliveries below ${OPEN_DELIVERED}`);
  if (active(s).length >= MAX_COMPANIES) return L(`業者の数が上限（${MAX_COMPANIES} 社）`, `Company limit reached (${MAX_COMPANIES})`);
  return depotCheck(arena, s, chome, null);
}

/** 営業所を開けるか（できなければ理由） */
export function depotCheck(arena: Arena, s: EconomyState, chome: string | null, c: Company | null): string | null {
  if (!chome || !arena.index.has(chome)) return tr("配達の範囲の外");
  for (const o of active(s)) if (o.depots.includes(chome)) return o === c ? tr("この丁目には営業所がある") : L(`${o.name}の営業所がある丁目`, `${nm(o.name)} has a depot here`);
  if (c) {
    if (c.depots.length >= depotMax(c.staff)) return L(`営業所の数が上限（配達員 ${c.staff} 人で ${depotMax(c.staff)} か所）`, `Depot limit reached (${depotMax(c.staff)} with ${c.staff} couriers)`);
    if (c.cash < depotPrice(s, chome)) return tr("資金が足りない");
  }
  return null;
}

/** 名前の候補（使われていない造語から 3 つ） */
export function nameChoices(s: EconomyState, day: number): string[] {
  const used = new Set(active(s).map((c) => c.name));
  const free = COMPANY_NAMES.filter((n) => !used.has(n));
  const start = free.length ? hash(s.seed ^ 0x6e3, day) % free.length : 0;
  const out: string[] = [];
  for (let i = 0; i < free.length && out.length < 3; i++) out.push(free[(start + i) % free.length]);
  return out;
}

/** 業者の名前の長さの上限（文字。順位の行・地図の札に収まる長さ） */
export const NAME_MAX = 10;

/** 自分で決めた業者の名前を整える（前後の空白を除き、続く空白は 1 つに） */
export const cleanName = (name: string) => name.normalize("NFC").replace(/\s+/g, " ").trim();

/** 業者の名前に使えるか（使えなければ理由）。候補の造語でも、自分で決めた名前でもよい（配達の草案 36 の決め直し） */
export function nameCheck(s: EconomyState, name: string): string | null {
  const n = cleanName(name);
  if (!n) return L("名前を入れる", "Enter a name");
  if ([...n].length > NAME_MAX) return L(`名前は ${NAME_MAX} 文字まで`, `Up to ${NAME_MAX} characters`);
  // 制御文字・書式の文字（見えない文字）は使わない
  if (/[\p{Cc}\p{Cf}]/u.test(n)) return L("使えない文字がある", "Contains characters that can't be used");
  if (n === "あなた（個人）" || active(s).some((c) => c.name === n)) return L("ほかの業者と同じ名前", "Another company has this name");
  return null;
}

/** 開業する: 今いる丁目に営業所を開き、所持金を業者の資金にする（21.1 の 32・33）。開業の時の営業所は費用を取らない（25.3 の 63） */
export function openCompany(arena: Arena, s: EconomyState, day: number, chome: string, name: string, money: number): Company | null {
  name = cleanName(name);
  if (depotCheck(arena, s, chome, null) || nameCheck(s, name)) return null;
  const usedColors = new Set(active(s).map((c) => c.color));
  const color = COMPANY_COLORS.find((x) => !usedColors.has(x));
  if (!color) return null;
  const c: Company = {
    id: `c${s.serial++}`,
    name,
    color,
    policy: "fast",
    depots: [chome],
    staff: 0,
    cash: Math.round(money),
    trust: 1,
    price: BASE_PRICE,
    opened: day,
    closed: null,
    profit: 0,
    negDays: 0,
    lowDays: 0,
    player: true,
    crew: [],
    fleet: {},
    ledger: [],
    seen: day,
    nextNo: 1,
    taken: [],
  };
  s.companies.push(c);
  s.player.company = c.id;
  return c;
}

export function hire(s: EconomyState, c: Company, day: number, id: string): boolean {
  const a = applicants(s, c, day).find((x) => x.id === id);
  if (!a || partCheck(c)) return false;
  const seat = partSeat(c);
  const no = c.nextNo ?? 1;
  c.nextNo = no + 1;
  const { from: _from, ...m } = a;
  c.crew = [...(c.crew ?? []), { ...m, no, role: "part", ...(seat ? { lead: seat } : {}) }];
  c.staff = c.crew.length;
  return true;
}

/** 配達員に辞めてもらう */
export function dismiss(c: Company, id: string): boolean {
  const m = c.crew?.find((x) => x.id === id);
  if (!m || !c.crew) return false;
  c.crew = c.crew.filter((x) => x !== m);
  // 正社員なら、組のアルバイトは経営者の直下へ（直下の枠を超えた分は働かない。雇用の草案 3.1）
  if (isFull(m)) for (const x of c.crew) if (x.lead === m.id) delete x.lead;
  c.staff = c.crew.length;
  c.taken = [...(c.taken ?? []), id];
  return true;
}

/** 乗り物を買えるか（できなければ理由）。10 トンは大手から（22.6 の 52） */
export function vehicleCheck(c: Company, v: Vehicle): string | null {
  if (v === "t10" && kindOf(c.staff) !== "large") return L(`10 トンは大手（配達員 ${BALANCE.kindStaff[1]} 人）から。今 ${c.staff} 人`, `10-ton trucks need Large (${BALANCE.kindStaff[1]} couriers). Now ${c.staff}`);
  if (c.cash < VEHICLES[v].price) return tr("資金が足りない");
  return null;
}

/** 配達員にリアキャリアを渡す */
export function giveCarrier(c: Company, id: string): boolean {
  const m = c.crew?.find((x) => x.id === id);
  if (!m || m.carrier || c.cash < CARRIER_PRICE) return false;
  c.cash -= CARRIER_PRICE;
  m.carrier = true;
  return true;
}

export function buyVehicle(c: Company, v: Vehicle): boolean {
  if (vehicleCheck(c, v)) return false;
  c.cash -= VEHICLES[v].price;
  c.fleet = { ...c.fleet, [v]: (c.fleet?.[v] ?? 0) + 1 };
  return true;
}

/** 便に付けているその段のトラックの数 */
export const runsOfKind = (c: Company, v: Vehicle) => (c.contracts ?? []).reduce((a, k) => a + k.runs.filter((r) => r.v === v).length, 0);

/** 乗り物を売る（半値）。便に付けているトラックは売らない */
export function sellVehicle(c: Company, v: Vehicle): boolean {
  // 便に付けているトラックと、自分で乗っている車は売らない
  const inUse = runsOfKind(c, v) + (drivesFleet(c, v) ? 1 : 0);
  if (!(c.fleet?.[v] ?? 0) || (c.fleet?.[v] ?? 0) <= inUse) return false;
  c.cash += VEHICLES[v].price / 2;
  c.fleet = { ...c.fleet, [v]: (c.fleet?.[v] ?? 0) - 1 };
  return true;
}

export function openDepot(arena: Arena, s: EconomyState, c: Company, chome: string): boolean {
  if (depotCheck(arena, s, chome, c)) return false;
  c.cash -= depotPrice(s, chome);
  c.depots = [...c.depots, chome];
  if (s.vacant) s.vacant = s.vacant.filter((v) => v.chome !== chome);
  return true;
}

/** 営業所を開く費用（空き営業所なら半分。3.4） */
export const depotPrice = (s: EconomyState, chome: string) => (isVacant(s, chome, s.day + 1) ? Math.round(DEPOT_OPEN * RIVAL.vacantFactor) : DEPOT_OPEN);

/** 営業所を閉じる（最後の 1 つは閉じない） */
export function closeDepot(c: Company, chome: string): boolean {
  if (c.depots.length <= 1 || !c.depots.includes(chome)) return false;
  c.depots = c.depots.filter((d) => d !== chome);
  if (c.prices) delete c.prices[chome];
  if (c.flyers) c.flyers = c.flyers.filter((f) => f.depot !== chome);
  return true;
}

/** 営業所ごとの値段を決められるか（中堅から。草案 6 章。できなければ理由） */
export function depotPriceCheck(c: Company): string | null {
  return kindOf(c.staff) === "solo" ? L(`営業所ごとの値段は中堅（配達員 ${BALANCE.kindStaff[0]} 人）から。今 ${c.staff} 人`, `Per-depot prices need Mid-size (${BALANCE.kindStaff[0]} couriers). Now ${c.staff}`) : null;
}

/** 営業所の値段を決める（業者の値段と同じになれば、営業所ごとの値段を消す） */
export function setDepotPrice(c: Company, depot: string, price: number): boolean {
  if (!c.depots.includes(depot) || depotPriceCheck(c)) return false;
  const p = Math.min(PRICE_MAX, Math.max(PRICE_MIN, Math.round(price / PRICE_STEP) * PRICE_STEP));
  const prices = (c.prices ??= {});
  if (p === c.price) delete prices[depot];
  else prices[depot] = p;
  return true;
}

/** チラシを撒けるか（できなければ理由）。今日から HANDS.flyerDays 日 */
export function flyerCheck(c: Company, depot: string, day: number): string | null {
  const f = (c.flyers ?? []).find((x) => x.depot === depot && x.until >= day);
  if (f) return L(`チラシが効いている（あと ${f.until - day + 1} 日）`, `Flyers active (${f.until - day + 1} days left)`);
  if (c.cash < HANDS.flyerPrice) return tr("資金が足りない");
  return null;
}

export function putFlyer(c: Company, depot: string, day: number): boolean {
  if (!c.depots.includes(depot) || flyerCheck(c, depot, day)) return false;
  c.cash -= HANDS.flyerPrice;
  c.flyers = [...(c.flyers ?? []).filter((x) => x.until >= day), { depot, from: day, until: day + HANDS.flyerDays - 1 }];
  return true;
}

/** 効いているチラシ（今日の分） */
export const flyerOn = (c: Company, depot: string, day: number) => (c.flyers ?? []).find((x) => x.depot === depot && x.from <= day && x.until >= day) ?? null;

/** 買える営業所（弱っている NPC の営業所。草案 5.4） */
export interface BuyOffer {
  co: string;
  name: string;
  color: string;
  depot: string;
  /** 移る配達員の数と、買う値段 */
  crew: number;
  price: number;
  /** 弱っている理由 */
  why: string;
}

/** 弱っている NPC の営業所（業者の資金がマイナスの日が続く、またはその営業所の周りの取り分が低い日が続く） */
export function buyOffers(s: EconomyState): BuyOffer[] {
  const out: BuyOffer[] = [];
  for (const o of active(s)) {
    if (o.player || !o.depots.length) continue;
    for (const d of o.depots) {
      const w = o.weak?.[d] ?? 0;
      const why = o.negDays >= HANDS.buyWeakDays ? L(`資金がマイナス ${o.negDays} 日`, `Negative funds for ${o.negDays} days`) : w >= HANDS.buyWeakDays ? L(`周りの取り分 ${Math.round(RIVAL.weakShare * 100)}% 未満が ${w} 日`, `Local share under ${Math.round(RIVAL.weakShare * 100)}% for ${w} days`) : "";
      if (!why) continue;
      const crew = Math.max(1, Math.round(o.staff / o.depots.length / 2));
      out.push({ co: o.id, name: o.name, color: o.color, depot: d, crew, price: DEPOT_OPEN + crew * WAGE * HANDS.buyWageDays, why });
    }
  }
  return out.sort((a, b) => a.price - b.price || (a.depot < b.depot ? -1 : 1));
}

/** 営業所を買えるか（できなければ理由）。中堅から */
export function buyCheck(s: EconomyState, c: Company, offer: BuyOffer): string | null {
  if (kindOf(c.staff) === "solo") return L(`買うのは中堅（配達員 ${BALANCE.kindStaff[0]} 人）から。今 ${c.staff} 人`, `Buying needs Mid-size (${BALANCE.kindStaff[0]} couriers). Now ${c.staff}`);
  if (c.depots.length >= depotMax(c.staff)) return L(`営業所の数が上限（配達員 ${c.staff} 人で ${depotMax(c.staff)} か所）`, `Depot limit reached (${depotMax(c.staff)} with ${c.staff} couriers)`);
  if ((c.crew?.length ?? 0) + offer.crew > MAX_CREW) return L(`配達員が ${MAX_CREW} 人を超える`, `Over ${MAX_CREW} couriers`);
  if (c.cash < offer.price) return tr("資金が足りない");
  if (!buyOffers(s).some((x) => x.co === offer.co && x.depot === offer.depot)) return tr("もう買えない");
  return null;
}

/** 営業所を買う: 営業所と配達員が移る。相手の営業所が無くなれば相手は廃業 */
export function buyDepot(s: EconomyState, c: Company, day: number, offer: BuyOffer): boolean {
  const o = active(s).find((x) => x.id === offer.co);
  if (!o || buyCheck(s, c, offer)) return false;
  c.cash -= offer.price;
  o.cash += offer.price;
  o.depots = o.depots.filter((d) => d !== offer.depot);
  if (o.prices) delete o.prices[offer.depot];
  if (o.weak) delete o.weak[offer.depot];
  o.staff = Math.max(0, o.staff - offer.crew);
  c.depots = [...c.depots, offer.depot];
  // 2 人以上なら、その営業所の主任（正社員）が組ごと移る（雇用の草案: 直下の枠で働けなくならないように）。主任を置けなければ全員アルバイト
  const lead = offer.crew >= 2 && !fullCheck({ ...c, cash: Math.max(0, c.cash) }) ? `b${day}-${offer.co}-0` : null;
  for (let i = 0; i < offer.crew; i++) {
    const no = c.nextNo ?? 1;
    c.nextNo = no + 1;
    // 土地勘のある人: 勤めて 2 週の扱い
    const id = `b${day}-${offer.co}-${i}`;
    const m: Crew =
      id === lead
        ? { id, no, speed: 1.05, wage: 12_000, since: day - 2 * WEEK, role: "full", cmd: Math.max(3, offer.crew - 1), prep: 0.05, read: 1 }
        : { id, no, speed: 1, wage: WAGE, since: day - 2 * WEEK, role: "part", ...(lead ? { lead } : partSeat(c) ? { lead: partSeat(c)! } : {}) };
    c.crew = [...(c.crew ?? []), m];
  }
  c.staff = c.crew?.length ?? 0;
  pushNews(s, { day, kind: "buy", co: c.id, mine: true, chomes: [offer.depot], text: `${c.name}が${o.name}の${offer.depot}の営業所を買った（配達員 ${offer.crew} 人も移る）` });
  if (!o.depots.length) {
    o.reason = "営業所をすべて売った";
    closeCompany(s, o, day);
  }
  return true;
}

/** 空き営業所（今日まだ開ける物） */
export function vacantList(s: EconomyState): { chome: string; until: number; from: string; price: number }[] {
  const day = s.day + 1;
  const taken = new Set(active(s).flatMap((c) => c.depots));
  return (s.vacant ?? []).filter((v) => v.until >= day && !taken.has(v.chome)).map((v) => ({ ...v, price: depotPrice(s, v.chome) }));
}

export function setPrice(c: Company, price: number) {
  c.price = Math.min(PRICE_MAX, Math.max(PRICE_MIN, Math.round(price / PRICE_STEP) * PRICE_STEP));
}

/** 畳む・廃業の後の所持金: 乗り物を半値で売り、資金がプラスならそれ、マイナスなら 0 円（21.1 の 37） */
export function windUp(s: EconomyState, c: Company, day: number, reason = "畳んだ"): number {
  c.contracts = [];
  c.drive = null;
  for (const v of ALL_VEHICLES) while (sellVehicle(c, v));
  // 整備工場で買った自分の車も半値で売る（自転車・車を店で買う草案 S2）
  c.cash += mineResale(c);
  c.mine = [];
  if (c.closed === null) {
    c.closed = day;
    c.reason = reason;
  }
  c.crew = [];
  c.staff = 0;
  if (s.player.company === c.id) s.player.company = null;
  return Math.max(0, Math.round(c.cash));
}

/** 今日の見込み: 今の形で今日 1 日分を割り振った時の、業者の運ぶ件数・あふれ・売上・費用。alt を渡すと、c をその形に置き換えて見積もる */
export function estimate(arena: Arena, s: EconomyState, c: Company, day: number, alt?: Company): { served: number; lost: number; revenue: number; cost: number; demand: number } {
  const list = active(s);
  const k = list.indexOf(c);
  const a = allocate(
    arena,
    list.map((x) => snapOf(s, x === c && alt ? alt : x, day)),
    day,
    s.seed,
    homeCode(arena, s, day - 1, list.map((x) => x.id)),
  );
  return { served: a.total[k] ?? 0, lost: a.lost[k] ?? 0, revenue: a.revenue[k] ?? 0, cost: a.cost[k] ?? 0, demand: a.demand };
}

/** 応募の人を雇った時の、今日の見込みの差（運ぶ件数・売上・費用。25.3 の 66） */
export function hireDelta(arena: Arena, s: EconomyState, c: Company, day: number, a: Crew): { served: number; revenue: number; cost: number } {
  const now = estimate(arena, s, c, day);
  const seat = partSeat(c);
  const crew = [...(c.crew ?? []), { ...a, no: c.nextNo ?? 1, role: "part" as const, ...(seat ? { lead: seat } : {}) }];
  const next = estimate(arena, s, c, day, { ...c, crew, staff: crew.length });
  return { served: next.served - now.served, revenue: next.revenue - now.revenue, cost: next.cost - now.cost };
}

/** 丁目の 1 日の注文の量（平日の基本）と、いちばん近いほかの業者の営業所 */
export function chomeInfo(arena: Arena, s: EconomyState, chome: string, self: Company | null): { base: number; nearest: { name: string; m: number } | null } | null {
  const i = arena.index.get(chome);
  if (i === undefined) return null;
  const ch = arena.chomes[i];
  let nearest: { name: string; m: number } | null = null;
  for (const c of active(s)) {
    if (c === self) continue;
    for (const d of c.depots) {
      const p = arena.chomes[arena.index.get(d) ?? -1];
      if (!p) continue;
      const m = Math.sqrt((p.x - ch.x) * (p.x - ch.x) + (p.z - ch.z) * (p.z - ch.z));
      if (!nearest || m < nearest.m) nearest = { name: c.name, m };
    }
  }
  return { base: ch.base, nearest };
}

// ---- 保存 ----

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === "string" && v.length < 80 ? v : d);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length < 80).slice(0, 40) : []);
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const pol = (v: unknown): Policy => (v === "cheap" || v === "fast" || v === "wide" ? v : "fast");
/** 得意ごとの件数（得意の鍵だけ残す） */
const styleCounts = (v: unknown): Partial<Record<AppStyle, number>> => {
  const c = counts(v);
  const out: Partial<Record<AppStyle, number>> = {};
  for (const k of Object.keys(c)) if (isAppStyle(k)) out[k] = c[k];
  return out;
};
const counts = (v: unknown) => {
  const o: Record<string, number> = {};
  for (const [k, x] of Object.entries(obj(v))) if (k.length < 120 && typeof x === "number" && Number.isFinite(x) && x > 0) o[k] = x;
  return o;
};

function sanitizeSnap(v: unknown): Snap | null {
  const o = obj(v);
  if (typeof o.id !== "string") return null;
  const s: Snap = { id: o.id, depots: strs(o.depots), staff: Math.max(0, num(o.staff, 1)), trust: num(o.trust, 1), price: num(o.price, BASE_PRICE), policy: pol(o.policy) };
  if (typeof o.cap === "number") s.cap = Math.max(0, num(o.cap, 0));
  if (typeof o.reach === "number") s.reach = Math.min(2, Math.max(0.5, num(o.reach, 1)));
  if (typeof o.daily === "number") s.daily = Math.max(0, num(o.daily, 0));
  if (Array.isArray(o.prices) && o.prices.length === s.depots.length) s.prices = o.prices.map((x) => Math.min(PRICE_MAX, Math.max(PRICE_MIN, num(x, s.price))));
  if (Array.isArray(o.boost)) s.boost = strs(o.boost);
  if (Array.isArray(o.work)) {
    const w = o.work
      .slice(0, 40)
      .map(obj)
      .filter((x) => typeof x.at === "string" && x.at.length < 80)
      .map((x) => ({ at: x.at as string, w: Math.min(1, Math.max(0, num(x.w, 0))), ...(typeof x.r === "number" && x.r !== 1 ? { r: Math.min(1.5, Math.max(1, num(x.r, 1))) } : {}) }))
      .filter((x) => x.w > 0);
    if (w.length) s.work = w;
  }
  if (o.fame && typeof o.fame === "object") {
    const f = counts(o.fame);
    for (const k of Object.keys(f)) f[k] = Math.min(HANDS.fameMax, Math.max(0, f[k]));
    s.fame = f;
  }
  return s;
}

const ISLAND_AREA_IDS = new Set<string>(ISLAND_AREAS.map((a) => a.id));

function sanitizeCrew(v: unknown): Crew[] {
  return (Array.isArray(v) ? v : [])
    .slice(0, 80)
    .map((x) => {
      const o = obj(x);
      if (typeof o.id !== "string" || o.id.length >= 40) return null;
      const m: Crew = { id: o.id, no: Math.round(num(o.no, 0)), speed: Math.min(1.5, Math.max(0.5, num(o.speed, 1))), wage: Math.max(0, Math.round(num(o.wage, WAGE))), since: num(o.since, 0) };
      if (o.carrier === true) m.carrier = true;
      if (typeof o.area === "string" && o.area.length > 0 && o.area.length < 80) m.area = o.area;
      // 雇用の草案 7 章: 前の保存の配達員はアルバイト・経営者の直下
      m.role = o.role === "full" ? "full" : "part";
      if (m.role === "full") {
        m.cmd = Math.min(15, Math.max(3, Math.round(num(o.cmd, 3))));
        m.prep = Math.min(0.15, Math.max(0, num(o.prep, 0)));
        m.read = Math.min(3, Math.max(0, Math.round(num(o.read, 0))));
        if (typeof o.zone === "string" && o.zone.length > 0 && o.zone.length < 80) m.zone = o.zone;
      } else if (typeof o.lead === "string" && o.lead.length > 0 && o.lead.length < 40) m.lead = o.lead;
      if (typeof o.home === "string" && ISLAND_AREA_IDS.has(o.home)) m.home = o.home;
      return m;
    })
    .filter((x): x is Crew => !!x);
}

function sanitizeLedger(v: unknown): Ledger[] {
  const keys = ["sales", "served", "lost", "own", "ownCount", "wages", "depots", "vehicles", "dist", "fsales", "fuel", "fee", "trips", "late", "dropped", "cash"] as const;
  return (Array.isArray(v) ? v : [])
    .slice(-LEDGER_DAYS)
    .map((x) => {
      const o = obj(x);
      if (typeof o.day !== "number") return null;
      const l = { day: o.day } as Ledger;
      for (const k of keys) l[k] = Math.round(num(o[k], 0));
      if (typeof o.isales === "number") l.isales = Math.round(num(o.isales, 0));
      if (typeof o.iloads === "number") l.iloads = Math.round(num(o.iloads, 0) * 10) / 10;
      return l;
    })
    .filter((x): x is Ledger => !!x);
}

function sanitizeContracts(v: unknown): Contract[] {
  const out: Contract[] = [];
  for (const x of (Array.isArray(v) ? v : []).slice(0, 8)) {
    const o = obj(x);
    if (typeof o.id !== "string" || typeof o.town !== "string") continue;
    const sum = obj(o.sum);
    out.push({
      id: str(o.id, ""),
      shipper: str(o.shipper, "荷主"),
      cargo: str(o.cargo, "荷"),
      town: str(o.town, ""),
      x: num(o.x, 0),
      z: num(o.z, 0),
      from: str(o.from, ""),
      km: Math.max(0, num(o.km, 0)),
      min: Math.max(1, num(o.min, 60)),
      loads: Math.min(3, Math.max(1, Math.round(num(o.loads, 1)))),
      rate: Math.max(0, Math.round(num(o.rate, 0))),
      tons: Math.min(10, Math.max(0.1, num(o.tons, 2))),
      t0: num(o.t0, 0),
      total: Math.max(0, Math.round(num(o.total, 0))),
      next: Math.max(0, Math.round(num(o.next, 0))),
      runs: (Array.isArray(o.runs) ? o.runs : []).slice(0, 12).map((r) => {
        const y = obj(r);
        const v: TruckKind = y.v === "t3" || y.v === "t10" ? y.v : "truck";
        return { v, out: num(y.out, 0), arr: num(y.arr, 0), free: num(y.free, 0) };
      }),
      pending: (Array.isArray(o.pending) ? o.pending : []).slice(0, 40).map((t) => {
        const y = obj(t);
        return { load: Math.round(num(y.load, 0)), arrive: num(y.arrive, 0), due: num(y.due, 0), pay: Math.round(num(y.pay, 0)), late: y.late === true, accident: y.accident === true };
      }),
      sum: { trips: Math.round(num(sum.trips, 0)), late: Math.round(num(sum.late, 0)), dropped: Math.round(num(sum.dropped, 0)), sales: Math.round(num(sum.sales, 0)) },
    });
  }
  return out;
}

function sanitizeFreight(v: unknown): FreightDay[] {
  return (Array.isArray(v) ? v : [])
    .slice(-MONTH)
    .map((x) => {
      const o = obj(x);
      return typeof o.day === "number" ? { day: o.day, sales: Math.round(num(o.sales, 0)), fuel: Math.round(num(o.fuel, 0)), fee: Math.round(num(o.fee, 0)), trips: Math.round(num(o.trips, 0)), late: Math.round(num(o.late, 0)), dropped: Math.round(num(o.dropped, 0)) } : null;
    })
    .filter((x): x is FreightDay => !!x);
}

/** 保存データの経済を読む（壊れていれば null） */
export function sanitizeEconomy(v: unknown): EconomyState | null {
  const o = obj(v);
  if (o.v !== 1 || typeof o.day !== "number" || !Array.isArray(o.companies)) return null;
  const companies: Company[] = [];
  for (const x of o.companies.slice(0, 64)) {
    const c = obj(x);
    if (typeof c.id !== "string" || typeof c.name !== "string") continue;
    companies.push({
      id: c.id,
      name: str(c.name, "業者"),
      color: str(c.color, "#888888"),
      policy: pol(c.policy),
      depots: strs(c.depots),
      staff: Math.max(0, Math.round(num(c.staff, 1))),
      cash: Math.round(num(c.cash, 0)),
      trust: Math.min(1.5, Math.max(0.5, num(c.trust, 1))),
      price: num(c.price, BASE_PRICE),
      opened: num(c.opened, o.day),
      closed: typeof c.closed === "number" ? c.closed : null,
      profit: Math.round(num(c.profit, 0)),
      negDays: Math.max(0, Math.round(num(c.negDays, 0))),
      lowDays: Math.max(0, Math.round(num(c.lowDays, 0))),
    });
    const co = companies[companies.length - 1];
    if (typeof c.reason === "string") co.reason = str(c.reason, "");
    if (c.temper === "attack" || c.temper === "defend" || c.temper === "cheap" || c.temper === "steady") co.temper = c.temper;
    if (isAppStyle(c.style)) co.style = c.style;
    if (typeof c.basePrice === "number") co.basePrice = num(c.basePrice, BASE_PRICE);
    if (typeof c.priced === "number") co.priced = num(c.priced, 0);
    if (typeof c.calm === "number") co.calm = Math.max(0, Math.round(num(c.calm, 0)));
    if (c.weak && typeof c.weak === "object") co.weak = counts(c.weak);
    if (c.prices && typeof c.prices === "object") {
      const pr = counts(c.prices);
      for (const k of Object.keys(pr)) pr[k] = Math.min(PRICE_MAX, Math.max(PRICE_MIN, pr[k]));
      co.prices = pr;
    }
    if (Array.isArray(c.flyers))
      co.flyers = c.flyers
        .map(obj)
        .filter((f) => typeof f.depot === "string" && typeof f.from === "number" && typeof f.until === "number")
        .slice(0, 16)
        .map((f) => ({ depot: str(f.depot, ""), from: num(f.from, 0), until: num(f.until, 0) }));
    // 島内の運輸（業態の草案 B-2）
    {
      const ic = obj(c.isleCars);
      const cars: Partial<Record<IsleCar, number>> = {};
      for (const k of ["kei", "van"] as const) if (typeof ic[k] === "number" && ic[k] > 0) cars[k] = Math.max(0, Math.min(200, Math.round(num(ic[k], 0))));
      if (Object.keys(cars).length) co.isleCars = cars;
      if (c.ties && typeof c.ties === "object") {
        const t: Record<string, number> = {};
        for (const [k, x] of Object.entries(obj(c.ties)).slice(0, 64)) if (typeof x === "number" && x > 0) t[k] = Math.min(1, x);
        if (Object.keys(t).length) co.ties = t;
      }
      if (Array.isArray(c.isled)) {
        const rows = c.isled
          .map(obj)
          .filter((r) => typeof r.day === "number")
          .slice(-MONTH)
          .map((r) => ({ day: r.day as number, sales: Math.round(num(r.sales, 0)), loads: Math.max(0, num(r.loads, 0)), late: Math.max(0, num(r.late, 0)) }));
        if (rows.length) co.isled = rows;
      }
    }
    // NPC の便とトラック（業態の草案 B-1）
    if (c.player !== true) {
      const f = obj(c.fleet);
      const fl: Fleet = {};
      for (const k of TRUCK_KINDS) if (typeof f[k] === "number" && f[k] > 0) fl[k] = Math.max(0, Math.min(200, Math.round(num(f[k], 0))));
      if (Object.keys(fl).length) co.fleet = fl;
      if (Array.isArray(c.hauls)) {
        const hs = sanitizeHauls(c.hauls);
        if (hs.length) co.hauls = hs;
      }
      if (Array.isArray(c.hauled)) {
        const hd = c.hauled
          .map(obj)
          .filter((r) => typeof r.day === "number")
          .slice(-MONTH)
          .map((r) => ({ day: r.day as number, sales: Math.round(num(r.sales, 0)), trips: Math.max(0, Math.round(num(r.trips, 0))), late: Math.max(0, Math.round(num(r.late, 0))) }));
        if (hd.length) co.hauled = hd;
      }
      if (typeof c.idle === "number" && c.idle > 0) co.idle = Math.round(num(c.idle, 0));
      // 得意の業態（業態の草案 B-3）。前の保存の業者は focusOf が持っている物から決める
      if (c.focus === "town" || c.focus === "island" || c.focus === "long" || c.focus === "mixed") co.focus = c.focus;
      if (typeof c.bidRatio === "number") co.bidRatio = Math.min(1, Math.max(0.5, c.bidRatio));
      if (typeof c.isleFull === "number" && c.isleFull > 0) co.isleFull = Math.round(num(c.isleFull, 0));
    }
    if (c.player === true) {
      co.player = true;
      co.price = Math.min(PRICE_MAX, Math.max(PRICE_MIN, co.price));
      co.crew = sanitizeCrew(c.crew);
      co.staff = co.crew.length;
      // 前の保存（配達員に雇い方の印が無い）で直下の枠を超えている業者は、枠の外でも働かせる（雇用の草案 H8）
      const oldCrew = Array.isArray(c.crew) && !c.crew.some((x) => typeof obj(x).role === "string");
      if (c.legacy === true || (oldCrew && co.crew.length > DIRECT_MAX)) co.legacy = true;
      if (Array.isArray(c.ads))
        co.ads = c.ads
          .slice(0, 4)
          .map(obj)
          .filter((x) => (x.kind === "part" || x.kind === "full") && typeof x.office === "string" && x.office.length < 80 && typeof x.area === "string" && ISLAND_AREA_IDS.has(x.area))
          .map((x) => ({ kind: x.kind as "part" | "full", office: x.office as string, area: x.area as string, from: Math.round(num(x.from, 0)), until: Math.round(num(x.until, 0)), ...(x.near === true ? { near: true } : {}) }));
      if (Array.isArray(c.interviews))
        co.interviews = c.interviews
          .slice(0, 3)
          .map(obj)
          .filter((x) => typeof x.id === "string" && x.id.length < 40)
          .map((x) => ({ id: x.id as string, until: Math.round(num(x.until, 0)) }));
      const f = obj(c.fleet);
      co.fleet = {};
      for (const k of ALL_VEHICLES) if (typeof f[k] === "number") co.fleet[k] = Math.max(0, Math.min(200, Math.round(num(f[k], 0))));
      co.ledger = sanitizeLedger(c.ledger);
      co.seen = num(c.seen, o.day);
      co.nextNo = Math.max(1, Math.round(num(c.nextNo, co.crew.length + 1)));
      co.taken = strs(c.taken);
      if (Array.isArray(c.contracts)) co.contracts = sanitizeContracts(c.contracts);
      if (Array.isArray(c.freight)) co.freight = sanitizeFreight(c.freight);
      if (typeof c.freightAt === "number") co.freightAt = num(c.freightAt, 0);
      if (Array.isArray(c.mine)) co.mine = DRIVE_KINDS.filter((k) => (c.mine as unknown[]).includes(k));
      if ((c.drive === "kei" || c.drive === "van" || c.drive === "truck") && ((co.fleet[c.drive] ?? 0) > 0 || co.mine?.includes(c.drive))) co.drive = c.drive;
      if (typeof c.area === "string" && c.area.length > 0 && c.area.length < 80) co.area = c.area;
      const ofc = obj(c.office);
      if ((ofc.stage === "home" || ofc.stage === "floor" || ofc.stage === "floors" || ofc.stage === "tower") && typeof ofc.x === "number" && typeof ofc.z === "number" && Number.isFinite(ofc.x) && Number.isFinite(ofc.z))
        co.office = { stage: ofc.stage as OfficeStage, x: ofc.x, z: ofc.z, since: Math.round(num(ofc.since, o.day)) };
    }
  }
  const history = (Array.isArray(o.history) ? o.history : [])
    .map((h) => {
      const x = obj(h);
      return typeof x.day === "number" && Array.isArray(x.snaps) ? { day: x.day, snaps: x.snaps.map(sanitizeSnap).filter((y): y is Snap => !!y), ...(typeof x.home === "string" && x.home.length <= 20000 && /^[a-z.]*$/.test(x.home) ? { home: x.home } : {}) } : null;
    })
    .filter((h): h is HistoryDay => !!h)
    .slice(-MONTH);
  const p = obj(o.player);
  const days = (Array.isArray(p.days) ? p.days : [])
    .map((d) => {
      const x = obj(d);
      return typeof x.day === "number" ? { day: x.day, counts: counts(x.counts), sales: counts(x.sales), ...(x.ontime && typeof x.ontime === "object" ? { ontime: counts(x.ontime) } : {}), ...(x.isle && typeof x.isle === "object" ? { isle: counts(x.isle) } : {}), ...(x.styles && typeof x.styles === "object" ? { styles: styleCounts(x.styles) } : {}) } : null;
    })
    .filter((d): d is PlayerDay => !!d)
    .slice(-MONTH);
  return {
    v: 1,
    seed: num(o.seed, 1) >>> 0,
    day: o.day,
    serial: Math.max(companies.length, Math.round(num(o.serial, companies.length))),
    lastOpen: num(o.lastOpen, -1e9),
    companies,
    history,
    player: { company: typeof p.company === "string" ? p.company : null, days },
    ...(typeof o.target === "number" && o.target >= 1 && o.target <= MAX_COMPANIES ? { target: Math.round(o.target) } : {}),
    news: sanitizeNews(o.news, o.day),
    ...(Array.isArray(o.vacant)
      ? {
          vacant: o.vacant
            .map((v) => obj(v))
            .filter((v) => typeof v.chome === "string" && typeof v.until === "number")
            .slice(0, 32)
            .map((v) => ({ chome: str(v.chome, ""), until: num(v.until, 0), from: str(v.from, "") })),
        }
      : {}),
    ...(Array.isArray(o.awarded)
      ? {
          awarded: o.awarded
            .map(obj)
            .filter((a) => typeof a.id === "string" && typeof a.day === "number" && typeof a.co === "string")
            .slice(-32)
            .map((a) => ({ id: str(a.id, ""), day: a.day as number, co: str(a.co, ""), ...(a.lost === true ? { lost: true } : {}) })),
        }
      : {}),
  };
}

function sanitizeHauls(v: unknown[]): Haul[] {
  return v
    .map(obj)
    .filter((h) => typeof h.id === "string" && typeof h.from === "number" && typeof h.until === "number" && TRUCK_KINDS.includes(h.truck as TruckKind))
    .slice(0, 16)
    .map((h) => ({
      id: str(h.id, ""),
      shipper: str(h.shipper, ""),
      cargo: str(h.cargo, ""),
      loads: Math.max(1, Math.min(8, Math.round(num(h.loads, 1)))),
      tons: Math.max(0, num(h.tons, 1)),
      rate: Math.max(0, Math.round(num(h.rate, 0))),
      truck: h.truck as TruckKind,
      trucks: Math.max(1, Math.min(16, Math.round(num(h.trucks, 1)))),
      from: h.from as number,
      until: h.until as number,
    }));
}

const NEWS_KINDS = new Set(["took", "lost", "rank", "top", "depot", "depotClose", "closed", "opened", "kind", "price", "hire", "raid", "invade", "retreat", "sold", "flyer", "buy", "haul", "bid"]);
function sanitizeNews(v: unknown, today: number): News[] {
  if (!Array.isArray(v)) return [];
  const out: News[] = [];
  for (const x of v.slice(-400)) {
    const n = obj(x);
    if (typeof n.day !== "number" || n.day <= today - NEWS_DAYS || typeof n.kind !== "string" || !NEWS_KINDS.has(n.kind) || typeof n.text !== "string" || n.text.length > 200) continue;
    const item: News = { day: n.day, kind: n.kind as News["kind"], text: n.text };
    if (typeof n.co === "string") item.co = str(n.co, "");
    if (Array.isArray(n.chomes)) item.chomes = strs(n.chomes);
    if (n.mine === true) item.mine = true;
    out.push(item);
  }
  return out;
}
