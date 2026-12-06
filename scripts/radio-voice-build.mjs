// ラジオの声を作る（声の草案 8 章・13.5・13.13）。台本（assets-source/radio/script.json）を、
// 手元の VOICEVOX か AivisSpeech のエンジンで声にし、ffmpeg で整えて public/radio/voice/ に置き、目録（manifest.json）を書く。
// - VOICEVOX の人: 読み（kana）を渡し、抑揚を足す（radio-voice-shape.mjs。voices.json の shape）
// - AivisSpeech の人（engine: "aivis"）: 漢字の文を渡す（文の意味から抑揚が付く）。読み違える語は READING で直してから渡す
//
// 使い方: 使うエンジンを起動してから  node scripts/radio-voice-build.mjs [--only shiokaze] [--force]
//   - 声の話者は assets-source/radio/voices.json
//   - 合成した WAV は assets-source/radio/wav/ に残す（git に入れない）。読み・話者・設定が同じなら作り直さない
//   - 整え: 前後の無音を詰めて 0.1 秒の間を付け、大きさを約 −16 LUFS にそろえ、AAC（.m4a）モノラル 48 kbps にする
//   - 短い台詞は {station}/{id}.m4a、トークは発言ごとに {station}/{id}.{発言の番号 1〜}.m4a
//   - 雑学の局（声の草案 15 章・17 章）: assets-source/radio/trivia/*.json の本を、ジャンルを受け持つ語り手（voices.json の genres）で
//     段落ごとに trivia/{本の id}.{段落の番号 1〜}.m4a にする。読みは渡さず漢字の文で読ませる。長いので 24 kHz・32 kbps に下げる。
//     本ごとの段落の長さを src/audio/radio-trivia-plan.json に書く（アプリは曲の並びを、この長さから声を読む前に決める）
// 環境変数: VOICEVOX_URL（既定 http://127.0.0.1:50021）、AIVIS_URL（既定 http://127.0.0.1:10101）、FFMPEG・FFPROBE（既定は PATH の ffmpeg・ffprobe）

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { shape } from "./radio-voice-shape.mjs";

const ENGINES = { voicevox: process.env.VOICEVOX_URL ?? "http://127.0.0.1:50021", aivis: process.env.AIVIS_URL ?? "http://127.0.0.1:10101" };
/** AivisSpeech が読み違える語（漢字の文の中で、仮名に替えてから渡す） */
const READING = [
  // 歌い手の「灯（あかり）」を「ひ」と読む（街灯・灯台・灯りは替えない）
  [/(?<![\u4e00-\u9fff])灯(?![\u4e00-\u9fffり])/g, "あかり"],
];
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const FFPROBE = process.env.FFPROBE ?? "ffprobe";
const overridesPath = "assets-source/radio/reading-overrides.json";
const readingOverrides = existsSync(overridesPath) ? JSON.parse(readFileSync(overridesPath, "utf8")) : {};
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const force = process.argv.includes("--force");

const script = JSON.parse(readFileSync("assets-source/radio/script.json", "utf8"));
const { voices, engine: engineWant } = JSON.parse(readFileSync("assets-source/radio/voices.json", "utf8"));
const engineOf = (v) => v.engine ?? "voicevox";
// 雑学の本（ジャンルを受け持つ語り手を引く）
const TRIVIA_DIR = "assets-source/radio/trivia";
const triviaVoice = Object.fromEntries(Object.entries(voices).filter(([k]) => k.startsWith("trivia.")).flatMap(([k, v]) => (v.genres ?? []).map((g) => [g, k.split(".")[1]])));
const trivia = readdirSync(TRIVIA_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .flatMap((f) => JSON.parse(readFileSync(`${TRIVIA_DIR}/${f}`, "utf8")).trivia)
  .map((t) => {
    const speaker = triviaVoice[t.genre];
    if (!speaker) throw new Error(`${t.id}: ジャンル ${t.genre} を受け持つ語り手が voices.json に無い`);
    return { ...t, speaker };
  });
if (new Set(trivia.map((t) => t.id)).size !== trivia.length) throw new Error("雑学の本の id が重なっている");
const WAV = "assets-source/radio/wav";
const OUT = "public/radio/voice";
// 前後の無音を詰めて 0.1 秒の間を付ける。大きさは 2 回通す（1 回目で測り、2 回目は測った値で一律に上げ下げする。
// 1 回だけだと短い台詞が小さくなる。−16 LUFS・ピーク −1.5 dB）
const TRIM = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,adelay=100,apad=pad_dur=0.1";
const LOUD = "loudnorm=I=-16:TP=-1.5:LRA=11";
const FILTER = `${TRIM},${LOUD}:linear=true`;

// 使うエンジンの版を見て、AivisSpeech の人は話者の名前とスタイルから番号を引く
for (const e of new Set(Object.values(voices).map(engineOf))) {
  const ver = await (await fetch(`${ENGINES[e]}/version`)).json().catch(() => null);
  if (!ver) throw new Error(`${e} のエンジンに繋がらない: ${ENGINES[e]}`);
  const want = e === "voicevox" ? engineWant : voices[Object.keys(voices).find((k) => engineOf(voices[k]) === e)].engineVersion;
  if (want && ver !== want) console.warn(`${e} のエンジンの版が ${ver}（voices.json は ${want}）。声が前と変わることがある`);
  if (e === "aivis") {
    const speakers = await (await fetch(`${ENGINES.aivis}/speakers`)).json();
    for (const v of Object.values(voices).filter((x) => engineOf(x) === "aivis")) {
      const st = speakers.find((s) => s.name === v.model)?.styles.find((x) => x.name === v.modelStyle);
      if (!st) throw new Error(`AivisSpeech に「${v.model}」の「${v.modelStyle}」が入っていない`);
      v.speaker = st.id;
    }
  }
}

// 局は voices.json に話し手のいる物だけ（台本に残っている前の局の行は飛ばす。声の草案 14 章）
const stations = new Set(Object.keys(voices).map((k) => k.split(".")[0]));
const lines = script.lines.filter((l) => stations.has(l.station));
const dropped = script.lines.length - lines.length;
if (dropped) console.warn(`話し手のいない局の行を ${dropped} 本飛ばした（${[...new Set(script.lines.filter((l) => !stations.has(l.station)).map((l) => l.station))].join("・")}）`);

// 作る物の一覧: [出す名前, 局, 話す人（host / partner。短い台詞は speaker が無ければ話し手）, kana, 文字]
const jobs = [];
for (const l of lines) {
  if (only && l.station !== only) continue;
  if (l.kind === "talk") l.parts.forEach((p, i) => jobs.push({ key: `${l.id}.${i + 1}`, station: l.station, who: p.speaker, kana: p.kana, text: p.text }));
  else jobs.push({ key: l.id, station: l.station, who: l.speaker ?? "host", kana: l.kana, text: l.text });
}
if (!only || only === "trivia") for (const t of trivia) t.parts.forEach((p, i) => jobs.push({ key: `${t.id}.${i + 1}`, station: "trivia", who: t.speaker, text: p.text }));
/** 書き出しの音（雑学は長いので下げる。声の草案 17 章）【初期値】 */
const encOf = (job) => (job.station === "trivia" ? ["-ar", "24000", "-b:a", "32k"] : ["-ar", "48000", "-b:a", "48k"]);

/** エンジンに渡す文（VOICEVOX は読み、AivisSpeech は読み違いを直した漢字の文） */
function input(job, v) {
  const override = readingOverrides[job.key];
  if (override && override.text !== job.text) throw new Error("読み上げの補正を確認してください: " + job.key);
  if (override && engineOf(v) === "voicevox") return override.tts;
  // 雑学の本には読みが無いので、VOICEVOX にも漢字の文を渡す（エンジンが読みを付ける。声の草案 15.2）
  if (engineOf(v) === "voicevox") return job.kana ?? job.text;
  return READING.reduce((t, [re, to]) => t.replace(re, to), override?.tts ?? job.text);
}

/** 16 bit のモノラル WAV の data（PCM）と標本化の速さを取り出す */
function pcmOf(b) {
  const d = b.indexOf("data");
  return { pcm: b.subarray(d + 8, d + 8 + b.readUInt32LE(d + 4)), rate: b.readUInt32LE(24), channels: b.readUInt16LE(22) };
}

/** 前後の無音（振れ幅 400 未満）を削り、0.04 秒だけ残す */
function trimPcm(pcm, rate) {
  const n = pcm.length >> 1;
  let a = 0, z = n - 1;
  while (a < n && Math.abs(pcm.readInt16LE(a * 2)) < 400) a++;
  while (z > a && Math.abs(pcm.readInt16LE(z * 2)) < 400) z--;
  const pad = Math.round(0.04 * rate);
  return pcm.subarray(Math.max(0, a - pad) * 2, Math.min(n, z + pad) * 2);
}

function wavOf(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** 読点・句点の後ろで区切る（読点で終わる 5 字未満の切れ端は次とつなぐ） */
function chunksOf(text) {
  const out = [];
  for (const m of text.matchAll(/[^、。！？]+[、。！？」』]*/g)) {
    const c = m[0];
    if (out.length && [...out[out.length - 1]].length < 5 && /、$/.test(out[out.length - 1])) out[out.length - 1] += c;
    else out.push(c);
  }
  return out.length ? out : [text];
}

/**
 * AivisSpeech の人で voices.json に gaps がある時: 読点・句点ごとに区切って読ませ、間に決めた長さの無音を入れてつなぐ。
 * AivisSpeech は pauseLength・pauseLengthScale を渡しても句読点の間がほとんど変わらない（2026-12-03 に測った。読点で 0.1〜0.2 秒）。
 * 文吾の読み上げがせわしないとのユーザーの指摘（2026-12-03）で入れた
 */
async function synthGaps(job, v, wavPath) {
  const E = ENGINES.aivis;
  const parts = [];
  let rate = 48000;
  for (const c of chunksOf(input(job, v))) {
    const q = await (await fetch(`${E}/audio_query?speaker=${v.speaker}&text=${encodeURIComponent(c)}`, { method: "POST" })).json();
    Object.assign(q, { speedScale: v.speed, prePhonemeLength: 0.02, postPhonemeLength: 0.02, outputSamplingRate: 48000 });
    if (v.emotion !== undefined) q.intonationScale = v.emotion;
    const r = await fetch(`${E}/synthesis?speaker=${v.speaker}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) });
    if (!r.ok) throw new Error(`${job.key}: 合成に失敗 ${r.status}`);
    const w = pcmOf(Buffer.from(await r.arrayBuffer()));
    if (w.channels !== 1) throw new Error(`${job.key}: モノラルでない WAV`);
    rate = w.rate;
    parts.push(trimPcm(w.pcm, rate));
    const gap = /[。！？][」』]*$/.test(c) ? v.gaps.period : /、$/.test(c) ? v.gaps.comma : 0;
    parts.push(Buffer.alloc(Math.round(gap * rate) * 2));
  }
  parts.pop();
  writeFileSync(wavPath, wavOf(Buffer.concat(parts), rate));
}

async function synth(job, v, wavPath) {
  if (engineOf(v) === "aivis" && v.gaps) return synthGaps(job, v, wavPath);
  const E = ENGINES[engineOf(v)];
  const text = input(job, v);
  const q = await (await fetch(`${E}/audio_query?speaker=${v.speaker}&text=${encodeURIComponent(text)}`, { method: "POST" })).json();
  Object.assign(q, { speedScale: v.speed, prePhonemeLength: 0.05, postPhonemeLength: 0.05, outputSamplingRate: 48000 });
  // AivisSpeech の intonationScale はスタイルの感情の強さ（1 が既定。小さいほど落ち着く）
  if (engineOf(v) === "aivis" && v.emotion !== undefined) q.intonationScale = v.emotion;
  // 文と文の間の長さ（AivisSpeech。VOICEVOX は shape.pause。2026-12-03）
  if (engineOf(v) === "aivis" && v.pause !== undefined) q.pauseLengthScale = v.pause;
  if (engineOf(v) === "voicevox") {
    Object.assign(q, { pitchScale: v.pitch, intonationScale: v.intonation });
    // 抑揚を足す（声の草案 13.11 の C）
    if (v.shape) shape(q, job.text, v.shape);
  }
  const r = await fetch(`${E}/synthesis?speaker=${v.speaker}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) });
  if (!r.ok) throw new Error(`${job.key}: 合成に失敗 ${r.status}`);
  writeFileSync(wavPath, Buffer.from(await r.arrayBuffer()));
}

/** 1 回目: 大きさを測る（loudnorm の JSON は標準エラーに出る） */
function measure(wavPath) {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-nostats", "-i", wavPath, "-af", `${TRIM},${LOUD}:print_format=json`, "-f", "null", "-"], { encoding: "utf8" });
  return JSON.parse(r.stderr.match(/{[^{}]*"input_i"[^{}]*}/)[0]);
}

const manifestPath = `${OUT}/manifest.json`;
const old = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { items: {} };
const items = { ...old.items };
let made = 0;
let kept = 0;
const t0 = Date.now();
for (const job of jobs) {
  const v = voices[`${job.station}.${job.who}`];
  const wavSig = createHash("sha1")
    .update(JSON.stringify(engineOf(v) === "voicevox" ? [input(job, v), v.speaker, v.speed, v.pitch, v.intonation, v.shape ?? null] : ["aivis", input(job, v), v.model, v.modelStyle, v.speed, ...(v.emotion !== undefined ? [v.emotion] : []), ...(v.pause !== undefined ? [{ pause: v.pause }] : []), ...(v.gaps ? [{ gaps: v.gaps }] : [])]))
    .digest("hex")
    .slice(0, 12);
  const enc = encOf(job);
  const sig = createHash("sha1")
    .update(JSON.stringify(job.station === "trivia" ? [wavSig, FILTER, enc] : [wavSig, FILTER]))
    .digest("hex")
    .slice(0, 12);
  const wavPath = `${WAV}/${job.station}/${job.key}.wav`;
  const outPath = `${OUT}/${job.station}/${job.key}.m4a`;
  // 外で作って取り込んだ声（目録の src に元の版。radio-longform-import.mjs）は、--force でも作り直さない
  if ((items[job.key]?.src || (!force && items[job.key]?.sig === sig)) && existsSync(outPath)) {
    kept++;
    continue;
  }
  mkdirSync(dirname(wavPath), { recursive: true });
  mkdirSync(dirname(outPath), { recursive: true });
  // 読み・話者・設定が同じ WAV があれば合成しない（整えだけ変えた時）
  if (force || items[job.key]?.wavSig !== wavSig || !existsSync(wavPath)) await synth(job, v, wavPath);
  const m = measure(wavPath);
  const second = `${TRIM},${LOUD}:linear=true:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}`;
  execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-i", wavPath, "-af", second, "-ac", "1", "-c:a", "aac", ...enc, outPath]);
  const dur = Number(execFileSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", outPath]).toString().trim());
  items[job.key] = { dur: Math.round(dur * 100) / 100, sig, wavSig };
  made++;
  if (made % 20 === 0) console.log(`${made} 本 …（${Math.round((Date.now() - t0) / 1000)} 秒）`);
}

// 台本に無くなった物は目録から外す（--only の時は他の局を残す）
const keys = new Set(jobs.map((j) => j.key));
for (const k of Object.keys(items)) {
  if (keys.has(k) || (only && !k.startsWith(`${only}.`))) continue;
  delete items[k];
  // 配信する所からも消す（--only でない時は、局ごと無くなった物も）
  rmSync(`${OUT}/${k.split(".")[0]}/${k}.m4a`, { force: true });
}
if (!only) for (const d of readdirSync(OUT, { withFileTypes: true })) if (d.isDirectory() && !stations.has(d.name)) rmSync(`${OUT}/${d.name}`, { recursive: true, force: true });

const credits = [...new Set(Object.values(voices).map((v) => v.credit))];
const manifest = { version: (old.version ?? 0) + (made ? 1 : 0), credits, items: Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b))) };
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + "\n");

// アプリが読む台本（src/audio/radio-script.ts の RadioScript）: 読み（kana）・題・名前の欄を除いて小さくする
const names = {};
for (const [k, v] of Object.entries(voices)) {
  const [st, who] = k.split(".");
  (names[st] ??= {})[who] = { ja: v.name, en: v.nameEn };
}
const slim = lines.map((l) =>
  l.kind === "talk"
    ? { id: l.id, station: l.station, kind: l.kind, when: l.when, ...(l.fit ? { fit: l.fit } : {}), parts: l.parts.map((p) => ({ speaker: p.speaker, text: p.text, en: p.en })) }
    : { id: l.id, station: l.station, kind: l.kind, ...(l.when !== undefined ? { when: l.when } : {}), ...(l.for ? { for: l.for } : {}), ...(l.speaker ? { speaker: l.speaker } : {}), ...(l.fit ? { fit: l.fit } : {}), text: l.text, en: l.en },
);
// 雑学の本（題は日本語だけ。英語の題は依頼文に無い）
const triviaSlim = trivia.map((t) => ({ id: t.id, genre: t.genre, speaker: t.speaker, title: t.title, ...(t.fit ? { fit: t.fit } : {}), parts: t.parts.map((p) => ({ text: p.text, en: p.en })) }));
writeFileSync(`${OUT}/script.json`, JSON.stringify({ version: manifest.version, names, lines: slim, trivia: triviaSlim }) + "\n");
// 雑学の局の並びを決める長さ（アプリに入れる。src/audio/radio.ts）。声の無い段落は字数からの見込み
const est = (text) => Math.round(Math.max(1.5, [...text].length * 0.17 + 0.4) * 100) / 100;
const plan = trivia.map((t) => ({ id: t.id, ...(t.fit ? { fit: t.fit } : {}), parts: t.parts.map((p, i) => items[`${t.id}.${i + 1}`]?.dur ?? est(p.text)) }));
writeFileSync("src/audio/radio-trivia-plan.json", JSON.stringify({ version: manifest.version, pieces: plan }) + "\n");
console.log(`作った ${made} 本・そのまま ${kept} 本（${Math.round((Date.now() - t0) / 1000)} 秒）。目録の版 ${manifest.version}`);
