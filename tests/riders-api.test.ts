// 島でほかの人と走る: 影の記録の窓口（草案 3.2〜3.5。D1 は node:sqlite の写し）。
import { describe, expect, it } from "vitest";
import { DEFAULT_OUTFIT } from "../src/shared/outfit.ts";
import { deriveLoginKey } from "../src/shared/online.ts";
import { encodeTrack, type RiderTrack, TRACK_STEP } from "../src/shared/rider-track.ts";
import { handleApi } from "../worker/api.ts";
import { RIDERS_RECENT_MS, TRACK_PUT_MIN_MS } from "../worker/riders.ts";
import { memoryD1 } from "./d1-shim.ts";

const ORIGIN = "https://example.test";
const PEPPER = "0123456789abcdef0123456789abcdef-pepper";
const NOW = 1_800_000_000_000;
const env = () => ({ DB: memoryD1(), PASSWORD_PEPPER: PEPPER });
type Env = ReturnType<typeof env>;

async function call(e: Env, method: string, path: string, opts: { token?: string; body?: unknown; now?: number } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await handleApi(new Request(ORIGIN + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), e, opts.now ?? NOW);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> };
}

async function signUp(e: Env, id: string) {
  const r = await call(e, "POST", "/api/auth/register", { body: { loginId: id, loginKey: await deriveLoginKey(id, "correct horse 9", 1000) } });
  return (r.body as { token: string }).token;
}

function track(start: number, over: Partial<RiderTrack> = {}) {
  const points = Array.from({ length: 40 }, (_, i) => ({ x: 10 + 7 * TRACK_STEP * i, y: 10, z: 50, v: 7 }));
  const t: RiderTrack = { v: 1, world: "island", gen: 3, mode: "cycling", vehicle: "bike", outfit: DEFAULT_OUTFIT, company: null, start, segs: [{ t: 0, points }], ...over };
  return encodeTrack(t);
}

describe("影の記録の窓口", () => {
  it("2 人が送り合い、ゲストも読める。自分の rid で除ける", async () => {
    const e = env();
    const a = await signUp(e, "rider_a1");
    const b = await signUp(e, "rider_b1");
    const ra = await call(e, "PUT", "/api/island/track", { token: a, body: { track: track(NOW - 60_000) } });
    expect(ra.status).toBe(200);
    const rb = await call(e, "PUT", "/api/island/track", { token: b, body: { track: track(NOW - 50_000, { mode: "delivery", company: { name: "はまなす便", color: "#3c78d8" } }) } });
    expect(rb.status).toBe(200);
    expect(ra.body.rid).not.toBe(rb.body.rid);
    const list = await call(e, "GET", "/api/island/riders?gen=3");
    expect(list.status).toBe(200);
    const riders = list.body.riders as { rid: string; track: { mode: string } }[];
    expect(riders.map((r) => r.rid)).toEqual([rb.body.rid, ra.body.rid]);
    expect(riders[0].track.mode).toBe("delivery");
    // 版が違うと出ない
    expect((await call(e, "GET", "/api/island/riders?gen=4")).body.riders).toEqual([]);
  });

  it("ログインしていない・速すぎる・名前が候補に無い・間が短い送りは断る", async () => {
    const e = env();
    const a = await signUp(e, "rider_a2");
    expect((await call(e, "PUT", "/api/island/track", { body: { track: track(NOW) } })).status).toBe(401);
    expect((await call(e, "PUT", "/api/island/track", { token: a, body: { track: track(NOW, { company: { name: "自由な名前", color: "#3c78d8" } }) } })).status).toBe(400);
    const fast = encodeTrack({ ...({} as RiderTrack), v: 1, world: "island", gen: 3, mode: "cycling", vehicle: "bike", outfit: DEFAULT_OUTFIT, company: null, start: NOW, segs: [{ t: 0, points: [0, 1, 2].map((i) => ({ x: i * 30, y: 0, z: 0, v: 5 })) }] });
    expect((await call(e, "PUT", "/api/island/track", { token: a, body: { track: fast } })).status).toBe(400);
    expect((await call(e, "PUT", "/api/island/track", { token: a, body: { track: track(NOW) } })).status).toBe(200);
    expect((await call(e, "PUT", "/api/island/track", { token: a, body: { track: track(NOW + 1000) }, now: NOW + TRACK_PUT_MIN_MS - 1000 })).status).toBe(429);
    expect((await call(e, "PUT", "/api/island/track", { token: a, body: { track: track(NOW + 1000) }, now: NOW + TRACK_PUT_MIN_MS + 1 })).status).toBe(200);
  });

  it("直近 30 分が少なければ 3 時間まで広げる。アカウントを消すと記録も消える", async () => {
    const e = env();
    const a = await signUp(e, "rider_a3");
    await call(e, "PUT", "/api/island/track", { token: a, body: { track: track(NOW - 60_000) } });
    // 1 時間後: 直近 30 分には無いが、広げた範囲で見える
    const later = await call(e, "GET", "/api/island/riders?gen=3", { now: NOW + 2 * RIDERS_RECENT_MS });
    expect((later.body.riders as unknown[]).length).toBe(1);
    await call(e, "POST", "/api/account/delete", { token: a, body: { loginKey: await deriveLoginKey("rider_a3", "correct horse 9", 1000) } });
    expect((await call(e, "GET", "/api/island/riders?gen=3")).body.riders).toEqual([]);
  });
});
