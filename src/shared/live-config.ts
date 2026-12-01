// アプリ内更新の 1 層目: 設定とお知らせ（アプリ内更新の草案 1.1）。サーバーの GET /api/config が返し、端末は既定の値に重ねる。
// 取れない時は最後に取れた物、それも無ければ既定の値を使い、遊びは止めない。
// 注文・お金の計算に効く数値はここで変えない（端末とサーバーで同じ結果を出すため。草案 1.1）。

export interface LiveNotice {
  id: string;
  ja: string;
  en?: string;
  /** 出す期間（Unix ミリ秒）。無ければ期限なし */
  from?: number;
  until?: number;
}

export interface LiveConfig {
  /** 機能の入・切。名前の無い機能は呼ぶ側の既定のまま */
  flags: Record<string, boolean>;
  notices: LiveNotice[];
  /** これより前に作った一式（ビルドの時刻、Unix ミリ秒）は古すぎるので読み込み直しを求める。null なら求めない */
  minBuild: number | null;
}

export const DEFAULT_LIVE_CONFIG: LiveConfig = { flags: {}, notices: [], minBuild: null };

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.length > 0 ? v.slice(0, max) : undefined);

/** サーバー・保存から来た物を確かめて形を整える。知らない項目・壊れた項目は捨てる（古いアプリでも新しい設定を読めるように） */
export function parseLiveConfig(raw: unknown): LiveConfig {
  if (!raw || typeof raw !== "object") return DEFAULT_LIVE_CONFIG;
  const r = raw as Record<string, unknown>;
  const flags: Record<string, boolean> = {};
  if (r.flags && typeof r.flags === "object")
    for (const [k, v] of Object.entries(r.flags as Record<string, unknown>)) if (typeof v === "boolean" && k.length <= 64) flags[k] = v;
  const notices: LiveNotice[] = [];
  if (Array.isArray(r.notices))
    for (const n of r.notices.slice(0, 20)) {
      if (!n || typeof n !== "object") continue;
      const o = n as Record<string, unknown>;
      const id = str(o.id, 64);
      const ja = str(o.ja, 200);
      if (!id || !ja) continue;
      const en = str(o.en, 300);
      const from = num(o.from);
      const until = num(o.until);
      notices.push({ id, ja, ...(en ? { en } : {}), ...(from !== undefined ? { from } : {}), ...(until !== undefined ? { until } : {}) });
    }
  return { flags, notices, minBuild: num(r.minBuild) ?? null };
}

/** いま出すお知らせ（期間の中で、閉じていない物） */
export function activeNotices(c: LiveConfig, now: number, dismissed: ReadonlySet<string> = new Set()): LiveNotice[] {
  return c.notices.filter((n) => !dismissed.has(n.id) && (n.from === undefined || now >= n.from) && (n.until === undefined || now < n.until));
}

/** 機能の入・切。設定に無ければ fallback */
export function flagOn(c: LiveConfig, name: string, fallback: boolean): boolean {
  return c.flags[name] ?? fallback;
}

/** 今の一式（ビルドの時刻）が設定の下限より古いか */
export function buildTooOld(c: LiveConfig, buildTime: number): boolean {
  return c.minBuild !== null && buildTime > 0 && buildTime < c.minBuild;
}

/** 公開中の版（/version.json）の形 */
export interface BuildInfo {
  id: string;
  time: number;
}

export function parseBuildInfo(raw: unknown): BuildInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 64);
  const time = num(r.time);
  return id && time !== undefined ? { id, time } : null;
}

/** 公開中の版が今の版と違い、しかも新しいか（開発中の版 "dev" では出さない） */
export function newerBuild(current: BuildInfo, published: BuildInfo | null): boolean {
  return !!published && current.id !== "dev" && published.id !== current.id && published.time > current.time;
}
