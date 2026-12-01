# アイコンの作り直しのための資料（2026-12-01）

外部の画像生成 AI に渡すための、ゲームの簡素な説明と、いまのアイコンの記録。

## 1. ゲームの概要（簡素版）

- **名前**: 戦国デリバリー（英語の画面では Delivery 系の表記。名前は商標の照合前で、変わることがある）
- **一言**: 架空の島の町を自転車で走って注文を届け、稼いだお金で配達の業者を興し、ほかの業者と町の縄張り（丁目ごとのシェア）を取り合う、配達と経営のシミュレーション。
- **遊びの流れ**: アルバイトの自転車の配達 → 個人で稼ぐ → 営業所を開いて配達員を雇う → 丁目を取り合って地図を自分の色に染める → 長距離の便・島内の運輸。
- **「戦国」の意味**: 刀や武将は出てこない。宅配・出前・運送の業者が群雄割拠して、縄張りを争う様子のたとえ。
- **舞台**: 架空の「はまなす島」。北海道・東北のような雪の多い土地の町並み（碁盤の通り・海辺の町・森・工業地帯）。雨・雪の天候がある。
- **見た目**: 3D。人物は簡素な形。業者ごとに色（上着・箱・地図の色）が分かれている。
- **サブの遊び方**: サイクリング（島を自由に走る、名所のチェックポイント）。
- **出し方**: iPhone の App Store だけ。日本語と英語。海外でも通じるよう、アイコンに文字は入れない。

## 2. 前のアイコン（2026-11-30 版。2026-12-01 に替えた）

![前のアイコン](../assets-source/icon/app-icon-2026-11-30.svg)

- 絵: 色分けした縄張りの地図（橙・黄・赤・青）、箱の入った白い地図のピン、荷台に箱を積んで走る配達の自転車（白い人の形）。背景は青緑の色の移り変わり。
- 決めた経緯: 4 案（旗を背負った配達員・車紋・縄張りの地図・兜の箱）から地図の案を選び、ゲームらしさに自転車を足した。自転車の後ろの走る線は付けない（ユーザーの指定）。比べた案は `artifacts/icon/`。
- 気になる所（作り直しの材料）: 平面の図記号の寄せ集めで、地図アプリ・配送アプリのように見える。「ゲーム」「争う」感じが弱い。小さくすると自転車とピンが細かい。

## 3. 生成 AI に渡す条件

- 1024×1024 の正方形。角は丸めない（iOS が丸める）。透明の部分を持たせない（背景で塗りつぶす）。
- 文字・数字・ロゴを入れない。
- 実在の会社のロゴ・制服・色の組み合わせ（宅配の大手など）に似せない。
- 60px ほどに縮めても何の絵か分かる、大きな形 1〜2 個。
- 残したい要素の候補: 荷台に箱を積んだ自転車の配達員／縄張りの色分け（業者ごとの色）／雪の多い港町。
- 使う生成サービスの利用規約で、商用（App Store での販売・配布）に使えることを確かめる。

### 渡す文の例（英語）

> A mobile game app icon, 1024x1024, square, no text, no letters, no logos. A cheerful delivery rider on a bicycle with a big cardboard box on the rear rack, riding forward, bold and readable at small size. Behind the rider, a stylized top-down town map split into colored territories (orange, yellow, red, blue) like a board game of rival delivery companies competing for turf. Snowy northern harbor town feel. Clean stylized 3D / vector look, strong silhouette, high contrast, vivid but not neon. Full-bleed background, no rounded corners, no transparency.

## 4. 届いた絵をゲームへ展開する流れ

絵（PNG）をこのプロジェクトに置いてもらったら、次の順に進める。

1. 元の絵を `assets-source/icon/` に置き、出どころ（生成サービス・日付・指示文）を記録する。
2. 1024×1024・透明なしの `public/assets/icon/app-icon-1024.png` と、180px の `apple-touch-icon.png` を書き出す（`scripts/icon-render.mjs` を、SVG からではなく PNG から作れるように直す）。
3. いま SVG を直に読んでいる所を、新しい絵に差し替える:
   - ページの favicon（`index.html`、`public/legal/*.html` と `public/legal/en/*.html`）
   - オープニングの絵（`src/ui/opening.ts`）
   - サポート・問い合わせ・プライバシーの頁の頭の絵（`public/legal/` の各頁）
   - favicon 用に 32px・64px ほどの小さい PNG も作る（細部がつぶれる時は、小さい物だけ形を簡単にした版を用意する）。
4. 縦 402×680・横 874×342 で、オープニングと legal の頁を撮って確かめる（`scripts/opening-check.mjs`）。ホーム画面に並べた時の大きさ（60px 前後）の見え方も並べて比べる。
5. App Store の草案 7.1 のアイコンの段と `docs/status.md` を書き改める。

実機のホーム画面での見え方は、iOS の包装ができるまで確かめられない。

## 5. 結果（2026-12-01）

ユーザーが作った絵（`assets-source/icon/app-icon-source.webp`）に替えた。4 章の 1〜5 を済ませた。記録は App Store の草案 7.1。
