// しおかぜ便りの相方（岬ゲン）の声の聞き比べ（声の草案 14.2）。ユーザーの指定「聞こえづらいので変えたい。青年かおじさんの落ち着いた声」。
// AivisSpeech（127.0.0.1:10101）と VOICEVOX（127.0.0.1:50021）を起動してから:
//   node scripts/radio-voice-partner.mjs   → artifacts/radio/voice-samples/partner/index.html
//   node scripts/radio-voice-partner.mjs --page   → 作った WAV から頁だけ作り直す（エンジン不要）
// 頁は音を MP3 にして中へ埋める（アプリのファイルの窓では、横に置いた WAV を読めず鳴らなかった）。ffmpeg が要る。
// どの候補も同じ台詞（お便りのトークの相方の発言 2 つ）を、速さ 0.93 で、漢字の文のまま読ませる。

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const AIVIS = process.env.AIVIS_URL ?? "http://127.0.0.1:10101";
const VOICEVOX = process.env.VOICEVOX_URL ?? "http://127.0.0.1:50021";
const OUT = "artifacts/radio/voice-samples/partner";
mkdirSync(OUT, { recursive: true });
const script = JSON.parse(readFileSync("assets-source/radio/script.json", "utf8"));
const talk = script.lines.find((l) => l.id === "shiokaze.talk.mail.9");
const LINES = [talk.parts[1].text, talk.parts[3].text];

/** [エンジン, 名前, スタイル, メモ] */
const CANDIDATES = [
  ["aivis", "ろてじん（長老ボイス）", "ノーマル", "今の岬ゲン（比べる用）"],
  ["aivis", "澤原 玄二郎", "close", "おじさん。近くで話す声"],
  ["aivis", "澤原 玄二郎", "ノーマル", "おじさん"],
  ["aivis", "阿井田 茂", "Mid", "おじさん。ニュースのミナトと同じ型（スタイル違い）"],
  ["aivis", "TANAKA", "ノーマル", "入っていた型（利用条件は未確認）"],
  ["aivis", "Lux", "ノーマル", "入っていた型（利用条件は未確認）"],
  ["voicevox", "青山龍星", "しっとり", "低い落ち着いた声"],
  ["voicevox", "青山龍星", "ノーマル", "低い声"],
  ["voicevox", "麒ヶ島宗麟", "ノーマル", "おじさん"],
  ["voicevox", "玄野武宏", "ノーマル", "青年"],
  ["voicevox", "雀松朱司", "ノーマル", "青年。静か"],
  ["voicevox", "剣崎雌雄", "ノーマル", "青年"],
  ["voicevox", "白上虎太郎", "ふつう", "若い"],
  ["voicevox", "栗田まろん", "ノーマル", "青年"],
];

const styleId = async (base, name, style) => {
  const sp = await (await fetch(`${base}/speakers`)).json();
  return sp.find((s) => s.name === name)?.styles.find((x) => x.name === style)?.id;
};
const synth = async (base, id, text) => {
  const q = await (await fetch(`${base}/audio_query?text=${encodeURIComponent(text)}&speaker=${id}`, { method: "POST" })).json();
  q.speedScale = 0.93;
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

const mp3 = (f) =>
  "data:audio/mpeg;base64," +
  execFileSync(process.env.FFMPEG ?? "ffmpeg", ["-v", "error", "-i", `${OUT}/${f}`, "-ac", "1", "-b:a", "64k", "-f", "mp3", "-"], { maxBuffer: 1 << 26 }).toString("base64");
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
writeFileSync(
  `${OUT}/index.html`,
  `<!doctype html><meta charset="utf-8"><title>岬ゲンの声の聞き比べ</title>
<style>body{font:15px system-ui,sans-serif;margin:24px;max-width:900px}td{padding:6px 10px;border-bottom:1px solid #ddd;vertical-align:middle}audio{height:32px}small{color:#666}</style>
<h1>岬ゲン（しおかぜ便りの相方）の声の聞き比べ</h1>
<p>台詞 1「${esc(LINES[0])}」<br>台詞 2「${esc(LINES[1])}」<br><small>どれも速さ 0.93。番号で選んでください。</small></p>
<table>${rows
    .map((r) => `<tr><td>${r.n}</td><td>${esc(r.name)} ${esc(r.style)}<br><small>${r.eng}・${esc(r.memo)}</small></td>${r.files.map((f) => `<td><audio controls preload="auto" src="${mp3(f)}"></audio></td>`).join("")}</tr>`)
    .join("\n")}</table>`,
);
console.log(`${OUT}/index.html`);
