# 配達アプリの説明役の見た目を作り直す（草案）

2026-12-01 草案。ゲームの中の配達アプリに出る説明役（サポートの係）の見た目を、外部の画像生成 AI の絵に替える。表情などの差分も合わせて作る。アイコンを外部 AI の絵に替えた（App Store の草案 7.1）ので、それに画風を揃える。

記号: 【要判断】= 決めてもらいたい点。【初期値】= 動かして調整してよい数値。【未確認】= 確かめていないこと。

前提として読んだもの: 配達の草案 38.3〜38.8（案内と NPC の言葉）、`src/ui/guide-mascot.ts`・`src/ui/coach.ts`・`src/ui/talk-view.ts`・`src/game.ts` の `updateGuide`、`docs/icon-brief.md`。

## 1. 今の説明役

![今の説明役](../../../artifacts/guide/current-mascot.png)

- 2026-11-27 に、3 つの案から A「緑のまる・配達帽」をユーザーが選んだ（配達の草案 38.6）。外部の素材を使わず SVG で描いた仮の物。名前は決まっていない。
- 出る所は、はじめの案内の吹き出しの左（`.coach-face`、48×50px）の 1 か所だけ。表情は 1 つ。
- 案内は 10 種（配達の草案 38.7）: ペース・注文・受け渡し・脚・体力・地区を開ける・分岐・リアキャリア・中古の軽自動車・開業。
- NPC の言葉の札（配達の草案 38.8）には、別の「箱の人形の顔」（SVG、40px）が出る。説明役とは別の物。

## 2. 何を作り直すか【要判断】

| # | 項目 | 選択肢 | 推奨 |
|---|---|---|---|
| G1 | 範囲 | a 説明役だけ / b 説明役と配達アプリの印（ゲームの中のスマホのアイコン） / c b に加え、NPC の言葉の札の顔も | **a**。NPC の顔は肌・髪・上着の色を組み合わせて数を出しており、絵にすると種類を作るのが大変。印は説明役が決まってから、その顔に合わせて描けばよい |
| G2 | 姿 | a 今の「緑のまる・配達帽」を残し、画風だけアイコンに揃える / b アイコンの配達員（赤い帽子と上着の人）を説明役にする / c 新しく作る | **a**。選んだ経緯があり、緑は配達アプリの色。赤い帽子でアイコンの配達員ともつながる。b は、遊ぶ人自身（配達員）と見分けにくい |
| G3 | 画風 | a アイコンと同じ、角の丸い柔らかい 3D（ローポリ寄り）/ b 平らな塗り（今の SVG に近い） | **a**。アイコン・オープニングと揃う |
| G4 | 体の範囲 | a 全身（今と同じ。まるい体に手足が付く）/ b 顔と胸から上だけ | **a**。まるい体なので全身でも 48px で顔が大きく見える。指さし・腕の動きで差分を作れる |
| G5 | 名前 | 今は決めない（App Store の草案 4.2 のゲームの名前と一緒に） | 絵には文字を入れないので、後から決めても困らない |

## 3. 似せてはいけない物

- 実在の配送会社のキャラクター・ロゴ・制服の色の組み合わせ（宅配の大手の動物の印、飛脚の印、出前の会社の色など）。
- 有名なゲームの緑・青のまるいキャラクター（上がとがった水滴の形のまる、ぷるぷるした半透明の体は避ける）。**まるい体は上も丸く、半透明にしない。帽子・手足・頬で別物と分かる形にする。**
- 生成の指示に、実在の作品・会社・作者の名前を入れない。

## 4. 差分（表情と姿勢）

どの差分も、同じ大きさ・同じ立ち位置（体の中心と足の高さが揃う）で作る。吹き出しで差分が替わった時に、絵が跳ねないようにするため。

| id | 表情・姿勢 | 使う所（今ある物） | 使う所（後で） |
|---|---|---|---|
| `normal` | にこっと前を見る。手は体の横 | 既定。どの案内にも使える | 読み込み中の 1 行（App Store の草案 3.x） |
| `point` | 片手を横に伸ばして指す。口を開けて話す | ペース・注文・地区を開ける・装備（リアキャリア・軽自動車）・経営 | 吹き出しの向きで左右を替える（左右反転で作る。絵は右を指す 1 枚） |
| `explain` | 片手を胸の前で立てて話す（人差し指を上） | 受け渡し・分岐 | 設定の説明 |
| `worry` | 眉が下がって汗 1 粒。両手を前に | 脚・体力が減った | 雨・雪で報酬や走りが変わる時、期限が近い時 |
| `happy` | 目を細めて笑う。両手を上げる | 開業できる・地区が開いた | 段が上がった、目当てを果たした |
| `surprise` | 目を丸く、口を「お」。手を口元に | （無し） | 新しい注文の種類・ほかの業者に丁目を取られた速報 |
| `think` | 目線を上に、手をあごに | （無し） | 読み込み中、経営の画面の初めての説明 |

- 今ある 10 種の案内は `normal`・`point`・`explain`・`worry`・`happy` の 5 つで足りる。`surprise`・`think` は後で使う分で、最初の作成で一緒に作るかは【要判断】（G6。推奨: 作る。画風を後で揃え直すのが難しいため）。
- 口の動き（話している間の口パク）・まばたきは作らない。動きは CSS で少し揺らす程度にする【初期値】。

## 5. 外部 AI に作ってもらう物

### 5.1 手順

1. **基準の絵（設定画）を 1 枚作る**: 正面の `normal`。これをユーザーが選ぶ。
2. **基準の絵を参照に渡して、差分を 1 枚ずつ作る**: 同じキャラクターであることを優先し、表情・腕だけを変えるよう頼む。画像の編集（元の絵を渡して一部を変える）ができるサービスなら、それを使う。
3. 色・帽子の形・体の比率がずれた物は作り直す。並べて見て決める（こちらで並べる頁を作れる）。

### 5.2 絵の条件

- 1 枚に 1 体。1024×1024 の正方形。体は画面の真ん中、足の下端を下から 8% の高さに揃え、帽子の上まで画面の 85% 以内に収める。
- **背景は透明**（PNG の透明）。透明にできないサービスなら、**単色のマゼンタ（#FF00FF）**の背景にする。体が緑なので、緑の背景（グリーンバック）は使わない。こちらで背景を抜く。
- 影は落とさない（床の影・背景の光なし）。輪郭の白い縁取りも付けない（吹き出しの色に置くため）。
- 文字・記号・数字を入れない（汗の粒・ほっぺは可）。
- 48px に縮めても、目・帽子・手の向きが分かる太い形にする。細い線・小物（鞄・ペン・スマホ）は持たせない。

### 5.3 キャラクターの決まり（G2 が a の時）

- 体: まるい（上も下も丸い、少し横に広い卵形）。不透明な、つやの少ない緑（目安 #2fbf71）。お腹は明るい緑の楕円。
- 帽子: 赤い配達のキャップ（目安 #e8553f）、つばを右前に。帽子の正面に白い丸の印 1 つ（文字・ロゴは入れない）。
- 顔: 大きな黒い目に白い光 2 つ、桃色のほっぺ、小さな口。
- 手足: 短い丸い手 2 本、丸い足 2 つ。指は描き分けない（指さしだけ、1 本出してよい）。
- 画風: アプリのアイコンと同じ、角の丸い柔らかい 3D・明るい日中の光。

### 5.4 渡す文の例（英語）

基準の絵:

> A cute mascot character for a mobile game, full body, front view, centered, on a fully transparent background (if transparency is not possible, a flat solid magenta #FF00FF background). A round, slightly wide egg-shaped body, opaque matte green (#2fbf71) with a lighter green oval belly, short round arms and two round feet. Large glossy black eyes with white highlights, pink cheeks, small smile. Wears a red delivery cap (#e8553f) with the brim turned to the front-right and a plain white round badge on the front, no text, no logo. Soft stylized 3D look with rounded low-poly edges, bright daylight, same style as a cheerful casual game icon. No shadow on the ground, no outline, no text, no props. Bold simple shapes readable at 48 pixels. Not a slime, not translucent, not teardrop-shaped.

差分（基準の絵を添えて）:

> Same character as the reference image, identical colors, proportions, cap and size, same position and scale in the frame, transparent background. Change only the pose and expression: (例: raising one arm straight out to the right and pointing with one finger, mouth open as if talking / eyebrows lowered with one drop of sweat, both hands in front, worried / eyes closed in a big smile, both arms raised, happy / eyes wide, mouth round "oh", one hand near the mouth, surprised / looking up, one hand on the chin, thinking / one hand raised in front of the chest with the index finger up, explaining).

### 5.5 置き場所

絵ができたら、`assets-source/guide/` に `normal.png`・`point.png` のような名前で置いてもらう（名前は 4 章の id）。どのサービスで作ったか、その規約で App Store に使えるかを `assets-source/guide/README.md` に書く。

## 6. ゲームへの組み込み（絵が届いた後）

| 段 | 中身 |
|---|---|
| 書き出し | `scripts/guide-render.mjs`（新規）: 背景を抜き（マゼンタの時）、余白を揃えて 192×200px【初期値】の webp に縮め、`public/assets/guide/<id>.webp` に書き出す。48px 表示の 4 倍 |
| 説明役 | `src/ui/guide-mascot.ts`: SVG の文字列から、差分の id を受けて `<img>` を返す形へ。読み込み前・読めなかった時は今の SVG を出す（記録として残す） |
| 案内 | `src/game.ts` の案内の表に `face`（差分の id）を足す（4 章の表のとおり）。`src/ui/coach.ts` が吹き出しを出す時にその絵を使う。`point` は吹き出しが光らせる所の右にある時、左右反転 |
| 先読み | 最初の案内の前に 5 枚を読んでおく（合わせて 60KB 前後の見込み【未確認】） |
| 確かめ | 縦 402×680・横 874×342 で、案内 5 種の吹き出しを撮る（`scripts/ux40-check.mjs` を元に）。差分が替わっても絵が跳ねないこと、48px で表情が分かること、画面の誤り 0 |
| 記録 | 配達の草案 38 章、App Store の草案 7.x の素材の表（外部の素材として、生成サービスと規約）、`docs/status.md` |

実機で見た時の大きさ・はっきりさは確かめられない【未確認】（iOS の包装の後）。

## 7. 【要判断】のまとめ

- G1 範囲（推奨 a 説明役だけ）
- G2 姿（推奨 a 緑のまる・配達帽を残す）
- G3 画風（推奨 a アイコンと同じ 3D）
- G4 体の範囲（推奨 a 全身）
- G6 `surprise`・`think` も最初に作るか（推奨 作る）

## 8. 決定（2026-12-01、ユーザー）

G1〜G4・G6 はどれも推奨どおり。範囲は説明役だけ、姿は緑のまる・赤い配達帽を残す、画風はアイコンと同じ柔らかい 3D、全身、差分は 7 種（`normal`・`point`・`explain`・`worry`・`happy`・`surprise`・`think`）を最初にまとめて作る。G5（名前）は今は決めない。

次は、ユーザーが 5 章の手順で外部 AI に絵を作ってもらい、`assets-source/guide/` に置く。届いたら 6 章を進める。

## 9. 組み込んだ（2026-12-01）

ユーザーが外部の画像生成 AI で作った絵を 1 枚（7 体を並べた物、1312×1199、背景は透明）で受け取った。左上から `normal`・`point`・`explain`／`worry`・`happy`・`surprise`／`think` の順。色は 5.3 の目安より淡い（くすんだ若草色の体・クリーム色のお腹）が、アイコンの柔らかい画風と合うのでそのまま使う。

| 段 | ファイル | 中身 |
|---|---|---|
| 元の絵 | `assets-source/guide/sheet-source.webp`・`README.md` | 受け取った物そのまま |
| 書き出し | `scripts/guide-render.mjs` | 透明の所で 7 体を分け（alpha 16 以下は背景。薄い残りを落とす）、行・列の順に id を当てる。どれも同じ縮尺で、足の下端と帽子の中心（上から 20% までの x の平均）を揃えて 402px の正方形に置き、200px の webp（透明あり、1 枚 9KB 前後）にする。並べた確かめの絵は `artifacts/guide/sheet-check.png`（200px と 48px、明るい地と暗い地） |
| 説明役 | `src/ui/guide-mascot.ts` | 差分の id、案内ごとの差分の表（`pace`・`order`・`area`・`carrier`・`car` は `point`、`handoff`・`branch` は `explain`、`legs`・`energy` は `worry`、`open` は `happy`）、先読み、`<img>`。読めなかった時は前の SVG |
| 案内 | `src/ui/coach.ts`・`src/ui/game.css` | 吹き出しの顔をその案内の差分にする。顔の枠を 48×50 から 52×52 に。`point` は、光らせる所の中心が吹き出しの中心より左なら左右を返す。`src/game.ts` は触っていない |

- 確かめた: `OUT=artifacts/guide/ux40 node scripts/ux40-check.mjs`（縦 402×680・横 874×342）。ペース（縦）と注文（横）の吹き出しに指さしの絵が出て、吹き出しも光らせる所も画面の内、重ならない、画面の誤り 0。48px でも目・帽子・指の向きは分かる。
- 確かめていないこと: 左右を返した指さし（撮った 2 つはどちらも右向きのまま）。`explain`・`worry`・`happy` が実際の吹き出しに出た所（縦の受け渡し以降の撮影は、点検の台本の「届けた」の札に隠れていた。差分の絵そのものは `sheet-check.png` で見た）。iPhone の実機。
- 生成サービスの名前と、その規約で App Store に使えることの確認は、まだ記録していない。
