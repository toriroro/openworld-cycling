// 業態の寄せ方の試算（career-sim.mjs の結果）を表にする（業態の草案 B-4）。
// node scripts/business-sim-table.mjs artifacts/business/b4/result-<LABEL>.json ...
import { readFileSync } from "node:fs";

const k = (n) => `${Math.round((n ?? 0) / 1000).toLocaleString("ja-JP")}`;
for (const f of process.argv.slice(2)) {
  const r = JSON.parse(readFileSync(f, "utf8"));
  console.log(`== ${f}`);
  for (const x of r.runs) {
    const w = x.weekly?.at(-1);
    if (!w) {
      console.log(`  ${x.place} ${x.error ?? "記録なし"}`);
      continue;
    }
    const closed = (x.events ?? []).find((e) => /廃業/.test(e.what));
    const reached = x.reached ?? {};
    console.log(
      `  ${x.place.padEnd(10)} 中堅 ${reached.mid ?? "—"} 大手 ${reached.large ?? "—"}${closed ? ` 廃業 ${closed.d} 日` : ""} | ${w.w} 週 ${w.staff} 人 | 順位 全体 ${w.rank} 町 ${w.rankTown} 運 ${w.rankIsle ?? "—"} 長 ${w.rankLong ?? "—"}（${w.of} 社）| 1 週 町 ${k(w.town)} 運 ${k(w.island)} 長 ${k(w.long)} 千円 | 取引先 ${w.ties ?? 0} | ${w.line}`,
    );
    if (w.npcAll) console.log(`    NPC ${w.npcAll.join("、")}`);
  }
}
