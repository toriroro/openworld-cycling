# 英語版の名前の表（草案）

2026-11-30。ユーザーの指定「英語版の業者名と住所の表を作って」。英語版（海外の App Store）で出す時の、業者・地名・住所・店の種類の英語の表記。

**2026-11-30 に決めた（ユーザーの決定）**: 業者の名前と住所は「意味を訳す」形（各表の案 A）にする。看板をどうするかはまだ決めていない（5 章の 3）。

**コードに入れた（2026-12-01、ユーザーの指定）**: 表は `src/shared/names-en.ts`（`COMPANY_NAMES_EN`・`SHOP_SIGNS_EN`・`TOWN_NAMES_EN`・`PLACE_NAMES_EN`、住所を組み直す `addressEn`、どれでも引ける `nameEn`）。表に無い物は日本語のまま返す。`tests/names-en.test.ts` で、業者 16 社・店 32 種・島の住所 499 か所・番地の付く丁目・名所・便の行き先がどれも英語になり、重ならないことを確かめる。画面の言葉を切り替える仕組み（言語の設定）はまだ無いので、画面にはまだ出ていない。

## 1. 方針

- 遊んでいる最中に機械翻訳にかけない。名前はどれも決まった一覧から選ぶ・決まった形で組み立てるので、英語の表を前もって持つ（通信が要らない・訳がぶれない・お金がかからない）。
- 表は後で `src/shared` に置く（日本語の名前を鍵にして英語を引く）。保存データ・サーバーには日本語の名前（今の識別子）のまま持ち、画面に出す時だけ英語にする。
- 業者・店・島の名前は架空のまま（CLAUDE.md）。英語名が実在の業者・商標と重ならないかは、出す前に確かめる（まだ確かめていない）。
- 画面の幅に入るよう、業者名は 20 文字くらいまでにする。
- 建物の看板は絵（テクスチャ）に焼き込んであるので、この表では変えない（5 章）。

## 2. 業者の名前（`src/shared/economy.ts` の `COMPANY_NAMES`、16 社）

日本語の名前は「北海道の草花・生き物」＋「便・配送など」。英語でも、後ろの語を揃える。

| 日本語の後ろ | 英語 |
|---|---|
| 配送 | Delivery |
| 便 | Courier |
| 急便 | Express |
| 運輸 | Transport |
| 急送 | Rush |

| 日本語 | もとの意味 | 案 A: 意味を訳す（決定） | 案 B: 読みを残す（使わない） |
|---|---|---|---|
| すずらん配送 | スズラン | Lily Bell Delivery | Suzuran Delivery |
| はまなす便 | ハマナス（浜の野ばら） | Beach Rose Courier | Hamanasu Courier |
| ななかまど急便 | ナナカマド | Rowan Express | Nanakamado Express |
| えぞりす運輸 | エゾリス | Red Squirrel Transport | Ezorisu Transport |
| しらかば便 | シラカバ | White Birch Courier | Shirakaba Courier |
| こぶし配送 | コブシ（モクレンの仲間） | Magnolia Delivery | Kobushi Delivery |
| ハスカップ便 | ハスカップ | Haskap Courier | Haskap Courier |
| 雪あかり便 | 雪明かり | Snowglow Courier | Yukiakari Courier |
| ルピナス配送 | ルピナス | Lupine Delivery | Lupinus Delivery |
| きたきつね急送 | キタキツネ | North Fox Rush | Kitakitsune Rush |
| オオワシ便 | オオワシ | Sea Eagle Courier | Oowashi Courier |
| ふきのとう配送 | フキノトウ（春の芽） | Spring Sprout Delivery | Fukinotou Delivery |
| ライラック便 | ライラック | Lilac Courier | Lilac Courier |
| えぞまつ運輸 | エゾマツ | Spruce Transport | Ezomatsu Transport |
| シマエナガ便 | シマエナガ（「雪の妖精」と呼ばれる小鳥） | Snow Fairy Courier | Shimaenaga Courier |
| 流氷急便 | 流氷 | Drift Ice Express | Ryuhyo Express |

- 案 A は、英語で読んで絵が浮かぶ。16 社が見分けやすい。
- 案 B は日本の雰囲気が残るが、英語の人には読みにくく覚えにくい（Nanakamado・Fukinotou など）。
- ハスカップ・ライラックは英語でも同じ語なので、どちらの案でも同じ。

## 3. 住所（はまなす島、`public/data/island/main/addresses.json` の 499 か所）

### 3.1 碁盤の丁目（北・南 × 東・西。307 か所）

札幌と同じ「条・丁目」の形。札幌の英語の案内も `N1 W2` の形を使う。

| 日本語 | 案 A: 略す（決定） | 案 B: 読みを残す（使わない） |
|---|---|---|
| 北1条西2丁目 | N1 W2 | Kita 1-jo Nishi 2-chome |
| 南3条東4丁目 | S3 E4 | Minami 3-jo Higashi 4-chome |
| 南1条東1丁目3番地 | S1 E1-3 | Minami 1-jo Higashi 1-chome 3 |

- 案 A は短く、地図の上でも方角が分かる。初めて出る所（はじめての案内）に一度だけ「N = North, E = East」と添える。
- 番地は丁目の後ろに `-3` と付ける（日本の住所を英語で書く時の普通の形）。

### 3.2 町（番地だけの所。192 か所）

| 日本語 | 案 A: 意味を訳す（決定） | 案 B: 読みを残す（使わない） | 例（番地付き） |
|---|---|---|---|
| 北山町 | North Hill | Kitayama | North Hill 27 |
| 東町 | East Town | Higashimachi | East Town 5 |
| 西町 | West Town | Nishimachi | West Town 3 |
| 南町 | South Town | Minamimachi | South Town 8 |
| 岬町 | Capeside | Misakimachi | Capeside 12 |
| 緑ヶ丘 | Green Hill | Midorigaoka | Green Hill 4 |
| なぎさ町 | Shoreside | Nagisamachi | Shoreside 9 |
| 港町 | Harbor Town | Minatomachi | Harbor Town 21 |

- 岬町は Cape Town にすると南アフリカの都市と同じ名前になるので Capeside にした。
- 番地は町の名前の後ろに数だけ置く（`North Hill 27`）。

### 3.3 島・通り・名所・行き先

| 日本語 | 英語（決定） | 読みを残す形（使わない） |
|---|---|---|
| はまなす島 | Hamanasu Island | （同じ） |
| 中央通 | Central Avenue | Chuo-dori |
| 本町通 | Main Street | Honmachi-dori |
| すずらん横丁 | Lily Lane | Suzuran Yokocho |
| すずらん横丁の門 | Lily Lane Gate | Suzuran Yokocho Gate |
| 時鐘館 | Clock Tower Hall | Jishokan |
| 浜梨神社 | Hamanashi Shrine | （同じ） |
| 凪ヶ岬灯台 | Calm Cape Lighthouse | Nagigasaki Lighthouse |
| 浜風れんが倉庫 | Seabreeze Brick Warehouse | Hamakaze Brick Warehouse |
| 潮見ヶ丘展望台 | Tidewatch Hill Lookout | Shiomigaoka Lookout |
| フェリー乗り場 | Ferry Terminal | （同じ） |
| 本土・北の港（フェリー） | Mainland North Port (Ferry) | （同じ） |
| 本土・南の港（フェリー） | Mainland South Port (Ferry) | （同じ） |

- 島の名前だけは読みを残す（Hamanasu Island）。ゲームの舞台の固有の名前として覚えてもらう。業者の「はまなす便」を案 A（Beach Rose Courier）にしても、島の名前とは別の物として扱う。
- 神社は英語でも Shrine の前に名前を残すのが普通なので、どちらの形でも Hamanashi Shrine。

## 4. 店の種類（`src/shared/work-places.ts` の `SHOP_SIGNS`、32 種）

注文の欄・受け取りの案内に店の名前として出る。

| 日本語 | 英語 | 日本語 | 英語 |
|---|---|---|---|
| 酒店 | Liquor Store | 米穀店 | Rice Shop |
| 薬局 | Pharmacy | 青果店 | Greengrocer |
| 書店 | Bookstore | 茶舗 | Tea Shop |
| 理容室 | Barbershop | ラーメン | Ramen Shop |
| 美容室 | Hair Salon | スナック | Snack Bar |
| 食堂 | Diner | クリーニング | Dry Cleaner |
| そば処 | Soba House | 精肉店 | Butcher |
| 電器店 | Electronics Store | 鮮魚店 | Fish Market |
| 金物店 | Hardware Store | 洋品店 | Clothing Store |
| 生花店 | Florist | 時計・眼鏡 | Watches & Glasses |
| 歯科医院 | Dental Clinic | 文具店 | Stationery Store |
| 内科医院 | Medical Clinic | 自転車店 | Bike Shop |
| 学習塾 | Cram School | 写真館 | Photo Studio |
| 寿司 | Sushi Bar | 燃料店 | Fuel Dealer |
| 焼肉 | Yakiniku Grill | 釣具店 | Tackle Shop |
| 居酒屋 | Izakaya | 種苗店 | Seed Shop |

- 寿司・ラーメン・そば・焼肉・居酒屋は、英語でもそのまま通じる語を残した。
- スナック（日本の小さな酒場）は Snack Bar とした。英語の人には軽食の店と取られやすいので、Bar だけにする手もある。

## 5. 決めること

1. ~~業者の名前を案 A（意味を訳す）にするか、案 B（読みを残す）にするか~~ → **案 A に決めた（2026-11-30、ユーザーの決定）**。
2. ~~住所を案 A（`S1 E1-3`・`North Hill 27`）にするか、案 B（読みを残す）にするか~~ → **案 A に決めた（同上）**。名所・通り・行き先も 3.3 の英語の列にする（島の名前は Hamanasu Island）。
3. 建物の看板（日本語の絵）をどうするか。
   - そのまま日本語で残す（舞台が日本の島なので雰囲気になる。手間は無い）。おすすめ。
   - 英語の看板の絵を別に作り、英語版で差し替える（看板の絵を作り直す手間がかかる）。
遊ぶ人の業者の名前も同じ 16 の候補から選ぶ（自由に打った文字は通さない。`src/shared/rider-track.ts`）ので、2 章の表だけで足りる。

## 6. 確かめていないこと

- 英語名が実在の業者・商標と重ならないか。
- 英語を母語にする人が読んで自然か（下書きは私が書いた物）。
- 長い英語名（Spring Sprout Delivery・Seabreeze Brick Warehouse など）が、スマホの縦の画面の欄に入るか。
