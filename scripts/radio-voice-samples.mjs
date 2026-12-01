// ラジオの声の抑揚の聞き比べを作る（声の草案 13.11）。手元の VOICEVOX で、同じ台詞を 3 通りに読ませる:
//   A 今のまま / B 抑揚を大きく / C B に文の下がり・「！」の上げ・間の調整を足す（radio-voice-shape.mjs）
// 使い方: node scripts/radio-voice-samples.mjs → artifacts/radio/voice-samples/intonation/index.html

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { shape } from "./radio-voice-shape.mjs";

const ENGINE = process.env.VOICEVOX_URL ?? "http://127.0.0.1:50021";
const OUT = "artifacts/radio/voice-samples/intonation";
mkdirSync(OUT, { recursive: true });
const script = JSON.parse(readFileSync("assets-source/radio/script.json", "utf8"));
const { voices } = JSON.parse(readFileSync("assets-source/radio/voices.json", "utf8"));
const find = (id) => script.lines.find((l) => l.id === id);
// 役ごとに 2〜3 発言（トークは続けて読ませる）
const SETS = [
  { who: "shiokaze.host", parts: [find("shiokaze.ident.1"), find("shiokaze.weather_now.rain.1"), find("shiokaze.talk.town.2").parts[0]] },
  { who: "shiokaze.partner", parts: [find("shiokaze.talk.town.2").parts[1], find("shiokaze.talk.town.2").parts[5]] },
  { who: "machikado.host", parts: [find("machikado.ident.1"), find("machikado.talk.song.1").parts[2], find("machikado.talk.song.1").parts[4]] },
  { who: "machikado.partner", parts: [find("machikado.talk.song.1").parts[3], find("machikado.talk.song.1").parts[5]] },
  { who: "yofuke.host", parts: [find("yofuke.ident.2"), find("yofuke.weather_now.rain.1"), find("yofuke.talk.delivery.1").parts[0]] },
  { who: "yofuke.partner", parts: [find("yofuke.talk.delivery.1").parts[1], find("yofuke.talk.delivery.1").parts[5]] },
];
// B・C の設定（役ごと。元気な人は抑揚と間を大きく・短く、落ち着いた人・夜は控えめに）
const TUNE = {
  "shiokaze.host": { intonation: 1.35, fall: 0.12, pause: 1.15 },
  "shiokaze.partner": { intonation: 1.3, fall: 0.1, pause: 1.2 },
  "machikado.host": { intonation: 1.5, fall: 0.14, lift: 0.07, pause: 0.9 },
  "machikado.partner": { intonation: 1.35, fall: 0.12, pause: 1.0 },
  "yofuke.host": { intonation: 1.2, fall: 0.1, pause: 1.3 },
  "yofuke.partner": { intonation: 1.2, fall: 0.08, pause: 1.2 },
};

async function say(v, text, kana, mode) {
  const q = await (await fetch(`${ENGINE}/audio_query?speaker=${v.speaker}&text=${encodeURIComponent(kana)}`, { method: "POST" })).json();
  Object.assign(q, { speedScale: v.speed, pitchScale: v.pitch, intonationScale: v.intonation, prePhonemeLength: 0.1, postPhonemeLength: 0.3, outputSamplingRate: 48000 });
  const t = TUNE[mode.who];
  if (mode.m === "B") q.intonationScale = t.intonation;
  if (mode.m === "C") shape(q, text, t);
  const r = await fetch(`${ENGINE}/synthesis?speaker=${v.speaker}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) });
  return Buffer.from(await r.arrayBuffer());
}

/** WAV を順につなぐ（同じ形の 16 bit の WAV。先頭 44 バイトの見出しを付け直す） */
function join(wavs) {
  const datas = wavs.map((w) => w.subarray(44));
  const len = datas.reduce((a, d) => a + d.length, 0);
  const head = Buffer.from(wavs[0].subarray(0, 44));
  head.writeUInt32LE(36 + len, 4);
  head.writeUInt32LE(len, 40);
  return Buffer.concat([head, ...datas]);
}

const NAMES = { A: "今のまま", B: "抑揚を大きく", C: "抑揚＋文の下がり・間" };
let html = `<!doctype html><meta charset="utf-8"><title>ラジオの声の抑揚</title><style>body{font:15px system-ui,sans-serif;max-width:820px;margin:16px auto;padding:0 16px}h2{font-size:15px;margin:20px 0 4px}.t{color:#666;font-size:12px;margin:0 0 6px}.c{display:flex;gap:10px;align-items:center;margin:3px 0}.n{width:170px}audio{height:30px}</style><h1 style="font-size:18px">ラジオの声の抑揚の聞き比べ</h1><p class="t">A: 今の作り方。B: 抑揚の大きさ（intonationScale）だけ上げた物。C: B に、文の頭を高く終わりへ下げる・「！」の文を少し上げる・間の長さを人ごとに変える、を足した物。</p>`;
for (const set of SETS) {
  const v = voices[set.who];
  html += `<h2>${v.name}（${v.style}）</h2><p class="t">${set.parts.map((p) => p.text).join(" ／ ")}</p>`;
  for (const m of ["A", "B", "C"]) {
    const wavs = [];
    for (const p of set.parts) wavs.push(await say(v, p.text, p.kana, { who: set.who, m }));
    const f = `${set.who}.${m}.wav`;
    writeFileSync(`${OUT}/${f}`, join(wavs));
    html += `<div class="c"><span class="n">${m} ${NAMES[m]}</span><audio controls preload="none" src="${f}"></audio></div>`;
  }
  console.log(set.who);
}
writeFileSync(`${OUT}/index.html`, html);
