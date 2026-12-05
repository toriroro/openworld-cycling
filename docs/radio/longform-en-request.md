# 長めの雑学 67 話の英訳の依頼（Codex の Dot 向け）

2026-12-05 に、Dot が作った長めの雑学のうち経済 34 話・宇宙 33 話をゲームに入れた（2026 年の振り返り 33 話は、実在の人・会社・作品の名前と事実の確かめが済むまで入れていない）。台本の `en`（英語の画面に出す訳）が全部空なので、英訳を作ってほしい。声は日本語のままで、英訳は声を切った時の字幕に使う。

## 読む物

- 日本語の本文: このリポジトリの `assets-source/radio/trivia/long-econ.json`・`long-space.json`（`trivia[].parts[].text`。段落の順に並んでいる）。受け渡しの `natural-100-v1/audio/<id>/assets-source/radio/trivia/scripts.json` と同じ文
- 訳し方の手本: 今までの雑学 60 話の `en`（`assets-source/radio/trivia/animal-1.json` など 12 ファイル）。依頼の決め事は `docs/radio/trivia-request.md` の 8（「直訳でなく自然な英語に。段落ごとに付ける」）

## 作る物

1 つの JSON ファイル。置き場所は `G:\CodexAssets\openworld-cycling\radio-longform-2026\en-67.json` を勧める。

```json
{
  "trivia.radio.long.econ.01": ["1 段落目の英訳", "2 段落目の英訳", "…"],
  "trivia.radio.long.space.01": ["…"]
}
```

- 本の id ごとに、段落と同じ数・同じ順の英訳の文字列の並び。空の文字列は不可（取り込みの道具が止める）
- 一部の本だけでもよい（無い本は英訳が空のまま）

## 決め事

- 直訳でなく自然な英語。1 段落の字幕として読める長さ（日本語の段落 1 つに英文 1〜4 文）
- 事実・数字・単位は日本語の本文と同じにする。足したり言い換えて意味を変えたりしない（声と字幕で中身が違わないように）
- 探査機・望遠鏡・衛星・機関の名前は英語の正式な呼び方（Voyager 2、James Webb Space Telescope、Hayabusa2、Himawari など）
- 島の物（はまなす島・港・駅前など）は今までの訳に合わせる（Hamanasu Island など）
- 標語、聞く人の気持ちを決めつける文、宣伝は置かない（日本語と同じ）
- 本文に気になる所があっても英訳では直さず、別に書き出す（声を作り直す時に直す）。今わかっている所:
  - space.14「小さじ一杯の砂糖と似たくらい」: 5.4 g は小さじ約 2 杯
  - space.06 の影と熱の理屈のつながりが弱い
  - econ.12「お茶がよく売れてきょう嬉しい」の言い回し

## 取り込み（Claude が行う）

```powershell
node scripts/radio-longform-import.mjs --skip <2026 の 33 話> --en G:\CodexAssets\openworld-cycling\radio-longform-2026\en-67.json
```

段落の数が合わない・空の英訳がある・知らない id がある時は止まる。取り込んだ後に型の確かめ・ラジオの検査・画面の字幕を見てからデプロイする。

## 届いた英訳と直し（2026-12-05）

- Dot の英訳 `en-67.json`（67 話・492 段落）と書き出し `en-67-notes.md` が届いた。日本語と英訳を段落ごとに突き合わせ、16 か所の英訳を直した `G:CodexAssetsopenworld-cyclingadio-longform-2026en-67-claude-fix.json` で取り込んだ。直した所は、日本語と因果や意味がずれていた所（econ.01・02・06・21・27・29、space.04・07・11・20・29）、崩れた英文（econ.11・space.26）、日本語に無い語（space.08 の NASA、econ.04 の local）、たとえの置き方（space.22）。英訳を出し直す時は、この直しを土台にする
- 次に日本語の台本を直して声を作り直す時に見る所（英訳は今の日本語に合わせてある）:
  - Dot の書き出しの 4 件（space.14 の 1・space.06 の 6〜7・econ.12 の 5・econ.30 の 7）
  - space.03 の 3「満月が地球の影の下を通り過ぎたり」: 上を通ることもあるので「上や下を」
  - space.22 の 3「砂の上に小さな目を置いた」: 銀河の円盤の中から見るたとえなら「砂の層の中ほどに」の方が筋が通る
  - space.25 の 7「その光をつかんで惑星まで持ち帰った」の言い回し
  - econ.25 の 8「たまに想像すると、夜の道の見え方が少し変わります」: 聞く人の受け止めを言い切っている。話し手の言葉（「わたしは…」）にするか和らげる

## 本と段落の数（67 話）

| id | 題 | 段落 |
|---|---|---|
| trivia.radio.long.econ.01 | 値札の内側 | 7 |
| trivia.radio.long.econ.02 | 袋の値段と中身の値段 | 7 |
| trivia.radio.long.econ.03 | 物価のかごに何を入れる | 7 |
| trivia.radio.long.econ.04 | お給料と買えるもの | 7 |
| trivia.radio.long.econ.05 | 値上がりがゆっくりになった日 | 7 |
| trivia.radio.long.econ.06 | 風の日の風車屋さん | 7 |
| trivia.radio.long.econ.07 | 値上げに敏感な買い物 | 7 |
| trivia.radio.long.econ.08 | お金が引き受ける三つの仕事 | 7 |
| trivia.radio.long.econ.09 | 銀行の窓口の向こう | 7 |
| trivia.radio.long.econ.10 | お金を借りると時間が付いてくる | 7 |
| trivia.radio.long.econ.11 | 町まで届く金利の波 | 7 |
| trivia.radio.long.econ.12 | 画面の音と、お金が届く日 | 7 |
| trivia.radio.long.econ.13 | 雨の日にもかかる費用 | 8 |
| trivia.radio.long.econ.14 | 何杯目で店は黒字になる | 8 |
| trivia.radio.long.econ.15 | 黒字なのに支払えない | 8 |
| trivia.radio.long.econ.16 | あいだにいる店の値上げ | 8 |
| trivia.radio.long.econ.17 | 同じ街に店が二軒 | 8 |
| trivia.radio.long.econ.18 | 中古自転車のわからないところ | 7 |
| trivia.radio.long.econ.19 | 近道を選ぶと何を手放す | 7 |
| trivia.radio.long.econ.20 | 同じ一時間で、違う仕事 | 7 |
| trivia.radio.long.econ.21 | 空いた荷台を分け合う | 8 |
| trivia.radio.long.econ.22 | 最後の一本道が長いわけ | 7 |
| trivia.radio.long.econ.23 | 橋が一本増えると見える地図 | 8 |
| trivia.radio.long.econ.24 | 乗り合い便には誰が乗る | 7 |
| trivia.radio.long.econ.25 | 灯りを二人で見るとき | 8 |
| trivia.radio.long.econ.26 | 代金の外にある贈りもの | 8 |
| trivia.radio.long.econ.27 | 税と、みんなで払う買い物 | 8 |
| trivia.radio.long.econ.28 | ひと箱の後ろにある鎖 | 7 |
| trivia.radio.long.econ.29 | 棚に残す一個の意味 | 7 |
| trivia.radio.long.econ.30 | どちらも上手でも分ける仕事 | 7 |
| trivia.radio.long.econ.31 | お金を取り替える値段 | 7 |
| trivia.radio.long.econ.32 | ひとつのパンを何度も数えない | 7 |
| trivia.radio.long.econ.33 | 払ったお金は次にどこへ | 8 |
| trivia.radio.long.econ.34 | 大きな出費を持ち寄る | 8 |
| trivia.radio.long.space.01 | 地球が照らす月の夜 | 7 |
| trivia.radio.long.space.02 | 月が動かす港の水 | 7 |
| trivia.radio.long.space.03 | 影が重なる日 | 8 |
| trivia.radio.long.space.04 | 月の裏にも朝は来る | 7 |
| trivia.radio.long.space.05 | 月面に置かれた耳 | 7 |
| trivia.radio.long.space.06 | 水星で二度目の朝 | 8 |
| trivia.radio.long.space.07 | 夕空の金星、小さな三日月 | 7 |
| trivia.radio.long.space.08 | 火星の夕日は青い | 7 |
| trivia.radio.long.space.09 | 木星の横に並ぶ四つの灯 | 8 |
| trivia.radio.long.space.10 | 土星の輪は一枚板ではない | 7 |
| trivia.radio.long.space.11 | 横倒しの天王星 | 7 |
| trivia.radio.long.space.12 | 海王星の雲を追う | 8 |
| trivia.radio.long.space.13 | 冥王星の白いハート | 7 |
| trivia.radio.long.space.14 | リュウグウから五グラム | 7 |
| trivia.radio.long.space.15 | 彗星の尾は風向きで決まる | 8 |
| trivia.radio.long.space.16 | 南極の青い氷に集まる隕石 | 7 |
| trivia.radio.long.space.17 | 星の距離を測る半年分の一歩 | 7 |
| trivia.radio.long.space.18 | 北極星は空の回転軸 | 8 |
| trivia.radio.long.space.19 | オリオン座を横から見たら | 7 |
| trivia.radio.long.space.20 | 星の色は温度の手がかり | 7 |
| trivia.radio.long.space.21 | 砂時計の真ん中で星が育つ | 8 |
| trivia.radio.long.space.22 | 天の川を内側から見る | 7 |
| trivia.radio.long.space.23 | 一光年は時間でなく距離 | 7 |
| trivia.radio.long.space.24 | 星の小さな減光から惑星を探す | 8 |
| trivia.radio.long.space.25 | 光をほどくとある縞模様 | 7 |
| trivia.radio.long.space.26 | 折りたたまれた十八枚の鏡 | 7 |
| trivia.radio.long.space.27 | アンテナの間が望遠鏡になる | 8 |
| trivia.radio.long.space.28 | 宇宙ステーションは落ち続ける | 7 |
| trivia.radio.long.space.29 | 地図の青い点を支える時計 | 7 |
| trivia.radio.long.space.30 | 島の空を見守るひまわり | 8 |
| trivia.radio.long.space.31 | 海の高さを宇宙から測る | 7 |
| trivia.radio.long.space.32 | 探査機からの返事を待つ | 7 |
| trivia.radio.long.space.33 | オーロラの色を灯すもの | 8 |
