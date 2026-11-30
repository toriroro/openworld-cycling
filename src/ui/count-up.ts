// お金の数が増えていく見せ方（App Store の草案 3.3.2「受け取った・届けた: お金の数が増えていく見せ方」）。
// 数を from から to へ、はじめ速く終わりゆっくり（ease-out）で進める。動きを減らす設定の時は、すぐ to にする。

/** t（0〜1）の時に見せる数（整数）。はじめ速く、終わりゆっくり */
export function countValue(from: number, to: number, t: number): number {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3;
  return Math.round(from + (to - from) * k);
}

/** 数が大きいほど少し長く数える（0.5〜1.2 秒） */
export function countDuration(diff: number): number {
  const d = Math.abs(diff);
  return d <= 0 ? 0 : Math.min(1200, 500 + 120 * Math.log10(1 + d));
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * el の文字を、fmt(数) で from から to へ数えて変える。delay (ms) 待ってから始める。
 * 終わった時に resolve する。途中で el の中身がほかに替わった時（同じ el で次を数え始めた時）は止める
 */
export function countUp(el: HTMLElement, from: number, to: number, fmt: (n: number) => string, delay = 0): Promise<void> {
  const token = String(Math.random());
  el.dataset.count = token;
  el.textContent = fmt(from);
  const ms = countDuration(to - from);
  if (ms === 0 || reduced()) {
    el.textContent = fmt(to);
    return Promise.resolve();
  }
  el.classList.add("counting");
  return new Promise((resolve) => {
    const t0 = performance.now() + delay;
    const step = (now: number) => {
      if (el.dataset.count !== token) return resolve();
      const t = (now - t0) / ms;
      el.textContent = fmt(countValue(from, to, t));
      if (t < 1) requestAnimationFrame(step);
      else {
        el.classList.remove("counting");
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}

export const yen = (n: number) => `${n.toLocaleString("ja-JP")} 円`;
