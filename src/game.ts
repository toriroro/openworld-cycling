// 走るゲームの本体。走行（sim）を 120Hz で進め、描画・画面・入力をつなぐ。
// 描画と画面は sim の状態を読むだけ（モック仕様 3.3）。
// 保存（モック仕様 7.3）: 現在地・総距離・獲得標高・走行時間・走った区間・スタンプ・設定・装いを platform の保存に残し、起動時は続きから始める。

import { ResultToast } from "./ui/result-toast.ts";
import { DragPlace, isPlaced, resetPlaces } from "./ui/drag-place.ts";
import { PED_SIGNAL_RANGE, SoundSystem } from "./audio/sound.ts";
import { MoneyToast } from "./ui/money-toast.ts";
import { OmakaseReport } from "./ui/omakase-report.ts";
import { OMAKASE_MIN_MS, type OmakaseEnd, omakaseEnd, omakaseNet, omakaseSeed, runOmakase } from "./shared/omakase.ts";
import type { MusicState } from "./audio/music.ts";
import { platform } from "./platform/index.ts";
import { DEFAULT_SETTINGS, parseSave, SAVE_VERSION, type SaveData, type SaveSettings, type Stamp, START_MONEY, type WorkSave } from "./shared/save.ts";
import { FIXED_WEATHER, GAME_SPEED, type Weather, type WeatherKind, WEATHER_LABELS, snowSeason, weatherAt, WEEKDAYS, worldDay, worldHour } from "./shared/world/weather.ts";
import { type CareerId, careerSteps, type DayRecord, newlyDone, pushDay } from "./shared/career.ts";
import { DAILY_BONUS, type DailyKind, dailyGoals, dailyTier, unpaidGoals } from "./shared/daily-goals.ts";
import { AREA_BONUS, type AreaDef, type AreaId, type AreaRules, areasFromJSON, autoOpenAreas, CAFE_REACH, cyclingAreas, deliveryAddress, feedGapFactor, nextArea, nextAreaAt, openableAreas, orderRanges, RAMP_END, SAPPORO_AREA_RULES, VISIT_SPEED } from "./shared/areas.ts";
import { RiddenLog } from "./sim/ridden.ts";
import { watchChoice } from "./sim/watch.ts";
import { CRR, DEFAULT_BIKE, DT } from "./sim/bicycle.ts";
import { AutoPower, ManualPower } from "./sim/power.ts";
import { Ride } from "./sim/ride.ts";
import { type Rider, Traffic, type Vehicle } from "./sim/traffic/traffic.ts";
import { sampleRoad } from "./sim/road-network.ts";
import { CAMERA_MODES, type CameraMode, cameraPose } from "./render/camera-rig.ts";
import { type Quality, qualityProfile } from "./render/quality.ts";
import { PlayerModel } from "./render/player.ts";
import { showcaseView } from "./render/cyclist/showcase.ts";
import { BASKET_COMPANY, DEFAULT_OUTFIT, type Outfit } from "./shared/outfit.ts";
import { OutfitPanel } from "./ui/outfit-panel.ts";
import { OrbitDrag, orbitView } from "./ui/orbit-drag.ts";
import type { WorldView } from "./render/world-view.ts";
import { type CutInArt, type CutInScene, Hud, type Settings } from "./ui/hud.ts";
import { Input } from "./ui/input.ts";
import { MapOverlay } from "./ui/map-overlay.ts";
import { StampBook, StopPanel } from "./ui/cafe-panel.ts";
import { creditLine } from "./ui/credit.ts";
import { ControlsHelp, type TitleChoice, TitleScreen } from "./ui/title.ts";
import type { Cafe } from "./render/town-layout.ts";
import { Minimap } from "./ui/minimap.ts";
import { Coach, type CoachStep } from "./ui/coach.ts";
import { JoinCard } from "./ui/join-card.ts";
import { CAR_GUIDE, STAFF_GUIDE, StageGuide, type StageGuideDef, stageGuides } from "./ui/stage-guide.ts";
import { InterviewCard } from "./ui/interview-card.ts";
import { adCheck, adsNow, decideInterview, fullApplicants, fullOffer, pickJobOffices, placeAd, resumeOf } from "./shared/staff.ts";
import { addMine, type CarShopState, USED_CAR_KINDS, USED_CARS, usedCarBlock, usedCarShown } from "./shared/car-shop.ts";
import { ALL_FEATURES, featuresAt, type Features, nextStage, STAGE, STAGE_NOTICE, stageFromLegacy } from "./shared/unlock.ts";
import type { MapLayerKey } from "./ui/world-map.ts";
import { TalkToast } from "./ui/talk-view.ts";
import { type Talk, talkHash, talkLine, talkLook, type TalkLook } from "./shared/talk.ts";
import { compass, LandmarkBook } from "./ui/landmark-book.ts";
import { arrivedAt, isLandmarkStamp, type LandmarkData, landmarkStampId } from "./shared/world/landmarks.ts";
import { achievements, isFast, isPerfectDay } from "./shared/achievements.ts";
import { nearestOnNetwork, planRoute } from "./sim/route-plan.ts";
import type { RoadClient } from "./workers/road-client.ts";
import { type BleDevice, DEFAULT_CW, type DeviceRole, TrainerLink } from "./sim/trainer/link.ts";
import { smoothedGrade, trainerGrade } from "./sim/trainer/grade.ts";
import { VirtualDevice } from "./sim/trainer/virtual.ts";
import { TrainerPanel, type TrainerSettings } from "./ui/trainer-panel.ts";
import { RideRecorder } from "./sim/trainer/recorder.ts";
import { fitFileName, recorderToFit } from "./ride-export.ts";
import { type ActivitySummary, AdventureLedger, type Sport, VERDICT_LABELS } from "./sim/adventure.ts";
import { readActivityFile } from "./shared/activity-file.ts";
import { AdventurePanel, type PreviewRow } from "./ui/adventure-panel.ts";
import { JOURNEY_MAX_S, JourneySim } from "./sim/journey.ts";
import { JourneyPanel } from "./ui/journey-panel.ts";
import { AddressBook, type AddressPoint, banchiAt, shortAddress } from "./shared/world/address.ts";
import type { Junction } from "./shared/world/types.ts";
import { raceGapFactor, raceShare } from "./shared/order-race.ts";
import { APP_ORDERS, isMyAppOrder } from "./shared/app-orders.ts";
import type { PhoneBrand } from "./ui/app-theme.ts";
import { handoverWalk, urbanGapFactor, REGULAR_BIKE_STEP, cancelFee, CAR_DROP_RANGE, CAR_NEAR_DROP, CAR_ORDER_SHARE, CAR_PICKUP_RANGE, CARRIER_COST, rideBlocks, TRUCK_DROP_RANGE, TRUCK_ORDER_SHARE, TRUCK_PICKUP_RANGE, carryLimit, Delivery, type DeliveryOrder, type DeliveryResult, type Gear, GEAR_LABELS, gearBlocks, type HandoffZone, handoffZone, heldExtra, inZone, KIND_DROP_RANGE, makeOrder, orderSeed, type Place, RAIN_ORDERS, rainReward, REGULAR_AFTER, sameWay, SUPPLY_SHARE } from "./shared/delivery.ts";
import { chomeSpot, chomeSpots, GOODS_SIGNS, MEAL_SIGNS, type RoadSpot, roadSpot } from "./shared/work-places.ts";
import { FISH_ORDERS, FISHMONGER_SIGN, fishOrder, fishTurn, SUSHI_SIGN } from "./shared/fish-market.ts";
import { closeMask, closeReasonEn, mineId, newsLines, newsText, rivalLine } from "./shared/news.ts";
import { priceLabel, TEMPER_LABELS, temperOf } from "./shared/rivals.ts";
import { AD, Arena, type Company, crewPlan, DIRECT_MAX, type EconomyState, isFull, FOCUS_LABELS, focusOf, fullCheck, OPEN_DELIVERED, OPEN_MONEY, openCompany, ownCompany, partCheck, recordStyle, styleCountsOf, WEEK, windUp } from "./shared/economy.ts";
import { Market } from "./sim/market.ts";
import { OfficeKeeper } from "./sim/company-office.ts";
import { type FreightDest, truckState } from "./shared/freight.ts";
import { RankingPanel } from "./ui/ranking-panel.ts";
import { scout, scoutCheck, scoutOffer, soloRecordOf, soloRiders } from "./shared/solo-riders.ts";
import { SettingsPanel } from "./ui/settings-panel.ts";
import { RiderLink, type TrackHead } from "./online/riders.ts";
import { RemoteRiderView } from "./render/remote-riders.ts";
import { TogetherLink, type TogetherPose, type TogetherSelf } from "./online/together.ts";
import { TogetherView } from "./render/together-view.ts";
import { aheadLength, type Look as TogetherLook } from "./shared/together.ts";
import { CompanyPanel, type CompanyTab } from "./ui/company-panel.ts";
import { buildNearTurf, type NearTurf } from "./ui/turf-near.ts";
import { crewFaceImage, crewFaceSvg } from "./ui/crew-face.ts";
import { crewName } from "./shared/crew-looks.ts";
import { crewSpots } from "./shared/crew-work.ts";
import { type StreetAsk, StreetWork } from "./sim/street-work.ts";
import { type Walker, walkersNear } from "./sim/pedestrians.ts";
import { DeliveryPanel, DeliveryStrip, OfferCard, placeName } from "./ui/delivery-panel.ts";
import { L, nm, tr, yen } from "./shared/i18n.ts";
import { POLICE, policeSees, ranRed } from "./shared/police.ts";
import { CAR } from "./shared/world/signal.ts";
import { OrderPhone } from "./ui/order-phone.ts";
import { RadioApp } from "./ui/radio-app.ts";
import type { RadioInfo } from "./audio/radio.ts";
import { latestEcon } from "./audio/radio-script.ts";
import { OrderFeed } from "./sim/order-feed.ts";
import { CAR_HIT, DRIVE_BONK_PACE, DRIVE_WATTS, effectivePace, FOODS, LEGS_BACK, type Pace, PACE_ASSIST, PACE_SPEED, paceWatts, rainBikeEffects, REST_S, snowBikeEffects, Stamina } from "./shared/stamina.ts";
import { planPath, ROUTE_STYLE_LABELS, type RouteStyle } from "./sim/route-plan.ts";
import type { HandoffKind, HandoffMark } from "./render/handoff-marks.ts";
import type { AddressSign } from "./render/address-signs.ts";
import { junctionCorners, junctionShape } from "./sim/junction-shape.ts";
import { hash } from "./shared/world/hash.ts";
import { APP_STYLE_LABELS, APP_STYLE_RULES, type AppStyle, classifyOrder, FAR_DROP_RANGE, styleFromCounts, styleReward } from "./shared/app-style.ts";
import type { PlayMode } from "./world-choice.ts";
import { SHOW_UNFINISHED } from "./unfinished.ts";
import { askConfirm, payLine } from "./ui/confirm.ts";
import { bikeShopFront, isFood, jobCandidates, type RestItem, restBlock, REST_MENU, type RestStop, restStopAt, restStopsNear, REST_STOP_RANGE } from "./shared/rest-stops.ts";
import { DOOR_OUT, type ExitPath, exitPath, exitPoint, MOUNT_S, SHOP_OUT_AHEAD } from "./sim/shop-exit.ts";
import { type CardEntry, fmtSeconds, RestCard } from "./ui/rest-card.ts";
import { MyPage, type MyPageInfo } from "./ui/my-page.ts";
import type { PhoneInfo } from "./ui/order-phone.ts";
import { KIND_LABELS, kindOf, POLICY_LABELS, DRIVE_CARRY, type DriveKind, driveCheck, setDrive, VEHICLES } from "./shared/economy.ts";
import { PlayerCar } from "./render/player-car.ts";
import { ShopInterior, type ShopRoomKind, type ShopSpot } from "./render/shop-interior.ts";
import { applyMod, type CarMods, type ModId, modBlock, modCost, NO_MODS, PAINT, PAINT_CHOICES, SHELF, USED_KEI, WINTER } from "./shared/car-care.ts";
import { CAR_PART_LABELS, CAR_PARTS, type CarCare, carEffects, type CarService, carServiceBlock, carServicePrice, CAR_SERVICES, driveWear, freshCar, RESCUE, rescueCar, serviceCar, SNOW_CAR, snowCarEffects, TANK, KM_PER_L, worstCarPart } from "./shared/car-care.ts";
import { PACE_LABELS } from "./shared/stamina.ts";

/** 段の知らせ（カットイン）から説明を出すまで (ms)【初期値】 */
const STAGE_GUIDE_DELAY_MS = 2800;
/** 起点から始めた時に、押して出る自転車店を探す範囲 (m)【初期値】 */
const START_SHOP_REACH = 400;
/** 自分の車（D7a。配達の草案 33 章）: ペースの段ごとの速さ (km/h)、加速・ブレーキ (m/s²)、大きさ (m)、受け渡しで歩く時間 (s)【初期値】 */
const CAR_PACE_KMH = [0, 30, 40, 50, 60] as const;
const CAR_PACE_LABELS = ["止まる", "30km/h", "40km/h", "50km/h", "60km/h"] as const;
const CAR_SPEC: Record<DriveKind, { accel: number; brake: number; length: number; width: number }> = {
  kei: { accel: 2.2, brake: 6, length: 3.4, width: 1.48 },
  van: { accel: 1.9, brake: 6, length: 3.4, width: 1.48 },
  // 2 トン（配達の草案 36.8 の 75）: 重く、長い
  truck: { accel: 1.4, brake: 5, length: 6.2, width: 1.95 },
};
/** 自転車の箱（前の車に止まる時の長さ・幅） */
const BIKE_BOX = { length: 1.8, width: 0.6 };
// 車を駐めて歩く・積み下ろしの時間は shared/delivery.ts の PARK_WALK_S（2026-12-03 に地区で変わるようにした）
/** 自分の車は、受け渡しの円から車の大きさの分（m）はみ出して止めても渡せる（円の中心が道の端にあり、車の中心は車線の中ほどのため） */
export const CAR_REACH = 3;
import { type BikeCare, CARE_LABELS, CARE_PARTS, CARE_SERVICES, careBlock, careEffects, careFromJSON, type CareService, FRESH_CARE, serviceCare, wear, worstPart } from "./shared/bike-care.ts";
import { assistDrain, BIKE_IDS, BIKES, type BikeGarage, bikeSpec, buyBike, buyBikeBlock, buyPart, buyPartBlock, FRESH_GARAGE, garageFromJSON, garageLook, PART_IDS, PARTS, rideBike, togglePart } from "./shared/bike-shop.ts";

/** 左右位置: 1 回押した時に動く量 (m)、押し続けた時の速さ (m/s) と、動き続けるまでの時間 (ms)【初期値】（配達の草案 26 章） */
const LANE_TAP = 0.8;
/** 住所の看板を立てる交差点の範囲 (m)【初期値】（配達の草案 27 章） */
const SIGN_RANGE = 130;
const LANE_SPEED = 3.5;
const LANE_HOLD_MS = 180;
/** これより長く閉じていたら、開いた時に旅をまとめて進める (s)【初期値】 */
const JOURNEY_GAP_S = 60;
/** まとめて進める計算に 1 フレームで使う時間 (ms) */
const JOURNEY_FRAME_MS = 12;

/** 冒険の地図で、走った道と現在地の周りに未走行の道を描く距離 (m)【初期値】 */
const ADVENTURE_REVEAL = 300;
/** 配達の地図の霧（開いた地区の外）の縁をぼかす幅 (m)（開放の草案 8 章） */
const FOG_SOFT = 40;
/** 霧を晴らす所を、開いた地区の升から外へ広げる幅 (m)（縁の道まで見えるように） */
const FOG_GROW = 40;
/** 地図で見られる範囲の、開いた地区の外へのはみ出し (m)。縁の道と霧の縁が少し見える程度（開放の草案 8 章。2026-12-02 に 250 から狭めた） */
const MAP_BOUNDS_MARGIN = 60;
/** list のうち (x, z) にいちばん近い物 */
function nearestOf<T extends { x: number; z: number }>(list: T[], x: number, z: number): T | null {
  let best: T | null = null;
  let bd = Infinity;
  for (const p of list) {
    const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** 冒険のワープで、走った道・立ち寄った所からこの距離 (m) までを許す【初期値】 */
const ADVENTURE_WARP = 200;
/** 眺めている間の立ち寄りを見せる時間 (ms)【初期値】 */
const WATCH_STOP_MS = 20000;

/** 配達の注文を出す丁目を、住宅街の道を走れる範囲の縁からこれだけ内側に限る (m)（配達の草案 13 章） */
const DELIVERY_MARGIN = 150;

/** カメラの近い面の既定 (m)。一人称だけ手前にする（camera-rig.ts） */
const NEAR_DEFAULT = 0.8;

/** 名所の立ち寄りの視点: 回る半径・目の高さ・見る高さ (m) */
const LANDMARK_VIEW: Record<string, { r: number; eye: number; look: number }> = {
  tvtower: { r: 150, eye: 30, look: 70 },
  odori: { r: 120, eye: 40, look: 0 },
  clocktower: { r: 45, eye: 14, look: 9 },
  akarenga: { r: 95, eye: 28, look: 12 },
  hokudai: { r: 70, eye: 20, look: 6 },
  nakajima: { r: 60, eye: 18, look: 6 },
  jingu: { r: 70, eye: 24, look: 6 },
  asahiyama: { r: 60, eye: 20, look: 2 },
  moiwa: { r: 70, eye: 25, look: 6 },
  moere: { r: 90, eye: 30, look: 12 },
  okurayama: { r: 220, eye: 60, look: 40 },
  hitsujigaoka: { r: 18, eye: 5, look: 4 },
};

/** 雪の日に冬タイヤが無い車の知らせ（2026-11-30） */
const snowSlowNote = () => L(`雪の路面　冬タイヤが無いので速さ ${Math.round(SNOW_CAR.speed * 10)} 割`, `Snowy road: no winter tires, speed ${Math.round(SNOW_CAR.speed * 100)}%`);
/** 曜日（月〜日）を今の言語にする（英語は Mon〜Sun） */
const weekdayText = (w: string) => L(w, tr(`${w}曜`));

/** 足した行き先の 1 か所。rest は店・自販機の前で止まる所、stop は着いたら止まる所（頼み事の人など）、no・phase は注文の受け取り・届け先 */
interface Waypoint {
  x: number;
  z: number;
  rest?: RestStop;
  stop?: boolean;
  no?: number;
  phase?: string;
}
/** 足せる行き先の数（今の行き先も入れて） */
const WAYPOINT_MAX = 5;

export class Game {
  readonly input = new Input();
  readonly hud: Hud;
  readonly player = new PlayerModel();
  readonly manual = new ManualPower();
  readonly auto = new AutoPower(150);
  ride: Ride | null = null;
  watching = false;
  paused = false;
  /** 自転車と装いの設定（M4 で platform の保存に載せる） */
  outfit: Outfit = DEFAULT_OUTFIT;
  private outfitPanel: OutfitPanel;
  /** 画面のドラッグで視点を回す */
  readonly orbit: OrbitDrag;
  private pausedBeforeOutfit = false;
  /** 自転車の見た目の画面を開いた自転車店（店の札へ戻る。メニューの装いなら null） */
  private outfitShop: RestStop | null = null;
  camera: CameraMode = "chase";
  /** 時間の倍率（検証用） */
  timeScale = 1;
  private acc = 0;
  private lastT = performance.now();
  private hudT = 0;
  private smoothEye: { x: number; y: number; z: number } | null = null;
  private anchor: { x: number; z: number };
  /** フレーム間隔（計測用） */
  readonly frameDt: number[] = [];
  private status: HTMLElement;
  /** 保存する設定 */
  settings: SaveSettings = { ...DEFAULT_SETTINGS };
  /** 走った道路の区間（走り直しても引き継ぐ） */
  ridden = new RiddenLog();
  stamps: Stamp[] = [];
  /** 保存データを読み終えた（読み終えるまで道路に乗せない） */
  private loaded = false;
  /** 続きから始める位置と記録 */
  /** ワープで引き継ぐ行き先（次に走り始めた時に探し直す） */
  private carryGoal: { x: number; z: number } | null = null;
  private resume: { pos: SaveData["pos"]; odometer: number; climb: number; time: number; generator: number } | null = null;
  private saveT = 0;
  /** 最後に保存した時刻（確認用） */
  lastSaved = "";
  /** 保存した後（アカウントの同期。main.ts） */
  onSaved: () => Promise<void> | void = () => {};
  /** 保存を止める（サーバーの保存を手元に入れて読み込み直す間。配達の草案 23.3） */
  blockSave = false;
  /** 眺める乗り方で自動で切り替えた視点の記録（確認用） */
  readonly watchCameraLog: { t: number; camera: CameraMode }[] = [];
  /** 最後に描いた時刻（フレームレートの上限用） */
  private lastDraw = 0;
  private routeSel: HTMLSelectElement;
  readonly minimap: Minimap;
  readonly mapOverlay: MapOverlay;
  /** 立ち寄った店の識別子 */
  stampSet = new Set<string>();
  private minimapT = 0;
  /** 喫茶店に立ち寄っている間の店（モック仕様 7.1） */
  /** 立ち寄り中（喫茶店か名所のどちらか） */
  stop: { cafe: Cafe | null; landmark: LandmarkData | null; t0: number } | null = null;
  /** 名所帳から選んだ行き先の名所（地図を押して行き先を変えたら null） */
  goalLandmark: LandmarkData | null = null;
  /** 直前に立ち寄った名所。150m 離れるまで同じ名所に立ち寄りにしない（"*" は走り始めた所） */
  private lastLandmark: { id: string; x: number; z: number } | null = null;
  /**
   * 名所の行き先から一番近い走る道の点の距離と高さ（山の上の名所で着いたとみなす範囲を広げ、麓では着かないようにする）。
   * 行き先の経路と同じく、道路網のつながりの外の切れ端（Road.island）は除く
   */
  private landmarkNear = new Map<string, { d: number; y: number } | null>();
  private landmarkBook = new LandmarkBook();
  /** 出発した店（60m 離れるまで、また止まっても立ち寄りにしない） */
  private lastCafe: { id: string; x: number; z: number } | null = null;
  private stopPanel = new StopPanel();
  /** 交通（都市と交通の草案 6 章）。端末ごとに出し、同期しない */
  readonly traffic: Traffic;
  /** 島でほかの人と走る（影。島でほかの人と走る草案 3 章）。島だけ */
  readonly riderLink: RiderLink | null = null;
  readonly remoteRiders: RemoteRiderView | null = null;
  /** 島で一緒に走る（島で一緒に走る草案）。島だけ */
  readonly together: TogetherLink | null = null;
  readonly togetherView: TogetherView | null = null;
  private togetherNow: TogetherPose[] = [];
  private othersSel: HTMLSelectElement | null = null;
  private minimapSel: HTMLSelectElement;
  /** 音（モック仕様 7.5） */
  readonly sound = new SoundSystem();
  private volumeSel: HTMLSelectElement;
  /** いまの場所の天候（画面に出す名前と、描く雲・霧の量） */
  weatherNow: Weather = FIXED_WEATHER.clear;
  /** 次の空の計算で、雲と霧をすぐに切り替える */
  private skySnap = true;
  private skyT = 0;
  /** 世界の時計のずれ (ms、検証用) */
  clockOffset = 0;
  /** 検証用: 保存しない形で時刻・天候を決める（URL の ?time= ?weather= と window.__dev） */
  forceSky: { hour?: number; weather?: WeatherKind } | null = null;
  /** 保存データを読み終えた時（保存がなければ null） */
  readonly ready: Promise<SaveData | null>;
  readonly title: TitleScreen;
  readonly help: ControlsHelp;
  /** 設定の画面（App Store の草案 6.2）。ホームと走っている間のメニューから開く */
  readonly settingsPanel: SettingsPanel;
  private pausedBeforeSettings = false;
  /** サイクリングのチェックポイント（名所のそばを通る。App Store の草案 6.3）を調べた時刻 */
  private checkpointAt = 0;
  private muteSel: HTMLSelectElement;
  /** 系統ごとの音量とボタンの音（App Store の草案 3.4） */
  private soundSels: { bgm: HTMLSelectElement; sfx: HTMLSelectElement; env: HTMLSelectElement; clicks: HTMLSelectElement } | null = null;
  private stampBook = new StampBook();
  private fpsSel: HTMLSelectElement;
  /** トレーナー・心拍計（トレーナー連携の草案）。時刻は実時間（機器の通知と同じ） */
  readonly trainer = new TrainerLink(() => performance.now());
  private trainerPanel: TrainerPanel;
  /** 機器を選ぶ画面・最初の接続の途中の役割 */
  private trainerBusy: DeviceRole | null = null;
  private trainerError = "";
  /** 最後に送ろうとした勾配（効きを掛けた後。接続点を曲がっている間はこれを保つ） */
  private trainerGradeNow = 0;
  private trainerPanelT = 0;
  /** 開発用の仮想の機器（window.__dev から出力を変えたり切ったりする） */
  readonly virtualDevices: Partial<Record<DeviceRole, VirtualDevice>> = {};
  /** トレーナーで走った記録（トレーナー連携の草案 6章）。世界ごとに 1 つ */
  recorder: RideRecorder;
  private recordLoaded = false;
  private recordSaveT = 0;
  /** 記録を消す確認（1 回目に押した時刻） */
  private clearArmedAt = -Infinity;
  /** 最後に書き出したファイルの名前（確認用） */
  lastExport = "";
  /** 遊び方（配達の草案 28 章） */
  readonly mode: PlayMode;
  /** 冒険の乗り方の帳簿（冒険の草案）。自由で始めた世界は null。配達では使わない（保存には残す） */
  adventure: AdventureLedger | null = null;
  private keptAdventure: SaveData["adventure"] = null;
  private adventurePanel = new AdventurePanel();
  /** メニューの「冒険」（仕上がるまで、開発の時か冒険を始めてある記録だけ出す） */
  private adventureBtn: HTMLButtonElement | null = null;
  /** 取り込む前の記録（ファイルから読んだ物） */
  pendingImports: ActivitySummary[] = [];
  private journeyPanel = new JourneyPanel();
  /** 閉じていた間の旅をまとめて進めている計算 */
  catchup: JourneySim | null = null;
  /** 世界地図に出す短い知らせ（冒険のワープを断った時など） */
  private mapNote: { text: string; until: number } | null = null;
  /** 住所（北海道の世界。配達の草案 13 章） */
  addresses: AddressBook | null = null;
  /** 碁盤の番地（島。丁目ごとの [x, z, 番地, ...]） */
  private banchi: Record<string, number[]> | null = null;
  /** 実績の記録（島の草案 6 章） */
  private record = { fast: 0, perfectDays: 0, perfectDay: -1, places: new Set<string>(), landmarks: new Set<string>() };
  private landmarkCheckAt = 0;
  /** 配達の注文を出す丁目と、配達を受けられる範囲（世界座標） */
  private deliveryArea: { x0: number; z0: number; x1: number; z1: number; points: AddressPoint[] } | null = null;
  /** 配達の丁目に数える住所か（札幌は碁盤だけ。島の草案 15.17）。住所を読むまでは何も数えない */
  private isDeliveryAddress: (p: AddressPoint) => boolean = () => false;
  /** 開いた地区（配達の草案 36.7）。注文はこの地区の中だけ */
  /** 地区の決め事（世界ごと。札幌・はまなす島） */
  areaRules: AreaRules = SAPPORO_AREA_RULES;
  areas = new Set<AreaId>([SAPPORO_AREA_RULES.start]);
  /** 開いたが、まだ寄る所に寄っていない地区（寄ると手当。地区の開放の草案） */
  areaVisit = new Set<AreaId>();
  /** 通れない所の判定の覚え（10m の升ごと。開いた地区が変わったら捨てる） */
  private gateCache: { key: string; cells: Map<number, boolean> } = { key: "", cells: new Map() };
  /** 通れない所に当たった知らせを最後に出した時と、その時の当たりの番号 */
  private gateNoteAt = -1e9;
  private gateSeen = 0;
  private openPts: { n: string; list: AddressPoint[] } | null = null;
  /** 配達の範囲の丁目ごとの止まる所（道路の全部から。面した走れる道の無い丁目は無い。配達の草案 24.4） */
  private spots: Map<string, RoadSpot> | null = null;
  /** 車で止まれる所（自転車道を除いた道路から。配達の草案 36.13） */
  private carSpots: Map<string, RoadSpot> | null = null;
  /** 経路が引けなくなった時刻（世界の秒。止まるまでの見張り） */
  private noPlanSince: number | null = null;
  /** 経路が引けずに止めた時のペース（経路がまた引けたら戻す） */
  private noPlanPace: Pace | null = null;
  private noPlanTurned = false;
  /** 出している注文（受ける前）と、受けている配達 */
  private offer: DeliveryOrder | null = null;
  /** 受けている注文（先頭が向かっている注文。リアキャリアで 2 件まで。配達の草案 22.6 の 49） */
  deliveries: Delivery[] = [];
  get delivery(): Delivery | null {
    return this.deliveries[0] ?? null;
  }
  /** 自転車の装備（保存する） */
  gear: Gear = "bag";
  /** もう注文を受けられない */
  private get full(): boolean {
    return this.deliveries.length >= this.carry();
  }
  /** 買い物を頼んで待っている人の注文の番号 */
  private waitingNo = -1;
  private orderNo = 0;
  /** 所持金（経営していない時）・届けた数・期限に間に合った数（配達の草案 14 章。保存する） */
  private wallet = START_MONEY;
  /** 払った時の見せ方（src/ui/money-toast.ts） */
  readonly moneyToast = new MoneyToast();
  /** おまかせの間の報告と、タブを隠した時刻（配達の草案 42 章） */
  private omakaseReport = new OmakaseReport();
  private hiddenAt = 0;
  /**
   * 戻った時に走り始める所（配達の草案 45 章）。業者にいれば営業所、おまかせならおまかせの自分が最後にいた所。
   * 決まるまで（住所・経済の場を読み込むまで）place() は待つ。until を過ぎたら諦めて保存した所から
   */
  private startAt: { kind: "depot" } | { kind: OmakaseEnd; pick: number } | null = null;
  private startAtUntil = 0;
  /** 画面に出せるようになったら出す知らせ（走り始めた所） */
  private startNote = "";
  /** 所持金。経営している間は業者の資金（配達の草案 21.1 の 32） */
  get money(): number {
    const c = this.market ? ownCompany(this.market.state) : null;
    return c ? c.cash : this.wallet;
  }
  set money(v: number) {
    const c = this.market ? ownCompany(this.market.state) : null;
    // 払った時の音と見せ方（店・自販機・整備・買い物。受け取るお金は届けた音と「届けた」の画面に入れてある）
    const before = this.money;
    if (this.loaded && v < before - 0.5) {
      this.sound.play("coin");
      this.moneyToast.spent(before - v, v, c ? "業者の資金" : "所持金");
    }
    if (c) c.cash = Math.round(v);
    else this.wallet = v;
  }
  delivered = 0;
  onTime = 0;
  /** 配達の案内（草案 3.3・14.1）: none = 住所と地図だけ、map = 地図に行き先の印、route = 経路を自動で引く */
  deliveryGuide: WorkSave["guide"] = "route";
  /** 経路の引き方（草案 14.1） */
  routeStyle: RouteStyle = "short";
  /** 脚と体力（草案 14.2）。眺める乗り方では使わない */
  stamina = new Stamina();
  /** 配達アプリ（草案 14.3）を入れているか */
  appOn = true;
  /**
   * 出している注文の知らせ（道端の頼み事・家からの発送。その場から離れると消える。配達の草案 16 章）。
   * 配達アプリ・常連の店の注文は右上の一覧（feed）に出す（27 章）
   */
  private cardOffer: { order: DeliveryOrder; until: number | null; ask: StreetAsk | null } | null = null;
  /** 配達アプリの注文の一覧と、それを出す右上の画面（配達の草案 27 章） */
  readonly feed = new OrderFeed();
  private phone!: OrderPhone;
  /** ゲーム内ラジオ（App Store の草案 7.13） */
  radioApp!: RadioApp;
  /** 町で見つかる仕事（頼み事の人・旗の家・店）。北海道の世界で住所を読めた時だけ */
  streetWork: StreetWork | null = null;
  /** 店ごとの届けた件数（常連の判定） */
  regulars: Record<string, number> = {};
  /** 買い物を頼んだ人（届けるまで待っている。描く時だけ使う） */
  private waitingPerson: Walker | null = null;
  /** 地図で頼み事・旗の家の前を行き先にした（着いたら止まる） */
  private stopAtGoal = false;
  /**
   * 足した行き先（2026-12-05 のユーザーの指定「同時に 3 件受けられるので、5 つくらい先まで行き先を登録したい」）。
   * wpNow は今の行き先、waypoints はその後に回る所（合わせて WAYPOINT_MAX か所まで）。回っている間は注文の案内で行き先を変えない
   */
  private wpNow: Waypoint | null = null;
  private waypoints: Waypoint[] = [];
  /** 検証用: 世界の時刻（UNIX 秒）に足す秒 */
  workClockOffset = 0;
  private offerCard: OfferCard;
  /** 配達中に経路の終わりに着いたので、止まるまでブレーキをかけている */
  private arriving = false;
  private goalWasReached = false;
  private workSelects: { guide?: HTMLSelectElement; route?: HTMLSelectElement; app?: HTMLSelectElement } = {};
  private deliveryPanel = new DeliveryPanel();
  /** 経済の場（業者・縄張り・順位。配達の草案 18 章）。住所を読めた北海道の世界だけ */
  market: Market | null = null;
  /** 経営している会社の事務所（町並みの草案 5 章） */
  private offices = new OfficeKeeper();
  private economySaved: EconomyState | null = null;
  private rankingPanel = new RankingPanel();
  private companyPanel = new CompanyPanel();
  private marketT = 0;
  private freightT = 0;
  /** 縄張りを塗った画像（地図に重ねる） */
  private territoryImg: { canvas: HTMLCanvasElement; version: number; near?: NearTurf } | null = null;
  private deliveryStrip: DeliveryStrip;
  /** 受け取った・届けた直後の短い知らせ */
  private deliveryNote: { text: string; until: number } | null = null;
  /** 受け渡しの所（行き先ごとの円と光の柱。配達の草案 26 章）。道路が読み込まれていない間は作らない */
  private zones = new WeakMap<Place, { zone: HandoffZone; y: number; road: string; px: number; pz: number; py: number }>();
  /** 車で乗っている時の受け渡しの円（止まる所が自転車道でない所） */
  private carZones = new WeakMap<Place, { zone: HandoffZone; y: number; road: string; px: number; pz: number; py: number }>();
  /** 経路の案内で円へ寄せるために動かした左右位置（受け渡しの後に戻す） */
  private steeredToZone = false;
  /** 対向車線の側の円の手前で、向かいの車が過ぎるのを待っている（止まる）。待ち始めた時刻 */
  private zoneHold = false;
  private zoneWaitSince: number | null = null;
  /**
   * 車で受け渡す間、自分の車線に駐めた車から人が歩いて建物へ行き、戻ってくる（2026-12-03 のユーザーの指定）。
   * その間は車を動かさない。t0・ms は performance.now の時刻と長さ、carry は荷を持って行く（渡す）か持って戻る（受け取る）か
   */
  /** 信号無視で反則金を取られた時刻（performance.now。続けて取らない） */
  private finedAt = -1e9;
  private carErrand: { t0: number; ms: number; from: { x: number; y: number; z: number }; door: { x: number; z: number }; speed: number; out: boolean } | null = null;
  /** 車に当たった時刻（同じ車で続けて減らさない） */
  private carHits = new Map<number, number>();
  /** 「横」で押した回数（配達員ごと。相手の一言を選ぶ。配達の草案 39 章） */
  private yoseCount = new Map<number, number>();
  /** 体力を戻す所（配達の草案 28 章）: 近くの物（描く・止まって買う）と、建物ごとに決めた所の覚え */
  restStops: RestStop[] = [];
  private restCache = new Map<number, RestStop | null>();
  /** 起点から始めた: はじめの所の自転車店から、自転車を押して道へ出る（配達の草案 40.2）。店の段の前でも出す */
  private startFromShop = false;
  private restT = 0;
  private restMap: { t: number; list: RestStop[] } | null = null;
  private restCard!: RestCard;
  /** 札を閉じた所（離れるまで出さない） */
  private restDismissed: string | null = null;
  /**
   * 自転車店から道へ出る（配達の草案 40 章）。札を出している間（wait）は店先に自転車を持って立ち、札を閉じると（walk）道へ押して歩き、
   * 走り出す所で乗る（mount）。その間は走りを止めておく
   */
  /** 店の中の部屋（自転車・車を店で買う草案 S3）。初めて入った時に作る */
  private shopRoom: ShopInterior | null = null;
  /** 前の描画で店の中にいたか */
  private shopWas: ShopRoomKind | null = null;
  /** 店の人の吹き出し */
  private shopBubble: HTMLElement | null = null;
  private shopBubbleUntil = 0;
  /** 店の中の札の頁（頁が替わった時だけ視点を寄せ直す） */
  private shopPage = "";
  /** 前に「いらっしゃい」と言った店と時刻 */
  private shopGreeted: { id: string; t: number } | null = null;
  private shopOut: { st: RestStop; phase: "wait" | "walk" | "mount"; t: number; path: ExitPath | null; walked: number; eye: { x: number; y: number; z: number } | null } | null = null;
  /** 体力が少ない知らせを出した段（0.3・0.15） */
  private lowWarned = 1;
  private wasExhausted = false;
  /** 円を押して向かっている所（着いたら、店は自動で頼む・自販機は品書きを出す。配達の草案 30 章） */
  private restGoal: RestStop | null = null;
  /** 向かっている自転車店に、着いたら聞かずに入る（goToRest の enter） */
  private restGoalEnter = false;
  /**
   * 頼んだ時の演出（自販機は飲む 3 秒、店は入店して出てくる 5 秒）。終わった時に払って体力を戻す。
   * keep: 品書きから選んだ（自販機）。終わった後も品書きを開いたままにする
   */
  restAction: { stop: RestStop; item: RestItem; t0: number; ms: number; bike: { x: number; y: number; z: number }; keep?: boolean } | null = null;
  /** 自転車の傷み（配達の草案 29 章）と、傷みの知らせを出した段（0.5・0.25）、傷めた所までの走った距離 */
  care: BikeCare = { ...FRESH_CARE };
  /** 持っている自転車と手を入れる物（自転車・車を店で買う草案 S1）。配達の走り・見た目に効く */
  garage: BikeGarage = { ...FRESH_GARAGE };
  private careWarned = 1;
  private careOdo = NaN;
  /** 自分の車の燃料と傷み（車の種類ごと。D7b）と、燃料を使った所までの走った距離、燃料の知らせの段 */
  carCare: Partial<Record<DriveKind, CarCare>> = {};
  /** 自分の車の付け替え（車の種類ごと。D7c） */
  carMods: Partial<Record<DriveKind, CarMods>> = {};
  /** 雪の日で、冬タイヤが無く遅くなっている（知らせを 1 回だけ出す） */
  private snowSlow = false;
  /** 雪の日に自転車で走っている（知らせを 1 回だけ出す） */
  private snowBike = false;
  /** 雨の日に自転車で走っている（知らせを 1 回だけ出す） */
  private rainBike = false;
  private carOdo = NaN;
  private fuelWarned = 1;
  private cargoKey = "";
  /** 自分で乗っている車（D7a。null なら自転車） */
  driving: DriveKind | null = null;
  /** 開業の前に個人で買った中古の軽自動車と、それに乗っているか（配達の草案 36.8 の 74）。開業すると業者の車になる */
  ownCar = false;
  ownDrive = false;
  private playerCar = new PlayerCar();
  /** 世界の今日の数（マイページ・配達アプリの記録。配達の草案 32 章） */
  dayStats: { day: number; delivered: number; earned: number; onTime: number; newPlaces?: number; paid?: DailyKind[] } = { day: -1, delivered: 0, earned: 0, onTime: 0 };
  /** 前の日までの日ごとの稼ぎ（マイページの棒。配達の草案 36 章 D8b） */
  dayLog: DayRecord[] = [];
  /** 済んだ段（段が済んだ時の知らせ用。読み込んだ時の段は知らせない） */
  private careerSeen: Set<CareerId> | null = null;
  private careerCheckAt = 0;
  /** 段で開く仕組み（開放の草案）: 届いた段・所属の問いかけに答えたか・段の無かった保存（市場ができてから決める） */
  unlockStage = 0;
  private joinAnswered = false;
  private unlockLegacy = false;
  private unlockCheckAt = 0;
  /** 開発の確かめで全部を出す（?unlock=all） */
  private readonly unlockAll = typeof location !== "undefined" && new URLSearchParams(location.search).get("unlock") === "all";
  /** 段で出し分けるメニューのボタン */
  private stageBtns: { gear?: HTMLButtonElement; ranking?: HTMLButtonElement; app?: HTMLButtonElement; company?: HTMLButtonElement; guide?: HTMLButtonElement } = {};
  private joinCard: JoinCard | null = null;
  /** 届けた時の左下の知らせ（押すと届けた画面） */
  private resultToast!: ResultToast;
  /** 段が開いた時の説明（開放の草案 7 章）。pending は知らせた段と、出してよくなる時 */
  private stageGuide: StageGuide | null = null;
  /** 初めて車に乗った時の説明を出したか（保存する） */
  private carGuideSeen = false;
  /** 正社員と求人・面接の説明を出したか（保存する。雇用の草案 12 章） */
  private staffGuideSeen = false;
  /** 職業安定所にした建物の種（島の配達の範囲の頁を読み終えた後に決める。雇用の草案 4 章） */
  private jobSeeds: Set<number> | undefined;
  private jobLoading = false;
  /** 正社員の面接（雇用の草案 5.2）。later は「後で」を押した所（離れるまで釦を出さない） */
  private interviewCard: InterviewCard | null = null;
  private interviewLater: { x: number; z: number } | null = null;
  private stageGuidePending: { stage: number; at: number; until: number } | null = null;
  /** 受け取り・受け渡し・店の人の言葉（配達の草案 38.2） */
  private talkToast: TalkToast | null = null;
  /** はじめの案内（配達の草案 38.3）。配達の時だけ */
  coach: Coach | null = null;
  private guideCheckAt = 0;
  /** 地区の案内を出した時の開いた地区の数（増えたら閉じる） */
  private guideAreas = 0;
  private myPage = new MyPage();
  private lastCarHit = -Infinity;

  constructor(
    private view: WorldView,
    private roads: RoadClient,
    start: { x: number; z: number } = view.world.origin,
    opts: { resume?: boolean; title?: boolean; dev?: boolean; mode?: PlayMode; start?: TitleChoice } = {},
  ) {
    this.anchor = { ...start };
    // 配達は配達の範囲のある世界だけ（札幌・初期の島。配達の草案 28 章、島の草案）
    this.mode = opts.mode === "delivery" && view.world.delivery ? "delivery" : "cycling";
    this.areaRules = view.world.delivery?.areas ?? SAPPORO_AREA_RULES;
    this.areas = new Set<AreaId>([this.areaRules.start]);
    this.title = new TitleScreen(view.world, this.mode);
    this.help = new ControlsHelp(this.mode);
    // 出典（北海道の世界は走っている間も見える所に出す。北海道の草案 3.1・3.2）
    this.traffic = new Traffic(roads.net, (Date.now() & 0x7fffffff) | 1, (x, z) => view.heights.height(x, z));
    this.traffic.options = qualityProfile(view.quality).traffic;
    this.traffic.police = qualityProfile(view.quality).police;
    // 車の量は都市度で増減する（島の中心・商店街の通りで多く、郊外で少ない。アプリの奪い合いの草案 21 章）
    this.traffic.urban = view.world.cars ?? null;
    // 交通の車は赤信号で止まる（2026-12-03 のユーザーの指定）
    this.traffic.signalAt = (x, z, dx, dz) => view.realSigns?.signalCodeFacing(x, z, dx, dz, 35) ?? null;
    const st = this.settings;
    const settings: Settings = { power: this.manual.setting, sway: st.sway, quality: view.quality, clock: st.clock, hour: st.hour, weather: st.weather, camera: this.camera };
    this.hud = new Hud(this.input, settings, this.mode, view.world.id === "island");
    // データの出典は、走っている画面には出さず、起動画面・世界地図・メニューに出す（北海道の草案 3.1 で起動画面・メニューのどれでもよい。配達の草案 27.6）
    if (view.world.attribution.length) this.hud.addMenuFooter(creditLine(view.world, "menu-credit"));
    this.hud.onSettings = (s) => this.applySettings(s, true);
    this.hud.onRest = (k) => this.restNearest(k);
    // 小地図と世界地図（モック仕様 7.4）
    this.minimap = new Minimap(this.hud.root, () => this.toggleMap());
    // 小地図とスマホは指で引いて画面の好きな所へ（2026-12-03 のユーザーの指定。drag-place.ts）
    {
      const w = this.minimap.wrap;
      const drag = new DragPlace(w, "minimap");
      // 画面の左寄りでは、＋－を円の右に出す（画面の外へはみ出さないように）
      drag.onPlace = (r) => w.classList.toggle("zoom-right", r.left < 50);
    }
    this.mapOverlay = new MapOverlay(roads.seed, view.world);
    this.mapOverlay.onClearGoal = () => {
      this.clearWaypoints();
      // 店・自販機へ向かっていたのもやめる（残っていると、離れた時に経路を引き直していた）
      this.restGoal = null;
      this.goalLandmark = null;
      this.ride?.setGoal(null);
    };
    // 音量と消音
    this.volumeSel = this.hud.addSelect(
      "音量",
      [
        ["1", "100%"],
        ["0.6", "60%"],
        ["0.3", "30%"],
        ["0.15", "15%"],
        ["0.05", "5%"],
      ],
      String(this.settings.volume),
      (v) => {
        this.settings.volume = Number(v);
        this.sound.setVolume(this.settings.volume, this.settings.muted);
        void this.save();
      },
    );
    this.muteSel = this.hud.addSelect(
      "消音",
      [
        ["off", "切"],
        ["on", "入"],
      ],
      this.settings.muted ? "on" : "off",
      (v) => {
        this.settings.muted = v === "on";
        this.sound.setVolume(this.settings.volume, this.settings.muted);
        void this.save();
      },
    );
    this.sound.setVolume(this.settings.volume, this.settings.muted);
    this.addSoundSettings();
    // 交通量は標準で固定し、設定に出さない（2026-12-05 のユーザーの指定）。前に選んだ値が保存に残っていても使わない
    this.traffic.level = "normal";
    // 小地図の向き（2026-12-03）: 北が上（既定）か、進む向きが上
    this.minimapSel = this.hud.addSelect(
      "小地図の向き",
      [
        ["north", "北が上"],
        ["heading", "進む向きが上"],
      ],
      this.settings.minimapOrient,
      (v) => {
        this.settings.minimapOrient = v;
        this.minimap.orient = v;
        void this.save();
      },
    );
    this.minimap.orient = this.settings.minimapOrient;
    // ほかの人（影）: 島だけ。表示しない時は読みにも行かない
    if (view.world.id === "island") {
      const link = new RiderLink(view.world.generator, this.settings.others);
      this.riderLink = link;
      this.remoteRiders = new RemoteRiderView();
      view.scene.add(this.remoteRiders.group);
      this.together = new TogetherLink();
      this.togetherView = new TogetherView();
      view.scene.add(this.togetherView.group);
      this.othersSel = this.hud.addSelect(
        "ほかの人",
        [
          ["on", "表示する"],
          ["off", "表示しない"],
        ],
        this.settings.others ? "on" : "off",
        (v) => {
          this.settings.others = v === "on";
          link.show = this.settings.others;
          void this.save();
        },
      );
    }
    // 設定の画面: メニューの設定の行をここへ移す。走っている間に開いたら一時停止する
    this.settingsPanel = new SettingsPanel(this.hud.settingsRows);
    this.settingsPanel.onOpen = () => {
      if (this.title.visible) return;
      this.hud.toggleMenu(false);
      this.pausedBeforeSettings = this.paused;
      this.paused = true;
    };
    this.settingsPanel.onClose = () => {
      if (!this.title.visible) this.paused = this.pausedBeforeSettings;
    };
    if (view.world.attribution.length) this.settingsPanel.addFooter(creditLine(view.world, "menu-credit"));
    this.hud.addButton("設定", () => this.settingsPanel.open(), "main");
    this.stopPanel.onDepart = () => this.depart();
    this.stampBook.onPick = (st) => this.startFrom(st);
    this.hud.addButton(
      "地図",
      () => {
        this.hud.toggleMenu(false);
        this.toggleMap();
      },
      "main",
    );
    if (this.mode === "cycling")
      this.hud.addButton("スタンプ帳", () => {
        this.hud.toggleMenu(false);
        this.stampBook.open(this.stamps);
      });
    // チェックポイント（名所帳。北海道の世界・島。名所の草案、App Store の草案 6.3）: 取った所へワープできる
    if (view.world.local && this.mode === "cycling") {
      this.landmarkBook.onGoal = (lm) => this.goToLandmark(lm);
      this.landmarkBook.onStart = (st) => this.startFrom(st);
      this.hud.addButton("チェックポイント", () => {
        this.hud.toggleMenu(false);
        this.openLandmarkBook();
      });
    }
    // 配達（北海道の世界。配達の草案 13 章、D0）
    this.deliveryStrip = new DeliveryStrip(this.hud.root);
    this.offerCard = new OfferCard(this.hud.root);
    this.resultToast = new ResultToast(this.hud.root);
    this.phone = new OrderPhone(this.hud.root);
    new DragPlace(this.phone.root, "phone", (t) => !t.closest(".phone-list"));
    this.talkToast = new TalkToast(this.hud.root);
    this.phone.onAccept = (no) => this.acceptFromPhone(no);
    this.radioApp = new RadioApp(this.phone, this.hud.root, this.sound, () => this.radioInfo());
    this.restCard = new RestCard(this.hud.root);
    // 円を押す・クリックする（ドラッグで視点を回した時は除く）
    {
      const el = view.renderer.domElement;
      let down: { x: number; y: number; t: number } | null = null;
      el.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
      el.addEventListener("pointerup", (e) => {
        const d = down;
        down = null;
        if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 450) return;
        const r = el.getBoundingClientRect();
        this.tapAt(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      });
    }
    this.restCard.onClose = () => {
      this.restDismissed = this.restCard.stop?.id ?? null;
      this.restCard.hide();
      this.leaveShop();
    };
    this.offerCard.onAccept = () => this.acceptCardOffer();
    this.offerCard.onSkip = () => this.skipCardOffer();
    if (this.mode === "delivery") this.setupDelivery();
    else if (view.world.delivery) {
      // サイクリングでも、デリバリーライバルズの配達員が配達の範囲の町を走る（App Store の草案 6.3。1.0 は一人用なので NPC）
      const b = view.world.delivery.box;
      this.traffic.couriers = (x, z) => (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 ? 1 : 0);
      this.loadCyclingAddresses();
    }
    // トレーナー（トレーナー連携の草案 5章）
    this.trainerPanel = new TrainerPanel(this.trainerSettings(), !!opts.dev);
    this.trainerPanel.onConnect = (role) => void this.connectDevice(role);
    this.trainerPanel.onDisconnect = (role) => {
      this.trainer.detach(role);
      this.trainerError = "";
      this.refreshTrainer();
    };
    if (opts.dev) this.trainerPanel.onVirtual = (role) => void this.attachVirtual(role);
    this.trainerPanel.onExport = () => void this.exportRecord();
    this.trainerPanel.onClearRecord = () => this.clearRecord();
    this.recorder = new RideRecorder(view.world.id);
    void platform.storage.load(this.recordKey).then((text) => {
      try {
        const r = text ? RideRecorder.fromJSON(JSON.parse(text)) : null;
        if (r && r.world === view.world.id) this.recorder = r;
      } catch {
        /* 壊れた記録は使わない */
      }
      this.recordLoaded = true;
      this.refreshTrainer();
    });
    this.trainerPanel.onSettings = (t) => {
      if (t.effect !== undefined) this.settings.trainerEffect = t.effect;
      if (t.bodyMass !== undefined) this.settings.bodyMass = t.bodyMass;
      if (t.bikeMass !== undefined) this.settings.bikeMass = t.bikeMass;
      if (t.route !== undefined) this.settings.trainerRoute = t.route;
      this.applyMass();
      void this.save();
    };
    this.trainer.onChange = () => this.refreshTrainer();
    // 冒険（冒険の草案 5 章）
    this.adventurePanel.onFiles = (files) => void this.readImportFiles(files);
    this.adventurePanel.onSport = (i, sport) => this.setPendingSport(i, sport);
    this.adventurePanel.onConfirm = () => this.confirmImports();
    this.adventurePanel.onCancelPreview = () => {
      this.pendingImports = [];
      this.adventurePanel.showPreview([]);
    };
    this.adventurePanel.onJourney = () => {
      this.adventurePanel.close();
      this.settings.watchRoute = "unridden";
      this.routeSel.value = "unridden";
      this.paused = false;
      this.depart();
      this.setWatching(true);
      // 旅に出る: 閉じている間も進む（冒険の草案 4.2）
      const now = Date.now() / 1000;
      if (this.adventure) this.adventure.journey = { startedAt: now, lastSimulated: now };
      void this.save();
    };
    this.adventurePanel.onLastJourney = () => {
      const l = this.adventure?.lastJourney;
      if (!l) return;
      this.adventurePanel.close();
      this.journeyPanel.open(l, this.adventure!.balance);
    };
    this.adventurePanel.onFree = () => {
      if (this.adventure) this.adventure.mode = "free";
      void this.save();
      this.adventurePanel.update(this.adventureView());
    };
    // 冒険・トレーナーは仕上がるまで開発の時だけ出す（2026-12-05 のユーザーの指定。src/unfinished.ts）。
    // 冒険を始めてある記録は、ファイルを読ませて続けられるように冒険だけ出す
    if (this.mode === "cycling") {
      this.adventureBtn = this.hud.addButton("冒険", () => {
        this.hud.toggleMenu(false);
        this.adventurePanel.open(this.adventureView());
        this.adventurePanel.showPreview(this.previewRows());
      });
      this.showAdventureBtn();
      if (SHOW_UNFINISHED)
        this.hud.addButton("トレーナー", () => {
          this.hud.toggleMenu(false);
          this.refreshTrainer();
          this.trainerPanel.open();
        });
    }
    // 眺める乗り方の設定（モック仕様 7.2）
    this.routeSel = this.hud.addSelect(
      "眺める進路",
      [
        ["unridden", "未走行の道を優先"],
        ["follow", "道なり"],
      ],
      this.settings.watchRoute,
      (v) => {
        this.settings.watchRoute = v;
        void this.save();
      },
      "mode",
    );
    this.fpsSel = this.hud.addSelect(
      "眺める時の fps",
      [
        ["30", "30 fps"],
        ["free", "上限なし"],
      ],
      this.settings.fps30 ? "30" : "free",
      (v) => {
        this.settings.fps30 = v === "30";
        void this.save();
      },
      "mode",
    );
    // 眺める乗り方はサイクリングだけ（配達の草案 28 章）
    if (this.mode === "delivery") for (const sel of [this.routeSel, this.fpsSel]) sel.closest(".menu-row")?.remove();
    view.scene.add(this.player.group);
    view.scene.add(this.playerCar.group);
    // 軽量画質では自転車とライダーも簡略版
    this.player.setLod(qualityProfile(view.quality).lite ? "low" : "high");
    // 装い（メニューから、ライダーだけ）と自転車の見た目（自転車店から）の画面。メニューから開いた間は一時停止し、自転車を横から見る
    this.orbit = new OrbitDrag(view.renderer.domElement);
    this.outfitPanel = new OutfitPanel(document.body, this.outfit);
    this.outfitPanel.companyColor = () => this.companyColor();
    // 配達では、フレーム・リム・ヘルメットの形は自転車店で買った物（自転車・車を店で買う草案 S1）。色は選ぶ
    this.outfitPanel.lockNote = (key) => {
      if (this.mode !== "delivery") return null;
      const g = this.garage;
      const part = (id: (typeof PART_IDS)[number] | null) => (id ? L(PARTS[id].name, PARTS[id].nameEn) : L("ふつう", "Standard"));
      const now = key === "frame" ? L(BIKES[g.ride].name, BIKES[g.ride].nameEn) : key === "wheels" ? part(g.wheels) : key === "helmet" ? part(g.helmet) : null;
      if (now === null) return null;
      if (key === "frame") return L(`${now}（自転車を買う・乗り換えるで替わる）`, `${now} (changes when you buy or switch bikes)`);
      if (key === "wheels") return L(`${now}（手を入れるで替わる）`, `${now} (changes with upgrades)`);
      return L(`${now}（自転車店で買う・替える）`, `${now} (buy or change at a bike shop)`);
    };
    this.outfitPanel.onChange = (o) => {
      this.outfit = o;
      void this.save();
      this.player.setOutfit(this.lookOutfit());
      this.updateCargo();
      if (this.shopWas) this.shopRefresh();
    };
    this.outfitPanel.onClose = () => {
      // 自転車店から開いた時は、店の札へ戻る
      const st = this.outfitShop;
      if (st) {
        this.outfitShop = null;
        this.restCard.aside(false);
        this.hud.root.classList.remove("hidden");
        if (this.restCard.isOpen && this.restCard.stop?.id === st.id) this.showRest(st, "", "service");
        return;
      }
      this.paused = this.pausedBeforeOutfit;
      this.hud.root.classList.remove("hidden");
      this.smoothEye = null;
    };
    this.status = document.getElementById("status")!;
    // タブが隠れたら一時停止（モック仕様 6.4）し、保存する
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.paused = true;
        this.hiddenAt = Date.now();
        void this.save();
        void this.saveRecord();
      } else if (this.loaded && this.hiddenAt) this.takeAway(this.hiddenAt, false);
    });
    addEventListener("pagehide", () => {
      void this.save();
      void this.saveRecord();
    });
    this.ready =
      opts.resume === false
        ? Promise.resolve(null)
        : platform.storage.load(this.view.world.saveKey).then((text) => {
            const data = parseSave(text);
            if (data) this.applySave(data);
            return data;
          });
    void this.ready.then(() => {
      this.loaded = true;
    });
    // 閉じていた間のおまかせ配達（配達の草案 42 章）
    void this.ready.then((d) => {
      if (d) this.takeAway(Date.parse(d.savedAt), true);
    });
    // 起動画面（止めた状態で後ろに世界を出しておく）
    this.title.onChoose = (c) => this.leaveTitle(c);
    this.title.onHelp = () => this.help.open();
    this.title.onSettings = () => this.settingsPanel.open();
    this.settingsPanel.addButton("操作", () => this.help.open());
    this.hud.addButton(
      "操作",
      () => {
        this.hud.toggleMenu(false);
        this.help.open();
      },
      "other",
    );
    this.settingsPanel.addButton("小地図とスマホを元の場所へ", () => resetPlaces());
    this.hud.addButton("ホームへ", () => this.showTitle(), "other");
    if (opts.start) {
      // ホームで、読み込んでいなかった遊び方を選んだ後（main.ts の ?start=）: ホームを通さずに始める
      const c = opts.start;
      this.paused = true;
      this.hud.root.classList.add("hidden");
      void this.ready.then(() => this.leaveTitle(c));
    } else if (opts.title) {
      this.paused = true;
      this.hud.root.classList.add("hidden");
      void this.ready.then((d) => this.showHome(d));
    }
    requestAnimationFrame((t) => this.tick(t));
  }

  /** 設定を変える（画面から、または保存データから） */
  /** BGM の場面（App Store の草案 3.4。music.ts の表） */
  private musicState(): MusicState {
    const env = this.view.env;
    const night = env.daylight < 0.35;
    const dim = env.cloud > 0.75 || env.mist > 0.4;
    if (this.title.visible) return { scene: "home", urgent: false, night, dim };
    if (this.paused || this.stop || this.settingsPanel.isOpen || document.hidden) return { scene: "quiet", urgent: false, night, dim };
    if (this.mode === "cycling" || !this.appOn) return { scene: "cycling", urgent: false, night, dim };
    const d = this.delivery;
    const own = this.market?.own();
    const big = !!this.driving || (!!own && kindOf(own.staff) !== "solo"); // 車・中堅以上は「大通り」（App Store の草案 7.10）
    if (!d) return { scene: "wait", urgent: false, night, dim, big };
    if (d.phase === "pickup") return { scene: "pickup", urgent: false, night, dim, big };
    const left = this.ride ? d.remaining(this.ride.time) : d.order.limit;
    return { scene: "carry", urgent: left < Math.min(120, d.order.limit * 0.25), night, dim, big };
  }

  /** 設定に BGM・効果音・環境音の音量とボタンの音を足す（App Store の草案 3.4） */
  private addSoundSettings() {
    const levels: [string, string][] = [
      ["1", "100%"],
      ["0.6", "60%"],
      ["0.3", "30%"],
      ["0", "切"],
    ];
    const bus = (label: string, key: "bgm" | "sfx" | "env") =>
      this.hud.addSelect(label, levels, String(this.settings[key]), (v) => {
        this.settings[key] = Number(v);
        this.sound.setBuses(this.settings);
        void this.save();
      });
    this.soundSels = {
      // BGM はやめた（2026-12-02）。この系統はラジオの音量になる（保存の名前は bgm のまま）
      bgm: bus("ラジオ", "bgm"),
      sfx: bus("効果音", "sfx"),
      env: bus("環境音", "env"),
      clicks: this.hud.addSelect(
        "ボタンの音",
        [
          ["on", "入"],
          ["off", "切"],
        ],
        this.settings.clicks ? "on" : "off",
        (v) => {
          this.settings.clicks = v === "on";
          this.sound.clicks = this.settings.clicks;
          void this.save();
        },
      ),
    };
    this.syncSoundSettings();
  }

  private syncSoundSettings() {
    const s = this.settings;
    this.sound.setBuses(s);
    this.sound.clicks = s.clicks;
    if (!this.soundSels) return;
    // 選べる段階にない値は近い段階にそろえる
    for (const k of ["bgm", "sfx", "env"] as const) {
      const near = [1, 0.6, 0.3, 0].reduce((a, b) => (Math.abs(b - s[k]) < Math.abs(a - s[k]) ? b : a));
      this.soundSels[k].value = String(near);
    }
    this.soundSels.clicks.value = s.clicks ? "on" : "off";
  }

  private applySettings(s: Partial<Settings>, fromUser: boolean) {
    const view = this.view;
    if (s.power !== undefined) {
      this.manual.setting = s.power;
      this.auto.setting = s.power;
      this.settings.power = s.power;
    }
    if (s.sway !== undefined) {
      this.settings.sway = s.sway;
      this.player.swayFrom = s.sway;
      if (fromUser) void this.save();
    }
    if (s.quality) {
      view.setQuality(s.quality);
      const qp = qualityProfile(s.quality);
      this.traffic.options = qp.traffic;
      this.traffic.police = qp.police;
      this.player.setLod(qp.lite ? "low" : "high");
      // 画質は選んだ時だけ残す（選んでいなければ端末に合わせた既定）
      if (fromUser) this.settings.quality = s.quality;
    }
    if (s.clock) this.settings.clock = s.clock;
    if (fromUser && s.clock === "fixed" && s.hour === undefined) {
      // 固定にした時は、いま見ている時刻のまま止める
      const hour = Math.round(view.env.hour * 4) / 4;
      this.settings.hour = hour % 24;
      this.hud.syncSettings({ hour: this.settings.hour });
    }
    if (s.hour !== undefined) this.settings.hour = s.hour;
    if (s.weather) this.settings.weather = s.weather;
    if (s.clock || s.weather) this.skySnap = true;
    if (fromUser && (s.clock || s.hour !== undefined || s.weather)) void this.save();
    if (s.camera) {
      // 視点を選び直したら、ドラッグで回した向きを元に戻す
      if (s.camera !== this.camera) this.orbit.reset();
      this.camera = s.camera;
      this.settings.camera = s.camera;
    }
    if (!fromUser) this.hud.syncSettings(s);
  }

  private applySave(d: SaveData) {
    this.settings = { ...d.settings };
    const cam = (CAMERA_MODES as readonly string[]).includes(d.settings.camera) ? (d.settings.camera as CameraMode) : undefined;
    this.applySettings(
      { power: d.settings.power, sway: d.settings.sway, clock: d.settings.clock, hour: d.settings.hour, weather: d.settings.weather, camera: cam, quality: (d.settings.quality ?? undefined) as Quality | undefined },
      false,
    );
    this.settings.quality = d.settings.quality;
    this.outfit = d.outfit;
    this.player.setOutfit(this.lookOutfit());
    this.ridden = RiddenLog.fromJSON(d.ridden);
    this.stamps = d.stamps;
    this.stampSet = new Set(d.stamps.map((st) => st.poi));
    this.setWatching(this.mode === "cycling" && d.watching);
    this.routeSel.value = d.settings.watchRoute;
    this.volumeSel.value = String(d.settings.volume);
    // 選べる段階にない値（前の既定 0.7 など）は 30% にそろえる
    if (!this.volumeSel.value) {
      this.volumeSel.value = "0.3";
      this.settings.volume = 0.3;
    }
    this.sound.setVolume(this.settings.volume, d.settings.muted);
    this.muteSel.value = d.settings.muted ? "on" : "off";
    this.syncSoundSettings();
    this.fpsSel.value = d.settings.fps30 ? "30" : "free";
    this.minimapSel.value = d.settings.minimapOrient;
    this.minimap.orient = d.settings.minimapOrient;
    if (this.othersSel && this.riderLink) {
      this.othersSel.value = d.settings.others ? "on" : "off";
      this.riderLink.show = d.settings.others;
    }
    this.trainerPanel.sync(this.trainerSettings());
    this.keptAdventure = this.mode === "delivery" ? d.adventure : null;
    this.adventure = d.adventure && this.mode === "cycling" ? AdventureLedger.fromJSON(d.adventure) : null;
    this.showAdventureBtn();
    this.applyWork(d.work);
    if (d.pos) this.anchor = { x: d.pos.x, z: d.pos.z };
    this.resume = { pos: d.pos, odometer: d.odometer, climb: d.climb, time: d.time, generator: d.generator };
    this.ride = null;
  }

  /** 今の状態を保存データにする */
  snapshot(): SaveData {
    const r = this.ride;
    const p = r?.road ? r.pose() : null;
    return {
      version: SAVE_VERSION,
      generator: this.view.world.generator,
      savedAt: new Date().toISOString(),
      pos: r && p ? { road: r.pos.road, s: r.pos.s, dir: r.pos.dir, x: p.x, z: p.z } : this.resume?.pos ?? null,
      odometer: r?.odometer ?? this.resume?.odometer ?? 0,
      climb: r?.climb ?? this.resume?.climb ?? 0,
      time: r?.time ?? this.resume?.time ?? 0,
      ridden: this.ridden.toJSON(),
      stamps: this.stamps,
      settings: this.settings,
      outfit: this.outfit,
      watching: this.watching,
      adventure: this.adventure?.toJSON() ?? this.keptAdventure ?? null,
      work: { money: this.wallet, delivered: this.delivered, onTime: this.onTime, stamina: this.stamina.toJSON(), guide: this.deliveryGuide, routeStyle: this.routeStyle, app: this.appOn, regulars: this.regulars, economy: this.market?.state ?? this.economySaved, gear: this.gear, bike: { ...this.care }, garage: this.garage, day: { ...this.dayStats }, days: this.dayLog, areas: [...this.areas], areaVisit: [...this.areaVisit], ownCar: this.ownCar ? { drive: this.ownDrive } : null, car: { ...this.carCare }, carMods: { ...this.carMods }, record: { fast: this.record.fast, perfectDays: this.record.perfectDays, perfectDay: this.record.perfectDay, places: [...this.record.places], landmarks: [...this.record.landmarks] }, unlock: { stage: this.unlockStage, joinAnswered: this.joinAnswered, carGuide: this.carGuideSeen, staffGuide: this.staffGuideSeen } },
    };
  }

  async save() {
    if (!this.loaded || this.blockSave) return;
    const d = this.snapshot();
    await platform.storage.save(this.view.world.saveKey, JSON.stringify(d));
    this.lastSaved = d.savedAt;
    await this.onSaved();
  }

  /** 起点の近くの道路に乗せる（起点の町から出る道を選ぶ） */
  private place(): boolean {
    if (!this.loaded) return false;
    if (this.startAt && !this.resolveStartAt()) return false;
    // サイクリング: 地区の住所を読んでから。続きからの所が閉じた地区の中（前の、全部走れた版の保存など）なら起点から
    if (this.mode === "cycling" && this.view.world.delivery) {
      if (!this.cyclingAddressesDone) return false;
      if (this.cyclingClosedAt(this.anchor.x, this.anchor.z)) {
        this.anchor = { ...this.view.world.origin };
        if (this.resume) this.resume.pos = null;
      }
    }
    const a = this.anchor;
    if (!this.roads.ready({ x0: a.x - 600, z0: a.z - 600, x1: a.x + 600, z1: a.z + 600 })) return false;
    // 続きから: 保存した道路がそのままあれば、その位置と向きに乗せる
    const res = this.resume;
    if (res?.pos && res.generator === this.view.world.generator) {
      const road = this.roads.net.roads.get(res.pos.road);
      if (road && res.pos.s >= 0 && res.pos.s <= road.length) {
        this.startRide({ road: road.id, s: res.pos.s, dir: res.pos.dir });
        return true;
      }
    }
    let best: { road: string; s: number; d: number } | null = null;
    for (const e of this.roads.roadEntries()) {
      const r = e.road;
      const n = r.points.length / 3;
      const ds = r.length / (n - 1);
      for (let i = 0; i < n; i += 5) {
        const dx = r.points[i * 3] + r.origin[0] - a.x;
        const dz = r.points[i * 3 + 2] + r.origin[1] - a.z;
        const d = dx * dx + dz * dz;
        if (!best || d < best.d) best = { road: r.id, s: i * ds, d };
      }
    }
    if (!best) return false;
    // 起点（島では自転車店の前）から始めた時は、店から道へ出る流れから
    const o = this.view.world.origin;
    this.startFromShop = this.mode === "delivery" && a.x === o.x && a.z === o.z;
    const r = this.roads.net.roads.get(best.road)!;
    // 端に近ければ道の内側へ向く
    const dir: 1 | -1 = best.s > r.length / 2 ? -1 : 1;
    this.startRide({ road: best.road, s: Math.min(r.length - 1, Math.max(1, best.s)), dir });
    return true;
  }

  private startRide(pos: { road: string; s: number; dir: 1 | -1 }) {
    const ride = new Ride(this.roads.net, pos, this.powerSource());
    ride.ridden = this.ridden;
    ride.routeStyle = this.routeStyle;
    ride.autoUTurn = !this.watching;
    this.setBikeParams(ride);
    const res = this.resume;
    if (res) {
      // 続きから始めた所では、60m 動くまで立ち寄りにしない（店の前で終えた時にもう一度数えないため）
      const p0 = ride.road ? ride.pose() : null;
      if (p0) this.lastCafe = { id: "*", x: p0.x, z: p0.z };
      // 名所も同じ（走り始めた所が名所のそばでも、150m 動くまで立ち寄りにしない）
      if (p0) this.lastLandmark = { id: "*", x: p0.x, z: p0.z };
      ride.odometer = res.odometer;
      ride.climb = res.climb;
      ride.time = res.time;
      this.resume = null;
    }
    this.ride = ride;
    this.skySnap = true;
    // ワープの前の行き先を、移った所から探し直す
    const g = this.carryGoal;
    this.carryGoal = null;
    if (g) ride.setGoal(g.x, g.z);
  }

  /**
   * 時刻・天候の決め方。配達ではいつも世界のまま（2026-12-05 のユーザーの指定「すべて世界準拠」。サイクリングで固定にした設定は残し、配達では使わない）
   */
  private get clockMode(): "world" | "fixed" {
    return this.mode === "delivery" ? "world" : this.settings.clock;
  }

  private get weatherMode() {
    return this.mode === "delivery" ? "world" : this.settings.weather;
  }

  /**
   * 空: 世界の時計と、いる場所の天候（概要仕様 3.7）。設定で自分の画面だけ固定できる（サイクリングだけ）。
   * 天候は 1 秒ごとに求め、描く雲・霧はゆっくり近づける。
   */
  private updateSky(dt: number) {
    const env = this.view.env;
    const ms = Date.now() + this.clockOffset;
    const f = this.forceSky;
    const st = this.settings;
    env.setClock(ms);
    env.setHour(f?.hour ?? (this.clockMode === "fixed" ? st.hour : worldHour(ms)));
    const now = performance.now();
    if (this.skySnap || now - this.skyT > 1000) {
      this.skyT = now;
      const fixed = f?.weather ?? (this.weatherMode === "world" ? null : this.weatherMode);
      const w = fixed ? FIXED_WEATHER[fixed] : weatherAt(this.anchor.x, this.anchor.z, ms);
      this.weatherNow = w;
      env.setWeather(w.cloud, w.fog, this.skySnap, w.kind === "snow" ? 0 : w.precip, w.kind === "snow" ? w.precip : 0);
      this.skySnap = false;
    }
    env.step(dt);
  }

  /** 近くの車の音の大きさ（近く・速いほど大きい。0〜1） */
  private trafficLoudness(): number {
    let sum = 0;
    for (const v of this.traffic.vehicles) {
      const d = Math.hypot(v.x - this.anchor.x, v.z - this.anchor.z);
      if (d > 150 || v.type === "courier") continue;
      sum += (Math.min(1, 0.25 + v.speed / 14) * (v.type === "bus" ? 1.6 : 1)) / (1 + (d / 14) ** 2);
    }
    return Math.min(1, sum);
  }

  /** 交通を進める（一時停止中は止める）。自転車を避ける相手として渡す */
  private updateTraffic(dt: number, pose: ReturnType<Ride["pose"]> | null) {
    const ride = this.ride;
    if (this.paused || !ride) return;
    const car = this.driving ? CAR_SPEC[this.driving] : null;
    const rider: Rider | null = pose ? { x: pose.x, z: pose.z, dx: pose.dx, dz: pose.dz, speed: ride.speed, pos: { ...ride.pos }, offset: ride.offset, car: car ? { length: car.length, width: car.width } : undefined } : null;
    this.traffic.hour = this.view.env.hour;
    let left = dt * this.timeScale;
    while (left > 1e-6) {
      const h = Math.min(0.1, left);
      this.traffic.update(h, this.anchor.x, this.anchor.z, rider);
      left -= h;
    }
  }

  /** 検証用: 時刻・天候を決める（null で世界のものに戻す） */
  setForcedSky(f: { hour?: number; weather?: WeatherKind } | null) {
    this.forceSky = f;
    this.skySnap = true;
  }

  /** 眺める乗り方の開始・終了: 自動の入力元、画面の常時点灯（視点は選んだままにする。2026-11-17 ユーザー） */
  setWatching(on: boolean) {
    this.watching = on;
    if (this.ride) this.ride.autoUTurn = !on;
    // 眺めるのをやめたら旅も終わる（冒険の草案 4）
    if (!on && this.adventure) this.adventure.journey = null;
    if (this.ride) this.ride.power = this.powerSource();
    platform.keepAwake(on || this.trainer.hasTrainer);
    // 終わったら、選んでいた視点に戻す
    if (!on && (CAMERA_MODES as readonly string[]).includes(this.settings.camera)) {
      this.camera = this.settings.camera as CameraMode;
      this.smoothEye = null;
    }
  }

  /** 眺める乗り方の毎フレームの処理: 進路を選ぶ */
  private updateWatching(t: number) {
    const ride = this.ride;
    if (!ride) return;
    // トレーナーで走る時も、選んであれば眺める乗り方の進路の選び方を使う（トレーナー連携の草案 11 章の 4）
    const route = this.watching ? this.settings.watchRoute : ride.power === this.trainer.power && this.settings.trainerRoute !== "manual" ? this.settings.trainerRoute : null;
    if (!route) return;
    // 冒険: 冒険の距離がほとんど無ければ走った道を選ぶ。尽きて止まったら折り返す（冒険の草案 2.1）
    const budget = ride.adventure ? ride.adventure.balance : null;
    if (this.watching && ride.blocked && ride.speed < 0.5 && !this.paused && !this.stop) ride.uTurn();
    const u = ride.upcoming;
    if (u && u.selected === null && !ride.plan) {
      const i = watchChoice(u, route, this.ridden, this.roads.net, budget);
      if (i !== u.defaultIndex) ride.choose(i);
    }
  }

  /** 世界地図を開く・閉じる。地図を押すと行き先になる（「ワープ」の間は、押した所へワープして地図を閉じる） */
  toggleMap() {
    if (this.mapOverlay.isOpen) {
      this.mapOverlay.close();
      return;
    }
    const p = this.ride?.road ? this.ride.pose() : null;
    this.setupWarpButton();
    {
      const f = this.feat;
      const keys: MapLayerKey[] = ["address", "spot"];
      if (f.requests) keys.push("work");
      if (f.shops) keys.push("shop", "vending");
      if (f.lines) keys.push("plant");
      if (f.turf) keys.push("turf");
      this.mapOverlay.setAvailable(new Set(keys));
    }
    this.mapOverlay.open(p?.x ?? this.anchor.x, p?.z ?? this.anchor.z, {
      ridden: this.ridden,
      player: () => (this.ride?.road ? this.ride.pose() : null),
      goal: () => this.ride?.goal ?? null,
      stops: () => (this.wpNow && this.waypoints.length ? [this.wpNow, ...this.waypoints] : []),
      stamped: () => this.stampSet,
      onTap: (x, z) => {
        if (this.mapOverlay.warping && this.mode === "delivery") {
          // 配達では、押した所にいちばん近い自分の業者の営業所へ（配達の草案 45 章）
          // 地図を開いている間に荷を受け取った時も、ここで止める
          if (this.holdingCargo()) {
            this.mapNote = { text: this.cargoWarpNote(), until: performance.now() + 4000 };
            return;
          }
          const d = nearestOf(this.market?.myDepots() ?? [], x, z);
          this.mapOverlay.close();
          if (d) this.warpToDepot(d);
          return;
        }
        if (this.mapOverlay.warping) {
          // 冒険では、走った道か立ち寄った所の近くへだけ（冒険の草案 2.1）
          if (this.adventure?.active && !this.canWarpTo(x, z)) {
            this.mapNote = { text: "冒険では、走った道か立ち寄った所の近くへだけワープできる", until: performance.now() + 4000 };
            return;
          }
          // サイクリングは開いた地区へだけ
          if (this.cyclingClosedAt(x, z)) {
            this.mapNote = { text: this.closedWarpNote(x, z), until: performance.now() + 4000 };
            return;
          }
          this.mapOverlay.close();
          this.teleport(x, z);
          return;
        }
        this.goalLandmark = null;
        // 頼み事の人・旗の家の近くを押したら、その前を行き先にして着いたら止まる（配達の草案 16 章）
        // 体力を戻す所の近くを押したら、その前を行き先にして止まる（配達の草案 28 章）
        let rest = this.restsForMap().find((r) => Math.hypot(r.x - x, r.z - z) < 30) ?? null;
        // 頼み事の人・旗の家の方が押した所に近ければ、そちらを先にする（頼み事の人のそばの自販機へ向かい、勝手に飲んでいた。2026-12-04 のユーザーの報告）
        const errand = this.full ? null : (this.streetWork?.snap(x, z) ?? null);
        if (rest && errand && Math.hypot(errand.x - x, errand.z - z) < Math.hypot(rest.x - x, rest.z - z)) rest = null;
        // 「行き先を足す」の間は、今の行き先の後に足す（2026-12-05 のユーザーの指定）
        if (this.mapOverlay.adding) {
          this.addWaypoint(rest ? { x: rest.roadX, z: rest.roadZ, rest } : { x: errand?.x ?? x, z: errand?.z ?? z, stop: !!errand });
          return;
        }
        // ふつうに押したら、足した行き先はやめて押した所へ
        this.clearWaypoints();
        // 体力を戻す所・自転車店・燃料店は、前で止まる（goToRest）。店は着いたら自動で頼む。自販機は品書きを出して選ばせる（30 章。2026-12-04）。
        // 自転車店は「店に入る」かを聞く（2026-12-04 のユーザーの指定。前は経路の行き先が 15m 手前で外れて、店の札が出る所まで行かなかった）
        if (rest) {
          this.goToRest(rest);
          this.mapNote = { text: L(`${rest.name}へ経路を引いた`, `Route set to ${tr(rest.name)}`), until: performance.now() + 4000 };
          return;
        }
        // 前に押した店・自販機へ向かうのをやめる（残っていると、押した所に着いた後でその店へ経路を引き直していた。2026-12-04 のユーザーの報告）
        this.restGoal = null;
        // 注文を受けていなければ、押した所に着いたら止まる（何も無い所でも。2026-12-04 のユーザーの指定）
        this.stopAtGoal = !!errand || !this.deliveries.length;
        this.ride?.setGoal(errand?.x ?? x, errand?.z ?? z);
        // 半オート: 止まっていれば「ふつう」で漕ぎ出す（配達の草案 14.1）
        if (this.manual.pace === 0) this.setPace(2);
      },
      landmarks: () => this.landmarkMarks(),
      addresses: this.addresses ?? undefined,
      marks: () => [...this.deliveryMarks(), ...this.workMarks(true)],
      rests: () => this.restsForMap(),
      plants: () => this.plantMarks(),
      route: () => this.routeLine(),
      onMark: (no) => this.goToMark(no),
      territory: () => this.territoryLayer(),
      areaShade: () => this.areaLayer(),
      fog: () => this.fogLayer(),
      viewBounds: () => this.mapBounds(),
      depots: () => (this.feat.turf ? (this.market?.depots() ?? []) : []),
      turfMarks: () => (this.feat.turf ? (this.market?.marks() ?? []) : []),
      freight: () => this.freightLayer(),
      crew: () => this.crewMarks(),
      interviews: () => this.interviewSpots(),
      // 経営している業者は先頭に（凡例は 8 行まで）
      legend: () => {
        const mine = this.market?.own()?.id;
        return [...(this.market?.now.entities ?? [])]
          .filter((e) => e.area > 0 || e.id === mine)
          .sort((p, q) => Number(q.id === mine) - Number(p.id === mine) || q.area - p.area)
          .map((e) => ({ name: e.id === mine ? L(`${e.name}（経営）`, `${nm(e.name)} (yours)`) : e.name, color: e.color }));
      },
      reveal: () => (this.adventure?.active ? ADVENTURE_REVEAL : null),
    });
  }

  /** ホームを出す（止めて保存する） */
  showTitle() {
    this.hud.toggleMenu(false);
    this.depart();
    this.paused = true;
    if (this.mapOverlay.isOpen) this.mapOverlay.close();
    this.hud.root.classList.add("hidden");
    // 先にホームを出し、保存は次の描画の後に（前は保存を待ってから出していて、アプリでは端末への書き込みを待つ間 数秒止まって見えた。2026-12-03）
    this.showHome(this.snapshot());
    requestAnimationFrame(() => setTimeout(() => void this.save(), 0));
  }

  /** 送る影の記録の頭: 遊び方・乗り物・装い・自分の業者（造語の名前と色） */
  private trackHead(): TrackHead {
    const own = this.market?.own();
    return { mode: this.mode, vehicle: this.driving ? "car" : "bike", outfit: this.outfit, company: own ? { name: own.name, color: own.color } : null };
  }

  /** 島で一緒に走る: ほかの人に見える自分の見た目 */
  private togetherLook(): TogetherLook {
    const co = this.companyNow();
    const k = this.driving ? this.driveKind() : null;
    return { outfit: this.outfit, vehicle: k ? "car" : "bike", mode: this.mode, company: co ? { name: co.name, color: co.color } : null, car: k ? { kind: k, color: this.carColor(k) } : null };
  }

  /** 島で一緒に走る: 自分の今の位置と、先の道の線 */
  private togetherSelf(r: Ride): TogetherSelf {
    const p = r.pose();
    return { x: p.x, y: p.y, z: p.z, v: r.speed, ahead: r.pathAhead(aheadLength(r.speed), 4) };
  }

  /** ホームを出す（チェックポイントの数を入れてから） */
  private showHome(save: SaveData | null) {
    this.title.checkpointTotal = this.view.landmarks?.list.length ?? 0;
    // 開いた地区（モードの詳細に出す。サイクリングで走れる地区と同じ数え方）
    const rules = this.areaRules;
    const open = this.unlockAll ? rules.areas.map((a) => a.id) : cyclingAreas(save?.work?.areas, save?.work?.delivered ?? 0, rules);
    this.title.areaCount = this.view.world.delivery ? { open: open.length, total: rules.areas.length, names: rules.areas.filter((a) => open.includes(a.id)).map((a) => a.name) } : null;
    this.title.show(save);
  }

  private leaveTitle(c: TitleChoice) {
    if (c === "new") this.startNew("free");
    if (c === "new-adventure") this.startNew("adventure");
    if (c === "new-delivery") this.startNewWork();
    // 続きから: 旅の途中なら眺めたまま（閉じていた間の旅をまとめて進める）
    if (c === "watch" || (c === "continue" && this.adventure?.journey)) this.setWatching(true);
    else this.setWatching(false);
    this.hud.root.classList.remove("hidden");
    this.paused = false;
    this.smoothEye = null;
  }

  /** メニューの「冒険」を出すか（2026-12-05 のユーザーの指定。src/unfinished.ts） */
  private showAdventureBtn() {
    this.adventureBtn?.classList.toggle("hidden", !(SHOW_UNFINISHED || this.adventure?.mode === "adventure"));
  }

  private adventureView() {
    const a = this.adventure;
    return { mode: a ? a.mode : null, balance: a?.balance ?? 0, spent: a?.spent ?? 0, imports: a?.imports ?? [], hasLastJourney: !!a?.lastJourney };
  }

  /** 選んだファイルを読んで、取り込む前の一覧に足す（位置は読んだ所で距離にして捨てる。冒険の草案 3.1） */
  async readImportFiles(files: { name: string; arrayBuffer(): Promise<ArrayBuffer> }[]) {
    const errors: string[] = [];
    for (const f of files) {
      try {
        const acts = await readActivityFile(f.name, new Uint8Array(await f.arrayBuffer()));
        if (!acts.length) errors.push(`${f.name}: 記録が無い`);
        this.pendingImports.push(...acts.map((a) => ({ ...a, file: f.name })));
      } catch (e) {
        errors.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    this.pendingImports.sort((a, b) => a.start - b.start);
    this.adventurePanel.showPreview(this.previewRows(), errors.join(" / "));
  }

  private previewRows(): PreviewRow[] {
    const a = this.adventure;
    if (!a) return [];
    const now = Date.now() / 1000;
    return this.pendingImports.map((p) => {
      const v = a.evaluate(p, now, this.pendingImports);
      return { file: p.file ?? "", sport: p.sport, start: p.start, distance: p.distance, seconds: p.seconds, credit: v.ok ? v.credit : null, reason: v.ok ? "" : VERDICT_LABELS[v.reason] };
    });
  }

  private setPendingSport(i: number, sport: Sport) {
    const p = this.pendingImports[i];
    if (p) p.sport = sport;
    this.adventurePanel.showPreview(this.previewRows());
  }

  /** 一覧の取り込める記録を取り込む */
  confirmImports(): number {
    const a = this.adventure;
    if (!a) return 0;
    const now = Date.now() / 1000;
    let total = 0;
    for (const p of this.pendingImports) total += a.add(p, now);
    this.pendingImports = [];
    void this.save();
    this.adventurePanel.showPreview([]);
    this.adventurePanel.update(this.adventureView());
    return total;
  }

  /**
   * 地図のワープの釦を遊び方に合わせる（配達の草案 45 章）。サイクリングは押した所へ自由に。
   * 配達は自分の業者（経営している・入っている）の営業所へだけ: 1 か所ならすぐ、2 か所以上なら地図で選ぶ。業者に無ければ押せない
   */
  private setupWarpButton() {
    const o = this.mapOverlay;
    if (this.mode !== "delivery") {
      o.setWarpButton("ワープ", true, null);
      o.onWarpButton = null;
      return;
    }
    const list = this.market?.myDepots() ?? [];
    o.setWarpButton("拠点へ", list.length > 0, L(`地図を押すと、近い営業所へワープ（${list.length} か所）`, `Tap the map to warp to the nearest depot (${list.length})`));
    o.onWarpButton = () => {
      const now = this.market?.myDepots() ?? [];
      // 荷を持ったまま営業所へ飛んで届け先へ近づけないようにする（2026-12-05 のユーザーの指定「ずるいので」）
      if (now.length && this.holdingCargo()) {
        this.mapNote = { text: this.cargoWarpNote(), until: performance.now() + 4000 };
        return true;
      }
      if (!now.length) {
        this.mapNote = { text: L("業者に入るか開業すると、営業所へワープできる", "Join or start a company to warp to its depots"), until: performance.now() + 4000 };
        return true;
      }
      if (now.length > 1) return false;
      o.close();
      this.warpToDepot(now[0]);
      return true;
    };
  }

  /** 受け取った荷を持っているか（届け先へ向かっている注文がある） */
  private holdingCargo(): boolean {
    return this.deliveries.some((d) => d.phase === "dropoff");
  }

  private cargoWarpNote(): string {
    return L("荷物を持っている間は、営業所へワープできない", "Can't warp to a depot while carrying an order");
  }

  /** 自分の業者の営業所の前の道へ移る */
  private warpToDepot(d: { x: number; z: number; name: string }) {
    this.teleport(d.x, d.z);
    this.hud.flash(L(`${d.name}の営業所へ移った`, `Moved to the ${placeName(d.name)} depot`), "ok");
  }

  /** 冒険のワープ: 走った道か、立ち寄った店・名所の近くか */
  private canWarpTo(x: number, z: number): boolean {
    const r2 = ADVENTURE_WARP * ADVENTURE_WARP;
    if (this.stamps.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 <= r2)) return true;
    return this.mapOverlay.map?.nearRidden(this.ridden, x, z, ADVENTURE_WARP) ?? false;
  }

  /**
   * 旅（冒険の草案 4.2）: 眺めて走っている間は進めた時刻を今にする。閉じていた・タブを隠していた間が 60 秒を超えたら、
   * その時間（12 時間まで）を描かずにまとめて進め、終わったら旅の記録を出す。まとめて進めている間は true
   */
  private updateJourney(): boolean {
    const adv = this.adventure;
    const j = adv?.journey;
    const ride = this.ride;
    const now = Date.now() / 1000;
    if (!adv?.active || !j || !ride?.road || !this.watching) {
      if (this.catchup) this.endCatchup();
      return false;
    }
    if (this.catchup) {
      const sim = this.catchup;
      const t0 = performance.now();
      let st = sim.run(200);
      while (st === "running" && performance.now() - t0 < JOURNEY_FRAME_MS) st = sim.run(200);
      const p = ride.pose();
      this.anchor = { x: p.x, z: p.z };
      this.journeyPanel.setProgress(L(`閉じていた間の旅を計算している（${(sim.log.distance / 1000).toFixed(1)} km・${Math.round((sim.elapsed / sim.seconds) * 100)}%）${st === "waiting" ? " 道路を読み込み中" : ""}`, `Calculating the trip while closed (${(sim.log.distance / 1000).toFixed(1)} km, ${Math.round((sim.elapsed / sim.seconds) * 100)}%)${st === "waiting" ? " Loading roads" : ""}`));
      if (st === "done") this.finishCatchup(sim, now);
      return true;
    }
    if (this.paused || this.stop) return false;
    const gap = now - j.lastSimulated;
    if (gap <= JOURNEY_GAP_S) {
      j.lastSimulated = now;
      return false;
    }
    // まとめて進め始める
    const roads = this.roads;
    const landmarks = (this.view.landmarks?.list ?? []).map((l) => ({ id: l.id, name: l.name, x: l.x, z: l.z }));
    this.catchup = new JourneySim(
      ride,
      {
        net: roads.net,
        ridden: this.ridden,
        ledger: adv,
        route: "unridden",
        ensure: (x, z) => {
          roads.update(x, z);
          return roads.ready({ x0: x - 1500, z0: z - 1500, x1: x + 1500, z1: z + 1500 });
        },
        pois: () => roads.pois.values(),
        landmarks,
      },
      Math.min(gap, JOURNEY_MAX_S),
      j.lastSimulated,
    );
    this.catchupStarted = performance.now();
    return true;
  }

  /** 最後にまとめて進めた計算にかかった時間 (ms、確認用) */
  lastCatchupMs = 0;
  private catchupStarted = 0;

  private finishCatchup(sim: JourneySim, now: number) {
    const adv = this.adventure!;
    const log = sim.log;
    this.lastCatchupMs = performance.now() - this.catchupStarted;
    // 前を通った喫茶店にスタンプを付ける
    const date = new Date().toLocaleDateString("sv-SE");
    for (const c of log.cafes) {
      const st = this.stamps.find((x) => x.poi === c.id);
      if (st) st.visits++;
      else {
        this.stamps.push({ poi: c.id, name: c.name, date, visits: 1, x: c.x, z: c.z, elevation: c.y, road: c.road, s: c.s });
        this.stampSet.add(c.id);
      }
    }
    adv.lastJourney = log;
    if (adv.journey) adv.journey.lastSimulated = now;
    this.endCatchup();
    this.traffic.reset();
    this.skySnap = true;
    void this.save();
    this.journeyPanel.open(log, adv.balance);
  }

  private endCatchup() {
    this.catchup = null;
    this.smoothEye = null;
    this.journeyPanel.setProgress(null);
  }

  /** 推進力の入力元: 眺める乗り方は自動、トレーナーがつながっていればトレーナー、それ以外は手動 */
  private powerSource() {
    return this.watching ? this.auto : this.trainer.hasTrainer ? this.trainer.power : this.manual;
  }

  /** 体重と機材の重さ（トレーナー連携の草案 3.2） */
  private applyMass() {
    if (this.ride) this.setBikeParams(this.ride);
  }

  /** 走りの重さ（体重＋機材＋乗っている自転車と手を入れた物の差）と空気抵抗。自転車店の物は配達だけ（サイクリングは今までの自転車） */
  private setBikeParams(ride: Ride) {
    const s = this.mode === "delivery" ? bikeSpec(this.garage) : null;
    ride.bike.mass = this.settings.bodyMass + this.settings.bikeMass + (s?.massAdd ?? 0);
    ride.bike.cda = s?.cda ?? DEFAULT_BIKE.cda;
  }

  /** 描く装い: 配達では、フレーム・リム・ヘルメットの形を乗っている自転車と手を入れた物にする（色は装いのまま） */
  private lookOutfit(): Outfit {
    if (this.mode !== "delivery") return this.outfit;
    const l = garageLook(this.garage);
    return { ...this.outfit, bike: { ...this.outfit.bike, frame: l.frame, wheels: l.wheels }, rider: { ...this.outfit.rider, helmet: l.helmet } };
  }

  /** 自転車を買った・乗り換えた・手を入れた時と、仕事の記録を読んだ時: 走りと見た目に移す */
  private applyBike() {
    if (this.ride) this.setBikeParams(this.ride);
    this.player.setOutfit(this.lookOutfit());
    this.updateCargo();
  }

  private trainerSettings(): TrainerSettings {
    const st = this.settings;
    return { effect: st.trainerEffect, bodyMass: st.bodyMass, bikeMass: st.bikeMass, route: st.trainerRoute };
  }

  /** 機器を選んでつなぐ（押す操作の中から呼ぶ。選ぶ画面を出すまでに await を挟まない） */
  private async connectDevice(role: DeviceRole) {
    if (this.trainerBusy) return;
    this.trainerBusy = role;
    this.trainerError = "";
    let chosen: Promise<BleDevice | null>;
    try {
      chosen = platform.bluetooth.choose(role);
    } catch (e) {
      chosen = Promise.reject(e);
    }
    this.refreshTrainer();
    try {
      const dev = await chosen;
      if (dev && !(await this.trainer.attach(role, dev))) this.trainerError = this.trainer.lastError || "機器が応えない";
    } catch (e) {
      this.trainerError = e instanceof Error ? e.message : String(e);
    } finally {
      this.trainerBusy = null;
      this.refreshTrainer();
    }
  }

  /** 開発用: 仮想の機器をつなぐ */
  async attachVirtual(role: DeviceRole): Promise<VirtualDevice> {
    const dev = new VirtualDevice(role);
    this.virtualDevices[role] = dev;
    this.trainerBusy = role;
    this.refreshTrainer();
    try {
      await this.trainer.attach(role, dev);
    } finally {
      this.trainerBusy = null;
      this.refreshTrainer();
    }
    return dev;
  }

  /** 機器の状態が変わった: 入力元・常時点灯・画面 */
  private refreshTrainer() {
    if (this.ride) this.ride.power = this.powerSource();
    platform.keepAwake(this.watching || this.trainer.hasTrainer);
    this.trainerPanel.update({
      available: platform.bluetooth.available,
      trainer: this.trainer.info("trainer"),
      heart: this.trainer.info("heart"),
      signal: this.trainer.power.signal,
      busy: this.trainerBusy,
      error: this.trainerError,
      record: {
        seconds: this.recorder.timerSeconds,
        distance: this.recorder.totalDistance,
        samples: this.recorder.length,
        full: this.recorder.full,
        clearArmed: performance.now() - this.clearArmedAt <= 3000,
      },
    });
  }

  private get recordKey() {
    return `ride-log-${this.view.world.id}`;
  }

  /**
   * 記録（トレーナー連携の草案 6.1）: トレーナーで走っている間、1 秒に 1 回。最初に出力が 0 より大きくなった時に始める。
   * 一時停止・立ち寄り・タブが隠れている・トレーナーが外れている間は残さず、その間に進んだ道のりも数えない。30 秒ごとに保存する
   */
  private updateRecord() {
    const rec = this.recorder;
    const ride = this.ride;
    const ok = this.recordLoaded && !!ride?.road && ride.power === this.trainer.power && !this.paused && !this.stop && !document.hidden;
    if (ride && ok && (rec.length > 0 || this.trainer.power.watts > 0)) {
      const p = ride.pose();
      rec.record({
        now: Date.now(),
        odometer: ride.odometer,
        climb: ride.climb,
        speed: ride.speed,
        power: this.trainer.power.watts,
        cadence: this.trainer.cadenceRpm,
        heartRate: this.trainer.heartRate,
        altitude: p.y,
        grade: ride.grade,
        x: p.x,
        z: p.z,
      });
    } else rec.gap();
    const now = performance.now();
    if (rec.dirty && now - this.recordSaveT > 30000) {
      this.recordSaveT = now;
      void this.saveRecord();
    }
  }

  async saveRecord() {
    if (!this.recordLoaded || !this.recorder.dirty) return;
    this.recorder.dirty = false;
    if (this.recorder.length) await platform.storage.save(this.recordKey, JSON.stringify(this.recorder.toJSON()));
    else await platform.storage.remove(this.recordKey);
  }

  /** FIT で書き出して、記録を区切る（草案 6.1） */
  async exportRecord(): Promise<string | null> {
    const rec = this.recorder;
    if (!rec.length) return null;
    const name = fitFileName(rec);
    await platform.saveFile(name, recorderToFit(rec), "application/vnd.ant.fit");
    this.lastExport = name;
    rec.clear();
    await this.saveRecord();
    this.refreshTrainer();
    return name;
  }

  /** 記録を消す（3 秒以内にもう一度押した時だけ） */
  clearRecord() {
    const now = performance.now();
    if (now - this.clearArmedAt > 3000) {
      this.clearArmedAt = now;
      this.refreshTrainer();
      return;
    }
    this.clearArmedAt = -Infinity;
    this.recorder.clear();
    void this.saveRecord();
    this.refreshTrainer();
  }

  /** 走行中の表示に出すトレーナーの状態（問題がある時だけ） */
  private trainerNote(): string | null {
    const i = this.trainer.info("trainer");
    if (!i) return null;
    if (i.state !== "connected") return "トレーナー 再接続を待っている";
    if (!this.trainer.power.signal) return "トレーナー 出力の信号なし";
    return null;
  }

  /**
   * トレーナーへ勾配を送る（トレーナー連携の草案 4章）。前後 15m の平均に効きを掛ける。
   * 一時停止中・立ち寄り中・眺めている間は 0。接続点を曲がっている間は曲がる前の値を保つ
   */
  private updateTrainer() {
    const link = this.trainer;
    if (!link.hasTrainer) return;
    const ride = this.ride;
    const road = ride?.road;
    let grade = 0;
    if (ride && road && !this.paused && !this.stop && !this.watching) {
      grade = ride.turn ? this.trainerGradeNow : trainerGrade(smoothedGrade(road, ride.pos.s, ride.pos.dir), this.settings.trainerEffect);
    }
    this.trainerGradeNow = grade;
    link.update({ grade, crr: CRR[road?.surface ?? "paved"], cw: DEFAULT_CW });
  }

  /** はじめから: 記録（位置・総距離・走った区間・スタンプ）を消して起点から。設定と装いは残す */
  startNew(mode: "free" | "adventure" = "free") {
    // 冒険は最初に 20km を持って始める（冒険の草案 2 章）
    this.adventure = mode === "adventure" ? new AdventureLedger(Math.floor(Date.now() / 1000)) : null;
    this.showAdventureBtn();
    this.pendingImports = [];
    this.startAt = null;
    this.ridden = new RiddenLog();
    this.stamps = [];
    this.stampSet = new Set();
    this.lastCafe = null;
    this.lastLandmark = null;
    this.goalLandmark = null;
    this.carryGoal = null;
    this.resume = { pos: null, odometer: 0, climb: 0, time: 0, generator: this.view.world.generator };
    this.anchor = { ...this.view.world.origin };
    this.ride = null;
    this.smoothEye = null;
    void this.save();
  }

  /**
   * 配達をはじめから: 仕事の記録（所持金・届けた件数・業者・持っている注文）と走った区間を消し、はじめの案内を出し直して、
   * 起点（自転車店の前）から止まった状態で始める。サイクリングのスタンプは残す（2026-12-02 ユーザーの指定）
   */
  startNewWork() {
    this.startAt = null;
    this.ridden = new RiddenLog();
    this.coach?.reset();
    this.setPace(0);
    this.restGoal = null;
    this.restDismissed = null;
    this.shopOut = null;
    this.restCard.hide();
    this.restStops = [];
    this.restT = -Infinity;
    this.deliveries = [];
    this.offer = null;
    this.feed.clear(this.ride?.time ?? 0);
    this.applyWork(null);
    this.goalLandmark = null;
    this.carryGoal = null;
    const r = this.ride;
    this.resume = { pos: null, odometer: r?.odometer ?? this.resume?.odometer ?? 0, climb: r?.climb ?? this.resume?.climb ?? 0, time: r?.time ?? this.resume?.time ?? 0, generator: this.view.world.generator };
    this.anchor = { ...this.view.world.origin };
    this.ride = null;
    this.smoothEye = null;
    void this.save();
  }

  /** 止まった所の 30m 以内に喫茶店の前があれば、立ち寄りにする */
  private checkCafe(t: number) {
    const ride = this.ride;
    if (!ride?.road || this.stop) return;
    const p = ride.pose();
    const lc = this.lastCafe;
    if (lc && Math.hypot(lc.x - p.x, lc.z - p.z) > 60) this.lastCafe = null;
    if (ride.speed > 0.3) return;
    for (const c of this.view.towns.cafesNear(p.x, p.z, 80)) {
      if (this.lastCafe && (this.lastCafe.id === "*" || this.lastCafe.id === c.poi.id)) continue;
      if (Math.hypot(c.roadX - p.x, c.roadZ - p.z) > 30) continue;
      this.arrive(c, t);
      this.visitArea({ cafe: c.poi.name });
      return;
    }
  }

  private arrive(c: Cafe, t: number) {
    let st = this.stamps.find((x) => x.poi === c.poi.id);
    if (st) st.visits++;
    else {
      st = {
        poi: c.poi.id,
        name: c.poi.name,
        date: new Date().toLocaleDateString("sv-SE"),
        visits: 1,
        x: c.roadX,
        z: c.roadZ,
        elevation: c.roadY,
        road: c.poi.road,
        s: c.poi.s,
      };
      this.stamps.push(st);
      this.stampSet.add(c.poi.id);
    }
    this.stop = { cafe: c, landmark: null, t0: t };
    this.lastCafe = { id: c.poi.id, x: c.roadX, z: c.roadZ };
    this.hud.toggleMenu(false);
    this.hud.root.classList.add("hidden");
    this.stopPanel.show(st, this.stamps.length);
    this.showCafeExtras("");
    void this.save();
  }

  // ---- 配達（配達の草案 13 章、D0） ----

  private setupDelivery() {
    // 配達の範囲と住所は世界ごと（札幌は D0 の範囲、島は島の草案 4 章）
    // 配達の遊び方は配達の範囲のある世界だけ（constructor の mode）
    const place = this.view.world.delivery ?? { box: { x0: 0, z0: 0, x1: 0, z1: 0 }, home: "", text: "", areas: SAPPORO_AREA_RULES, gridOnly: true };
    // 番地（島。札幌には無い）
    void fetch(`${this.view.world.base}banchi.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, number[]>>) : null))
      .then((b) => (this.banchi = b && typeof b === "object" && !Array.isArray(b) ? b : null))
      .catch(() => (this.banchi = null));
    const a = { x: place.box.x0, z: place.box.z0 };
    const b = { x: place.box.x1, z: place.box.z1 };
    void fetch(`${this.view.world.base}addresses.json`)
      .then((r) => (r.ok ? (r.json() as Promise<AddressPoint[]>) : null))
      .then((list) => {
        if (!list) return;
        this.addresses = new AddressBook(list);
        const m = DELIVERY_MARGIN;
        const box = { x0: a.x, z0: a.z, x1: b.x, z1: b.z };
        this.isDeliveryAddress = (p) => deliveryAddress(p, box, place.gridOnly, m);
        let points = list.filter(this.isDeliveryAddress);
        // 面した走れる道の無い丁目（北大の構内など）は、注文の届け先にしない。道路は全部を持っている北海道の世界から引く
        const local = this.view.world.local;
        const book = this.addresses;
        if (local) {
          const pad = 400;
          const near = local.roadsInRect({ x0: Math.min(a.x, b.x) - pad, z0: Math.min(a.z, b.z) - pad, x1: Math.max(a.x, b.x) + pad, z1: Math.max(a.z, b.z) + pad });
          const spots = chomeSpots(near, (x, z) => book.at(x, z), points);
          this.spots = spots;
          this.carSpots = chomeSpots(near.filter((r) => r.kind !== "cycleway"), (x, z) => book.at(x, z), points);
          points = points.filter((p) => spots.has(p.name));
        }
        this.deliveryArea = { x0: a.x, z0: a.z, x1: b.x, z1: b.z, points };
        const area = this.deliveryArea;
        this.buildMarket(list, a, b);
        this.streetWork = new StreetWork(this.roads.net, this.view.world.local?.buildings ?? null, this.addresses, (x, z) => x > area.x0 + m && x < area.x1 - m && z > area.z0 + m && z < area.z1 - m);
      })
      .catch(() => {
        /* 住所が無ければ配達は出さない */
      });
    this.deliveryPanel.onClose = () => this.deliveryPanel.hide();
    // 注文はいつも配達アプリで受ける（30 章）。配達の画面の「配達アプリを開く」はアプリを開くだけ
    this.deliveryPanel.onOther = () => {
      this.deliveryPanel.hide();
      this.phone.setOpen(true, false);
    };
    this.deliveryPanel.onAccept = () => this.acceptOrder();
    this.deliveryPanel.onCancel = (i) => {
      const d = this.deliveries[i];
      if (!d) return;
      this.deliveryPanel.hide();
      this.cancelDelivery(d.order.no);
    };
    this.phone.onCancel = (no) => this.cancelDelivery(no);
    this.phone.cancelFee = cancelFee;
    this.deliveryPanel.onFocus = (i) => {
      const d = this.deliveries[i];
      if (!d) return;
      this.deliveries = [d, ...this.deliveries.filter((x) => x !== d)];
      this.deliveryPanel.hide();
      this.guideTo(d.target);
    };
    // 中古の軽自動車は整備工場で譲ってもらう（自転車・車を店で買う草案 S2）。装備の札からはいちばん近い整備工場へ
    this.deliveryPanel.onBuyCar = () => {
      this.deliveryPanel.hide();
      this.goNearestShop(["garage"], 3, L("3km 以内に整備工場が無い", "No garage within 3 km"));
    };
    this.deliveryPanel.onRideCar = (on) => {
      // 業者の車は経営の「自分で乗る車」を外す。個人の中古の軽自動車は乗り降り
      this.gearNote = (!on && this.market?.own() ? this.chooseDrive(null) : this.ridePersonal(on)) ?? "";
      this.openGear();
    };
    // 車の装備から、いちばん近い燃料店（3km 以内）へ
    // 給油は燃料店でも整備工場でもできる。オイル・ブレーキが減っていれば整備工場へ（S2）
    this.deliveryPanel.onGoCarShop = () => {
      this.deliveryPanel.hide();
      const k = this.driving;
      const c = k ? this.carNow(k) : null;
      if (c && Math.min(c.oil, c.brake) < 0.3) this.goNearestShop(["garage"], 3, L("3km 以内に整備工場が無い", "No garage within 3 km"));
      else this.goNearestShop(["car", "garage"], 3, L("3km 以内に燃料店が無い", "No fuel station within 3 km"));
    };
    // リアキャリアは自転車店で買う（2026-12-03 ユーザーの指定）。装備の札からはいちばん近い自転車店へ向かう
    this.deliveryPanel.onGoShop = () => {
      this.deliveryPanel.hide();
      this.goBikeShop();
    };
    this.hud.addButton(
      "マイページ",
      () => {
        this.hud.toggleMenu(false);
        this.myPage.open(() => this.myPageInfo());
      },
      "main",
    );
    this.phone.onFocus = (no) => {
      const d = this.deliveries.find((x) => x.order.no === no);
      if (!d) return;
      this.deliveries = [d, ...this.deliveries.filter((x) => x !== d)];
      this.guideTo(d.target);
    };
    this.stageBtns.gear = this.hud.addButton("装備", () => {
      this.hud.toggleMenu(false);
      this.gearNote = "";
      this.openGear();
    });
    this.deliveryPanel.onMove = () => {
      this.deliveryPanel.hide();
      const p = this.addresses?.byName.get(this.view.world.delivery?.home ?? "");
      if (p) this.teleport(p.x, p.z);
    };
    this.hud.addButton("配達", () => {
      this.hud.toggleMenu(false);
      this.openDelivery();
    });
    // 出前アプリを途中で替える（2026-12-03 のユーザーの指定。始めに選んだ後でも）
    this.stageBtns.app = this.hud.addButton("アプリを替える", () => {
      this.hud.toggleMenu(false);
      this.switchApp();
    });
    this.stageBtns.ranking = this.hud.addButton("順位", () => {
      this.hud.toggleMenu(false);
      this.openRanking();
    });
    this.stageBtns.guide = this.hud.addButton("遊び方", () => this.openStageGuides());
    this.stageBtns.company = this.hud.addButton("経営", () => {
      this.hud.toggleMenu(false);
      this.openCompany();
    });
    // はじめの案内（配達の草案 38.3）
    {
      const coach = (this.coach = new Coach(this.hud.root));
      const sel = this.hud.addSelect(
        "はじめの案内",
        [
          ["on", "出す"],
          ["off", "出さない"],
          ["again", "もう一度出す"],
        ],
        "on",
        (v) => {
          if (v === "again") {
            coach.reset();
            sel.value = "on";
          } else coach.setOff(v === "off");
        },
        "mode",
      );
      void coach.load().then(() => (sel.value = coach.disabled ? "off" : "on"));
    }
    this.companyPanel.onChange = () => {
      this.market?.touch(this.worldToday());
      void this.save();
    };
    this.companyPanel.onOpen = (name, chome) => {
      const m = this.market;
      if (!m) return;
      if (!openCompany(m.arena, m.state, this.worldToday(), chome, name, this.wallet)) return;
      // 個人の中古の軽自動車は、業者の車になる（配達の草案 36.8 の 74）
      const own = m.own();
      if (own && this.ownCar) {
        own.fleet = { ...own.fleet, kei: (own.fleet?.kei ?? 0) + 1 };
        if (this.ownDrive) setDrive(own, "kei");
        this.ownCar = false;
        this.ownDrive = false;
      }
      this.wallet = 0;
      this.companyPanel.closedNote = "";
      m.touch(this.worldToday());
      void this.save();
      this.openCompany();
      // 開業とアルバイトを雇う説明（雇用の草案 12 章）: 経営の画面を閉じてから出す（開いている間は待つので、待つ長さを 10 分にする）
      const now = performance.now();
      this.stageGuidePending = { stage: STAGE.open, at: now + 600, until: now + 600_000 };
    };
    // 正社員を面接に呼んだ: 面接の案内を次に出せるように（吹き出しは経営の画面を閉じてから）
    this.companyPanel.onCalled = () => {
      this.interviewLater = null;
    };
    this.companyPanel.onDrive = (k) => this.chooseDrive(k);
    this.companyPanel.carryNow = () => (this.driving ? this.carry() : 0);
    this.companyPanel.onWindUp = () => {
      const m = this.market;
      const c = m?.own();
      if (!m || !c) return;
      this.wallet = windUp(m.state, c, this.worldToday());
      this.companyPanel.closedNote = L(`${c.name}を畳んだ。所持金 ${this.wallet.toLocaleString("ja-JP")} 円`, `Closed ${nm(c.name)}. Money ${yen(this.wallet)}`);
      m.touch(this.worldToday());
      void this.save();
      this.openCompany();
    };
    // 順位表から個人配達員をスカウトする（2026-12-04 のユーザーの指定）
    this.rankingPanel.onScout = (name) => {
      const m = this.market;
      const c = m?.own();
      if (!m || !c || !scout(m.state, c, this.worldToday(), name)) return;
      m.touch(this.worldToday());
      this.hud.flash(L(`${name}を雇った`, `Hired ${name}`), "ok");
      this.openRanking();
    };
    this.rankingPanel.onJoin = (id) => {
      if (!this.market) return;
      this.joinCompany(id);
      this.openRanking();
      void this.save();
    };
    this.workSelects.route = this.hud.addSelect(
      "経路の引き方",
      (Object.keys(ROUTE_STYLE_LABELS) as RouteStyle[]).map((k) => [k, ROUTE_STYLE_LABELS[k]] as [RouteStyle, string]),
      this.routeStyle,
      (v) => {
        this.routeStyle = v;
        const r = this.ride;
        if (r) {
          r.routeStyle = v;
          if (r.goal) r.setGoal(r.goal.x, r.goal.z);
        }
        void this.save();
      },
      "mode",
    );
    this.workSelects.app = this.hud.addSelect(
      "配達アプリ",
      [
        ["on", "知らせを受ける"],
        ["off", "受けない"],
      ],
      this.appOn ? "on" : "off",
      (v) => {
        this.appOn = v === "on";
        if (!this.appOn) this.feed.clear(this.ride?.time ?? 0);
        void this.save();
      },
      "mode",
    );
    // 「閉じている間 おまかせで配達」の選択は出さない（2026-12-03 のユーザーの決定: 自動の配達はアプリを独立させてから。
    // A-5 で、ホームへ戻る時に「裏で配達を回しておくか」を聞く形で作る。アプリの奪い合いの草案 7.1）
  }

  /**
   * 閉じていた間のおまかせ配達（配達の草案 42 章）: from（閉じた時刻）から今までをまとめて計算し、所持金・件数・体力・自転車の傷みに入れて報告を出す。
   * 開業した後は、おまかせの自分は休むだけ（42.8 の 96）
   */
  private takeOmakase(from: number): { kind: OmakaseEnd; pick: number } | null {
    this.hiddenAt = 0;
    if (this.mode !== "delivery" || !this.settings.omakase || !Number.isFinite(from) || this.omakaseReport.isOpen) return null;
    if ((this.market?.state ?? this.economySaved)?.player.company) return null;
    // アプリを独立させるまでは自動の配達は無し（2026-12-03 のユーザーの決定。草案 7.1）。独立の後は A-5 で作る
    if (!this.market?.own()) return null;
    const seed = omakaseSeed(this.view.world.saveKey);
    const r = runOmakase({ seed, from, to: Date.now(), gear: this.gear, energy: this.stamina.energyShare * 100 });
    if (!r.slots) return null;
    this.wallet += omakaseNet(r);
    this.delivered += r.delivered;
    this.onTime += r.delivered;
    const day = this.todayStats();
    day.delivered += r.delivered;
    day.onTime += r.delivered;
    day.earned += r.earned;
    this.stamina.energy = (r.energy / 100) * this.stamina.p.energy;
    this.stamina.legs = this.stamina.p.wPrime;
    this.stamina.exhausted = false;
    this.care = wear(this.care, (r.workM + r.rideM) * bikeSpec(this.garage).wearMul);
    this.omakaseReport.show(r, seed);
    void this.save();
    return omakaseEnd(r, seed);
  }

  /**
   * 戻った時（配達の草案 45 章）: おまかせの分を入れ、走り始める所を決める。業者にいれば営業所から（読み込んだ時はいつも、
   * タブを隠して戻った時は 10 分以上の留守だけ）、おまかせで動いていたらおまかせの自分が最後にいた所から。
   * タブから戻った時に注文を持っていれば、その場のまま
   */
  private takeAway(from: number, onLoad: boolean) {
    const end = this.takeOmakase(from);
    if (this.mode !== "delivery") return;
    if (!onLoad && (this.deliveries.length || !(Date.now() - from >= OMAKASE_MIN_MS))) return;
    const company = !!(this.market?.state ?? this.economySaved)?.player.company;
    const at = company ? ({ kind: "depot" } as const) : end;
    if (!at) return;
    this.startAt = at;
    this.startAtUntil = performance.now() + 15000;
    if (onLoad || !this.ride) return;
    // 走っている途中から: 今の所を離れて、決まった所から走り直す（記録は引き継ぐ）
    const r = this.ride;
    this.depart();
    this.resume = { pos: null, odometer: r.odometer, climb: r.climb, time: r.time, generator: this.view.world.generator };
    this.carryGoal = null;
    this.ride = null;
    this.smoothEye = null;
    this.skySnap = true;
    this.traffic.reset();
  }

  /**
   * startAt から走り始める所を決めて anchor・resume に入れる。まだ決められない（読み込み中）なら false。
   * 決められないまま時間が過ぎたら、保存した所から始める
   */
  private resolveStartAt(): boolean {
    const at = this.startAt;
    if (!at) return true;
    const give = performance.now() > this.startAtUntil;
    const set = (x: number, z: number, note: string, pos: SaveData["pos"] = null) => {
      this.anchor = { x, z };
      if (this.resume) this.resume.pos = pos;
      else this.resume = { pos, odometer: 0, climb: 0, time: 0, generator: this.view.world.generator };
      this.startNote = note;
      this.startAt = null;
      return true;
    };
    if (at.kind === "depot") {
      if (!this.market) return give ? ((this.startAt = null), true) : false;
      const list = this.market.myDepots();
      const d = list[0];
      if (!d) return (this.startAt = null), true;
      return set(d.x, d.z, L(`${d.name}の営業所から`, `Starting from the ${placeName(d.name)} depot`));
    }
    const area = this.deliveryArea;
    if (!area?.points.length) return give ? ((this.startAt = null), true) : false;
    const pts = area.points;
    const chome = pts[at.pick % pts.length];
    if (at.kind === "ride") {
      const lms = (this.view.landmarks?.list ?? []).filter((l) => this.inDeliveryArea(l.x, l.z));
      if (!lms.length && !give && !this.view.landmarks) return false;
      const lm = lms.length ? lms[at.pick % lms.length] : null;
      if (lm) return set(lm.x, lm.z, L(`おまかせの続き: ${lm.name}のそばを走っていた`, `Autopilot: was riding near ${tr(lm.name)}`));
      return set(chome.x, chome.z, L(`おまかせの続き: ${chome.name}を走っていた`, `Autopilot: was riding around ${placeName(chome.name)}`));
    }
    if (at.kind === "food" || at.kind === "slack") {
      const b = this.view.world.local?.buildings;
      const local = this.view.world.local;
      if (b && local) {
        const R = 700;
        const roads = new Map(local.roadsInRect({ x0: chome.x - R, z0: chome.z - R, x1: chome.x + R, z1: chome.z + R }).map((r) => [r.id, r] as const));
        const want = (k: string) => (at.kind === "food" ? k === "gyudon" || k === "teishoku" : k === "vending");
        const near = restStopsNear(b, roads, chome.x, chome.z, R - 100, (x, z) => this.inDeliveryArea(x, z)).filter((r) => want(r.kind));
        const st = near.length ? near[(at.pick >>> 3) % near.length] : null;
        if (st) {
          const note = at.kind === "food" ? L(`おまかせの続き: ${st.name}で食べていた`, `Autopilot: was eating at ${tr(st.name)}`) : L(`おまかせの続き: ${st.name}の前で休んでいた`, `Autopilot: was taking a break at the ${tr(st.name)}`);
          return set(st.roadX, st.roadZ, note, { road: st.road, s: st.s, dir: 1, x: st.roadX, z: st.roadZ });
        }
      }
      return set(chome.x, chome.z, L(`おまかせの続き: ${chome.name}で休んでいた`, `Autopilot: was taking a break in ${placeName(chome.name)}`));
    }
    return set(chome.x, chome.z, L(`おまかせの続き: ${chome.name}へ配達していた`, `Autopilot: was delivering to ${placeName(chome.name)}`));
  }

  /** 保存データの仕事の記録を戻す（無ければ始めの状態） */
  private applyWork(w: WorkSave | null) {
    this.wallet = w?.money ?? START_MONEY;
    this.delivered = w?.delivered ?? 0;
    this.onTime = w?.onTime ?? 0;
    this.stamina = Stamina.fromJSON(w?.stamina ?? null);
    // 行き先の印はいつも出すので、前の「住所と地図だけ」は「経路は自分で選ぶ」として読む（配達の草案 27 章）
    // 案内はいつも「経路を自動で引く」（30 章）。保存の値は残すが使わない
    this.deliveryGuide = "route";
    this.routeStyle = w?.routeStyle ?? "short";
    this.appOn = w?.app ?? true;
    this.regulars = { ...(w?.regulars ?? {}) };
    this.gear = w?.gear ?? "bag";
    this.care = careFromJSON(w?.bike ?? null);
    this.garage = garageFromJSON(w?.garage ?? null);
    this.applyBike();
    this.carCare = { ...(w?.car ?? {}) };
    this.carMods = { ...(w?.carMods ?? {}) };
    this.fuelWarned = 1;
    this.dayStats = w?.day ? { ...w.day } : { day: -1, delivered: 0, earned: 0, onTime: 0 };
    this.dayLog = w?.days ? [...w.days] : [];
    // サイクリングは、届けた件数でもう開いてよい地区も走れる（配達の見張りが開ける前の分。App Store の草案 6.6）
    this.areas = new Set(this.mode === "cycling" ? cyclingAreas(w?.areas, this.delivered, this.areaRules) : areasFromJSON(w?.areas, this.delivered, this.areaRules));
    this.areaVisit = new Set((w?.areaVisit ?? []).filter((x): x is AreaId => this.areas.has(x as AreaId)));
    const rc = w?.record;
    this.record = { fast: rc?.fast ?? 0, perfectDays: rc?.perfectDays ?? 0, perfectDay: rc?.perfectDay ?? -1, places: new Set(rc?.places ?? []), landmarks: new Set(rc?.landmarks ?? []) };
    this.ownCar = !!w?.ownCar;
    this.ownDrive = !!w?.ownCar?.drive;
    this.unlockStage = w?.unlock?.stage ?? STAGE.deliver;
    this.joinAnswered = w?.unlock?.joinAnswered ?? false;
    this.carGuideSeen = w?.unlock?.carGuide ?? false;
    this.staffGuideSeen = w?.unlock?.staffGuide ?? false;
    this.unlockLegacy = !!w && !w.unlock;
    this.joinCard?.hide();
    this.openPts = null;
    this.careerSeen = null;
    this.careWarned = 1;
    this.economySaved = w?.economy ?? null;
    if (this.market) {
      this.market = new Market(this.market.arena, this.roads.seed, this.worldToday(), this.economySaved, this.nowMs());
      this.checkClosed();
      this.checkAway();
    }
    if (this.ride) this.ride.routeStyle = this.routeStyle;
    const sel = this.workSelects;
    if (sel.guide) sel.guide.value = this.deliveryGuide;
    if (sel.route) sel.route.value = this.routeStyle;
    if (sel.app) sel.app.value = this.appOn ? "on" : "off";
  }

  /** ペースを選ぶ（配達の草案 14.1） */
  setPace(p: Pace) {
    this.manual.pace = p;
  }

  /** 喫茶店でできること: 食べる・休む（配達の草案 14.2） */
  private showCafeExtras(note: string) {
    const buttons = FOODS.map((f) => ({
      label: L(`${f.name} ${f.price} 円`, `${tr(f.name)} ${yen(f.price)}`),
      disabled: this.money < f.price || this.stamina.energyShare >= 0.999,
      onClick: () =>
        this.confirmPay(L(`${f.name}を買う`, `Buy ${tr(f.name)}`), f.price, [], L("買う", "Buy"), () => {
          if (this.money < f.price) return;
          this.money -= f.price;
          this.stamina.eat(f.energy);
          this.showCafeExtras(L(`体力 ${Math.round(this.stamina.energyShare * 100)}%  所持金 ${this.money} 円`, `Energy ${Math.round(this.stamina.energyShare * 100)}%  Money ${yen(Math.round(this.money))}`));
          void this.save();
        }, "cafe"),
    }));
    buttons.push({
      label: L(`休む ${REST_S / 60} 分`, `Rest ${REST_S / 60} min`),
      disabled: false,
      onClick: () => {
        this.stamina.rest();
        for (const d of this.deliveries) d.addTime(REST_S);
        this.showCafeExtras(L(`${REST_S / 60} 分休んだ  脚 100%  体力 ${Math.round(this.stamina.energyShare * 100)}%`, `Rested ${REST_S / 60} min  Legs 100%  Energy ${Math.round(this.stamina.energyShare * 100)}%`));
        void this.save();
      },
    });
    this.stopPanel.setExtras(buttons, note || L(`所持金 ${this.money} 円  体力 ${Math.round(this.stamina.energyShare * 100)}%`, `Money ${yen(Math.round(this.money))}  Energy ${Math.round(this.stamina.energyShare * 100)}%`));
  }

  /** 配達中に経路の終わりに着いたら止まり、止まったら受け取り・受け渡しを試す（配達の草案 14.1） */
  private updateArrival(ride: Ride) {
    const reached = ride.goalReached;
    // 配達は受け渡しの円に入れば済むので止めない（配達の草案 26 章）。地図で押した頼み事の人・旗の家だけ止まる
    if (this.stopAtGoal && reached && !this.goalWasReached && !this.watching) this.arriving = true;
    this.goalWasReached = reached;
    if (!this.arriving || ride.speed > 0.3) return;
    this.arriving = false;
    this.stopAtGoal = false;
    // 次の行き先が無ければ止まったままにする
    if (!ride.goal) this.setPace(0);
  }

  /** 世界の時刻（UNIX 秒）。注文・頼み事・旗はこの時刻から決まる */
  private worldUnix(): number {
    return Date.now() / 1000 + this.workClockOffset;
  }

  /**
   * 配達アプリ・常連の店の知らせ（配達の草案 14.3・16 章）。受けている配達・開いている画面があれば出さない。
   * 常連の店があれば、知らせの 3 回に 1 回はその店から（アプリを切っていても来る）
   */
  /**
   * 配達アプリ（配達の草案 27 章）: 配達の範囲の中で、アプリを入れている（または常連の店がある）間、注文が一覧に届き、期限が来ると消える。
   * 一覧は右上の画面に出す。持っている注文があっても届き続ける（持てる数がいっぱいなら受けられない）。常連の店の注文は 3 回に 1 回
   */
  private updateApp(time: number) {
    const ride = this.ride;
    const area = this.deliveryArea;
    const hasRegular = Object.values(this.regulars).some((n) => n >= REGULAR_AFTER);
    // 頼み事・旗の家の知らせを出している間は、重ならないよう画面を隠す
    // サイクリングでもスマートフォンを出す（ラジオのアプリだけ。App Store の草案 7.13）
    this.phone.show((!!area || this.mode === "cycling") && !this.watching && !this.restCard.isOpen);
    this.phone.setDeliveryOn(!!area);
    this.phone.setBrand(this.phoneBrand());
    this.radioApp.update(!!this.driving && !this.watching);
    if (area && ride) this.phone.setInfo(this.phoneInfo(time));
    this.checkUnlock();
    this.checkCareer();
    this.updateStageGuide();
    this.updateMenuBack();
    this.updateGuide();
    {
      const m = Math.floor((((this.view.env.hour % 24) + 24) % 24) * 60);
      // スマホの左上の時刻に曜日も添える（右上の時計をやめた時に移した。2026-12-03）
      const wd = this.forceSky?.hour !== undefined || this.clockMode === "fixed" ? "" : ` ${weekdayText(worldDay(Date.now() + this.clockOffset).weekday)}`;
      this.phone.setClock(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}${wd}`);
    }
    if (!area || !ride?.road || this.watching) return;
    const p = ride.pose();
    let note = "";
    if (!this.appOn && !hasRegular) note = "アプリを切っている（メニューの「配達アプリ」）";
    else if (!this.inDeliveryArea(p.x, p.z) || !this.areaAt(p.x, p.z)) note = "配達の範囲の外";
    else if (!this.inOpenArea(p.x, p.z)) note = "この地区はまだ開いていない";
    this.updateAreaTip();
    if (note) {
      if (this.feed.items.length) this.feed.clear(time);
      this.phone.update([], note);
      return;
    }
    if (!this.paused)
      this.feed.tick(
        time,
        () => ++this.orderNo,
        (no) => {
          const seed = orderSeed(this.worldUnix());
          const regular = hasRegular && this.streetWork && (!this.appOn || hash(seed, no, 0x7e9) % 3 === 0) ? this.streetWork.regularPlaces(p.x, p.z, 800, this.regulars) : [];
          // 受け取り・届け先へ経路が引けない注文は作らない（開いた地区の丁目でも、止まる道が閉じた地区の側にある所。2026-12-03 のユーザーの指摘）。
          // 引けなかった所は覚えて候補から外し、作り直す
          let o: DeliveryOrder | null = null;
          for (let k = 0; k < 4; k++) {
            o = regular.length ? makeOrder(this.openPoints(), p.x, p.z, no, seed, { pickups: this.reachableOnly(regular.filter((r) => this.inOpenArea(r.x, r.z))), source: "regular" }) : this.appOn ? this.appOrder(p.x, p.z, no, seed) : null;
            if (!o || this.orderReachable(o)) break;
            o = null;
          }
          // 雨の日は報酬が上がる（2026-12-01）
          if (o) o.reward = rainReward(o.reward, this.weatherNow.kind === "rain");
          // 独立した自分のアプリの得意に合う注文は報酬が上がる（アプリの奪い合いの草案 13 章）
          if (o) o.reward = styleReward(o.reward, this.ownStyle(), this.orderClass(o));
          // 届くのは自分のアプリの注文だけ。届け先の丁目の取り分が多いほど来やすい（アプリの奪い合いの草案 19 章。常連の店は別）
          if (o && o.source !== "regular" && !this.myAppOrder(o, seed, no)) return null;
          return o;
        },
        // 雨の日は注文が増える（間隔が短い。2026-12-01）。所属のアプリの得意で間隔が変わる（13 章）
        // ほかの配達員に取られる分は、届く間隔を縮めて補う（取り合い。order-race.ts）
        // いる所の都市度で間隔が変わる（中心・商店街は多く、郊外は少ない。アプリの奪い合いの草案 21 章）
        urbanGapFactor(this.view.world.urban?.(p.x, p.z)) *
        feedGapFactor(this.areas.size, this.areaRules.areas.length) * (this.weatherNow.kind === "rain" ? RAIN_ORDERS.gap : 1) * (this.joinedStyle() ? APP_STYLE_RULES[this.joinedStyle()!].gap : 1) * raceGapFactor(raceShare(this.delivered)) * (this.market?.state.player.company ? APP_ORDERS.gap : 1),
        raceShare(this.delivered),
      );
    const limit = this.carry();
    const items = this.feed.items.map((it) => ({
      order: it.order,
      remain: it.until - time,
      life: it.until - it.at,
      fromHere: Math.hypot(it.order.pickup.x - p.x, it.order.pickup.z - p.z),
      block: it.takenAt !== undefined ? L("ほかの配達員が受けた", "Taken by another courier") : this.full ? L(`持てるのは ${limit} 件まで`, `Up to ${limit} orders`) : this.blockOf(it.order),
      taken: it.takenAt !== undefined,
      here: false,
      sameWay: this.deliveries.length > 0 && sameWay(it.order, this.deliveries),
      contested: this.contestedDrop(it.order),
      home: this.homeDrop(it.order),
      talk: null as { talk: Talk; look: TalkLook } | null,
    }));
    // 目の前の頼み事・家からの発送も配達アプリの一覧の先頭に出す（受ける所をアプリにそろえる。30 章）
    const c = this.cardOffer;
    if (c) items.unshift({ order: c.order, remain: 1, life: 1, fromHere: Math.hypot(c.order.pickup.x - p.x, c.order.pickup.z - p.z), block: this.full ? L(`持てるのは ${limit} 件まで`, `Up to ${limit} orders`) : this.blockOf(c.order), taken: false, here: true, sameWay: false, contested: this.contestedDrop(c.order), home: this.homeDrop(c.order), talk: this.requestTalk(c.order) });
    this.phone.update(items, "");
  }

  /** 配達アプリの名前と見た目: 所属・独立した出前アプリ（個人は null。アプリの奪い合いの草案 19.3） */
  private phoneBrand(): PhoneBrand | null {
    const m = this.market;
    const id = m?.state.player.company;
    const c = id ? m!.state.companies.find((x) => x.id === id && x.closed === null) : null;
    if (!c) return null;
    return { name: c.name, color: c.color, style: c.player ? this.ownStyle() : (c.style ?? null) };
  }

  /** 自分のアプリの注文か（個人の時はいつも。アプリの奪い合いの草案 19 章） */
  private myAppOrder(o: DeliveryOrder, seed: number, no: number): boolean {
    const m = this.market;
    if (!m?.state.player.company) return true;
    const at = this.addresses?.at(o.dropoff.x, o.dropoff.z);
    const sh = at ? m.myShare(at.name) : null;
    return isMyAppOrder(sh?.share ?? null, sh?.avg ?? 0, seed, no);
  }

  /** 届け先が自分のアプリの商圏（持ち主の丁目）か */
  private homeDrop(o: DeliveryOrder): boolean {
    const at = this.market && this.addresses ? this.addresses.at(o.dropoff.x, o.dropoff.z) : null;
    return !!at && !!this.market?.mineOwns(at.name);
  }

  /** 届け先が接戦の丁目か（経営と縄張り争いの草案 5.3） */
  private contestedDrop(o: DeliveryOrder): boolean {
    const at = this.market && this.addresses ? this.addresses.at(o.dropoff.x, o.dropoff.z) : null;
    return !!at && !!this.market?.contested(at.name);
  }

  /** 場所の種（同じ所の人は同じ見た目・言い方） */
  private placeSeed(pl: Place): number {
    return talkHash(Math.round(pl.x), Math.round(pl.z));
  }

  /** 目の前の頼み事・家からの発送の、頼む人の言葉（配達の草案 38.2） */
  private requestTalk(o: DeliveryOrder): { talk: Talk; look: TalkLook } | null {
    const seed = this.placeSeed(o.pickedAtStart ? o.pickup : o.dropoff);
    const minutes = Math.max(1, Math.round(o.limit / 60));
    const t =
      o.source === "house"
        ? talkLine({ scene: "ship", seed, dest: o.dropoff.name, minutes })
        : talkLine({ scene: "request", seed, kind: o.kind, dest: o.kind === "shopping" ? o.pickup.name : o.dropoff.name, minutes });
    return t ? { talk: t, look: talkLook(seed) } : null;
  }

  /** 人の言葉を一時だけ出す */
  private say(t: Talk | null, seed: number) {
    if (t && this.talkToast && !this.watching) this.talkToast.show(t, talkLook(seed));
  }

  /** 配達アプリの一覧から受ける */
  private acceptFromPhone(no: number) {
    if (this.cardOffer?.order.no === no) {
      this.acceptCardOffer();
      return;
    }
    const it = this.feed.open().find((x) => x.order.no === no);
    if (!it || this.full || this.blockOf(it.order)) return;
    this.feed.take(no);
    this.offer = it.order;
    this.acceptOrder();
  }

  /** 店の仕入れ（業態の草案 16 章）: 車の注文の SUPPLY_SHARE を、工業地帯の工場・倉庫から開いた地区の市街地（碁盤）の店へ */
  private supplyOrderAt(x: number, z: number, no: number, seed: number): DeliveryOrder | null {
    const zone = this.view.world.delivery?.industry;
    if (!zone || !this.streetWork || (hash(seed, no, 0x5ab) % 1000) / 1000 >= SUPPLY_SHARE) return null;
    const open = (px: number, pz: number) => this.inOpenArea(px, pz);
    return this.streetWork.supplyOrder(x, z, no, seed, zone, open, (px, pz) => open(px, pz) && this.addresses?.at(px, pz)?.jo !== undefined);
  }

  /** 配達アプリの出前の注文: 受け取りは近くの食べ物の店（店のデータが無ければ丁目） */
  private appOrder(x: number, z: number, no: number, seed: number): DeliveryOrder | null {
    const area = this.deliveryArea;
    if (!area) return null;
    const shops = this.streetWork?.shopPlaces(x, z, 800, MEAL_SIGNS) ?? [];
    // 2 トンに乗っている時は、家具・家電（2 トンの荷）と大きい荷だけ（配達の草案 36.8 の 75）
    if (this.driving === "truck") {
      const goods = (this.streetWork?.shopPlaces(x, z, TRUCK_PICKUP_RANGE[1], GOODS_SIGNS) ?? []).filter((s) => this.inOpenArea(s.x, s.z));
      const moving = (hash(seed, no, 0x2a7) % 1000) / 1000 < TRUCK_ORDER_SHARE;
      const supply = !moving ? this.supplyOrderAt(x, z, no, seed) : null;
      if (supply) return supply;
      const opts = { ...(goods.length ? { pickups: goods } : {}), pickupRange: moving ? TRUCK_PICKUP_RANGE : CAR_PICKUP_RANGE, kind: moving ? ("moving" as const) : ("cargo" as const) };
      // 開いた地区が狭くて遠い届け先が無い時は、近い届け先も使う
      return makeOrder(this.openPoints(), x, z, no, seed, { ...opts, dropRange: moving ? TRUCK_DROP_RANGE : CAR_DROP_RANGE }) ?? makeOrder(this.openPoints(), x, z, no, seed, { ...opts, dropRange: CAR_NEAR_DROP });
    }
    // 車だけの大きい荷（配達の草案 36.8 の 82）: 雑貨・家電などの店から、遠い届け先へ。慣れるまでの段（RAMP_END 件）の後から混ぜる
    const share = this.driving ? CAR_ORDER_SHARE.driving : CAR_ORDER_SHARE.bike;
    if (this.delivered >= RAMP_END && (hash(seed, no, 0xca7) % 1000) / 1000 < share) {
      const supply = this.supplyOrderAt(x, z, no, seed);
      if (supply) return supply;
      const goods = (this.streetWork?.shopPlaces(x, z, CAR_PICKUP_RANGE[1], GOODS_SIGNS) ?? []).filter((s) => this.inOpenArea(s.x, s.z));
      const opts = { ...(goods.length ? { pickups: goods } : {}), pickupRange: CAR_PICKUP_RANGE, kind: "cargo" as const };
      const o = makeOrder(this.openPoints(), x, z, no, seed, { ...opts, dropRange: CAR_DROP_RANGE }) ?? (this.driving ? makeOrder(this.openPoints(), x, z, no, seed, { ...opts, dropRange: CAR_NEAR_DROP }) : null);
      if (o) return o;
    }
    // 南の港の魚市場の周りは魚の注文が多い（島の草案 15.27。fish-market.ts）
    const fm = this.view.world.delivery?.fishMarket;
    if (fm && this.streetWork && fishTurn(fm, x, z, no, seed)) {
      const near = (sign: number) => this.reachableOnly(this.streetWork!.shopPlaces(fm.bx, fm.bz, FISH_ORDERS.shopR, [sign]).filter((s) => this.inOpenArea(s.x, s.z)));
      const market = this.inOpenArea(fm.x, fm.z) ? this.reachableOnly([this.streetWork.namedPlace("魚市場", "fish-market", fm)])[0] ?? null : null;
      const o = fishOrder(market, near(FISHMONGER_SIGN), near(SUSHI_SIGN), this.openPoints(), x, z, no, seed);
      if (o) return o;
    }
    let open = this.reachableOnly(shops.filter((s) => this.inOpenArea(s.x, s.z)));
    let points: Place[] = this.openPoints();
    // 所属のアプリの得意で注文の混ざり方を変える（アプリの奪い合いの草案 13 章。app-style.ts）
    const style = this.joinedStyle();
    if (style) {
      const r = APP_STYLE_RULES[style];
      const u = (k: number) => (hash(seed, no, k) % 1000) / 1000;
      const ramped = this.delivered >= RAMP_END;
      if (r.errand && u(0xe7a) < r.errand) {
        const o = this.errandAppOrder(x, z, no, seed);
        if (o) return o;
      }
      if (r.far && ramped && u(0xfa7) < r.far) {
        const o = makeOrder(points, x, z, no, seed, { pickupRange: [100, 800], dropRange: FAR_DROP_RANGE, kind: "parcel" });
        if (o) return o;
      }
      if (r.gridOnly) {
        points = points.filter((p) => this.inGrid(p));
        open = open.filter((p) => this.inGrid(p));
      } else if (r.outer && ramped && u(0x0e7) < r.outer) {
        const outer = points.filter((p) => !this.inGrid(p));
        if (outer.length) {
          const o = (open.length ? makeOrder(outer, x, z, no, seed, { pickups: open, dropRange: [600, 4000] }) : null) ?? makeOrder(outer, x, z, no, seed, { pickups: points, pickupRange: [0, 800], dropRange: [600, 4000] });
          if (o) return o;
        }
      }
    }
    // 慣れるまでは近い注文から、届けた件数に合わせて距離を伸ばす（ORDER_RAMP。36.7 の 80 を段々にした）。今の段で作れなければ次の段で
    for (const range of orderRanges(this.delivered)) {
      // 近くの店（800m 以内）が受け取りの範囲に入らない時（近すぎる・縁）は作れないので、丁目・番地から（島の草案 15.14）
      const o = (open.length ? makeOrder(points, x, z, no, seed, { pickups: open, ...range }) : null) ?? makeOrder(points, x, z, no, seed, range);
      if (o) return o;
    }
    return null;
  }

  /** 配達アプリの頼み事（個人の頼み事が得意のアプリ。13 章）: 買い物は近くの店から、忘れ物・急ぎの書類は近くの丁目から */
  private errandAppOrder(x: number, z: number, no: number, seed: number): DeliveryOrder | null {
    const kinds = ["shopping", "forgot", "papers"] as const;
    const kind = kinds[hash(seed, no, 0xe7b) % kinds.length];
    const points = this.openPoints();
    if (kind === "shopping") {
      const goods = (this.streetWork?.shopPlaces(x, z, 800, GOODS_SIGNS) ?? []).filter((s) => this.inOpenArea(s.x, s.z));
      if (goods.length) return makeOrder(points, x, z, no, seed, { pickups: goods, pickupRange: [0, 800], dropRange: [300, 1200], kind });
      return null;
    }
    return makeOrder(points, x, z, no, seed, { pickupRange: [100, 700], dropRange: KIND_DROP_RANGE[kind], kind });
  }

  /** 市街地の碁盤の中か（丁目に「条」がある） */
  private inGrid(p: { x: number; z: number }): boolean {
    return this.addresses?.at(p.x, p.z)?.jo !== undefined;
  }

  /** 所属している出前アプリの得意（自分のアプリ・個人・前の保存の業者は null） */
  private joinedStyle(): AppStyle | null {
    const m = this.market;
    if (!m || m.own()) return null;
    const id = m.state.player.company;
    return (id && m.state.companies.find((c) => c.id === id && c.closed === null)?.style) || null;
  }

  /** 独立した自分のアプリの得意（届けた注文の種類から。13 章） */
  ownStyle(): AppStyle | null {
    const m = this.market;
    return m?.own() ? styleFromCounts(styleCountsOf(m.state, this.worldToday())).style : null;
  }

  /** 注文の種類（得意の数え方） */
  private orderClass(o: DeliveryOrder): AppStyle | null {
    return classifyOrder(o, !this.inGrid(o.pickup) || !this.inGrid(o.dropoff));
  }

  /** 止まった所の近くに頼み事の人・旗の家があれば、知らせを出す。離れたら消す（配達の草案 16 章） */
  private updateStreetWork(ride: Ride) {
    const sw = this.streetWork;
    if (!sw || !ride.road || this.watching) return;
    const p = ride.pose();
    // 頼み事は困りごとの段から（開放の草案）
    if (!this.inDeliveryArea(p.x, p.z) || !this.feat.requests) {
      sw.errands = [];
      sw.flags = [];
      return;
    }
    sw.refresh(p.x, p.z, ride.time, this.worldUnix());
    const c = this.cardOffer;
    if (c?.ask) {
      const at = c.ask.kind === "errand" ? { x: c.ask.errand.roadX, z: c.ask.errand.roadZ } : c.ask.flag.spot;
      if (Math.hypot(at.x - p.x, at.z - p.z) > 30 || this.full) this.closeCardOffer();
      return;
    }
    if (this.full || this.stop || this.deliveryPanel.isOpen || this.paused || ride.speed > 0.5 || !this.deliveryArea || !this.inOpenArea(p.x, p.z)) return;
    const ask = sw.askAt(p.x, p.z);
    if (!ask) return;
    const order = sw.orderFor(ask, this.openPoints(), ++this.orderNo, orderSeed(this.worldUnix()));
    if (!order || !this.orderReachable(order)) {
      // 届け先が作れない所（範囲の端など）。同じ人・家にはもう頼まれない
      sw.used.add(ask.kind === "errand" ? ask.errand.id : ask.flag.id);
      return;
    }
    if (c) this.closeCardOffer();
    this.cardOffer = { order, until: null, ask };
    // 別の札は出さず、配達アプリの一覧の先頭に出して、畳んでいれば開く（30 章）
    this.phone.setOpen(true, false);
    this.hud.flash(L(`${ask.kind === "errand" ? "頼み事" : "家からの発送"}　配達アプリに出た`, `${ask.kind === "errand" ? "Request" : "Home pickup"}: in the delivery app`), "ok");
  }

  private closeCardOffer() {
    this.cardOffer = null;
    this.offerCard.hide();
  }

  private skipCardOffer() {
    const c = this.cardOffer;
    // 断った頼み事・旗の家は、同じ窓の間はもう出さない
    if (c?.ask && this.streetWork) this.streetWork.used.add(c.ask.kind === "errand" ? c.ask.errand.id : c.ask.flag.id);
    this.closeCardOffer();
  }

  private acceptCardOffer() {
    const c = this.cardOffer;
    if (!c || this.blockOf(c.order) || this.full) return;
    const ask = c.ask;
    if (ask && this.streetWork) this.streetWork.used.add(ask.kind === "errand" ? ask.errand.id : ask.flag.id);
    // 買い物を頼んだ人は、届けるまでその場で待つ（待つ人は 1 人まで）
    if (ask?.kind === "errand" && c.order.kind === "shopping" && !this.deliveries.some((d) => d.order.no === this.waitingNo)) {
      this.waitingPerson = { x: ask.errand.x, y: ask.errand.y, z: ask.errand.z, dx: -ask.errand.dz, dz: ask.errand.dx, gait: 0, still: true, seed: hash(0x9e9, c.order.no) };
      this.waitingNo = c.order.no;
    }
    this.offer = c.order;
    this.closeCardOffer();
    this.acceptOrder();
  }

  /** 仕事の印（頼み事の人・旗の家）。labels なら世界地図の印の名前を付ける */
  private workMarks(labels = false): { x: number; z: number; name: string }[] {
    const sw = this.streetWork;
    if (!sw || this.full || !this.feat.requests) return [];
    return [...sw.errands.map((e) => ({ x: e.roadX, z: e.roadZ, name: labels ? "頼み事" : "" })), ...sw.flags.map((f) => ({ x: f.spot.x, z: f.spot.z, name: labels ? "家からの発送" : "" }))];
  }

  /** 近くを歩く人の多さ 0〜1（人の多い所で小鳥を控える。drawPeople で求める） */
  private crowdNear = 0;

  /**
   * 足した環境音の材料（2026-12-02 ユーザーの指定）: 歩行者信号の誘導音（6〜21 時。カッコーだけ。前は向きの組 1 がピヨだった。2026-12-03 のユーザーの指定でカッコーにそろえた）、
   * 小鳥（5〜17 時、降っていない、車・人の少ない所）。雑踏の音は 2026-12-03 に無くした（ユーザーの指定）。
   * 誘導音は 55m の内（前は 40m）、車に乗っている間もこもった小さな音で鳴らす（前は車では鳴らさなかった。島の信号は 43 か所と少なく、
   * 聞こえる所が限られて「無くなった」と思われたため。2026-12-04 のユーザーの指摘「カッコウの音は残して欲しい」）
   */
  private ambience(quiet: boolean): { pedSignal: { kind: "kakko"; dist: number; muffled: boolean } | null; birds: number } {
    if (quiet) return { pedSignal: null, birds: 0 };
    const hour = this.view.env.hour;
    const p = this.anchor;
    const car = !!this.driving;
    const sig = hour >= 6 && hour < 21 ? (this.view.realSigns?.nearestPedGreen(p.x, p.z, Date.now() / 1000, PED_SIGNAL_RANGE) ?? null) : null;
    const wet = Math.max(this.view.env.rain, this.view.env.snow);
    const day = hour >= 5 && hour < 17 ? 1 : 0;
    const birds = car ? 0 : day * Math.max(0, 1 - wet * 3) * Math.max(0, 1 - this.trafficLoudness() * 2) * Math.max(0, 1 - this.crowdNear * 1.5);
    return { pedSignal: sig && { kind: "kakko", dist: sig.dist, muffled: car }, birds };
  }

  /** 歩く人・頼み事の人・旗を描く（配達の範囲の中だけ） */
  private drawPeople(pose: { x: number; z: number } | null) {
    const pv = this.view.pedestrians;
    const sw = this.streetWork;
    if (!pose || !sw || !this.inDeliveryArea(pose.x, pose.z)) {
      this.crowdNear = 0;
      pv.update([], [], [], this.view.originX, this.view.originZ, 0);
      return;
    }
    const t = this.worldUnix();
    const hour = this.view.env.hour;
    const density = hour >= 7 && hour < 20 ? 0.65 : hour >= 5 && hour < 23 ? 0.35 : 0.1;
    const light = qualityProfile(this.view.quality).lite;
    // 頼み事の人・待っている人を先に入れる（描く数の上限で落とさない）
    const people: Walker[] = [];
    const marks: { x: number; y: number; z: number }[] = [];
    for (const e of sw.errands) {
      people.push({ x: e.x, y: e.y, z: e.z, dx: -e.dz, dz: e.dx, gait: 0, still: true, seed: hash(0x9e8, e.s, e.road.length) });
      marks.push(e);
    }
    const wp = this.deliveries.some((d) => d.order.no === this.waitingNo) ? this.waitingPerson : null;
    if (wp) {
      people.push(wp);
      marks.push(wp);
    }
    const me = this.restWalker();
    if (me) people.push(me);
    const errand = this.errandWalker();
    if (errand) people.push(errand);
    for (const w of this.parcelDrivers(pose)) people.push(w);
    // 人の多さは町の込み具合で変え（都心 1.4 倍・住宅街 0.4 倍）、足元は歩道・地面に合わせる（ビジュアルの点検 2026-11-26）
    const view = this.view;
    view.settleFeet(people);
    // 上限は描ける数（src/render/pedestrians.ts の CAPACITY 280）から、頼み事の人・旗の分を残す。2026-12-05 に 220 → 260（島の中心・商店街を混ませる。アプリの奪い合いの草案 21 章）
    const walkers = walkersNear(this.roads.net.roads.values(), pose.x, pose.z, light ? 120 : 180, t, density, light ? 60 : 260, {
      inside: (x, z) => this.inDeliveryArea(x, z),
      crowd: (x, z) => view.crowdAt(x, z),
      ground: (x, z, y, k) => view.walkHeight(x, z, y, k),
      lane: (k, x, z, nx, nz, half) => view.walkLane(k, x, z, nx, nz, half),
    });
    for (const w of walkers) people.push(w);
    // 近くを歩く人の多さ（15m で 1 人分の半分）
    let crowd = 0;
    for (const w of people) crowd += 1 / (1 + (Math.hypot(w.x - pose.x, w.z - pose.z) / 15) ** 2);
    this.crowdNear = Math.min(1, crowd / 6);
    const flags = sw.flags.map((f) => ({ x: f.x, y: f.y, z: f.z, yaw: Math.atan2(f.house.x - f.spot.x, f.house.z - f.spot.z) + Math.PI / 2 }));
    pv.update(people, marks, flags, this.view.originX, this.view.originZ, performance.now() / 1000);
  }

  /**
   * 荷を届けに止まっている業者の車の運転手（配達の草案 28 章）: 業者の色の上着で、車の左（歩道の側）から箱を持って建物の前まで歩き、
   * 渡して手ぶらで戻る。止まっている時間の割合で位置が決まる
   */
  private parcelDrivers(pose: { x: number; z: number }): Walker[] {
    const out: Walker[] = [];
    for (const { v, phase } of this.traffic.parcelStops()) {
      if (Math.hypot(v.x - pose.x, v.z - pose.z) > 160) continue;
      // 車の左（-右）。右は (-dz, dx)
      const lx = v.dz;
      const lz = -v.dx;
      const near = v.width / 2 + 0.4;
      const far = near + 3.6;
      // 0〜0.12 降りて荷を出す、〜0.42 建物へ歩く、〜0.6 渡す、〜0.9 戻る、〜1 乗る
      let k: number;
      let walking = false;
      let out1 = true;
      if (phase < 0.12) k = 0;
      else if (phase < 0.42) {
        k = (phase - 0.12) / 0.3;
        walking = true;
      } else if (phase < 0.6) k = 1;
      else if (phase < 0.9) {
        k = 1 - (phase - 0.6) / 0.3;
        walking = true;
        out1 = false;
      } else {
        k = 0;
        out1 = false;
      }
      const d = near + (far - near) * k;
      const bx = v.x + lx * d - v.dx * 0.6;
      const bz = v.z + lz * d - v.dz * 0.6;
      // 歩く向き: 行きは建物（左）へ、戻りは車へ。止まっている時は建物を向く
      const fx = walking && !out1 ? -lx : lx;
      const fz = walking && !out1 ? -lz : lz;
      const gait = walking ? (phase * 60) % 1 : 0;
      out.push({ x: bx, y: v.y, z: bz, dx: fx, dz: fz, gait, still: !walking, seed: v.id * 7919, coat: v.color, carry: phase < 0.55 });
    }
    return out;
  }

  /** 世界の日の通し番号（配達の草案 17 章） */
  private worldToday(): number {
    return worldDay(Date.now() + this.clockOffset).day;
  }

  /** 今の時刻（Unix ミリ秒。確認用に clockOffset でずらせる） */
  private nowMs(): number {
    return Date.now() + this.clockOffset;
  }

  /** 長距離の便の行き先（本店の丁目ごと）と道筋（本店|市町ごと。累積の道のり付き）。配達の草案 22 章 */
  private freightDests = new Map<string, FreightDest[] | "pending">();
  private freightPaths = new Map<string, { path: number[]; cum: number[] }>();

  /** 本店から行き先の市町までの道（Worker の道路網で探す。調べている間は null） */
  private destsFor(from: string): FreightDest[] | null {
    const got = this.freightDests.get(from);
    if (got === "pending") return null;
    if (got) return got;
    const m = this.market;
    const i = m?.arena.index.get(from);
    const nodes = this.roads.world?.local?.meta.nodes;
    if (!m || i === undefined || !nodes) return null;
    const p = m.arena.chomes[i];
    // 配達の範囲の外の市町（札幌市と区を除く）
    const ferry = this.view.world.delivery?.freight;
    const towns = ferry ? ferry.map((f) => ({ name: f.name, x: f.x, z: f.z, extraKm: f.extraKm, extraMin: f.extraMin })) : nodes.filter((n) => n.kind === "town" && n.name !== "札幌市" && !n.name.endsWith("区")).map((n) => ({ name: n.name, x: n.x, z: n.z, extraKm: 0, extraMin: 0 }));
    this.freightDests.set(from, "pending");
    void Promise.all(towns.map((t) => this.roads.truckRoute(p.x, p.z, t.x, t.z))).then((routes) => {
      const out: FreightDest[] = [];
      routes.forEach((r, j) => {
        if (!r) return;
        const t = towns[j];
        out.push({ town: t.name, x: t.x, z: t.z, km: Math.round(r.m / 100) / 10 + t.extraKm, min: Math.round(r.s / 60) + t.extraMin });
        const cum = [0];
        for (let q = 2; q < r.path.length; q += 2) cum.push(cum[cum.length - 1] + Math.hypot(r.path[q] - r.path[q - 2], r.path[q + 1] - r.path[q - 1]));
        this.freightPaths.set(`${from}|${t.name}`, { path: r.path, cum });
      });
      this.freightDests.set(from, out);
      this.companyPanel.refresh();
    });
    return null;
  }

  /** 世界地図の便: 経路の線とトラックの位置（配達の草案 22.1 の 47） */
  /** 雇った配達員の今いる所と顔（地図と小地図。2026-12-04 のユーザーの指定。位置は crew-work.ts が時刻から決める） */
  /** 面接できる所（雇用の草案 13.5）: 面接待ちがいる間、自分の営業所（丁目の中心）と事務所。n は面接待ちの人数 */
  private interviewSpots(): { x: number; z: number; n: number }[] {
    const m = this.market;
    const c = m?.own();
    if (!m || !c || this.mode !== "delivery") return [];
    const today = this.worldToday();
    const n = (c.interviews ?? []).filter((x) => x.until >= today).length;
    if (!n) return [];
    const out: { x: number; z: number; n: number }[] = [];
    for (const d of c.depots) {
      const ch = m.arena.chomes[m.arena.index.get(d) ?? -1];
      if (ch) out.push({ x: ch.x, z: ch.z, n });
    }
    if (c.office) out.push({ x: c.office.x, z: c.office.z, n });
    return out;
  }

  private crewMarks() {
    const m = this.market;
    const c = m?.own();
    if (!m || !c || !this.feat.turf) return [];
    const seed = m.state.seed;
    return crewSpots(m.arena, c, this.worldToday(), this.nowMs(), seed).filter((p) => !p.off).map((p) => {
      const who = crewName(seed, p.id);
      return { x: p.x, z: p.z, img: crewFaceImage(seed, p.id, c.color), color: c.color, name: L(who.ja, who.en) };
    });
  }

  private freightLayer() {
    const c = this.market?.own();
    if (!c?.contracts?.length) return [];
    const now = this.nowMs();
    const out: { path: number[]; color: string; town: string; trucks: { x: number; z: number; back: boolean }[] }[] = [];
    for (const k of c.contracts) {
      this.destsFor(k.from);
      const p = this.freightPaths.get(`${k.from}|${k.town}`);
      if (!p) continue;
      const total = p.cum[p.cum.length - 1];
      const at = (f: number) => {
        const d = Math.min(1, Math.max(0, f)) * total;
        let i = 1;
        while (i < p.cum.length - 1 && p.cum[i] < d) i++;
        const t = (d - p.cum[i - 1]) / Math.max(1e-6, p.cum[i] - p.cum[i - 1]);
        return { x: p.path[i * 2 - 2] + (p.path[i * 2] - p.path[i * 2 - 2]) * t, z: p.path[i * 2 - 1] + (p.path[i * 2 + 1] - p.path[i * 2 - 1]) * t };
      };
      const trucks = k.runs.map((r) => {
        const st = truckState(r, now);
        return { ...at(st.f), back: st.leg === "back" };
      });
      out.push({ path: p.path, color: c.color, town: k.town, trucks });
    }
    return out;
  }

  /** 留守の間の便があれば、経営の画面の便を開いて見せる（配達の草案 22.1 の 46） */
  private checkAway() {
    const m = this.market;
    if (!m?.away) return;
    this.companyPanel.away = m.away;
    m.away = null;
    this.openCompany("freight");
  }

  /** 経済の場を作る: 配達の範囲の丁目（D0 の範囲。配達の草案 18 章） */
  private buildMarket(list: AddressPoint[], a: { x: number; z: number }, b: { x: number; z: number }) {
    const book = this.addresses;
    if (!book) return;
    const center = book.byName.get(this.view.world.delivery?.home ?? "") ?? { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const zoneOf = this.view.world.delivery?.areas.areaOf;
    const arena = new Arena(list, { x0: a.x, z0: a.z, x1: b.x, z1: b.z }, center, (x, z) => book.at(x, z), this.roads.seed, undefined, zoneOf ? (p) => zoneOf(p) : undefined);
    this.market = new Market(arena, this.roads.seed, this.worldToday(), this.economySaved, this.nowMs());
    this.checkClosed();
    this.checkAway();
    // 配達用のバン・軽トラの半分ほどを、その丁目の持ち主の業者の色にする（その車はときどき止まって荷を届ける）。
    // 自転車の配達員は、持ち主の業者（自分の業者も）の色の上着で走る（配達の草案 28 章）
    this.traffic.paint = (x, z, type, u) => {
      const at = book.at(x, z);
      const o = at ? this.market?.ownerOf(at.name) : null;
      if (type === "courier") return o?.color ?? null;
      if ((type !== "van" && type !== "keiTruck") || u > 0.6) return null;
      return o && o.kind !== "player" ? o.color : null;
    };
    // 配達員の数（1km あたり）: 業者の持つ丁目は多め、持ち主の無い丁目は少し【初期値】
    this.traffic.couriers = (x, z) => {
      if (!this.inDeliveryArea(x, z)) return 0;
      const at = book.at(x, z);
      return at && this.market?.ownerOf(at.name) ? 1.6 : 0.6;
    };
  }

  /** いる所の住所と、その丁目の持ち主 */
  /** 今いる丁目・持ち主の業者・進む向き（北から時計回りの度。x が東、z が南）（配達の草案 27 章） */
  private whereNow(pose: { x: number; z: number; dx: number; dz: number } | null): { address: string | null; owner: string | null; heading: number } {
    if (!pose) return { address: null, owner: null, heading: 0 };
    const at = this.addresses?.at(pose.x, pose.z);
    const heading = ((Math.atan2(pose.dx, -pose.dz) * 180) / Math.PI + 360) % 360;
    const no = at ? banchiAt(this.banchi?.[at.name], pose.x, pose.z) : null;
    return { address: at ? (no ? `${at.name}${no}番地` : at.name) : null, owner: (this.feat.turf && at && this.market?.ownerOf(at.name)?.name) || null, heading };
  }

  /** 縄張りの画像（持ち主が変わった時だけ塗り直す） */
  private areaImg: { canvas: HTMLCanvasElement; key: string } | null = null;
  /**
   * 地図の霧（開放の草案 8 章）: 開いた地区の外に掛ける。返すのは開いた地区の升を塗った絵（塗った所が晴れる）。
   * 配達だけ。冒険・サイクリング・?unlock=all と、全部の地区が開いた時は null
   */
  private fogLayer() {
    const m = this.market;
    if (!m || this.mode !== "delivery" || this.unlockAll || this.adventure?.active || this.areas.size >= this.areaRules.areas.length) return null;
    const key = [...this.areas].join();
    const r = m.arena.raster;
    let img = this.fogImg;
    if (!img || img.key !== key) {
      const canvas = img?.canvas ?? document.createElement("canvas");
      canvas.width = r.nx;
      canvas.height = r.nz;
      const ctx = canvas.getContext("2d")!;
      const data = ctx.createImageData(r.nx, r.nz);
      const open = new Uint8Array(r.idx.length);
      for (let i = 0; i < r.idx.length; i++) {
        const a = this.areaAt(r.x0 + ((i % r.nx) + 0.5) * r.cell, r.z0 + (Math.floor(i / r.nx) + 0.5) * r.cell);
        if (a && this.areas.has(a)) open[i] = 1;
      }
      // 地区の縁の道が霧に半分掛からないよう、FOG_GROW (m) だけ外へ広げて晴らす
      const k = Math.ceil(FOG_GROW / r.cell);
      for (let i = 0; i < open.length; i++) {
        if (!open[i]) continue;
        const ci = i % r.nx;
        const cj = Math.floor(i / r.nx);
        for (let dj = -k; dj <= k; dj++)
          for (let di = -k; di <= k; di++) {
            const x = ci + di;
            const y = cj + dj;
            if (x >= 0 && y >= 0 && x < r.nx && y < r.nz) data.data[(y * r.nx + x) * 4 + 3] = 255;
          }
      }
      ctx.putImageData(data, 0, 0);
      img = this.fogImg = { canvas, key };
    }
    return { open: img.canvas, x0: r.x0, z0: r.z0, x1: r.x0 + r.nx * r.cell, z1: r.z0 + r.nz * r.cell, soft: FOG_SOFT };
  }
  private fogImg: { canvas: HTMLCanvasElement; key: string } | null = null;

  /**
   * 地図で見られる範囲（開放の草案 8 章）: 開いた地区の升を囲む四角に、周り MAP_BOUNDS_MARGIN を足した所。
   * 地区が開くたびに広がる。霧の無い時と、全部の地区が開いた時は制限なし
   */
  private mapBounds(): { x0: number; z0: number; x1: number; z1: number } | null {
    const m = this.market;
    if (!m || !this.fogLayer() || this.areas.size >= this.areaRules.areas.length) return null;
    const key = [...this.areas].join();
    if (this.boundsCache?.key === key) return this.boundsCache.rect;
    const r = m.arena.raster;
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < r.idx.length; i++) {
      const cx = r.x0 + ((i % r.nx) + 0.5) * r.cell;
      const cz = r.z0 + (Math.floor(i / r.nx) + 0.5) * r.cell;
      const a = this.areaAt(cx, cz);
      if (!a || !this.areas.has(a)) continue;
      x0 = Math.min(x0, cx - r.cell / 2);
      z0 = Math.min(z0, cz - r.cell / 2);
      x1 = Math.max(x1, cx + r.cell / 2);
      z1 = Math.max(z1, cz + r.cell / 2);
    }
    const rect = x0 > x1 ? null : { x0: x0 - MAP_BOUNDS_MARGIN, z0: z0 - MAP_BOUNDS_MARGIN, x1: x1 + MAP_BOUNDS_MARGIN, z1: z1 + MAP_BOUNDS_MARGIN };
    this.boundsCache = { key, rect };
    return rect;
  }
  private boundsCache: { key: string; rect: { x0: number; z0: number; x1: number; z1: number } | null } | null = null;
  /** まだ開いていない地区を塗る画像（経済の場の升を使う。配達の草案 36.7） */
  private areaLayer() {
    const m = this.market;
    if (!m || this.areas.size >= this.areaRules.areas.length || this.mode !== "delivery") return null;
    const can = new Set(openableAreas(this.areas, this.delivered, this.areaRules).map((a) => a.id));
    const key = `${[...this.areas].join()}|${[...can].join()}`;
    const r = m.arena.raster;
    let img = this.areaImg;
    if (!img || img.key !== key) {
      const canvas = img?.canvas ?? document.createElement("canvas");
      canvas.width = r.nx;
      canvas.height = r.nz;
      const ctx = canvas.getContext("2d")!;
      const data = ctx.createImageData(r.nx, r.nz);
      // 升の中ほどの地区を、通れない所の判定（areaGateFn）と同じ住所の引き方で決める（前は商圏の丁目の名前から決めていて、
      // 碁盤でない番地の町（岬町など）が塗られなかった）
      for (let i = 0; i < r.idx.length; i++) {
        const a = this.areaAt(r.x0 + ((i % r.nx) + 0.5) * r.cell, r.z0 + (Math.floor(i / r.nx) + 0.5) * r.cell);
        if (!a || this.areas.has(a)) continue;
        data.data.set(can.has(a) ? [255, 205, 70, 255] : [34, 38, 46, 255], i * 4);
      }
      ctx.putImageData(data, 0, 0);
      img = this.areaImg = { canvas, key };
    }
    return { image: img.canvas, x0: r.x0, z0: r.z0, x1: r.x0 + r.nx * r.cell, z1: r.z0 + r.nz * r.cell };
  }

  private territoryLayer() {
    const m = this.market;
    if (!m) return null;
    const r = m.arena.raster;
    let img = this.territoryImg;
    if (!img || img.version !== m.version) {
      const canvas = img?.canvas ?? document.createElement("canvas");
      canvas.width = r.nx;
      canvas.height = r.nz;
      const ctx = canvas.getContext("2d")!;
      const data = ctx.createImageData(r.nx, r.nz);
      const rgb = m.now.entities.map((e) => [parseInt(e.color.slice(1, 3), 16), parseInt(e.color.slice(3, 5), 16), parseInt(e.color.slice(5, 7), 16)]);
      // 自分（所属・経営の業者、無ければ個人）の商圏は濃く塗って白で縁取り、ほかの業者は少し薄くする（自分の商圏が埋もれないように）
      const me = m.now.entities.findIndex((e) => e.id === mineId(m.state));
      // 接戦の丁目は、持ち主と 2 番手の色の斜めの縞（経営と縄張り争いの草案 4.2）
      const close = closeMask(m.now);
      const ownerAt = (i: number) => (r.idx[i] >= 0 ? m.now.owner[r.idx[i]] : -1);
      for (let i = 0; i < r.idx.length; i++) {
        const c = r.idx[i];
        const own = c >= 0 ? m.now.owner[c] : -1;
        if (own < 0) continue;
        let o = own;
        if (close[c] && (((i % r.nx) + Math.floor(i / r.nx)) & 3) < 2) o = m.now.runner[c];
        const [cr, cg, cb] = rgb[o];
        if (own === me && me >= 0) {
          // 自分の商圏の縁（上下左右 2 マスの内に自分の物でない所がある）。白で太めに
          const x = i % r.nx;
          const z = Math.floor(i / r.nx);
          let edge = false;
          for (let k = 1; k <= 2 && !edge; k++)
            edge = x - k < 0 || x + k >= r.nx || z - k < 0 || z + k >= r.nz || ownerAt(i - k) !== me || ownerAt(i + k) !== me || ownerAt(i - k * r.nx) !== me || ownerAt(i + k * r.nx) !== me;
          data.data.set(edge ? [255, 255, 255, 255] : [cr, cg, cb, 215], i * 4);
        } else {
          // 引いた縮尺だけで塗る（2026-12-04）ので、ほかの業者も自分の色のまま、少し薄く（前は灰に寄せて 70）
          data.data.set([cr, cg, cb, 140], i * 4);
        }
      }
      ctx.putImageData(data, 0, 0);
      img = this.territoryImg = { canvas, version: m.version };
    }
    // 寄った縮尺の薄い塗りと境の線（turf-near.ts）。地図が寄った時に初めて作る
    const near = () => (img.near ??= buildNearTurf(r, m.now.owner, m.now.entities.map((e) => e.color), m.now.entities.findIndex((e) => e.id === mineId(m.state))));
    return { image: img.canvas, near, x0: r.x0, z0: r.z0, x1: r.x0 + r.nx * r.cell, z1: r.z0 + r.nz * r.cell };
  }

  /** 経営していた業者が廃業していたら、個人に戻して知らせる（配達の草案 21.1 の 37） */
  private checkClosed() {
    const m = this.market;
    const c = m?.closed;
    if (!m || !c) return;
    m.closed = null;
    this.wallet = windUp(m.state, c, c.closed ?? m.state.day, c.reason);
    this.companyPanel.closedNote = L(`${c.name}は廃業した（${c.reason ?? "—"}）。所持金 ${this.wallet.toLocaleString("ja-JP")} 円`, `${nm(c.name)} closed (${c.reason ? closeReasonEn(c.reason) : "—"}). Money ${yen(this.wallet)}`);
    m.touch(this.worldToday());
    void this.save();
    this.openCompany();
  }

  /** 経営の画面を開く（配達の草案 21 章） */
  openCompany(tab?: CompanyTab) {
    const m = this.market;
    if (!m) {
      this.deliveryPanel.showOutside(this.view.world.delivery?.text ?? "");
      return;
    }
    m.update(this.worldToday(), this.nowMs());
    this.companyPanel.open(() => {
      const mk = this.market;
      if (!mk) return null;
      const p = this.ride?.road ? this.ride.pose() : this.anchor;
      const at = this.inDeliveryArea(p.x, p.z) ? this.addresses?.at(p.x, p.z) : null;
      const own = mk.own();
      return {
        market: mk,
        today: this.worldToday(),
        money: this.wallet,
        delivered: this.delivered,
        here: at && mk.arena.index.has(at.name) ? at.name : null,
        now: this.nowMs(),
        dests: own?.depots[0] ? this.destsFor(own.depots[0]) : null,
        lines: this.feat.lines,
      };
    }, tab);
  }

  /** 順位の画面を開く */
  openRanking() {
    const m = this.market;
    if (!m) {
      this.deliveryPanel.showOutside(this.view.world.delivery?.text ?? "");
      return;
    }
    m.update(this.worldToday());
    const info = new Map(m.state.companies.filter((c) => c.closed === null).map((c) => [c.id, { policy: c.policy, depots: c.depots.length, temper: c.player ? undefined : TEMPER_LABELS[temperOf(c)], focus: c.player ? undefined : FOCUS_LABELS[focusOf(c)], price: priceLabel(c) }]));
    this.rankingPanel.open({
      entities: m.now.entities,
      yesterday: m.yesterday.entities,
      solos: soloRiders(m.state.seed, m.now.day, new Set((m.own()?.crew ?? []).map((x) => x.id))),
      seed: m.state.seed,
      scouts: this.scoutView(),
      info,
      company: m.state.player.company,
      owns: !!m.own(),
      weekday: `${worldDay(Date.now() + this.clockOffset).weekday}曜`,
      changed: m.changedSinceYesterday(),
      rival: rivalLine(m.arena, m.now, mineId(m.state)),
      news: newsLines(m.state, this.worldToday(), 40),
      lines: this.feat.lines,
      join: this.feat.join,
    });
  }

  /** 順位表のスカウト: 経営している時、並んでいる個人配達員ごとの来た日の数・日給・できない理由 */
  private scoutView() {
    const m = this.market;
    const c = m?.own();
    if (!m || !c) return undefined;
    const out = new Map<string, { days: number; wage: number; why: string | null }>();
    for (const e of soloRiders(m.state.seed, m.now.day)) {
      const o = scoutOffer(m.state.seed, e.name, this.worldToday());
      if (!o) continue;
      out.set(e.id, { days: soloRecordOf(m.state.seed, e.name, this.worldToday())?.days ?? 0, wage: o.wage, why: scoutCheck(c, o) });
    }
    return out;
  }

  /** 配達の画面を開く: 受けている配達があればその様子、無ければ新しい注文 */
  openDelivery() {
    const ride = this.ride;
    if (this.deliveries.length && ride) {
      this.deliveryPanel.showActive(
        this.deliveries.map((d) => ({ o: d.order, picked: d.phase === "dropoff", remaining: d.remaining(ride.time) })),
        !this.full,
      );
      return;
    }
    // 持っている注文が無ければ、配達アプリを開く（範囲の外ならそう出す）
    const p = this.ride?.road ? this.ride.pose() : this.anchor;
    if (!this.inDeliveryArea(p.x, p.z) || !this.areaAt(p.x, p.z)) this.deliveryPanel.showOutside(this.view.world.delivery?.text ?? "");
    else this.phone.setOpen(true, false);
  }

  /** 装備の画面（配達の草案 22.6 の 49） */
  openGear() {
    const k = this.driving;
    if (k) {
      const c = this.carNow(k);
      const mods = this.modsNow(k);
      const shop = this.mode === "delivery" && !this.shopOut && !!this.ride?.road;
      this.deliveryPanel.showCarGear({
        name: VEHICLES[k].label,
        car: { kind: k, color: this.carColor(k), fuel: c.fuel / TANK[k], liters: c.fuel, tire: c.tire, oil: c.oil, brake: c.brake },
        carry: this.carry(),
        rangeKm: c.fuel * KM_PER_L[k],
        winter: mods.winter,
        shelf: mods.shelf,
        money: Math.round(this.money),
        shop,
        note: this.gearNote,
      });
      return;
    }
    const car = this.market?.own() || !this.feat.company ? null : { has: this.ownCar, driving: this.ownDrive, price: USED_KEI.price, carry: USED_KEI.carry, note: this.gearNote };
    const shop = this.mode === "delivery" && this.feat.shops && !this.driving && !this.shopOut && !!this.ride?.road;
    this.deliveryPanel.showGear({ gear: GEAR_LABELS[this.gear], carry: this.carry(), money: Math.round(this.money), bike: { ...this.care, carrier: this.gear === "carrier" }, shop, car });
  }

  /** いちばん近い自転車店（1km 以内）へ向かう。着いて止まると札が出て、修理とリアキャリアを頼める */
  private goBikeShop() {
    const ride = this.ride;
    if (!ride?.road || this.watching || this.restAction || this.shopOut || this.driving) return;
    const p = ride.pose();
    const d = (s: RestStop) => Math.hypot(s.roadX - p.x, s.roadZ - p.z);
    const st = this.restsForMap()
      .filter((s) => s.kind === "bike" && this.roads.net.roads.has(s.road))
      .sort((a, b) => d(a) - d(b))[0];
    if (!st) {
      this.hud.flash(L("1km 以内に自転車店が無い", "No bike shop within 1 km"), "hit");
      return;
    }
    this.goToRest(st, true);
  }
  private gearNote = "";

  private inDeliveryArea(x: number, z: number): boolean {
    const a = this.deliveryArea;
    return !!a && x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1;
  }

  private acceptOrder() {
    const ride = this.ride;
    if (!this.offer || !ride || this.full) return;
    // 持っている注文があれば、それを先に回る分の見込みを期限に足す（配達の草案 36.8 の 81）
    const extra = heldExtra(ride.pose(), this.deliveries, this.walkS());
    if (extra > 0) this.offer = { ...this.offer, limit: this.offer.limit + extra };
    const d = new Delivery(this.offer, ride.time, ride.odometer);
    this.deliveries.push(d);
    const o = this.offer;
    this.sound.play("order");
    this.offer = null;
    this.deliveryPanel.hide();
    // 最初の注文は従来どおりに案内。追加注文の伝票では現在の案内は変えない。
    const first = this.deliveries.length === 1;
    const usesGuide = first && !this.wpNow;
    if (first) { this.goalLandmark = null; this.guideTo(d.target); }
    let mapRoute: number[] | undefined;
    if (this.view.world.id === "island") {
      if (usesGuide) mapRoute = ride.orderPreviewLine();
      else mapRoute = ride.orderPreviewLine(this.spotOf(d.target) ?? d.target);
    }
    this.hud.cutIn("受注！", {
      from: o.pickedAtStart ? L("その場で受け取り", "Pick up here") : placeName(o.pickup.name),
      to: placeName(o.dropoff.name),
      reward: yen(o.reward),
      mapRoute,
      ...(extra > 0 && { extraTime: L("期限 +" + Math.round(extra / 60) + " 分", "Time +" + Math.round(extra / 60) + " min") }),
    });
    if (!first) this.deliveryNote = { text: L(this.deliveries.length + " 件目を受けた", "Order " + this.deliveries.length + " accepted"), until: performance.now() + 4000 };
  }

  /** 案内が「経路を自動で引く」なら、その丁目へ経路を引く。そうでなければ行き先を消す */
  private guideTo(p: Place) {
    const ride = this.ride;
    if (!ride) return;
    // 足した行き先を回っている間は、注文の案内で行き先を変えない（回り終えたら updateWaypoints が戻す）
    if (this.wpNow) return;
    // 注文を受けたら、いつも行き先へ経路を引いて漕ぎ出す（ユーザーの指定 2026-11-26。配達の草案 30 章）
    // 丁目は、道の脇がその丁目になる所へ引く（店・家・人は止まる所そのもの）
    const spot = this.spotOf(p);
    // 受け取り・届け先は円に入れば済むので止めない（空いた所を押して向かう途中で注文を受けた時も）
    this.restGoal = null;
    this.stopAtGoal = false;
    ride.setGoal(spot?.x ?? p.x, spot?.z ?? p.z);
    if (this.manual.pace === 0) this.setPace(2);
  }

  /** 行き先の止まる所（道の上の点）。丁目は道の脇がその丁目になる所、店・家・人は止まる所そのもの */
  private spotOf(p: Place): RoadSpot | null {
    const book = this.addresses;
    // 車は自転車道の上に止まれない（配達の草案 36.13）
    const car = !!this.driving;
    const roads = car ? [...this.roads.net.roads.values()].filter((r) => r.kind !== "cycleway") : this.roads.net.roads.values();
    if (!p.kind || p.kind === "chome") return book ? ((car ? this.carSpots : this.spots)?.get(p.name) ?? chomeSpot(roads, (x, z) => book.at(x, z), p)) : null;
    return roadSpot(roads, p.x, p.z, car ? 30 : 12);
  }

  /**
   * 行き先の受け渡しの円と光の柱（配達の草案 26 章）。円は止まる所の、建物の側の道の端。柱は建物（丁目なら道の脇の丁目の側）。
   * 止まる所の道路が読み込まれていなければ null（次に呼ばれた時に作り直す）
   */
  private zoneOf(p: Place) {
    const cache = this.driving ? this.carZones : this.zones;
    const got = cache.get(p);
    if (got) return got;
    const spot = this.spotOf(p);
    const road = spot && this.roads.net.roads.get(spot.road);
    if (!spot || !road) return null;
    const sm = sampleRoad(road, spot.s);
    const hw = road.width / 2;
    const nx = -sm.dz;
    const nz = sm.dx;
    let bx = p.bx;
    let bz = p.bz;
    if (bx === undefined || bz === undefined) {
      // 丁目: 道の左右のうち、その丁目になる側へ
      const book = this.addresses;
      let side = (p.x - sm.x) * nx + (p.z - sm.z) * nz >= 0 ? 1 : -1;
      for (const k of [1, -1]) if (book?.at(sm.x + nx * k * (hw + 8), sm.z + nz * k * (hw + 8))?.name === p.name) side = k;
      bx = sm.x + nx * side * (hw + 12);
      bz = sm.z + nz * side * (hw + 12);
    }
    const zone = handoffZone({ x: sm.x, z: sm.z, dx: sm.dx, dz: sm.dz, width: road.width }, { x: bx, z: bz });
    const z = { zone, y: sm.y, road: road.id, px: bx, pz: bz, py: this.view.heights.height(bx, bz) };
    cache.set(p, z);
    return z;
  }

  /** 受け渡しの円に入ったら受け取り・受け渡しをする（配達の草案 26 章）。円が作れない行き先は、今までどおり止まった所で */
  private checkDelivery() {
    const ride = this.ride;
    if (!ride?.road || !this.deliveries.length || !this.addresses || this.paused) return;
    const pose = ride.pose();
    // 経路が引けないまま 15 秒（世界）走ったら、U ターンして引き直し、それでも引けなければ止まる（行き先へ行けないのに、まっすぐ走り続けて町の外へ出ないように。配達の草案 36.13）
    // 経路がまた引けたら、止める前のペースで走り出す（道路の読み込みの途中などで、しばらく引けないだけのことがある）
    // 1 回目は U ターンして引き直す（行き止まりの脇道に入ると、今の向きの先には経路が無い）。2 回目は止める
    if (this.delivery && ride.goal && !ride.plan && ride.speed > 0.5) {
      this.noPlanSince ??= ride.time;
      if (ride.time - this.noPlanSince > 15) {
        this.noPlanSince = null;
        if (!this.noPlanTurned) {
          this.noPlanTurned = true;
          ride.uTurn();
        } else {
          this.noPlanPace = this.manual.pace;
          this.setPace(0);
          this.hud.flash("行き先への経路が見つからない（地図で行き先を選ぶ）", "hit");
        }
      }
    } else this.noPlanSince = null;
    if (ride.plan) {
      this.noPlanTurned = false;
      if (this.noPlanPace !== null && this.manual.pace === 0) this.setPace(this.noPlanPace);
      this.noPlanPace = null;
    }
    // 経路の終わりに着いたのに、円で受け渡しができずに行き過ぎた時は、向かっている行き先へ引き直す（引き直さないと行き先なしで走り続けた。
    // 自分の車は 36.6、自転車も 2 件持った時に町の外まで走り続けていた。36.12）
    const head = this.delivery;
    if (head && !ride.goal && ride.goalReached) {
      const z = this.zoneOf(head.target);
      if (z && Math.hypot(pose.x - z.zone.x, pose.z - z.zone.z) > this.carReach(z) + 25) this.guideTo(head.target);
    }
    // 持っている注文のどれでも、その行き先の円の中なら受け取り・受け渡しをする
    for (const d of [...this.deliveries]) {
      const z = this.zoneOf(d.target);
      // 自分の車は円の中で止まってから、降りて歩いて渡す（配達の草案 33 章）
      const stopped = !this.driving || ride.speed < 0.5;
      const inside = z ? (this.driving ? Math.hypot(pose.x - z.zone.x, pose.z - z.zone.z) <= this.carReach(z) : inZone(z.zone, pose)) : false;
      const walk = this.walkS(d.target);
      // 車は人が実際に歩いて行き来する（その間は止まっている）。歩いて待った分は、駐めて歩く時間から引く
      const errand = z && this.driving && inside && stopped ? this.errandOf(z, pose) : null;
      const charge = walk === undefined || !errand ? walk : Math.max(0, walk - Math.round(errand.ms / 1000));
      const r = z ? (inside && stopped ? d.handoff(ride.time, ride.odometer, charge) : null) : d.update(this.addresses, pose, ride.speed, ride.time, ride.odometer);
      if (!r) continue;
      if (errand) this.carErrand = { ...errand, out: r !== "picked" };
      // 車は駐めて歩いた分の時間を、受け取った・渡したの知らせに添える（人の多い地区では長い）
      const parked = walk === undefined ? "" : L(`　駐めて歩いた +${walk} 秒`, `  parked, walked +${walk} s`);
      // 荷が柱と自転車の間を飛ぶ動きは自転車だけ。車は人が荷を抱えて歩く（2026-12-03 のユーザーの指定）
      if (z && !this.driving)
        this.view.handoff.play(r === "picked" ? "pickup" : "dropoff", { x: z.px, y: z.py, z: z.pz }, { x: z.zone.x, y: z.y, z: z.zone.z }, () => this.ride?.pose() ?? pose);
      if (this.steeredToZone) {
        ride.laneShift = 0;
        this.steeredToZone = false;
      }
      if (r === "picked") {
        // 店の人の言葉（その店から届けた件数で変わる。配達の草案 38.2）
        const shop = d.order.pickup;
        if (shop.kind === "shop" && shop.id) {
          const seed = this.placeSeed(shop);
          this.say(talkLine({ scene: "pickup", seed, dest: d.order.dropoff.name, count: this.regulars[shop.id] ?? 0, regularAt: REGULAR_AFTER, regularStep: this.driving ? 1 : REGULAR_BIKE_STEP }), seed);
        }
        this.deliveryNote = { text: "受け取った", until: performance.now() + 4000 };
        this.hud.flash(`${tr("受け取った")}${parked}`, "ok");
        this.sound.play("pickup");
        if (d === this.delivery) this.guideTo(d.target);
        continue;
      }
      this.hud.flash(`${tr("渡した")}${parked}`, "ok");
      this.finishDelivery(d, r);
    }
  }

  /**
   * 自分の車の前の車・配達員との間（配達の草案 33 章）: 同じ車線の前 40m の相手との隙間が、
   * 2.5m ＋ 今の速さで 1 秒走る距離 ＋ 相手より速い分を 2.5m/s² で落とすのに要る距離 より短ければ掛ける
   */
  private carAheadBrake(): boolean {
    const ride = this.ride;
    if (!ride?.road || ride.speed < 0.5 || this.watching) return false;
    const p = ride.pose();
    // 自転車も、通り道の前の遅い車・止まっている車には止まる（後ろから当たって体力を減らしていた。配達の草案 36.12）
    const me = this.driving ? CAR_SPEC[this.driving] : BIKE_BOX;
    for (const v of this.traffic.vehicles) {
      const rx = v.x - p.x;
      const rz = v.z - p.z;
      const lon = rx * p.dx + rz * p.dz;
      if (lon <= 0 || lon > 40 || Math.abs(v.y - p.y) > 3) continue;
      const lat = -rx * p.dz + rz * p.dx;
      // 自転車どうし（自分が自転車・相手が配達員）は、箱が重なる幅だけを見る。0.3m の余りを足すと、幅 5.6〜6.8m の道で
      // 0.6〜0.9m 横にいて当たらない配達員の後ろで止まっていた（配達の草案 41 章）
      const bikes = !this.driving && v.type === "courier";
      if (Math.abs(lat) > (v.width + me.width) / 2 + (bikes ? 0 : 0.3)) continue;
      const along = Math.max(0, v.speed * (v.dx * p.dx + v.dz * p.dz));
      // 自分より速く離れていく相手には掛けない（前を横切って抜いていく配達員・走り出した車の後ろで、止まりかけるまで掛けていた。配達の草案 41 章）
      if (along >= ride.speed) continue;
      const gap = lon - (v.length + me.length) / 2;
      const closing = Math.max(0, ride.speed - along);
      if (gap < 2.5 + ride.speed * 1.0 + (closing * closing) / 5) return true;
    }
    return false;
  }

  /** 自分の車で、向かっている受け渡しの円の中で止まるためのブレーキ（円の中心まで 2.5m/s² で止まれる速さを超えたら・円の中では止まるまで） */
  private zoneBrake(): boolean {
    const ride = this.ride;
    if (!this.driving || !ride?.road || !this.deliveries.length) return false;
    // 持っている注文のどれかの円（向かっている注文でなくても止まる。配達の草案 36.8 の 81）
    const p = ride.pose();
    return this.deliveries.some((d) => this.zoneBrakeFor(d.target, p));
  }

  /**
   * 自分の車で受け渡しができる、円の中心からの距離 (m): 円の半径＋車の分＋道幅の半分。
   * 円は建物の側の道の端にあるので、幅の広い道の反対側の車線を走ると届かず、同じ区画を回り続けていた（北8条通。配達の草案 36.13）
   */
  private carReach(z: { zone: HandoffZone; road: string }): number {
    return z.zone.r + CAR_REACH + (this.roads.net.roads.get(z.road)?.width ?? 0) / 2;
  }

  private zoneBrakeFor(target: Place, p: { x: number; z: number; dx: number; dz: number }): boolean {
    const ride = this.ride!;
    const z = this.zoneOf(target);
    if (!z) return false;
    const reach = this.carReach(z);
    // 円の中では、接続点を曲がっている途中でも止まる（交差点の脇の円を、曲がりながら通り過ぎて、同じ区画を回り続けていた。配達の草案 36.13）
    if (Math.hypot(p.x - z.zone.x, p.z - z.zone.z) <= reach) return ride.speed > 0.3;
    // 円の手前で速さを落とすのは、曲がっていない時だけ
    if (ride.turn) return false;
    // 円の手前の同じ向きの道の上（道路の区切りが違っても、横のずれが円の半径＋車の分の内なら）
    const ahead = (z.zone.x - p.x) * p.dx + (z.zone.z - p.z) * p.dz;
    const side = Math.abs((z.zone.x - p.x) * -p.dz + (z.zone.z - p.z) * p.dx);
    if (ahead < 0 || ahead > 80 || side > reach) return false;
    // 円の中心まで 2.5m/s² で止まれる速さより速い時だけ掛ける（手前で止まってまた走り出さないように）
    return ride.speed > Math.sqrt(2 * 2.5 * ahead) + 0.3;
  }

  /** 経路を自動で引く案内の時は、受け渡しの円の手前 40m から、円のある側へ左右位置を寄せる */
  private steerToZone() {
    const ride = this.ride;
    const d = this.delivery;
    const road = ride?.road;
    this.zoneHold = false;
    if (!ride || !road || !d || this.watching) return;
    const z = this.zoneOf(d.target);
    if (!z || ride.pos.road !== z.road || ride.turn) return;
    const pose = ride.pose();
    const fx = pose.dx;
    const fz = pose.dz;
    const ahead = (z.zone.x - pose.x) * fx + (z.zone.z - pose.z) * fz;
    if (ahead < -z.zone.r || ahead > 40) return;
    // 道の中心から見た円の左右位置（右が正）を、左右位置の目標にする
    const c = sampleRoad(road, ride.pos.s);
    const lat = (z.zone.x - c.x) * -fz + (z.zone.z - c.z) * fx;
    // 車は対向車線へ出ない。円が向かいの側なら自分の車線のまま止まり、人が道を渡って歩く（2026-12-03 のユーザーの指定）
    if (this.driving && lat > 0) {
      if (this.steeredToZone) ride.laneShift = 0;
      this.steeredToZone = false;
      return;
    }
    // 円が対向車線の側にあって、向かいから車・配達員が来ている間は寄らずに自分の車線で待つ。
    // 寄ると、相手は自転車の手前で止まり、自転車も相手の手前で止まって、互いに待ったまま動かなくなっていた
    if (lat > 0 && this.oncomingBefore(pose, road.width, ahead + 15)) {
      if (this.steeredToZone) ride.laneShift = 0;
      // 円の近くまで来ていたら止まって待つ（通り過ぎると回り直しになる）。待つのは 8 秒まで
      if (ahead < 12) {
        const now = performance.now();
        if (this.zoneWaitSince === null) this.zoneWaitSince = now;
        this.zoneHold = now - this.zoneWaitSince < 8000;
      }
      return;
    }
    this.zoneWaitSince = null;
    ride.laneShift = lat + road.width / 4;
    this.steeredToZone = true;
  }

  /**
   * 車から建物まで歩く道筋と長さ（2026-12-03）: 車の建物の側の脇から、光の柱の立つ建物の手前 0.8m へまっすぐ歩く
   * （前は道の端から 4m 先で止めていて、建物の方へ向かっていなかった）。
   * 速めに歩いて 1.8m/s、建物で 2.5 秒。長くても 10 秒（遠ければ小走り。2026-12-03 のユーザーの指定）
   */
  private errandOf(z: { zone: HandoffZone; y: number; road: string; px: number; pz: number }, pose: { x: number; y: number; z: number; dx: number; dz: number }) {
    const road = this.roads.net.roads.get(z.road);
    const car = this.driving ? CAR_SPEC[this.driving] : null;
    if (!road || !car) return null;
    // 道の中心から円へ向かう横の向き（建物の側）
    const rx = -pose.dz;
    const rz = pose.dx;
    const side = (z.zone.x - pose.x) * rx + (z.zone.z - pose.z) * rz >= 0 ? 1 : -1;
    const from = { x: pose.x + rx * side * (car.width / 2 + 0.4), y: pose.y, z: pose.z + rz * side * (car.width / 2 + 0.4) };
    const far = Math.hypot(z.px - from.x, z.pz - from.z);
    const k = far > 1.6 ? (far - 0.8) / far : 0.5;
    const door = { x: from.x + (z.px - from.x) * k, z: from.z + (z.pz - from.z) * k };
    const dist = Math.hypot(door.x - from.x, door.z - from.z);
    const speed = Math.max(1.8, (2 * dist) / 7.5);
    const ms = ((2 * dist) / speed + 2.5) * 1000;
    return { t0: performance.now(), ms, from, door, speed };
  }

  /**
   * 自分の車が接続点へ入った時（2026-12-03）: 赤信号で入り、近くにパトカーがいれば、その場で反則金を払う。
   * 自動運転は信号で止まらないので、止まるのは遊ぶ人が「止まる」を押した時だけ
   */
  private passedJunction = (j: { id: string; x: number; z: number }, dx: number, dz: number) => {
    const signs = this.view.realSigns;
    if (!this.driving || !signs || this.watching) return;
    const t = Date.now() / 1000;
    const now = signs.carLightFacing(j.x, j.z, dx, dz, t, 35);
    if (!ranRed(now, signs.carLightFacing(j.x, j.z, dx, dz, t - POLICE.graceS, 35))) return;
    const at = performance.now();
    if (at - this.finedAt < POLICE.cooldownS * 1000 || !policeSees(j.id, this.policeSpots(), (r) => this.roads.net.junctionsOn(r))) return;
    this.finedAt = at;
    const fee = Math.min(POLICE.fine, this.money);
    this.money = this.money - fee;
    this.hud.flash(L(`信号無視をパトカーに見られた（反則金 ${fee} 円）`, `Ran a red light in front of the police (fine ${yen(fee)})`), "hit");
  };

  /** パトカーを見つけて、自動運転が信号を守っているか（知らせを一度だけ出す） */
  private policeWatch = false;

  /**
   * 自動運転の車は、パトカーが近く（POLICE.spotM の中）にいる間、赤信号の交差点の口の手前で止まる（2026-12-03 のユーザーの指定）。
   * 黄は 3m/s² で口の手前に止まれる時だけ止まる。いない時は今までどおり信号で止まらない
   */
  private signalBrake(): boolean {
    const ride = this.ride;
    const signs = this.view.realSigns;
    if (!this.driving || !ride?.road || ride.turn || !signs || this.watching || this.mode !== "delivery") return false;
    const p = ride.pose();
    const spot = POLICE.spotM * POLICE.spotM;
    const near = this.traffic.vehicles.some((v) => v.type === "police" && (v.x - p.x) ** 2 + (v.z - p.z) ** 2 <= spot);
    if (near !== this.policeWatch) {
      this.policeWatch = near;
      if (near) this.hud.flash(L("パトカーが近い　信号を守って走る", "Patrol car nearby: obeying signals"), "ok");
    }
    const u = ride.upcoming;
    if (!near || !u) return false;
    const road = ride.road;
    const inArm = junctionShape(this.roads.net, u.junction).arms.find((a) => a.arm.road === road.id && a.arm.dir === -ride.pos.dir && Math.abs(a.arm.s - u.s) < 0.5);
    const mouth = inArm ? inArm.mouthS : u.s - ride.pos.dir * 6;
    const car = CAR_SPEC[this.driving];
    const dist = (mouth - ride.pos.s) * ride.pos.dir - car.length / 2;
    if (dist < -0.5 || dist > 80) return false;
    const light = signs.carLightFacing(u.junction.x, u.junction.z, p.dx, p.dz, Date.now() / 1000, 35);
    if (light === null || light === CAR.green) return false;
    if (light === CAR.yellow && dist < (ride.speed * ride.speed) / 6) return false;
    // 口まで 2.5m/s² で止まれる速さを超えたら掛け、口の近くでは止まるまで掛ける
    // 止まった後は、青になるまで止めたまま（離すと口へ這い寄って、掛けては離すを繰り返していた）
    return dist < 3 || ride.speed < 0.5 || ride.speed > Math.sqrt(2 * 2.5 * Math.max(0, dist - 1)) + 0.3;
  }

  /** 巡回しているパトカーの道路の上の位置（曲がっている途中は出る先の道路） */
  private policeSpots() {
    return this.traffic.vehicles.filter((v) => v.type === "police").map((v) => (v.turn ? { road: v.turn.to.road, s: v.turn.to.s } : { road: v.pos.road, s: v.pos.s }));
  }

  /** 人が車から歩いて受け渡している間（車を止めておく）。終われば消す */
  private errandOn(): boolean {
    if (this.carErrand && (!this.driving || performance.now() - this.carErrand.t0 >= this.carErrand.ms)) this.carErrand = null;
    return this.carErrand !== null;
  }

  /** 車から建物へ歩く自分（業者の色の上着）。建物の前にいる間は描かない */
  private errandWalker(): Walker | null {
    const e = this.carErrand;
    if (!e) return null;
    const k = (performance.now() - e.t0) / e.ms;
    if (k >= 1) {
      this.carErrand = null;
      return null;
    }
    const dist = Math.hypot(e.door.x - e.from.x, e.door.z - e.from.z);
    const leg = dist / e.speed / (e.ms / 1000);
    let f: number;
    let back = false;
    if (k < leg) f = k / leg;
    else if (k > 1 - leg) {
      f = (1 - k) / leg;
      back = true;
    } else return null;
    let dx = (e.door.x - e.from.x) / (dist || 1);
    let dz = (e.door.z - e.from.z) / (dist || 1);
    if (back) {
      dx = -dx;
      dz = -dz;
    }
    const x = e.from.x + (e.door.x - e.from.x) * f;
    const z = e.from.z + (e.door.z - e.from.z) * f;
    return { x, y: e.from.y, z, dx, dz, gait: (k * e.ms * 0.00225) % 1, still: false, seed: 77, coat: this.outfit.rider.jerseyColor, carry: back ? !e.out : e.out };
  }

  /** 前 dist m 以内（少し後ろも含む）の、自分の右側（対向車線）を向かってくる車・配達員がいるか */
  private oncomingBefore(p: { x: number; z: number; y: number; dx: number; dz: number }, width: number, dist: number): boolean {
    for (const v of this.traffic.vehicles) {
      if (v.dx * p.dx + v.dz * p.dz > -0.5 || Math.abs(v.y - p.y) > 3) continue;
      const rx = v.x - p.x;
      const rz = v.z - p.z;
      const lon = rx * p.dx + rz * p.dz;
      if (lon < -(v.length / 2 + 2) || lon > dist) continue;
      const lat = -rx * p.dz + rz * p.dx;
      if (lat > -1 && lat < width + 1) return true;
    }
    return false;
  }

  /**
   * 車に当たった時（配達の草案 26・28 章）: すり抜けずに、自転車は 1 回跳ねて車から離れる向きへずれ、車はその逆へ寄りながら減速して止まる。
   * 体力を減らす（配達だけ）。同じ車は 4 秒、続けては 1 秒あける
   */
  private checkCarHits(ride: Ride) {
    if (this.watching || this.paused || !ride.road) return;
    const p = ride.pose();
    const now = performance.now();
    const car = this.driving ? CAR_SPEC[this.driving] : null;
    for (const v of this.traffic.contacts(p, car ? { length: car.length, width: car.width } : undefined)) {
      // どちらも止まりかけなら当たったことにしない
      if (ride.speed < 1 && v.speed < 1) continue;
      if (now - (this.carHits.get(v.id) ?? -Infinity) < 4000 || now - this.lastCarHit < 1000) continue;
      this.carHits.set(v.id, now);
      this.lastCarHit = now;
      // 自分の車: 跳ねずに大きく速さを落とし、相手は寄って止まる。体力は減らない（車同士の形は D7d で整える。配達の草案 33 章）
      if (car) {
        ride.speed *= 0.3;
        const rx = p.x - v.x;
        const rz = p.z - v.z;
        this.traffic.collide(v, -rx * v.dz + rz * v.dx > 0 ? -1 : 1);
        this.hud.flash(v.type === "courier" ? "配達員に当たった" : "車に当たった", "hit");
        this.sound.play("hit");
        continue;
      }
      // 車の中心から自転車への向きを、自転車の右（-dz, dx）に映して、ずれる向きを決める
      const rx = p.x - v.x;
      const rz = p.z - v.z;
      const side: 1 | -1 = rx * -p.dz + rz * p.dx < 0 ? -1 : 1;
      // 車の箱から出るだけずらす（0.8〜2.2m）
      const lat = Math.abs(-rx * v.dz + rz * v.dx);
      const shift = Math.max(0.8, Math.min(2.2, v.width / 2 + 0.3 - lat + 0.5));
      // 同じ向きの車が横に並んで追い越していく時の接触（追い越しで横が触れただけ）は、自転車を押し出すだけにする。
      // 体力は減らさず、車も止めない（町を走ると 30 秒に 1 回ほど起き、はじめの 1 時間で体力が 24 分で尽きていた。配達の草案 36.12）。
      // 速さも落とさない（配達員と並ぶたびに 0.45 倍になっていた。配達の草案 41 章）
      const same = v.dx * p.dx + v.dz * p.dz;
      const along = Math.abs(rx * v.dx + rz * v.dz);
      const graze = same > 0.7 && along < v.length / 2;
      ride.bump(side, shift, graze ? 1 : undefined);
      if (graze) continue;
      // 車は、自転車がずれた向き（世界の向き）と逆へ寄る。車の右（-dz, dx）に映す
      const sx = -p.dz * side;
      const sz = p.dx * side;
      this.traffic.collide(v, sx * -v.dz + sz * v.dx > 0 ? -1 : 1);
      const who = v.type === "courier" ? "配達員" : "車";
      this.sound.play("hit");
      if (this.mode === "delivery") {
        this.stamina.hit(CAR_HIT);
        this.hud.flash(L(`${who}に当たった　体力 −${Math.round(CAR_HIT * 100)}%`, `Hit a ${v.type === "courier" ? "courier" : "car"}  Energy −${Math.round(CAR_HIT * 100)}%`), "hit");
      } else this.hud.flash(L(`${who}に当たった`, `Hit a ${v.type === "courier" ? "courier" : "car"}`), "hit");
    }
    if (this.carHits.size > 32) for (const [id, at] of this.carHits) if (now - at > 4000) this.carHits.delete(id);
  }

  /**
   * 交差点の住所の看板（配達の草案 27 章）: 今いる所から 130m 以内の、腕が 3 本以上の交差点の角に、その角の街区の住所（短い形）。
   * 住所の分かる所（北海道の世界の配達の範囲）だけ。0.4 秒ごとに選び直す
   */
  /** 近くの体力を戻す所を選び直して描く（0.4 秒ごと。配達の範囲の中だけ） */
  private updateRestStops(pose: { x: number; z: number } | null, t: number) {
    if (t - this.restT < 400) return;
    this.restT = t;
    const b = this.view.world.local?.buildings;
    // 店は困りごとの段から（開放の草案）
    if (this.mode !== "delivery" || !b || !pose || !this.inDeliveryArea(pose.x, pose.z) || !this.feat.shops) this.restStops = [];
    else {
      this.ensureJobOffices();
      this.restStops = restStopsNear(b, this.roads.net.roads, pose.x, pose.z, 450, (x, z) => this.inDeliveryArea(x, z), this.restCache, this.jobSeeds);
    }
    // 起点から始めた時: 起点に一番近い自転車店の前から、自転車を押して道へ出る（配達の草案 40.2）。前は起点の前の建物が自転車店だったが、
    // 看板の決め方を変えて（2026-11-30）燃料店になっていた。店の段の前は札を出さずにすぐ歩き、店の段からは札（配達に戻る）を出す
    if (this.startFromShop && b && pose && this.ride?.road && !this.ride.turn) {
      this.startFromShop = false;
      const ride = this.ride;
      if (this.mode === "delivery" && !this.driving) {
        const d = (s: RestStop) => Math.hypot(s.roadX - pose.x, s.roadZ - pose.z);
        const st = restStopsNear(b, this.roads.net.roads, pose.x, pose.z, START_SHOP_REACH, (x, z) => this.inDeliveryArea(x, z) && this.inOpenArea(x, z), this.restCache, this.jobSeeds)
          .filter((s) => s.kind === "bike" && this.roads.net.roads.has(s.road))
          .sort((p, q) => d(p) - d(q))[0];
        if (st) {
          // 店の前の道へ移す（視点は店先を見るので、移るのは見えない）
          if (ride.pos.road !== st.road || d(st) > REST_STOP_RANGE.bike) {
            ride.upcoming = null;
            ride.setGoal(null);
            ride.pos = { road: st.road, s: st.s, dir: 1 };
          }
          ride.speed = 0;
          if (this.feat.shops) this.showRest(st, "");
          else this.shopOut = { st, phase: "wait", t: 0, path: null, walked: 0, eye: null };
        }
      }
    }
    const near = pose ? this.restStops.filter((s) => Math.hypot(s.x - pose.x, s.z - pose.z) < 260) : [];
    const so = this.shopOut?.st;
    if (so && !near.some((s) => s.id === so.id)) near.push(so);
    this.view.restStops.update(near, this.view.originX, this.view.originZ);
  }

  /**
   * 職業安定所を決める（雇用の草案 4 章。島だけ）: 配達の範囲の建物の頁を全部読んでから、オフィスビル・雑居ビルから地区ごとに選ぶ。
   * 決めたら店の覚えを消して、近くの店を選び直す
   */
  private ensureJobOffices() {
    if (this.jobSeeds || this.jobLoading) return;
    const b = this.view.world.local?.buildings;
    const a = this.deliveryArea;
    if (!b || !a || !this.addresses || !this.areaRules.areas.some((x) => x.id === "cape")) return;
    this.jobLoading = true;
    const rect = { x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1 };
    void b.ensure(rect).then(
      () => {
        const cands = jobCandidates(b, rect, (x, z) => this.inDeliveryArea(x, z)).flatMap((c) => {
          const ar = this.areaAt(c.x, c.z);
          return ar ? [{ seed: c.seed, area: ar }] : [];
        });
        this.jobSeeds = pickJobOffices(cands, this.roads.seed);
        this.restCache.clear();
        this.restMap = null;
        this.restT = 0;
      },
      () => {
        this.jobLoading = false;
      },
    );
  }

  /** 地図の工場・倉庫の印（開いた地区の工業地帯。業態の草案 16 章） */
  private plantMarks() {
    const zone = this.view.world.delivery?.industry;
    return this.mode === "delivery" && zone && this.streetWork && this.feat.lines ? this.streetWork.depotMarks(zone, (x, z) => this.inOpenArea(x, z), [...this.areas].join()) : [];
  }

  /** 世界地図に出す体力を戻す所（今いる所から 1km。2 秒ごとに選び直す） */
  private restsForMap(): RestStop[] {
    const b = this.view.world.local?.buildings;
    const p = this.ride?.road ? this.ride.pose() : this.anchor;
    if (this.mode !== "delivery" || !b || !this.feat.shops) return [];
    const now = performance.now();
    if (!this.restMap || now - this.restMap.t > 2000) this.restMap = { t: now, list: restStopsNear(b, this.roads.net.roads, p.x, p.z, 1000, (x, z) => this.inDeliveryArea(x, z), this.restCache, this.jobSeeds) };
    return this.restMap.list;
  }

  /** 同時に持てる注文の数（自分の車なら車の数。配達の草案 33 章） */
  carry(): number {
    if (!this.driving) return carryLimit(this.gear);
    const base = this.personalCar() ? USED_KEI.carry : DRIVE_CARRY[this.driving];
    return base + (this.modsNow(this.driving).shelf ? SHELF.carry : 0);
  }

  /** 今乗っている車が個人の中古の軽自動車か（経営していない時） */
  private personalCar(): boolean {
    return !this.market?.own() && this.ownCar && this.ownDrive;
  }

  /** 今乗っている車（経営していれば業者の車、していなければ個人の中古車） */
  private driveKind(): DriveKind | null {
    if (this.mode !== "delivery") return null;
    const c = this.market?.own();
    if (c) return c.drive ?? null;
    return this.ownCar && this.ownDrive ? "kei" : null;
  }

  /**
   * 受け取り・受け渡しに歩く時間 (s)。車は駐めて歩くので長く、中心・商店街ではもっと掛かる（handoverWalk。2026-12-03）。
   * 自転車も人の多い所（島の中心・商店街の通り）では長い（2026-12-05。アプリの奪い合いの草案 21 章）。undefined なら既定（HANDOVER_S）
   */
  private walkS(at?: { x: number; z: number }): number | undefined {
    if (!this.driving) {
      const u = at ? this.view.world.urban?.(at.x, at.z) : undefined;
      return u === undefined ? undefined : handoverWalk("bike", null, u);
    }
    return handoverWalk(this.driving === "truck" ? "truck" : "car", at ? this.areaAt(at.x, at.z) : null);
  }

  /** 個人の中古の軽自動車を買う（配達の草案 36.8 の 74）。理由があれば返す */
  buyUsedCar(): string | null {
    if (this.market?.own()) return "経営している（業者の車を使う）";
    if (this.ownCar) return "持っている";
    if (this.wallet < USED_KEI.price) return "所持金が足りない";
    this.wallet -= USED_KEI.price;
    this.ownCar = true;
    this.carCare.kei = freshCar("kei");
    void this.save();
    return null;
  }

  /** 個人の中古車に乗る・降りる */
  ridePersonal(on: boolean): string | null {
    if (!this.ownCar || this.market?.own()) return "持っていない";
    if ((this.ride?.speed ?? 0) > 0.5) return "止まってから";
    if (!on && this.deliveries.some((d) => d.order.car || d.order.truck)) return "車の注文を持っている";
    if (!on && this.deliveries.length > carryLimit(this.gear)) return L(`自転車では ${carryLimit(this.gear)} 件まで（今 ${this.deliveries.length} 件）`, `Bike carries up to ${carryLimit(this.gear)} (now ${this.deliveries.length})`);
    if (on && this.deliveries.length > USED_KEI.carry + (this.modsNow("kei").shelf ? SHELF.carry : 0)) return "持っている注文が多い";
    this.ownDrive = on;
    void this.save();
    this.syncDrive();
    return null;
  }

  /** 乗っている車の付け替え（D7c） */
  modsNow(k: DriveKind): CarMods {
    return (this.carMods[k] ??= { ...NO_MODS });
  }

  /** 車の色（塗装していなければ業者の色） */
  private carColor(k: DriveKind): string {
    return this.modsNow(k).paint ?? this.market?.own()?.color ?? "#d8642a";
  }

  /** 燃料店で付け替える（D7c。配達の草案 35 章） */
  buyMod(id: ModId) {
    const k = this.driving;
    const st = this.restCard.stop;
    if (!k || !st || modBlock(id, this.modsNow(k), this.money)) return;
    const cost = modCost(id);
    this.money -= cost.price;
    this.carMods[k] = applyMod(id, this.modsNow(k));
    for (const d of this.deliveries) d.addTime(cost.seconds);
    this.playerCar.set(k, this.carColor(k));
    const paint = id === "shelf" || id === "winter" ? "" : (PAINT_CHOICES.find((p) => (p.color ?? "") === id.slice(6))?.name ?? "");
    const name = id === "shelf" ? "荷室の棚" : id === "winter" ? "冬タイヤ" : `塗装（${paint}）`;
    const nameEn = id === "shelf" || id === "winter" ? tr(name) : `Paint (${tr(paint)})`;
    this.shopTalk(L(`${name}、やっておいたよ。`, `${nameEn} done.`), "lift");
    this.hud.flash(L(`${name}　−${cost.price.toLocaleString("ja-JP")} 円`, `${nameEn}  −${yen(cost.price)}`), "ok");
    this.showRest(st, L(`${name}　${fmtSeconds(cost.seconds)}経った`, `${nameEn}: ${fmtSeconds(cost.seconds)} passed`), "mods");
    void this.save();
  }

  /** 荷の大きさの判定に使う装備（車なら大きめの小包も運べる） */
  /** 受けられない理由（車の注文・装備） */
  private blockOf(o: DeliveryOrder): string | null {
    return rideBlocks(o, this.driving) ?? gearBlocks(o, this.loadGear());
  }

  private loadGear(): Gear {
    return this.driving ? "carrier" : this.gear;
  }

  /** 自分で乗る車を決める（null で自転車に戻る）。止まっている時だけ。理由があれば返す */
  chooseDrive(k: DriveKind | null): string | null {
    const c = this.market?.own();
    if (!c) return "経営していない";
    if ((this.ride?.speed ?? 0) > 0.5) return "止まってから";
    if (k && driveCheck(c, k)) return driveCheck(c, k);
    if ((!k || (k !== "truck" && this.driving === "truck")) && this.deliveries.some((d) => d.order.car || d.order.truck)) return "車の注文を持っている";
    if (k === "truck" && this.deliveries.some((d) => !d.order.car && !d.order.truck)) return "2 トンでは小さい注文を持てない";
    if (k && this.deliveries.length > DRIVE_CARRY[k] + (this.modsNow(k).shelf ? SHELF.carry : 0)) return "持っている注文が多い";
    if (!k && this.deliveries.length > carryLimit(this.gear)) return L(`自転車では ${carryLimit(this.gear)} 件まで（今 ${this.deliveries.length} 件）`, `Bike carries up to ${carryLimit(this.gear)} (now ${this.deliveries.length})`);
    setDrive(c, k);
    this.market!.touch(this.worldToday());
    void this.save();
    this.syncDrive();
    return null;
  }

  /** 業者の「自分で乗る車」と、走り・見た目・画面を合わせる（毎フレーム。変わった時だけ切り替える） */
  private syncDrive() {
    const k = this.driveKind();
    // 初めて車に乗った時は、説明役が車の受け渡し・信号とパトカー・体力を話す（2026-12-03 のユーザーの指定）
    if (k && this.mode === "delivery" && !this.carGuideSeen && this.loaded) {
      this.carGuideSeen = true;
      const now = performance.now();
      this.stageGuidePending = { stage: CAR_GUIDE, at: now + 600, until: now + 60000 };
      void this.save();
    }
    const ride = this.ride;
    if (ride) {
      const spec = k ? CAR_SPEC[k] : null;
      // 傷みは加速とブレーキに効く（D7b。配達の草案 34 章）
      const e = k ? carEffects(this.carNow(k)) : null;
      // 雪の日は、冬タイヤが無いと遅くなる（2026-11-30）
      const sn = snowCarEffects(this.weatherNow.kind === "snow", !!k && this.modsNow(k).winter);
      ride.car = spec && e ? { accel: spec.accel * e.accel * sn.accel, brake: spec.brake * e.brake * sn.brake, speed: sn.speed } : null;
      // 走っている間に雪になった時に知らせる（乗った時は、乗った知らせに足す）
      const slow = !!k && sn.speed < 1;
      if (slow && !this.snowSlow && k === this.driving) this.hud.flash(snowSlowNote(), "ok");
      this.snowSlow = slow;
    }
    if (k === this.driving) return;
    this.driving = k;
    this.hud.setPaceLabels(k ? CAR_PACE_LABELS : PACE_LABELS);
    this.hud.setGaugeLabels(k ? "燃料" : "脚", k ? "車" : "体力");
    this.carOdo = ride?.odometer ?? NaN;
    this.playerCar.set(k, k ? this.carColor(k) : "#d8642a");
    this.player.group.visible = !k;
    this.hud.flash(k ? L(`${VEHICLES[k].label}に乗った　同時に ${this.carry()} 件まで${this.snowSlow ? `　${snowSlowNote()}` : ""}`, `Driving the ${tr(VEHICLES[k].label)}  Up to ${this.carry()} orders${this.snowSlow ? `  ${snowSlowNote()}` : ""}`) : "自転車に乗った", "ok");
    // 自転車道を通る経路を引き直す
    if (ride?.goal) ride.setGoal(ride.goal.x, ride.goal.z);
  }

  /** 世界の今日の数（日が変わっていれば 0 から） */
  private todayStats() {
    const today = this.worldToday();
    if (this.dayStats.day !== today) {
      this.dayLog = pushDay(this.dayLog, this.dayStats);
      this.dayStats = { day: today, delivered: 0, earned: 0, onTime: 0, newPlaces: 0, paid: [] };
    }
    return this.dayStats;
  }

  /** 経営している・入っている業者 */
  private companyNow(): { name: string; color: string; own: boolean; staff: number; cash: number } | null {
    const m = this.market;
    if (!m) return null;
    const own = m.own();
    if (own) return { name: own.name, color: own.color, own: true, staff: own.staff, cash: own.cash };
    const id = m.state.player.company;
    const c = id ? m.state.companies.find((x) => x.id === id) : null;
    return c ? { name: c.name, color: c.color, own: false, staff: c.staff, cash: 0 } : null;
  }

  /** (x, z) の地区（住所の無い所・配達の丁目でない住所の所は null。島の草案 15.17） */
  private areaAt(x: number, z: number): AreaId | null {
    const p = this.addresses?.at(x, z);
    return p && this.isDeliveryAddress(p) ? this.areaRules.areaOf(p) : null;
  }

  /** (x, z) が開いた地区か（配達の草案 36.7） */
  private inOpenArea(x: number, z: number): boolean {
    const a = this.areaAt(x, z);
    return a !== null && this.areas.has(a);
  }

  /** 注文の届け先にしてよい丁目（開いた地区の中だけ） */
  private openPoints(): AddressPoint[] {
    const all = this.deliveryArea?.points ?? [];
    // 車で乗っている時は、車で止まれる所のある丁目だけ（配達の草案 36.13）
    const n = `${[...this.areas].join()}|${this.driving ? 1 : 0}|${this.unreachable.names.size}`;
    const car = this.driving ? this.carSpots : null;
    if (this.openPts?.n !== n) this.openPts = { n, list: this.reachableOnly(all.filter((p) => this.areas.has(this.areaRules.areaOf(p)) && (!car || car.has(p.name)))) };
    return this.openPts.list;
  }

  /** 経路が引けなかった所（開いた地区・乗り物が替わったら忘れる） */
  private unreachable: { key: string; names: Set<string>; ok: Set<string> } = { key: "", names: new Set(), ok: new Set() };

  private reachKey(p: Place) {
    return `${p.name}|${Math.round(p.x)}|${Math.round(p.z)}`;
  }

  private reachState() {
    const key = `${[...this.areas].join()}|${this.driving ? 1 : 0}`;
    if (this.unreachable.key !== key) this.unreachable = { key, names: new Set(), ok: new Set() };
    return this.unreachable;
  }

  /** 経路が引けないと分かっている所を除く */
  private reachableOnly<T extends Place>(list: T[]): T[] {
    const st = this.reachState();
    return st.names.size ? list.filter((p) => !st.names.has(this.reachKey(p))) : list;
  }

  /** 今いる所から p の止まる所へ、通れない所を避けて経路が引けるか（結果は覚える） */
  private placeReachable(p: Place): boolean {
    const ride = this.ride;
    const gate = this.areaGate();
    if (!ride?.road || !gate) return true;
    const st = this.reachState();
    const k = this.reachKey(p);
    if (st.ok.has(k)) return true;
    if (st.names.has(k)) return false;
    const spot = this.spotOf(p);
    const at = spot ?? p;
    const pos = ride.pos;
    const ok = !!(planRoute(this.roads.net, { ...pos, dir: 1 }, at.x, at.z, "short", !!this.driving, gate) ?? planRoute(this.roads.net, { ...pos, dir: -1 }, at.x, at.z, "short", !!this.driving, gate));
    (ok ? st.ok : st.names).add(k);
    return ok;
  }

  /**
   * 受けた注文をやめる（2026-12-03 のユーザーの指定）。罰金（cancelFee。報酬の 2 割、少なくとも 100 円）を払い、残りの注文へ向かう。
   * 所持金が足りなくても払う（0 より下にはしない）
   */
  private cancelDelivery(no: number) {
    const d = this.deliveries.find((x) => x.order.no === no);
    if (!d) return;
    const wasFirst = d === this.deliveries[0];
    const fee = cancelFee(d.order.reward);
    this.money = Math.max(0, this.money - fee);
    this.deliveries = this.deliveries.filter((x) => x !== d);
    if (d.order.no === this.waitingNo) this.waitingPerson = null;
    this.deliveryNote = null;
    if (wasFirst) {
      const next = this.delivery;
      if (next) this.guideTo(next.target);
      else if (!this.wpNow) {
        this.ride?.setGoal(null);
        this.setPace(0);
      }
    }
    this.hud.flash(L(`注文をやめた（罰金 ${fee.toLocaleString("ja-JP")} 円）`, `Order canceled (fee ${yen(fee)})`), "hit");
    void this.save();
  }

  /** 注文の受け取りと届け先の両方へ経路が引けるか */
  private orderReachable(o: DeliveryOrder): boolean {
    return this.placeReachable(o.pickup) && this.placeReachable(o.dropoff);
  }

  /** 開いて寄る所にまだ寄っていない地区 */
  private areasToVisit(): AreaDef[] {
    return this.areaRules.areas.filter((a) => this.areaVisit.has(a.id));
  }

  /** 寄った名所・喫茶店が、開いた地区の寄る所なら手当を出す */
  private visitArea(at: { landmark: string } | { cafe: string }) {
    for (const a of this.areasToVisit()) {
      const s = a.stop;
      if (!s) continue;
      if (("landmark" in s && "landmark" in at && s.landmark === at.landmark) || ("cafe" in s && "cafe" in at && s.cafe === at.cafe)) {
        this.payAreaVisit(a);
        return;
      }
    }
  }

  private areaCheckAt = 0;
  /**
   * 開けられる地区の寄る所のそばで、ゆっくり（VISIT_SPEED 未満）になったら開く（配達の草案 36.7）。
   * 配達の遊び方では名所の立ち寄りの画面を出さない（28 章）ので、ここで見る。名所は立ち寄りと同じ着いた判定、喫茶店は止まる所から CAFE_REACH m
   */
  private checkAreaVisit() {
    const ride = this.ride;
    const now = performance.now();
    if (!ride?.road || now - this.areaCheckAt < 300 || ride.speed >= VISIT_SPEED) return;
    this.areaCheckAt = now;
    const can = this.areasToVisit();
    if (!can.length) return;
    const p = ride.pose();
    for (const a of can) {
      const st = this.areaStop(a);
      if (!st) continue;
      if (Math.abs(st.x - p.x) > 600 || Math.abs(st.z - p.z) > 600) continue;
      let ok = false;
      const lm = st.landmark;
      if (lm) {
        let near = this.landmarkNear.get(lm.id);
        if (near === undefined) {
          const q = nearestOnNetwork(this.roads.net, lm.x, lm.z, true);
          const road = q && this.roads.net.roads.get(q.road);
          near = q && road ? { d: q.d, y: sampleRoad(road, q.s).y } : null;
          this.landmarkNear.set(lm.id, near);
        }
        ok = arrivedAt(lm, p.x, p.y, p.z, near);
      } else ok = Math.hypot(st.x - p.x, st.z - p.z) <= CAFE_REACH;
      if (ok) {
        this.payAreaVisit(a);
        return;
      }
    }
  }

  /**
   * 届けた件数で地区を開く（地区の開放の草案。2026-12-02 ユーザーの指定）。開いた地区へは通れて、注文も来る。
   * 寄る所に寄ると手当（payAreaVisit）。一度に幾つか開いたら、知らせは最後の地区だけ
   */
  private autoOpenAreas(): boolean {
    if (this.mode !== "delivery") return false;
    const list = autoOpenAreas(this.areas, this.delivered, this.areaRules);
    if (!list.length) return false;
    for (const a of list) {
      this.areas.add(a.id);
      if (a.stop) this.areaVisit.add(a.id);
    }
    this.openPts = null;
    const a = list[list.length - 1];
    this.sound.play("stage");
    this.hud.cutIn(
      L(`${a.name}へ通れる`, `${tr(a.name)} is open`),
      a.stop ? L(`注文も来る。${a.stopName}に寄ると手当 ${AREA_BONUS.toLocaleString("ja-JP")} 円`, `Orders come from there too. Stop at ${placeName(a.stopName)} for ${yen(AREA_BONUS)}`) : L("注文も来る", "Orders come from there too"),
      "district",
      this.areaScene([a.id], a),
    );
    void this.save();
    return true;
  }

  /** カットインの島の縮図に塗る升の大きさ（m） */
  private static readonly CUTIN_CELL = 150;
  private cutCells = new Map<string, number[]>();

  /** 地区 ids の升（世界の x, z の中心の交互の並び）。島の縮図の範囲（東西 ±3200m・南北 ±2450m）を升で見る。住所を読む前は空 */
  private areaCells(ids: readonly string[]): number[] {
    const key = ids.slice().sort().join(",");
    const hit = this.cutCells.get(key);
    if (hit) return hit;
    const set = new Set(ids);
    const c = Game.CUTIN_CELL;
    const out: number[] = [];
    for (let z = -2450 + c / 2; z < 2450; z += c)
      for (let x = -3200 + c / 2; x < 3200; x += c) {
        const a = this.areaAt(x, z);
        if (a && set.has(a)) out.push(x, z);
      }
    if (out.length) this.cutCells.set(key, out);
    return out;
  }

  /** 地区のカットインの絵: その地区を塗り、寄る所に印（地区の開放の草案） */
  private areaScene(ids: readonly string[], a?: AreaDef): CutInScene {
    const st = a?.stop ? this.areaStop(a) : null;
    return { map: { cells: this.areaCells(ids), cell: Game.CUTIN_CELL, marks: st ? [{ x: st.x, z: st.z, shape: "pin" }] : [] } };
  }

  /** 取った丁目のカットインの絵: 丁目の中心に自分の業者の色の輪 */
  private chomeScene(names: readonly string[]): CutInScene {
    const m = this.market;
    const color = m?.own()?.color;
    const marks = names.flatMap((n) => {
      const ch = m?.arena.chomes[m.arena.index.get(n) ?? -1];
      return ch ? [{ x: ch.x, z: ch.z, shape: "ring" as const, color }] : [];
    });
    return marks.length ? { map: { marks } } : { art: "turf" };
  }

  /** 自分の営業所の絵（無ければ建物の線画） */
  private depotScene(): CutInScene {
    const m = this.market;
    const c = m?.own();
    const marks = (c?.depots ?? []).flatMap((d) => {
      const ch = m?.arena.chomes[m.arena.index.get(d) ?? -1];
      return ch ? [{ x: ch.x, z: ch.z, shape: "square" as const, color: c?.color }] : [];
    });
    return marks.length ? { map: { marks } } : { art: "depot" };
  }

  /** 段が開いた時のカットインの絵（unlock.ts の STAGE_NOTICE） */
  private stageScene(stage: number): CutInScene {
    if (stage === 2) return this.areaScene([...this.areas]);
    const art: Partial<Record<number, CutInArt>> = { 1: "shop", 3: "turf", 4: "phone", 5: "depot", 7: "truck" };
    return { art: art[stage] ?? "depot" };
  }

  /** 経歴の段のカットインの絵（career.ts の id） */
  private careerScene(id: string): CutInScene {
    if (id === "open" || id === "mid") return this.depotScene();
    if (id === "areas" || id === "mainland") return this.areaScene(this.areaRules.areas.map((a) => a.id));
    const art: Partial<Record<string, CutInArt>> = { start: "bike", carrier: "carrier", car: "car", freight: "truck", large: "truck", t10: "truck" };
    return { art: art[id] ?? "bike" };
  }

  /** 開いた地区の寄る所に寄った: 手当を出す */
  private payAreaVisit(a: AreaDef) {
    this.areaVisit.delete(a.id);
    this.money += AREA_BONUS;
    this.sound.play("stage");
    this.hud.cutIn(a.stopName, L(`${a.name}の手当 ${AREA_BONUS.toLocaleString("ja-JP")} 円`, `${tr(a.name)} bonus ${yen(AREA_BONUS)}`), "district", this.areaScene([a.id], a));
    void this.save();
  }

  /**
   * 通れない所の判定（ride.gate）。まだ開いていない地区の丁目の近く（住所の点から 250m 以内でいちばん近い点の地区）。
   * 住所の無い所（町の外の道）と、開いた地区との境の道は通れる。10m の升ごとに覚える
   */
  private readonly areaGateFn = (x: number, z: number): boolean => {
    const key = [...this.areas].join();
    if (this.gateCache.key !== key) this.gateCache = { key, cells: new Map() };
    const cells = this.gateCache.cells;
    const locked = (cx: number, cz: number) => {
      const k = cx * 100003 + cz;
      let v = cells.get(k);
      if (v === undefined) {
        const a = this.areaAt(cx * 10 + 5, cz * 10 + 5);
        v = a !== null && !this.areas.has(a);
        cells.set(k, v);
      }
      return v;
    };
    // 境の道（片側が開いた地区）は通れる: 升とその上下左右の升が全部開いていない地区の時だけ通れない
    const cx = Math.floor(x / 10);
    const cz = Math.floor(z / 10);
    return locked(cx, cz) && locked(cx - 1, cz) && locked(cx + 1, cz) && locked(cx, cz - 1) && locked(cx, cz + 1);
  };

  /**
   * 今の走行に付ける通れない所（まだ開いていない地区がある時だけ。?unlock=all では付けない）。
   * サイクリングも、デリバリーライバルズで開いた地区だけ走れる（App Store の草案 6.6、2026-12-02 ユーザーの指定）
   */
  private areaGate(): ((x: number, z: number) => boolean) | null {
    if (!this.view.world.delivery || this.unlockAll || this.areas.size >= this.areaRules.areas.length) return null;
    return this.areaGateFn;
  }

  /** サイクリングで地区を決める住所を読んだ（読めなかった時も true。その時は地区で閉じない） */
  private cyclingAddressesDone = false;

  /** サイクリング: 地区の判定（areaAt）に使う住所だけ読む（注文・市場は作らない） */
  private loadCyclingAddresses() {
    const place = this.view.world.delivery;
    if (!place) {
      this.cyclingAddressesDone = true;
      return;
    }
    void fetch(`${this.view.world.base}addresses.json`)
      .then((r) => (r.ok ? (r.json() as Promise<AddressPoint[]>) : null))
      .then((list) => {
        if (!list) return;
        this.addresses = new AddressBook(list);
        this.isDeliveryAddress = (p) => deliveryAddress(p, place.box, place.gridOnly, DELIVERY_MARGIN);
      })
      .catch(() => {
        /* 住所が無ければ地区で閉じない */
      })
      .finally(() => (this.cyclingAddressesDone = true));
  }

  /** サイクリングで (x, z) が閉じた地区の中か（ワープ・続きからの所の確かめ） */
  private cyclingClosedAt(x: number, z: number): boolean {
    if (this.mode !== "cycling") return false;
    const g = this.areaGate();
    return !!g && g(x, z);
  }

  /** サイクリングのワープを閉じた地区へ向けた時の知らせ */
  private closedWarpNote(x: number, z: number): string {
    const id = this.areaAt(x, z);
    const a = id && this.areaRules.areas.find((r) => r.id === id);
    return a ? L(`${a.name}はまだ走れない。デリバリーライバルズで配達すると開く`, `${tr(a.name)} is not open yet. Deliver in Delivery Rivals to open it`) : L("まだ走れない地区", "Not open yet");
  }

  /** 通れない所に当たったら、どこの地区で、あと何件で通れるかを短く知らせる（6 秒に 1 回まで） */
  private noteGate() {
    const h = this.ride?.gateHit;
    if (!h || h.n === this.gateSeen) return;
    this.gateSeen = h.n;
    const now = performance.now();
    if (now - this.gateNoteAt < 6000) return;
    const id = this.areaAt(h.x, h.z);
    const a = id && this.areaRules.areas.find((x) => x.id === id);
    if (!a || this.areas.has(a.id)) return;
    this.gateNoteAt = now;
    const at = nextAreaAt(this.areas, this.delivered, this.areaRules);
    const next = nextArea(this.areas, this.areaRules);
    const left = at === null ? null : at - this.delivered;
    const text =
      this.mode === "cycling"
        ? L(`この先は${a.name}。デリバリーライバルズで配達すると通れる`, `${tr(a.name)} ahead. Deliver in Delivery Rivals to open it`)
        : next?.id === a.id && left !== null
        ? L(`この先は${a.name}。あと ${left} 件届けると通れる`, `${tr(a.name)} ahead. Deliver ${left} more to get through`)
        : L(`この先は${a.name}。配達を続けると通れるようになる`, `${tr(a.name)} ahead. Keep delivering to open it`);
    this.hud.flash(text, "ok");
  }

  /** 寄る所の位置（名所は行き先の点、喫茶店は止まる所）。読み込んでいなければ null */
  private areaStop(a: AreaDef): { x: number; z: number; landmark: LandmarkData | null } | null {
    const s = a.stop;
    if (!s) return null;
    if ("landmark" in s) {
      const lm = this.view.landmarks?.list.find((l) => l.id === s.landmark);
      return lm ? { x: lm.x, z: lm.z, landmark: lm } : null;
    }
    const c = this.view.towns.cafesNear(0, 0, 6000).find((x) => x.poi.name === s.cafe);
    return c ? { x: c.roadX, z: c.roadZ, landmark: null } : null;
  }

  /** 地区の寄る所へ経路を引いて、着いたら止まる */
  goToArea(id: AreaId) {
    const a = this.areaRules.areas.find((x) => x.id === id);
    const st = a && this.areaStop(a);
    if (!st || !this.ride) return;
    this.goalLandmark = st.landmark;
    this.restGoal = null;
    this.stopAtGoal = true;
    this.ride.setGoal(st.x, st.z);
    if (this.manual.pace === 0) this.setPace(2);
    this.mapNote = { text: L(`${a.stopName}へ経路を引いた`, `Route set to ${placeName(a.stopName)}`), until: performance.now() + 4000 };
  }

  /** 配達アプリの上の帯: 手当の出る寄る所（押すと近い寄る所へ）か、次の地区まであと何件か */
  private updateAreaTip() {
    const can = this.areasToVisit();
    if (can.length) {
      const p = this.ride?.pose();
      const near = can
        .map((a) => ({ a, st: this.areaStop(a) }))
        .filter((x) => x.st)
        .sort((x, y) => (p ? Math.hypot(x.st!.x - p.x, x.st!.z - p.z) - Math.hypot(y.st!.x - p.x, y.st!.z - p.z) : 0))[0];
      if (near) {
        this.phone.setTip(L(`${near.a.stopName}に寄ると手当 ${AREA_BONUS.toLocaleString("ja-JP")} 円（押すと経路）`, `Stop at ${placeName(near.a.stopName)} for ${yen(AREA_BONUS)} (tap for route)`), () => this.goToArea(near.a.id));
        return;
      }
    }
    // 件数に届いて開くのを待っている間（段の知らせの後の 1 秒ほど）は、前の帯のまま
    if (this.mode === "delivery" && autoOpenAreas(this.areas, this.delivered, this.areaRules).length) return;
    const at = nextAreaAt(this.areas, this.delivered, this.areaRules);
    if (at === null) {
      this.phone.setTip(this.nextStepTip(), null);
      return;
    }
    const next = nextArea(this.areas, this.areaRules);
    this.phone.setTip(
      next
        ? L(`あと ${at - this.delivered} 件で${next.name}へ通れる（地区 ${this.areas.size} / ${this.areaRules.areas.length}）`, `${at - this.delivered} more to open ${tr(next.name)} (areas ${this.areas.size} / ${this.areaRules.areas.length})`)
        : L(`次の地区まで あと ${at - this.delivered} 件`, `${at - this.delivered} more to the next area`),
      null,
    );
  }

  /** 地区が全部開いた後の帯: 段の道筋の次の段と、その条件の進み具合（App Store の草案 3.1 の 3）。全部済んでいれば今日の目当て */
  private nextStepTipCache = { at: -1e9, text: "" };
  private nextStepTip(): string {
    // 毎フレーム呼ばれるので 1 秒ごとに作り直す（段の計算で地区ごとの丁目を数える）
    const t = performance.now();
    if (t - this.nextStepTipCache.at < 1000) return this.nextStepTipCache.text;
    this.nextStepTipCache = { at: t, text: this.nextStepTipText() };
    return this.nextStepTipCache.text;
  }

  private nextStepTipText(): string {
    const now = this.feat.company ? this.career().find((s) => !s.done) : undefined;
    if (now) {
      const row = now.rows.find((r) => r.now < r.goal);
      if (!row) return L(`次の段 ${now.title}　条件を満たした`, `Next: ${now.title} · Ready`);
      const f = (n: number) => (row.unit === "yen" ? yen(Math.round(n)) : `${Math.round(n)}`);
      return L(`次の段 ${now.title}　${row.label} ${f(row.now)} / ${f(row.goal)}`, `Next: ${now.title} · ${row.label} ${f(row.now)} / ${f(row.goal)}`);
    }
    const d = this.dailyGoals();
    return L(`今日の目当て ${d.filter((g) => g.done).length} / ${d.length}`, `Today's goals ${d.filter((g) => g.done).length} / ${d.length}`);
  }

  /** メニューのボタン（メニューを開いていればその中の label のボタン、閉じていればメニューのボタン） */
  private menuTarget(label: string): HTMLElement | null {
    const root = this.hud.root;
    if (!this.hud.menuOpen) return root.querySelector<HTMLElement>(".menu-btn");
    return [...root.querySelectorAll<HTMLElement>(".menu button")].find((b) => b.textContent === label) ?? null;
  }

  /**
   * はじめの案内（配達の草案 38.3）: その操作が要る時に初めて 1 回だけ出す。毎フレーム置き直し、0.5 秒に 1 回出す物を探す。
   * 順は 38.3 の表。出している間は次を出さない
   */
  private updateGuide() {
    const coach = this.coach;
    const ride = this.ride;
    if (!coach || !ride || this.watching || !this.deliveryArea) return;
    coach.tick();
    const now = performance.now();
    // カットイン（「受注！」など）の間は出さない（注文を受けてすぐ出る矢印の案内に、受注のカットインが重なっていた。2026-12-04）
    if (coach.showing || now - this.guideCheckAt < 500 || this.paused || this.shopOut || this.hud.cutInShowing || this.stageGuide?.isOpen || this.stageGuidePending || this.restCard.isOpen || this.deliveryPanel.isOpen || this.companyPanel.isOpen || this.joinCard?.isOpen || this.interviewCard?.isOpen) return;
    this.guideCheckAt = now;
    const root = this.hud.root;
    const own = this.market?.own() ?? null;
    const head = this.delivery;
    const pose = ride.road ? ride.pose() : null;
    const z = head ? this.zoneOf(head.target) : null;
    const steps: (CoachStep & { when: () => boolean })[] = [
      {
        id: "pace",
        when: () => this.manual.pace === 0 && !this.deliveries.length,
        text: "ペースのボタンを押すと、その速さで漕ぎ続けるよ。止まりたい時は「止まる」ね。",
        target: () => root.querySelectorAll<HTMLElement>(".pace-btn")[2] ?? null,
        done: () => this.manual.pace !== 0,
      },
      {
        id: "order",
        when: () => !this.deliveries.length && !!root.querySelector(".phone-item"),
        text: "注文を押せば受けられるよ。受け取りの店までの経路は自動で出るからね。",
        target: () => root.querySelector<HTMLElement>(".phone-item"),
        done: () => this.deliveries.length > 0,
      },
      {
        id: "handoff",
        when: () => !!(head && z && pose && Math.hypot(pose.x - z.zone.x, pose.z - z.zone.z) < 150),
        text: this.driving ? "受け取り・届け先の円の中で止まれば、降りて渡せるよ。行き先は小地図の印を見てね。" : "受け取り・届け先の円に入ると、スピードを落として受け渡しするよ。行き先は小地図の印を見てね。",
        target: () => this.minimap.root,
        done: () => !head || head.phase !== "pickup" || !this.deliveries.includes(head),
      },
      {
        // 矢印のパネルで交差点の右左折を選べる（2026-12-04 のユーザーの指定「初期のチュートリアルに追加」）。
        // 前は「branch」の名で、地区・リアキャリアの後ろの順に置いていた。注文を受けて経路が出てから、交差点の手前で候補が 2 つ以上出た時に 1 回。
        // 受け渡しの案内より後ろの順（受け取りの円に近い時は受け渡しを先に）
        id: "turn-arrows",
        when: () => !this.driving && this.deliveries.length > 0 && root.querySelectorAll(".branch .choice").length >= 2,
        text: L(
          "交差点の手前に出る矢印を押せば、そこで曲がれるよ。経路から外れても、曲がった先から引き直すから大丈夫。",
          "Tap an arrow before a junction to turn there. If you leave the route, it's redrawn from where you turned.",
        ),
        target: () => root.querySelector<HTMLElement>(".branch"),
        // 交差点を過ぎたら閉じる（次の交差点で選べる向きが 2 つ未満、または消えた）
        done: () => root.querySelectorAll(".branch .choice").length < 2 || !!root.querySelector(".branch.hidden"),
        seconds: 15,
      },
      {
        // ラジオの紹介（2026-12-03 のユーザーの指定）: 初めて届け終えて、次の注文を受ける前。右上の印からラジオのアプリを開ける
        id: "radio",
        when: () => this.delivered >= 1 && !this.deliveries.length && !this.radioApp.station,
        text: L("ラジオも聞けるよ！ 右上の印から開いて、曲・ニュース・雑学の局を選んでね。", "You can listen to the radio too! Open Radio from the icon at the top right to pick music, news or trivia."),
        target: () => root.querySelector<HTMLElement>(".phone-apps-btn"),
        done: () => !!this.radioApp.station,
        seconds: 15,
      },
      {
        // 商圏と注文の来やすさ（アプリの奪い合いの草案 19 章。2026-12-04 のユーザーの指定）: アプリに入っていて、
        // 商圏の札の付いた注文が出た時か、8 件届けた後。一度だけ
        id: "turf-orders",
        when: () => !!this.market?.state.player.company && !this.deliveries.length && (!!root.querySelector(".phone-kind.turf-home:not(.hidden)") || this.delivered >= 8),
        text: L(
          "たくさん届けた丁目ほど、うちのアプリに注文が来やすくなるよ。いちばん届けている丁目には「商圏」の札が付くんだ。",
          "The more you deliver to a block, the more orders our app gets there. Blocks where we lead get the “Territory” tag.",
        ),
        target: () => root.querySelector<HTMLElement>(".phone-kind.turf-home:not(.hidden)")?.closest<HTMLElement>(".phone-item") ?? root.querySelector<HTMLElement>(".phone-head"),
        seconds: 15,
      },
      {
        // 小地図とスマホは動かせる（2026-12-05 のユーザーの指定「チュートリアルに追加しておきたい」）。2 件・3 件届けた後の、注文を受ける前
        id: "move-minimap",
        when: () => this.delivered >= 2 && !this.deliveries.length && !isPlaced("minimap"),
        text: L("小地図は押したまま引けば、好きな所へ動かせるよ。元の場所に戻すのは設定から。", "Press and drag the minimap to move it anywhere on screen. Reset it from Settings."),
        target: () => this.minimap.wrap,
        done: () => isPlaced("minimap"),
        closeOnPress: false,
        seconds: 15,
      },
      {
        id: "move-phone",
        when: () => this.delivered >= 3 && !this.deliveries.length && !isPlaced("phone") && !this.phone.root.classList.contains("hidden"),
        text: L("スマホも、注文の一覧の外（時計の所など）を押したまま引くと動かせるよ。", "You can move the phone too: press and drag outside the order list, like the clock bar."),
        target: () => this.phone.root,
        done: () => isPlaced("phone"),
        closeOnPress: false,
        seconds: 15,
      },
      {
        id: "legs",
        when: () => !this.driving && this.stamina.legsShare < 0.5,
        text: "脚は急いだり坂を上ったりすると減って、ゆっくり走れば戻るよ。尽きるとスピードが落ちるから気をつけてね。",
        target: () => root.querySelector<HTMLElement>(".gauge-legs"),
        seconds: 12,
      },
      {
        id: "energy",
        when: () => !this.driving && this.stamina.energyShare < 0.5 && this.feat.shops,
        text: "体力は走るほど減って、自販機やお店で食べれば戻るよ。場所は地図の絞り込みの「店」「自販機」で出せるんだ。",
        target: () => root.querySelector<HTMLElement>(".gauge-energy"),
        seconds: 12,
      },
      {
        id: "area",
        when: () => {
          const ok = !!root.querySelector(".phone-tip.tappable:not(.hidden)");
          if (ok) this.guideAreas = this.areas.size;
          return ok;
        },
        text: "ここを押すと、新しく開いた地区の決まった場所へ向かうよ。そこに寄れば手当がもらえるんだ。",
        target: () => root.querySelector<HTMLElement>(".phone-tip.tappable"),
        done: () => this.areas.size > this.guideAreas,
      },
      {
        // リアキャリアは自転車店で買う（2026-12-03 ユーザーの指定）。小地図の緑の丸が自転車店
        id: "carrier-shop",
        when: () => !own && !this.driving && this.gear === "bag" && this.wallet >= CARRIER_COST && this.feat.shops,
        text: L(`リアキャリア（${CARRIER_COST.toLocaleString("ja-JP")} 円）が買えるようになったよ！ 自転車店は小地図の緑の丸だよ。`, `You can get a rear rack at the bike shop now (${yen(CARRIER_COST)})! Bike shops are the green circles on the minimap.`),
        target: () => this.minimap.root,
        done: () => this.gear !== "bag" || this.restCard.stop?.kind === "bike",
        seconds: 15,
      },
      {
        // 初めの中古の軽は整備工場で譲ってもらう（自転車・車を店で買う草案 S2。説明役が補助金の設定を話す。2026-12-04 のユーザーの指定）
        id: "car",
        when: () => !own && !this.ownCar && this.gear === "carrier" && this.wallet >= USED_KEI.price && this.feat.company,
        text: L(`整備工場（小地図の紫の丸）で、乗らなくなった軽自動車を譲ってもらえるよ！ 島の配達の補助金が出るから、${USED_KEI.price / 10_000} 万円で手に入るんだ。`, `A garage (purple circle on the minimap) will hand down an old kei car! The island's delivery subsidy brings it to ${yen(USED_KEI.price)}.`),
        target: () => this.minimap.root,
        done: () => this.ownCar || this.restCard.stop?.kind === "garage",
        seconds: 15,
      },
      {
        id: "open",
        when: () => !own && this.wallet >= OPEN_MONEY && this.delivered >= OPEN_DELIVERED && this.feat.company,
        text: "開業できるよ！ メニューの「経営」で営業所を開けば、配達員を雇えるんだ。",
        target: () => this.menuTarget("経営"),
        closeOnPress: false,
        done: () => this.companyPanel.isOpen || !!this.market?.own(),
      },
      // 雇用の草案 12 章: 開業した後の、アルバイト・正社員・求人・面接の案内（どれも 1 回）
      {
        id: "hire-part",
        when: () => !!own && !own.crew?.length,
        text: L("アルバイトの応募は「経営」→「配達員」に来ているよ。速さと日給を見て雇ってね。", "Part-time applicants are waiting under Business > Couriers. Check speed and wage, then hire."),
        target: () => this.menuTarget("経営"),
        closeOnPress: false,
        done: () => this.companyPanel.isOpen || !!own?.crew?.length,
      },
      {
        id: "idle-crew",
        when: () => !!own && crewPlan(own, this.worldToday()).idle.length > 0,
        text: L("チームに入っていないアルバイトは、日給は掛かるのに働いていないよ。「経営」→「配達員」でチームに移すか、正社員を雇ってね。", "Part-timers without a team aren't working (still paid). Move them to a team under Business > Couriers, or hire full-time staff."),
        target: () => this.menuTarget("経営"),
        closeOnPress: false,
        done: () => this.companyPanel.isOpen,
      },
      {
        id: "team-full",
        when: () => !!own && !(own.crew ?? []).some(isFull) && (own.crew?.length ?? 0) >= DIRECT_MAX && !!partCheck(own),
        text: L(`自分のチームが ${DIRECT_MAX} 人でいっぱいになったよ。正社員を雇えば新しいチームができて、もっと雇えるんだ。`, `Your own team of ${DIRECT_MAX} is full. Hire full-time staff to start their own teams and grow.`),
        target: () => this.menuTarget("経営"),
        closeOnPress: false,
        done: () => this.companyPanel.isOpen,
      },
      {
        id: "jobs-near",
        when: () => !!own && this.staffGuideSeen && !own.ads?.length && this.restStops.some((s) => s.kind === "jobs"),
        text: L(`近くに職業安定所があるよ（小地図のピンクの丸）。前で止まれば求人を出せるんだ。アルバイトは ${yen(AD.partPrice)}、正社員は ${yen(AD.fullPrice)}。`, `There's a job center nearby (pink dot on the minimap). Stop in front to post an ad (part-time ${yen(AD.partPrice)}, full-time ${yen(AD.fullPrice)}).`),
        target: () => this.minimap.root,
        done: () => this.restCard.stop?.kind === "jobs",
        seconds: 15,
      },
      {
        id: "full-applicant",
        when: () => !!own && this.staffGuideSeen && !own.interviews?.length && !(own.crew ?? []).some(isFull) && !!this.market && fullApplicants(this.market.state, own, this.worldToday()).length > 0,
        text: L("正社員の応募が来たよ！ 履歴書は「経営」→「配達員」の「正社員の応募」で見られるよ。", "A full-time applicant is in! Check the résumé under Business > Couriers > Full-time."),
        target: () => this.menuTarget("経営"),
        closeOnPress: false,
        done: () => this.companyPanel.isOpen,
      },
      {
        id: "interview-wait",
        when: () => !!own?.interviews?.length,
        text: L("面接を待っている人がいるよ。地図の緑の「面」の所で止まれば、面接できるんだ。", "Someone's waiting for an interview. Stop at a green “I” on the map to hold it."),
        target: () => this.minimap.root,
        done: () => !!this.interviewCard?.isOpen || !own?.interviews?.length,
        seconds: 15,
      },
    ];
    for (const s of steps) if (!coach.wasShown(s.id) && s.when() && coach.offer(s)) break;
  }

  /** 段で出し分ける物（開放の草案）。サイクリングと ?unlock=all は全部 */
  get feat(): Features {
    return this.unlockAll || this.mode !== "delivery" ? ALL_FEATURES : featuresAt(this.unlockStage);
  }

  /** 業者に入る・やめる（順位の「入る」と所属の問いかけ） */
  private joinCompany(id: string | null) {
    const m = this.market;
    if (!m) return;
    // アプリを替えたら、前のアプリの注文は一覧から消す（届くのは自分のアプリの注文だけ。アプリの奪い合いの草案 19 章）
    if (m.state.player.company !== id) this.feed.clear(this.ride?.time ?? 0);
    m.state.player.company = id;
    m.update(this.worldToday(), this.nowMs());
    m.recompute(this.worldToday());
    this.joinAnswered = true;
    void this.save();
  }

  /** 段を進め、メニューのボタンを出し分け、所属の問いかけを出す（1 秒に 1 回。開放の草案） */
  private checkUnlock() {
    const now = performance.now();
    if (this.mode !== "delivery" || now - this.unlockCheckAt < 1000) return;
    this.unlockCheckAt = now;
    const m = this.market;
    const own = m?.own() ?? null;
    const input = {
      delivered: this.delivered,
      areasOpen: this.areas.size,
      energy: this.stamina.energyShare,
      care: Math.min(...CARE_PARTS.map((p) => this.care[p])),
      joinAnswered: this.joinAnswered,
      owns: !!own,
      mid: !!own && kindOf(own.staff) !== "solo",
    };
    if (this.unlockLegacy) {
      // 段の無かった保存: 市場ができてから（開業しているかが分かってから）今の状態で決め、知らせない
      if (!m) return;
      this.unlockLegacy = false;
      this.unlockStage = stageFromLegacy(input);
      if (this.unlockStage >= STAGE.rise) this.joinAnswered = true;
      void this.save();
    }
    const next = nextStage(this.unlockStage, input);
    if (next > this.unlockStage) {
      const was = this.unlockStage;
      this.unlockStage = next;
      // 一度に幾つか進んだら、いちばん先の段だけ知らせる（開業の段は経営の画面が知らせる）
      for (let s = next; s > was; s--) {
        const n = STAGE_NOTICE[s as keyof typeof STAGE_NOTICE];
        if (!n) continue;
        this.sound.play("stage");
        this.hud.cutIn(L(n.title, n.titleEn), L(n.text, n.textEn), "milestone", this.stageScene(s));
        // カットインが引いてから、説明役が何ができるようになったかを話す（説明の無い段は出さない）
        if (this.guideDefs().some((d) => d.stage === s)) this.stageGuidePending = { stage: s, at: now + STAGE_GUIDE_DELAY_MS, until: now + STAGE_GUIDE_DELAY_MS + 20000 };
        // 地区が開く知らせは、段の知らせの後（次の見張り）に出す
        this.unlockCheckAt = now + 1000;
        break;
      }
      void this.save();
    } else this.autoOpenAreas();
    this.checkStaffGuide(own);
    const f = this.feat;
    this.stageBtns.gear?.classList.toggle("hidden", !f.shops);
    this.stageBtns.ranking?.classList.toggle("hidden", !f.turf);
    this.stageBtns.company?.classList.toggle("hidden", !f.company);
    // 自分のアプリを興した後は出さない（所属を替えると自分のアプリが宙に浮く）
    this.stageBtns.app?.classList.toggle("hidden", !this.market || !!this.market.own() || this.unlockAll);
    this.offerJoin();
  }

  /**
   * 正社員・求人・面接の説明（雇用の草案 12 章「少し経った段階で正社員の採用についても」）: 開業して世界の 1 週たったか、
   * 配達員が直下の枠の 1 人手前まで増えたか、前の保存で枠を超えている時に 1 回
   */
  private checkStaffGuide(own: Company | null) {
    if (!own || this.staffGuideSeen || this.stageGuidePending || this.stageGuide?.isOpen || this.unlockAll) return;
    const n = own.crew?.length ?? 0;
    if (n < DIRECT_MAX - 1 && this.worldToday() - own.opened < WEEK && !own.legacy) return;
    this.staffGuideSeen = true;
    const now = performance.now();
    this.stageGuidePending = { stage: STAFF_GUIDE, at: now + 600, until: now + 600_000 };
    void this.save();
  }

  /** メニューから開ける画面と、その閉じ方 */
  private menuPanels(): { open: boolean; close: () => void }[] {
    return [
      { open: this.deliveryPanel.isOpen, close: () => this.deliveryPanel.hide() },
      { open: this.companyPanel.isOpen, close: () => this.companyPanel.close() },
      { open: this.rankingPanel.isOpen, close: () => this.rankingPanel.close() },
      { open: this.myPage.isOpen, close: () => this.myPage.close() },
      { open: !!this.stageGuide?.isOpen, close: () => this.stageGuide?.hide() },
      { open: this.mapOverlay.isOpen, close: () => this.mapOverlay.close() },
    ];
  }

  /**
   * メニューから開いた画面の間は「メニューへ戻る」を出す。押すと画面を閉じてメニューを開く（2026-12-03 のユーザーの指定。
   * 前は画面を閉じるとメニューも閉じていて、続けてほかの項目を見るのに開き直していた）
   */
  private updateMenuBack() {
    const hud = this.hud;
    hud.onMenuBack ??= () => {
      for (const p of this.menuPanels()) if (p.open) p.close();
      hud.openedFromMenu = null;
      hud.showMenuBack(false);
      hud.toggleMenu(true);
    };
    const at = hud.openedFromMenu;
    const open = this.menuPanels().some((p) => p.open);
    // 画面が閉じたら終わり（押してすぐは画面の開く前のことがあるので 0.5 秒待つ）
    if (at !== null && !open && (hud.menuOpen || performance.now() - at > 500)) hud.openedFromMenu = null;
    hud.showMenuBack(hud.openedFromMenu !== null && open && !hud.menuOpen);
  }

  /** 段の説明の中身（開放の草案 7 章） */
  private guideDefs(): StageGuideDef[] {
    return stageGuides(
      { areaBonus: AREA_BONUS, dailyBonus: DAILY_BONUS, carrierCost: CARRIER_COST, usedKei: USED_KEI.price, openMoney: OPEN_MONEY, openDelivered: OPEN_DELIVERED, policeFine: POLICE.fine },
      { menu: (label) => this.menuTarget(label), minimap: () => this.minimap.root, phoneTip: () => {
          // 配達アプリを畳んでいる時は、帯が一覧ごと隠れているので見出しを光らせる
          const tip = this.hud.root.querySelector<HTMLElement>(".phone-tip:not(.hidden)");
          return tip && !tip.closest(".hidden") && tip.getBoundingClientRect().height > 0 ? tip : this.hud.root.querySelector<HTMLElement>(".phone-head");
        },
      },
    );
  }

  /**
   * 段が開いた時の説明を出す: カットインが引いてから、ほかの札・画面が閉じている時に。出している間は自転車を止める（manual.brake）。
   * 案内の吹き出しが出ていれば閉じるのを待ち、待ちきれなければ（20 秒）出さずに済ませる（メニューの「遊び方」で見られる）
   */
  private updateStageGuide() {
    const g = (this.stageGuide ??= new StageGuide(this.hud.root));
    g.tick();
    this.stageBtns.guide?.classList.toggle("hidden", !(this.mode === "delivery" && (this.unlockAll || this.unlockStage >= STAGE.trouble)));
    const p = this.stageGuidePending;
    if (!p || g.isOpen) return;
    const now = performance.now();
    if (now < p.at) return;
    if (now > p.until) {
      this.stageGuidePending = null;
      return;
    }
    if (this.paused || this.watching || this.stop || this.coach?.showing || this.restAction || this.deliveryPanel.isOpen || this.companyPanel.isOpen || this.rankingPanel.isOpen || this.mapOverlay.isOpen || this.joinCard?.isOpen || this.myPage.isOpen) return;
    const def = this.guideDefs().find((d) => d.stage === p.stage);
    this.stageGuidePending = null;
    if (!def) return;
    this.hud.toggleMenu(false);
    // 店の札は閉じる（説明の後、止まっていればまた出る）
    if (this.restCard.isOpen) this.restCard.hide();
    g.show([def]);
  }

  /** メニューの「遊び方」: 開いた段の説明を選んで見る */
  private openStageGuides() {
    this.hud.toggleMenu(false);
    const defs = this.guideDefs().filter((d) => this.unlockAll || (d.stage === CAR_GUIDE ? this.carGuideSeen : d.stage === STAFF_GUIDE ? this.staffGuideSeen : d.stage <= this.unlockStage));
    if (!defs.length) return;
    (this.stageGuide ??= new StageGuide(this.hud.root)).show(defs, defs.length - 1);
  }

  /**
   * 出前アプリを選ぶ札（アプリの奪い合いの草案 A-0。2026-12-03）: まだ選んでいなければ、配達の始めに、止まっている時に出す。
   * 前は所属の段（STAGE.join）でだけ「業者に入るか、一人で続けるか」を聞いていた。開業した人には出さない
   */
  private offerJoin() {
    const m = this.market;
    if (!m || this.joinAnswered || this.unlockAll || m.own()) return;
    if (this.joinCard?.isOpen || this.coach?.showing || this.stageGuide?.isOpen || this.stageGuidePending || this.watching || this.paused) return;
    if (this.restCard.isOpen || this.deliveryPanel.isOpen || this.companyPanel.isOpen || this.rankingPanel.isOpen || this.mapOverlay.isOpen) return;
    if ((this.ride?.speed ?? 0) > 0.5) return;
    const card = (this.joinCard ??= new JoinCard(this.hud.root));
    card.show(this.appChoices(), (id) => {
      if (id) this.joinCompany(id);
      else {
        this.joinAnswered = true;
        void this.save();
      }
      this.unlockCheckAt = 0;
    });
  }

  /** 選べる出前アプリ: 縄張りの広い順に 4 つまで（島の出前アプリ。APP_LINEUP）。説明は大手か中堅かと得意（13 章。得意の無い前の業者は方針） */
  private appChoices() {
    const m = this.market;
    if (!m) return [];
    const now = m.state.player.company;
    return m.state.companies
      .filter((c) => !c.player && c.closed === null)
      .map((c) => ({ c, area: m.now.entities.find((e) => e.id === c.id)?.area ?? 0 }))
      .sort((a, b) => b.area - a.area)
      .slice(0, 4)
      .map(({ c }) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        note: `${c.id === now ? L("今のアプリ・", "Current · ") : ""}${tr(KIND_LABELS[kindOf(c.staff)])}${L("・", " · ")}${c.style ? L(APP_STYLE_LABELS[c.style].ja, APP_STYLE_LABELS[c.style].en) : tr(POLICY_LABELS[c.policy])}`,
        current: c.id === now,
      }));
  }

  /** 出前アプリを替える（メニューから。手持ちの注文はそのまま届けられる） */
  private switchApp() {
    const m = this.market;
    if (!m || m.own()) return;
    const card = (this.joinCard ??= new JoinCard(this.hud.root));
    card.show(
      this.appChoices(),
      (id) => {
        if (id && id !== m.state.player.company) this.joinCompany(id);
      },
      false,
      true,
    );
  }

  /** 段の道筋（配達の草案 36 章 D8b） */
  career() {
    const own = this.market?.own() ?? null;
    return careerSteps({ delivered: this.delivered, money: this.wallet, gear: this.gear, ownCar: this.ownCar, areas: { open: this.areas.size, total: this.areaRules.areas.length }, areasTop: { top: this.areasTop(), total: this.areaRules.areas.length }, company: own ? { cash: own.cash, staff: own.staff, fleet: own.fleet ?? {}, contracts: (own.contracts ?? []).length } : null });
  }

  /** ラジオの曲の間の知らせの材料（App Store の草案 7.13）: 時刻・天気・1 時間後の天気・今日の目当て */
  private radioInfo(): RadioInfo {
    const ms = Date.now() + this.clockOffset;
    const fixed = this.forceSky?.weather ?? (this.weatherMode === "world" ? null : this.weatherMode);
    const next = fixed ? null : weatherAt(this.anchor.x, this.anchor.z, ms + 3600000 / GAME_SPEED).kind;
    const goals = this.mode === "delivery" && this.feat.areas ? this.dailyGoals() : null;
    return {
      hour: this.view.env.hour,
      weather: WEATHER_LABELS[this.weatherNow.kind],
      next: next && next !== this.weatherNow.kind ? WEATHER_LABELS[next] : null,
      goals: goals ? { done: goals.filter((g) => g.done).length, all: goals.length } : null,
      // 曲の間の台詞を選ぶ材料（radio-script.ts）
      kind: this.weatherNow.kind,
      nextKind: next && next !== this.weatherNow.kind ? next : null,
      snowSeason: snowSeason(ms),
      car: !!this.driving,
      // ニュースの局の景況で読む業者の動き（声の草案 14 章）
      econ: this.market && this.feat.turf ? latestEcon(this.market.state.news ?? []) : null,
    };
  }

  /** 今日の目当て（App Store の草案 3.1 の 2） */
  dailyGoals() {
    const ds = this.todayStats();
    return dailyGoals(ds.day, dailyTier(this.delivered, !!this.market?.own()), ds);
  }

  /** 済んだ今日の目当ての手当を払う（1 つにつき 1 日 1 回） */
  private payDailyGoals() {
    if (!this.feat.areas) return;
    const ds = this.todayStats();
    const fresh = unpaidGoals(this.dailyGoals(), ds.paid ?? []);
    if (!fresh.length) return;
    ds.paid = [...(ds.paid ?? []), ...fresh.map((g) => g.kind)];
    this.money += DAILY_BONUS * fresh.length;
    const got = this.dailyGoals().filter((g) => g.done).length;
    this.hud.flash(L(`今日の目当て ${got} / 3　${fresh.map((g) => g.title).join("・")}　手当 +${DAILY_BONUS * fresh.length} 円`, `Today's goals ${got} / 3: ${fresh.map((g) => g.title).join(", ")}. Bonus +${yen(DAILY_BONUS * fresh.length)}`), "ok");
  }

  /** 段が済んだら知らせる（1 秒に 1 回見る。読み込んだ時に済んでいた段は知らせない） */
  private checkCareer() {
    const now = performance.now();
    if (now - this.careerCheckAt < 1000 || !this.market) return;
    this.careerCheckAt = now;
    // 段の道筋は運送業の段から。それまでに済んだ段は、出した時にまとめて知らせない（開放の草案）
    if (!this.feat.company) {
      this.careerSeen = null;
      return;
    }
    const steps = this.career();
    if (!this.careerSeen) {
      this.careerSeen = new Set(steps.filter((s) => s.done).map((s) => s.id));
      return;
    }
    const fresh = newlyDone(this.careerSeen, steps);
    for (const s of fresh) this.careerSeen.add(s.id);
    const s = fresh[fresh.length - 1];
    if (s) {
      this.sound.play("stage");
      this.hud.cutIn(s.title, s.unlocks, "milestone", this.careerScene(s.id));
    }
  }

  /** マイページの中身（配達の草案 32 章） */
  myPageInfo(): MyPageInfo {
    const ride = this.ride;
    const ds = this.todayStats();
    const co = this.companyNow();
    const kind = co?.own ? kindOf(co.staff) : null;
    const stage = co?.own ? L(`経営 ${co.name}（${KIND_LABELS[kind!]}・配達員 ${co.staff} 人）`, `Owner: ${nm(co.name)} (${tr(KIND_LABELS[kind!])}, ${co.staff} couriers)`) : co ? L(`アルバイト（所属 ${co.name}）`, `Part-time (${nm(co.name)})`) : "個人で配達";
    return {
      stage,
      stageColor: co?.color ?? null,
      money: this.wallet,
      companyCash: co?.own ? co.cash : null,
      today: { weekday: worldDay(Date.now() + this.clockOffset).weekday, delivered: ds.delivered, earned: ds.earned },
      delivered: this.delivered,
      onTime: this.onTime,
      regulars: Object.values(this.regulars).filter((n) => n >= REGULAR_AFTER).length,
      energy: this.stamina.energyShare,
      legs: this.stamina.legsShare,
      exhausted: this.stamina.exhausted,
      care: this.driving
        ? [{ label: "燃料", share: this.carNow(this.driving).fuel / TANK[this.driving] }, ...CAR_PARTS.map((p) => ({ label: CAR_PART_LABELS[p], share: this.carNow(this.driving!)[p] }))]
        : CARE_PARTS.map((p) => ({ label: CARE_LABELS[p], share: this.care[p] })),
      vehicleTitle: this.driving ? "車" : "自転車",
      vehicleNote: this.driving ? "給油・整備は燃料店" : "直すのは自転車店",
      gear: this.driving ? L(`${VEHICLES[this.driving].label}（${this.personalCar() ? "自分の中古車" : "業者の車"}）`, `${tr(VEHICLES[this.driving].label)} (${this.personalCar() ? "own used car" : "company car"})`) : GEAR_LABELS[this.gear],
      carry: this.carry(),
      deliveries: this.deliveries.map((d) => ({ phase: d.phase, target: placeName(d.target.name), reward: d.order.reward, remaining: ride ? d.remaining(ride.time) : 0 })),
      career: this.feat.company ? this.career() : [],
      daily: this.feat.areas ? this.dailyGoals() : undefined,
      achievements: this.feat.company ? this.achievementList() : [],
      days: [...this.dayLog.slice(-13), { day: ds.day, delivered: ds.delivered, earned: ds.earned }],
      weekdayOf: (d) => WEEKDAYS[d - Math.floor(d / 7) * 7],
    };
  }

  /** 配達アプリの配達中・記録のタブの中身（配達の草案 32 章） */
  private phoneInfo(time: number): PhoneInfo {
    const ds = this.todayStats();
    const co = this.companyNow();
    return {
      active: this.deliveries.map((d, i) => ({ no: d.order.no, phase: d.phase, target: d.target.name, reward: d.order.reward, remaining: d.remaining(time), limit: d.order.limit, heading: i === 0 })),
      carry: this.carry(),
      today: { weekday: worldDay(Date.now() + this.clockOffset).weekday, delivered: ds.delivered, earned: ds.earned, onTime: ds.onTime },
      total: { delivered: this.delivered, onTime: this.onTime, regulars: Object.values(this.regulars).filter((n) => n >= REGULAR_AFTER).length },
      money: this.wallet,
      company: co ? (co.own ? L(`経営 ${co.name}`, `Owner: ${nm(co.name)}`) : L(`所属 ${co.name}`, `Part-time (${nm(co.name)})`)) : null,
    };
  }

  /**
   * 「横」（幅寄せ。配達の草案 30 章）: 左右の操作をした向きの真横（前後 1.8m・横 0.4〜2m）に配達員がいれば、
   * 自分は一瞬その方へ寄って戻り、相手は押されて寄り、少し遅くなって体力が 3 減る。落車はしない。同じ相手は 2 秒あける。
   * 当たったことにはしない（自分の体力は減らない）。配達員がいなければ false（ふつうに左右へ寄る）
   */
  tryYose(dir: -1 | 1): boolean {
    const ride = this.ride;
    if (this.mode !== "delivery" || this.watching || this.driving || !ride?.road || ride.speed < 1.5) return false;
    const p = ride.pose();
    const now = performance.now();
    let best: Vehicle | null = null;
    let bd = Infinity;
    for (const v of this.traffic.vehicles) {
      if (v.type !== "courier" || v.dx * p.dx + v.dz * p.dz < 0.7 || Math.abs(v.y - p.y) > 2) continue;
      const rx = v.x - p.x;
      const rz = v.z - p.z;
      const lon = rx * p.dx + rz * p.dz;
      // 自分の右（-dz, dx）を正にした横の位置
      const lat = rx * -p.dz + rz * p.dx;
      if (Math.abs(lon) > 1.8 || lat * dir < 0.4 || lat * dir > 2) continue;
      if (now - (this.carHits.get(v.id) ?? -Infinity) < 2000) continue;
      const d = Math.abs(lat) + Math.abs(lon);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    if (!best) return false;
    ride.yose(dir);
    // 相手は自分から離れる向き（世界の向きで自分の右 × dir）へ。相手の右（-dz, dx）に映す
    const sx = -p.dz * dir;
    const sz = p.dx * dir;
    const side: 1 | -1 = sx * -best.dz + sz * best.dx >= 0 ? 1 : -1;
    const before = best.energy;
    const left = this.traffic.shove(best, side);
    // 寄った時に重なっても、当たったことにしない
    this.carHits.set(best.id, now);
    this.hud.flash(L(`横　配達員の体力 ${left}`, `Shove  Courier energy ${left}`), "ok");
    // 演出（配達の草案 39 章）: 自分は相手の方へ肩を入れ、相手はよろける。当たった所の印、減った数と体力の棒、音、振動、相手の一言
    this.player.nudge(-dir * 0.16, 0, 0.5);
    this.view.npcRiders.stagger(best.id, side);
    this.view.yoseFx.hit({ x: (p.x + best.x) / 2, y: p.y + 1.15, z: (p.z + best.z) / 2 }, best.id, before, left);
    this.sound.play("yose");
    platform.vibrate(25);
    const n = (this.yoseCount.get(best.id) ?? 0) + 1;
    this.yoseCount.set(best.id, n);
    const say = talkLine({ scene: "shoved", seed: best.id, count: n, energy: left });
    if (say && this.talkToast && !this.watching) this.talkToast.show(say, { ...talkLook(best.id), shirt: best.color }, 2500, dir < 0);
    return true;
  }

  /** 画面を押した所に体力を戻す所の円があれば、そこへ向かう（配達の草案 30 章） */
  tapAt(ndcX: number, ndcY: number): boolean {
    // 車では画面を押しても向かわない（押した所の自販機へ勝手に向かって止まっていた。2026-12-03。休む時は「休む」）
    if (this.mode !== "delivery" || this.watching || this.paused || this.restAction || this.driving) return false;
    // 店の中では町の物を押さない（S3）
    if (this.shopInside()) return false;
    const id = this.view.restStops.pick(ndcX, ndcY, this.view.camera);
    const st = id ? this.restStops.find((s) => s.id === id) : null;
    if (!st || !this.ride) return false;
    this.goToRest(st);
    return true;
  }

  /**
   * ペースの列の「休む」で選んだ（2026-12-02 ユーザーの指定）: 今いる所からいちばん近い自販機、または飲食店（牛丼・定食）へ向かい、
   * 着いたら止まって自動で頼む（goToRest）。1km 以内に無ければ知らせる
   */
  private restNearest(kind: "vending" | "food") {
    const ride = this.ride;
    // 車でも休める（2026-12-03 のユーザーの指定）
    if (!ride?.road || this.watching || this.restAction || this.shopOut) return;
    const p = ride.pose();
    const want = (s: RestStop) => (kind === "vending" ? s.kind === "vending" : s.kind === "gyudon" || s.kind === "teishoku");
    const d = (s: RestStop) => Math.hypot(s.roadX - p.x, s.roadZ - p.z);
    const st = this.restsForMap()
      .filter((s) => want(s) && this.roads.net.roads.has(s.road))
      .sort((a, b) => d(a) - d(b))[0];
    if (!st) {
      this.hud.flash(kind === "vending" ? L("1km 以内に自販機が無い", "No vending machine within 1 km") : L("1km 以内に飲食店が無い", "No place to eat within 1 km"), "hit");
      return;
    }
    this.goToRest(st);
  }

  /**
   * 払う前に確認の札を出し、「買う」を押したら run（2026-12-05 のユーザーの指定。押し間違いで資金を使わないため）。
   * 値段が 0 の物は聞かずに run。owner は札を出した所（立ち寄る所の札が閉じたら確認も閉じる）
   */
  private confirmPay(title: string, price: number, extra: string[], ok: string, run: () => void, owner = "rest") {
    if (price <= 0) {
      run();
      return;
    }
    askConfirm({ title, lines: [payLine(price, this.money, !!this.market?.own()), ...extra], ok, owner }, run);
  }

  /**
   * 体力を戻す所・自転車店・燃料店へ向かい、着いたら止まる（店も自販機も品書きを出して選ばせる、自転車店は入るか聞く、燃料店は札）。もう前にいればすぐ。
   * enter: 自転車店に聞かずに入る（装備の「近くの自転車店へ」で選んだ時）
   */
  goToRest(st: RestStop, enter = false) {
    const ride = this.ride;
    if (!ride?.road) return;
    this.restCard.hide();
    this.restDismissed = null;
    this.restGoal = st;
    this.restGoalEnter = enter;
    const p = ride.pose();
    if (Math.hypot(st.roadX - p.x, st.roadZ - p.z) <= REST_STOP_RANGE[st.kind] && ride.speed < 0.5) {
      this.startRestAction(st);
      return;
    }
    this.goalLandmark = null;
    // 経路の行き先は 15m 手前で外れ、「着いたら止まる」だとそこで止まってしまうので使わない。
    // 漕ぎ続けて、店の前で restBrake が止める
    this.stopAtGoal = false;
    ride.setGoal(st.roadX, st.roadZ);
    if (this.manual.pace === 0) this.setPace(2);
    this.hud.flash(L(`${st.name}へ向かう`, `Heading to ${tr(st.name)}`), "ok");
  }

  /**
   * 円を押して向かう所の前で止まるためのブレーキ（経路の行き先は 15m 手前で外れるので、自分で止める）。
   * 止まる所まで、今の速さで止まれる距離（2m/s² で減速）＋ 3m を切ったら掛け、止まる所の範囲に入ったら止まるまで掛ける
   */
  private restBrake(): boolean {
    const st = this.restGoal;
    const r = this.ride;
    if (!st || !r?.road || this.restAction) return false;
    const p = r.pose();
    const d = Math.hypot(st.roadX - p.x, st.roadZ - p.z);
    // 止まる所の範囲に入ったら止まるまで掛ける
    if (d <= REST_STOP_RANGE[st.kind]) return true;
    // 通り過ぎた（後ろにある）時は掛けない
    if ((st.roadX - p.x) * p.dx + (st.roadZ - p.z) * p.dz < -2) return false;
    return d < (r.speed * r.speed) / 4 + 3 && r.speed > 0.3;
  }

  /**
   * 着いた所で止まって札を出す。
   * 自販機も牛丼屋・定食屋も勝手に頼まず、品書きの札を出して選ばせる（自販機は 2026-12-04、店は 2026-12-05 のユーザーの指定。選んだら確認の後に drinkAt・eatAt）
   */
  private startRestAction(st: RestStop) {
    this.restGoal = null;
    const ride = this.ride;
    if (!ride?.road) return;
    this.setPace(0);
    // 自転車店は入るか聞く（2026-12-04 のユーザーの指定）。燃料店・食べ物の所は札を出す
    if (st.kind === "bike" && !this.driving && !this.restGoalEnter) this.askBikeShop(st);
    else this.showRest(st, "");
  }

  /** 自販機の品書きで選んだ物を飲む（手を上げて飲む 3 秒の後に払う。札は飲んでいる間だけ閉じ、飲み終えたら開き直す） */
  private drinkAt(st: RestStop, it: RestItem) {
    const ride = this.ride;
    if (!ride?.road || this.restAction || restBlock(it, this.money, this.stamina.energyShare, this.stamina.legsShare)) return;
    const p = ride.pose();
    this.setPace(0);
    this.restCard.hide();
    this.restAction = { stop: st, item: it, t0: performance.now(), ms: 3000, bike: { x: p.x, y: p.y, z: p.z }, keep: true };
  }

  /** 牛丼屋・定食屋の品書きで選んだ物を食べる（降りて店に入り、出てきたら払う 5 秒。札は店にいる間だけ閉じ、出てきたら開き直す） */
  private eatAt(st: RestStop, it: RestItem) {
    const ride = this.ride;
    if (!ride?.road || this.restAction || restBlock(it, this.money, this.stamina.energyShare, this.stamina.legsShare)) return;
    const p = ride.pose();
    this.setPace(0);
    this.restCard.hide();
    this.restAction = { stop: st, item: it, t0: performance.now(), ms: 5000, bike: { x: p.x, y: p.y, z: p.z }, keep: true };
    // 店の人の言葉（配達の草案 38.2）
    const seed = talkHash(Math.round(st.roadX), Math.round(st.roadZ));
    this.say(talkLine({ scene: "rest", seed, item: it.name, price: it.price }), seed);
  }

  /** 演出を進める。終わったら払って体力を戻す */
  private updateRestAction() {
    const a = this.restAction;
    const rider = this.player.rider.group;
    if (!a) {
      this.player.drink = 0;
      rider.visible = true;
      return;
    }
    if (this.ride) this.ride.speed = 0;
    this.manual.pace = 0;
    const k = Math.min(1, (performance.now() - a.t0) / a.ms);
    if (a.stop.kind === "vending") {
      // 手を上げる 0.5 秒・飲む・下ろす 0.5 秒
      const up = Math.min(1, k / 0.17, (1 - k) / 0.17);
      this.player.drink = up * up * (3 - 2 * up);
    } else rider.visible = false; // 自転車を降りて店に出入りする（歩く人の形で描く。0.16〜0.84 は店の中）
    if (k < 1) return;
    this.restAction = null;
    this.player.drink = 0;
    rider.visible = true;
    this.restCard.stop = a.stop;
    this.buyRest(a.item);
    if (a.keep) return;
    this.restCard.hide();
    this.restDismissed = a.stop.id;
  }

  /** 店に出入りする自分（歩く人の形。業者の色の上着） */
  private restWalker(): Walker | null {
    const a = this.restAction;
    if (!a || a.stop.kind === "vending") return null;
    const k = Math.min(1, (performance.now() - a.t0) / a.ms);
    // 0〜0.16 自転車から店の入口へ、0.84〜1 戻る。その間は店の中
    const door = { x: a.stop.x + a.stop.fx * 1.2, z: a.stop.z + a.stop.fz * 1.2 };
    let f: number;
    let back = false;
    if (k < 0.16) f = k / 0.16;
    else if (k > 0.84) {
      f = (1 - k) / 0.16;
      back = true;
    } else return null;
    const x = a.bike.x + (door.x - a.bike.x) * f;
    const z = a.bike.z + (door.z - a.bike.z) * f;
    let dx = door.x - a.bike.x;
    let dz = door.z - a.bike.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    if (back) {
      dx = -dx;
      dz = -dz;
    }
    return { x, y: a.bike.y, z, dx, dz, gait: (k * 18) % 1, still: false, seed: 77, coat: this.outfit.rider.jerseyColor };
  }

  /** 体力を戻す所の前で止まったら札を出す。動き出す・離れると閉じる（配達の草案 28 章） */
  private checkRest(ride: Ride) {
    const card = this.restCard;
    const p = ride.road ? ride.pose() : null;
    const open = card.stop;
    if (open && (!p || ride.speed > 1.5 || Math.hypot(open.roadX - p.x, open.roadZ - p.z) > REST_STOP_RANGE[open.kind] + 4)) card.hide();
    const d = this.restDismissed ? this.restStops.find((s) => s.id === this.restDismissed) : null;
    if (this.restDismissed && (!d || !p || Math.hypot(d.roadX - p.x, d.roadZ - p.z) > REST_STOP_RANGE[d.kind] + 4)) this.restDismissed = null;
    if (this.restAction) return;
    // 円を押して向かった所に着いたら、頼む（店は自動、自販機は品書き。すぐ横に別の所があっても、向かった所で）
    const rg = this.restGoal;
    if (p && rg && ride.speed < 1 && Math.hypot(rg.roadX - p.x, rg.roadZ - p.z) <= REST_STOP_RANGE[rg.kind]) {
      this.startRestAction(rg);
      return;
    }
    // 止まりきれずに通り過ぎ、経路の行き先も外れていたら、もう一度そこへ経路を引く（すぐそばの所を押した時に、行き先なしで走り続けていた。配達の草案 36.12）
    if (p && rg && !ride.goal && Math.hypot(rg.roadX - p.x, rg.roadZ - p.z) > REST_STOP_RANGE[rg.kind] + 20) ride.setGoal(rg.roadX, rg.roadZ);
    // 向かう所を決めている間（円を押した・「休む」で選んだ）は、途中の店の札を出さない（走り出す前に今いる店の札が出ていた。2026-12-02）
    if (!p || rg || card.isOpen || ride.speed > 0.5 || this.watching || this.stop || this.joinCard?.isOpen || this.stageGuide?.isOpen) return;
    const at = restStopAt(this.restStops, p.x, p.z);
    if (!at || at.id === this.restDismissed) return;
    // 車では、信号待ち・受け渡しで止まった所の自販機・店の札を出さない（勝手に休んでいるように見えた。2026-12-03 のユーザーの指定）。
    // 休む時は「休む」か、店の円を押す。車の整備の所は今までどおり出す
    if (this.driving && isFood(at.kind)) return;
    // 自転車店の前で止まっただけでは入らず、入るか聞く（信号待ち・頼み事で止まった時に、店先の視点へ替わらないように。2026-12-04）
    if (at.kind === "bike" && !this.driving) this.askBikeShop(at);
    else this.showRest(at, "");
  }

  /** 自転車店の前で止まった: 入るか聞く札（「店に入る」で品書きの札と店先の視点へ。閉じると、離れるまで出さない） */
  private askBikeShop(st: RestStop) {
    const rows: [string, string][] = CARE_PARTS.map((p) => [CARE_LABELS[p], `${Math.round(this.care[p] * 100)}%`]);
    const entries: CardEntry[] = [
      {
        name: L("店に入る", "Go in"),
        price: "",
        gain: L("修理・リアキャリア", "Repairs, rear rack"),
        why: null,
        onClick: () => this.showRest(st, ""),
      },
    ];
    this.restCard.show(st, L(`所持金 ${Math.round(this.money).toLocaleString("ja-JP")} 円`, `Money ${yen(Math.round(this.money))}`), rows, entries, "");
  }

  /** 地区 id の名前 */
  private areaName(id: string | null): string {
    return id ? tr(this.areaRules.areas.find((a) => a.id === id)?.name ?? "") : "";
  }

  /** 業者がその地区に営業所を持っているか（求人で来た人の土地勘。雇用の草案 4.1） */
  private depotIn(c: Company, area: string | null): boolean {
    const m = this.market;
    if (!m || !area) return false;
    return c.depots.some((d) => {
      const ch = m.arena.chomes[m.arena.index.get(d) ?? -1];
      return !!ch && this.areaAt(ch.x, ch.z) === area;
    });
  }

  /** 職業安定所の札（雇用の草案 4 章）: 出している求人と、求人を出す・延ばす釦、応募を見る釦 */
  private showJobs(st: RestStop, note: string) {
    const m = this.market;
    const c = m?.own() ?? null;
    const area = this.areaAt(st.bx, st.bz);
    const an = this.areaName(area);
    if (!m || !c || !area) {
      this.restCard.show(st, L(`${an}の職業安定所。開業すると求人を出せる`, `${an} job center. Open a business to post job ads`), [], [], note);
      return;
    }
    const today = this.worldToday();
    const ads = adsNow(c, today);
    const rows: [string, string][] = ads.map((ad) => [
      ad.kind === "part" ? L("アルバイトの求人", "Part-time ad") : L("正社員の求人", "Full-time ad"),
      `${this.areaName(ad.area)}  ${ad.from > today ? L(`明日から ${ad.until - ad.from + 1} 日`, `${ad.until - ad.from + 1} days from tomorrow`) : L(`あと ${ad.until - today + 1} 日`, `${ad.until - today + 1} days left`)}`,
    ]);
    if (!rows.length) rows.push([L("求人", "Job ads"), L("出していない", "None")]);
    rows.unshift([L("来る人の住まい", "Applicants from"), an]);
    const near = this.depotIn(c, area);
    const entries: CardEntry[] = (["part", "full"] as const).map((kind) => {
      const price = kind === "part" ? AD.partPrice : AD.fullPrice;
      const has = ads.some((x) => x.kind === kind);
      const name = kind === "part" ? (has ? L("アルバイトの求人を延ばす", "Extend part-time ad") : L("アルバイトの求人を出す", "Post part-time ad")) : has ? L("正社員の求人を延ばす", "Extend full-time ad") : L("正社員の求人を出す", "Post full-time ad");
      const gain =
        kind === "part"
          ? L(`${AD.days} 日・応募 1 日 ${AD.partCount} 人・速さ ${AD.partSpeedMin.toFixed(2)} 倍以上`, `${AD.days} days, ${AD.partCount} applicants a day, speed ×${AD.partSpeedMin.toFixed(2)}+`)
          : L(`${AD.days} 日・応募 1 日 1〜2 人・能力が高めの人`, `${AD.days} days, 1–2 full-time applicants a day, higher abilities`);
      return {
        name,
        price: yen(price),
        gain,
        why: adCheck(c, kind),
        onClick: () =>
          this.confirmPay(
            name,
            price,
            [L(`${an}に住む人が来る${near ? `。${an}に営業所があるので、来た人は土地勘 +10%` : ""}`, `People from ${an} apply${near ? `. You have a depot in ${an}, so they start with +10% local knowledge` : ""}`), has ? L(`今の求人を ${AD.days} 日延ばす`, `Extends the current ad by ${AD.days} days`) : L("明日から効く", "Starts tomorrow")],
            L("出す", "Post"),
            () => {
              if (!placeAd(c, today, kind, st.id, area, near)) return;
              m.touch(today);
              void this.save();
              this.showJobs(st, L("求人を出した。応募は経営の「配達員」で見られる", "Ad posted. See applicants under Business > Couriers"));
            },
          ),
      };
    });
    entries.push({
      name: L("応募を見る（経営）", "See applicants (Business)"),
      price: "",
      gain: "",
      why: null,
      onClick: () => {
        this.restCard.hide();
        this.restDismissed = st.id;
        this.companyPanel.showApplicants(ads.some((x) => x.kind === "full") ? "full" : "part");
        this.openCompany("crew");
      },
    });
    this.restCard.show(st, L(`資金 ${Math.round(c.cash).toLocaleString("ja-JP")} 円`, `Funds ${yen(Math.round(c.cash))}`), rows, entries, note);
  }

  /**
   * 正社員の面接（雇用の草案 5.2）: 面接待ちがいて、自分の営業所（丁目の中心から 120m）か事務所（60m）の近くで止まると「面接」の釦を出す。
   * 「後で」を押した所からは、150m 離れるまで出さない。店などの札が開いていても出す（営業所の隣に自転車店があると、札に隠れて釦が出なかった）
   */
  private checkInterview(ride: Ride) {
    const m = this.market;
    const c = m?.own() ?? null;
    const card = (this.interviewCard ??= new InterviewCard(this.hud.root));
    const today = this.worldToday();
    const iv = (c?.interviews ?? []).filter((x) => x.until >= today);
    const p = ride.road ? ride.pose() : null;
    if (this.interviewLater && (!p || Math.hypot(p.x - this.interviewLater.x, p.z - this.interviewLater.z) > 150)) this.interviewLater = null;
    const busy = card.isOpen || this.companyPanel.isOpen || this.deliveryPanel.isOpen || this.rankingPanel.isOpen || this.mapOverlay.isOpen || !!this.stageGuide?.isOpen || !!this.joinCard?.isOpen || this.watching || this.paused || !!this.restAction;
    let at = false;
    if (m && c && p && iv.length && !busy && !this.interviewLater && ride.speed < 0.5 && this.mode === "delivery") {
      for (const d of c.depots) {
        const ch = m.arena.chomes[m.arena.index.get(d) ?? -1];
        if (ch && Math.hypot(ch.x - p.x, ch.z - p.z) < 120) at = true;
      }
      if (c.office && Math.hypot(c.office.x - p.x, c.office.z - p.z) < 60) at = true;
    }
    if (!at || !m || !c) {
      card.hideCall();
      return;
    }
    const first = crewName(m.state.seed, iv[0].id);
    card.showCall(L(first.ja, first.en), iv.length - 1, () => this.openInterview());
  }

  /** 面接のダイアログを出す（面接待ちの先頭の人） */
  private openInterview() {
    const m = this.market;
    const c = m?.own() ?? null;
    const card = (this.interviewCard ??= new InterviewCard(this.hud.root));
    if (!m || !c) return;
    const today = this.worldToday();
    const x = (c.interviews ?? []).find((iv) => iv.until >= today);
    if (!x) {
      card.hide();
      return;
    }
    const closed = m.state.companies.filter((o) => o.closed !== null).map((o) => o.name);
    const r = resumeOf(m.state.seed, x.id, closed);
    if (!r) return;
    this.setPace(0);
    const view = { id: x.id, resume: r, face: crewFaceSvg(m.state.seed, x.id, c.color), left: x.until - today + 1 };
    card.show(view, fullCheck(c), (hire) => {
      if (hire === null) {
        const p = this.ride?.road ? this.ride.pose() : null;
        this.interviewLater = p ? { x: p.x, z: p.z } : null;
        return;
      }
      const res = decideInterview(m.state, c, today, x.id, hire, this.depotIn(c, fullOffer(m.state.seed, x.id)?.home ?? null));
      m.touch(today);
      void this.save();
      if (!res.ok) {
        card.hide();
        return;
      }
      const more = (c.interviews ?? []).some((iv) => iv.until >= today);
      if (!hire) {
        if (more) this.openInterview();
        else card.hide();
        return;
      }
      const joined = (c.crew ?? []).filter((y) => y.lead === x.id).length;
      card.showHired(view, res.crew!, res.verdict!, joined, null, more ? () => this.openInterview() : null);
      this.sound.play("stage");
    });
  }

  /** 札を出す・出し直す: 食べ物の所は品書き、自転車店は傷みと整備とリアキャリア、車の整備は空気入れ（配達の草案 28・29 章） */
  private showRest(st: RestStop, note: string, page: "service" | "mods" | "bikes" | "parts" | "cars" = "service") {
    const money = L(`所持金 ${Math.round(this.money).toLocaleString("ja-JP")} 円`, `Money ${yen(Math.round(this.money))}`);
    if (isFood(st.kind)) {
      const entries: CardEntry[] = REST_MENU[st.kind].map((it) => ({
        name: it.name,
        price: `${it.price} 円`,
        gain: L(`体力 +${Math.round(it.energy * 100)}%${it.legs ? "・脚" : ""}  ${fmtSeconds(it.seconds)}`, `Energy +${Math.round(it.energy * 100)}%${it.legs ? ", legs" : ""}  ${fmtSeconds(it.seconds)}`),
        why: restBlock(it, this.money, this.stamina.energyShare, this.stamina.legsShare),
        // 選んだら確認の後に、自販機は飲む・店は入って食べる（2026-12-05 のユーザーの指定）
        onClick: () =>
          this.confirmPay(
            st.kind === "vending" ? L(`${it.name}を買う`, `Buy ${tr(it.name)}`) : L(`${it.name}を食べる（店に入る）`, `Eat ${tr(it.name)} (go in)`),
            it.price,
            [L(`体力 +${Math.round(it.energy * 100)}%${it.legs ? "・脚" : ""}  ${fmtSeconds(it.seconds)}`, `Energy +${Math.round(it.energy * 100)}%${it.legs ? ", legs" : ""}  ${fmtSeconds(it.seconds)}`)],
            st.kind === "vending" ? L("買う", "Buy") : L("食べる", "Eat"),
            () => (st.kind === "vending" ? this.drinkAt(st, it) : this.eatAt(st, it)),
          ),
      }));
      this.restCard.show(st, L(`体力 ${Math.round(this.stamina.energyShare * 100)}%  ${money}`, `Energy ${Math.round(this.stamina.energyShare * 100)}%  ${money}`), [], entries, note);
      return;
    }
    if (st.kind === "jobs") {
      this.showJobs(st, note);
      return;
    }
    const k = this.driving;
    // 整備工場の中古車の頁（自転車・車を店で買う草案 S2）。自転車でも車でも
    if (st.kind === "garage" && page === "cars") {
      const entries = this.usedCarEntries(st);
      entries.push({ name: L(k ? "給油・整備に戻る" : "空気入れに戻る", k ? "Back to service" : "Back to air"), price: "", gain: "", why: null, onClick: () => this.showRest(st, "", "service") });
      const head = this.market?.own() ? L(`資金 ${Math.round(this.money).toLocaleString("ja-JP")} 円`, `Funds ${yen(Math.round(this.money))}`) : money;
      this.restCard.show(st, head, this.carShopRows(), entries, note);
      this.shopShown(st, page);
      return;
    }
    // 自分の車で燃料店・整備工場に来た（D7b。配達の草案 34 章）。燃料店は給油・空気、整備工場はオイル・ブレーキ・まとめて点検と付け替え・中古車も（S2）
    if (st.kind === "garage" && k && page === "mods") {
      // 付け替えの頁（D7c。配達の草案 35 章）
      const m = this.modsNow(k);
      const cur = PAINT_CHOICES.find((p) => p.color === m.paint)?.name ?? "業者の色";
      const rows: [string, string][] = [
        ["荷室の棚", m.shelf ? "付いている" : "無し"],
        ["冬タイヤ", m.winter ? "付いている" : "無し"],
        ["色", cur],
      ];
      const entries: CardEntry[] = [
        { name: "荷室の棚", price: `${SHELF.price.toLocaleString("ja-JP")} 円`, gain: L(`同時に持てる注文 +${SHELF.carry} 件  ${fmtSeconds(SHELF.seconds)}`, `Carry +${SHELF.carry} orders  ${fmtSeconds(SHELF.seconds)}`), why: modBlock("shelf", m, this.money), onClick: () => this.confirmPay(L("荷室の棚を付ける", "Fit cargo shelves"), SHELF.price, [], L("買う", "Buy"), () => this.buyMod("shelf")) },
        { name: "冬タイヤ", price: `${WINTER.price.toLocaleString("ja-JP")} 円`, gain: L(`雪の日に遅くならない  ${fmtSeconds(WINTER.seconds)}`, `No slowdown on snow  ${fmtSeconds(WINTER.seconds)}`), why: modBlock("winter", m, this.money), onClick: () => this.confirmPay(L("冬タイヤを付ける", "Fit winter tires"), WINTER.price, [], L("買う", "Buy"), () => this.buyMod("winter")) },
        ...PAINT_CHOICES.map((p) => {
          const id = `paint:${p.color ?? ""}` as ModId;
          return { name: L(`塗装（${p.name}）`, `Paint (${tr(p.name)})`), price: `${PAINT.price.toLocaleString("ja-JP")} 円`, gain: fmtSeconds(PAINT.seconds), why: modBlock(id, m, this.money), onClick: () => this.confirmPay(L(`塗装する（${p.name}）`, `Paint (${tr(p.name)})`), PAINT.price, [], L("買う", "Buy"), () => this.buyMod(id)) };
        }),
        { name: "給油・整備に戻る", price: "", gain: "", why: null, onClick: () => this.showRest(st, "", "service") },
      ];
      this.restCard.show(st, L(`資金 ${Math.round(this.money).toLocaleString("ja-JP")} 円`, `Funds ${yen(Math.round(this.money))}`), rows, entries, note);
      this.shopShown(st, page);
      return;
    }
    if ((st.kind === "car" || st.kind === "garage") && k) {
      const c = this.carNow(k);
      const rows: [string, string][] = [["燃料", `${c.fuel.toFixed(1)} / ${TANK[k]} L`], ...CAR_PARTS.map((p) => [CAR_PART_LABELS[p], `${Math.round(c[p] * 100)}%`] as [string, string])];
      const entries: CardEntry[] = CAR_SERVICES.filter((s) => st.kind === "garage" || s.id === "fuel" || s.id === "air").map((s) => {
        const price = carServicePrice(s, c, k);
        return {
          name: s.name,
          price: price ? `${price.toLocaleString("ja-JP")} 円` : "無料",
          gain: L(`${s.id === "fuel" ? `燃料 ${TANK[k]} L まで` : s.parts.map((p) => CAR_PART_LABELS[p]).join("・") + "を 100%"}  ${fmtSeconds(s.seconds)}`, `${s.id === "fuel" ? `Fuel up to ${TANK[k]} L` : s.parts.map((p) => tr(CAR_PART_LABELS[p])).join(", ") + " to 100%"}  ${fmtSeconds(s.seconds)}`),
          why: carServiceBlock(s, c, k, this.money),
          onClick: () => this.confirmPay(L(`${s.name}を頼む`, `Order ${tr(s.name)}`), price, [fmtSeconds(s.seconds)], L("頼む", "Order"), () => this.buyCarService(s)),
        };
      });
      if (st.kind === "garage")
        entries.push(
          { name: "付け替え（荷室の棚・冬タイヤ・塗装）", price: "", gain: "", why: null, onClick: () => this.showRest(st, "", "mods") },
          { name: L("中古車を買う", "Buy a used car"), price: "", gain: "", why: null, onClick: () => this.showRest(st, "", "cars") },
        );
      else rows.push([L("オイル・ブレーキ", "Oil, brakes"), L("整備工場で", "At a garage")]);
      this.restCard.show(st, L(`資金 ${Math.round(this.money).toLocaleString("ja-JP")} 円`, `Funds ${yen(Math.round(this.money))}`), rows, entries, note);
      this.shopShown(st, page);
      return;
    }
    const rows: [string, string][] = CARE_PARTS.map((p) => [CARE_LABELS[p], `${Math.round(this.care[p] * 100)}%`]);
    // 自転車で燃料店に来た時は空気入れだけ
    const services = st.kind === "bike" ? CARE_SERVICES : CARE_SERVICES.filter((s) => s.id === "air");
    const entries: CardEntry[] = services.map((s) => ({
      name: s.name,
      price: s.price ? `${s.price.toLocaleString("ja-JP")} 円` : "無料",
      gain: L(`${s.parts.map((p) => CARE_LABELS[p]).join("・")}を 100%  ${fmtSeconds(s.seconds)}`, `${s.parts.map((p) => tr(CARE_LABELS[p])).join(", ")} to 100%  ${fmtSeconds(s.seconds)}`),
      why: careBlock(s, this.care, this.money),
      onClick: () => this.confirmPay(L(`${s.name}を頼む`, `Order ${tr(s.name)}`), s.price, [fmtSeconds(s.seconds)], L("頼む", "Order"), () => this.buyCare(s)),
    }));
    // リアキャリアは自転車店で買う（2026-12-03 ユーザーの指定）。まだ無ければ品書きのいちばん上に出す
    if (st.kind === "bike")
      entries[this.gear === "carrier" ? "push" : "unshift"]({
        name: "リアキャリア",
        price: `${CARRIER_COST.toLocaleString("ja-JP")} 円`,
        gain: L(`同時に持てる注文 ${carryLimit("carrier")} 件・大きめの小包`, `Carry ${carryLimit("carrier")} orders, larger parcels`),
        why: this.gear === "carrier" ? "付いている" : this.money < CARRIER_COST ? "所持金が足りない" : null,
        onClick: () =>
          this.confirmPay(L("リアキャリアを付ける", "Fit a rear rack"), CARRIER_COST, [], L("買う", "Buy"), () => {
            if (this.gear === "carrier" || this.money < CARRIER_COST) return;
            this.money -= CARRIER_COST;
            this.gear = "carrier";
            this.shopTalk(L("リアキャリア、付けたよ。荷がたくさん積めるね！", "Rear rack's on. You can carry more now!"), "counter");
            this.hud.flash("リアキャリアを付けた", "ok");
            this.showRest(st, "リアキャリアを付けた");
            void this.save();
          }),
      });
    else rows.push(["車", this.market?.own() ? "乗っていない（経営の乗り物のタブで乗る）" : this.ownCar ? "乗っていない（装備で乗る）" : "持っていない"]);
    // 自転車で整備工場に来た時は、空気入れと中古車の頁（S2）
    if (st.kind === "garage") entries.push({ name: L("中古車を買う", "Buy a used car"), price: "", gain: "", why: null, onClick: () => this.showRest(st, "", "cars") });
    // 配達の自転車店では、自転車を買う・乗り換える頁と、手を入れる（ヘルメット・ホイール）頁へも行ける（自転車・車を店で買う草案 S1）
    const shopPages = st.kind === "bike" && this.mode === "delivery" && !this.driving;
    if (shopPages && (page === "bikes" || page === "parts")) {
      rows.splice(0, rows.length, ...this.garageRows());
      entries.splice(0, entries.length, ...(page === "bikes" ? this.bikeEntries(st) : this.partEntries(st)));
      entries.push({ name: L("整備・リアキャリアに戻る", "Back to repairs"), price: "", gain: "", why: null, onClick: () => this.showRest(st, "", "service") });
    } else if (shopPages) {
      entries.push(
        { name: L("自転車を買う・乗り換える", "Buy or switch bikes"), price: "", gain: L(`今は ${BIKES[this.garage.ride].name}`, `Now: ${BIKES[this.garage.ride].nameEn}`), why: null, onClick: () => this.showRest(st, "", "bikes") },
        { name: L("手を入れる（ヘルメット・ホイール）", "Upgrades (helmet, wheels)"), price: "", gain: "", why: null, onClick: () => this.showRest(st, "", "parts") },
      );
    }
    // 自転車店では自転車の色を変えられる（装いから移した。2026-12-05 のユーザーの指定）。サイクリングではフレームの形・リムの高さも選ぶ
    if (st.kind === "bike" && !this.driving && page === "service")
      entries.push({ name: L("色・見た目を変える", "Change colors and look"), price: "", gain: L("フレーム・リム・バーテープ・サドル・籠", "Frame, rims, bar tape, saddle, basket"), why: null, onClick: () => this.openBikeLook(st) });
    // 自転車店の中では店先に自転車を持って立ち、閉じる釦で道へ出る（配達の草案 40 章）
    const inShop = st.kind === "bike" && !this.driving;
    if (inShop && this.shopOut?.st.id !== st.id) this.shopOut = { st, phase: "wait", t: 0, path: null, walked: 0, eye: null };
    this.restCard.show(st, money, rows, entries, note, inShop ? (this.mode === "delivery" ? "配達に戻る" : "道路に出る") : "閉じる");
    this.shopShown(st, page);
  }

  /** 整備工場で中古の車を買えるかの元（段は出し分けから決める。開発の ?unlock=all でも合う） */
  private carShopState(): CarShopState {
    const f = this.feat;
    return { stage: f.lines ? STAGE.lines : f.company ? STAGE.rise : STAGE.deliver, company: this.market?.own() ?? null, ownKei: this.ownCar, money: this.money };
  }

  /** 整備工場の中古車の頁の行: 今の乗り物と持っている車 */
  private carShopRows(): [string, string][] {
    const c = this.market?.own();
    const k = this.driving;
    const have = c ? (c.mine ?? []).map((x) => L(VEHICLES[x].label, tr(VEHICLES[x].label))) : this.ownCar ? [L("軽自動車", "Kei car")] : [];
    return [
      [L("今の乗り物", "Riding"), k ? L(VEHICLES[k].label, tr(VEHICLES[k].label)) : L("自転車", "Bike")],
      [L(c ? "自分の車" : "持っている車", c ? "Your own cars" : "Cars owned"), have.length ? have.join(L("・", ", ")) : L("無し", "None")],
      [L(c ? "資金" : "所持金", c ? "Funds" : "Money"), `${Math.round(this.money).toLocaleString("ja-JP")} 円`],
    ];
  }

  /** 整備工場の中古車: 開業の前は譲ってもらう軽、開業の後は自分で乗る軽バン・2 トン（S2。2026-12-04 のユーザーの決定） */
  private usedCarEntries(st: RestStop): CardEntry[] {
    const s = this.carShopState();
    return USED_CAR_KINDS.filter((k) => usedCarShown(s, k)).map((k) => {
      const u = USED_CARS[k];
      const why = usedCarBlock(s, k);
      return {
        name: L(u.name, u.nameEn),
        price: why === "持っている" ? L("持っている", "Owned") : `${u.price.toLocaleString("ja-JP")} 円`,
        gain: L(u.note, u.noteEn),
        why,
        onClick: () => this.confirmPay(L(`${u.name}を買う`, `Buy the ${u.nameEn}`), u.price, [], L("買う", "Buy"), () => this.buyUsedCarAt(st, k)),
      };
    });
  }

  /** 中古の車を買って乗る。開業の前は個人の軽、開業の後は業者の資金で自分の車（mine）に足す */
  private buyUsedCarAt(st: RestStop, k: DriveKind) {
    if (usedCarBlock(this.carShopState(), k)) return;
    const u = USED_CARS[k];
    const c = this.market?.own();
    this.money -= u.price;
    if (c) {
      addMine(c, k);
      this.market!.touch(this.worldToday());
    } else this.ownCar = true;
    this.carCare[k] = freshCar(k);
    this.shopTalk(k === "kei" ? L(`大事に乗ってやってね。補助金で ${u.price / 10_000} 万円にしといたよ！`, `Take good care of it. The subsidy brought it to ${yen(u.price)}!`) : L(`${u.name}だね、毎度あり。気をつけて乗ってね！`, `The ${u.nameEn}—thanks. Drive safe!`), `car:${k}`);
    const got = k === "kei" ? L(`軽自動車を譲ってもらった　−${u.price.toLocaleString("ja-JP")} 円`, `Got the kei car  −${yen(u.price)}`) : L(`${u.name}を買った　−${u.price.toLocaleString("ja-JP")} 円`, `Bought the ${u.nameEn}  −${yen(u.price)}`);
    // 買った車に乗る。乗れなければ理由を添える（自転車のまま）
    const why = c ? this.chooseDrive(k) : this.ridePersonal(true);
    this.hud.flash(got, "ok");
    this.showRest(st, why ? `${got}　${L("乗れない", "Can't drive")}: ${why}` : got, "cars");
    void this.save();
  }

  /** いちばん近い kinds の店（km 以内）へ向かう。無ければ知らせる */
  private goNearestShop(kinds: readonly RestStop["kind"][], km: number, none: string) {
    const ride = this.ride;
    if (!ride?.road || this.watching || this.restAction || this.shopOut) return;
    const p = ride.pose();
    const d = (s: RestStop) => Math.hypot(s.roadX - p.x, s.roadZ - p.z);
    const st = this.restsForMap()
      .filter((s) => kinds.includes(s.kind) && this.roads.net.roads.has(s.road) && d(s) < km * 1000)
      .sort((a, b) => d(a) - d(b))[0];
    if (st) this.goToRest(st);
    else this.hud.flash(none, "hit");
  }

  /** 自転車店の札の、乗っている自転車と付けている物の行 */
  private garageRows(): [string, string][] {
    const g = this.garage;
    const part = (id: (typeof PART_IDS)[number] | null, none: string) => (id ? L(PARTS[id].name, PARTS[id].nameEn) : none);
    return [
      [L("自転車", "Bike"), L(BIKES[g.ride].name, BIKES[g.ride].nameEn)],
      [L("ヘルメット", "Helmet"), part(g.helmet, L("ふつう", "Standard"))],
      [L("ホイール", "Wheels"), part(g.wheels, L("ふつう", "Standard"))],
    ];
  }

  /** 自転車の頁: 持っていない物は買う（買うと乗る）、持っている物は乗り換える */
  private bikeEntries(st: RestStop): CardEntry[] {
    const g = this.garage;
    return BIKE_IDS.map((id) => {
      const b = BIKES[id];
      const own = g.bikes.includes(id);
      return {
        name: L(b.name, b.nameEn),
        price: own ? (g.ride === id ? L("乗っている", "Riding") : L("乗り換える", "Switch")) : `${b.price.toLocaleString("ja-JP")} 円`,
        gain: L(b.note, b.noteEn),
        why: own ? (g.ride === id ? "乗っている" : null) : buyBikeBlock(g, id, this.money),
        onClick: () => {
          if (own) {
            this.garage = rideBike(this.garage, id);
            this.shopTalk(L(`${b.name}に乗り換えだね。ほかのは店で預かっておくよ。`, `Switching to the ${b.nameEn}. We'll keep the others here.`), `bike:${id}`);
            this.bikeChanged(st, "bikes", L(`${b.name}に乗り換えた`, `Switched to the ${b.nameEn}`));
            return;
          }
          this.confirmPay(L(`${b.name}を買う`, `Buy the ${b.nameEn}`), b.price, [L("買うとすぐ乗り換える", "You switch to it right away")], L("買う", "Buy"), () => {
            const r = buyBike(this.garage, id, this.money);
            if (!r.paid) return;
            this.money -= r.paid;
            this.garage = r.garage;
            this.shopTalk(L(`${b.name}だね、毎度あり！ 調整はしておいたよ。`, `The ${b.nameEn}—thanks! It's all set up.`), `bike:${id}`);
            this.bikeChanged(st, "bikes", L(`${b.name}を買った　−${r.paid.toLocaleString("ja-JP")} 円`, `Bought the ${b.nameEn}  −${yen(r.paid)}`));
          });
        },
      };
    });
  }

  /** 手を入れる頁: 持っていない物は買う（買うと付ける）、持っている物は付ける・外す */
  private partEntries(st: RestStop): CardEntry[] {
    const g = this.garage;
    return PART_IDS.map((id) => {
      const p = PARTS[id];
      const own = g.parts.includes(id);
      const worn = g[p.slot] === id;
      return {
        name: L(p.name, p.nameEn),
        price: own ? (worn ? L("外す", "Remove") : L("付ける", "Fit")) : `${p.price.toLocaleString("ja-JP")} 円`,
        gain: L(p.note, p.noteEn),
        why: own ? null : buyPartBlock(g, id, this.money),
        onClick: () => {
          if (own) {
            this.garage = togglePart(this.garage, id);
            this.shopTalk(worn ? L(`${p.name}、外しておいたよ。`, `Took off the ${p.nameEn}.`) : L(`${p.name}に付け替えたよ。`, `Swapped on the ${p.nameEn}.`), `part:${id}`);
            this.bikeChanged(st, "parts", worn ? L(`${p.name}を外した`, `Removed the ${p.nameEn}`) : L(`${p.name}を付けた`, `Fitted the ${p.nameEn}`));
            return;
          }
          this.confirmPay(L(`${p.name}を買う`, `Buy the ${p.nameEn}`), p.price, [L("買うとすぐ付ける", "Fitted right away")], L("買う", "Buy"), () => {
            const r = buyPart(this.garage, id, this.money);
            if (!r.paid) return;
            this.money -= r.paid;
            this.garage = r.garage;
            this.shopTalk(L(`${p.name}、付けておいたよ。毎度あり！`, `Fitted the ${p.nameEn}. Thanks!`), `part:${id}`);
            this.bikeChanged(st, "parts", L(`${p.name}を付けた　−${r.paid.toLocaleString("ja-JP")} 円`, `Fitted the ${p.nameEn}  −${yen(r.paid)}`));
          });
        },
      };
    });
  }

  /** 自転車店で自転車の見た目の画面を開く。店の札は見えなくして、店の中の自転車を見ながら選ぶ（閉じると札へ戻る） */
  private openBikeLook(st: RestStop) {
    this.outfitShop = st;
    this.restCard.aside(true);
    this.hud.root.classList.add("hidden");
    this.shopRoom?.focus("counter");
    this.outfitPanel.open(this.outfit, "bike");
  }

  /** 自転車・手を入れる物を変えた: 走りと見た目に移し、知らせて札を出し直して保存する */
  private bikeChanged(st: RestStop, page: "bikes" | "parts", text: string) {
    this.applyBike();
    this.hud.flash(text, "ok");
    this.showRest(st, text, page);
    void this.save();
  }

  /**
   * 店の中にいるか（自転車・車を店で買う草案 S3）。自転車店は「店に入る」の後、札を出して店先に立っている間。
   * 整備工場は止まって札を出している間（自転車でも車でも）。燃料店・食べ物の所には部屋が無い
   */
  private shopInside(): ShopRoomKind | null {
    const st = this.restCard.isOpen ? this.restCard.stop : null;
    if (!st || this.watching || !this.ride?.road) return null;
    if (st.kind === "bike") return !this.driving && this.shopOut?.phase === "wait" && this.shopOut.st.id === st.id ? "bike" : null;
    if (st.kind === "garage") return this.ride.speed < 0.5 ? "garage" : null;
    return null;
  }

  /** 店に入った・出た */
  private shopMoved(inside: ShopRoomKind | null) {
    this.shopWas = inside;
    // 店の中では走る時の部品（ペース・分岐・左右の釦・小地図・配達アプリ）を隠す（札と重なっていた。2026-12-06 のユーザーの指摘）
    document.body.classList.toggle("in-shop", !!inside);
    if (!inside) {
      this.shopBubble?.classList.add("hidden");
      this.shopPage = "";
      // 外の視点は今の走りの位置から作り直す
      this.smoothEye = null;
      return;
    }
    const room = (this.shopRoom ??= new ShopInterior());
    const st = this.restCard.stop!;
    room.enter(inside, this.shopSpotFor(st, this.shopPage.split(":")[1] ?? "service"));
    this.shopRefresh();
    // 段の案内などで札が一度閉じて戻った時は、言い直さない
    const again = this.shopGreeted?.id === st.id && performance.now() - this.shopGreeted.t < 60_000;
    this.shopGreeted = { id: st.id, t: performance.now() };
    if (!again)
      this.shopTalk(
        inside === "bike"
          ? L("いらっしゃい！ 修理も、自転車の乗り換えもできるよ。", "Welcome! Repairs, or a new bike—whatever you need.")
          : L("いらっしゃい。給油も整備も、中古車も見ていってね。", "Welcome. Fuel, service, used cars—take a look."),
        null,
      );
  }

  /** 札の頁に合わせて、寄る所 */
  private shopSpotFor(st: RestStop, page: string): ShopSpot {
    if (st.kind === "garage") return page === "cars" ? "cars" : "lift";
    return page === "bikes" ? "bikes" : page === "parts" ? "parts" : "counter";
  }

  /** 札を出した（出し直した）: 頁が替わった時だけ、その頁の品の所へ視点を寄せ、部屋の自転車・車を今の物にする */
  private shopShown(st: RestStop, page: string) {
    const key = `${st.id}:${page}`;
    if (key !== this.shopPage) {
      const first = !this.shopPage.startsWith(`${st.id}:`);
      this.shopPage = key;
      if (!first) this.shopRoom?.focus(this.shopSpotFor(st, page));
    }
    if (this.shopWas) this.shopRefresh();
  }

  /** 部屋の自転車（カウンターの前の乗っている自転車）と、整備工場のリフトの車・並べた中古車を今の物にする */
  private shopRefresh() {
    const room = this.shopRoom;
    if (!room) return;
    if (room.room === "bike") {
      room.setBike({ ride: this.lookOutfit().bike });
      return;
    }
    const k = this.driving;
    const s = this.carShopState();
    room.setGarage({ lift: k ? { kind: k, color: this.carColor(k) } : null, sale: USED_CAR_KINDS.filter((x) => usedCarShown(s, x) && usedCarBlock(s, x) !== "持っている") });
  }

  /** 店の人の一言（人の言葉、1 行）。spot があればその品の所へ視点を寄せる */
  private shopTalk(text: string, spot: ShopSpot | null) {
    if (!this.shopWas && !this.shopInside()) return;
    if (spot) this.shopRoom?.focus(spot);
    this.shopRoom?.say(2.2);
    if (!this.shopBubble) {
      this.shopBubble = document.createElement("div");
      this.shopBubble.className = "shop-say hidden";
      this.hud.root.appendChild(this.shopBubble);
    }
    this.shopBubble.textContent = text;
    this.shopBubble.classList.remove("hidden");
    this.shopBubbleUntil = performance.now() + 4200;
  }

  /** 店の中を描き、店の人の吹き出しを頭の上に置く */
  private drawShop(dt: number) {
    const room = this.shopRoom!;
    const canvas = this.view.renderer.domElement.getBoundingClientRect();
    // 自転車の見た目の画面を開いている間は、その手前までを空いている所にする
    const card = (this.outfitPanel.isOpen ? this.outfitPanel.root : this.restCard.root).getBoundingClientRect();
    const free = card.width && canvas.width ? (card.left - canvas.left) / canvas.width : 1;
    room.render(this.view.renderer, this.view.camera.aspect, free, this.paused ? 0 : dt);
    // 走っていない間も、ほかの人とのつながりは保つ（町の描画の中で回している分）
    if (this.riderLink) this.riderLink.tick(Date.now(), null, 0, false, this.trackHead());
    if (this.together) this.together.tick(performance.now(), this.settings.others && !document.hidden, this.togetherLook(), null);
    const b = this.shopBubble;
    if (!b || b.classList.contains("hidden")) return;
    if (performance.now() > this.shopBubbleUntil) {
      b.classList.add("hidden");
      return;
    }
    // 店の人が画面の外にいる時は、空いている所の下の方（下の釦の上）に尾の無い吹き出しで出す
    const at = room.clerkOnScreen();
    b.classList.toggle("off", !at);
    const w = b.offsetWidth;
    const maxX = Math.max(w / 2 + 8, free * canvas.width - w / 2 - 8);
    const x = Math.max(w / 2 + 8, Math.min(maxX, (at?.x ?? free / 2) * canvas.width));
    const y = Math.max(b.offsetHeight + 8, (at?.y ?? 0.68) * canvas.height - 6);
    b.style.left = `${Math.round(canvas.left + x)}px`;
    b.style.top = `${Math.round(canvas.top + y)}px`;
  }

  /** 自転車店の札を閉じた: 店先から道へ押して出る（配達の草案 40 章） */
  private leaveShop() {
    if (this.shopOut?.phase === "wait") this.shopOut.phase = "walk";
  }

  /**
   * 自転車店から道へ出る間の、人と自転車の位置・歩いた道のりと、店先を斜めから見る視点（配達の草案 40 章）。出ていなければ null。
   * 走り出す所は今の走りの位置（pose）。歩き終えて MOUNT_S 経ったら終え、いつもの視点へは今の目の位置から寄せる
   */
  private shopOutView(dt: number, pose: { x: number; y: number; z: number; dx: number; dz: number }) {
    const so = this.shopOut;
    if (!so) return null;
    if (this.driving) {
      this.shopOut = null;
      return null;
    }
    // 札がほかの事（注文を受けた時など）で閉じた時も、同じように出る
    if (so.phase === "wait" && !this.restCard.isOpen) {
      so.phase = "walk";
      this.restDismissed = so.st.id;
    }
    const f = bikeShopFront(so.st);
    const out = { dx: -so.st.fx, dz: -so.st.fz };
    const door = { x: f.door.x + out.dx * DOOR_OUT, z: f.door.z + out.dz * DOOR_OUT };
    let at = { x: door.x, z: door.z, dx: out.dx, dz: out.dz };
    let riding = false;
    if (so.phase !== "wait") {
      // 歩き始めに、走り出す所を店の前の道（出入り口の少し先）の、店の側の車線へ移す（止まった所は店から 14m 離れていたり、
      // 店が右にあって道を渡ったりして、長く歩いていた）。左側通行なので、店が右にある時は向きを変える。視点は店先を見ているので、移るのは見えない
      const ride = this.ride!;
      if (!so.path && !ride.turn && ride.pos.road === so.st.road && ride.road) {
        const rp = ride.pose();
        if (-rp.dz * so.st.fx + rp.dx * so.st.fz > 0) ride.uTurn();
        const s = so.st.s + ride.pos.dir * SHOP_OUT_AHEAD;
        ride.pos.s = Math.max(1, Math.min(ride.road.length - 1, s));
        ride.speed = 0;
        pose = ride.pose();
      }
      so.path = exitPath({ ...door, fx: out.dx, fz: out.dz }, pose);
      so.t += dt;
      const u = Math.min(1, so.t / Math.max(0.01, so.path.seconds));
      // 歩き始めと終わりだけ緩める（速さの山は平均の 1.15 倍）
      so.walked = (0.7 * u + 0.3 * u * u * (3 - 2 * u)) * so.path.length;
      at = exitPoint(so.path, so.walked, out);
      if (u >= 1) so.phase = "mount";
      riding = so.phase === "mount";
    }
    // 出入り口と自転車ラックの間を、道の側から少し出入り口寄りに見る
    const c = { x: (f.door.x + f.rack.x) / 2 - so.st.fx * 1.2, z: (f.door.z + f.rack.z) / 2 - so.st.fz * 1.2 };
    const ex = c.x - so.st.fx * 8.5 - f.ax * 1.5;
    const ez = c.z - so.st.fz * 8.5 - f.az * 1.5;
    const eye = { x: ex, y: Math.max(pose.y + 2.6, this.view.surfaceHeight(ex, ez) + 1.5), z: ez };
    const target = { x: c.x, y: pose.y + 0.9, z: c.z };
    if (so.phase === "mount" && so.t >= (so.path?.seconds ?? 0) + MOUNT_S) {
      this.shopOut = null;
      this.smoothEye = { ...eye };
      return null;
    }
    return { eye, target, at: { ...at, y: riding ? pose.y : this.view.groundHeight(at.x, at.z) }, walked: so.walked, riding };
  }

  /** 自転車店で整備を頼む: 払って直し、かかった時間を持っている注文の経った時間に足す */
  buyCare(s: CareService) {
    const st = this.restCard.stop;
    if (!st || careBlock(s, this.care, this.money)) return;
    this.money -= s.price;
    this.care = serviceCare(s, this.care);
    for (const d of this.deliveries) d.addTime(s.seconds);
    this.careWarned = 1;
    this.shopTalk(L(`${s.name}、終わったよ。気をつけてね！`, `${tr(s.name)} done. Ride safe!`), "counter");
    this.hud.flash(L(`${s.name}　${fmtSeconds(s.seconds)}`, `${tr(s.name)}  ${fmtSeconds(s.seconds)}`), "ok");
    this.showRest(st, L(`${s.name}　${fmtSeconds(s.seconds)}経った`, `${tr(s.name)}: ${fmtSeconds(s.seconds)} passed`));
    void this.save();
  }

  /** 乗っている車の燃料と傷み（無ければ満タン・整備したて。D7b） */
  carNow(k: DriveKind): CarCare {
    return (this.carCare[k] ??= freshCar(k));
  }

  /**
   * 自分の車で走った分だけ燃料を使い傷める（D7b。配達の草案 34 章）。燃料が尽きたら止め、呼んで届けてもらう札を出す。
   * 燃料が 25%・10% を切った時に近くの燃料店を知らせる
   */
  private updateCar(ride: Ride, pose: { x: number; z: number } | null) {
    const k = this.driving;
    if (!k || this.watching) {
      this.carOdo = ride.odometer;
      return;
    }
    const d = ride.odometer - this.carOdo;
    if (d > 0 && d < 500) this.carCare[k] = driveWear(this.carNow(k), k, d);
    this.carOdo = ride.odometer;
    const c = this.carNow(k);
    const share = c.fuel / TANK[k];
    if (share > this.fuelWarned + 0.05) this.fuelWarned = 1;
    for (const th of [0.25, 0.1]) {
      if (share >= th || this.fuelWarned <= th || !pose) continue;
      this.fuelWarned = th;
      let best: RestStop | null = null;
      for (const s of this.restStops) if ((s.kind === "car" || s.kind === "garage") && (!best || Math.hypot(s.roadX - pose.x, s.roadZ - pose.z) < Math.hypot(best.roadX - pose.x, best.roadZ - pose.z))) best = s;
      this.hud.flash(L(`燃料 ${Math.round(th * 100)}%${best ? `　近くの燃料店 ${Math.round(Math.hypot(best.roadX - pose.x, best.roadZ - pose.z) / 10) * 10}m` : ""}`, `Fuel ${Math.round(th * 100)}%${best ? `  Fuel dealer ${Math.round(Math.hypot(best.roadX - pose.x, best.roadZ - pose.z) / 10) * 10}m` : ""}`), "hit");
      break;
    }
    // 燃料が尽きた: 止まって、呼んで届けてもらう札
    if (c.fuel <= 0 && ride.speed < 0.3 && !this.restCard.isOpen) this.showRescue();
  }

  /** 燃料切れの札（呼んで届けてもらう。D7b） */
  private showRescue() {
    const k = this.driving;
    const ride = this.ride;
    if (!k || !ride?.road) return;
    const p = ride.pose();
    const st = { id: "rescue", kind: "car", name: "燃料が無い", x: p.x, y: p.y, z: p.z, fx: 0, fz: 1, road: ride.pos.road, s: ride.pos.s, roadX: p.x, roadZ: p.z, bx: p.x, bz: p.z } as RestStop;
    this.restCard.show(st, L(`資金 ${Math.round(this.money).toLocaleString("ja-JP")} 円`, `Funds ${yen(Math.round(this.money))}`), [["燃料", "0 L"]], [
      {
        name: "呼んで届けてもらう",
        price: `${RESCUE.price.toLocaleString("ja-JP")} 円`,
        gain: L(`燃料 ${RESCUE.liters} L  ${fmtSeconds(RESCUE.seconds)}`, `Fuel ${RESCUE.liters} L  ${fmtSeconds(RESCUE.seconds)}`),
        why: this.money < RESCUE.price ? "資金が足りない" : null,
        onClick: () =>
          this.confirmPay(L(`燃料 ${RESCUE.liters} L を届けてもらう`, `Get ${RESCUE.liters} L of fuel delivered`), RESCUE.price, [fmtSeconds(RESCUE.seconds)], L("頼む", "Order"), () => {
            if (this.money < RESCUE.price) return;
            this.money -= RESCUE.price;
            this.carCare[k] = rescueCar(this.carNow(k), k);
            for (const d of this.deliveries) d.addTime(RESCUE.seconds);
            this.fuelWarned = 1;
            this.restCard.hide();
            this.hud.flash(L(`燃料を ${RESCUE.liters} L 届けてもらった　−${RESCUE.price.toLocaleString("ja-JP")} 円`, `${RESCUE.liters} L of fuel delivered  −${yen(RESCUE.price)}`), "ok");
            void this.save();
          }),
      },
    ]);
  }

  /** 燃料店で車の給油・整備を頼む（D7b） */
  buyCarService(s: CarService) {
    const k = this.driving;
    const st = this.restCard.stop;
    if (!k || !st || carServiceBlock(s, this.carNow(k), k, this.money)) return;
    const price = carServicePrice(s, this.carNow(k), k);
    this.money -= price;
    this.carCare[k] = serviceCar(s, this.carNow(k), k);
    for (const d of this.deliveries) d.addTime(s.seconds);
    this.fuelWarned = 1;
    if (st.kind === "garage") this.shopTalk(L(`${s.name}、済んだよ！`, `${tr(s.name)} done!`), "lift");
    this.hud.flash(L(`${s.name}　−${price.toLocaleString("ja-JP")} 円`, `${tr(s.name)}  −${yen(price)}`), "ok");
    this.showRest(st, L(`${s.name}　${fmtSeconds(s.seconds)}経った`, `${tr(s.name)}: ${fmtSeconds(s.seconds)} passed`));
    void this.save();
  }

  /** 走った分だけ自転車を傷め、傷みを走りに効かせる（配達だけ。サイクリングと眺める時は傷めない） */
  private updateCare(ride: Ride) {
    const on = this.mode === "delivery" && !this.watching && ride.power === this.manual && !this.driving;
    const d = ride.odometer - this.careOdo;
    if (on && d > 0 && d < 500) this.care = wear(this.care, d * bikeSpec(this.garage).wearMul);
    this.careOdo = ride.odometer;
    const e = on ? careEffects(this.care) : { crr: 1, drive: 1, brake: 1 };
    // 雪の路面は転がりにくい（2026-11-30）。走っている間に雪になったら知らせる
    const snowing = !this.driving && this.weatherNow.kind === "snow";
    if (snowing && !this.snowBike && on) this.hud.flash("雪の路面　進みが遅く、脚が減りやすい", "ok");
    this.snowBike = snowing;
    ride.careCrr = e.crr * snowBikeEffects(snowing).crr;
    // 雨の路面はブレーキが効きにくい（2026-12-01）。雨になったら知らせる（注文・報酬は配達アプリの側で上がる）
    const raining = !this.driving && this.weatherNow.kind === "rain";
    if (raining && !this.rainBike && on) this.hud.flash(L(`雨　注文が増え報酬 ${RAIN_ORDERS.reward} 倍　ブレーキが効きにくい`, `Rain: more orders, pay x${RAIN_ORDERS.reward}, brakes weaker`), "ok");
    this.rainBike = raining;
    ride.careDrive = e.drive;
    ride.careBrake = e.brake * rainBikeEffects(raining).brake;
  }

  /** 鞄と籠の「業者の色」: 経営している業者、入っている業者、どちらも無ければ橙 */
  private companyColor(): string {
    const m = this.market;
    const id = m?.own()?.id ?? m?.state.player.company ?? null;
    return (id && m?.now.entities.find((e) => e.id === id)?.color) || "#d8642a";
  }

  /**
   * 配達鞄とリアキャリアの見た目（配達の草案 29 章）。配達だけ。鞄は業者の色、籠は自転車と装いで選んだ色（既定は業者の色）。受け取った荷は籠に入る（45.4）
   */
  private updateCargo() {
    let look: { bag: string; rack: boolean; basket: string; load: string[] } | null = null;
    if (this.mode === "delivery") {
      const color = this.companyColor();
      const b = this.outfit.bike.basketColor;
      // 受け取った荷は籠に入れる（受け取る前の注文は入れない）
      const load = this.deliveries.filter((d) => d.phase === "dropoff").map((d) => d.order.kind);
      look = { bag: color, rack: this.gear === "carrier", basket: b === BASKET_COMPANY ? color : b, load };
    }
    const key = look ? `${look.bag}|${look.rack}|${look.basket}|${look.load.join()}` : "";
    if (key === this.cargoKey) return;
    this.cargoKey = key;
    this.player.setCargo(look);
  }

  /** いちばん傷んだ所が 50%・25% を切った時に、近くの自転車店を知らせる */
  private warnCare(pose: { x: number; z: number } | null) {
    if (this.mode !== "delivery" || this.watching || !pose) return;
    const w = worstPart(this.care);
    if (w.share > this.careWarned + 0.05) this.careWarned = 1;
    for (const th of [0.5, 0.25]) {
      if (w.share >= th || this.careWarned <= th) continue;
      this.careWarned = th;
      // 空気だけなら燃料店でも入れられる
      const shops = this.restStops.filter((s) => s.kind === "bike" || (w.part === "tire" && (s.kind === "car" || s.kind === "garage")));
      let best: RestStop | null = null;
      for (const s of shops) if (!best || Math.hypot(s.roadX - pose.x, s.roadZ - pose.z) < Math.hypot(best.roadX - pose.x, best.roadZ - pose.z)) best = s;
      const where = best ? L(`　近くの${best.name} ${Math.round(Math.hypot(best.roadX - pose.x, best.roadZ - pose.z) / 10) * 10}m`, `  ${tr(best.name)} ${Math.round(Math.hypot(best.roadX - pose.x, best.roadZ - pose.z) / 10) * 10}m`) : "";
      this.hud.flash(L(`${CARE_LABELS[w.part]} ${Math.round(th * 100)}%${where}`, `${tr(CARE_LABELS[w.part])} ${Math.round(th * 100)}%${where}`), "hit");
      break;
    }
  }

  /** 買う・食べる: 所持金を払い、体力（店なら脚も）を戻し、かかった時間を持っている注文の経った時間に足す */
  buyRest(it: RestItem) {
    const st = this.restCard.stop;
    if (!st || restBlock(it, this.money, this.stamina.energyShare, this.stamina.legsShare)) return;
    this.money -= it.price;
    this.stamina.refill(it.energy, it.legs);
    for (const d of this.deliveries) d.addTime(it.seconds);
    const pct = Math.round(this.stamina.energyShare * 100);
    this.hud.flash(L(`${it.name}　−${it.price} 円　体力 ${pct}%`, `${tr(it.name)}  −${yen(it.price)}  Energy ${pct}%`), "ok");
    this.showRest(st, L(`${it.name}　${fmtSeconds(it.seconds)}経った`, `${tr(it.name)}: ${fmtSeconds(it.seconds)} passed`));
    this.lowWarned = 1;
    void this.save();
  }

  /** 脚・体力が尽きて、選んだペースより遅いペースで走っている時、そのペース。そうでなければ null */
  private cappedPace(): number | null {
    const sel = this.manual.pace;
    if (sel === 0) return null;
    const eff = effectivePace(sel, this.manual.cp, this.stamina.cap());
    return eff < sel ? eff : null;
  }

  /** 体力が 30%・15% を切った時に、近くの店を知らせる（地図で押すとそこまでの経路） */
  private warnLowEnergy(pose: { x: number; z: number } | null) {
    if (this.mode !== "delivery" || this.watching || !pose) return;
    // 脚が尽きた時: 戻るまで抑えることを知らせる
    const ex = this.stamina.exhausted;
    if (ex && !this.wasExhausted) this.hud.flash(L(`脚が尽きた　脚 ${Math.round(LEGS_BACK * 100)}% まで出力を抑える`, `Legs spent: power held down until legs ${Math.round(LEGS_BACK * 100)}%`), "hit");
    this.wasExhausted = ex;
    const e = this.stamina.energyShare;
    if (e > this.lowWarned + 0.05) this.lowWarned = 1;
    for (const th of [0.3, 0.15]) {
      if (e >= th || this.lowWarned <= th) continue;
      this.lowWarned = th;
      let best: RestStop | null = null;
      let bd = Infinity;
      for (const st of this.restStops) {
        if (!isFood(st.kind)) continue;
        // 店を先に（自販機は少ししか戻らない）
        const d = Math.hypot(st.roadX - pose.x, st.roadZ - pose.z) * (st.kind === "vending" ? 2.5 : 1);
        if (d < bd) {
          bd = d;
          best = st;
        }
      }
      const where = best ? L(`　近くの${best.name} ${Math.round(Math.hypot(best.roadX - pose.x, best.roadZ - pose.z) / 10) * 10}m`, `  ${tr(best.name)} ${Math.round(Math.hypot(best.roadX - pose.x, best.roadZ - pose.z) / 10) * 10}m`) : "";
      this.hud.flash(L(`体力 ${Math.round(th * 100)}%${where}`, `Energy ${Math.round(th * 100)}%${where}`), "hit");
      break;
    }
  }

  private updateAddressSigns(pose: { x: number; z: number } | null, t: number) {
    const book = this.addresses;
    if (!pose || !book) {
      if (this.signList.length) this.view.addressSigns.update((this.signList = []), this.view.originX, this.view.originZ);
      return;
    }
    if (t - this.signT > 400) {
      this.signT = t;
      const near: { j: Junction; d: number }[] = [];
      for (const j of this.roads.net.junctions.values()) {
        if (j.arms.length < 3) continue;
        const d = (j.x - pose.x) ** 2 + (j.z - pose.z) ** 2;
        if (d < SIGN_RANGE * SIGN_RANGE) near.push({ j, d });
      }
      near.sort((a, b) => a.d - b.d);
      const list: AddressSign[] = [];
      for (const { j } of near) {
        for (const c of junctionCorners(junctionShape(this.roads.net, j))) {
          const at = book.at(c.x + c.bx * 25, c.z + c.bz * 25, 120);
          if (!at) continue;
          list.push({ x: c.x, y: c.y, z: c.z, nx: -c.bx, nz: -c.bz, label: shortAddress(at) });
        }
        if (list.length >= 48) break;
      }
      this.signList = list;
    }
    this.view.addressSigns.update(this.signList, this.view.originX, this.view.originZ);
  }
  private signList: AddressSign[] = [];
  private signT = -Infinity;

  /** 受け渡しの所の印（持っている注文の行き先。案内が「住所と地図だけ」なら 150m 以内だけ） */
  private handoffMarks(pose: { x: number; z: number } | null): HandoffMark[] {
    if (!pose) return [];
    const out: HandoffMark[] = [];
    const cur = this.delivery;
    for (const d of [cur, ...this.deliveries.filter((x) => x !== cur)]) {
      if (!d) continue;
      const z = this.zoneOf(d.target);
      if (!z) continue;
      const kind: HandoffKind = d.phase === "pickup" ? "pickup" : "dropoff";
      out.push({ kind, active: d === cur, px: z.px, py: z.py, pz: z.pz, zx: z.zone.x, zy: z.y, zz: z.zone.z, r: z.zone.r });
    }
    return out;
  }

  private finishDelivery(d: Delivery, r: DeliveryResult) {
    const ride = this.ride;
    if (!ride || !this.addresses) return;
    this.money += r.reward;
    this.delivered++;
    if (!r.late) this.onTime++;
    const ds = this.todayStats();
    ds.delivered++;
    ds.earned += r.reward;
    if (!r.late) ds.onTime++;
    // 実績の記録（島の草案 6 章）
    if (isFast(r.elapsed, r.order.limit)) this.record.fast++;
    this.sound.play(r.late ? "deliver-late" : isFast(r.elapsed, r.order.limit) ? "deliver-fast" : "deliver");
    if (isPerfectDay(ds) && this.record.perfectDay !== ds.day) {
      this.record.perfectDays++;
      this.record.perfectDay = ds.day;
    }
    // 店から受け取った配達は、店ごとに数える（常連。配達の草案 16 章）
    const extra: [string, string][] = [];
    const shop = r.order.pickup;
    // 工場・倉庫（店の仕入れ。業態の草案 16 章）は常連に数えない
    if (shop.kind === "shop" && shop.id && r.order.kind !== "supply") {
      // 自転車で届けると常連に 2 つ進む（車は 1 つ。REGULAR_BIKE_STEP。2026-12-03 のユーザーの指定）
      const n = (this.regulars[shop.id] ?? 0) + (this.driving ? 1 : REGULAR_BIKE_STEP);
      this.regulars[shop.id] = n;
      extra.push(["受け取った店", n >= REGULAR_AFTER ? L(`${shop.name} 常連`, `${placeName(shop.name)}: regular`) : L(`${shop.name} 常連まで ${n} / ${REGULAR_AFTER}（自転車は 2 つ進む）`, `${placeName(shop.name)}: ${n} / ${REGULAR_AFTER} to regular (bike counts 2)`)]);
    }
    // 届け先の丁目の件数に入れる（所属の業者、無ければ個人。縄張り）
    const dropAt = this.addresses.at(r.order.dropoff.x, r.order.dropoff.z);
    // 自転車の配達は業者の評価（信頼）が上がりやすい（BIKE_TRUST。2026-12-03）
    if (dropAt && this.market) this.market.record(this.worldToday(), dropAt.name, r.reward, r.late, r.order.car || r.order.truck ? r.order.pickup : undefined, !this.driving);
    // 届けた注文の種類を数える（独立した自分のアプリの得意。アプリの奪い合いの草案 13 章）
    const cls = this.orderClass(r.order);
    if (cls && this.market) recordStyle(this.market.state, this.worldToday(), cls);
    if (dropAt && !this.record.places.has(dropAt.name)) ds.newPlaces = (ds.newPlaces ?? 0) + 1;
    if (dropAt) this.record.places.add(dropAt.name);
    this.payDailyGoals();
    this.deliveries = this.deliveries.filter((x) => x !== d);
    if (d.order.no === this.waitingNo) this.waitingPerson = null;
    this.deliveryNote = null;
    const next = this.delivery;
    if (next) {
      // 残りの注文へ向かう
      this.guideTo(next.target);
      extra.push(["残りの注文", L(`${next.phase === "pickup" ? "受け取り" : "届け先"} ${next.target.name}`, `${next.phase === "pickup" ? "Pickup" : "Drop-off"} ${placeName(next.target.name)}`)]);
    } else if (!this.wpNow) {
      ride.setGoal(null);
      this.setPace(0);
    }
    // 受け取る人の言葉（早い・期限内・遅れ。配達の草案 38.2）
    {
      const seed = this.placeSeed(r.order.dropoff);
      const lateMin = r.late ? Math.max(1, Math.ceil((r.elapsed - r.order.limit) / 60)) : 0;
      this.say(talkLine({ scene: "dropoff", seed, share: r.elapsed / r.order.limit, lateMin }), seed);
    }
    // 届けた画面は押した時だけ。まず左下に概要を出す（カットインが済んでから。2026-12-03 のユーザーの指定）
    const money = this.money, count = this.delivered, onTime = this.onTime;
    this.resultToast.onOpen = () => this.deliveryPanel.showResult(r, money, count, onTime, extra);
    this.resultToast.show(
      { badge: r.late ? "遅れ" : r.bonus > 0 ? "早着" : "期限内", reward: r.reward, elapsed: r.elapsed, ridden: r.ridden, today: ds.delivered },
      () => this.hud.cutInShowing,
    );
    void this.save();
  }

  private updateDeliveryStrip(time: number) {
    const d = this.delivery;
    const note = this.deliveryNote && performance.now() < this.deliveryNote.until ? this.deliveryNote.text : "";
    this.deliveryStrip.update(d ? { phase: d.phase, name: d.target.name, remaining: d.remaining(time), note, more: this.deliveries.length - 1 } : null);
  }

  /** 地図の印（持っている注文の行き先。案内によらず出す。配達の草案 27 章）。受け取りか届け先か、いま向かっている方か。id は注文の番号 */
  private deliveryMarks(): { x: number; z: number; name: string; kind: "pickup" | "dropoff"; active: boolean; id?: number; preview?: boolean; remaining?: number; limit?: number }[] {
    const cur = this.delivery;
    const marks: { x: number; z: number; name: string; kind: "pickup" | "dropoff"; active: boolean; id?: number; preview?: boolean; remaining?: number; limit?: number }[] = this.deliveries.map((d) => {
      const z = (this.driving ? this.carZones : this.zones).get(d.target);
      // 届ける期限までの残り（地図の札に出す。2026-12-02 ユーザーの指定）
      const remaining = this.ride ? d.remaining(this.ride.time) : d.order.limit;
      return { x: z?.zone.x ?? d.target.x, z: z?.zone.z ?? d.target.z, name: placeName(d.target.name), kind: d.phase === "pickup" ? "pickup" : "dropoff", active: d === cur, id: d.order.no, remaining };
    });
    // 配達アプリでカードを押して選んだ注文（受ける前）の受け取りと届け先も出す（2026-12-02 ユーザーの指定）
    const no = this.phone?.selectedNo ?? null;
    const o = no == null ? null : (this.feed.items.find((it) => it.order.no === no)?.order ?? (this.cardOffer?.order.no === no ? this.cardOffer.order : null));
    if (o && !this.deliveries.some((d) => d.order.no === no)) {
      if (!o.pickedAtStart) marks.push({ x: o.pickup.x, z: o.pickup.z, name: placeName(o.pickup.name), kind: "pickup", active: false, preview: true });
      marks.push({ x: o.dropoff.x, z: o.dropoff.z, name: placeName(o.dropoff.name), kind: "dropoff", active: false, preview: true, limit: o.limit });
    }
    return marks;
  }

  /** 地図で受け取り・届け先の印を押した: その注文を向かう方にして、行き先まで経路を引いて漕ぎ出す（配達の草案 27 章） */
  /** 足した行き先をやめる */
  private clearWaypoints() {
    this.wpNow = null;
    this.waypoints = [];
  }

  /** 足した行き先の数（今の行き先も入れて） */
  private waypointCount(): number {
    return this.wpNow ? 1 + this.waypoints.length : this.ride?.goal ? 1 : 0;
  }

  /** 今の行き先を、足した行き先の 1 番目として持つ（地図で足し始めた時）。注文の受け取り・届け先なら、その注文と結ぶ */
  private currentWaypoint(): Waypoint | null {
    const g = this.ride?.goal;
    if (!g) return null;
    if (this.restGoal) return { x: g.x, z: g.z, rest: this.restGoal };
    for (const d of this.deliveries) {
      const s = this.spotOf(d.target);
      if (s && Math.hypot(s.x - g.x, s.z - g.z) < 1) return { x: g.x, z: g.z, no: d.order.no, phase: d.phase };
    }
    return { x: g.x, z: g.z, stop: this.stopAtGoal };
  }

  /** 今の行き先の後に足す（行き先が無ければ、それを行き先にする）。WAYPOINT_MAX か所まで */
  private addWaypoint(w: Waypoint) {
    if (!this.wpNow) {
      const cur = this.currentWaypoint();
      if (!cur) {
        this.wpNow = w;
        this.applyWaypoint(w);
        if (this.manual.pace === 0) this.setPace(2);
        this.mapNote = { text: L(`行き先にした（1 / ${WAYPOINT_MAX}）`, `Set as destination (1 / ${WAYPOINT_MAX})`), until: performance.now() + 4000 };
        return;
      }
      this.wpNow = cur;
    }
    // 直前の行き先と同じ所（同じ印を 2 回押した時など）は足さない。旗が重なって番号が隠れた
    const last = this.waypoints.at(-1) ?? this.wpNow;
    if (Math.hypot(last.x - w.x, last.z - w.z) < 5) {
      this.mapNote = { text: L("その行き先は足してある", "Already added"), until: performance.now() + 4000 };
      return;
    }
    if (1 + this.waypoints.length >= WAYPOINT_MAX) {
      this.mapNote = { text: L(`行き先は ${WAYPOINT_MAX} か所まで`, `Up to ${WAYPOINT_MAX} stops`), until: performance.now() + 4000 };
      return;
    }
    this.waypoints.push(w);
    this.mapNote = { text: L(`${1 + this.waypoints.length} 番目の行き先に足した（${1 + this.waypoints.length} / ${WAYPOINT_MAX}）`, `Added as stop ${1 + this.waypoints.length} (${1 + this.waypoints.length} / ${WAYPOINT_MAX})`), until: performance.now() + 4000 };
  }

  /** 足した行き先へ経路を引く（漕ぎ出しはしない。止まった所から次へは、ペースを選んで出る） */
  private applyWaypoint(w: Waypoint) {
    const ride = this.ride;
    if (!ride) return;
    this.goalLandmark = null;
    if (w.rest) {
      const pace = this.manual.pace;
      this.goToRest(w.rest);
      if (pace === 0) this.setPace(0);
      return;
    }
    this.restGoal = null;
    // 最後の行き先で、注文を持っていなければ着いたら止まる（地図で押した時と同じ）
    this.stopAtGoal = !!w.stop || (!this.waypoints.length && !this.deliveries.length);
    ride.setGoal(w.x, w.z);
  }

  /**
   * 足した行き先を進める: 着いた（店・頼み事は止まって札を閉じた後）か、結んだ注文の受け取り・受け渡しが済んだら次へ。
   * ほかで行き先が変わった・消えた（ワープ・「休む」など）時は、足した行き先をやめる
   */
  private updateWaypoints(ride: Ride) {
    const cur = this.wpNow;
    if (!cur) return;
    const g = ride.goal;
    if (g ? Math.hypot(g.x - cur.x, g.z - cur.z) > 1 : !ride.goalReached && !this.restAction && !this.restCard.isOpen && !this.restGoal) {
      this.clearWaypoints();
      return;
    }
    let done = !g && ride.goalReached;
    if (cur.no !== undefined) {
      const d = this.deliveries.find((x) => x.order.no === cur.no);
      if (!d || (cur.phase === "pickup" && d.phase !== "pickup")) done = true;
    }
    if (!done || this.arriving || this.restAction || this.restCard.isOpen || this.restGoal) return;
    const next = this.waypoints.shift() ?? null;
    this.wpNow = next;
    if (next) this.applyWaypoint(next);
    // 回り終えたら、いつもの注文の案内に戻す
    else if (this.delivery) this.guideTo(this.delivery.target);
  }

  private goToMark(no: number) {
    const d = this.deliveries.find((x) => x.order.no === no);
    if (!d) return;
    // 「行き先を足す」の間は、その受け取り・届け先を今の行き先の後に足す（2026-12-05 のユーザーの指定）
    if (this.mapOverlay.adding) {
      const spot = this.spotOf(d.target);
      this.addWaypoint({ x: spot?.x ?? d.target.x, z: spot?.z ?? d.target.z, no, phase: d.phase });
      return;
    }
    this.clearWaypoints();
    this.deliveries = [d, ...this.deliveries.filter((x) => x !== d)];
    this.routedByTap.add(no);
    this.goalLandmark = null;
    this.stopAtGoal = false;
    this.guideTo(d.target);
    this.mapNote = { text: L(`${d.phase === "pickup" ? "受け取り" : "届け先"}の${d.target.name}へ経路を引いた`, `Route set to ${d.phase === "pickup" ? "Pickup" : "Drop-off"}: ${placeName(d.target.name)}`), until: performance.now() + 4000 };
  }
  /** 地図の印を押して経路を引いた注文（案内が「経路を自動で引く」でなくても、受け取った後も届け先へ引く） */
  private routedByTap = new Set<number>();

  /** 行き先までの経路の線（地図・小地図。配達の草案 26 章）。1/4 秒ごとに引き直す */
  private routeLine(): number[] | null {
    const ride = this.ride;
    if (!ride?.plan || !ride.road) return null;
    const now = performance.now();
    if (this.routeCache && now - this.routeCache.t < 250 && this.routeCache.plan === ride.plan) return this.routeCache.path;
    const path = planPath(this.roads.net, ride.pos, ride.plan);
    // 今いる所から線を始める
    const p = ride.pose();
    path.unshift(p.x, p.z);
    this.routeCache = { t: now, plan: ride.plan, path };
    return path;
  }
  private routeCache: { t: number; plan: object; path: number[] } | null = null;

  /** 名所帳を開く: 今いる所からの距離と方角、行ったかどうか */
  openLandmarkBook() {
    const list = this.view.landmarks?.list ?? [];
    const p = this.ride?.road ? this.ride.pose() : this.anchor;
    const goal = this.ride?.goal;
    this.landmarkBook.open(
      list.map((lm) => ({
        lm,
        distance: Math.hypot(lm.x - p.x, lm.z - p.z),
        dir: compass(lm.x - p.x, lm.z - p.z),
        stamp: this.stamps.find((st) => st.poi === landmarkStampId(lm.id)) ?? null,
        goal: !!goal && this.goalLandmark === lm && goal.x === lm.x && goal.z === lm.z,
      })),
    );
  }

  /** 名所を行き先にする（経路は地図で選んだ行き先と同じに探す） */
  goToLandmark(lm: LandmarkData): boolean {
    this.goalLandmark = lm;
    this.restGoal = null;
    return this.ride?.setGoal(lm.x, lm.z) ?? false;
  }

  /** 地図・小地図に出す名所の印 */
  private landmarkMarks() {
    const list = this.view.landmarks?.list ?? [];
    const goal = this.ride?.goal;
    const out = list.map((lm) => ({ x: lm.x, z: lm.z, name: lm.name, visited: this.stampSet.has(landmarkStampId(lm.id)), goal: !!goal && goal.x === lm.x && goal.z === lm.z }));
    // 地区の寄る所の喫茶店（まだ開いていない地区だけ。配達の草案 36.7）
    for (const a of this.areaRules.areas) {
      if (this.areas.has(a.id) || !a.stop || !("cafe" in a.stop)) continue;
      const st = this.areaStop(a);
      if (st) out.push({ x: st.x, z: st.z, name: a.stopName, visited: false, goal: !!goal && Math.hypot(goal.x - st.x, goal.z - st.z) < 1 });
    }
    return out;
  }

  /** 止まった所が名所の区域のそば（名所の草案）なら、名所の立ち寄りにする */
  /** 配達の間に名所に寄ったか（実績。止まっている時に名所の区域の近く。1 秒ごと） */
  private noteLandmark() {
    const ride = this.ride;
    const list = this.view.landmarks?.list;
    const now = performance.now();
    if (!ride?.road || !list?.length || ride.speed > VISIT_SPEED || now - this.landmarkCheckAt < 1000) return;
    this.landmarkCheckAt = now;
    const p = ride.pose();
    for (const lm of list)
      if (!this.record.landmarks.has(lm.id) && arrivedAt(lm, p.x, p.y, p.z)) {
        this.record.landmarks.add(lm.id);
        void this.save();
      }
  }

  /** 実績（島の草案 6 章）の入力を集める */
  /** 自分の業者が丁目の数でいちばん多い地区の数（島の I4 a。経営していなければ 0） */
  private areasTop() {
    const m = this.market;
    const own = m?.own() ?? null;
    const points = this.deliveryArea?.points ?? [];
    let top = 0;
    if (own && m)
      for (const a of this.areaRules.areas) {
        const count = new Map<string, number>();
        for (const p of points) {
          if (this.areaRules.areaOf(p) !== a.id) continue;
          const o = m.ownerOf(p.name);
          if (o) count.set(o.name, (count.get(o.name) ?? 0) + 1);
        }
        const mine = count.get(own.name) ?? 0;
        if (mine > 0 && [...count].every(([k, v]) => k === own.name || v < mine)) top++;
      }
    return top;
  }

  private achievementList() {
    const m = this.market;
    const own = m?.own() ?? null;
    const points = this.deliveryArea?.points ?? [];
    const top = this.areasTop();
    return achievements({
      delivered: this.delivered,
      fast: this.record.fast,
      perfectDays: this.record.perfectDays,
      places: { done: points.filter((p) => this.record.places.has(p.name)).length, total: points.length },
      landmarks: { done: (this.view.landmarks?.list ?? []).filter((l) => this.record.landmarks.has(l.id)).length, total: this.view.landmarks?.list.length ?? 0 },
      regulars: Object.values(this.regulars).filter((n) => n >= REGULAR_AFTER).length,
      carrier: this.gear === "carrier" || !!own,
      ownCar: this.ownCar || !!own,
      opened: !!own,
      mid: !!own && kindOf(own.staff) !== "solo",
      areasTop: { top, total: this.areaRules.areas.length },
    });
  }

  private checkLandmark(t: number) {
    const ride = this.ride;
    const list = this.view.landmarks?.list;
    if (!ride?.road || this.stop || !list) return;
    const p = ride.pose();
    const ll = this.lastLandmark;
    if (ll && Math.hypot(ll.x - p.x, ll.z - p.z) > 150) this.lastLandmark = null;
    if (ride.speed > 0.3 || this.lastLandmark?.id === "*") return;
    // 着いた名所が 2 つ以上なら、行き先の名所、無ければ行き先の点が近い方
    let best: LandmarkData | null = null;
    let bestD = Infinity;
    for (const lm of list) {
      if (this.lastLandmark?.id === landmarkStampId(lm.id)) continue;
      if (Math.abs(lm.x - p.x) > 3000 || Math.abs(lm.z - p.z) > 3000) continue;
      if (!arrivedAt(lm, p.x, p.y, p.z, this.landmarkNearOf(lm))) continue;
      const d = lm === this.goalLandmark ? -1 : Math.hypot(lm.x - p.x, lm.z - p.z);
      if (d < bestD) {
        best = lm;
        bestD = d;
      }
    }
    if (best) {
      this.arriveLandmark(best, t);
      this.visitArea({ landmark: best.id });
    }
  }

  /**
   * サイクリングのチェックポイント（App Store の草案 6.3）: 名所のそばを通ったら（止まらなくてよい）取る。
   * 初めて取った時だけカットインを出して保存する。止まった時の立ち寄り（checkLandmark）は今まで通り
   */
  private checkCheckpoint() {
    const ride = this.ride;
    const list = this.view.landmarks?.list;
    const now = performance.now();
    if (!ride?.road || !list?.length || now - this.checkpointAt < 400) return;
    this.checkpointAt = now;
    const p = ride.pose();
    for (const lm of list) {
      const id = landmarkStampId(lm.id);
      if (this.stampSet.has(id)) continue;
      if (Math.abs(lm.x - p.x) > 600 || Math.abs(lm.z - p.z) > 600) continue;
      if (!arrivedAt(lm, p.x, p.y, p.z, this.landmarkNearOf(lm))) continue;
      this.stamps.push({ poi: id, name: lm.name, date: new Date().toLocaleDateString("sv-SE"), visits: 0, x: p.x, z: p.z, elevation: p.y, road: ride.pos.road, s: ride.pos.s });
      this.stampSet.add(id);
      const done = this.stamps.filter((x) => isLandmarkStamp(x.poi)).length;

      this.sound.play("checkpoint");
      this.hud.cutIn("チェックポイント", L(`${lm.name}  ${done} / ${list.length}${done === list.length ? "  すべて" : ""}`, `${nm(lm.name)}  ${done} / ${list.length}${done === list.length ? "  All" : ""}`), "checkpoint", { map: { marks: [{ x: lm.x, z: lm.z, shape: "pin" }] } });
      if (this.goalLandmark === lm) {
        this.goalLandmark = null;
        ride.setGoal(null);
      }
      void this.save();
      return;
    }
  }

  /** 名所の行き先から一番近い走る道の点（覚えておく） */
  private landmarkNearOf(lm: LandmarkData): { d: number; y: number } | null {
    let near = this.landmarkNear.get(lm.id);
    if (near === undefined) {
      const q = nearestOnNetwork(this.roads.net, lm.x, lm.z, true);
      const road = q && this.roads.net.roads.get(q.road);
      near = q && road ? { d: q.d, y: sampleRoad(road, q.s).y } : null;
      this.landmarkNear.set(lm.id, near);
    }
    return near;
  }

  private arriveLandmark(lm: LandmarkData, t: number) {
    const ride = this.ride!;
    const p = ride.pose();
    const id = landmarkStampId(lm.id);
    let st = this.stamps.find((x) => x.poi === id);
    if (st) st.visits++;
    else {
      st = {
        poi: id,
        name: lm.name,
        date: new Date().toLocaleDateString("sv-SE"),
        visits: 1,
        x: p.x,
        z: p.z,
        elevation: p.y,
        road: ride.pos.road,
        s: ride.pos.s,
      };
      this.stamps.push(st);
      this.stampSet.add(id);
    }
    if (this.goalLandmark === lm) {
      this.goalLandmark = null;
      ride.setGoal(null);
    }
    this.stop = { cafe: null, landmark: lm, t0: t };
    this.lastLandmark = { id, x: p.x, z: p.z };
    this.hud.toggleMenu(false);
    this.hud.root.classList.add("hidden");
    const all = this.view.landmarks?.list.length ?? 0;
    const done = this.stamps.filter((x) => isLandmarkStamp(x.poi)).length;
    this.stopPanel.show(st, this.stamps.length, { done, all });
    this.stopPanel.setExtras([]);
    void this.save();
  }

  /** 「出発」: 走行に戻る */
  depart() {
    if (!this.stop) return;
    // 名所を出たら、150m 走るまでほかの名所にも立ち寄りにしない（隣り合う名所: テレビ塔と大通公園など）
    const lm = this.stop.landmark;
    const ride = this.ride;
    if (lm && ride?.road) {
      const p = ride.pose();
      this.lastLandmark = { id: "*", x: p.x, z: p.z };
    }
    this.stop = null;
    this.stopPanel.hide();
    this.hud.root.classList.remove("hidden");
    this.smoothEye = null;
  }

  /** スタンプ帳の店から走る（記録は引き継ぐ） */
  startFrom(st: Stamp) {
    // サイクリングは開いた地区へだけ（前の版で取ったチェックポイント・スタンプが閉じた地区にある時）
    if (this.cyclingClosedAt(st.x, st.z)) {
      this.hud.flash(this.closedWarpNote(st.x, st.z), "hit");
      return;
    }
    this.depart();
    const r = this.ride;
    this.resume = {
      pos: { road: st.road, s: st.s, dir: 1, x: st.x, z: st.z },
      odometer: r?.odometer ?? 0,
      climb: r?.climb ?? 0,
      time: r?.time ?? 0,
      generator: this.view.world.generator,
    };
    this.lastCafe = { id: st.poi, x: st.x, z: st.z };
    this.lastLandmark = isLandmarkStamp(st.poi) ? { id: st.poi, x: st.x, z: st.z } : null;
    this.anchor = { x: st.x, z: st.z };
    this.ride = null;
    this.smoothEye = null;
    this.traffic.reset();
  }

  /** 指定した所の近くの走る道から走り始める（世界地図の「ワープ」と開発用）。記録と行き先は引き継ぐ */
  teleport(x: number, z: number) {
    this.depart();
    const r = this.ride;
    if (r) this.resume = { pos: null, odometer: r.odometer, climb: r.climb, time: r.time, generator: this.view.world.generator };
    // まだ走り始めていない（ワープを続けた）時は、前に引き継いだ行き先のまま
    if (r) this.carryGoal = r.goal ? { ...r.goal } : null;
    this.anchor = { x, z };
    this.ride = null;
    this.smoothEye = null;
    this.skySnap = true;
    this.traffic.reset();
  }

  private handleActions() {
    for (const a of this.input.take()) {
      const ride = this.ride;
      switch (a) {
        case "pause":
          this.paused = !this.paused;
          break;
        case "camera":
          this.camera = CAMERA_MODES[(CAMERA_MODES.indexOf(this.camera) + 1) % CAMERA_MODES.length];
          this.orbit.reset();
          this.smoothEye = null;
          this.hud.syncSettings({ camera: this.camera });
          break;
        case "watch":
          if (this.mode === "cycling") this.setWatching(!this.watching);
          break;
        case "choose-left":
          ride?.chooseDirection(-1);
          break;
        case "choose-straight":
          ride?.chooseDirection(0);
          break;
        case "choose-right":
          ride?.chooseDirection(1);
          break;
        case "lane-left":
          if (!this.tryYose(-1)) ride?.shiftLane(-LANE_TAP);
          break;
        case "lane-right":
          if (!this.tryYose(1)) ride?.shiftLane(LANE_TAP);
          break;
        case "look-left":
          this.player.lookBack(1);
          break;
        case "look-right":
          this.player.lookBack(-1);
          break;
        case "u-turn":
          this.player.lookBack(-1); // 対向車線の側を見てから回る
          ride?.uTurn();
          break;
        case "outfit":
          if (this.outfitPanel.isOpen) this.outfitPanel.close();
          else if (!this.driving) {
            this.pausedBeforeOutfit = this.paused;
            this.paused = true;
            this.hud.toggleMenu(false);
            this.hud.root.classList.add("hidden");
            this.outfitPanel.open(this.outfit, "rider");
          }
          break;
        case "map":
          this.toggleMap();
          break;
        case "pace-0":
        case "pace-1":
        case "pace-2":
        case "pace-3":
        case "pace-4":
          this.setPace(Number(a.slice(5)) as Pace);
          break;
        case "pace-up":
          this.setPace(Math.min(4, this.manual.pace + 1) as Pace);
          break;
        case "pace-down":
          this.setPace(Math.max(0, this.manual.pace - 1) as Pace);
          break;
      }
    }
    if (this.hud.chosen !== null) {
      this.ride?.choose(this.hud.chosen);
      this.hud.chosen = null;
    }
  }

  private tick(t: number) {
    requestAnimationFrame((tt) => this.tick(tt));
    // 眺める乗り方ではフレームレートを 30 に抑えられる（モック仕様 7.2）。走行は経った時間だけ進めるので速さは変わらない
    // 画質の省エネも 30 に抑える（src/render/quality.ts の maxFps）
    const fpsCap = qualityProfile(this.view.quality).maxFps ?? (this.watching && this.settings.fps30 ? 30 : null);
    if (fpsCap && t - this.lastDraw < 1000 / fpsCap - 2) return;
    this.lastDraw = t;
    const dtRaw = (t - this.lastT) / 1000;
    this.frameDt.push(t - this.lastT);
    if (this.frameDt.length > 20000) this.frameDt.splice(0, 10000);
    this.lastT = t;
    const dt = Math.min(0.1, Math.max(0, dtRaw));
    this.handleActions();
    if (!this.ride) this.place();
    // 閉じていた間の旅をまとめて進めている間は、描かずに計算だけする（冒険の草案 4.2）
    if (this.updateJourney()) return;
    this.updateWatching(t);
    // 配達中は、止まった所を喫茶店・名所の立ち寄りにしない（受け取り・受け渡しで止まるため）
    if (this.ride) this.updateStreetWork(this.ride);
    if (this.mode === "delivery") this.checkAreaVisit();
    if (this.delivery) this.checkDelivery();
    else if (!this.cardOffer?.ask) {
      this.checkCafe(t);
      // 名所の立ち寄り（回って眺める視点）はサイクリングだけ（配達の草案 28 章）
      if (this.mode === "cycling") {
        this.checkCheckpoint();
        this.checkLandmark(t);
      } else this.noteLandmark();
    }
    // 眺めている間の立ち寄り（冒険の距離が尽きて止まった所など）は、20 秒見せてから出発する（冒険の草案 4.1）
    if (this.watching && this.stop && !this.paused && t - this.stop.t0 > WATCH_STOP_MS) this.depart();
    this.sound.setMusic({ ...this.musicState(), rain: Math.round(this.view.env.rain * 10) / 10, snow: Math.round(this.view.env.snow * 10) / 10 }); // 雨・雪の音色（App Store の草案 7.11）
    this.sound.update({
      speed: this.ride?.speed ?? 0,
      surface: this.ride?.road?.surface ?? "paved",
      riding: !!this.ride && !this.paused && !this.stop && !document.hidden,
      traffic: this.paused || document.hidden ? 0 : this.trafficLoudness(),
      rain: document.hidden ? 0 : this.view.env.rain,
      vehicle: this.driving ? "car" : "bike",
      ...this.ambience(this.paused || document.hidden),
    });
    const ride = this.ride;
    this.manual.pedal = this.input.pedal;
    // 左右のボタン・キーを押し続けている間は、左右位置を動かし続ける（配達の草案 26 章）
    const lane = this.input.lane;
    if (lane && ride && !this.paused && performance.now() - this.input.laneSince > LANE_HOLD_MS) ride.shiftLane(lane * LANE_SPEED * dt);
    // 自転車店から出る間は止めておく（配達の草案 40 章）
    if (this.shopOut) this.manual.pedal = false;
    this.manual.brake = this.shopOut || this.stageGuide?.isOpen || this.input.brake || this.arriving || this.restBrake() || this.zoneBrake() || this.zoneHold || this.errandOn() || this.signalBrake() || this.carAheadBrake() ? 1 : 0;
    this.trainer.power.brake = this.manual.brake;
    this.updateTrainer();
    // 冒険の距離はトレーナー以外で走る時だけ使う（冒険の草案 0 章の 7）
    if (ride) ride.adventure = this.adventure?.active && ride.power !== this.trainer.power ? this.adventure : null;
    // まだ開いていない地区へは、自分だけ入れない（地区の開放の草案）
    if (ride) {
      ride.gate = this.areaGate();
      ride.onJunction = this.driving ? this.passedJunction : null;
      this.noteGate();
    }
    if (ride && !this.paused && !this.stop) {
      this.acc += dt * this.timeScale;
      let n = 0;
      const maxSteps = 24 * this.timeScale;
      while (this.acc >= DT && n < maxSteps) {
        // 脚と体力（配達の草案 14.2）: 手動では出せる出力を抑え、トレーナーでは減るだけ。眺める乗り方では使わない
        // 体力とペースの補助は配達の自転車だけ。サイクリングは補助なしの出力で走る（配達の草案 28 章）。車は体力をゆっくり使う（DRIVE_WATTS。2026-12-03 に 33 章から変えた）
        const work = this.mode === "delivery" && !this.driving;
        // 燃料が尽きたら走れない（D7b）
        // 体力が尽きると、車も 30km/h までしか出さない（2026-12-03。運転中も体力が減る）
        if (this.driving) ride.carTarget = this.carNow(this.driving).fuel > 0 ? CAR_PACE_KMH[Math.min(this.manual.pedal ? 2 : this.manual.pace, this.mode === "delivery" && this.stamina.bonk ? DRIVE_BONK_PACE : 4)] / 3.6 : 0;
        this.manual.cap = this.watching || !work ? Infinity : this.stamina.cap();
        // ペースの補助（配達の草案 26 章）: 手動で漕ぐ時だけ。漕ぐボタンは「ふつう」と同じ
        const assisted = ride.power === this.manual && !this.watching && work;
        // 脚・体力が尽きて出力が抑えられている間は、抑えた出力で走れるペースの補助と速さにする（30 章）
        const pace = effectivePace(this.manual.pedal ? 2 : this.manual.pace, this.manual.cp, this.manual.cap);
        ride.assist = assisted ? PACE_ASSIST[pace] : 1;
        const nominal = this.manual.pedal ? this.manual.setting : paceWatts(pace, this.manual.cp);
        ride.cruise = assisted && nominal > 0 ? (PACE_SPEED[pace] / 3.6) * Math.min(1, this.manual.cap / nominal) * snowBikeEffects(this.snowBike).speed : 0;
        ride.step(DT);
        // 車を運転している間も体力はゆっくり減る（DRIVE_WATTS。2026-12-03 のユーザーの指定）
        // 電動のアシストは、決めた速さまで脚・体力に数える出力を減らす（自転車・車を店で買う草案 2.1）
        if (!this.watching && work) this.stamina.update(ride.watts * snowBikeEffects(this.snowBike).legs * assistDrain(this.garage, ride.speed), DT, rainBikeEffects(this.rainBike).energy);
        else if (!this.watching && this.driving && this.mode === "delivery") this.stamina.update(ride.speed > 0.5 ? DRIVE_WATTS : 0, DT);
        this.acc -= DT;
        n++;
      }
      if (n >= maxSteps) this.acc = 0;
    }
    this.updateRecord();
    if (ride) {
      this.updateArrival(ride);
      this.updateWaypoints(ride);
      this.checkCarHits(ride);
      this.steerToZone();
      this.checkRest(ride);
      this.checkInterview(ride);
      this.updateCare(ride);
      this.updateRestAction();
      this.syncDrive();
      this.updateCar(ride, ride.road ? ride.pose() : null);
    }

    let eye = { x: this.anchor.x, y: this.view.heights.height(this.anchor.x, this.anchor.z) + 40, z: this.anchor.z };
    let target = { x: this.anchor.x + 10, y: eye.y - 5, z: this.anchor.z };
    let fov = 55;
    this.view.nearPlane = NEAR_DEFAULT;
    let pose: ReturnType<Ride["pose"]> | null = null;
    if (ride?.road) {
      pose = ride.pose();
      const aspect = this.view.camera.aspect;
      const c = cameraPose(this.camera, pose, aspect, (x, z) => this.view.surfaceHeight(x, z), this.driving === "truck" ? "truck" : !!this.driving);
      this.orbit.update(dt);
      if (this.orbit.active && !this.outfitPanel.isOpen) {
        const o = orbitView(c.eye, c.target, { x: pose.x, y: pose.y + 1.0, z: pose.z }, this.orbit.yaw, this.orbit.pitch, this.camera === "rider");
        c.eye = o.eye;
        c.target = o.target;
      }
      if (!this.smoothEye) this.smoothEye = { ...c.eye };
      const k = this.camera === "rider" ? 1 : 1 - Math.exp(-dt * 8);
      this.smoothEye.x += (c.eye.x - this.smoothEye.x) * k;
      this.smoothEye.y += (c.eye.y - this.smoothEye.y) * k;
      this.smoothEye.z += (c.eye.z - this.smoothEye.z) * k;
      eye = { ...this.smoothEye };
      if (this.camera !== "rider") eye.y = Math.max(eye.y, this.view.surfaceHeight(eye.x, eye.z) + 1.2);
      // 向きは遅らせない: 注視点を、遅れて追う目の位置から同じ向き・同じ距離に置く。
      // 注視点だけ先に動くと、左右へ寄った時に画面が一瞬回って見えた（ユーザーの指摘 2026-11-26）
      target = { x: this.smoothEye.x + (c.target.x - c.eye.x), y: this.smoothEye.y + (c.target.y - c.eye.y), z: this.smoothEye.z + (c.target.z - c.eye.z) };
      fov = c.fov;
      this.view.nearPlane = c.near ?? NEAR_DEFAULT;
      this.anchor = { x: pose.x, z: pose.z };
      if (this.outfitPanel.isOpen) {
        const r = this.outfitPanel.root.getBoundingClientRect();
        const portrait = innerWidth / innerHeight < 0.8;
        const share = portrait ? (innerHeight - r.top) / innerHeight : (innerWidth - r.left) / innerWidth;
        const s = showcaseView(this.player.group, aspect, share, 0.35 + this.orbit.yaw);
        eye = { x: s.eye.x + this.view.originX, y: s.eye.y, z: s.eye.z + this.view.originZ };
        target = { x: s.target.x + this.view.originX, y: s.target.y, z: s.target.z + this.view.originZ };
        fov = s.fov;
        this.view.nearPlane = NEAR_DEFAULT;
      }
    }
    // 立ち寄り中は店の外観を回る視点
    const st = this.stop;
    const sl = st?.landmark;
    if (st && sl) {
      // 名所の立ち寄り: 名所の周りをゆっくり回って見上げる
      const v = LANDMARK_VIEW[sl.kind] ?? { r: 70, eye: 25, look: 8 };
      const g = this.view.heights.height(sl.x, sl.z);
      const a = (t - st.t0) / 14000 + 0.6;
      const ex = sl.x + Math.cos(a) * v.r;
      const ez = sl.z + Math.sin(a) * v.r;
      eye = { x: ex, y: Math.max(g + v.eye, this.view.surfaceHeight(ex, ez) + 4), z: ez };
      target = { x: sl.x, y: g + v.look, z: sl.z };
      fov = 55;
      this.view.nearPlane = NEAR_DEFAULT;
      this.smoothEye = null;
    }
    if (st?.cafe) {
      const c = st.cafe;
      // 店の正面（道路側）を中心に左右へゆっくり回る
      const a = Math.atan2(c.fz, c.fx) + Math.sin((t - st.t0) / 9000) * 1.1;
      const R = 22;
      const ex = c.x + Math.cos(a) * R;
      const ez = c.z + Math.sin(a) * R;
      eye = { x: ex, y: Math.max(c.top + 6, this.view.surfaceHeight(ex, ez) + 3), z: ez };
      target = { x: c.x, y: c.top + 2.2, z: c.z };
      fov = 50;
      this.view.nearPlane = NEAR_DEFAULT;
      this.smoothEye = null;
    }
    // 自転車店から出る間は店先を斜めから見る（配達の草案 40 章）
    const shop = pose && ride && !this.driving ? this.shopOutView(this.paused ? 0 : dt, pose) : null;
    if (shop) {
      eye = shop.eye;
      target = shop.target;
      fov = 50;
      this.view.nearPlane = NEAR_DEFAULT;
    }
    this.updateSky(dt);
    this.updateTraffic(dt, pose);
    // 店の中（自転車・車を店で買う草案 S3）: 交通は動かしたまま、町は描かず（読み込みだけ回す）、店の中の部屋を描く
    const inside = this.shopInside();
    if (inside !== this.shopWas) this.shopMoved(inside);
    if (inside) {
      this.view.frame(eye, target, fov, undefined, false);
      this.drawShop(dt);
      this.updateHud(t);
      return;
    }
    // 「横」が当たった時の小さい揺れ（配達の草案 39 章。動きを減らす設定では無し）
    const sh = this.view.yoseFx.shake();
    eye = { x: eye.x + sh.x, y: eye.y + sh.y, z: eye.z + sh.z };
    target = { x: target.x + sh.x, y: target.y + sh.y, z: target.z + sh.z };
    // 町並みの世界の日（建て替えと工事）と、経営している会社の事務所（町並みの草案 3・5 章）
    const rb = this.view.realBuildings;
    rb?.setTown(this.worldToday(), this.offices.update(this.market, rb.data, this.worldToday()));
    rb?.setSignGlow(1 - this.view.env.daylight);
    this.view.frame(eye, target, fov, () => {
      const env = this.view.env;
      const lights = 2.2 * Math.max(1 - env.daylight, env.mist * 0.7);
      // 近くの配達員は人の形で描き、その分の箱の形を隠す（配達の草案 30 章）
      this.view.npcRiders.update(this.traffic, this.view.originX, this.view.originZ, this.anchor.x, this.anchor.z, this.paused ? 0 : dt, !!pose);
      this.view.yoseFx.update(this.paused ? 0 : dt, this.traffic, this.view.originX, this.view.originZ);
      // ほかの人の影（島でほかの人と走る草案 3 章）: 走っている間は位置を溜めて送り、近くの影を描く
      if (this.riderLink && this.remoteRiders) {
        const now = Date.now();
        const r = this.ride;
        const riding = !!r?.road && !this.paused && !this.watching && !this.title.visible;
        this.riderLink.tick(now, riding ? r!.pose() : null, r?.speed ?? 0, riding, this.trackHead());
        // 今走っているほかの人がいる間は影を出さない（島で一緒に走る草案 O14）
        const live = this.together && this.together.count() > 1;
        this.remoteRiders.update(live ? [] : this.riderLink.ghosts(now), this.view.originX, this.view.originZ, this.anchor.x, this.anchor.z, this.paused ? 0 : dt);
      }
      // 島で一緒に走る（島で一緒に走る草案）: 動きを送り、今走っているほかの人を描く
      if (this.together && this.togetherView) {
        const r = this.ride;
        const riding = !!r?.road && !this.paused && !this.watching && !this.title.visible;
        const t = performance.now();
        this.together.tick(t, this.settings.others && !document.hidden, this.togetherLook(), riding ? this.togetherSelf(r!) : null);
        this.togetherNow = this.settings.others ? this.together.poses(t) : [];
        this.togetherView.update(this.togetherNow, this.view.originX, this.view.originZ, this.anchor.x, this.anchor.z, this.paused ? 0 : dt);
      }
      this.view.trafficView.update(this.traffic, this.view.originX, this.view.originZ, lights, eye.x, eye.z, this.view.npcRiders.drawn);
      this.drawPeople(pose);
      this.view.handoff.update(this.handoffMarks(pose), this.view.originX, this.view.originZ, this.paused ? 0 : dt);
      this.updateAddressSigns(pose, t);
      this.updateRestStops(pose, t);
      // 掘割の擁壁とアンダーパスの天井（北海道の世界。道が読み込まれた・遠くへ動いた時だけ作り直す）
      if (this.view.world.local && pose) this.view.cutWalls.update(this.roads.net.roads.values(), this.view.heights, this.view.originX, this.view.originZ, pose.x, pose.z, this.roads.net.version);
      this.view.restStops.pulse(t / 1000);
      this.view.realPoles?.setLights(lights);
      this.player.group.visible = !!pose && !this.driving;
      if (pose && this.driving) this.playerCar.update(pose.x - this.view.originX, pose.y, pose.z - this.view.originZ, pose.dx, pose.dz, pose.grade);
      if (shop && !shop.riding) this.player.walk(this.paused ? 0 : dt, shop.at.x - this.view.originX, shop.at.y, shop.at.z - this.view.originZ, shop.at.dx, shop.at.dz, shop.walked, (x, z) => this.view.groundHeight(x + this.view.originX, z + this.view.originZ));
      else if (pose && ride && !this.driving) {
        this.player.cadenceOverride = ride.power === this.trainer.power ? this.trainer.cadenceRpm : null;
        this.player.update(
          this.paused ? 0 : dt,
          pose.x - this.view.originX,
          pose.y + ride.hopHeight,
          pose.z - this.view.originZ,
          pose.dx,
          pose.dz,
          pose.grade,
          ride.speed,
          ride.watts,
          ride.odometer,
          this.camera === "rider" && !this.outfitPanel.isOpen,
        );
      }
    });
    this.updateHud(t);
  }

  private updateHud(t: number) {
    // 10 秒ごとに保存する
    if (this.ride && t - this.saveT > 10000) {
      this.saveT = t;
      void this.save();
    }
    // 眺める乗り方では操作がなければ 5 秒で HUD を消す（M4 で仕上げる）
    this.hud.setVisible(!this.watching || performance.now() - this.input.lastActivity < 5000 || this.hud.menuOpen);
    if (t - this.hudT < 100) return;
    this.hudT = t;
    const ride = this.ride;
    this.status.hidden = !!ride;
    if (!ride) {
      this.status.textContent = L(`道路を生成中（残り ${this.roads.pending} 区画）`, `Generating roads (${this.roads.pending} blocks left)`);
      return;
    }
    const road = ride.road;
    const pose = road ? ride.pose() : null;
    const goal = ride.goal;
    const goalDistance = goal && pose ? Math.hypot(goal.x - pose.x, goal.z - pose.z) : null;
    const gl = this.goalLandmark;
    const goalName = gl && goal && goal.x === gl.x && goal.z === gl.z ? gl.name : null;
    // 小地図（10 回／秒）と世界地図の表示
    if (pose && t - this.minimapT > 100) {
      this.minimapT = t;
      // 地図で出していない物は、小地図にも出さない（2026-12-03 のユーザーの指定）。行き先の名所は出す
      const on = (k: Parameters<MapOverlay["shown"]>[0]) => this.mapOverlay.shown(k);
      this.minimap.draw({
        roads: this.roads.roadEntries(),
        pois: on("shop") ? this.roads.pois.values() : [],
        ridden: this.ridden,
        stamped: this.stampSet,
        x: pose.x,
        z: pose.z,
        dx: pose.dx,
        dz: pose.dz,
        goal,
        landmarks: this.landmarkMarks().filter((l) => l.goal || on("spot")),
        work: on("work") ? this.workMarks() : [],
        targets: this.deliveryMarks(),
        route: this.routeLine(),
        rests: this.restStops.filter((r) => on(r.kind === "vending" ? "vending" : "shop")),
        plants: on("plant") ? this.plantMarks() : [],
        // パトカー（赤い☆。2026-12-03 のユーザーの指定）。配達で、絞り込みに関わらず出す
        police: this.mode === "delivery" ? this.traffic.vehicles.filter((v) => v.type === "police") : [],
        others: this.togetherNow.map((p) => ({ x: p.x, z: p.z, color: p.look.company?.color ?? "#d9dde2" })),
        crew: this.mode === "delivery" ? this.crewMarks() : [],
        interviews: this.interviewSpots(),
        online: this.settings.others ? (this.together?.count() ?? 0) : 0,
      });
      this.warnLowEnergy(pose);
      this.warnCare(pose);
      this.updateCargo();
      if (this.startNote && !this.hud.root.classList.contains("hidden") && !this.omakaseReport.isOpen) {
        this.hud.flash(this.startNote, "ok");
        this.startNote = "";
      }
    }
    this.hud.showOutfitTile(!this.driving);
    // 店の札がほかの事で閉じたら、店から開いた自転車の見た目の画面も閉じる
    if (this.outfitShop && !this.restCard.isOpen) this.outfitPanel.close();
    if (this.mapOverlay.isOpen) {
      this.mapOverlay.setAddButton(this.mode === "delivery", L(`地図か受け取り・届け先の印を押すと、今の行き先の後に足す（${this.waypointCount()} / ${WAYPOINT_MAX}）`, `Tap the map or a pickup/drop-off mark to add it after your destination (${this.waypointCount()} / ${WAYPOINT_MAX})`));
      this.mapOverlay.setInfo(
        goalDistance !== null ? L(`${goalName ?? "行き先"}まで 直線 ${(goalDistance / 1000).toFixed(1)} km${ride.plan ? "" : "（経路を探索中）"}`, `${goalName ? placeName(goalName) : "Destination"}: ${(goalDistance / 1000).toFixed(1)} km straight${ride.plan ? "" : " (finding a route)"}`) : ride.goalReached ? "行き先に着いた" : "地図を押すと行き先を指定",
        !!goal,
        this.mapNote && performance.now() < this.mapNote.until ? this.mapNote.text : "",
      );
    }
    if (this.adventurePanel.isOpen && t - this.trainerPanelT > 500) this.adventurePanel.updateSummary(this.adventureView());
    const onTrainer = ride.power === this.trainer.power;
    if (this.trainerPanel.isOpen && t - this.trainerPanelT > 500) {
      this.trainerPanelT = t;
      this.refreshTrainer();
    }
    this.updateDeliveryStrip(ride.time);
    if (this.market && t - this.marketT > 1000) {
      this.marketT = t;
      if (this.market.update(this.worldToday(), this.nowMs()) > 0) this.companyPanel.refresh();
      // 締めた日に順位を抜いた・丁目を取った時だけカットイン（経営と縄張り争いの草案 4.2）
      const fresh = this.market.fresh.splice(0);
      const hit = fresh.find((n) => n.kind === "rank" && n.text.includes("抜いた")) ?? fresh.find((n) => n.kind === "took");
      if (hit) this.hud.cutIn(hit.kind === "rank" ? "順位" : "縄張り", newsText(hit.text), "rivalry", hit.kind === "rank" ? { art: "podium" } : this.chomeScene(hit.chomes ?? []));
      this.checkClosed();
      this.checkAway();
      // 便の画面のトラックの様子（5 秒ごと）
      if (t - this.freightT > 5000) {
        this.freightT = t;
        this.companyPanel.refreshFreight();
      }
    }
    this.updateApp(ride.time);
    this.hud.update({
      speed: ride.speed,
      // トレーナーでは機器から受けた出力の 3 秒の平均（カーブの手前の自動減速で物理に渡す出力が 0 の間も）
      watts: onTrainer ? this.trainer.power.average : ride.watts,
      cadence: this.trainer.hasTrainer ? this.trainer.cadenceRpm : null,
      heartRate: this.trainer.heartRate,
      trainerNote: this.trainerNote(),
      onTrainer,
      adventure: this.adventure?.active ? this.adventure.balance : null,
      adventureNote: ride.blocked ? "冒険の距離が無い（運動の記録を取り込むと増える）" : null,
      grade: ride.grade,
      odometer: ride.odometer,
      climb: ride.climb,
      time: ride.time,
      roadName: road?.name ?? "",
      ...this.whereNow(pose),
      elevation: road ? sampleRoad(road, ride.pos.s).y : 0,
      autoBrake: ride.autoBrake > 0,
      upcoming: ride.upcoming,
      // 走っていても U ターンできる（減速してから回る。配達の草案 27 章）
      canUTurn: !this.watching && !!ride.road && !ride.uTurnPending,
      watching: this.watching,
      paused: this.paused,
      goalDistance,
      goalName: goalName && placeName(goalName),
      pace: !this.watching && ride.power === this.manual ? this.manual.pace : null,
      // 「休む」（配達している時。店の段から。車でも出す: 2026-12-03 のユーザーの指定）
      rest: this.mode === "delivery" && !!this.feat.shops && !this.watching && !this.shopOut && !this.restAction,
      // 脚が尽きて抑えている間に実際に走れるペース（選んだペースより遅い時だけ）
      paceCapped: !this.watching && ride.power === this.manual && this.mode === "delivery" ? this.cappedPace() : null,
      // 自分の車では、2 本の棒を燃料と車のいちばん傷んだ所にする（D7b）
      legs: this.watching || this.mode === "cycling" ? null : this.driving ? this.carNow(this.driving).fuel / TANK[this.driving] : this.stamina.legsShare,
      energy: this.watching || this.mode === "cycling" ? null : this.driving ? worstCarPart(this.carNow(this.driving)).share : this.stamina.energyShare,
      care: this.mode === "delivery" ? worstPart(this.care).share : null,
      // 車でも体力の棒を 3 本目に出す（2026-12-03 のユーザーの指定）
      driveEnergy: this.driving && this.mode === "delivery" && !this.watching ? this.stamina.energyShare : null,
      hour: this.view.env.hour,
      weekday: this.forceSky?.hour !== undefined || this.clockMode === "fixed" ? null : weekdayText(worldDay(Date.now() + this.clockOffset).weekday),
      weather: WEATHER_LABELS[this.weatherNow.kind],
    });
  }
}
