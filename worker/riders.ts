// 島でほかの人と走る: 影の記録を置く・読む（島でほかの人と走る草案 3 章）。Durable Object は使わない（Worker と D1 だけ）。
// - PUT /api/island/track: ログインしている人が、数分ごとに溜めた記録を送る。1 アカウント 1 行（上書き）。2 分に 1 回まで
// - GET /api/island/riders?gen=: 直近 30 分（少なければ 3 時間まで広げる）の記録を新しい順に 40 件まで。ゲストも読める。
//   応答は拠点ごとに Cache API で 30 秒持つ（D1 を読むのは拠点ごとに 30 秒に 1 回）
// 返す記録には、アカウントの代わりに rid（ペッパーを混ぜた短いハッシュ）を付ける。自分の rid は送った時の応答で知る。

import { decodeTrack, encodeTrack, TRACK_MAX_CHARS, trackEnd } from "../src/shared/rider-track.ts";
import { requireUser } from "./account.ts";
import type { ApiEnv } from "./api.ts";
import { sha256Hex } from "./crypto.ts";
import { HttpError, json, readJson } from "./http.ts";

/** 送る間隔の下限 (ms)【初期値】。端末は 3 分ごとに送る */
export const TRACK_PUT_MIN_MS = 100_000;
/** 見せる範囲 (ms) と、少ない時に広げる範囲（R3） */
export const RIDERS_RECENT_MS = 30 * 60_000;
export const RIDERS_WIDE_MS = 3 * 60 * 60_000;
/** 直近の範囲にこれより少なければ広げる */
export const RIDERS_FEW = 8;
export const RIDERS_MAX = 40;
const CACHE_S = 30;

async function riderId(userId: number, env: ApiEnv) {
  return (await sha256Hex(`rider:${userId}:${env.PASSWORD_PEPPER ?? ""}`)).slice(0, 16);
}

/** PUT /api/island/track { track } */
export async function putTrack(req: Request, env: ApiEnv, now: number): Promise<Response> {
  const user = await requireUser(req, env, now);
  const body = await readJson(req, TRACK_MAX_CHARS + 200);
  let why = "";
  const track = decodeTrack(body.track, (w) => (why = w));
  if (!track) throw new HttpError(400, "bad_track", `記録の形が正しくない（${why}）`);
  const end = trackEnd(track);
  // 先の時刻・古すぎる記録は断る（端末の時計のずれは 10 分まで見る）
  if (end > now + 10 * 60_000 || end < now - RIDERS_WIDE_MS) throw new HttpError(400, "bad_time", "記録の時刻が正しくない");
  const prev = await env.DB.prepare("SELECT updated_at FROM rider_tracks WHERE user_id = ?1").bind(user.id).first<{ updated_at: number }>();
  if (prev && now - prev.updated_at < TRACK_PUT_MIN_MS) throw new HttpError(429, "too_soon", "送る間が短すぎる", { "Retry-After": String(Math.ceil((TRACK_PUT_MIN_MS - (now - prev.updated_at)) / 1000)) });
  // 読み直した形で置く（受け取った文字をそのまま置かない）
  const data = JSON.stringify(encodeTrack(track));
  await env.DB.prepare(
    `INSERT INTO rider_tracks (user_id, gen, data, ends_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(user_id) DO UPDATE SET gen = excluded.gen, data = excluded.data, ends_at = excluded.ends_at, updated_at = excluded.updated_at`,
  )
    .bind(user.id, track.gen, data, end, now)
    .run();
  return json({ rid: await riderId(user.id, env) });
}

interface Row {
  user_id: number;
  data: string;
  updated_at: number;
}

/** GET /api/island/riders?gen= */
export async function getRiders(req: Request, env: ApiEnv, now: number): Promise<Response> {
  const url = new URL(req.url);
  const gen = Number(url.searchParams.get("gen"));
  if (!Number.isInteger(gen)) throw new HttpError(400, "bad_gen", "島の版が正しくない");
  const cache = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;
  const key = new Request(`${url.origin}/api/island/riders?gen=${gen}`);
  const hit = cache ? await cache.match(key) : undefined;
  if (hit) return hit;
  const read = (since: number) =>
    env.DB.prepare("SELECT user_id, data, updated_at FROM rider_tracks WHERE gen = ?1 AND updated_at > ?2 ORDER BY updated_at DESC LIMIT ?3")
      .bind(gen, since, RIDERS_MAX)
      .all<Row>();
  let rows = (await read(now - RIDERS_RECENT_MS)).results;
  if (rows.length < RIDERS_FEW) rows = (await read(now - RIDERS_WIDE_MS)).results;
  const riders = await Promise.all(rows.map(async (r) => ({ rid: await riderId(r.user_id, env), at: r.updated_at, track: JSON.parse(r.data) })));
  const res = json({ now, riders }, 200, { "Cache-Control": `public, max-age=${CACHE_S}` });
  if (cache) await cache.put(key, res.clone());
  return json({ now, riders });
}
