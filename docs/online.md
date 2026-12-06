# アカウントとセーブの同期（D6a）

配達の草案 23 章の D6a。keirin-3D の `docs/online.md` の方式を写して直した。
ユーザー ID とパスワードだけの最小のアカウントで、ログインは任意。ゲストのままなら今までどおり端末の中だけで遊べる。

```
端末（src/online/）──HTTPS + Bearer トークン──▶ Worker（worker/）──▶ D1（migrations/）
                     （サイトのパスワードの門の外。Cookie は送らない）
```

- Durable Object は、島で一緒に走る部屋（`/api/together`）だけに使う（2026-12-03 のユーザーの指定。[島で一緒に走る草案](history/specs/2026-12-03-online-live-draft.md)）。ほかは Worker と D1。ほかのプロジェクトで Durable Object の込みの分を超えているので、部屋は静かな間は寝る形にした。
- API はサイトのパスワードの門の外に置いた（2026-11-29。[島でほかの人と走る草案](history/specs/2026-11-29-online-riding-draft.md) の R5 と 8 章。アプリから使うため）。門そのものは 2026-12-03 に撤廃した（ユーザーの指定）。
  - 守りはアカウントのトークン、試行の回数（下の「安全」）、同じ接続元からの要求の上限（60 秒に 120 回）。
  - CORS は iOS アプリのオリジン `capacitor://localhost` にだけ付ける（`worker/api.ts` の `APP_ORIGINS`）。アプリはビルドの時の `VITE_API_BASE` に公開サイトの URL を入れる。

| 場所 | 中身 |
|---|---|
| `worker/site.ts` | 入口。`/api/*` を `api.ts` へ回し、ほかは静的ファイルを渡す |
| `worker/api.ts` | `/api/*` の入口（CORS・接続元の上限・止めるスイッチ）と振り分け |
| `worker/account.ts` | 登録・ログイン・ログアウト・パスワードの変更・削除・セッション・試行の回数 |
| `worker/save.ts` | セーブの保存と読み込み（rev で食い違いを見つける） |
| `worker/crypto.ts` | ログイン鍵のハッシュ（HMAC＋ペッパー）とトークン |
| `worker/http.ts`・`worker/db.ts` | 応答と本文の読み取り、D1 の使う所だけの型 |
| `src/shared/online.ts` | 端末とサーバーで共通: ID・パスワードの決まり、ログイン鍵、API の形、セーブ一式の形 |
| `src/online/api.ts` | API の呼び出し（ここからだけ呼ぶ。接続先は `platform.apiBase`） |
| `src/online/account.ts` | ログインの状態とセーブの同期 |
| `src/ui/account-panel.ts` | アカウントの画面（起動画面とメニューの「アカウント」） |
| `migrations/0001_accounts.sql` | D1 の表 |
| `scripts/usage-stats.ts`・`scripts/usage/summary.ts` | 利用状況のまとめ `npm run stats`（読むだけ） |
| `worker/support.ts`・`migrations/0003_support.sql`・`public/legal/` | 問い合わせ `POST /api/support`（ログイン不要）とサポート・問い合わせ・プライバシーの頁（門の外。[App Store の草案](history/specs/2026-11-28-app-store-draft.md) 7.5・7.8） |
| `worker/riders.ts`・`migrations/0002_rider_tracks.sql` | 島でほかの人と走る（影）: 記録を置く `PUT /api/island/track`・読む `GET /api/island/riders`（[草案](history/specs/2026-11-29-online-riding-draft.md)） |
| `src/shared/rider-track.ts`・`src/online/riders.ts`・`src/render/remote-riders.ts` | 影の記録の形と検査、送る・読む・再生、描く |
| `src/shared/together.ts`・`worker/together.ts`・`worker/together-room.ts`・`src/online/together.ts`・`src/render/together-view.ts` | 島で一緒に走る（今走っているほかの人が見える。WebSocket と Durable Object の部屋。[草案](history/specs/2026-12-03-online-live-draft.md)） |
| `scripts/together-check.mjs` | 2 つの端末で、ほかの人が見えるか・ずれと送る数（`artifacts/online/together`） |
| `scripts/riders-check.mjs` | 2 つの端末で影が走るかの確認（`artifacts/online/riders`） |
| `scripts/riders-prod-check.ts` | 本番の API で 2 人が影の記録を送り合えるか（試しのアカウントを作って最後に消す） |
| `tests/online.test.ts`・`tests/d1-shim.ts` | 単体の検査（D1 は node:sqlite の写し） |
| `scripts/apitest.ts` | wrangler dev の D1 に流す API の検査 |
| `scripts/account-check.mjs` | 2 つの端末での画面の確認（`artifacts/online/d6a`） |
| `src/shared/save-sync.ts`・`tests/save-sync.test.ts` | 同期の判断（送る間合い、食い違った時にどちらが新しいか、中身の要点） |
| `scripts/save-sync-check.mjs` | 食い違いを選ぶ画面と再確認の確認（サーバーは Playwright で返す。横 874×342、`artifacts/save-sync`） |
| `scripts/save-echo-check.mjs` | 送った物が届いたのに返事を受け取れなかった時に、食い違いにしない確認（`artifacts/save-sync/echo.json`） |

## API

| メソッド・道 | 中身 |
|---|---|
| `POST /api/auth/register` `{loginId, loginKey}` | 登録 → `{token, account}`（201） |
| `POST /api/auth/login` `{loginId, loginKey}` | ログイン → `{token, account}` |
| `POST /api/auth/logout` | この端末のログインを終える |
| `GET /api/me` | ログイン中のアカウント |
| `POST /api/account/password` `{currentKey, nextKey}` | パスワードの変更（ほかの端末はログアウト、この端末には新しいトークン） |
| `POST /api/account/delete` `{loginKey}` | アカウントとセーブを消す |
| `GET /api/save?have=<rev>` | セーブ。手元の rev が最新なら本文を省く |
| `PUT /api/save` `{baseRev, data}` | セーブ。サーバーの rev が baseRev と違えば 409 と最新のセーブ |

`account` は `{loginId, regNo, createdAt}`。内部の番号は外に出さない。

## 安全

- **パスワード**: 端末で `PBKDF2-HMAC-SHA256(パスワード, "openworld-cycling/login-key/v1:" + 小文字の ID, 600,000 回)` の「ログイン鍵」を作り、それだけを送る。サーバーは `HMAC-SHA256(ペッパー, 乱数の salt ‖ ログイン鍵)` を `v2$salt$hash` で持つ。パスワードは端末の外に出ない。
  - ペッパーは Worker の秘密 `PASSWORD_PEPPER`（32 文字以上）。無い・短い時はログインの窓口を 503 で止める。**一度決めたら変えない**（変えると誰もログインできなくなる）。
- **決まり**: ID は 4〜16 文字の半角英数字と `_`。パスワードは 8〜64 文字の半角英数字・記号で、ID を含む物・よくある物は使えない（端末で確かめる）。メールを持たないので、忘れたら戻せない。
- **セッション**: 32 バイトの乱数のトークン。D1 には SHA-256 だけを持つ。`Authorization: Bearer` で送る。最後に使ってから 60 日で切れる。1 人 10 端末まで。パスワードの変更でほかの端末はログアウト。
- **試行の回数**（`rate_limits`）: 同じ ID への間違い 10 回／15 分、同じ接続元のログイン 30 回／15 分、登録 20 回／時（全体で 300 回／時）、本人の確認（変更・削除）の間違い 5 回／15 分。IP はハッシュにしてから使う。
- **ID の有無を悟らせない**: ログインの失敗は、無い ID でも同じ文言・同じ計算をする。
- **本文**: `application/json` だけ。大きさの上限は認証 2KB、セーブ 768KB（JSON の文字数）。セーブは形（版・世界の名前・中身が物であること）だけを確かめ、中身は読まない。端末は読み込む時に `parseSave` で確かめ直す。
- **割り切り**: 一人用の保存は端末で計算するので、書き換えは防げない。オンラインの世界（D6b）では所持金・経済をサーバーが持ち、この保存を持ち込まない（草案 23.5 の 54・55）。

## セーブの同期

- 同期するのは、世界ごとの一人用の保存（`save`・`save-hokkaido`）。トレーナーの走った記録の書き出し用の記録は送らない。
- ログインしている間、端末の保存の鍵の後ろに `@r<登録番号>` を付けて、ゲストの保存と分ける。
- 走っている間は 10 秒ごとに保存する（今までどおり）。送るのは書いてから 1.5 秒後、続けて遊んでいる間は 60 秒に 1 回まで、配達の件数か所持金が動いた後は 8 秒に 1 回まで（2026-12-06 に足した。ユーザーの指定「遊んでいる間はできるだけ同期」。走っているだけの間は、費用を抑えるため 60 秒のまま。同じ日のユーザーの指定。間合いは `src/shared/save-sync.ts` の `SYNC_TIMING`）。裏に回る時は、ゲームが最後の保存を書いてから 1 回送る（64KB までは keepalive。ゲームが保存しなかった時は 0.3 秒後に同期の側で送る。2026-12-06 に順番を直した。前は保存を書く前に古い中身を送ってから、もう一度送っていた）。送れない時は 15・30・60・120・300 秒と間を延ばして送り直し、つながったらすぐ送る。保存した時刻だけが違う保存は送らない。
- ほかの端末で進んでいないかは、起動の時と裏から戻った時に確かめる（`GET /api/save?have=<rev>`。同じなら本文は省かれる）。遊んでいる間に時々確かめるのは、要求が増えるのでしない（2026-12-06 のユーザーの指定。一度 90 秒ごとにしたのを外した）。
- サーバーの保存を手元に入れるのは、起動の時（ゲームが保存を読む前。8 秒で先へ進む）と、読み込み直す直前だけ。遊んでいる間に入れると、遊んでいる状態の保存で上書きしてしまうため。
  - 自分が送った物の見分け（2026-12-06。アプリを開くたびに食い違いの確認が出た。ユーザーの報告）: 裏に回る時に送った物がサーバーに届いても、返事を受け取る前に iPhone がアプリを止めると、手元の rev が古く「送っていない分がある」まま残り、次に開くと食い違いになっていた。送る前に、元にした rev と送る中身の指紋（`inflight`。同じ rev から送った物を新しい 4 つまで）を同期の記録に書く。サーバーの rev が元より 1 つ進んでいて中身の指紋が覚えた物と同じなら、自分の物として受け入れ（起動の時の確かめと、409 の返事のどちらでも）、手元がその後に変わっていれば残りを送る。確かめは `scripts/save-echo-check.mjs`（返事を切るサーバーを Playwright で返す。`artifacts/save-sync/echo.json`）。
  - 同期の記録の読み書きを 1 つずつにした（2026-12-06。遊んでいる間に食い違いの画面が何度も出た。この端末とサーバーで日時が同じ・中身もほぼ同じ。ユーザーの報告）: 保存の時（`noteLocalWrite`）と送った後（`doPush`）がそれぞれ記録を読んでから書いていて、送った後に進めた rev を、保存の時の古い記録で書き戻していた。次に送ると、自分の送った物がサーバーの「先に進んだ保存」に見えた。今は `withMeta` で読んでから書くまでを順に行い、確かめの返事が手元の rev より古ければ無視する。
  - この端末を正とする（2026-12-06 のユーザーの指定「基本サーバーが先行することはなく、端末のセーブを正として上書きしていく。サーバーが遅れている時に上書きするかをいちいち出さない」）: 食い違って見えても、サーバーの方が先に進んでいなければ（届けた件数が多くなく、走った距離が 100m より長くない。`serverAhead`）、確かめずにこの端末の保存でサーバーを上書きする（中身が同じなら rev を合わせるだけ）。起動の時も同じで、サーバーの方が進んでいない時は手元に入れない。確かめは `scripts/save-sync-check.mjs` の D。
  - ほかの端末で遊んでサーバーの方が先に進んでいる時だけ、遊んでいる間なら「ほかの端末で進んだ保存がある」（この端末は前の同期から変わっていない）か「食い違っている」（両方で進んだ）とアカウントの画面を出す。
  - 選ぶ画面（2026-12-06。[配達の草案](history/specs/2026-11-24-delivery-draft.md) 23.15）: この端末とサーバーの保存を横に並べ、新しい方（`pickNewer`）を先に・緑の縁と「新しい」の印で出す。それぞれ「最後に変わった」日時と、世界ごとの距離・所持金・届けた件数。「この端末の保存で上書き」「サーバーの保存で上書き」のどちらかを押すと、何が消えるかを出してもう一度確かめる（「戻る」と、0.8 秒たってから押せる「上書きする」）。
  - 新しさの比べ: この端末は同期の記録の `changedAt`（中身が変わった時だけ進む。食い違いを見つけた時点で止める）、サーバーは保存の中の `savedAt`。60 秒より近ければ届けた件数・走った距離の多い方。サーバーだけが進んだ時はサーバー。
- ログインした時、ゲストの保存があれば、移すか聞く（移したらゲストの方は消す）。アカウントの保存もあって中身が違えば、両方の要約（所持金・届けた件数・保存の時刻）を並べ、「このアカウントへ移す」（アカウントの保存を上書き）か「アカウントの保存で続ける」かを選ぶ（2026-12-04 に足した。前はアカウントの保存が空でも在れば聞かずに読み込み直し、ゲストで遊んだ分が見えなくなった。ユーザーの報告）。
- 同期する世界は `CLOUD_WORLDS`（`src/shared/online.ts`）。島（`island`）は 2026-12-04 に足した。それまで島の保存はサーバーへ届いていなかった（サーバーのセーブ一式は世界の無い `{"v":1,"worlds":{}}` のまま）。確かめは `scripts/account-island-check.mjs`（`artifacts/online/island-login`）。
- ログインの期限が切れたら、アカウントの保存のまま手元で遊べる。ログインし直すと送る。「ゲストで遊ぶ」でゲストの保存に戻る。

D1 の書き込み: 1 人が走っている間、1 分に 1 行ほど（届けた・お金が動いた後はその分早く送るので、配達 1 件ごとに 1 行ほど足される）。Workers Paid の込みの分（行の書き込みの数で数える）に対して小さい。

## 開発

```
npm run db:migrate:local        # ローカルの D1 に表を作る（.wrangler/ に置かれる）
node scripts/make-dev-vars.mjs  # .dev.vars に足りない秘密を乱数で足す（PASSWORD_PEPPER を含む）
npm run build                   # 画面の確認は dist を wrangler dev で配る
npx wrangler dev --port 8791    # .claude/launch.json の worker
npx tsx scripts/apitest.ts      # API の検査
node scripts/account-check.mjs  # 2 つの端末での画面の確認
```

Vite の開発サーバー（5180）には API が無い。ゲストのままなら今までどおり動く（ログインの画面は「サーバーにつながらない」になる）。

## 本番

本番の D1 `openworld-cycling`（APAC）は 2026-11-29 に作った。`PASSWORD_PEPPER` も置いた（写しは無い。Worker を消すとアカウントにログインできなくなる）。

- 公開: `npm run deploy`（`https://delivery-rivals.kaerukun-dev.workers.dev`）
- 表を足した時: `npm run db:migrate`（本番の D1 に当てる）
- 問い合わせを読む: `npm run support:list`（新しい 50 件）
- 利用状況を見る: `npm run stats`（2026-12-06 に足した。`scripts/usage-stats.ts`、まとめの計算は `scripts/usage/summary.ts`）。本番の D1 を読むだけで、何も書かない。出す物:
  - アカウントの総数、新しい登録（24 時間・7 日・30 日と日ごとの数。日本時間）、遊んだアカウント（セーブを送った時刻か、ログイン中の端末が来た時刻の新しい方）
  - 世界ごとのセーブの数
  - 島の進み具合: 段（`src/shared/unlock.ts`）ごとの人数、届けた件数の分布と中央・平均・最大、期限内の割合、所持金、走った距離、開いた地区、業者（出前アプリ）に所属、中古の軽自動車
  - 影を送った人の数、問い合わせの数
  - 引数: `-- --local`（手元の D1）、`-- --json`、`-- --days 30`（日ごとの登録の日数）
  - アカウントの ID・ログイン ID・セーブの中身は読み出さない（SQL の中で数と時刻にしてから受け取る）。D1 の読みは 1 回にアカウントの数ほどの行で、費用はほぼ無い。
  - **ゲストは数えない**（ゲストはサーバーに何も残さない）。統計にゲストは含めない（2026-12-06 のユーザーの決定。普及の段階なのでゲストで遊ぶ窓口は残す）。数にはユーザー自身の試しのアカウントも入る。
- 止める: `npx wrangler secret put ONLINE_STOP` に `riders`（影だけ）、`together`（一緒に走る部屋だけ）か `all`（`/api` すべて）。戻す: `npx wrangler secret delete ONLINE_STOP`
