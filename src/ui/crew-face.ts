// 配達員の顔の絵（2026-12-04 のユーザーの指定「配達員の顔が見れたら愛着が湧いて良さそう」）。
// 顔の作りは src/shared/crew-looks.ts が種と id から決め、ここは SVG に描くだけ（外部の素材は使わない）。

import { crewLooks, type CrewLooks } from "../shared/crew-looks.ts";

const INK = "#2a2320";

function hairBack(l: CrewLooks): string {
  const c = l.hairColor;
  if (l.hair === "long") return `<path d="M15 30Q14 11 32 11Q50 11 49 30L50 52Q41 56 32 56Q23 56 14 52Z" fill="${c}"/>`;
  if (l.hair === "bob") return `<path d="M15 30Q14 11 32 11Q50 11 49 30L49 43Q32 47 15 43Z" fill="${c}"/>`;
  if (l.hair === "bun") return `<circle cx="32" cy="10" r="6.5" fill="${c}"/>`;
  return "";
}

function hairFront(l: CrewLooks, shirt: string): string {
  const c = l.hairColor;
  switch (l.hair) {
    case "short":
      return `<path d="M17 30Q16 13 32 13Q48 13 47 30Q45 21 32 20Q20 20 17 30Z" fill="${c}"/>`;
    case "side":
      return `<path d="M17 31Q15 12 33 12Q49 12 47 29Q41 17 25 23Q19 26 17 31Z" fill="${c}"/>`;
    case "crop":
      return `<path d="M18 27Q18 14 32 14Q46 14 46 27Q41 19 32 19Q23 19 18 27Z" fill="${c}"/>`;
    case "buzz":
      return `<path d="M18 26Q18 15 32 15Q46 15 46 26Q40 20 32 20Q24 20 18 26Z" fill="${c}" opacity="0.75"/>`;
    case "long":
    case "bob":
      return `<path d="M17 29Q17 13 32 13Q47 13 47 29L46 24Q39 21 32 21Q25 21 18 24Z" fill="${c}"/>`;
    case "bun":
      return `<path d="M17 29Q17 14 32 14Q47 14 47 29Q42 20 32 20Q22 20 17 29Z" fill="${c}"/>`;
    case "cap":
      return `<path d="M16 27Q16 11 32 11Q48 11 48 27Z" fill="${shirt}"/><path d="M14 27Q32 23 50 27Q50 30 32 29Q14 30 14 27Z" fill="${shirt}" stroke="rgba(0,0,0,0.25)" stroke-width="0.8"/><circle cx="32" cy="12" r="1.4" fill="rgba(255,255,255,0.7)"/>`;
  }
}

function eyes(l: CrewLooks): string {
  const at = [26, 38];
  switch (l.eyes) {
    case "dot":
      return at.map((x) => `<circle cx="${x}" cy="31" r="1.9" fill="${INK}"/>`).join("");
    case "smile":
      return at.map((x) => `<path d="M${x - 2.4} 32Q${x} 29 ${x + 2.4} 32" stroke="${INK}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`).join("");
    case "round":
      return at.map((x) => `<circle cx="${x}" cy="31" r="2.7" fill="#fff"/><circle cx="${x}" cy="31.3" r="1.6" fill="${INK}"/>`).join("");
    case "sleepy":
      return at.map((x) => `<path d="M${x - 2.4} 31.5Q${x} 33 ${x + 2.4} 31.5" stroke="${INK}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`).join("");
  }
}

function mouth(l: CrewLooks): string {
  switch (l.mouth) {
    case "smile":
      return `<path d="M28.5 37.5Q32 40.5 35.5 37.5" stroke="${INK}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
    case "grin":
      return `<path d="M27.5 36.8Q32 42.5 36.5 36.8Z" fill="#8a3434"/><path d="M28.4 37.2L35.6 37.2" stroke="#fff" stroke-width="1"/>`;
    case "flat":
      return `<path d="M29.5 38.2L34.5 38.2" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`;
    case "open":
      return `<ellipse cx="32" cy="38.6" rx="2.1" ry="1.9" fill="#8a3434"/>`;
  }
}

/** 顔の SVG（文字列。丸く切るのは CSS の .crew-face）。shirt を渡すと服と帽子をその色にする（業者の色） */
export function crewFaceSvg(seed: number, id: string, shirt?: string): string {
  const l = crewLooks(seed, id);
  const wear = shirt ?? l.shirt;
  const skin = l.skin;
  const brows = [26, 38].map((x) => `<path d="M${x - 2.6} 26.6L${x + 2.6} 26.2" stroke="${l.hairColor}" stroke-width="1.4" stroke-linecap="round" opacity="0.85"/>`).join("");
  return [
    `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`,
    `<rect width="64" height="64" fill="${l.bg}"/>`,
    hairBack(l),
    `<path d="M6 66Q7 47 32 46Q57 47 58 66Z" fill="${wear}"/>`,
    `<path d="M27 41L37 41L36 48Q32 50 28 48Z" fill="${skin}"/>`,
    `<path d="M26 46Q32 52 38 46" stroke="rgba(255,255,255,0.55)" stroke-width="1.6" fill="none"/>`,
    `<circle cx="17.6" cy="32" r="2.6" fill="${skin}"/><circle cx="46.4" cy="32" r="2.6" fill="${skin}"/>`,
    `<ellipse cx="32" cy="30.5" rx="14.5" ry="15.5" fill="${skin}"/>`,
    l.beard ? `<path d="M19.5 33Q20.5 46.5 32 46.5Q43.5 46.5 44.5 33Q41 41.5 32 41.5Q23 41.5 19.5 33Z" fill="${l.hairColor}" opacity="0.9"/>` : "",
    hairFront(l, wear),
    brows,
    eyes(l),
    l.blush ? `<ellipse cx="22.5" cy="35.5" rx="2.6" ry="1.5" fill="#f08a8a" opacity="0.45"/><ellipse cx="41.5" cy="35.5" rx="2.6" ry="1.5" fill="#f08a8a" opacity="0.45"/>` : "",
    l.glasses ? `<g stroke="${INK}" stroke-width="1.2" fill="rgba(255,255,255,0.15)"><circle cx="26" cy="31" r="4.2"/><circle cx="38" cy="31" r="4.2"/><path d="M30.2 31L33.8 31" fill="none"/></g>` : "",
    mouth(l),
    `</svg>`,
  ].join("");
}

/** 地図に描く顔の画像（種・id・服の色ごとに覚える。読み終わるまでは complete が false） */
const images = new Map<string, HTMLImageElement>();
export function crewFaceImage(seed: number, id: string, shirt?: string): HTMLImageElement {
  const key = `${seed}|${id}|${shirt ?? ""}`;
  let img = images.get(key);
  if (!img) {
    if (images.size > 120) images.clear();
    img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(crewFaceSvg(seed, id, shirt))}`;
    images.set(key, img);
  }
  return img;
}

/** 地図に配達員を描く: 業者の色の縁の丸に顔（画像が読めていなければ色の丸）。r は半径の画面の px */
export function drawCrewMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, img: HTMLImageElement, color: string, ring = 2) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r + ring, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (img.complete && img.naturalWidth > 0) {
    ctx.clip();
    ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = "#e5e7eb";
    ctx.fill();
  }
  ctx.restore();
}
