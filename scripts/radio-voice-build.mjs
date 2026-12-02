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
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const force = process.argv.includes("--force");

const script = JSON.parse(readFileSync("assets-source/radio/script.json", "utf8"));
const { voices, engine: engineWant } = JSON.parse(readFileSync("assets-source/radio/voices.json", "utf8"));
const engineOf = (v) => v.engine ?? "voicevox";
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

/** エンジンに渡す文（VOICEVOX は読み、AivisSpeech は読み違いを直した漢字の文） */
function input(job, v) {
  if (engineOf(v) === "voicevox") return job.kana;
  return READING.reduce((t, [re, to]) => t.replace(re, to), job.text);
}

async function synth(job, v, wavPath) {
  const E = ENGINES[engineOf(v)];
  const text = input(job, v);
  const q = await (await fetch(`${E}/audio_query?speaker=${v.speaker}&text=${encodeURIComponent(text)}`, { method: "POST" })).json();
  Object.assign(q, { speedScale: v.speed, prePhonemeLength: 0.05, postPhonemeLength: 0.05, outputSamplingRate: 48000 });
  // AivisSpeech の intonationScale はスタイルの感情の強さ（1 が既定。小さいほど落ち着く）
  if (engineOf(v) === "aivis" && v.emotion !== undefined) q.intonationScale = v.emotion;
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
    .update(JSON.stringify(engineOf(v) === "voicevox" ? [job.kana, v.speaker, v.speed, v.pitch, v.intonation, v.shape ?? null] : ["aivis", input(job, v), v.model, v.modelStyle, v.speed, ...(v.emotion !== undefined ? [v.emotion] : [])]))
    .digest("hex")
    .slice(0, 12);
  const sig = createHash("sha1").update(JSON.stringify([wavSig, FILTER])).digest("hex").slice(0, 12);
  const wavPath = `${WAV}/${job.station}/${job.key}.wav`;
  const outPath = `${OUT}/${job.station}/${job.key}.m4a`;
  if (!force && items[job.key]?.sig === sig && existsSync(outPath)) {
    kept++;
    continue;
  }
  mkdirSync(dirname(wavPath), { recursive: true });
  mkdirSync(dirname(outPath), { recursive: true });
  // 読み・話者・設定が同じ WAV があれば合成しない（整えだけ変えた時）
  if (force || items[job.key]?.wavSig !== wavSig || !existsSync(wavPath)) await synth(job, v, wavPath);
  const m = measure(wavPath);
  const second = `${TRIM},${LOUD}:linear=true:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}`;
  execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-i", wavPath, "-af", second, "-ac", "1", "-ar", "48000", "-c:a", "aac", "-b:a", "48k", outPath]);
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
writeFileSync(`${OUT}/script.json`, JSON.stringify({ version: manifest.version, names, lines: slim }) + "\n");
console.log(`作った ${made} 本・そのまま ${kept} 本（${Math.round((Date.now() - t0) / 1000)} 秒）。目録の版 ${manifest.version}`);
