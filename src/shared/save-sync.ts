// 端末の保存とサーバーの保存の同期の判断（2026-12-06 のユーザーの指定。docs/online.md の「セーブの同期」）。
// - いつ送るか（遊んでいる間はできるだけ送る。配達・お金が動いた後は早めに送る）
// - 食い違った時、どちらが新しいか（新しい方を勧める）
// - 選ぶ画面に出す中身の要点（所持金・届けた件数・走った距離・保存の日時）
// DOM・ブラウザの API に依存しない純粋な関数（tests/save-sync.test.ts）。

import { CLOUD_WORLDS, type CloudDoc, type CloudWorld } from "./online.ts";

// ---- 中身の要点 ----

export interface WorldSummary {
  world: CloudWorld;
  /** 走った距離（m） */
  odometer: number | null;
  money: number | null;
  delivered: number | null;
  /** 保存した時刻（ms。読めなければ 0） */
  savedAt: number;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** 保存一式の世界ごとの要点。読めない項目は null */
export function summarizeDoc(d: CloudDoc): WorldSummary[] {
  const out: WorldSummary[] = [];
  for (const w of CLOUD_WORLDS) {
    const s = d.worlds[w] as { odometer?: unknown; savedAt?: unknown; work?: { money?: unknown; delivered?: unknown } } | undefined;
    if (!s || typeof s !== "object") continue;
    const at = typeof s.savedAt === "string" ? Date.parse(s.savedAt) : NaN;
    out.push({ world: w, odometer: num(s.odometer), money: num(s.work?.money), delivered: num(s.work?.delivered), savedAt: Number.isFinite(at) ? at : 0 });
  }
  return out;
}

/** 保存一式の中で、いちばん新しい保存の時刻（ms。無ければ 0） */
export function docSavedAt(d: CloudDoc): number {
  let t = 0;
  for (const s of summarizeDoc(d)) t = Math.max(t, s.savedAt);
  return t;
}

/** 進み具合（世界をまたいだ合計）。早めに送るかの判断と、日時が近い時の比べに使う */
export interface Progress {
  delivered: number;
  money: number;
  odometer: number;
}

export function docProgress(d: CloudDoc): Progress {
  const p: Progress = { delivered: 0, money: 0, odometer: 0 };
  for (const s of summarizeDoc(d)) {
    p.delivered += s.delivered ?? 0;
    p.money += s.money ?? 0;
    p.odometer += s.odometer ?? 0;
  }
  return p;
}

/** サーバーの方がこの差より多く走っていれば、先に進んでいるとみなす（m。同じ端末の送り遅れは数十 m） */
export const AHEAD_ODOMETER_M = 100;

/**
 * サーバーの保存が、この端末の保存より先に進んでいるか（ほかの端末で遊んだ）。届けた件数が多いか、走った距離が AHEAD_ODOMETER_M より長い。
 * 進んでいなければ、食い違って見えてもこの端末の保存を正としてサーバーを上書きし、選ぶ画面を出さない
 * （2026-12-06 のユーザーの指定「端末のセーブを正として上書きしていく。サーバーが遅れている時に上書きするかをいちいち出さない」）
 */
export function serverAhead(local: CloudDoc, server: CloudDoc): boolean {
  if (Object.keys(server.worlds).length === 0) return false;
  if (Object.keys(local.worlds).length === 0) return true;
  const lp = docProgress(local);
  const sp = docProgress(server);
  return sp.delivered > lp.delivered || sp.odometer > lp.odometer + AHEAD_ODOMETER_M;
}

// ---- いつ送るか ----

export const SYNC_TIMING = {
  /** 書いてから送るまで（続けて書いた分をまとめる） */
  debounceMs: 1500,
  /** 走っているだけの間の、送ってから次に送るまで（間が短いほど要求と D1 の書き込みが増える。2026-12-06 のユーザーの指定で 60 秒のまま） */
  gapMs: 60_000,
  /** 配達・お金が動いた後の、送ってから次に送るまで */
  urgentGapMs: 8_000,
  /** 送れなかった時の、次に送り直すまで（続けて失敗するほど延ばす。送れたら戻す） */
  retryMs: [15_000, 30_000, 60_000, 120_000, 300_000],
} as const;

/** 前に送った物から、配達の件数かお金が動いたか（動いたら早めに送る） */
export function isUrgentChange(sent: Progress | null | undefined, cur: Progress): boolean {
  if (!sent) return true;
  return sent.delivered !== cur.delivered || Math.round(sent.money) !== Math.round(cur.money);
}

/** 次に送る時刻（ms） */
export function nextPushAt(o: { now: number; lastPushAt: number; retryAt: number; urgent: boolean }): number {
  if (o.retryAt > o.now) return o.retryAt;
  return Math.max(o.now + SYNC_TIMING.debounceMs, o.lastPushAt + (o.urgent ? SYNC_TIMING.urgentGapMs : SYNC_TIMING.gapMs));
}

/** 送れなかった回数から、次に送り直すまで（ms） */
export function retryDelay(fails: number): number {
  const r = SYNC_TIMING.retryMs;
  return r[Math.min(Math.max(0, fails), r.length - 1)];
}

// ---- どちらが新しいか ----

/** この幅より近い日時は、日時だけで決めず進み具合で比べる（端末の時計のずれ） */
export const NEAR_MS = 60_000;

export type SyncSide = "local" | "server";

export type PickReason =
  /** もう一方の保存が空 */
  | "only"
  /** 前の同期の後、サーバーだけが進んだ（この端末はその時まで変わっていなかった） */
  | "unchanged"
  /** 日時が新しい */
  | "newer"
  /** 日時が近いので、届けた件数・走った距離の多い方 */
  | "progress"
  /** 決め手が無い（サーバーの方を勧める） */
  | "tie";

export interface SyncPick {
  pick: SyncSide;
  reason: PickReason;
  /** それぞれの「最後に変わった」時刻（画面に出す。0 = 分からない） */
  localAt: number;
  serverAt: number;
}

export interface PickInput {
  /** conflict: 両方で進んだ / remote: サーバーだけが進んだ（この端末は前の同期から変わっていない） */
  kind: "conflict" | "remote";
  local: CloudDoc;
  /** この端末の中身が最後に変わった時刻（同期の記録。無ければ保存の時刻で代える） */
  localChangedAt?: number;
  server: CloudDoc;
  /** サーバーが保存を受けた時刻（中身に保存の時刻が無い時に使う） */
  serverUpdatedAt?: number;
}

const isEmpty = (d: CloudDoc) => Object.keys(d.worlds).length === 0;

/**
 * 食い違った時に勧める方。
 * 1. 片方が空なら、もう一方。
 * 2. この端末が前の同期から変わっていなければサーバー（サーバーの方が必ず新しい）。
 * 3. 最後に変わった時刻が NEAR_MS 以上離れていれば新しい方。
 * 4. 近ければ届けた件数、次に走った距離の多い方。それでも同じなら新しい方、同じ時刻ならサーバー。
 */
export function pickNewer(i: PickInput): SyncPick {
  const localAt = i.localChangedAt && i.localChangedAt > 0 ? i.localChangedAt : docSavedAt(i.local);
  const serverAt = docSavedAt(i.server) || i.serverUpdatedAt || 0;
  const at = { localAt, serverAt };
  const le = isEmpty(i.local);
  const se = isEmpty(i.server);
  if (le && !se) return { pick: "server", reason: "only", ...at };
  if (se && !le) return { pick: "local", reason: "only", ...at };
  if (i.kind === "remote") return { pick: "server", reason: "unchanged", ...at };
  if (localAt && serverAt && Math.abs(localAt - serverAt) >= NEAR_MS) return { pick: localAt > serverAt ? "local" : "server", reason: "newer", ...at };
  if (!localAt !== !serverAt) return { pick: localAt ? "local" : "server", reason: "newer", ...at };
  const lp = docProgress(i.local);
  const sp = docProgress(i.server);
  if (lp.delivered !== sp.delivered) return { pick: lp.delivered > sp.delivered ? "local" : "server", reason: "progress", ...at };
  if (Math.round(lp.odometer) !== Math.round(sp.odometer)) return { pick: lp.odometer > sp.odometer ? "local" : "server", reason: "progress", ...at };
  if (localAt !== serverAt) return { pick: localAt > serverAt ? "local" : "server", reason: "newer", ...at };
  return { pick: "server", reason: "tie", ...at };
}
