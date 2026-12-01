// ラジオの台本（外部の LLM が作った JSON）を確かめる。声の草案 5・6・7・13 章、依頼文 docs/radio/script-request.md の決め事。
// 使い方: node scripts/radio-script-check.mjs [台本.json] [--trial]
//   --trial: 試しの数（1 局 42 行とトーク 10 本）で数を見る。無ければ全部の数（1 局 74 行）。
// 出す物: 誤り（直さないと声にしない）と、気になる所（人が読んで決める）。最後に件数。終了コードは誤りがあれば 1。

import { readFileSync } from "node:fs";

const file = process.argv.find((a, i) => i >= 2 && !a.startsWith("--")) ?? "assets-source/radio/script.json";
const trial = process.argv.includes("--trial");
const j = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));

const STATIONS = ["shiokaze", "machikado", "yofuke"];
const WHEN = {
  ident: [undefined],
  time: ["morning", "noon", "evening", "night", "late"],
  weather_now: ["clear", "cloudy", "fog", "rain", "snow"],
  weather_change: ["clear", "cloudy", "fog", "rain", "snow"],
  goals: ["none", "some", "all_done"],
  ride: ["bike", "car", "any"],
  song_intro: ["0", "1", "2", "3", "4", "5", "6", "7"],
  talk: ["mail", "town", "song", "delivery"],
};
// when ごとの数（試し / 全部）
const COUNT = trial
  ? { ident: 3, time: 2, weather_now: 2, weather_change: 1, goals: 1, ride: 1, song_intro: 1, talk: { mail: 3, town: 3, song: 2, delivery: 2 } }
  : { ident: 6, time: 3, weather_now: 3, weather_change: 2, goals: 2, ride: 2, song_intro: 2, talk: { mail: 3, town: 3, song: 2, delivery: 2 } };

const SONGS = {
  shiokaze: [["朝の港", "あさのみなと", "小森ナギ", "こもりなぎ"], ["坂の上の喫茶", "さかのうえのきっさ", "波止場トリオ", "はとばとりお"], ["夕凪", "ゆうなぎ", "波止場トリオ", "はとばとりお"], ["洗濯日和", "せんたくびより", "小森ナギ", "こもりなぎ"], ["灯台まで", "とうだいまで", "波止場トリオ", "はとばとりお"], ["午後の窓", "ごごのまど", "潮見ハル", "しおみはる"], ["青い自転車", "あおいじてんしゃ", "小森ナギ", "こもりなぎ"], ["潮だまり", "しおだまり", "波止場トリオ", "はとばとりお"]],
  machikado: [["信号が青になったら", "しんごうがあおになったら", "サンデー・ベル", "さんでーべる"], ["駅前ダッシュ", "えきまえだっしゅ", "サンデー・ベル", "さんでーべる"], ["サイダーの泡", "さいだーのあわ", "サンデー・ベル", "さんでーべる"], ["週末パレード", "しゅうまつぱれーど", "三丁目ボーイズ", "さんちょうめぼーいず"], ["角を曲がれば", "かどをまがれば", "三丁目ボーイズ", "さんちょうめぼーいず"], ["晴れのち晴れ", "はれのちはれ", "早瀬リコ", "はやせりこ"], ["速達ハート", "そくたつはーと", "三丁目ボーイズ", "さんちょうめぼーいず"], ["商店街スカイ", "しょうてんがいすかい", "三丁目ボーイズ", "さんちょうめぼーいず"]],
  yofuke: [["街灯", "がいとう", "灯", "あかり"], ["最終バス", "さいしゅうばす", "夜光", "やこう"], ["眠らない港", "ねむらないみなと", "灯", "あかり"], ["雪の音", "ゆきのおと", "霧島レイ", "きりしまれい"], ["遠い踏切", "とおいふみきり", "夜光", "やこう"], ["月の坂", "つきのさか", "灯", "あかり"], ["午前二時", "ごぜんにじ", "灯", "あかり"], ["静かな交差点", "しずかなこうさてん", "霧島レイ", "きりしまれい"]],
};
const SONG_EN = { 朝の港: "Morning Harbor", 坂の上の喫茶: "Café up the Slope", 夕凪: "Evening Calm", 洗濯日和: "Laundry Weather", 灯台まで: "To the Lighthouse", 午後の窓: "Afternoon Window", 青い自転車: "Blue Bicycle", 潮だまり: "Tide Pool", 信号が青になったら: "When the Light Turns Green", 駅前ダッシュ: "Station Dash", サイダーの泡: "Soda Bubbles", 週末パレード: "Weekend Parade", 角を曲がれば: "Round the Corner", 晴れのち晴れ: "Sunny Then Sunny", 速達ハート: "Express Heart", 商店街スカイ: "Arcade Sky", 街灯: "Streetlight", 最終バス: "Last Bus", 眠らない港: "Harbor Awake", 雪の音: "Sound of Snow", 遠い踏切: "Distant Crossing", 月の坂: "Moon Slope", 午前二時: "2 A.M.", 静かな交差点: "Quiet Crossing" };
const ARTIST_EN = { 小森ナギ: "Nagi Komori", 波止場トリオ: "Pier Trio", 潮見ハル: "Haru Shiomi", サンデー・ベル: "Sunday Bell", 三丁目ボーイズ: "Sanchome Boys", 早瀬リコ: "Riko Hayase", 灯: "Akari", 夜光: "Yakoh", 霧島レイ: "Rei Kirishima" };

// 気持ちの決めつけ・標語・宣伝・全年齢・規則の断定・ゲームの外の話（見つけたら人が読む）
const WATCH = [
  [/わくわく|ワクワク|楽しいですね|楽しいでしょう|最高の|きっと気に入|気に入るはず|うれしいでしょう|ドキドキ/, "気持ちの決めつけ？"],
  [/今日も元気に|がんばろう|頑張ろう|レッツ|ファイト/, "標語・決め台詞？"],
  [/違反|禁止|罰金|法律|義務/, "規則の断定？"],
  [/お酒|ビール|酒|たばこ|タバコ|煙草|酔/, "全年齢（お酒・たばこ）"],
  [/セール|割引|お得|宝くじ|くじ|もうけ|儲/, "宣伝・お金もうけ・くじ"],
  [/クリスマス|正月|お盆|バレンタイン|ハロウィン|ニュース|オリンピック/, "季節の行事・ニュース"],
  [/[0-9０-９]/, "数字"],
];
// 数の言葉（短い台詞では言わない。トークでは聞いている人の今の時刻・天気・お金・件数でなければよい）
const NUMWORD = /[一二三四五六七八九十百千万]+(?:時|分|度|件|円|キロ|メートル|位|個|つ目|回目)|何時|何件/;

const errs = [];
const warns = [];
const E = (id, m) => errs.push(`${id}: ${m}`);
const W = (id, m) => warns.push(`${id}: ${m}`);
const len = (s) => [...(s ?? "")].length;
// 読みは平仮名・片仮名どちらで書いてもよいので、比べる時は平仮名にそろえ、中黒を除く
const hira = (s) => (s ?? "").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[・、。！？…　 ]/g, "");
const KANA_OK = /^[ぁ-ゖゝゞァ-ヺーヽヾ、。！？…ー　 ]+$/;

if (j.version !== 1) E("(全体)", `version が 1 でない: ${j.version}`);
const lines = j.lines ?? [];
const ids = new Set();
const texts = new Map();
const names = new Map();
const count = {};
let talkChars = [];

function checkText(id, o, { maxText = 40, isTalk = false } = {}) {
  for (const k of ["text", "kana", "en"]) if (typeof o[k] !== "string" || !o[k].trim()) E(id, `${k} が無い`);
  if (len(o.text) > maxText) E(id, `text が ${len(o.text)} 字（${maxText} 字まで）: ${o.text}`);
  if (len(o.en) > 80) E(id, `en が ${len(o.en)} 字（80 字まで）`);
  if (o.kana && !KANA_OK.test(o.kana)) {
    const bad = [...new Set([...o.kana].filter((c) => !KANA_OK.test(c)))].join("");
    E(id, `kana に仮名と「、。！？……」以外: ${bad}`);
  }
  // 読みの長さが本文と大きく違う（読みの抜け・足し）
  if (o.kana && o.text) {
    const r = len(o.kana.replace(/[、。！？…　 ]/g, "")) / Math.max(1, len(o.text.replace(/[、。！？…「」『』　 ]/g, "")));
    if (r < 0.8 || r > 3.2) W(id, `読みと本文の長さの比 ${r.toFixed(2)}（抜け・足し？）: ${o.text} / ${o.kana}`);
  }
  for (const [re, why] of WATCH) {
    const m = (o.text ?? "").match(re);
    if (m) (why === "数字" && !isTalk ? E : W)(id, `${why}「${m[0]}」: ${o.text}`);
  }
  // 曲名の中の数（午前二時）は除く
  const bare = Object.keys(SONG_EN).reduce((t, n) => t.replaceAll(n, ""), o.text ?? "");
  if (!isTalk && NUMWORD.test(bare)) E(id, `数を言っている: ${o.text}`);
  // 他局・同じ局で同じ文
  const key = (o.text ?? "").replace(/[、。！？…「」『』　 ]/g, "");
  if (texts.has(key)) W(id, `${texts.get(key)} と同じ文: ${o.text}`);
  else texts.set(key, id);
}

for (const l of lines) {
  const id = l.id ?? "(id 無し)";
  if (ids.has(id)) E(id, "id が重なる");
  ids.add(id);
  if (!STATIONS.includes(l.station)) E(id, `station が違う: ${l.station}`);
  if (!(l.kind in WHEN)) {
    E(id, `kind が違う: ${l.kind}`);
    continue;
  }
  if (!WHEN[l.kind].includes(l.when)) E(id, `when が違う: ${l.when}`);
  // id の形
  const want = l.kind === "ident" ? new RegExp(`^${l.station}\\.ident\\.\\d+$`) : new RegExp(`^${l.station}\\.${l.kind}\\.${l.when}\\.\\d+$`);
  if (!want.test(id)) E(id, "id の形が {station}.{kind}.{when}.{連番} でない");
  const ck = `${l.station}|${l.kind}|${l.when ?? ""}`;
  count[ck] = (count[ck] ?? 0) + 1;

  if (l.kind === "talk") {
    if (typeof l.title !== "string" || len(l.title) > 20) E(id, `title が無いか 20 字を超える: ${l.title}`);
    if (!Array.isArray(l.names)) E(id, "names が配列でない");
    else for (const n of l.names) names.set(n, [...(names.get(n) ?? []), id]);
    if (l.fit) {
      const ok = { time: WHEN.time, weather: WHEN.weather_now, season: ["snow", "green"] };
      for (const [k, v] of Object.entries(l.fit)) {
        if (!(k in ok)) E(id, `fit の ${k} は使えない`);
        else if (!Array.isArray(v) || v.some((x) => !ok[k].includes(x))) E(id, `fit.${k} の値が違う: ${JSON.stringify(v)}`);
      }
    }
    const parts = l.parts ?? [];
    if (parts.length < 3 || parts.length > 8) E(id, `発言が ${parts.length}（3〜8）`);
    let total = 0;
    parts.forEach((p, i) => {
      const pid = `${id}#${i + 1}`;
      if (p.speaker !== "host" && p.speaker !== "partner") E(pid, `speaker が違う: ${p.speaker}`);
      checkText(pid, p, { isTalk: true });
      total += len(p.text);
    });
    if (!parts.some((p) => p.speaker === "partner")) W(id, "相方が話していない");
    if (total > 220) E(id, `合わせて ${total} 字（220 字まで）`);
    else if (total < 180) W(id, `合わせて ${total} 字（180〜220 字。短い）`);
    // ゲンだけの言い方（わし・〜なあ・〜おる）をほかの人が使っていないか
    parts.forEach((p, i) => {
      const gen = l.station === "shiokaze" && p.speaker === "partner";
      const m = (p.text ?? "").match(/わし|なあ[。！？]?$|なあ。|おる[。よな]|おった|おらん/);
      if (!gen && m) W(`${id}#${i + 1}`, `ゲンの言い方「${m[0]}」: ${p.text}`);
    });
    talkChars.push(total);
    for (const p of parts) {
      for (const m of (p.text ?? "").matchAll(/[『「]([^』」]+)[』」]/g)) {
        const t = m[1];
        const known = Object.values(SONGS).flat().some((s) => s[0] === t) || l.names?.some((n) => t.includes(n));
        if (!known && /[ァ-ヶー]{3,}|[一-龠]{2,}/.test(t) && t.length <= 12) W(id, `括弧の中の名前『${t}』が names に無い（会話の引用なら問題なし）`);
      }
    }
    continue;
  }
  if (l.parts || l.title) W(id, "短い台詞に talk の欄がある");
  checkText(id, l);

  // 曲の紹介: 題名と歌い手、読み、英語名
  if (l.kind === "song_intro") {
    const s = SONGS[l.station]?.[Number(l.when)];
    if (s) {
      if (!l.text.includes(s[0])) E(id, `題名「${s[0]}」が無い: ${l.text}`);
      if (!l.text.includes(s[2])) E(id, `歌い手「${s[2]}」が無い: ${l.text}`);
      if (!hira(l.kana).includes(hira(s[1]))) E(id, `題名の読み「${s[1]}」が kana に無い: ${l.kana}`);
      if (!hira(l.kana).includes(hira(s[3]))) E(id, `歌い手の読み「${s[3]}」が kana に無い: ${l.kana}`);
      if (!l.en.includes(SONG_EN[s[0]])) E(id, `英語の題名「${SONG_EN[s[0]]}」が無い: ${l.en}`);
      if (!l.en.includes(ARTIST_EN[s[2]])) E(id, `英語の歌い手「${ARTIST_EN[s[2]]}」が無い: ${l.en}`);
    }
  }
}

// 数
for (const st of STATIONS) {
  for (const [kind, whens] of Object.entries(WHEN)) {
    for (const w of whens) {
      const want = kind === "talk" ? COUNT.talk[w] : COUNT[kind];
      const got = count[`${st}|${kind}|${w ?? ""}`] ?? 0;
      if (got !== want) E(`${st}.${kind}${w ? "." + w : ""}`, `${got} 本（${want} 本のはず）`);
    }
  }
}

// 短い台詞で、名前の分かる物（曲・歌い手・局・話し手以外のカタカナ・漢字の固有名詞らしき物）は人が見る
const shortCount = lines.filter((l) => l.kind !== "talk").length;
const talks = lines.filter((l) => l.kind === "talk");
console.log(`台本: ${file}（${trial ? "試しの数" : "全部の数"}）`);
console.log(`短い台詞 ${shortCount} 行・トーク ${talks.length} 本（発言 ${talks.reduce((a, t) => a + (t.parts?.length ?? 0), 0)}）`);
if (talkChars.length) console.log(`トークの字数: 最小 ${Math.min(...talkChars)}・最大 ${Math.max(...talkChars)}・平均 ${Math.round(talkChars.reduce((a, b) => a + b, 0) / talkChars.length)}`);
console.log(`\n誤り ${errs.length}`);
for (const e of errs) console.log("  ✗ " + e);
console.log(`\n気になる所 ${warns.length}`);
for (const w of warns) console.log("  ? " + w);
console.log(`\nトークの架空の名前 ${names.size}（実在の物と重ならないか検索で確かめる）`);
for (const [n, where] of names) console.log(`  - ${n}（${where.join(", ")}）`);
process.exit(errs.length ? 1 : 0);
