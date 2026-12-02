// 雑学の局の語り手の声の聞き比べ（声の草案 15 章）。ユーザーの指定（2026-12-02）「しおかぜ便りを隠し、2〜3 分の雑学を語る局に置き換える」「語り手は新しい人を作り、声は聞き比べ」。
// AivisSpeech（127.0.0.1:10101）を起動してから（VOICEVOX（127.0.0.1:50021）も起動していれば、その候補も作る）:
//   node scripts/radio-voice-narrator.mjs   → artifacts/radio/voice-samples/narrator/index.html
//   node scripts/radio-voice-narrator.mjs --page   → 作った WAV から頁だけ作り直す（エンジン不要）
// 音は MP3 にして頁の横に置く（埋めると大きすぎた）。ffmpeg が要る。頁は配信（voice-samples、5190）の /narrator/ で開く。
// どの候補も同じ語り（雑学の試しの 2 段落。こちらで書いた物）を、速さ 0.95 で、漢字の文のまま読ませる。

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const AIVIS = process.env.AIVIS_URL ?? "http://127.0.0.1:10101";
const VOICEVOX = process.env.VOICEVOX_URL ?? "http://127.0.0.1:50021";
const OUT = "artifacts/radio/voice-samples/narrator";
mkdirSync(OUT, { recursive: true });
const SPEED = 0.95;
const LINES = [
  "雪の結晶は、ほとんどが六つの角を持つ形になります。水の粒が凍って並ぶ時、六角形の並び方になりやすいからだそうです。",
  "同じ六角形でも、空の上の気温や湿り気で、枝の伸び方が変わります。ですから、まったく同じ形の結晶を二つ見つけるのは、とても難しいと言われています。",
];

/** [エンジン, 名前, スタイル, メモ] */
const CANDIDATES = [
  ["aivis", "まお", "おちつき", "女性。今の浜田さざなみ（しおかぜ便りを隠すので空く）"],
  ["aivis", "まお", "ふつー", "女性"],
  ["aivis", "まお", "ノーマル", "女性"],
  ["aivis", "コハク", "ノーマル", "女性。まどろみのシノと同じ型（スタイル違い）"],
  ["aivis", "阿井田 茂", "Mid", "男性。今の岬ゲン（しおかぜ便りを隠すので空く）"],
  ["aivis", "阿井田 茂", "ノーマル", "男性。ニュースのミナトと同じ型"],
  ["aivis", "阿井田 茂", "Heavy", "男性。低め"],
  ["aivis", "澤原 玄二郎", "ノーマル", "男性。おじさん（作者は音のノイズを仕様と書いている）"],
  ["aivis", "TANAKA", "ノーマル", "男性。年配（入っていた型。利用条件は未確認）"],
  ["aivis", "Lux", "ノーマル", "男性。若い（入っていた型。利用条件は未確認）"],
  ["voicevox", "青山龍星", "しっとり", "男性。低い落ち着いた声"],
  ["voicevox", "雀松朱司", "ノーマル", "男性。静か"],
  ["voicevox", "四国めたん", "ささやき", "女性。小声"],
  ["voicevox", "冥鳴ひまり", "ノーマル", "女性。落ち着いた声"],
  ["voicevox", "No.7", "読み聞かせ", "女性。読み聞かせ"],
];

const styleId = async (base, name, style) => {
  const sp = await (await fetch(`${base}/speakers`)).json();
  return sp.find((s) => s.name === name)?.styles.find((x) => x.name === style)?.id;
};
const synth = async (base, id, text) => {
  const q = await (await fetch(`${base}/audio_query?text=${encodeURIComponent(text)}&speaker=${id}`, { method: "POST" })).json();
  q.speedScale = SPEED;
  const r = await fetch(`${base}/synthesis?speaker=${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) });
  if (!r.ok) throw new Error(`${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};

const PAGE_ONLY = process.argv.includes("--page");
const rows = [];
for (const [i, [eng, name, style, memo]] of CANDIDATES.entries()) {
  const base = eng === "aivis" ? AIVIS : VOICEVOX;
  if (PAGE_ONLY) {
    const files = LINES.map((_, k) => `${String(i + 1).padStart(2, "0")}-${k + 1}.wav`);
    if (files.every((f) => existsSync(`${OUT}/${f}`))) rows.push({ n: i + 1, eng: eng === "aivis" ? "AivisSpeech" : "VOICEVOX", name, style, memo, files });
    continue;
  }
  const id = await styleId(base, name, style).catch(() => undefined);
  if (id === undefined) {
    console.log(`× ${name} ${style}: エンジンに無い`);
    continue;
  }
  const files = [];
  for (const [k, text] of LINES.entries()) {
    const f = `${String(i + 1).padStart(2, "0")}-${k + 1}.wav`;
    writeFileSync(`${OUT}/${f}`, await synth(base, id, text));
    files.push(f);
  }
  rows.push({ n: i + 1, eng: eng === "aivis" ? "AivisSpeech" : "VOICEVOX", name, style, memo, files });
  console.log(`○ ${i + 1} ${name} ${style}`);
}

// 音は横に MP3 で置き、頁はそれを指す（音を頁へ埋めると大きすぎてアプリのブラウザの窓で開けなかった。2026-12-02）。
// 頁は配信（launch の voice-samples、5190）を通して /narrator/ で開く
const mp3 = (f) => {
  const out = f.replace(/\.wav$/, ".mp3");
  execFileSync(process.env.FFMPEG ?? "ffmpeg", ["-v", "error", "-y", "-i", `${OUT}/${f}`, "-ac", "1", "-b:a", "64k", `${OUT}/${out}`]);
  return out;
};
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
writeFileSync(
  `${OUT}/index.html`,
  `<!doctype html><meta charset="utf-8"><title>雑学の語り手の声の聞き比べ</title>
<style>body{font:15px system-ui,sans-serif;margin:24px;max-width:900px}td{padding:6px 10px;border-bottom:1px solid #ddd;vertical-align:middle}audio{height:32px}small{color:#666}</style>
<h1>雑学の局の語り手の声の聞き比べ</h1>
<p>台詞 1「${esc(LINES[0])}」<br>台詞 2「${esc(LINES[1])}」<br><small>どれも速さ ${SPEED}。番号で選んでください。</small></p>
<table>${rows
    .map((r) => `<tr><td>${r.n}</td><td>${esc(r.name)} ${esc(r.style)}<br><small>${r.eng}・${esc(r.memo)}</small></td>${r.files.map((f) => `<td><audio controls preload="auto" src="${mp3(f)}"></audio></td>`).join("")}</tr>`)
    .join("\n")}</table>`,
);
console.log(`${OUT}/index.html`);
