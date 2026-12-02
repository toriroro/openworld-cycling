// 雑学の局の 2 人目の語り手（VOICEVOX 冥鳴ひまり）の抑揚の聞き比べ（声の草案 15.2）。ユーザーの指定（2026-12-02）
// 「冥鳴ひまりの声に抑揚を設定して、ラジオの音声に採用したい」「雑学の局は、ネタのジャンルに応じて使い分けたい」。
// VOICEVOX（127.0.0.1:50021）を起動してから:
//   node scripts/radio-voice-himari.mjs   → artifacts/radio/voice-samples/himari/index.html（配信 voice-samples（5190）の /himari/ で開く）
// どの案も同じ語り（雑学 animal-1 の段落 2 つ）を、漢字の文のまま読ませる。抑揚の付け方は radio-voice-shape.mjs（声の草案 13.11 の C）。
// 音は MP3 にして頁の横に置く（頁へ埋めると大きすぎてブラウザの窓で開けなかった）。ffmpeg が要る。

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { shape } from "./radio-voice-shape.mjs";

const VOICEVOX = process.env.VOICEVOX_URL ?? "http://127.0.0.1:50021";
const OUT = "artifacts/radio/voice-samples/himari";
mkdirSync(OUT, { recursive: true });
const trivia = JSON.parse(readFileSync("assets-source/radio/trivia/animal-1.json", "utf8")).trivia;
const LINES = [trivia[0].parts[0].text, trivia[3].parts[2].text];

/** [記号, 説明, 速さ, 抑揚の付け方（無ければ VOICEVOX の初期のまま）] */
const PLANS = [
  ["A", "初期のまま（抑揚 1.0）", 1.0, null],
  ["B", "抑揚 1.2 だけ", 1.0, { intonation: 1.2 }],
  ["C", "抑揚 1.3・文の下がり 0.10・間 1.1 倍（落ち着き）", 0.97, { intonation: 1.3, fall: 0.1, pause: 1.1 }],
  ["D", "抑揚 1.45・文の下がり 0.12・間 1.15 倍（しおかぜの話し手と同じくらい）", 0.97, { intonation: 1.45, fall: 0.12, pause: 1.15 }],
  ["E", "抑揚 1.6・文の下がり 0.14・間 1.1 倍（大きめ）", 0.97, { intonation: 1.6, fall: 0.14, pause: 1.1 }],
  ["F", "D をゆっくり（速さ 0.92）", 0.92, { intonation: 1.45, fall: 0.12, pause: 1.2 }],
];

const sp = await (await fetch(`${VOICEVOX}/speakers`)).json();
const id = sp.find((s) => s.name === "冥鳴ひまり")?.styles.find((x) => x.name === "ノーマル")?.id;
if (id === undefined) throw new Error("VOICEVOX に冥鳴ひまりが無い");

const rows = [];
for (const [key, memo, speed, opt] of PLANS) {
  const files = [];
  for (const [k, text] of LINES.entries()) {
    const q = await (await fetch(`${VOICEVOX}/audio_query?text=${encodeURIComponent(text)}&speaker=${id}`, { method: "POST" })).json();
    Object.assign(q, { speedScale: speed, prePhonemeLength: 0.1, postPhonemeLength: 0.3, outputSamplingRate: 48000 });
    if (opt) shape(q, text, opt);
    const r = await fetch(`${VOICEVOX}/synthesis?speaker=${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) });
    if (!r.ok) throw new Error(`${r.status}`);
    const wav = `${OUT}/${key}-${k + 1}.wav`;
    writeFileSync(wav, Buffer.from(await r.arrayBuffer()));
    const mp3 = `${key}-${k + 1}.mp3`;
    execFileSync(process.env.FFMPEG ?? "ffmpeg", ["-v", "error", "-y", "-i", wav, "-ac", "1", "-b:a", "64k", `${OUT}/${mp3}`]);
    files.push(mp3);
  }
  rows.push({ key, memo, speed, files });
  console.log(`○ ${key} ${memo}`);
}

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
writeFileSync(
  `${OUT}/index.html`,
  `<!doctype html><meta charset="utf-8"><title>冥鳴ひまりの抑揚の聞き比べ</title>
<style>body{font:15px system-ui,sans-serif;margin:24px;max-width:960px}td{padding:6px 10px;border-bottom:1px solid #ddd;vertical-align:middle}audio{height:32px}small{color:#666}</style>
<h1>冥鳴ひまり（VOICEVOX）の抑揚の聞き比べ</h1>
<p>語り 1「${esc(LINES[0])}」<br>語り 2「${esc(LINES[1])}」<br><small>記号で選んでください。比べる用に、文吾（澤原 玄二郎）の同じ所は /trivia/ の 1 本目・4 本目にあります。</small></p>
<table>${rows.map((r) => `<tr><td>${r.key}</td><td>${esc(r.memo)}<br><small>速さ ${r.speed}</small></td>${r.files.map((f) => `<td><audio controls preload="auto" src="${f}"></audio></td>`).join("")}</tr>`).join("\n")}</table>`,
);
console.log(`${OUT}/index.html`);
