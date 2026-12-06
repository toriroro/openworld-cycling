// 遊んだ端末を 1 日 1 行だけ数える（2026-12-06 のユーザーの指定「ゲストも数える」。docs/online.md の「遊んだ端末を数える」）。
// 端末は起動の時（と裏から 10 分以上たって戻った時）の GET /api/config に、X-Visit の見出しで次を乗せる:
//   d: 端末で作った乱数の ID（名前・広告の識別子・端末の識別子とは結び付かない） / p: ios か web / a: ログイン中か
//   s・n: 島の段（src/shared/unlock.ts）と届けた件数（島で遊んでいる時だけ）
// サーバーは日本時間の日と ID ごとに 1 行だけ置く（worker/visit.ts）。IP は置かない。
// DOM・ブラウザに依存しない純粋な関数（tests/visit.test.ts）。

export const VISIT_HEADER = "X-Visit";
/** 置いておく日数（これより古い行は消す） */
export const VISIT_KEEP_DAYS = 400;

const DAY_MS = 86_400_000;
const JST_MS = 9 * 3_600_000;
const DEVICE_RE = /^[A-Za-z0-9-]{16,64}$/;
/** 段の上限（src/shared/unlock.ts の STAGE_MAX。数だけ写す） */
const STAGE_MAX = 7;
const DELIVERED_MAX = 1e9;

export type VisitPlatform = "ios" | "web";

export interface Visit {
  device: string;
  platform: VisitPlatform;
  account: boolean;
  /** 島の段。島で遊んでいない・まだ読み込んでいない時は null */
  stage: number | null;
  /** 島の届けた件数。stage と同じく null がある */
  delivered: number | null;
}

/** 日本時間の日の通し番号 */
export const visitDay = (now: number) => Math.floor((now + JST_MS) / DAY_MS);

const clampInt = (v: number, max: number) => Math.min(max, Math.max(0, Math.floor(v)));

export function isDeviceId(s: unknown): s is string {
  return typeof s === "string" && DEVICE_RE.test(s);
}

export function formatVisit(v: Visit): string {
  const q = new URLSearchParams({ d: v.device, p: v.platform, a: v.account ? "1" : "0" });
  if (v.stage !== null && Number.isFinite(v.stage) && v.delivered !== null && Number.isFinite(v.delivered)) {
    q.set("s", String(clampInt(v.stage, STAGE_MAX)));
    q.set("n", String(clampInt(v.delivered, DELIVERED_MAX)));
  }
  return q.toString();
}

/** 見出しを読む。ID が無い・形が悪い時は null（数えない） */
export function parseVisit(raw: string | null | undefined): Visit | null {
  if (!raw || raw.length > 300) return null;
  const q = new URLSearchParams(raw);
  const device = q.get("d");
  if (!isDeviceId(device)) return null;
  const num = (k: string) => {
    const s = q.get(k);
    if (s === null || !/^\d{1,12}$/.test(s)) return null;
    return Number(s);
  };
  const s = num("s");
  const n = num("n");
  const both = s !== null && n !== null;
  return {
    device,
    platform: q.get("p") === "ios" ? "ios" : "web",
    account: q.get("a") === "1",
    stage: both ? clampInt(s, STAGE_MAX) : null,
    delivered: both ? clampInt(n, DELIVERED_MAX) : null,
  };
}
