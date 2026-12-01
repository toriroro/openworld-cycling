// AivisSpeech で、抑揚の聞き比べ（radio-voice-samples.mjs）と同じ台詞を読ませる（声の草案 13.12）。
// AivisSpeech を起動し、assets-source/radio/voices-aivis.json の型を入れてから:
//   node scripts/radio-voice-aivis.mjs   → artifacts/radio/voice-samples/aivis/index.html（VOICEVOX の C と並べる）
// AivisSpeech は VOICEVOX と同じ形（audio_query → synthesis）で呼べる。違い: intonationScale は「スタイルの感情の強さ」、
// pitchScale を変えると音が荒れる、間の長さは効かない。なので速さ以外は触らない。仮名ではなく漢字の文を渡す（文の意味から抑揚を付けるため）。

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const ENGINE = process.env.AIVIS_URL ?? "http://127.0.0.1:10101";
const OUT = "artifacts/radio/voice-samples/aivis";
mkdirSync(OUT, { recursive: true });
const script = JSON.parse(readFileSync("assets-source/radio/script.json", "utf8"));
const { voices } = JSON.parse(readFileSync("assets-source/radio/voices-aivis.json", "utf8"));
const vv = JSON.parse(readFileSync("assets-source/radio/voices.json", "utf8")).voices;
const find = (id) => script.lines.find((l) => l.id === id);
const SETS = [
  { who: "shiokaze.host", parts: [find("shiokaze.ident.1"), find("shiokaze.weather_now.rain.1"), find("shiokaze.talk.town.2").parts[0]] },
  { who: "shiokaze.partner", parts: [find("shiokaze.talk.town.2").parts[1], find("shiokaze.talk.town.2").parts[5]] },
  { who: "machikado.host", parts: [find("machikado.ident.1"), find("machikado.talk.song.1").parts[2], find("machikado.talk.song.1").parts[4]] },
  { who: "machikado.partner", parts: [find("machikado.talk.song.1").parts[3], find("machikado.talk.song.1").parts[5]] },
  { who: "yofuke.host", parts: [find("yofuke.ident.2"), find("yofuke.weather_now.rain.1"), find("yofuke.talk.delivery.1").parts[0]] },
  { who: "yofuke.partner", parts: [find("yofuke.talk.delivery.1").parts[1], find("yofuke.talk.delivery.1").parts[5]] },
];

const speakers = await (await fetch(`${ENGINE}/speakers`)).json().catch(() => null);
if (!speakers) throw new Error(`AivisSpeech のエンジンに繋がらない: ${ENGINE}（AivisSpeech を起動しておく）`);
console.log("入っている話者:", speakers.map((s) => `${s.name}（${s.styles.map((x) => x.name).join("・")}）`).join(" / "));
const styleId = (name, style) => {
  const sp = speakers.find((s) => s.name === name) ?? speakers.find((s) => s.name.includes(name) || name.includes(s.name));
  if (sp && !sp.styles.some((x) => x.name === style)) return null;
  const st = sp?.styles.find((x) => x.name === style) ?? sp?.styles[0];
  return st ? { id: st.id, label: `${sp.name} ${st.name}` } : null;
};

/** WAV を順につなぐ（先頭 44 バイトの見出しを付け直す） */
function join(wavs) {
  const datas = wavs.map((w) => w.subarray(44));
  const len = datas.reduce((a, d) => a + d.length, 0);
  const head = Buffer.from(wavs[0].subarray(0, 44));
  head.writeUInt32LE(36 + len, 4);
  head.writeUInt32LE(len, 40);
  return Buffer.concat([head, ...datas]);
}

let html = `<!doctype html><meta charset="utf-8"><title>ラジオの声 AivisSpeech</title><style>body{font:15px system-ui,sans-serif;max-width:820px;margin:16px auto;padding:0 16px}h2{font-size:15px;margin:20px 0 4px}.t{color:#666;font-size:12px;margin:0 0 6px}.c{display:flex;gap:10px;align-items:center;margin:3px 0}.n{width:260px}audio{height:30px}</style><h1 style="font-size:18px">ラジオの声: VOICEVOX（C）と AivisSpeech</h1>`;
for (const set of SETS) {
  const want = voices[set.who];
  // 候補の型が入っていなければ、代わりの型（fallback）で読ませる（聞き比べのためだけ）
  let st = styleId(want.speaker, want.style);
  if (!st && want.fallback) {
    st = styleId(want.fallback.speaker, want.fallback.style);
    if (st) st.label += `（${want.speaker} が無いので代わり）`;
  }
  html += `<h2>${vv[set.who].name}</h2><p class="t">${set.parts.map((p) => p.text).join(" ／ ")}</p>`;
  html += `<div class="c"><span class="n">VOICEVOX ${vv[set.who].style}（C）</span><audio controls preload="none" src="../intonation/${set.who}.C.wav"></audio></div>`;
  if (!st) {
    html += `<p class="t">AivisSpeech: 「${want.speaker}」が入っていない</p>`;
    console.log(`${set.who}: ${want.speaker} が入っていない`);
    continue;
  }
  const wavs = [];
  for (const p of set.parts) {
    const q = await (await fetch(`${ENGINE}/audio_query?speaker=${st.id}&text=${encodeURIComponent(p.text)}`, { method: "POST" })).json();
    Object.assign(q, { speedScale: vv[set.who].speed, prePhonemeLength: 0.1, postPhonemeLength: 0.3, outputSamplingRate: 48000 });
    const r = await fetch(`${ENGINE}/synthesis?speaker=${st.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) });
    wavs.push(Buffer.from(await r.arrayBuffer()));
  }
  writeFileSync(`${OUT}/${set.who}.wav`, join(wavs));
  html += `<div class="c"><span class="n">AivisSpeech ${st.label}</span><audio controls preload="none" src="${set.who}.wav"></audio></div>`;
  console.log(`${set.who}: ${st.label}`);
}
writeFileSync(`${OUT}/index.html`, html);
