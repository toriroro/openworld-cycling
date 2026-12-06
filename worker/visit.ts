// 遊んだ端末を 1 日 1 行だけ置く（src/shared/visit.ts。GET /api/config から呼ぶ）。
// 同じ日の 2 回目からは、段がまだ分かっていなかった行に段を入れる時だけ書く（それ以外は書かない）。

import { parseVisit, VISIT_HEADER, VISIT_KEEP_DAYS, visitDay } from "../src/shared/visit.ts";
import type { D1Like } from "./db.ts";

/** 古い行を消す割合（要求ごと。消す数は入れた数と釣り合う） */
export const VISIT_PRUNE_RATE = 0.002;

export async function recordVisit(req: Request, db: D1Like, now: number, rand: () => number = Math.random): Promise<boolean> {
  const v = parseVisit(req.headers.get(VISIT_HEADER));
  if (!v) return false;
  const day = visitDay(now);
  await db
    .prepare(
      `INSERT INTO device_days (day, device, platform, account, stage, delivered) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(day, device) DO UPDATE SET stage = excluded.stage, delivered = excluded.delivered, account = max(device_days.account, excluded.account)
       WHERE device_days.stage IS NULL AND excluded.stage IS NOT NULL`,
    )
    .bind(day, v.device, v.platform, v.account ? 1 : 0, v.stage, v.delivered)
    .run();
  if (rand() < VISIT_PRUNE_RATE) await db.prepare("DELETE FROM device_days WHERE day < ?1").bind(day - VISIT_KEEP_DAYS).run();
  return true;
}
