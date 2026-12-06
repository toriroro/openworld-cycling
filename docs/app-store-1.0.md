# App Store に出す 1.0 の素材（2026-12-03）

ユーザーの指定（2026-12-03）: 「オンラインができたら一度 Apple の審査に出す。アプリ内要素の更新の有無にかかわらず変わらないものはアプリに残して、アプリを構築して審査に出す。はじかれたら考え直す。最新情報・スクショ・アプリ概要・審査のメモを作る」。

- 掲載の文は画面の文言と同じ規則（CLAUDE.md）で書く: 何ができるかを事実で書く。標語・物語の地の文・遊ぶ人の気持ちの決めつけは置かない。
- 前の草案 [掲載の文（2026-12-01）](history/specs/2026-12-01-store-listing-draft.md) は名前（戦国デリバリー）・縦画面・FIT の取り込みなどが古い。これで置き換える。
- **【オンライン】** の印の行は、オンライン（[島で一緒に走る草案](history/specs/2026-12-03-online-live-draft.md)）が出来てから入れる。出来ていなければ消して出す。
- 字数の上限: 名前・サブタイトル 30 字、プロモーション用テキスト 170 字、説明 4,000 字、キーワード 100 バイト（半角カンマ区切り。名前にある語は要らない）。

## 1. アプリに入れる物・サーバーから読む物

**2026-12-04 に改めた**（ユーザーの決定「いちど、この殻のアプリで審査に出してみたい。審査で却下されたら直せばよいかと」「直してから出す」）: 審査に出す版は、本番のサイトを毎回読む形（`site: prod`）にする。電波が無い時は「サーバーにつながりません」と「読み込み直す」の頁を出す。開発の流れは試し用の Worker（`delivery-rivals-dev`）で試してから本番へ出す。詳しくは [iOS の手順](ios-release.md) の「サイトを読む形」。
下の表は前の決定（2026-12-03）の、全部アプリに入れる形（`site: bundle`）。サイトを読む形が断られた時の戻り先として残す。

前の決定: 審査の指針 4.2（サイトを包んだだけ）と 2.5.2（審査の後で中身が替わる）を避けるため、審査に出す版は「試し用（`APP_REMOTE`）」でなく、遊びに要る物を全部アプリに入れて作る。

| 物 | 大きさ | 置き場 | 理由 |
|---|---|---|---|
| 画面と処理（HTML・JS・CSS） | 約 2MB | **アプリ** | 遊びの中身そのもの。変えたらアプリの更新（審査） |
| 建物・人・乗り物の型、模様（`public/assets`） | 約 28MB | **アプリ** | 島の見た目。更新でほとんど変わらない |
| 効果音・環境音（`public/audio`） | 約 3MB | **アプリ** | 同上 |
| 島のデータ（`public/data/island`） | 約 6MB | **アプリ** | 島の形。JS と組で版をそろえる |
| 出典・ライセンスの頁 | 小 | **アプリ** | 電波が無くても見られるように |
| ラジオ（`public/radio`。トーク・曲・目録） | 約 52MB | サーバー | よく足す。無くても遊べる（電波が無ければ「ラジオ 切」のまま） |
| アカウント・セーブの同期・影・問い合わせ（`/api/*`） | — | サーバー | 本来サーバーの物 |
| 設定とお知らせ（`/api/config`） | 小 | サーバー | 機能の入・切、止めるスイッチ |
| オンラインの部屋【オンライン】 | — | サーバー | 同上 |

- アプリの大きさは約 40MB の見込み（App Store の携帯回線での取得の上限 200MB より小さい）。
- 電波の無い所でも、起動・配達・経営・サイクリングはできる（アカウントとラジオとオンラインだけ使えない）。審査の時に「起動して読み込みで止まる」ことが無い。
- 作り方: `scripts/build-app.mjs`（既定でこの形。2026-12-04 に作った）。`res()` は、入れた物はアプリの中から、ラジオだけ公開サイトから読む。大きさは 37.7MiB だった。
- 確かめたこと（2026-12-04）: `dist-app` を手元で配り、ほかのホストへの要求を全部断って（電波なし）、オープニング 3.5 秒・ホーム 6.5 秒・島で走り出す 7.8 秒、1 件目の注文を受けて 94 秒で届けた。外へ出ようとしたのは `/api/config` と `/api/island`（影）の 3 件だけ。iPhone の実機ではまだ。
- 素材を直した時: アプリの中の物は次のアプリの更新まで替わらない。ラジオと設定はすぐ届く。

## 2. 名前・サブタイトルほか（日本語）

| 欄 | 中身 | 字数 |
|---|---|---|
| 名前 | デリバリーライバルズ | 10 |
| サブタイトル | 配達アプリを選んで走る 島の配達と経営 | 18 |
| カテゴリ | ゲーム（主: シミュレーション、副: なし） | — |
| 値段 | 無料（課金なし。1.0 では入れない。8 章） | — |
| 配る国 | 日本（S5） | — |
| 対応 | iPhone・横画面だけ・iOS 16 以上 | — |

### プロモーション用テキスト（170 字まで。審査なしで変えられる）

架空の島で、配達アプリの注文を自転車で届けて稼ぐ。車を買い、業者に入り、ほかのアプリと島の丁目を取り合う。全部の地区でシェア 1 位が目標。今後、世界中のプレイヤーと同じ島で競ったり協力したりするオンラインのモードを足す予定です。

（115 字。後ろの 1 文は 2026-12-05 のユーザーの指定で足した今後の予定。説明（概要）には書かない: 審査で「アプリに無い機能」と見られる恐れがあるため。同じ予定をサポートの頁にも書く。App Store Connect に入れて保存した）

### 説明

架空の島の町を走って注文を届ける、配達と経営のシミュレーションです。

■ 注文を受けて届ける
・スマホの配達アプリに出る注文を選んで受けます。出前・買い物・荷物、道端の人からの頼み事もあります。
・店で受け取り、期限までに届け先へ運びます。報酬は距離と注文の種類で決まり、雨や雪の日は上がります。
・注文はほかの配達員と取り合いです。受けずにいると先に取られます。
・走る速さは札で選びます。急ぐほど脚と体力が減り、自販機・定食屋・喫茶店で休むと戻ります。

■ 自転車から車へ
・稼いだお金で軽自動車や 2 トン車を買えます。車は一度に多く運べ、着いたら降りて歩いて渡します。
・パトカーの近くで赤信号の交差点に入ると反則金です。小さな地図に赤い☆で出ます。
・燃料と車の傷みに気を配ります。自転車は自転車店で直します。

■ アプリと業者
・島には 4 つの配達アプリがあります。どこかに所属して走るか、自分で業者を興します。
・配達員を雇い、値段と方針を決め、営業所を開きます。
・アプリごとに町の丁目を取り合い、縄張りは地図に色で出ます。順位は売上・従業員・商圏の広さで見られます。
・届けた件数に応じて、走れる地区が 1 つずつ開きます。全部の地区でシェア 1 位が目標です。

■ 町
・時刻が進み、昼と夜、雨と雪があります。夜は家や店の窓に明かりが付きます。
・車と人が行き交い、信号で止まります。
・ゲームの中のラジオ（3 局）が流れます。曲・話・島の知らせ。

■ サイクリング
・配達をせずに、開いた地区を自由に走れます。名所のチェックポイントと喫茶店のスタンプを集め、取ったチェックポイントへはワープできます。

■ そのほか
・アカウントなしで遊べます。ログイン（任意）すると、ほかの端末と保存を同期します。
・【オンライン】ログインすると、同じ島を走っているほかの人が見えます。
・広告はありません。
・日本語と英語。

アプリ・業者・店・島の名前は架空です。

### キーワード（100 バイトまで）

配達,デリバリー,出前,自転車,経営,シミュレーション,業者,配達員,陣取り,島,町,車

（全角を含むので App Store Connect で字数を確かめる。超えたら後ろから外す）

### 最新情報（このバージョンの新機能）

1.0（初めての版）は App Store Connect のこの欄が空のまま出る（初めの版には入れる所が無い）。TestFlight の「テスト内容」と、1.0.1 以降の雛形として下に書いておく。

```
・初めての公開です。
・配達アプリの注文を自転車と車で届け、業者を興して島の丁目を取り合えます。
・【オンライン】ログインすると、同じ島を走っているほかの人が見えます。
```

1.0.1 以降の書き方: 足した物・直した物を「・〜できるように」「・〜を直しました」の形で、事実だけを 3〜6 行。

## 3. 英語（English (U.S.)）

| 欄 | 中身 |
|---|---|
| Name | Delivery Rivals |
| Subtitle | Island delivery & business sim |

Promotional Text:

Deliver app orders by bike, buy a car, run a company and win every block of an island town from rival apps. Planned: an online mode to compete and team up worldwide.

（165／170 字。2026-12-05 に今後の予定を足して入れ替え、App Store Connect に保存した）

Description:

A delivery and business sim set on a fictional island town.

TAKE ORDERS AND DELIVER
- Pick orders from the delivery app on your phone: food, shopping, parcels, and favors from people on the street.
- Pick up at the shop and deliver before the deadline. Pay depends on distance and order type; rain and snow pay more.
- Other couriers compete for the same orders. Wait too long and someone else takes it.
- Choose your pace. Riding hard drains your legs and energy; rest at vending machines, diners, and cafés.

FROM BIKE TO CAR
- Buy a kei car or a 2-ton truck. Cars carry more; park and walk the parcel to the door.
- Run a red light near a police car and you pay a fine. Police cars show as red stars on the minimap.
- Watch your fuel and wear. Repair your bike at the bike shop.

APPS AND COMPANIES
- Four delivery apps run on the island. Ride for one, or start your own company.
- Hire couriers, set prices and focus, and open depots.
- Apps compete block by block; territory shows on the map. Rankings by sales, staff, and area.
- More districts open as you deliver. The goal: top share in every district.

THE TOWN
- Day and night, rain and snow. Windows light up at night.
- Cars and pedestrians stop at traffic lights.
- In-game radio with three stations.

CYCLING
- Ride freely without orders. Collect landmark checkpoints and café stamps; warp to checkpoints you've reached.

ALSO
- Play without an account. Sign in (optional) to sync progress across devices.
- [Online] Signed-in players can see others riding on the same island.
- No ads. Japanese and English.

All apps, companies, shops, and the island are fictional.

Keywords: delivery,courier,bike,cycling,business,tycoon,management,simulation,island,town,company,rider,car

What's New (template): First release. / Deliver by bike and car, start a company, and compete for the island's blocks.

## 4. スクリーンショット

**2026-12-05 に改めた**: App Store Connect が必須にしているのは「Dynamic Island 搭載 iPhone（中型ディスプレイ）」の横 2622×1206（または 2556×1179）。`STORE_SIZE=6.3 node scripts/store-shots.mjs` で撮る（`artifacts/store/6.3/`）。前に書いた「6.9 型・横 2868×1320 を出せばほかは要らない」は今の App Store Connect では通らなかった（6.9 型の欄が無い）。

| # | ファイル | 中身 | 添える文（任意。画面に重ねるなら） |
|---|---|---|---|
| 1 | `1-orders.png` | 自転車で走りながら配達アプリの注文の一覧 | 注文を選んで受ける |
| 2 | `2-accept.png` | 「受注！」の帯 | 店で受け取り、届け先へ |
| 3 | `3-car.png` | 車で店の前。店の人の吹き出し | 車を買えば多く運べる |
| 4 | `4-night.png` | 夜の町・窓の明かり | 昼と夜、雨と雪 |
| 5 | `5-map.png` | 町の真ん中の縄張り（島全体は写さない寄り。縄張りの色は 9 m/px より寄せると消えるので、9 m/px を 8 倍で描いて真ん中の横 270px を切り抜く。凡例は外れる）。「はまなす島」の「す」に営業所の黄色い印が重なって欠けていたのは、2026-12-05 に world-map.ts で町・村の名前を営業所・配達員の印より後に描くようにして直し、撮り直した（ユーザーの指定。審査に出した物は直す前の絵） | 4 つのアプリで丁目の陣取り（地図を傾け、右に丁目の数の順位（1 位と 2 位の間に VS と差）、縞の丁目に「縞は接戦」の印を重ねた。数字は撮った時のゲームの値で `5-map.json` に出す。2026-12-05 のユーザーの指定「競走している感を出したい」） |
| 6 | `6-ranking.png` | 順位（商圏の面積） | 全部の地区でシェア 1 位へ |
| 7 | `7-radio.png` | 走りながらスマホのラジオ（しおかぜ便りの曲・局の札） | 曲・ニュース・雑学のラジオ |

- 2026-12-05、ユーザーの指定（「そのままではなく、少し編集して」）で、上に見出しの帯（青の地に白の字、上の表の「添える文」）を足し、画面を白い縁の角丸で少し縮めて置いた版を作った。`node scripts/store-frame.mjs` で `artifacts/store/6.3/` から `artifacts/store/6.3-framed/`（同じ 2622×1206、RGB）へ。上げるのはこちら。同じ日に 5 の地図を寄せ、7 のラジオを足した（ユーザーの指定）。
- 【オンライン】ほかの人が走っている絵を 1 枚足す（オンラインが出来てから）。
- 英語のスクリーンショット（2026-12-06、ユーザーの指定）: 言語を英語にして同じ 7 枚を撮り（`STORE_SIZE=6.3 STORE_LANG=en node scripts/store-shots.mjs` → `artifacts/store/6.3-en/`）、見出しの帯を英語で足す（`STORE_LANG=en npx tsx scripts/store-frame.mjs` → `artifacts/store/6.3-en-framed/`）。上げる先は App Store Connect の英語（U.S.）の版 1.0 の頁。見出しは 1 から順に Pick an order and take it / Pick up at the shop, then deliver / Buy a car to carry more / Day and night, rain and snow / 4 apps compete for every block / Top the share in every district / Radio: music, news and trivia。5 の地図の枠は Blocks・Lead: n blocks・Stripes: contested、業者の名前は画面と同じ英語の名前。
- 小さな地図の右下の拠点・目印、地図の「はまなす島」の名札に印が重なる所がある。気になれば撮り直す。

## 5. 審査へのメモ（App Review Information）

### 連絡先

氏名・電話・メールは App Store Connect に本人が入れる。

### サインイン情報

- 遊ぶのにログインは要らない（ゲストで全部遊べる）。
- 【オンライン】ほかの人が見える機能はログインが要るので、審査用のアカウントを 1 つ作り、ID とパスワードを入れる。作るのはユーザー（または了承を得てから）。

### メモ（英語。Notes に入れる）

```
No sign-in is required. All gameplay works as a guest.

How to play:
1. Home screen: tap "Delivery Rivals".
2. Tap an order in the delivery app (phone panel on the right), then "Accept".
3. The rider follows the road automatically. Use the pace buttons at the bottom and the turn buttons (or tap the map) to choose the route. Ride into the light beam at the shop to pick up, then to the drop-off.
4. Menu (top left) opens company, ranking, map, settings, and account.

Online (optional):
- Sign in from Menu > Account (a review account is provided above) to sync saves and see other signed-in players riding on the island. If no one else is online at the time of review, only your own rider is shown.
- Account deletion: Menu > Account > Delete account.

Notes:
- All apps, companies, shops, and the island are fictional. The police fine is an in-game money penalty only.
- The game loads its content from our server, so an internet connection is required. Without one, the app shows a "Can't reach the server" screen with a "Try again" button.
- Support page: https://delivery-rivals.kaerukun-dev.workers.dev/legal/support
- Privacy policy: https://delivery-rivals.kaerukun-dev.workers.dev/legal/privacy
```

（2026-12-05: App Store Connect の英語のローカライズにも、プライバシーポリシーの URL `…/legal/en/privacy` が要った。無いと「審査用に追加」で止まる。）

（日本語の要旨: ログイン不要で全部遊べる。遊び方 4 手順。オンラインは任意で、審査用アカウントを付ける。ほかに誰もいなければ自分だけが見える。アカウントの削除の場所。名前は架空、反則金はゲームの中のお金だけ。遊ぶにはネットへの接続が要り、つながらない時は「つながりません」の頁と「読み込み直す」が出る。）

- 操作の文言（"Delivery Rivals"・"Accept" など）は英語の画面に合わせて、出す前に画面で確かめ直す。審査の人は英語の設定で見ることが多い【仮定】。

## 6. 年齢の区分（App Store Connect の質問）

| 項目 | 答えの案 | 理由 |
|---|---|---|
| 暴力（アニメ・リアル） | なし | 人や車を傷つける描写は無い。車同士がぶつかっても止まるだけ【要確認: 画面でもう一度見る】 |
| 性的・ヌード・下品なユーモア・ホラー | なし | |
| 酒・たばこ・薬物 | なし | 2026-12-05 に調べた: 建物の看板の店名に「酒店」「居酒屋」がある（`src/render/building/atlas-layout.ts`）だけで、飲む・吸う描写や話題は無い。ラジオの台本（`public/radio/voice/script.json`）にも酒・たばこの語は無い。看板の店名は「言及」に当たらないと見て「なし」 |
| 賭博・疑似賭博・ガチャ | なし | |
| 医療 | なし | |
| 卑語 | なし | ラジオのトークも含めて |
| ユーザー生成の内容・ほかの人とのやり取り | 【オンライン】あり→「無制限ではないやり取り」。自由に書ける文は出さない（オンラインの草案 O5）ので、チャット無し | 名前を自由に書かせないなら、通報・遮断の仕組み（指針 1.2）は要らない見込み |
| Web の閲覧 | なし（サポートの頁は外のブラウザで開く） | |
| 位置の共有（2026-11 に足された項目） | なし。端末の位置（GPS）は使わない。ゲームの中の位置だけ | |
| 広告・アプリ内課金 | なし | |

見込みは 4+（オンラインが入っても、チャットが無ければ上がらない見込み）。

## 7. App のプライバシー（栄養成分ラベル）

トラッキング: なし（広告・ほかの会社への受け渡しなし）。

| 種類 | 集めるか | 目的 | 本人に結び付く | 備考 |
|---|---|---|---|---|
| ID: ユーザー ID | はい（ログインした人だけ） | App の機能 | はい | アカウントの ID・登録番号 |
| ユーザーコンテンツ: ゲームの内容 | はい | App の機能 | はい | セーブ、影の記録、【オンライン】ゲームの中の位置 |
| 連絡先: メールアドレス | はい（問い合わせで返信先を書いた人だけ） | カスタマーサポート | いいえ | 書かなくても送れる |
| ユーザーコンテンツ: カスタマーサポート | はい | カスタマーサポート | いいえ | 問い合わせの本文 |
| 診断: その他 | はい（問い合わせに付ける版の情報） | カスタマーサポート | いいえ | `app_info`。中身を出す前に確かめる【要確認】 |
| 位置・連絡先帳・写真・健康・購入・閲覧履歴 | いいえ | | | |

- `ios/App/App/PrivacyInfo.xcprivacy` とプライバシーの頁（`public/legal/privacy`）に、【オンライン】のゲームの中の位置を足す。
- アカウントの削除はアプリの中にある（指針 5.1.1(v) を満たす）。

## 8. 値段・課金（1.0 では入れない）

月 100 円・3 日の無料体験（2026-12-03 に話した）は 1.0 に入れず、審査が通ってから足す【推奨】。

- 足すには、アプリ内課金のプラグイン（ネイティブ・ライブラリの追加。相談が要る）、有料アプリの契約（銀行・税）、購読の商品の審査、利用規約（EULA）の頁、購入の復元の釦、サーバーでの購入の確かめ（ウェブ版は誰でも開けるので、オンラインの部屋は購入を確かめてから入れる）が要る。
- 1.0 で無料のまま出し、後から購読を足しても、指針の上では問題ない。ただし、無料で配った機能を後から有料にすると評価が荒れやすい。購読で何を開くか（オンラインだけか、全部か）は、足す時に決める。

## 9. 審査に出すまでの手順

2026-12-05 のユーザーの指定（「App Store Connect で審査に出す手順を整理してください。この環境から審査に提出してください」）で、前の「出す前にすること」の表をこの手順に置き換えた。順に進める。「この環境」は Claude Code のブラウザのペイン（App Store Connect にユーザーがサインインした物）と、手元の端末（`gh`・`npm run deploy`）。

印: ✅ 済み／⬜ 残り／🔸 ユーザーの手が要る（秘密の値・本人の情報・規約への同意・実機）。

### 9.1 出す前の中身（コードとサイト）

| # | すること | 誰 | 状態 |
|---|---|---|---|
| 1 | オンライン（見えるだけ、L-1）を本番に出す | Claude | ✅ 2026-12-04（21 回目のデプロイ） |
| 2 | 審査に出す形を本番のサイトを読む形（1 章の初め）にする。つながらない時の頁・試し用の Worker | Claude・🔸ユーザー（試し用の秘密の値） | ✅ 2026-12-04 |
| 3 | 版を 1.0.0 にする | Claude | ✅ 2026-12-04 |
| 4 | プライバシーの頁（7 章。日英）を本番に出す。PrivacyInfo はユーザー ID とゲームの内容（オンラインのゲームの中の位置もここに入る）で足りる | Claude | ✅ 22 回目のデプロイで本番に出ている |
| 5 | 開発用の物を確かめる（`?perf=1` は URL に付けた時だけ出る。仮の文字） | Claude | ⬜ |
| 6 | 年齢の区分の【要確認】（6 章）を画面で見る | Claude | 酒は調べて「なし」（6 章）。暴力は画面では見ていない |
| 7 | 本番へデプロイする。今の本番は `89b8023`。ログインの直し `25fc91b` と、メインのセッションの画面の直しがまだ。**メインのセッションの変更がコミットされてから**、ユーザーに確かめてからきれいな作業ツリーで出す（`docs/status.md` のデプロイの記録と同じ形。北海道のデータが 404 か確かめる） | Claude（🔸ユーザーの了承） | ✅ 2026-12-05 に `431493b` を出した（24 回目。ユーザーの指定「直しを待って出す」） |

### 9.2 審査に出すビルド

| # | すること | 誰 | 状態 |
|---|---|---|---|
| 8 | 9.1 の 7 の後に `gh workflow run ios.yml -f target=testflight -f site=prod`（リポジトリ `toriroro/openworld-cycling`）。Actions の要約に「読み先: https://delivery-rivals.kaerukun-dev.workers.dev/」が出るか見る | Claude | ✅ 2026-12-05、実行 47294676923 → **Build 5.1**（版 1.0.0、読み先は本番。読み先の確かめの段も通った） |
| 9 | App Store Connect の TestFlight にビルドが出て「処理済み」になるのを待つ（十数分〜30 分）。暗号化の申告は Info.plist の `ITSAppUsesNonExemptEncryption = false` で聞かれない | Claude | ⬜ |
| 10 | 実機で一通り遊ぶ（iOS の手順の「実機で確かめること」。機内モードで起動して「サーバーにつながりません」、戻して「読み込み直す」でホーム）。審査に出す前が望ましいが、出してからでもよい（審査の間に壊れていれば取り下げる） | 🔸ユーザー | ⬜ |

### 9.3 App Store Connect の入力（アプリ「デリバリーライバルズ」、バンドル ID `dev.kaerukun.deliveryrivals`、版 1.0）

| # | 画面 | 入れる物 | 誰 | 状態 |
|---|---|---|---|---|
| 11 | アプリ情報 | 名前・サブタイトル（2 章・3 章）、主カテゴリ ゲーム・サブカテゴリ シミュレーション、年齢の区分（6 章の質問票。全部「なし／いいえ」で 4+）、英語（アメリカ）のローカライズ（名前・サブタイトル） | Claude | ✅ 2026-12-05 |
| 11b | アプリ情報・コンテンツ配信権 | 「はい。サードパーティ製のコンテンツを含み、必要な権利を保有しています」（CC0 の素材・three.js の MIT。出典の頁がある）。権利の申告なので押す前にユーザーに聞いた | 🔸ユーザーの了承 | ✅ 2026-12-05（ユーザーの了承「同意の2か所は押してよい」） |
| 12 | App のプライバシー | プライバシーポリシーの URL `https://delivery-rivals.kaerukun-dev.workers.dev/legal/privacy`、データの種類（7 章の 5 つ。目的はどれも「アプリの機能」、トラッキングなし）。7 章の表では一部を「本人に結び付かない」としていたが、メールアドレスは個人情報なので Apple の注意書きに従い、5 つとも「ユーザの個人情報に関連付けられる」にした（多めに申告する側） | Claude | ✅ 2026-12-05 に公開（ユーザーの了承「同意の2か所は押してよい」） |
| 13 | 価格および配信状況 | 無料（基準 日本 ¥0）、配る国は日本だけ（S5）、Apple シリコンの Mac・Vision Pro での配信は外す（iPhone・横画面だけ） | Claude | ✅ 2026-12-05 |
| 14 | 版 1.0 の頁（日本語） | プロモーション用テキスト・説明・キーワード（2 章）、サポートの URL `https://delivery-rivals.kaerukun-dev.workers.dev/legal/support`、マーケティングの URL（空）。説明の「赤い☆」は App Store Connect に無効な文字と言われたので「赤い星の印」にした。キーワードは字数で数える（44／100 字）。版の文字列を ASC の「1.0」からビルドと同じ「1.0.0」に改めた | Claude | ✅ 2026-12-05 |
| 14b | 版 1.0 の頁・スクリーンショット | **必須は「Dynamic Island 搭載 iPhone（中型ディスプレイ）」**（横 2622×1206 か 2556×1179。6.9 型の 2868×1320 は受け付けない）。`STORE_SIZE=6.3 node scripts/store-shots.mjs` で `artifacts/store/6.3/` に撮った（2026-12-05）。見出しの帯を足した `artifacts/store/6.3-framed/` の 7 枚を上げる（`node scripts/store-frame.mjs`）。置き場は版 1.0 の頁の「プロダクトページ情報」→「アプリプレビューとスクリーンショット」のタブ（窓の幅が狭いとタブが出ない。1440 幅で出た）。ブラウザのペインからはファイルを上げられないので、ユーザーが引き込む。6.9 型の 6 枚（`artifacts/store/`、前の物は `artifacts/store/2026-12-03/`）は使わない。2026-12-05 にユーザーが日本語へ 7 枚を上げ、「審査用に追加」で足りない物が無く、提出物の下書き（1.0.0 (5.1)）ができた | 🔸ユーザー | ✅ 2026-12-05 |
| 15 | 版 1.0 の頁（英語） | 3 章の文（【オンライン】の印は外した。café は cafe）。サポートの URL は `…/legal/en/support`。キーワード 97／100 字 | Claude | ✅ 2026-12-05 |
| 16 | 版 1.0 の頁 | 著作権「2026 Shuhei Torisaki」（ユーザーの指定） | Claude | ✅ 2026-12-05 |
| 17 | 版 1.0 の頁 | ビルド（9.2 の prod のビルドを選ぶ。今ある Build 4.1 は試し用のサイトを読むので選ばない） | Claude | ✅ 2026-12-05 に Build 5.1 を付けた |
| 18 | 版 1.0 の頁・App Review に関する情報 | 審査用のアカウントは付ける（2026-12-05 のユーザーの決定「1は準備をお願いします」）。ユーザー ID は `appreview2026`（本番のサイトで登録の欄に Claude が入れ、パスワードはユーザーが入れて作る）。ユーザ名の欄とメモ（アカウントがある形の英文）は Claude が入れた。連絡先が空だと保存できないので、連絡先とパスワードはユーザーが入れて保存した（2026-12-05）。メモはその後 Claude がアカウントのある形に差し替えて保存した。連絡先（氏名・電話・メール）はユーザーが入れる。メモは 5 章の英文。サインイン: 遊びはゲストで全部できるが、オンライン（ほかの人が見える）と保存の同期はログインが要るので、審査用のアカウントを付けるのが安全（指針 2.1）。付けるなら「サインインが必要」を入れ、ユーザー名を Claude が、パスワードをユーザーが入れる。付けないならメモの「a review account is provided above」を消す | Claude・🔸ユーザー（連絡先・審査用のアカウントのパスワード） | ✅ 2026-12-05 |
| 19 | 版 1.0 の頁 | リリースの方法: 「手動でリリース」にした（通っても本番のサイトの具合を見てから出せる。変えるならユーザーが言う） | Claude | ✅ 2026-12-05 |
| 20 | 規約・契約 | 画面に同意や契約の案内が出たら、押す前にユーザーに聞く | 🔸ユーザー | ⬜ |
| 20b | アプリのコンプライアンス | 中国本土のセキュリティアセスメント・AIGC と、EU のデジタルサービス法（トレーダーの申告）は、その国で配る時だけ要る。日本だけで配るので入れない。医療用デバイスの申告も当たらない（2026-12-05 に頁を見た） | — | 対象外 |

### 9.4 提出

| # | すること | 誰 | 状態 |
|---|---|---|---|
| 21 | 何を出すか（版・ビルド・入れた文）の要約をユーザーに見せる | Claude | ⬜ |
| 22 | 了承の後、「審査用に追加」→「審査へ提出」 | Claude | ✅ 2026-12-05 18:05 頃、ユーザーの了承（「提出して」）で提出。1.0.0 (5.1)、状態は「審査待ち」（最大 48 時間）。提出の時の本番は 431493b。その後 99fc3b5（25 回目のデプロイ）で版の表示 1.0.0 とサポートの頁の「今後の予定」（日英）を本番に出した（version.json 99fc3b5-mx8rmeci を確かめた）。同じ日、5 枚目の地図で「はまなす島」の字が営業所の印で欠けていたのを直す（ユーザーの指定「取り下げて差し替える」）ため、提出をキャンセルし（「デベロッパにより却下済み」）、古い 5 枚目を消し、ユーザーが撮り直した 5 枚目を上げて出し直した（提出 ID 82fb635e…。状態は「審査待ち」） |
| 23 | 審査の結果（通常 1〜2 日）。断られたら理由を読んで直す（戻り先は全部入れる形 `site: bundle`。1 章） | ユーザー・Claude | ⬜ |
| 24 | 通った後: 審査の後の本番へのデプロイは全員のアプリに届く（iOS の手順の「直しの流れ」）。直しは試し用で確かめてから本番へ | Claude | — |

## 10. 確かめていないこと

- どれも iPhone の実機では確かめていない（`site: prod` のビルドと、つながらない時の頁はまだ実機で見ていない）。
- キーワードのバイト数、サブタイトルが App Store の画面で切れないか。
- ほかのアプリと名前が重ならないか（App Store Connect で名前を入れた時に分かる）と、商標の照合。
- 年齢の区分の答えのうち【要確認】の 3 つ。
