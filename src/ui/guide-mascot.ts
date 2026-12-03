// 説明役のキャラクター（配達アプリのサポートの係。配達の草案 38.4）。緑のまる・赤い配達帽。
// 2026-12-01 に、ユーザーが外部の画像生成 AI で作った絵（表情と姿勢の差分 7 つ）に替えた（説明役の草案）。
// 絵は scripts/guide-render.mjs が assets-source/guide/sheet-source.webp から public/assets/guide/<id>.webp に書き出す。
// 読めなかった時は、前の SVG（2026-11-27 に 3 案から選んだ A）を出す。

import { res } from "../res.ts";
/** 差分の id（説明役の草案 4 章） */
export type GuideFace = "normal" | "point" | "explain" | "worry" | "happy" | "surprise" | "think";

/** 案内ごとの差分（説明役の草案 4 章。案内の id は src/game.ts の updateGuide） */
const FACE_OF_STEP: Record<string, GuideFace> = {
  pace: "point",
  order: "point",
  handoff: "explain",
  legs: "worry",
  energy: "worry",
  area: "point",
  branch: "explain",
  carrier: "point",
  "carrier-shop": "happy",
  car: "point",
  open: "happy",
  join: "think",
};

export function guideFaceOf(stepId: string): GuideFace {
  return FACE_OF_STEP[stepId] ?? "normal";
}

const url = (face: GuideFace) => res(`assets/guide/${face}.webp`);

/** 案内で使う差分を先に読んでおく（最初の吹き出しで絵が遅れて出ないように） */
export function preloadGuideFaces() {
  for (const f of new Set(Object.values(FACE_OF_STEP))) {
    const img = new Image();
    img.src = url(f);
  }
}

/** 説明役の絵。`point` は右を指す絵なので、左を指す時は CSS の .flip で左右を返す */
export function guideFaceImg(face: GuideFace): HTMLImageElement {
  const img = document.createElement("img");
  img.className = "guide-face";
  img.src = url(face);
  img.alt = "";
  img.decoding = "async";
  img.draggable = false;
  img.addEventListener(
    "error",
    () => {
      const span = document.createElement("span");
      span.className = "guide-face";
      span.innerHTML = GUIDE_MASCOT_SVG;
      img.replaceWith(span);
    },
    { once: true },
  );
  return img;
}

/** 前の顔（SVG。絵が読めなかった時の代わり） */
export const GUIDE_MASCOT_SVG = `<svg viewBox="50 74 160 166" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<path d="M62 160C62 105 95 80 130 80C165 80 198 105 198 160C198 205 168 230 130 230C92 230 62 205 62 160Z" fill="#2fbf71"/>
<ellipse cx="130" cy="185" rx="42" ry="30" fill="#5fd896"/>
<path d="M78 112C88 78 172 78 182 112Z" fill="#e8553f"/>
<path d="M150 108C175 106 200 112 206 120C190 122 165 118 150 116Z" fill="#c63f2c"/>
<circle cx="130" cy="94" r="7" fill="#fff"/>
<ellipse cx="108" cy="148" rx="13" ry="16" fill="#fff"/><ellipse cx="152" cy="148" rx="13" ry="16" fill="#fff"/>
<circle cx="111" cy="151" r="8" fill="#1d2b25"/><circle cx="155" cy="151" r="8" fill="#1d2b25"/>
<circle cx="114" cy="147" r="3" fill="#fff"/><circle cx="158" cy="147" r="3" fill="#fff"/>
<ellipse cx="92" cy="172" rx="9" ry="5" fill="#ff8fa3" opacity=".8"/><ellipse cx="168" cy="172" rx="9" ry="5" fill="#ff8fa3" opacity=".8"/>
<path d="M122 172Q130 180 138 172" fill="none" stroke="#1d2b25" stroke-width="3" stroke-linecap="round"/>
<ellipse cx="64" cy="180" rx="10" ry="13" fill="#2fbf71"/><ellipse cx="196" cy="180" rx="10" ry="13" fill="#2fbf71"/>
<ellipse cx="108" cy="228" rx="14" ry="7" fill="#239a5a"/><ellipse cx="152" cy="228" rx="14" ry="7" fill="#239a5a"/>
</svg>`;
