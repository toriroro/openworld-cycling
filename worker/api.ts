// /api/* の振り分け（配達の草案 23.3・23.11、D6a）。
// アプリからも使う（島でほかの人と走る草案 R5）。サイトのパスワードの門は 2026-12-03 に撤廃した。
// 守りはアカウント（Bearer のトークン）・試行の回数（account.ts）・接続元ごとの回数の上限（ここ）。
// Durable Object は島で一緒に走る部屋（/api/together。島で一緒に走る草案、2026-12-03 のユーザーの指定）だけに使う。ほかは Worker と D1。

import { changePassword, deleteAccount, login, logout, me, register } from "./account.ts";
import type { D1Like } from "./db.ts";
import { errorResponse, HttpError, json } from "./http.ts";
import { getLiveConfig } from "./live-config.ts";
import { getRiders, putTrack } from "./riders.ts";
import { getSave, putSave } from "./save.ts";
import { postSupport } from "./support.ts";
import { recordVisit } from "./visit.ts";
import { type DoNamespace, handleTogether } from "./together.ts";

import type { RateLimiter } from "./site.ts";

export interface ApiEnv {
  DB: D1Like;
  /** ログイン鍵のハッシュに混ぜる秘密（32 文字以上）。一度決めたら変えない（変えると誰もログインできなくなる） */
  PASSWORD_PEPPER?: string;
}

/** 門の外の入口が読む物 */
export interface ApiGateEnv {
  DB?: D1Like;
  PASSWORD_PEPPER?: string;
  /** 同じ接続元からの /api の要求の上限（Cloudflare の拠点ごとの概数） */
  API_LIMIT_IP?: RateLimiter;
  /**
   * 止めるスイッチ（秘密として置く。`wrangler secret put ONLINE_STOP`、戻すのは `wrangler secret delete ONLINE_STOP`）。
   * "riders": 影の窓口だけ止める。"together": 一緒に走る部屋だけ止める。"all": /api をすべて止める。ほかの値・無しは止めない
   */
  ONLINE_STOP?: string;
  /** 島で一緒に走る部屋（Durable Object） */
  TOGETHER?: DoNamespace;
}

/**
 * CORS を許すオリジン。iOS アプリ（Capacitor の既定の WebView）だけ。
 * ウェブ版は同じオリジンから呼ぶので要らない。ほかのサイトのページからは応答を読めない
 */
export const APP_ORIGINS: readonly string[] = ["capacitor://localhost"];

type Handler = (req: Request, env: ApiEnv, now: number) => Promise<Response>;

const ROUTES: Record<string, Handler> = {
  "POST /api/auth/register": register,
  "POST /api/auth/login": login,
  "POST /api/auth/logout": logout,
  "GET /api/me": me,
  "POST /api/account/password": changePassword,
  "POST /api/account/delete": deleteAccount,
  "GET /api/save": getSave,
  "PUT /api/save": putSave,
  // 島でほかの人と走る（影。島でほかの人と走る草案 3 章）
  "PUT /api/island/track": putTrack,
  "GET /api/island/riders": getRiders,
  // 問い合わせ（App Store の草案 7.8。/legal/contact の頁から）
  "POST /api/support": postSupport,
};

const RIDER_PATHS = new Set(["/api/island/track", "/api/island/riders"]);
const TOGETHER_PATH = "/api/together";

function corsHeaders(origin: string): Record<string, string> {
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Expose-Headers": "Retry-After", Vary: "Origin" };
}

/** API の入口（worker/site.ts から呼ぶ） */
export async function serveApi(req: Request, env: ApiGateEnv, now: number): Promise<Response> {
  // WebSocket の切り替えの応答（101）は包み直せないので、CORS を付けずにそのまま返す（WebSocket に CORS は効かない）
  if (new URL(req.url).pathname === TOGETHER_PATH) return guarded(req, env, now);
  const origin = req.headers.get("Origin");
  const cors = origin !== null && APP_ORIGINS.includes(origin) ? corsHeaders(origin) : null;
  if (req.method === "OPTIONS") {
    if (!cors) return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
    return new Response(null, {
      status: 204,
      headers: { ...cors, "Access-Control-Allow-Methods": "GET, POST, PUT", "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Visit", "Access-Control-Max-Age": "86400" },
    });
  }
  const res = await guarded(req, env, now);
  if (!cors) return res;
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
  return out;
}

async function guarded(req: Request, env: ApiGateEnv, now: number): Promise<Response> {
  const path = new URL(req.url).pathname;
  const stop = env.ONLINE_STOP?.trim();
  if (stop === "all" || (stop === "riders" && RIDER_PATHS.has(path)) || (stop === "together" && path === TOGETHER_PATH)) return json({ error: "stopped", message: "いまは止めている" }, 503, { "Retry-After": "600" });
  if (env.API_LIMIT_IP) {
    const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
    if (!(await env.API_LIMIT_IP.limit({ key: `api:${ip}` })).success) return json({ error: "rate_limited", message: "要求が多すぎる。1 分ほど待ってから" }, 429, { "Retry-After": "60" });
  }
  if (path === TOGETHER_PATH) return handleTogether(req, env, now);
  return handleApi(req, env, now);
}

export async function handleApi(req: Request, env: { DB?: D1Like; PASSWORD_PEPPER?: string }, now: number): Promise<Response> {
  const path = new URL(req.url).pathname;
  const route = ROUTES[`${req.method} ${path}`];
  try {
    // 設定とお知らせ（アプリ内更新の草案 1.1）は D1 が無くても返す
    // 遊んだ端末を 1 日 1 行だけ数える（X-Visit の見出し。src/shared/visit.ts）。数えられなくても設定は返す
    if (req.method === "GET" && path === "/api/config") {
      if (env.DB) await recordVisit(req, env.DB, now).catch((e) => console.error("visit error", e));
      return getLiveConfig();
    }
    if (!route) throw new HttpError(404, "not_found", "無い窓口");
    if (!env.DB) throw new HttpError(503, "not_configured", "サーバーの設定が無い（D1）");
    return await route(req, { DB: env.DB, PASSWORD_PEPPER: env.PASSWORD_PEPPER }, now);
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e);
    console.error("api error", path, e);
    return json({ error: "internal", message: "サーバーのエラー" }, 500);
  }
}
