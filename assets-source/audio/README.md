# ホームの BGM（App Store の草案 6.6）

| 項目 | 中身 |
|---|---|
| 曲 | 「Train」 作曲 MATSU |
| 出所 | OpenTracks（旧 DOVA-SYNDROME）のフリー BGM https://opentracks.com/bgm/detail/11485 |
| 取得 | 2026-12-03、ユーザーがダウンロードして `Train.mp3`（3:02、320kbps、7.3MB）をここに置いた |
| 規約 | https://opentracks.com/help/articles/license/ ・ https://opentracks.com/help/articles/terms/ ・ https://opentracks.com/help/articles/game_trpg/ （2026-12-02 に読んだ） |

## 規約の要点（2026-12-02）

- 有償・無償のスマホアプリ・ブラウザゲームで使える。料金・申請・報告は要らない。
- クレジットは任意（作曲者名とサイト名を推奨）。設定の「ライセンス」とサポートの頁に出している（`src/ui/license-panel.ts`、`public/legal/support.html`・`public/legal/en/support.html`）。
- ゲームに組み込む時は、遊ぶ人が音源を取り出して別の用途に使えないようにする。取り出せる場合は、利用規約に「音源ファイルを取り出して、ゲームとは別の用途で使うことを禁止」と書き、守らせる（上の頁に書いた）。
- 音源そのものを配る・素材として配るのは禁止。サイトの中身を複製して公開するのも禁止。

## git に入れない

リポジトリは GitHub で公開しているので、元の `Train.mp3` も変換した `public/audio/home.m4a` も git に入れない（`.gitignore`）。入れると、誰でもリポジトリから音源だけを落とせてしまう。

## 作り方

```powershell
ffmpeg -hide_banner -y -i assets-source/audio/Train.mp3 -map_metadata -1 -af "afade=t=out:st=180.2:d=2.5" -c:a aac -b:a 128k -movflags +faststart public/audio/home.m4a
```

- 終わりの 2.5 秒を小さくしていく（頭に戻る所で途切れて聞こえないように。規約でフェードは許されている）。AAC 128kbps、2.9MB。
- 鳴らすのは `src/audio/home-music.ts`（`audio/home.m4a`）。無い時は鳴らさず、オープニングに触れた時に前の短い主題を鳴らす。

## デプロイの時

デプロイは git のきれいな作業ツリーから作るので、`public/audio/home.m4a` は入らない。ビルドの前に、本体の `public/audio/home.m4a` を作業ツリーの同じ所へ写す（島のデータ `public/data/island/` と同じ扱い）。
