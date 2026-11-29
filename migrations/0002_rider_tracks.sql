-- 島でほかの人と走る: 影の記録（島でほかの人と走る草案 3.2）。アカウントごとに 1 行（上書き）。
-- 行の数はアカウントの数で頭打ちになる。古い行は読む時に時刻で除く。
-- 時刻は UNIX ミリ秒（INTEGER）。項目は ALTER TABLE ... ADD COLUMN（既定値つき）で足すだけにする。

CREATE TABLE rider_tracks (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  gen        INTEGER NOT NULL,          -- 島の変換の版（版が違うと道が合わない）
  data       TEXT    NOT NULL,          -- src/shared/rider-track.ts の TrackWire（JSON）
  ends_at    INTEGER NOT NULL,          -- 記録の終わりの時刻
  updated_at INTEGER NOT NULL           -- 送った時刻
);
CREATE INDEX rider_tracks_recent ON rider_tracks(gen, updated_at);
