-- 遊んだ端末を数える（2026-12-06 のユーザーの指定「ゲストも数える」。src/shared/visit.ts、worker/visit.ts、docs/online.md）。
-- 日本時間の日と端末ごとに 1 行。端末の ID は端末で作った乱数で、アカウント・名前・IP とは結び付けない。
-- 書き込みは 1 台につき 1 日に 1〜2 行（最初の 1 回と、段の分かった最初の 1 回）。400 日より古い行は消す。

CREATE TABLE device_days (
  day       INTEGER NOT NULL,            -- 日本時間の日の通し番号 floor((ms + 9h) / 1 日)
  device    TEXT    NOT NULL,            -- 端末で作った乱数の ID
  platform  TEXT    NOT NULL,            -- ios / web
  account   INTEGER NOT NULL DEFAULT 0,  -- ログイン中だった（1 / 0）
  stage     INTEGER,                     -- 島の段（島で遊んでいない時は NULL）
  delivered INTEGER,                     -- 島の届けた件数
  PRIMARY KEY (day, device)
) WITHOUT ROWID;
