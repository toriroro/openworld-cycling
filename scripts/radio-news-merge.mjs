// ニュースの記事の受け取り（声の草案 19 章・docs/radio/news-request.md）。
// 受け取った回の記事を台本へ差し替え、記事ごとのつなぎを topic から作り直す。使い方: node scripts/radio-news-merge.mjs assets-source/radio/news/round-N.json（その後 radio-script-check と radio-voice-build --only news）
import { readFileSync, writeFileSync } from "node:fs";
const path = "assets-source/radio/script.json";
const raw = readFileSync(path, "utf8");
const s = JSON.parse(raw);
const got = JSON.parse(readFileSync(process.argv[2], "utf8")).lines;
const JA = [(t) => `話題は変わりまして、${t}です。`, (t) => `次は、${t}の話題です。`, (t) => `続きまして、${t}についてです。`, (t) => `続いて、${t}の話題です。`];
const EN = [(t) => `On another topic, ${t}.`, (t) => `Next up, ${t}.`, (t) => `Moving on, ${t}.`, (t) => `Next, ${t}.`];
let n = 0;
for (const g of got) {
  const i = s.lines.findIndex((l) => l.id === g.id);
  if (i < 0) throw new Error("無い記事: " + g.id);
  const o = s.lines[i];
  const { topic, topic_en, ...line } = g;
  // 欄の並びは元の記事に合わせる
  const merged = {};
  for (const k of Object.keys(o)) if (k in line) merged[k] = line[k];
  for (const k of Object.keys(line)) if (!(k in merged)) merged[k] = line[k];
  s.lines[i] = merged;
  if (JSON.stringify(o.fit) !== JSON.stringify(g.fit)) console.log("季節が替わった", g.id);
  const k = (Number(g.id.split(".").pop()) - 1) % 4;
  const b = s.lines.find((l) => l.kind === "bridge" && l.for === g.id);
  if (!b) throw new Error("つなぎが無い: " + g.id);
  b.text = JA[k](topic);
  b.en = EN[k](topic_en);
  n++;
}
const crlf = raw.includes("\r\n");
let out = JSON.stringify(s, null, 2) + "\n";
if (crlf) out = out.replace(/\n/g, "\r\n");
writeFileSync(path, out);
console.log(`記事 ${n} 本を差し替え（台本の版 ${s.version}）`);
