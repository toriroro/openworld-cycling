// 問い合わせの頁（App Store の草案 7.8）。POST /api/support へ送る。外部のスクリプトは使わない。
// アプリから開いた時は ?v=<版> で版を欄に入れておく。
(() => {
  const form = document.getElementById("contact");
  const body = document.getElementById("body");
  const count = document.getElementById("count");
  const send = document.getElementById("send");
  const result = document.getElementById("result");
  const info = document.getElementById("appInfo");
  const v = new URLSearchParams(location.search).get("v");
  if (v && /^[0-9A-Za-z.\-]{1,20}$/.test(v) && !info.value) info.value = `版 ${v}`;
  const show = (text, ok) => {
    result.textContent = text;
    result.className = `result ${ok ? "ok" : "ng"}`;
  };
  body.addEventListener("input", () => (count.textContent = String(body.value.length)));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (body.value.trim().length < 5) return show("内容は 5 文字以上で書いてください", false);
    send.disabled = true;
    show("送っています", true);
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
        show(data.no ? `送りました（受付番号 ${data.no}）` : "送りました", true);
        setTimeout(() => (send.disabled = false), 10000);
      } else {
        show(data.message || `送れませんでした（${res.status}）`, false);
        send.disabled = false;
      }
    } catch {
      show("送れませんでした。通信できる所で、もう一度送ってください", false);
      send.disabled = false;
    }
  });
})();
