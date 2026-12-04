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

架空の島で、配達アプリの注文を自転車で届けて稼ぐ。車を買い、業者に入り、ほかのアプリと島の丁目を取り合う。全部の地区でシェア 1 位が目標。

（74 字）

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

Take orders from delivery apps, deliver by bike, buy a car, join or start a company, and compete with rival apps for every block of a fictional island town.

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

iPhone 6.9 型・横 2868×1320（Apple の受け付ける大きさ）。`node scripts/store-shots.mjs` で撮る（`artifacts/store/`）。6.9 型を出せばほかの大きさは要らない。

| # | ファイル | 中身 | 添える文（任意。画面に重ねるなら） |
|---|---|---|---|
| 1 | `1-orders.png` | 自転車で走りながら配達アプリの注文の一覧 | 注文を選んで受ける |
| 2 | `2-accept.png` | 「受注！」の帯 | 店で受け取り、届け先へ |
| 3 | `3-car.png` | 車で店の前。店の人の吹き出し | 車を買えば多く運べる |
| 4 | `4-night.png` | 夜の町・窓の明かり | 昼と夜、雨と雪 |
| 5 | `5-map.png` | 島の地図と 4 つのアプリの縄張り | アプリごとに丁目を取り合う |
| 6 | `6-ranking.png` | 順位（商圏の面積） | 全部の地区でシェア 1 位へ |

- 今の 6 枚は文を重ねていない（画面そのまま）。文を重ねるかは決めていない（重ねるなら、絵の上に帯を足す形で別に作る）。
- 【オンライン】ほかの人が走っている絵を 1 枚足す（オンラインが出来てから）。
- 英語のスクリーンショットは、言語を英語にして同じ物を撮る（まだ）。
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

（日本語の要旨: ログイン不要で全部遊べる。遊び方 4 手順。オンラインは任意で、審査用アカウントを付ける。ほかに誰もいなければ自分だけが見える。アカウントの削除の場所。名前は架空、反則金はゲームの中のお金だけ。遊ぶにはネットへの接続が要り、つながらない時は「つながりません」の頁と「読み込み直す」が出る。）

- 操作の文言（"Delivery Rivals"・"Accept" など）は英語の画面に合わせて、出す前に画面で確かめ直す。審査の人は英語の設定で見ることが多い【仮定】。

## 6. 年齢の区分（App Store Connect の質問）

| 項目 | 答えの案 | 理由 |
|---|---|---|
| 暴力（アニメ・リアル） | なし | 人や車を傷つける描写は無い。車同士がぶつかっても止まるだけ【要確認: 画面でもう一度見る】 |
| 性的・ヌード・下品なユーモア・ホラー | なし | |
| 酒・たばこ・薬物 | なし | 店の種類に居酒屋などを出していないか確かめる【要確認】 |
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

## 9. 出す前にすること

| # | すること | 誰 |
|---|---|---|
| 1 | オンライン（見えるだけ、L-1）を作って本番に出す（済み。2026-12-04 の 21 回目のデプロイ） | Claude |
| 2 | 審査に出す形を、本番のサイトを読む形（1 章の初め）に改めた。つながらない時の頁と試し用の Worker を足した（2026-12-04） | Claude（済み）・ユーザー（試し用の Worker を初めて出す。iOS の手順の「試し用の Worker を初めて出す時」） |
| 3 | 出す前に外す物（開発用の頁・`?perf=1`・仮の文字。App Store の草案 3.7） | Claude |
| 4 | プライバシーの頁の更新（7 章。日英とも 2026-12-04 に済み。本番には次のデプロイで出る）・PrivacyInfo の更新 | Claude |
| 5 | 年齢の区分の【要確認】（6 章）を画面で見る | Claude |
| 6 | スクリーンショット（オンラインの絵を足す・英語版） | Claude |
| 7 | 版を 1.0.0 にする（済み。2026-12-04） | Claude |
| 8 | Actions で `testflight`・`site: prod` → 実機で一通り遊ぶ。機内モードで起動して「サーバーにつながりません」が出るか、戻して「読み込み直す」でホームが出るかも見る | ユーザー |
| 9 | App Store Connect に 2〜7 章を入れ、ビルドを選んで審査へ | ユーザー |
| 10 | 審査用のアカウント（5 章） | ユーザー（または了承を得て Claude） |

## 10. 確かめていないこと

- どれも iPhone の実機では確かめていない（`site: prod` のビルドと、つながらない時の頁はまだ実機で見ていない）。
- キーワードのバイト数、サブタイトルが App Store の画面で切れないか。
- ほかのアプリと名前が重ならないか（App Store Connect で名前を入れた時に分かる）と、商標の照合。
- 年齢の区分の答えのうち【要確認】の 3 つ。
