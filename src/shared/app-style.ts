// 出前アプリの得意（アプリの奪い合いの草案 13 章。2026-12-03 のユーザーの指定）:
// アプリごとに、配達アプリに届く注文の混ざり方を変える（都心の出前・個人の頼み事・遠距離・島全般）。
// 独立した自分のアプリは、届けた注文の種類から得意が決まる（styleFromCounts）。
// DOM・Three.js に依存しない純粋な関数（後でサーバーでも同じ計算をするため。配達の草案 7.1）。分岐に sin などは通さない。

/** 得意 */
export type AppStyle = "city" | "errand" | "far" | "island";
export const APP_STYLES: readonly AppStyle[] = ["city", "errand", "far", "island"];
export const isAppStyle = (v: unknown): v is AppStyle => typeof v === "string" && (APP_STYLES as readonly string[]).includes(v);

export const APP_STYLE_LABELS: Record<AppStyle, { ja: string; en: string }> = {
  city: { ja: "都心の出前", en: "Downtown meals" },
  errand: { ja: "個人の頼み事", en: "Personal errands" },
  far: { ja: "遠距離", en: "Long distance" },
  island: { ja: "島全般", en: "Island-wide" },
};

/**
 * 得意ごとの注文の混ざり方【初期値】（自転車の注文。車の荷・常連の店は今のまま）
 * - gap: 注文の届く間隔の倍率（小さいほど多い）
 * - gridOnly: 受け取り・届け先を市街地の碁盤の中だけにする
 * - errand: 頼み事（買い物・忘れ物・急ぎの書類）にする割合
 * - far: 遠い届け先の小包にする割合（慣れるまでの段を過ぎてから）
 * - outer: 届け先を碁盤の外（なぎさ町・森・岬など）から選ぶ割合
 */
export const APP_STYLE_RULES: Record<AppStyle, { gap: number; gridOnly: boolean; errand: number; far: number; outer: number }> = {
  city: { gap: 0.85, gridOnly: true, errand: 0, far: 0, outer: 0 },
  errand: { gap: 1, gridOnly: false, errand: 0.6, far: 0, outer: 0 },
  far: { gap: 1.25, gridOnly: false, errand: 0, far: 0.6, outer: 0.3 },
  island: { gap: 1, gridOnly: false, errand: 0.15, far: 0.15, outer: 0.5 },
};

/** 遠い届け先の小包の距離 (m)【初期値】 */
export const FAR_DROP_RANGE: [number, number] = [1800, 4000];
/** 遠距離に数える道のり（直線 m）【初期値】 */
export const FAR_DISTANCE = 1800;

/** 始めの出前アプリ 4 つの得意（economy.ts の APP_LINEUP の並び: 大手・大手・中堅・中堅） */
export const LINEUP_STYLES: readonly AppStyle[] = ["city", "island", "errand", "far"];

/** 新しく出るアプリの得意: 開いているアプリに無い得意を先に（全部あれば始めの並びの順で回す） */
export function nextStyle(open: readonly (AppStyle | undefined)[], serial: number): AppStyle {
  const missing = LINEUP_STYLES.filter((s) => !open.includes(s));
  return missing.length ? missing[0] : LINEUP_STYLES[serial % LINEUP_STYLES.length];
}

/**
 * 届けた注文の種類（得意の数え方）: 頼み事 → 個人の頼み事、小包 → 遠距離、受け取りか届け先が碁盤の外 → 島全般、
 * 碁盤の中で遠い（FAR_DISTANCE 以上）→ 遠距離、ほか（碁盤の中の出前）→ 都心の出前。車の荷（cargo・moving・supply）は数えない（null）
 */
export function classifyOrder(o: { kind: string; distance: number }, outside: boolean): AppStyle | null {
  if (o.kind === "forgot" || o.kind === "shopping" || o.kind === "papers") return "errand";
  if (o.kind === "cargo" || o.kind === "moving" || o.kind === "supply") return null;
  if (o.kind === "parcel") return "far";
  if (outside) return "island";
  return o.distance >= FAR_DISTANCE ? "far" : "city";
}

/** 得意が決まる件数と割合【初期値】: 直近の件数が min 以上で、いちばん多い種類が share 以上なら、それが得意。足りなければ null（得意なし） */
export const STYLE_FROM = { min: 20, share: 0.4 };

/** 独立した自分のアプリの得意（届けた注文の種類の件数から）。いちばん多い種類の割合も返す */
export function styleFromCounts(counts: Partial<Record<AppStyle, number>>): { style: AppStyle | null; share: number; total: number } {
  let total = 0;
  let best: AppStyle | null = null;
  let top = 0;
  for (const s of APP_STYLES) {
    const n = Math.max(0, counts[s] ?? 0);
    total += n;
    if (n > top) {
      top = n;
      best = s;
    }
  }
  const share = total ? top / total : 0;
  return { style: total >= STYLE_FROM.min && share >= STYLE_FROM.share ? best : null, share, total };
}

/** 得意の上乗せ【初期値】: 自分のアプリの得意に合う注文は報酬 bonus 倍（10 円単位に丸める） */
export const STYLE_BONUS = 1.1;
export function styleReward(reward: number, style: AppStyle | null | undefined, cls: AppStyle | null): number {
  return style && cls === style ? Math.round((reward * STYLE_BONUS) / 10) * 10 : reward;
}
