// App Store のスクリーンショットに見出しの帯を足す（2026-12-05 のユーザーの指定「少し編集して」）。
// 入力は artifacts/store/6.3/（store-shots.mjs で撮った物）、出力は artifacts/store/6.3-framed/。大きさは同じ 2622×1206。
// 見出しは docs/app-store-1.0.md 4 章の「添える文」。短く事実で書く（CLAUDE.md の画面の文言の規則）。
// node scripts/store-frame.mjs
// 英語（2026-12-06 のユーザーの指定）: STORE_LANG=en npx tsx scripts/store-frame.mjs で artifacts/store/6.3-en/ から artifacts/store/6.3-en-framed/ へ。
// 見出しは docs/app-store-1.0.md 4 章の英語の欄。業者の名前は画面と同じ英語の名前（i18n.ts の tr）にする。
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
const EN = process.env.STORE_LANG === "en";
const src = EN ? "artifacts/store/6.3-en" : "artifacts/store/6.3", out = EN ? "artifacts/store/6.3-en-framed" : "artifacts/store/6.3-framed";
const W = 2622, H = 1206;
const items = [
  ["1-orders.png", "注文を選んで受ける", "Pick an order and take it"],
  ["2-accept.png", "店で受け取り、届け先へ", "Pick up at the shop, then deliver"],
  ["3-car.png", "車を買えば多く運べる", "Buy a car to carry more"],
  ["4-night.png", "昼と夜、雨と雪", "Day and night, rain and snow"],
  ["5-map.png", "4 つのアプリで丁目の陣取り", "4 apps compete for every block", "rivals"],
  ["6-ranking.png", "全部の地区でシェア 1 位へ", "Top the share in every district"],
  ["7-radio.png", "曲・ニュース・雑学のラジオ", "Radio: music, news and trivia"],
];
// 枠に重ねる言葉（英語の時）
const T = EN
  ? { blocks: "Blocks", unit: "", gap: (n) => `Lead: ${n} blocks`, close: "Stripes: contested" }
  : { blocks: "丁目の数", unit: "丁目", gap: (n) => `差 ${n} 丁目`, close: "縞は接戦" };
let nameOf = (n) => n;
if (EN) {
  const i18n = await import("../src/shared/i18n.ts");
  i18n.setLang("en");
  nameOf = (n) => i18n.tr(n);
}
mkdirSync(out, { recursive: true });
const BASE = `
    html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
    body{background:linear-gradient(160deg,#2f8ee8 0%,#1f6fd0 55%,#1858b4 100%);font-family:"Noto Sans JP","Yu Gothic",sans-serif;position:relative}
    .cap{position:absolute;top:0;left:0;right:0;height:250px;display:flex;align-items:center;justify-content:center;
      color:#fff;font-size:118px;font-weight:900;letter-spacing:.04em;text-shadow:0 6px 0 rgba(0,0,0,.18)}
    .cap::before{content:"";display:inline-block;width:26px;height:110px;border-radius:13px;background:#ff9a1f;margin-right:44px}
`;
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
// 5 の地図: 傾けた地図の横に、丁目の数の順位（store-shots.mjs が 5-map.json に書いた数字）を重ね、接戦の丁目（縞）に印を付ける
// （2026-12-05 のユーザーの指定「ゲーム画面を使いつつ、編集も加えて競走している感を出したい」）
function rivals(img) {
  const st = JSON.parse(readFileSync(`${src}/5-map.json`, "utf8"));
  const es = st.entities.filter((e) => e.chomes > 0).sort((a, b) => b.chomes - a.chomes);
  const rows = es.map((e, i) => `
    <div class="row${i < 2 ? " top" : ""}">
      <span class="rk">${i + 1}</span><span class="chip" style="background:${e.color}"></span>
      <span class="nm">${nameOf(e.name)}</span><span class="ct">${e.chomes}${T.unit ? `<small>${T.unit}</small>` : ""}</span>
      <span class="bar"><i style="width:${(e.chomes / es[0].chomes) * 100}%;background:${e.color}"></i></span>
    </div>${i === 0 ? `<div class="vs">VS<small>${T.gap(es[0].chomes - es[1].chomes)}</small></div>` : ""}`).join("");
  return `
    .map{position:absolute;left:120px;top:330px;width:1560px;transform:rotate(-2.5deg);border-radius:40px;border:12px solid #fff;box-shadow:0 28px 70px rgba(0,0,0,.4);overflow:hidden}
    .map img{display:block;width:100%}
    .ring{position:absolute;width:118px;height:118px;margin:-59px 0 0 -59px;border-radius:50%;border:10px solid #ff9a1f;box-shadow:0 0 0 8px #fff,0 0 40px #ff9a1f}
    .tag{position:absolute;transform:translate(-50%,0);background:#ff9a1f;color:#fff;font-weight:900;font-size:54px;padding:6px 26px;border-radius:999px;border:6px solid #fff;white-space:nowrap}
    .card{position:absolute;right:70px;top:300px;width:820px;padding:36px 40px;background:rgba(15,32,66,.92);border-radius:40px;border:8px solid #fff;box-shadow:0 28px 70px rgba(0,0,0,.45);color:#fff}
    .card h2{margin:0 0 18px;font-size:52px;font-weight:900;opacity:.85}
    .row{display:grid;grid-template-columns:56px 40px 1fr auto;align-items:center;gap:14px;margin:22px 0 6px;font-size:52px;font-weight:800}
    .row .bar{grid-column:1/-1;height:20px;background:rgba(255,255,255,.15);border-radius:10px;overflow:hidden}
    .row .bar i{display:block;height:100%;border-radius:10px}
    .row.top{font-size:62px}
    .rk{font-weight:900;color:#ffd24a}.chip{width:36px;height:36px;border-radius:8px;border:3px solid #fff}
    .ct{font-weight:900}.ct small{font-size:.55em;margin-left:6px;opacity:.8}
    .vs{margin:10px 0 0;text-align:center;font-size:78px;font-weight:900;font-style:italic;color:#ff9a1f;text-shadow:0 4px 0 #fff}
    .vs small{display:block;font-size:34px;font-style:normal;color:#fff;text-shadow:none;opacity:.9}
  </style></head><body><div class="cap">CAPTION</div>
    <div class="map"><img src="${img}">
      <div class="ring" style="left:${(845 / 2160) * 100}%;top:${(720 / 992) * 100}%"></div>
      <div class="tag" style="left:${(845 / 2160) * 100 - 5}%;top:${(720 / 992) * 100}%;transform:translate(-100%,-50%)${EN ? ";font-size:42px;padding:6px 20px" : ""}">${T.close}</div>
    </div>
    <div class="card"><h2>${T.blocks}</h2>${rows}</div>
  </body></html>`;
}
for (const [file, ja, en, kind] of items) {
  const caption = EN ? en : ja;
  const img = `data:image/png;base64,${readFileSync(`${src}/${file}`).toString("base64")}`;
  if (kind === "rivals") {
    await p.setContent(`<!doctype html><html><head><style>${BASE}${rivals(img).replace("CAPTION", caption)}`);
    await p.waitForFunction(() => document.fonts.ready.then(() => [...document.images].every((i) => i.complete)));
    await p.screenshot({ path: `${out}/${file}` });
    console.log("ok", file);
    continue;
  }
  await p.setContent(`<!doctype html><html><head><style>
    ${BASE}
    .shot{position:absolute;left:50%;top:250px;transform:translateX(-50%);height:${H - 250 - 56}px;aspect-ratio:${W}/${H};object-fit:cover;
      border-radius:56px;border:12px solid #fff;box-shadow:0 24px 60px rgba(0,0,0,.35);display:block}
  </style></head><body><div class="cap">${caption}</div><img class="shot" src="${img}"></body></html>`);
  await p.waitForFunction(() => document.fonts.ready.then(() => [...document.images].every((i) => i.complete)));
  await p.screenshot({ path: `${out}/${file}`, omitBackground: false });
  console.log("ok", file);
}
await b.close();
