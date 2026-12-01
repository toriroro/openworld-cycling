// GET /api/config（アプリ内更新の草案 1.1）: 機能の入・切、お知らせ、求める一式の下限。
// ここを書き換えて `npm run deploy` すると、アプリを更新せずに全員へ届く。D1 は読まない（費用・速さ）。
// お知らせの文は画面の文言の規則（CLAUDE.md）に従う: 短く事実で。標語・気持ちを決めつける文は書かない。

import type { LiveConfig } from "../src/shared/live-config.ts";

export const LIVE_CONFIG: LiveConfig = {
  flags: {},
  notices: [
    // 例: { id: "2026-12-maint", ja: "12/10 2:00〜3:00 はセーブの同期を止める", en: "Save sync is off Dec 10, 2:00–3:00", from: Date.UTC(2026, 11, 8), until: Date.UTC(2026, 11, 9, 18) },
  ],
  minBuild: null,
};

export function getLiveConfig(): Response {
  return new Response(JSON.stringify(LIVE_CONFIG), {
    status: 200,
    // 1 分は手元・拠点の写しを使ってよい（起動のたびに Worker を起こさない）
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" },
  });
}
