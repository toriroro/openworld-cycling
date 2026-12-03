// 島で一緒に走る部屋の入口 GET /api/together?island=main（島で一緒に走る草案 4 章）。
// ブラウザの WebSocket はヘッダーを付けられないので、副プロトコルに「dr-together.<版>」と「tok.<トークン>」を並べて送ってもらう。
// ここでトークンを確かめ、部屋（Durable Object）には内部の番号と登録番号だけを渡す。版の確かめは部屋が hello で行う
// （つなぐ前に断ると、端末は理由を知れないため）。

import { requireUser } from "./account.ts";
import type { D1Like } from "./db.ts";
import { HttpError, json } from "./http.ts";
import { SEAT_HEADERS } from "./together-room.ts";
import { TOGETHER, TOKEN_PROTOCOL } from "../src/shared/together.ts";

/** Durable Object の名前空間（使う所だけ） */
export interface DoNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(req: Request): Promise<Response> };
}

export interface TogetherEnv {
  DB?: D1Like;
  PASSWORD_PEPPER?: string;
  TOGETHER?: DoNamespace;
}

/** 部屋の名前（島と何番目の部屋か） */
export const roomName = (island: string, n: number) => `${island}:${n}`;

export async function handleTogether(req: Request, env: TogetherEnv, now: number): Promise<Response> {
  try {
    if (req.method !== "GET") throw new HttpError(405, "method", "GET だけ");
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") throw new HttpError(426, "upgrade", "WebSocket で");
    if (!env.DB || !env.TOGETHER) throw new HttpError(503, "not_configured", "サーバーの設定が無い（部屋）");
    const island = new URL(req.url).searchParams.get("island") ?? "main";
    if (island !== "main") throw new HttpError(404, "island", "無い島");
    const protos = (req.headers.get("Sec-WebSocket-Protocol") ?? "").split(",").map((s) => s.trim());
    const version = protos.find((p) => /^dr-together\.\d+$/.test(p));
    const token = protos.find((p) => p.startsWith(TOKEN_PROTOCOL))?.slice(TOKEN_PROTOCOL.length);
    if (!version || !token) throw new HttpError(400, "protocol", "版とトークンが要る");
    const user = await requireUser(new Request(req.url, { headers: { Authorization: `Bearer ${token}` } }), { DB: env.DB, PASSWORD_PEPPER: env.PASSWORD_PEPPER }, now);
    // 部屋を前から順に試し、空いている所へ（混んだら 2 つ目。草案 O3）
    for (let n = 1; n <= TOGETHER.rooms; n++) {
      const stub = env.TOGETHER.get(env.TOGETHER.idFromName(roomName(island, n)));
      const headers = new Headers(req.headers);
      headers.set(SEAT_HEADERS.uid, String(user.id));
      headers.set(SEAT_HEADERS.reg, String(user.account.regNo));
      headers.set(SEAT_HEADERS.protocol, version);
      const res = await stub.fetch(new Request(req.url, { method: "GET", headers }));
      if (res.status !== 503) return res;
    }
    throw new HttpError(503, "full", "混んでいる");
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
    console.error("together error", e);
    return json({ error: "internal", message: "サーバーのエラー" }, 500);
  }
}
