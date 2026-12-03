// 公開サイトの入口。静的ファイル（dist/）をそのまま渡し、/api/* だけを振り分ける。
//
// 2026-12-03（ユーザーの指定）: サイトのパスワードの門を撤廃した。札幌の地図はもう配信しておらず（北海道の変換データは git の外で、
// デプロイの作業ツリーに入らない）、閉じておく理由が無くなったため。前の門（SITE_PASSWORD・SESSION_SECRET・ログインの頁）は git の履歴にある。
//
// 型は DOM と共通の標準 API だけを使う（tests/ から Node でも動かすため）。
// 入口のモジュール（index.ts）はハンドラ以外を export できないので、中身はこのファイルに置く。

import { serveApi } from "./api.ts";
import type { D1Like } from "./db.ts";
import type { DoNamespace } from "./together.ts";

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** アカウントとセーブ（配達の草案 23.3、D6a）。/api/* だけが使う */
  DB?: D1Like;
  /** ログイン鍵のハッシュに混ぜる秘密。`wrangler secret put PASSWORD_PEPPER` で登録する。一度決めたら変えない */
  PASSWORD_PEPPER?: string;
  /** 同じ接続元からの /api の要求の上限 */
  API_LIMIT_IP?: RateLimiter;
  /** /api を止めるスイッチ（worker/api.ts の ApiGateEnv） */
  ONLINE_STOP?: string;
  /** 島で一緒に走る部屋（Durable Object。worker/together-room.ts） */
  TOGETHER?: DoNamespace;
}

/** 前の門のログインの道。古いブックマークから来た人はトップへ送る */
const OLD_LOGIN_PATH = "/__auth/login";

export async function handle(request: Request, env: Env, nowMs: number): Promise<Response> {
  const url = new URL(request.url);
  // API（アプリから使う。島でほかの人と走る草案 R5）。アカウントと回数の上限で守る
  if (url.pathname.startsWith("/api/")) return serveApi(request, env, nowMs);
  if (url.pathname === OLD_LOGIN_PATH) return new Response(null, { status: 303, headers: { Location: "/", "Cache-Control": "no-store" } });
  return env.ASSETS.fetch(request);
}
