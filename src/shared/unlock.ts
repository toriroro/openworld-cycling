// 段で開く仕組み（2026-12-02 のユーザーの決定。開放の草案 docs/history/specs/2026-12-02-unlock-draft.md）。
// はじめは配達と町を走ることだけにし、遊びの要素を順に出す:
//   配達 → 困りごと（町の人の頼み事・自転車店の修理・牛丼屋などの店） → 配達圏を広げる（地区） → 商圏（順位・縄張り・速報）
//   → 所属するかどうかを選ぶ → 運送業で島を成り上がる（経営・段の道筋・実績） → 開業 → 業態を選ぶ（運輸・便）
// 段は保存し、下がらない（所持金が減っても隠し直さない）。純粋な関数（後でサーバーでも同じ計算をするため）。

/** 段（数が大きいほど先） */
export const STAGE = {
  /** 配達と町を走ることだけ */
  deliver: 0,
  /** 困りごと: 頼み事・自転車店・食べる店・装備 */
  trouble: 1,
  /** 配達圏を広げる: 地区を開く・今日の目当て */
  areas: 2,
  /** 商圏: 順位・縄張り・速報・景況 */
  turf: 3,
  /** 所属するかどうかを選ぶ */
  join: 4,
  /** 運送業で成り上がる: 経営（開業の条件）・段の道筋・実績・中古の軽自動車 */
  rise: 5,
  /** 開業した */
  open: 6,
  /** 業態を選ぶ: 島内の運輸・長距離の便・工場と倉庫・順位の業態のタブ */
  lines: 7,
} as const;
export type Stage = (typeof STAGE)[keyof typeof STAGE];
export const STAGE_MAX: Stage = STAGE.lines;

/** 段へ進む条件【初期値】 */
export const UNLOCK_AT = {
  /** 困りごと: 届けた件数。または体力・自転車がこれより減った時（困りごとが先に起きたら先に開く） */
  trouble: 3,
  troubleEnergy: 0.4,
  troubleCare: 0.5,
  /** 配達圏: 届けた件数（地区の AREA_AT の 1 つ目と同じにする） */
  areas: 6,
  /** 商圏: 開いた地区の数（はじめの地区を含む） */
  turfAreas: 3,
  /** 所属の問いかけ: 届けた件数 */
  join: 15,
} as const;

export interface UnlockInput {
  delivered: number;
  /** 開いた地区の数（はじめの地区を含む） */
  areasOpen: number;
  /** 体力 (0〜1) */
  energy: number;
  /** 自転車のいちばん傷んだ所 (0〜1) */
  care: number;
  /** 所属の問いかけに答えた（業者に入った・一人で続けると選んだ） */
  joinAnswered: boolean;
  /** 業者を経営している */
  owns: boolean;
  /** 経営している業者が中堅以上 */
  mid: boolean;
}

/** 今の状態から届く段（前の段より下げない） */
export function nextStage(prev: number, i: UnlockInput): Stage {
  let s: number = STAGE.deliver;
  if (i.delivered >= UNLOCK_AT.trouble || i.energy < UNLOCK_AT.troubleEnergy || i.care < UNLOCK_AT.troubleCare) s = STAGE.trouble;
  if (s >= STAGE.trouble && i.delivered >= UNLOCK_AT.areas) s = STAGE.areas;
  if (s >= STAGE.areas && i.areasOpen >= UNLOCK_AT.turfAreas) s = STAGE.turf;
  if (s >= STAGE.turf && i.delivered >= UNLOCK_AT.join) s = STAGE.join;
  if (s >= STAGE.join && i.joinAnswered) s = STAGE.rise;
  // 開業・中堅は段の途中でも（前の保存・開発の操作で先に起きていても）そこまで進める
  if (i.owns) s = Math.max(s, STAGE.open);
  if (i.owns && i.mid) s = STAGE.lines;
  return clampStage(Math.max(prev, s));
}

/** 段の無かった保存: 今の状態から決める。所属の問いかけは、件数が届いていれば答えたことにする（もう遊んでいる人に問わない） */
export function stageFromLegacy(i: Omit<UnlockInput, "joinAnswered">): Stage {
  return nextStage(STAGE.deliver, { ...i, joinAnswered: i.delivered >= UNLOCK_AT.join });
}

export const clampStage = (n: number): Stage => Math.max(0, Math.min(STAGE_MAX, Math.floor(Number.isFinite(n) ? n : 0))) as Stage;

/** 段で出し分ける物 */
export interface Features {
  /** 町の人の頼み事（旗の家・小地図と地図の印） */
  requests: boolean;
  /** 店（自販機・食べる店・自転車店。地図の店・自販機の絞り込み）と、メニューの「装備」 */
  shops: boolean;
  /** 地区を開く（配達アプリの帯・地図の地区の色）と今日の目当て */
  areas: boolean;
  /** 順位・縄張り（地図の絞り込み・今いる丁目の持ち主）・速報・ニュースの景況 */
  turf: boolean;
  /** 所属の問いかけ・順位の「入る」 */
  join: boolean;
  /** 経営（開業の条件）・段の道筋・実績・中古の軽自動車 */
  company: boolean;
  /** 島内の運輸・長距離の便・工場と倉庫の印・順位の業態のタブ */
  lines: boolean;
}

export function featuresAt(stage: number): Features {
  return {
    requests: stage >= STAGE.trouble,
    shops: stage >= STAGE.trouble,
    areas: stage >= STAGE.areas,
    turf: stage >= STAGE.turf,
    join: stage >= STAGE.join,
    company: stage >= STAGE.rise,
    lines: stage >= STAGE.lines,
  };
}

/** 全部を出す（開発の確かめ。?unlock=all） */
export const ALL_FEATURES: Features = featuresAt(STAGE_MAX);

/** 段に進んだ時の知らせ（カットインの見出しと中身。画面の文言の決め事: 短く事実で） */
export const STAGE_NOTICE: Record<Exclude<Stage, 0 | 6>, { title: string; text: string; titleEn: string; textEn: string }> = {
  1: { title: "町の頼み事・店", text: "旗の家の頼み事を受けられる。自転車店で修理、食べる店で体力が戻る", titleEn: "Requests and shops", textEn: "Take requests at flagged houses. Repair at the bike shop, eat to restore energy" },
  2: { title: "配達圏を広げる", text: "届けた件数で地区が開く。開いた地区へ通れて、注文も来る", titleEn: "Wider delivery area", textEn: "Deliveries open new areas. You can ride there and get orders there" },
  3: { title: "商圏", text: "島の出前アプリが丁目を取り合っている。メニューの「順位」で見られる", titleEn: "Market areas", textEn: "Island delivery apps compete for blocks. See Rankings in the menu" },
  4: { title: "所属", text: "配達する出前アプリを選べる", titleEn: "Affiliation", textEn: "Choose the delivery app you ride for" },
  5: { title: "運送業", text: "開業して業者を興せる。メニューの「経営」に条件がある", titleEn: "Carrier business", textEn: "Start your own carrier. Conditions are under Business in the menu" },
  7: { title: "業態", text: "島内の運輸・長距離の便を始められる", titleEn: "Business lines", textEn: "Island freight and long-haul runs are open" },
};
