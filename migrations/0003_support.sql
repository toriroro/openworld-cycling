-- 問い合わせ（App Store の草案 7.8）。/legal/contact の頁から送る。ログインは要らない。
-- 読むのは運営者だけ（npm run support:list）。1 年より古い物は、新しい問い合わせを受けた時に消す。
CREATE TABLE support_messages (
  id         INTEGER PRIMARY KEY,
  created_at INTEGER NOT NULL,
  kind       TEXT    NOT NULL,           -- bug / question / other
  body       TEXT    NOT NULL,           -- 内容（2000 文字まで）
  reply_to   TEXT,                       -- 返信先のメールアドレス（任意）
  app_info   TEXT,                       -- アプリの版・端末（任意、200 文字まで）
  user_agent TEXT                        -- 送った時のブラウザの識別文字列（先頭 120 文字）
);
CREATE INDEX support_messages_created ON support_messages(created_at);
