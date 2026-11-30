// 問い合わせの頁（App Store の草案 7.8）。POST /api/support へ送る。外部のスクリプトは使わない。
// アプリから開いた時は ?v=<版> で版を欄に入れておく。
// 英語の頁（/legal/en/contact。英語の名前の草案 7.6）も同じスクリプト。<html lang="en"> の時は知らせを英語で出す。
// サーバーの誤りの文は日本語なので、英語の時は誤りの種類（error）から英語の文を選ぶ。
(() => {
  const en = document.documentElement.lang === "en";
  const T = en
    ? {
        ver: "Ver.",
        tooShort: "Write at least 5 characters",
        sending: "Sending",
        sentNo: (n) => `Sent (reference number ${n})`,
        sent: "Sent",
        failed: (s) => `Couldn't send (${s})`,
        offline: "Couldn't send. Try again when you're online",
        errors: {
          rate_limited: "Too many messages. Wait about an hour and try again",
          bad_kind: "Choose a type",
          bad_body: "The message must be 5 to 2000 characters",
          bad_reply_to: "The reply email address isn't valid",
        },
      }
    : {
        ver: "版",
        tooShort: "内容は 5 文字以上で書いてください",
        sending: "送っています",
        sentNo: (n) => `送りました（受付番号 ${n}）`,
        sent: "送りました",
        failed: (s) => `送れませんでした（${s}）`,
        offline: "送れませんでした。通信できる所で、もう一度送ってください",
        errors: {},
      };
  const form = document.getElementById("contact");
  const body = document.getElementById("body");
  const count = document.getElementById("count");
  const send = document.getElementById("send");
  const result = document.getElementById("result");
  const info = document.getElementById("appInfo");
  const v = new URLSearchParams(location.search).get("v");
  if (v && /^[0-9A-Za-z.\-]{1,20}$/.test(v) && !info.value) info.value = `${T.ver} ${v}`;
  const show = (text, ok) => {
    result.textContent = text;
    result.className = `result ${ok ? "ok" : "ng"}`;
  };
  body.addEventListener("input", () => (count.textContent = String(body.value.length)));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (body.value.trim().length < 5) return show(T.tooShort, false);
    send.disabled = true;
    show(T.sending, true);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        body: JSON.stringify({
          kind: form.kind.value,
          body: body.value,
          appInfo: info.value,
          replyTo: form.replyTo.value,
          website: form.website.value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        form.reset();
        count.textContent = "0";
        show(data.no ? T.sentNo(data.no) : T.sent, true);
        setTimeout(() => (send.disabled = false), 10000);
      } else {
        show((en ? T.errors[data.error] : data.message) || T.failed(res.status), false);
        send.disabled = false;
      }
    } catch {
      show(T.offline, false);
      send.disabled = false;
    }
  });
})();
