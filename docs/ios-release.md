# iOS アプリ（TestFlight・App Store）の手順

ウェブ版とアプリは同じソースから作る。アプリの作り方は 3 つある（Actions の `site` で選ぶ）:

| 形 | 中身 | 使う所 |
|---|---|---|
| **サイトを読む形・本番**（`prod`） | 画面と処理も素材も、毎回本番のサイト（`delivery-rivals`）から読む。アプリに入れるのは、つながらない時の頁（`offline.html`）と殻だけ（約 2MiB） | **App Store に出す版**（2026-12-04 のユーザーの決定「いちど、この殻のアプリで審査に出してみたい。審査で却下されたら直せばよい」「直してから出す」） |
| **サイトを読む形・試し用**（`dev`） | 同じ形で、試し用のサイト（`delivery-rivals-dev`）を読む | TestFlight の内部テスト。直しはまずここで試す |
| 全部入れる形（`bundle`） | 画面と処理・建物や人の型・音・島のデータ・出典の頁を入れる（約 38MiB）。公開サイトから読むのはラジオと API だけ。電波が無くても遊べる | 2026-12-03 の決定（「変わらないものはアプリに残して審査に出す」。[1.0 の素材](app-store-1.0.md) 1 章）で作った。サイトを読む形が審査で断られた時の戻り先 |

前の形「薄い殻」（画面と処理だけを入れ、素材は公開サイトから読む）は `APP_THIN=1` で作れる。

```
src/ ──(npm run build)───────────▶ dist/ ──(npm run deploy)──▶ https://delivery-rivals.kaerukun-dev.workers.dev（ウェブ版・素材・API）
     └─(npm run build:app)──▶ dist-app/ ──(cap sync ios)──▶ ios/App ──(GitHub Actions・macOS)──▶ TestFlight ──▶ App Store
                                  │                                                                 │
                                  └── 素材は res()（src/res.ts）で公開サイトから読む ◀──────────────┘
```

Mac は要らない。iOS のビルド・署名・アップロードは GitHub Actions の macOS（クラウド）で行う（keirin-3D と同じ形）。

## 構成

| 場所 | 内容 |
|---|---|
| `capacitor.config.ts` | アプリ名 デリバリーライバルズ、バンドル ID `dev.kaerukun.deliveryrivals`（ID に `-` は使えないので続けて書く）、`webDir: dist-app`。`APP_REMOTE=1` で `server.url`（`APP_SITE`）と `server.errorPath: offline.html` |
| `scripts/app-offline.html` | サイトを読む形で、サイトが読めない時（電波が無い・サーバーが落ちた）に出す頁。「サーバーにつながりません」と「読み込み直す」。電波が戻ると自分で読み直す。端末の言語が日本語でなければ英語 |
| `scripts/build-app.mjs` | アプリの一式のビルド。`APP_SHELL=1`・`VITE_RADIO_BASE`（ラジオの読み先）・`VITE_API_BASE`（API の先）を付けて `vite build` し、公開サイトの目録（`manifest.json`）にある素材を入れる（手元の `public/` にハッシュの同じ物があれば写し、無ければ公開サイトから取る。Actions では島のデータと音は git に無いので取る）。ラジオ・北海道のデータが混ざっていないかを確かめる。公開先は `APP_SITE` で変えられる |
| `src/res.ts` | 素材の URL を作る `res()`。ウェブ版は同じサイト、アプリは素材をアプリの中から、ラジオだけ公開サイトから |
| `scripts/app-bundle-check.mjs` | アプリの一式（`dist-app`）を手元で配り、ほかのホストへの要求を断って（電波なし）、起動から 1 件目を届けるまで（`artifacts/app-bundle/`） |
| `public/_headers` | `/assets/*`・`/data/*`・`/audio/*`・`/radio/*` に `Access-Control-Allow-Origin: *`（アプリの頁 `capacitor://localhost` から読むため） |
| `src/platform/index.ts` | アプリだけの処理: 保存を端末の領域（`@capacitor/preferences`）にも書く、振動を Taptic Engine（`@capacitor/haptics`）に |
| `ios/App/` | Xcode のプロジェクト（Swift Package Manager）。iOS 16.0 以上、iPhone だけ、横画面だけ、ステータスバーなし、日本語、暗号化の申告なし |
| `ios/App/App/PrivacyInfo.xcprivacy` | トラッキングなし。ユーザー ID とゲームの内容（任意のアカウント）、UserDefaults（理由 CA92.1） |
| `ios/App/App/AppDelegate.swift` | 音を `.ambient`＋`.mixWithOthers` に（ほかのアプリの音楽を止めない、消音スイッチで消える） |
| `ios/ExportOptions.plist`・`App.xcscheme` | TestFlight へ送る時の設定（keirin-3D から写した） |
| `.github/workflows/ios.yml` | クラウドの Mac でのビルドと TestFlight へのアップロード |
| `scripts/ios-version.mjs` | Xcode の版を package.json の `version` に合わせる |
| `scripts/asc-check.mjs` | App Store Connect の API キーを、値を出さずに確かめる |

`dist-app/` と `ios/App/App/public` は Git に入れない（Actions が毎回作る）。

## Windows でふだんすること

```powershell
npm run ios:sync
```

アプリの一式をビルドして iOS のプロジェクトに入れる（Actions も同じことをする）。素材は **今出ている公開サイト** の物を入れるので、アプリをビルドする前にデプロイしておく。

電波なしで遊べるかは、Windows のブラウザで確かめられる: `node scripts/build-app.mjs` → `dist-app` を 5192 で配る（`.claude/launch.json` の app-bundle）→ `node scripts/app-bundle-check.mjs`。
薄い殻（`APP_THIN=1`）の確かめは `scripts/app-shell-check.mjs`。

## 1 回目の前に（ユーザーの作業）

1. **新しい Worker を出す**。名前を `delivery-rivals` に変えたので、`npm run deploy` で新しい Worker ができる（古い `openworld-cycling` の Worker は消えずに残る。要らなければダッシュボードで消す）。
   - 新しい Worker には秘密の値が引き継がれない。アカウントの API を使うなら `npx wrangler secret put PASSWORD_PEPPER` で **前と同じ値** を入れる（違う値だと、前に作ったアカウントでログインできない）。
   - D1（`openworld-cycling`）は同じ物をつなぐ。
   - アプリは素材をここから読むので、**アプリより先に出す**。
2. [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list) → Identifiers → ＋ → App IDs で、バンドル ID `dev.kaerukun.deliveryrivals` を登録する（登録後は変えられない）。
3. [App Store Connect](https://appstoreconnect.apple.com/) → アプリ → ＋「新規 App」。プラットフォーム iOS、名前 デリバリーライバルズ（ほかのアプリと重なると断られる）、言語 日本語、上のバンドル ID、SKU は任意。
4. App Store Connect の API キー: keirin-3D で作ったチームキー（Admin）はチーム全体に効くので、同じ物を使ってよい。新しく作るなら ユーザとアクセス → 統合 → App Store Connect API → チームキー（アクセス Admin）。Issuer ID・キー ID を控え、`.p8` を落とす（1 回しか落とせない）。
5. GitHub のリポジトリ（`toriroro/openworld-cycling`）→ Settings → Secrets and variables → Actions に登録する。

   | 種類 | 名前 | 値 |
   |---|---|---|
   | Variables | `APPLE_TEAM_ID` | チーム ID（10 文字） |
   | Secrets | `ASC_KEY_ID` | キー ID |
   | Secrets | `ASC_ISSUER_ID` | Issuer ID（36 文字） |
   | Secrets | `ASC_PRIVATE_KEY` | `.p8` の中身（`-----BEGIN PRIVATE KEY-----` から最後の行まで） |

6. 今の変更をコミットして push する（`.github/workflows/ios.yml` が GitHub に無いと Actions に出ない）。
7. Actions → iOS → Run workflow。まず `check`（署名なしでコンパイルが通るか）、通ったら `testflight`。
   初回は 2026-12-03、v0.1.0 / Build 1.1 で成功（`check` を挟まず `testflight` を直接流し、5 分 21 秒）。バンドル ID・アプリの記録・Variables はこの日に済ませ、API キーは keirin-3D と同じチームキー（キー ID 84R473G46F）を使う。
8. 十数分後、App Store Connect の TestFlight にビルドが出る。iPhone の TestFlight アプリで、自分を内部テスターに足して入れる。

版は package.json の `version`（今は 1.0.0。2026-12-04 に審査に向けて上げた）、ビルド番号は Actions の実行番号が入る。
非公開リポジトリでは macOS の時間が 10 倍で数えられる（無料枠で月 200 分ほど、1 回 10 分ほど）。

## サイトを読む形（本番・試し用）

2026-12-03 に試し用として作った（経営までの導線を作る間は、テストプレイと直しを何度も繰り返すので、ビルドし直さずに直しを届けたい）。
2026-12-04 のユーザーの決定で、App Store に出す版もこの形にした（「いちど、この殻のアプリで審査に出してみたい。審査で却下されたら直せばよいかと。出来れば今の形は開発の文脈でも都合が良い」「直してから出す」）。

- Actions → iOS → Run workflow で `testflight` と読み先（`site`）を選ぶ。`prod` は本番、`dev` は試し用のサイトを読む。`capacitor.config.ts` の `server.url` に読み先が入り、アプリは画面と処理（JS・CSS）も素材も毎回そこから読む。
- 読み先は 2 つの Worker（`wrangler.jsonc`）:

  | 読み先 | URL | 出し方 | 読むアプリ |
  |---|---|---|---|
  | 本番 | https://delivery-rivals.kaerukun-dev.workers.dev | `npm run deploy` | App Store の版（とウェブ版） |
  | 試し用 | https://delivery-rivals-dev.kaerukun-dev.workers.dev | `npm run deploy:dev` | TestFlight の試し用（`site: dev`） |

  どちらも、きれいな作業ツリーから出す（北海道のデータを入れない）。D1 は同じ物（同じアカウント・セーブで試せる）。一緒に走る部屋（Durable Object）は Worker ごとに別。
- **直しの流れ**: `npm run deploy:dev` → 試し用のアプリで確かめる → `npm run deploy` で本番へ。審査に通った後は、本番へのデプロイが審査なしで App Store のアプリの全員に届く。壊れた版を本番へ出さない。
- iPhone ではアプリを完全に終えて（上へ払って）開き直すと新しい版になる。設定の「読み込み直す」でもよい。
- ビルドし直しが要るのは、殻（`ios/`・Capacitor のプラグイン・`capacitor.config.ts`・`scripts/app-offline.html`）を変えた時だけ。
- 保存: 頁のオリジンが `capacitor://localhost` から読み先のサイトに替わるので、頁の localStorage は空から始まる。保存は端末の領域（Preferences）にも書いてあり、頁に無ければそこから読む（`src/platform/index.ts`）ので、前のビルドの続きから遊べるはず（実機では確かめていない）。本番と試し用のアプリは同じバンドル ID なので、入れ替えると端末の領域の保存は引き継ぐが、頁の localStorage はオリジンごとに別になる。
- 電波が無い時・サイトが落ちている時は、アプリに入れた `offline.html`（`scripts/app-offline.html`）が出る（Capacitor の `server.errorPath`。起動の時の読み込みに失敗した時だけ。遊んでいる途中で電波が切れた時はゲームの側の扱い）。実機では確かめていない。
- 審査の指針で断られうる所: 4.2（サイトを包んだだけに見える）と 2.5.2（審査の後で中身が替わる）。2.5.2 は、WebKit の中で動く JavaScript を後から読むのはアプリの主な目的を変えない限り Apple の開発者の規約（3.3.1(B)）で認められている、と見ている。断られたら、理由を読んで直す。戻り先は全部入れる形（`site: bundle`）。

### 試し用の Worker を初めて出す時（ユーザーの作業）

1. きれいな作業ツリーで `npm run deploy:dev`（新しい Worker `delivery-rivals-dev` ができる）。
2. `npx wrangler secret put PASSWORD_PEPPER --env dev` で **本番と同じ値** を入れる（D1 が同じなので、違う値だと同じアカウントでログインできない）。
3. Actions → iOS で `testflight`・`site: dev` を流し、試し用のアプリを入れ直す（2026-12-04 に済み。Build 4.1 が試し用のサイトを読む。前の Build 3.1 は本番を読む）。

## ウェブとアプリを並べて出す時の決まり

- **殻とサイトの組み合わせ**。サイトを読む形では、画面と処理はサイトの物になるが、殻（Capacitor の版・プラグイン）は App Store の版のまま。殻に無いプラグインを呼ぶ直しは、殻を出し直してアプリが更新されてから本番へ出す。
- **素材は後方互換**。全部入れる形・薄い殻のアプリは公開サイトの今の素材を読むので、ファイルの名前・形を変える時は古い殻でも読めるようにする（消す・改名する時は、古い名前も残す）。
- **API も後方互換**（概要仕様 10 章）。
- 全部入れる形では、アプリの中の物（画面・計算・素材・島のデータ）を変えたら、アプリは更新（審査）が要る。サイトを読む形では本番へのデプロイで届く。
- ラジオ・設定とお知らせ・API はすぐ届く。ラジオの目録と声のファイルは後方互換にする（古いアプリも読む）。
- 設定とお知らせ（`/api/config`）はアプリにもすぐ届く。

## 実機（TestFlight）で確かめること

- [ ] 起動してホームが出る。島が読み込める（電波のある所で）
- [ ] 電波の無い所で起動した時に「サーバーにつながりません」が出て、電波が戻る・「読み込み直す」を押すとホームが出る（サイトを読む形）
- [ ] 横画面だけ・全画面。ノッチ・Dynamic Island・ホームバーにボタンや文字が隠れない
- [ ] タッチ: 漕ぐ・曲がる・札を選ぶ。ダブルタップやピンチで拡大しない
- [ ] 音: BGM・効果音・ラジオが鳴る。消音スイッチで消える。ほかのアプリの音楽を止めない
- [ ] 裏に回して戻る
- [ ] 保存: アプリを完全に終えて開き直しても続きから
- [ ] 振動
- [ ] 30 分ほど遊んで、発熱・電池・落ちないか
- [ ] 読み込みの量（初回に何 MB 取るか）と時間

## まだ無いもの

- 殻の入れ替え（同 1.3）。
- アプリの名前の商標の確認。
- App Store に出すための説明文・スクリーンショット・プライバシーの頁の URL（App Store の草案・出品の草案）。
