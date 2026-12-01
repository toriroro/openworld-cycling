// ラジオの声の抑揚を付ける（VOICEVOX の audio_query を手で整える）。radio-voice-build.mjs と radio-voice-samples.mjs が使う。
// VOICEVOX の初期の読みは平らなので、次を足す（声の草案 13.11）:
// - 抑揚の大きさ（intonationScale）を上げる
// - 文ごとの下がり（話し始めを高く、文の終わりへ向けて少しずつ下げる。人が話す時の自然な下がり）
// - 「！」の文は少し高く、「……」で始まる文は少し低く
// - 読点・句点の間（ま）を、落ち着いた人は少し長く・元気な人は短く
// pitch は VOICEVOX の値（対数の高さ。0.1 で約 10%）。0 は無声の音なので触らない。

/**
 * @param {any} q audio_query の結果（書き換えて返す）
 * @param {string} text 読ませた文（区切りの「。！？」を見る）
 * @param {{ intonation?: number, fall?: number, lift?: number, pause?: number }} o
 *   intonation: 抑揚の大きさ。fall: 文の頭と終わりの高さの差（既定 0.12）。lift: 「！」の文を上げる量（既定 0.05）。pause: 間の長さの倍率
 */
export function shape(q, text, o = {}) {
  const fall = o.fall ?? 0.12;
  const lift = o.lift ?? 0.05;
  if (o.intonation !== undefined) q.intonationScale = o.intonation;
  if (o.pause !== undefined) q.pauseLengthScale = o.pause;
  // 句読点のまとまり（VOICEVOX は句読点ごとに間を入れる）。文の終わりは「。！？」を含むまとまり
  const marks = (text.match(/[、。！？!?，,]+/g) ?? []).map((m) => /[。！？!?]/.test(m));
  const sentences = [];
  let cur = [];
  let mi = 0;
  for (const a of q.accent_phrases) {
    cur.push(a);
    if (a.pause_mora) {
      if (marks[mi++]) {
        sentences.push(cur);
        cur = [];
      }
    }
  }
  if (cur.length) sentences.push(cur);
  const texts = text.split(/(?<=[。！？!?])/).filter((s) => s.trim());
  sentences.forEach((phrases, si) => {
    const s = texts[si] ?? "";
    const tone = (/[！!]/.test(s) ? lift : 0) + (/^\s*…/.test(s) ? -0.04 : 0);
    const n = phrases.length;
    phrases.forEach((a, k) => {
      // 文の頭の句ほど高く、終わりへ向けて下げる（真ん中が 0）
      const d = n > 1 ? fall * (0.5 - k / (n - 1)) : 0;
      for (const m of a.moras) if (m.pitch > 0) m.pitch += d + tone;
    });
  });
  return q;
}
