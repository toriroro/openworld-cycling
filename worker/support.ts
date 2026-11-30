// 問い合わせを受ける（App Store の草案 7.8）。POST /api/support。ログインは要らない（審査の担当やアプリを入れていない人も送れる）。
// - 守り: 同じ接続元から 1 時間に 5 件、全体で 1 日 300 件まで。人には見えない欄（bot 用の罠）が埋まっていたら、受けたふりをして置かない。
// - 受けた物は画面に出さない（読むのは運営者が wrangler で。npm run support:list）。HTML に埋め込まないので、文字はそのまま置く。
// - 1 年より古い物は、新しい問い合わせを受けた時に消す。

import { ipKey, rateCount, rateHit } from "./account.ts";
import type { ApiEnv } from "./api.ts";
import { HttpError, json, readJson } from "./http.ts";

export const SUPPORT_KINDS = ["bug", "question", "other"] as const;
export const SUPPORT_LIMITS = {
  byIp: { max: 5, windowMs: 60 * 60 * 1000 },
  all: { max: 300, windowMs: 24 * 60 * 60 * 1000 },
  bodyMin: 5,
  bodyMax: 2000,
  infoMax: 200,
  replyMax: 200,
  keepMs: 365 * 24 * 60 * 60 * 1000,
};

/** 制御文字（改行・タブは残す）を除き、前後の空白を落とす */
function clean(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max + 1);
}

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

/** POST /api/support { kind, body, replyTo?, appInfo?, website? } */
export async function postSupport(req: Request, env: ApiEnv, now: number): Promise<Response> {
  const ip = await ipKey(req);
  if ((await rateCount(env, `support:${ip}`, now)) >= SUPPORT_LIMITS.byIp.max) throw new HttpError(429, "rate_limited", "送る数が多すぎる。1 時間ほど待ってから", { "Retry-After": "3600" });
  if ((await rateCount(env, "support:all", now)) >= SUPPORT_LIMITS.all.max) throw new HttpError(429, "rate_limited", "いまは受け付けていない。日を改めて", { "Retry-After": "86400" });
  const b = await readJson(req, 6000);
  const kind = SUPPORT_KINDS.find((k) => k === b.kind);
  if (!kind) throw new HttpError(400, "bad_kind", "種類を選んでください");
  const body = clean(b.body, SUPPORT_LIMITS.bodyMax);
  if (body.length < SUPPORT_LIMITS.bodyMin) throw new HttpError(400, "bad_body", `内容は ${SUPPORT_LIMITS.bodyMin} 文字以上`);
  if (body.length > SUPPORT_LIMITS.bodyMax) throw new HttpError(400, "bad_body", `内容は ${SUPPORT_LIMITS.bodyMax} 文字まで`);
  const replyTo = clean(b.replyTo, SUPPORT_LIMITS.replyMax);
  if (replyTo && (replyTo.length > SUPPORT_LIMITS.replyMax || !EMAIL_RE.test(replyTo))) throw new HttpError(400, "bad_reply_to", "返信先のメールアドレスの形が正しくない");
  const appInfo = clean(b.appInfo, SUPPORT_LIMITS.infoMax).slice(0, SUPPORT_LIMITS.infoMax);
  await rateHit(env, `support:${ip}`, SUPPORT_LIMITS.byIp.windowMs, now);
  // 人には見えない欄が埋まっている（bot）: 受けたふりをして置かない
  if (typeof b.website === "string" && b.website.length > 0) return json({ ok: true, no: 0 }, 201);
  await rateHit(env, "support:all", SUPPORT_LIMITS.all.windowMs, now);
  const ua = (req.headers.get("User-Agent") ?? "").slice(0, 120);
  const row = await env.DB.prepare("INSERT INTO support_messages (created_at, kind, body, reply_to, app_info, user_agent) VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id")
    .bind(now, kind, body, replyTo || null, appInfo || null, ua || null)
    .first<{ id: number }>();
  await env.DB.prepare("DELETE FROM support_messages WHERE created_at < ?1").bind(now - SUPPORT_LIMITS.keepMs).run();
  return json({ ok: true, no: row?.id ?? 0 }, 201);
}
