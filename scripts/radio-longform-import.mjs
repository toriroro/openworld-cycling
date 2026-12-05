// Codex が作った長めの雑学（経済 34・宇宙 33・2026 年の振り返り 33）の台本と声を、雑学の局に取り込む（2026-12-05 のユーザーの指定）。
// 声は合成し直さない: 受け渡しの preferred-100.csv の part_paths（段落ごとの AAC。年号を直した 14 本は natural-year-fix-v1）をそのまま写す。
//   - 台本: 各話の assets-source/radio/trivia/scripts.json（natural-100-v1）→ assets-source/radio/trivia/long-{econ,space,2026}.json
//   - 声: public/radio/voice/trivia/{id}.{段落}.m4a。目録（manifest.json）の長さは ffprobe で測る。src に取り込んだ元の版を書き、
//     radio-voice-build.mjs が設定の違いで作り直さないようにする（自然版は読点で区切らずに読ませた別の作り方のため）
//   - script.json・src/audio/radio-trivia-plan.json は radio-voice-build.mjs と同じ形で書き直す。目録の版を 1 つ上げる
// 使い方: node scripts/radio-longform-import.mjs [--csv <preferred-100.csv>] [--skip id,id,...] [--en <英訳の JSON>]
//   --skip の本は入れない（前に入れていれば外す）
//   --en は段落ごとの英訳（{ "本の id": ["1 段落目の英訳", ...] }。段落の数が合わない本は止める）。docs/radio/longform-en-request.md
//   （受け渡しの台本の en は空。--en が無い本は空のまま入れる）

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const CSV = arg("--csv") ?? "G:/CodexAssets/openworld-cycling/radio-longform-2026/natural-year-fix-v1/preferred-100.csv";
const BASE = "G:/CodexAssets/openworld-cycling/radio-longform-2026/natural-100-v1/audio";
const skip = new Set((arg("--skip") ?? "").split(",").filter(Boolean));
const enFile = arg("--en");
const EN = enFile ? JSON.parse(readFileSync(enFile, "utf8").replace(/^﻿/, "")) : {};
for (const [id, list] of Object.entries(EN)) if (!Array.isArray(list) || list.some((x) => typeof x !== "string" || !x.trim())) throw new Error(`${id}: 英訳は空でない文字列の並びにする`);
const FFPROBE = process.env.FFPROBE ?? "ffprobe";
const TRIVIA_DIR = "assets-source/radio/trivia";
const OUT = "public/radio/voice";
const GROUPS = { econ: "long-econ.json", space: "long-space.json", 2026: "long-2026.json" };

/** CSV の 1 行（引用符の中の , と "" を扱う） */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  const [head, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const rows = parseCsv(readFileSync(CSV, "utf8").replace(/^\uFEFF/, ""));
if (rows.length !== 100) throw new Error(`preferred-100.csv の行が ${rows.length}（100 のはず）`);
const voices = JSON.parse(readFileSync("assets-source/radio/voices.json", "utf8")).voices;
const genreOf = Object.fromEntries(Object.entries(voices).filter(([k]) => k.startsWith("trivia.")).flatMap(([k, v]) => (v.genres ?? []).map((g) => [g, v.name])));

const manifestPath = `${OUT}/manifest.json`;
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const items = { ...manifest.items };
const books = { econ: [], space: [], 2026: [] };
let copied = 0;
for (const r of rows) {
  const id = r.id;
  const group = id.split(".")[3];
  if (!books[group]) throw new Error(`${id}: 知らない組 ${group}`);
  // 前に入れた分は一度外す（入れ直す・外す）
  for (const k of Object.keys(items)) if (k.startsWith(`${id}.`)) delete items[k];
  for (const f of readdirSync(`${OUT}/trivia`)) if (f.startsWith(`${id}.`)) rmSync(`${OUT}/trivia/${f}`);
  if (skip.has(id)) continue;
  const src = JSON.parse(readFileSync(`${BASE}/${id}/assets-source/radio/trivia/scripts.json`, "utf8")).trivia;
  if (src.length !== 1 || src[0].id !== id) throw new Error(`${id}: 台本の本が 1 本でない`);
  const t = src[0];
  if (t.genre !== r.genre) throw new Error(`${id}: ジャンルが CSV（${r.genre}）と台本（${t.genre}）で違う`);
  if (genreOf[t.genre] !== r.speaker) throw new Error(`${id}: 語り手が CSV（${r.speaker}）と voices.json（${genreOf[t.genre]}）で違う`);
  const parts = JSON.parse(r.part_paths);
  if (parts.length !== t.parts.length || parts.length !== Number(r.parts)) throw new Error(`${id}: 段落の数が合わない（声 ${parts.length}・台本 ${t.parts.length}・CSV ${r.parts}）`);
  parts.forEach((p, i) => {
    const key = `${id}.${i + 1}`;
    if (!p.replaceAll("\\", "/").endsWith(`/${key}.m4a`)) throw new Error(`${key}: 声のファイルの名前が違う ${p}`);
    const out = `${OUT}/trivia/${key}.m4a`;
    copyFileSync(p, out);
    const dur = Number(execFileSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString().trim());
    if (!(dur > 0.5)) throw new Error(`${key}: 長さが測れない`);
    items[key] = { dur: Math.round(dur * 100) / 100, src: r.version };
    copied++;
  });
  const en = EN[id];
  if (en && en.length !== t.parts.length) throw new Error(`${id}: 英訳の段落の数（${en.length}）が台本（${t.parts.length}）と違う`);
  books[group].push({ id, genre: t.genre, title: t.title, names: t.names ?? [], facts: t.facts ?? [], parts: t.parts.map((p, i) => ({ text: p.text, en: en?.[i] ?? p.en ?? "" })) });
}
for (const [g, f] of Object.entries(GROUPS)) {
  const path = `${TRIVIA_DIR}/${f}`;
  if (books[g].length) writeFileSync(path, JSON.stringify({ trivia: books[g] }, null, 2) + "\n");
  else if (existsSync(path)) rmSync(path);
}

// 目録・アプリの台本・並びの長さ（radio-voice-build.mjs の終わりと同じ形）
const sorted = Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b)));
const next = { ...manifest, version: manifest.version + 1, items: sorted };
writeFileSync(manifestPath, JSON.stringify(next, null, 1) + "\n");
const triviaVoice = Object.fromEntries(Object.entries(voices).filter(([k]) => k.startsWith("trivia.")).flatMap(([k, v]) => (v.genres ?? []).map((g) => [g, k.split(".")[1]])));
const trivia = readdirSync(TRIVIA_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .flatMap((f) => JSON.parse(readFileSync(`${TRIVIA_DIR}/${f}`, "utf8")).trivia)
  .map((t) => ({ ...t, speaker: triviaVoice[t.genre] }));
if (new Set(trivia.map((t) => t.id)).size !== trivia.length) throw new Error("雑学の本の id が重なっている");
const script = JSON.parse(readFileSync(`${OUT}/script.json`, "utf8"));
script.version = next.version;
script.trivia = trivia.map((t) => ({ id: t.id, genre: t.genre, speaker: t.speaker, title: t.title, ...(t.fit ? { fit: t.fit } : {}), parts: t.parts.map((p) => ({ text: p.text, en: p.en })) }));
writeFileSync(`${OUT}/script.json`, JSON.stringify(script) + "\n");
const est = (text) => Math.round(Math.max(1.5, [...text].length * 0.17 + 0.4) * 100) / 100;
const missing = [];
const plan = trivia.map((t) => ({
  id: t.id,
  ...(t.fit ? { fit: t.fit } : {}),
  parts: t.parts.map((p, i) => {
    const d = sorted[`${t.id}.${i + 1}`]?.dur;
    if (d === undefined) missing.push(`${t.id}.${i + 1}`);
    return d ?? est(p.text);
  }),
}));
if (missing.length) throw new Error(`声の無い段落がある: ${missing.slice(0, 5).join(", ")}`);
writeFileSync("src/audio/radio-trivia-plan.json", JSON.stringify({ version: next.version, pieces: plan }) + "\n");
const noEn = Object.values(books).flat().filter((b) => b.parts.some((p) => !p.en)).length;
for (const id of Object.keys(EN)) if (!rows.some((r) => r.id === id)) throw new Error(`英訳の ${id} は受け渡しの本に無い`);
console.log(`英訳の無い本 ${noEn}`);
console.log(`入れた本 ${Object.values(books).reduce((a, b) => a + b.length, 0)}（外した ${skip.size}）・段落の声 ${copied}。雑学は全部で ${trivia.length} 本。目録の版 ${next.version}`);
