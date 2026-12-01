// ラジオの声を作る（声の草案 8 章・13.5）。台本（assets-source/radio/script.json）の読み（kana）を、
// 手元の VOICEVOX のエンジンで声にし、ffmpeg で整えて public/radio/voice/ に置き、目録（manifest.json）を書く。
//
// 使い方: VOICEVOX を起動してから  node scripts/radio-voice-build.mjs [--only shiokaze] [--force]
//   - 声の話者は assets-source/radio/voices.json
//   - 合成した WAV は assets-source/radio/wav/ に残す（git に入れない）。読み・話者・設定が同じなら作り直さない
//   - 整え: 前後の無音を詰めて 0.1 秒の間を付け、大きさを約 −16 LUFS にそろえ、AAC（.m4a）モノラル 48 kbps にする
//   - 短い台詞は {station}/{id}.m4a、トークは発言ごとに {station}/{id}.{発言の番号 1〜}.m4a
// 環境変数: VOICEVOX_URL（既定 http://127.0.0.1:50021）、FFMPEG・FFPROBE（既定は PATH の ffmpeg・ffprobe）

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const ENGINE = process.env.VOICEVOX_URL ?? "http://127.0.0.1:50021";
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const FFPROBE = process.env.FFPROBE ?? "ffprobe";
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const force = process.argv.includes("--force");

const script = JSON.parse(readFileSync("assets-source/radio/script.json", "utf8"));
const { voices, engine: engineWant } = JSON.parse(readFileSync("assets-source/radio/voices.json", "utf8"));
const WAV = "assets-source/radio/wav";
const OUT = "public/radio/voice";
// 前後の無音を詰めて 0.1 秒の間を付ける。大きさは 2 回通す（1 回目で測り、2 回目は測った値で一律に上げ下げする。
// 1 回だけだと短い台詞が小さくなる。−16 LUFS・ピーク −1.5 dB）
const TRIM = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,adelay=100,apad=pad_dur=0.1";
const LOUD = "loudnorm=I=-16:TP=-1.5:LRA=11";
const FILTER = `${TRIM},${LOUD}:linear=true`;

const ver = await (await fetch(`${ENGINE}/version`)).json().catch(() => null);
if (!ver) throw new Error(`VOICEVOX のエンジンに繋がらない: ${ENGINE}`);
if (ver !== engineWant) console.warn(`エンジンの版が ${ver}（voices.json は ${engineWant}）。声が前と変わることがある`);

// 作る物の一覧: [出す名前, 局, 話す人（host / partner）, kana, 文字]
const jobs = [];
for (const l of script.lines) {
  if (only && l.station !== only) continue;
  if (l.kind === "talk") l.parts.forEach((p, i) => jobs.push({ key: `${l.id}.${i + 1}`, station: l.station, who: p.speaker, kana: p.kana, text: p.text }));
  else jobs.push({ key: l.id, station: l.station, who: "host", kana: l.kana, text: l.text });
}

async function synth(job, v, wavPath) {
  const q = await (await fetch(`${ENGINE}/audio_query?speaker=${v.speaker}&text=${encodeURIComponent(job.kana)}`, { method: "POST" })).json();
  Object.assign(q, { speedScale: v.speed, pitchScale: v.pitch, intonationScale: v.intonation, prePhonemeLength: 0.05, postPhonemeLength: 0.05, outputSamplingRate: 48000 });
  const r = await fetch(`${ENGINE}/synthesis?speaker=${v.speaker}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) });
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
  const wavSig = createHash("sha1").update(JSON.stringify([job.kana, v.speaker, v.speed, v.pitch, v.intonation])).digest("hex").slice(0, 12);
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
  if (force || (items[job.key]?.wavSig ?? wavSig) !== wavSig || !existsSync(wavPath)) await synth(job, v, wavPath);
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
for (const k of Object.keys(items)) if (!keys.has(k) && (!only || k.startsWith(`${only}.`))) delete items[k];

const credits = [...new Set(Object.values(voices).map((v) => v.credit))];
const manifest = { version: (old.version ?? 0) + (made ? 1 : 0), credits, items: Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b))) };
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + "\n");

// アプリが読む台本（src/audio/radio-script.ts の RadioScript）: 読み（kana）・題・名前の欄を除いて小さくする
const names = {};
for (const [k, v] of Object.entries(voices)) {
  const [st, who] = k.split(".");
  (names[st] ??= {})[who] = { ja: v.name, en: v.nameEn };
}
const slim = script.lines.map((l) =>
  l.kind === "talk"
    ? { id: l.id, station: l.station, kind: l.kind, when: l.when, ...(l.fit ? { fit: l.fit } : {}), parts: l.parts.map((p) => ({ speaker: p.speaker, text: p.text, en: p.en })) }
    : { id: l.id, station: l.station, kind: l.kind, ...(l.when !== undefined ? { when: l.when } : {}), text: l.text, en: l.en },
);
writeFileSync(`${OUT}/script.json`, JSON.stringify({ version: manifest.version, names, lines: slim }) + "\n");
console.log(`作った ${made} 本・そのまま ${kept} 本（${Math.round((Date.now() - t0) / 1000)} 秒）。目録の版 ${manifest.version}`);
