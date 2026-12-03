// 本番（または API_BASE）の /api で、影の記録を 2 人で送り合えるかを確かめる（島でほかの人と走る草案 8 章）。
// アプリ（capacitor://localhost）から呼ぶ形で、サイトのパスワードは使わない。
// 毎回ちがう試しのアカウントを 2 つ作り、最後に消す。ID・パスワード・トークンは画面に出さない。
// npx tsx scripts/riders-prod-check.ts

import { randomBytes } from "node:crypto";
import { COMPANY_COLORS, COMPANY_NAMES } from "../src/shared/economy.ts";
import { deriveLoginKey } from "../src/shared/online.ts";
import { DEFAULT_OUTFIT } from "../src/shared/outfit.ts";
import { decodeTrack, encodeTrack, type RiderTrack, TRACK_STEP, trackPoseAt } from "../src/shared/rider-track.ts";
import { ISLAND_GENERATOR } from "../src/shared/world/island.ts";

const base = process.env.API_BASE || "https://delivery-rivals.kaerukun-dev.workers.dev";
const APP = "capacitor://localhost";

let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "NG  "} ${name}${ok ? "" : ` ${JSON.stringify(detail)}`}`);
};

async function call(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { Origin: APP };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(base + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  return { status: res.status, cors: res.headers.get("Access-Control-Allow-Origin"), body: (text ? JSON.parse(text) : {}) as Record<string, unknown> };
}

interface Tester {
  id: string;
  key: string;
  token: string;
  rid?: string;
}

async function makeTester(): Promise<Tester> {
  const id = "zt" + randomBytes(5).toString("hex");
  const key = await deriveLoginKey(id, randomBytes(18).toString("base64url"));
  const r = await call("POST", "/api/auth/register", { body: { loginId: id, loginKey: key } });
  check("登録できる", r.status === 201 && r.cors === APP, { status: r.status, cors: r.cors, error: r.body.error });
  return { id, key, token: r.body.token as string };
}

function track(start: number, z: number, over: Partial<RiderTrack>) {
  const points = Array.from({ length: 60 }, (_, i) => ({ x: 20 + 6 * TRACK_STEP * i, y: 5, z, v: 6 }));
  return encodeTrack({ v: 1, world: "island", gen: ISLAND_GENERATOR, mode: "cycling", vehicle: "bike", outfit: DEFAULT_OUTFIT, company: null, start, segs: [{ t: 0, points }], ...over });
}

const testers: Tester[] = [];
try {
  const a = await makeTester();
  testers.push(a);
  const b = await makeTester();
  testers.push(b);

  const now = Date.now();
  const company = { name: COMPANY_NAMES[0], color: COMPANY_COLORS[0] };
  const pa = await call("PUT", "/api/island/track", { token: a.token, body: { track: track(now - 60_000, 40, { mode: "delivery", company }) } });
  check("A（デリバリーライバルズ）の記録を送れる", pa.status === 200 && typeof pa.body.rid === "string", { status: pa.status, error: pa.body.error });
  a.rid = pa.body.rid as string;
  const pb = await call("PUT", "/api/island/track", { token: b.token, body: { track: track(now - 50_000, 60, {}) } });
  check("B（サイクリング）の記録を送れる", pb.status === 200 && pb.body.rid !== a.rid, { status: pb.status, error: pb.body.error });
  b.rid = pb.body.rid as string;
  const again = await call("PUT", "/api/island/track", { token: a.token, body: { track: track(now, 40, {}) } });
  check("続けて送ると 429", again.status === 429, again.status);
  const free = await call("PUT", "/api/island/track", { body: { track: track(now, 40, {}) } });
  check("ログインしていない送りは 401", free.status === 401, free.status);

  // ゲスト（トークンなし）で読む
  const list = await call("GET", `/api/island/riders?gen=${ISLAND_GENERATOR}`);
  const riders = (list.body.riders ?? []) as { rid: string; track: unknown }[];
  const ra = riders.find((r) => r.rid === a.rid);
  const rb = riders.find((r) => r.rid === b.rid);
  check("ゲストが 2 人の記録を読める", list.status === 200 && !!ra && !!rb, { status: list.status, n: riders.length });
  const ta = ra ? decodeTrack(ra.track) : null;
  check("A の記録が戻せて、業者の名前が付いている", ta?.mode === "delivery" && ta.company?.name === company.name, ta?.company);
  const pose = ta ? trackPoseAt(ta, ta.start + 10_000) : null;
  check("A の 10 秒後の位置が決まる", !!pose && Math.abs(pose.x - (20 + 6 * 10)) < 0.2 && pose.v > 5, pose);
  check("ID・トークンを返さない", !JSON.stringify(list.body).includes(a.id) && !JSON.stringify(list.body).includes(b.id));
  const list2 = await call("GET", `/api/island/riders?gen=${ISLAND_GENERATOR}`);
  console.log(`info 拠点のキャッシュ: ${list2.body.now === list.body.now ? "効いている（同じ応答）" : "効いていない（毎回 D1 を読む）"}`);
} finally {
  for (const t of testers) {
    if (!t.token) continue;
    const d = await call("POST", "/api/account/delete", { token: t.token, body: { loginKey: t.key } });
    check("試しのアカウントを消せる", d.status === 204, d.status);
  }
}
const me = testers[0]?.token ? await call("GET", "/api/me", { token: testers[0].token }) : null;
check("消した後はトークンが使えない", me?.status === 401, me?.status);
// 読む応答は拠点で 30 秒持つので、少し待ってから消えたかを見る
await new Promise((r) => setTimeout(r, 32_000));
const after = await call("GET", `/api/island/riders?gen=${ISLAND_GENERATOR}`);
const left = ((after.body.riders ?? []) as { rid: string }[]).filter((r) => testers.some((t) => t.rid === r.rid));
check("消すと影の記録も出ない", after.status === 200 && left.length === 0, left.length);

console.log(failed ? `NG ${failed} 件` : "すべて ok");
process.exit(failed ? 1 : 0);
