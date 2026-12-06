// 利用状況（アカウントの数・遊んだ人・島の進み具合）を D1 から読んで出す。読むだけで、何も書かない。
//   npm run stats                本番の D1（wrangler のログインが要る）
//   npm run stats -- --local     手元の D1（.wrangler/ の写し）
//   npm run stats -- --json      まとめを JSON で出す
//   npm run stats -- --days 30   日ごとの登録を何日分出すか（既定 14）
// アカウントの ID・ログイン ID・セーブの中身は読み出さない（SQL の中で数と時刻にしてから受け取る）。
// ゲスト（ログインしていない人）は数えない（2026-12-06 のユーザーの決定。普及の段階なのでゲストで遊ぶ窓口は残すが、統計には含めない）。
// まとめの計算は scripts/usage/summary.ts（tests/usage-stats.test.ts）。

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { type AccountRow, formatUsage, summarizeUsage } from "./usage/summary.ts";

const argv = process.argv.slice(2);
const local = argv.includes("--local");
const asJson = argv.includes("--json");
const daysAt = argv.indexOf("--days");
const days = daysAt >= 0 ? Math.max(1, Math.min(90, Number(argv[daysAt + 1]) || 14)) : 14;

const I = "$.worlds.island";
const SQL = [
  `SELECT u.created_at AS created, u.status AS status, s.updated_at AS saved,
     (SELECT max(last_seen_at) FROM sessions WHERE user_id = u.id) AS seen,
     json_type(s.data, '${I}') IS NOT NULL AS island,
     json_type(s.data, '$.worlds.generated') IS NOT NULL AS generated,
     json_type(s.data, '$.worlds.hokkaido') IS NOT NULL AS hokkaido,
     json_extract(s.data, '${I}.work.unlock.stage') AS stage,
     json_extract(s.data, '${I}.work.delivered') AS delivered,
     json_extract(s.data, '${I}.work.onTime') AS onTime,
     json_extract(s.data, '${I}.work.money') AS money,
     json_extract(s.data, '${I}.odometer') AS odometer,
     json_array_length(s.data, '${I}.work.areas') AS areas,
     json_extract(s.data, '${I}.work.economy.player.company') IS NOT NULL AS company,
     json_type(s.data, '${I}.work.ownCar') = 'object' AS ownCar
   FROM users u LEFT JOIN saves s ON s.user_id = u.id`,
  "SELECT updated_at AS t FROM rider_tracks",
  "SELECT created_at AS t FROM support_messages",
].join(";\n");

// npx を通すとシェルが SQL の引用符を崩すので、wrangler を node で直に起こす
const require = createRequire(import.meta.url);
const wrangler = join(dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js");
const res = spawnSync(process.execPath, [wrangler, "d1", "execute", "openworld-cycling", local ? "--local" : "--remote", "--json", "--command", SQL], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
const out = res.stdout ?? "";
const start = out.indexOf("[");
if (res.status !== 0 || start < 0) {
  console.error("D1 を読めなかった（wrangler login が要るかもしれない）");
  console.error((res.stderr || out).slice(-2000));
  process.exit(1);
}
const sets = JSON.parse(out.slice(start)) as { results: Record<string, unknown>[] }[];
const nOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const accounts: AccountRow[] = sets[0].results.map((r) => ({
  created: Number(r.created),
  status: String(r.status),
  saved: nOrNull(r.saved),
  seen: nOrNull(r.seen),
  island: Number(r.island) || 0,
  generated: Number(r.generated) || 0,
  hokkaido: Number(r.hokkaido) || 0,
  stage: nOrNull(r.stage),
  delivered: nOrNull(r.delivered),
  onTime: nOrNull(r.onTime),
  money: nOrNull(r.money),
  odometer: nOrNull(r.odometer),
  areas: nOrNull(r.areas),
  company: Number(r.company) || 0,
  ownCar: Number(r.ownCar) || 0,
}));
const times = (k: number) => sets[k].results.map((r) => Number(r.t)).filter(Number.isFinite);

const summary = summarizeUsage({ now: Date.now(), accounts, tracks: times(1), support: times(2) }, days);
console.log(asJson ? JSON.stringify(summary, null, 2) : formatUsage(summary));
if (!asJson) console.log(`\n（${local ? "手元" : "本番"}の D1。読むだけ）`);
