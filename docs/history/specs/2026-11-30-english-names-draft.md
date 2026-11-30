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

## 7. 言語の設定（2026-12-01、ユーザーの指定「言語の設定を作って英語で出せるようにして」）

### 7.1 作り

- 設定の画面のいちばん上に「言語 / Language」（日本語・English）。どちらの言語の時も両方の名前で出す。変えると覚えて読み込み直す（`src/ui/lang.ts`。遊び方の切り替えと同じ）。
- 言語は起動の時に `?lang=`・覚えた物・端末の言語の順で決める。端末が日本語なら日本語、ほかは英語。自動操作のブラウザ（確認のスクリプト）は `?lang=` が無ければ日本語（日本語のボタン名で押すため）。
- `src/shared/i18n.ts`: `tr(日本語)` は決まった文言を英語の表（`src/shared/i18n-en.ts`。日本語をそのまま鍵にする）で引き、無ければ名前の表（`names-en.ts`）、それも無ければ日本語のまま出す。数を入れる文は `L(日本語, 英語)`。名前は `nm`、お金は `yen`（英語は ¥1,200）。
- 各画面の部品を作る所（`h`・`addSelect`・`addButton`・知らせ・カットイン）で `tr` を通すので、`game.ts` を書き換えずに、`game.ts` が足すメニューのボタン・設定の行も英語になる。
- 英語で出した時に表に無かった文言は `window.__dev.missingEn()` で見られる（`tr` を通った物だけ）。

### 7.2 英語になった画面

オープニング、ホーム、設定（言語・視点・画質・時刻・天候・音量・交通量・ほかの人など全部の行とボタン）、操作の説明、走行中の上の表示（住所・方角・業者・行き先まで・分岐まで・脚と体力・ペースの段）、メニューのボタン。

確かめたこと（`node scripts/lang-check.mjs`、`artifacts/lang`）: 縦 402×680・横 874×342 で、画面の誤り 0、表に無かった文言 0。日本語のまま（`opening-check.mjs`）も誤り 0。設定で English を選ぶと読み込み直して英語で始まる。

### 7.3 残りの画面（2026-12-01、ユーザーの指定「残りの画面も英語にして」）

画面ごとに英語の表を分けた（`src/shared/i18n-en/`: `delivery.ts`・`business.ts`・`people.ts`・`cycling.ts`。共通の物は `src/shared/i18n-en.ts`）。同じ日本語に違う英語を付けないことを `tests/i18n.test.ts` で確かめる。英語の文言は約 750。

- 配達: 配達アプリ（注文の欄・受けられない理由・知らせ・記録）、配達の画面（受け取り・届け先は「Liquor Store (S1 E2)」の形）、立ち寄りの店（品書き・整備・付け替え）、喫茶店、お金の知らせ
- 経営: 経営の画面の全部のタブ、順位、開業・営業所・乗り物の「できない理由」、段の道筋、荷主の名前。速報と廃業の理由は保存データなので日本語のまま持ち、画面に出す時だけ決まった形を読んで英語に組み直す（`newsText`）
- 人の言葉: NPC の言葉（人ごとの口調を英語でも残す）、はじめの案内、マイページ、アカウント、実績、ライセンス
- サイクリング: 冒険・旅・スタンプ帳・チェックポイント・装い・トレーナー、世界地図と小地図（丸の中の字は英語では F・B・C）、地区、データの出典

確かめたこと（`node scripts/lang-screens-check.mjs`、`artifacts/lang/screens`）: 英語で走り始めて注文を受け、メニューの 7 つの画面を開いて、見えている日本語を数えた。残ったのは下の `game.ts` の文だけ。画面の誤り 0。日本語のまま（`opening-check.mjs`）も誤り 0。

決めたこと: 島内の運輸は Island transport、総合は Mixed、配達員は Courier、ブレーキ（ボタンと自転車の部品）は Brake にそろえた。

### 7.4 まだ日本語のまま出る物

配達のセッションが編集中のファイル（`src/game.ts`・`src/shared/delivery.ts`・`src/shared/freight.ts`・`src/shared/stamina.ts`・`src/render/rest-stops.ts`）で数を入れて組み立てる文。向こうの変更がコミットされたら `L()` で書き直す。

- `game.ts`: 配達アプリの上の帯（「次の地区まで あと N 件（地区 a / b）」「地区を開ける〜」）、持てる件数（「持てるのは N 件まで」）、装備の欄（「N%（自転車店で直す）」、車の文）、立ち寄りの店の状態と効き目の欄（showRest）、喫茶店のボタンと知らせ、「〜 N 分経った」、畳んだ・廃業の知らせ、「自転車では N 件まで」、旅の計算中の表示、マイページの段の札、頼み事の知らせ、受注した注文の行
- `freight.ts`: 長距離の便・トラックの「できない理由」、入札の誤り
- `hauls.ts:180` 大口の条件の理由、`lines.ts:141` 業者の知らせ（保存される文）
- 品の名前（`render/rest-stops.ts` の牛丼 並 など）、喫茶店の名前、単独の曜日（月〜日。`company-panel.ts`・`game.ts:3217` で `L` にする）、線路の駅名

### 7.5 確かめていないこと

- 実機（iPhone）で端末の言語が英語の時に英語で始まるか。
- 英語の文言が自然か（下書きは Claude が書いた物）。長い英語が欄からはみ出さないか（確かめたのは上の画面だけ）。

### 7.6 7.4 の残りを英語にした（2026-12-01）

- `game.ts`: 数や名前を入れて組み立てる文（約 60 か所）を `L(日本語, 英語)` にした。第 1 引数は前の文そのままで、日本語の出力は変えていない。英語のお金は `yen`（¥1,200）、受け取り・届け先の名前は `placeName`（「Gyudon Tatsuya (N1 W2)」の形）、業者は `nm`、品・立ち寄る所・乗り物・部品は `tr`。走行中の上の時計の曜日は `weekdayText`（Mon など）。地図の配達の印・行き先の名前・マイページの行き先にも `placeName` を通した名前を渡す（日本語の時は同じ文字）。締めた日のカットイン（順位・縄張り）の速報は `newsText` を通す。
- `freight.ts`: 長距離の便の「できない理由」（中堅から・契約の数の上限）、トラックの理由、入札の誤り（申し込みが無い・契約できない）を `L`・`tr` にした。返す文だけで、計算は変えていない。
- `hauls.ts` の大口の条件の理由は既に `L` だった。`lines.ts:141` の知らせ（「〜の近くの〜に営業所（運輸）」）は保存する文なので日本語のままで、`newsText` に既に形があった（変えていない）。廃業の理由の英語は `news.ts` から `closeReasonEn` として出し、廃業の知らせで使う。
- 品の名前（牛丼 並 など）は表にあり、立ち寄りの札で `tr` を通る。品を買った時の知らせも英語にした。喫茶店の品（コーヒーとパン・食事）を表に足した。
- 喫茶店の名前「喫茶店（住所）」は `names-en.ts` の `nameEn` で「Café (N7 W6)」「Café (Capeside 1)」にする。
- 単独の曜日: 経営・マイページ・配達アプリ・順位は既に英語だった。残っていた上の時計を直した。
- 表に足した文言: 配達 15（受け取った・渡した・当たった・燃料が無い・雪の路面の知らせなど）、経営 3（申し込みが無い・契約できない・縄張り）、共通 1（喫茶店）。

確かめたこと: `npm run typecheck` が通る。`npx vitest run` は 67 ファイル 486 件が通る（`tests/i18n.test.ts` を含む）。`node scripts/lang-screens-check.mjs`（開発サーバー 5183）で、英語で見えている日本語が横 9・縦 9（前は全部「次の地区まで あと N 件」「N%（自転車店で直す）」とマイページの行き先）から横 0・縦 0 になり、表に無かった文言 0、画面の誤り 0。日本語のまま（`opening-check.mjs`）も誤り 0。`game.ts` の差分で、消した日本語のテンプレート文字列がすべて `L` の第 1 引数に残っていることを機械で確かめた（塗装の名前の 1 か所は組み替えたが、出る文は同じ）。

確かめていないこと:

- 知らせ（燃料・体力・部品の警告、立ち寄りの札、車の付け替え、燃料切れ、畳んだ・廃業、地区を開ける、雨・雪）は、英語で出る場面を画面で開いていない（型と表だけ）。英語が欄に収まるか。
- 開発用のモックの世界の喫茶店の名前（「喫茶 たかの」の形）、北海道の住所の一部（一番町など、番地の形でない物）、線路の駅名は日本語のまま。

## 8. サポートの頁と App Store の説明文の英語（2026-12-01、ユーザーの指定）

- 英語の頁: `/legal/en/support`・`/legal/en/contact`・`/legal/en/privacy`（`public/legal/en/`）。日本語の頁と互いにつなぐ（ナビの「English」「日本語」と `hreflang`）。サイトの門の外（`/legal/` の下なので `worker/auth.ts` の今の決まりのまま）。
- 問い合わせのスクリプト（`public/legal/contact.js`）は両方の頁で使う。`<html lang="en">` の時は知らせを英語で出し、サーバーの誤りは種類（`error`）から英語の文を選ぶ（サーバーの文は日本語のまま。サーバーは変えていない）。
- 英語のプライバシーポリシーは日本語の訳で、食い違う時は日本語が優先すると書いた。法律の確認は受けていない（日本語と同じ）。
- サポートのよくある質問に、言語の変え方を足した（日本語・英語とも）。
- アプリの設定の「サポート」「問い合わせ」「プライバシー」は、英語の時は英語の頁を開く（`src/main.ts`）。
- App Store の文は `docs/history/specs/2026-12-01-store-listing-draft.md`（英語と、もとの日本語の案。名前・サブタイトル・プロモーション用テキスト・説明・キーワード・審査へのメモ）。
- 確かめたこと（`node scripts/legal-en-check.mjs`、`artifacts/lang/legal`）: 縦 402px で 3 頁とも横にはみ出さない、日本語が残らない、アイコンと CSS が読める、日本語の頁とのつなぎ。問い合わせの頁で `?v=0.1.0` が「Ver. 0.1.0」になり、短すぎる時に英語の知らせが出る。送ってはいない。
- 本番にはまだ出していない（英語の頁は本番では 404）。
