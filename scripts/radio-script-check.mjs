// ラジオの台本（外部の LLM が作った JSON）を確かめる。声の草案 5・6・7・13・14 章、依頼文 docs/radio/script-request.md の決め事。
// 使い方: node scripts/radio-script-check.mjs [台本.json] [--count round3|full|none]
//   --count round3: 3 回目の依頼（しおかぜ便りのお便り 12 本・はまなす島ニュース・まどろみ）の数を見る
//   --count full（既定）: 合わせた台本（assets-source/radio/script.json）の数を見る
//   --count none: 数を見ない
// 出す物: 誤り（直さないと声にしない）と、気になる所（人が読んで決める）。最後に件数。終了コードは誤りがあれば 1。
// 局は 3 つ（2026-12-01）: shiokaze（しおかぜ便り）・news（はまなす島ニュース）・chill（まどろみ）。前の局（machikado・yofuke）の行は飛ばす。
// 雑学の局（2026-12-02。声の草案 15 章）の本（assets-source/radio/trivia/*.json）も、形・字数・段落・数字や英字・語り手の受け持ちを見る（--trivia-dir で替える）。

import { readFileSync, readdirSync } from "node:fs";

const file = process.argv.find((a, i) => i >= 2 && !a.startsWith("--") && process.argv[i - 1] !== "--count") ?? "assets-source/radio/script.json";
const countMode = process.argv.includes("--count") ? process.argv[process.argv.indexOf("--count") + 1] : "full";
const j = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));

const BANDS = ["morning", "noon", "evening", "night", "late"];
const SKY = ["clear", "cloudy", "fog", "rain", "snow"];
/** 局ごとの kind と when の値 */
const WHEN = {
  shiokaze: {
    ident: [undefined],
    time: BANDS,
    weather_now: SKY,
    weather_change: SKY,
    goals: ["none", "some", "all_done"],
    ride: ["bike", "car", "any"],
    song_intro: ["0", "1", "2", "3", "4", "5", "6", "7"],
    // トークの前置き（when はトークの when と同じ）
    lead: ["mail", "town", "song", "delivery"],
    talk: ["mail", "town", "song", "delivery"],
    // トークの後の締めの一言（when はトークの when と同じ。2026-12-02）
    close: ["mail", "town", "song", "delivery"],
  },
  news: {
    ident: [undefined],
    corner: ["town", "weather", "econ"],
    outro: ["town", "weather", "econ"],
    news: ["town", "econ"],
    game_econ: ["territory", "rank", "open", "close", "price", "freight", "quiet"],
    weather_now: SKY,
    weather_change: SKY,
    ride: ["bike", "car", "any"],
    // 話題の替わり目のつなぎ（2026-12-02）: 記事ごと（for が記事の id）と、天気と道のコーナーの中（相方）
    bridge: ["town", "econ", "weather_change", "ride"],
  },
  // 時報（2026-12-02）: when は世界の時刻の「時」
  chill: { ident: [undefined], hour: Array.from({ length: 24 }, (_, i) => String(i)) },
};
const OLD = ["machikado", "yofuke"];
/** when ごとの数。関数なら (station, kind, when) → 数。talk は when ごと */
const NEWS_COUNT = { ident: 3, corner: 3, outro: 2, news: { town: 40, econ: 16 }, bridge: { town: 40, econ: 16, weather_change: 2, ride: 2 }, game_econ: 2, weather_now: 2, weather_change: 2, ride: 2 };
const COUNTS = {
  round3: { shiokaze: { talk: { mail: 12 } }, news: NEWS_COUNT, chill: { ident: 8 } },
  full: {
    shiokaze: { ident: 3, time: 2, weather_now: 2, weather_change: 1, goals: 1, ride: 1, song_intro: 1, lead: { mail: 3, town: 2, song: 2, delivery: 2 }, talk: { mail: 15, town: 3, song: 2, delivery: 2 }, close: { mail: 2, town: 2, song: 2, delivery: 2 } },
    news: NEWS_COUNT,
    chill: { ident: 8, hour: Object.fromEntries(Array.from({ length: 24 }, (_, i) => [String(i), 1])) },
  },
};
/** text の字数の上限（局・kind ごと。無ければ 40） */
// 記事は 110〜140 字（2026-12-02 に長くした。声の草案 19 章）。書き直しが終わるまでは、前の短い記事（50〜90 字）も混ざる
const MAX_TEXT = { "news.news": 140, "chill.ident": 30 };
/** ニュースの局で相方（ソラ）が読む kind */
const NEWS_PARTNER = ["weather_now", "weather_change", "ride"];

const SONGS = {
  shiokaze: [["朝の港", "小森ナギ"], ["坂の上の喫茶", "波止場トリオ"], ["夕凪", "波止場トリオ"], ["洗濯日和", "小森ナギ"], ["灯台まで", "波止場トリオ"], ["午後の窓", "潮見ハル"], ["青い自転車", "小森ナギ"], ["潮だまり", "波止場トリオ"]],
};
const SONG_EN = { 朝の港: "Morning Harbor", 坂の上の喫茶: "Café up the Slope", 夕凪: "Evening Calm", 洗濯日和: "Laundry Weather", 灯台まで: "To the Lighthouse", 午後の窓: "Afternoon Window", 青い自転車: "Blue Bicycle", 潮だまり: "Tide Pool" };
const ARTIST_EN = { 小森ナギ: "Nagi Komori", 波止場トリオ: "Pier Trio", 潮見ハル: "Haru Shiomi" };
const SONG_NAMES = ["朝の港", "坂の上の喫茶", "夕凪", "洗濯日和", "灯台まで", "午後の窓", "青い自転車", "潮だまり", "街灯", "最終バス", "眠らない港", "雪の音", "遠い踏切", "月の坂", "午前二時", "静かな交差点"];

// 気持ちの決めつけ・標語・宣伝・全年齢・規則の断定・ゲームの外の話（見つけたら人が読む）
const WATCH = [
  [/わくわく|ワクワク|楽しいですね|楽しいでしょう|最高の|きっと気に入|気に入るはず|うれしいでしょう|ドキドキ|癒やされ|癒され|リラックスでき/, "気持ちの決めつけ？"],
  [/今日も元気に|がんばろう|頑張ろう|レッツ|ファイト/, "標語・決め台詞？"],
  [/違反|禁止|罰金|法律|義務/, "規則の断定？"],
  [/お酒|ビール|酒|たばこ|タバコ|煙草|酔/, "全年齢（お酒・たばこ）"],
  [/セール|割引|お得|宝くじ|くじ|もうけ|儲/, "宣伝・お金もうけ・くじ"],
  [/クリスマス|正月|お盆|バレンタイン|ハロウィン|オリンピック/, "季節の行事"],
  [/！/, "勢い（！）"],
  [/[0-9０-９]/, "数字"],
];
// 数の言葉（短い台詞では言わない。トークとニュースの記事では、聞いている人の今の時刻・天気・お金・件数でなければよい）
const NUMWORD = /[一二三四五六七八九十百千万]+(?:時|分|度|件|円|キロ|メートル|位|個|つ目|回目)|何時|何件/;

const errs = [];
const warns = [];
const E = (id, m) => errs.push(`${id}: ${m}`);
const W = (id, m) => warns.push(`${id}: ${m}`);
const len = (s) => [...(s ?? "")].length;
const KANA_OK = /^[ぁ-ゖゝゞァ-ヺーヽヾ、。！？…ー　 ]+$/;

if (j.version !== 1) W("(全体)", `version が 1 でない: ${j.version}`);
const all = j.lines ?? [];
const lines = all.filter((l) => !OLD.includes(l.station));
if (all.length !== lines.length) console.log(`前の局（${OLD.join("・")}）の行 ${all.length - lines.length} 本は見ない`);
const ids = new Set();
const texts = new Map();
const names = new Map();
const count = {};
const talkChars = [];
const newsChars = [];

function checkText(id, o, { maxText = 40, free = false } = {}) {
  for (const k of ["text", "en"]) if (typeof o[k] !== "string" || !o[k].trim()) E(id, `${k} が無い`);
  if (len(o.text) > maxText) E(id, `text が ${len(o.text)} 字（${maxText} 字まで）: ${o.text}`);
  // 英語は字幕だけ。長い記事（110〜140 字）の英訳は 140×2.5 を少し超えるので、記事は 3 倍まで
  if (len(o.en) > maxText * (maxText >= 140 ? 3 : 2.5)) W(id, `en が ${len(o.en)} 字: ${o.en}`);
  // 読み（kana）は無くてよい（AivisSpeech は漢字の文を読む）。ある時は仮名だけか見る
  if (o.kana && !KANA_OK.test(o.kana)) {
    const bad = [...new Set([...o.kana].filter((c) => !KANA_OK.test(c)))].join("");
    E(id, `kana に仮名と「、。！？……」以外: ${bad}`);
  }
  for (const [re, why] of WATCH) {
    const m = (o.text ?? "").match(re);
    if (m) (why === "数字" && !free ? E : W)(id, `${why}「${m[0]}」: ${o.text}`);
  }
  // 曲名の中の数（午前二時）と「十分に・十分な」（数ではない）は除く
  const bare = SONG_NAMES.reduce((t, n) => t.replaceAll(n, ""), o.text ?? "").replace(/十分(?=[にな])/g, "");
  if (!free && NUMWORD.test(bare)) E(id, `数を言っている: ${o.text}`);
  // 同じ文
  const key = (o.text ?? "").replace(/[、。！？…「」『』　 ]/g, "");
  if (texts.has(key)) W(id, `${texts.get(key)} と同じ文: ${o.text}`);
  else texts.set(key, id);
}

function checkFit(id, fit) {
  if (!fit) return;
  const ok = { time: BANDS, weather: SKY, season: ["snow", "green"] };
  for (const [k, v] of Object.entries(fit)) {
    if (!(k in ok)) E(id, `fit の ${k} は使えない`);
    else if (!Array.isArray(v) || v.some((x) => !ok[k].includes(x))) E(id, `fit.${k} の値が違う: ${JSON.stringify(v)}`);
  }
}

for (const l of lines) {
  const id = l.id ?? "(id 無し)";
  if (ids.has(id)) E(id, "id が重なる");
  ids.add(id);
  const kinds = WHEN[l.station];
  if (!kinds) {
    E(id, `station が違う: ${l.station}`);
    continue;
  }
  if (!(l.kind in kinds)) {
    E(id, `この局で使えない kind: ${l.kind}`);
    continue;
  }
  if (!kinds[l.kind].includes(l.when)) E(id, `when が違う: ${l.when}`);
  const want = l.when === undefined ? new RegExp(`^${l.station}\\.${l.kind}\\.\\d+$`) : new RegExp(`^${l.station}\\.${l.kind}\\.${l.when}\\.\\d+$`);
  if (!want.test(id)) E(id, "id の形が {station}.{kind}.{when}.{連番} でない");
  const ck = `${l.station}|${l.kind}|${l.when ?? ""}`;
  count[ck] = (count[ck] ?? 0) + 1;
  checkFit(id, l.fit);

  if (l.kind === "talk") {
    if (typeof l.title !== "string" || len(l.title) > 20) E(id, `title が無いか 20 字を超える: ${l.title}`);
    if (!Array.isArray(l.names)) E(id, "names が配列でない");
    else for (const n of l.names) names.set(n, [...(names.get(n) ?? []), id]);
    const parts = l.parts ?? [];
    if (parts.length < 3 || parts.length > 8) E(id, `発言が ${parts.length}（3〜8）`);
    let total = 0;
    parts.forEach((p, i) => {
      const pid = `${id}#${i + 1}`;
      if (p.speaker !== "host" && p.speaker !== "partner") E(pid, `speaker が違う: ${p.speaker}`);
      checkText(pid, p, { free: true });
      total += len(p.text);
    });
    if (!parts.some((p) => p.speaker === "partner")) W(id, "相方が話していない");
    if (total > 220) E(id, `合わせて ${total} 字（220 字まで）`);
    else if (total < 180) W(id, `合わせて ${total} 字（180〜220 字。短い）`);
    // ゲンだけの言い方（わし・〜なあ・〜おる）をほかの人が使っていないか
    parts.forEach((p, i) => {
      const gen = p.speaker === "partner";
      const m = (p.text ?? "").match(/わし|なあ[。！？]?$|なあ。|おる[。よな]|おった|おらん/);
      if (!gen && m) W(`${id}#${i + 1}`, `ゲンの言い方「${m[0]}」: ${p.text}`);
    });
    talkChars.push(total);
    for (const p of parts) {
      for (const m of (p.text ?? "").matchAll(/[『「]([^』」]+)[』」]/g)) {
        const t = m[1];
        const known = SONG_NAMES.includes(t) || l.names?.some((n) => t.includes(n));
        if (!known && /[ァ-ヶー]{3,}|[一-龠]{2,}/.test(t) && t.length <= 12) W(id, `括弧の中の名前『${t}』が names に無い（会話の引用なら問題なし）`);
      }
    }
    continue;
  }
  if (l.parts || l.title) W(id, "短い台詞に talk の欄がある");
  const isArticle = l.station === "news" && l.kind === "news";
  // 時報（まどろみ）は時刻を言うので数を許す（2026-12-02）
  checkText(id, l, { maxText: MAX_TEXT[`${l.station}.${l.kind}`] ?? 40, free: isArticle || (l.station === "chill" && l.kind === "hour") });
  if (isArticle) {
    newsChars.push(len(l.text));
    if (len(l.text) < 45) W(id, `記事が ${len(l.text)} 字（110〜140 字のはず。短い）`);
    if (!Array.isArray(l.names)) W(id, "記事に names が無い（作った固有名詞が無ければ空の配列）");
    else for (const n of l.names) names.set(n, [...(names.get(n) ?? []), id]);
  }
  // 話す人: ニュースの天気と道は相方、ほかは話し手（speaker は無くてよい）
  const who = l.speaker ?? "host";
  const partnerLine = l.station === "news" && (NEWS_PARTNER.includes(l.kind) || (l.kind === "bridge" && NEWS_PARTNER.includes(l.when)));
  // 記事のつなぎは、つなぐ記事（for）がある
  if (l.kind === "bridge" && (l.when === "town" || l.when === "econ") && !lines.some((x) => x.id === l.for && x.kind === "news")) E(id, `つなぐ記事が無い: ${l.for}`);
  if (l.speaker !== undefined && l.speaker !== "host" && l.speaker !== "partner") E(id, `speaker が違う: ${l.speaker}`);
  else if (partnerLine && who !== "partner") E(id, "天気と道は相方（speaker: partner）が読む");
  else if (!partnerLine && who !== "host") E(id, "この行は話し手（host）が読む");
  // 景況の前置きにゲームの業者の名前を入れない（業者は遊ぶと変わる）
  if (l.kind === "game_econ" && /[ァ-ヶー]{3,}|[一-龠]{2,}(?:社|便|運輸|急便)/.test(l.text) && !/ニュース/.test(l.text)) W(id, `業者の名前らしき語？: ${l.text}`);

  // 曲の紹介: 題名と歌い手、英語名
  if (l.kind === "song_intro") {
    const s = SONGS[l.station]?.[Number(l.when)];
    if (s) {
      if (!l.text.includes(s[0])) E(id, `題名「${s[0]}」が無い: ${l.text}`);
      if (!l.text.includes(s[1])) E(id, `歌い手「${s[1]}」が無い: ${l.text}`);
      if (!l.en.includes(SONG_EN[s[0]])) E(id, `英語の題名「${SONG_EN[s[0]]}」が無い: ${l.en}`);
      if (!l.en.includes(ARTIST_EN[s[1]])) E(id, `英語の歌い手「${ARTIST_EN[s[1]]}」が無い: ${l.en}`);
    }
  }
}

// 数
const want = COUNTS[countMode];
if (want) {
  for (const [st, kinds] of Object.entries(want)) {
    for (const [kind, n] of Object.entries(kinds)) {
      for (const w of WHEN[st][kind]) {
        const need = typeof n === "object" ? (n[w] ?? 0) : n;
        const got = count[`${st}|${kind}|${w ?? ""}`] ?? 0;
        if (got !== need) E(`${st}.${kind}${w ? "." + w : ""}`, `${got} 本（${need} 本のはず）`);
      }
    }
  }
}

// ---- 雑学の本（依頼文 docs/radio/trivia-request.md の決め事） ----
const triviaDir = process.argv.includes("--trivia-dir") ? process.argv[process.argv.indexOf("--trivia-dir") + 1] : "assets-source/radio/trivia";
const voicesJson = JSON.parse(readFileSync("assets-source/radio/voices.json", "utf8")).voices;
const GENRES = Object.values(voicesJson).flatMap((v) => v.genres ?? []);
const triviaIds = new Set();
const triviaTitles = new Map();
const triviaChars = [];
for (const f of readdirSync(triviaDir).filter((x) => x.endsWith(".json"))) {
  const t0 = JSON.parse(readFileSync(`${triviaDir}/${f}`, "utf8").replace(/^﻿/, ""));
  for (const t of t0.trivia ?? []) {
    const id = t.id ?? `${f}:?`;
    // 長めの雑学（Codex が作った組。2026-12-05。scripts/radio-longform-import.mjs）は trivia.radio.long.{組}.{2 桁}。ジャンルは本の genre で見る
    const long = /^trivia\.radio\.long\.[a-z0-9]+\.\d\d$/.test(id);
    if (!long && !/^trivia\.[a-z]+\.\d\d$/.test(id)) E(id, "id の形が trivia.{ジャンル}.{2 桁} か trivia.radio.long.{組}.{2 桁} でない");
    if (triviaIds.has(id)) E(id, "id が重なっている");
    triviaIds.add(id);
    if (!GENRES.includes(t.genre)) E(id, `ジャンル ${t.genre} を受け持つ語り手が voices.json に無い`);
    else if (!long && !id.startsWith(`trivia.${t.genre}.`)) E(id, `id とジャンル ${t.genre} が合わない`);
    if (!t.title) E(id, "題が無い");
    else if (triviaTitles.has(t.title)) E(id, `題が ${triviaTitles.get(t.title)} と重なっている`);
    else triviaTitles.set(t.title, id);
    if (!Array.isArray(t.facts) || !t.facts.length) E(id, "facts が無い");
    if (!Array.isArray(t.names)) E(id, "names が無い");
    else if (t.names.length) W(id, `実在の名前: ${t.names.join("・")}（今生きている人・会社・商品・店・作品でないか確かめる）`);
    if (t.fit && !Object.keys(t.fit).every((k) => k === "season" || k === "time")) E(id, `fit に知らない欄: ${Object.keys(t.fit)}`);
    const parts = t.parts ?? [];
    if (parts.length < 7 || parts.length > 12) E(id, `段落が ${parts.length}（7〜12）`);
    let total = 0;
    parts.forEach((q, i) => {
      const n = len(q.text);
      total += n;
      if (n < 60 || n > 140) W(`${id}.${i + 1}`, `段落の字数 ${n}（60〜140）`);
      if (/[0-9０-９A-Za-zＡ-Ｚａ-ｚ]/.test(q.text ?? "")) E(`${id}.${i + 1}`, "数字か英字が混じっている（ことばで書く）");
      if (/[！!]/.test(q.text ?? "")) E(`${id}.${i + 1}`, "「！」がある");
      if (!q.en) E(`${id}.${i + 1}`, "英訳（en）が無い");
    });
    triviaChars.push(total);
    if (total < 800 || total > 1000) W(id, `本の字数 ${total}（800〜1000）`);
  }
}

const shortCount = lines.filter((l) => l.kind !== "talk").length;
const talks = lines.filter((l) => l.kind === "talk");
console.log(`台本: ${file}（数: ${countMode}）`);
console.log(`短い台詞 ${shortCount} 行・トーク ${talks.length} 本（発言 ${talks.reduce((a, t) => a + (t.parts?.length ?? 0), 0)}）`);
if (talkChars.length) console.log(`トークの字数: 最小 ${Math.min(...talkChars)}・最大 ${Math.max(...talkChars)}・平均 ${Math.round(talkChars.reduce((a, b) => a + b, 0) / talkChars.length)}`);
if (triviaChars.length) console.log(`雑学の本 ${triviaChars.length} 本: 字数 最小 ${Math.min(...triviaChars)}・最大 ${Math.max(...triviaChars)}`);
if (newsChars.length) console.log(`ニュースの記事の字数: 最小 ${Math.min(...newsChars)}・最大 ${Math.max(...newsChars)}・平均 ${Math.round(newsChars.reduce((a, b) => a + b, 0) / newsChars.length)}`);
console.log(`\n誤り ${errs.length}`);
for (const e of errs) console.log("  ✗ " + e);
console.log(`\n気になる所 ${warns.length}`);
for (const w of warns) console.log("  ? " + w);
console.log(`\n架空の名前 ${names.size}（実在の物と重ならないか検索で確かめる）`);
for (const [n, where] of names) console.log(`  - ${n}（${where.join(", ")}）`);
process.exit(errs.length ? 1 : 0);
