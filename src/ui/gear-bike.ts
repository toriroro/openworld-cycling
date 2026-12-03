// 装備の札の自転車の絵（2026-12-03 ユーザーの指定「自転車の絵を映してどこがどういう状態かを示す」。配達の草案 22.6 の 49 の続き）。
// 横から見た自転車を SVG で描き（外の素材は使わない）、タイヤ・チェーン・ブレーキを具合の色で塗り、横に名前と ％ を出す。
// リアキャリアは付いていれば実線、無ければ点線で形だけ描く。

import { L } from "../shared/i18n.ts";

export interface GearBikeState {
  /** 具合（1 = 整備したて、0 = いちばん傷んだ） */
  tire: number;
  chain: number;
  brake: number;
  /** リアキャリアが付いている */
  carrier: boolean;
}

/** 具合の色の境【初期値】: これ以上は緑、LOW 以上は黄、それより下は赤 */
export const CARE_OK = 0.6;
export const CARE_LOW = 0.3;
const GOOD = "#3fd68a";
const WARN = "#ffd84a";
const BAD = "#ff6a5a";
export const careColor = (v: number) => (v >= CARE_OK ? GOOD : v >= CARE_LOW ? WARN : BAD);

const pct = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** 名前と値の 2 行の札（x は真ん中） */
function label(x: number, y: number, name: string, value: string, color: string, part: string) {
  return `<g class="gear-bike-label" data-part="${part}"><text x="${x}" y="${y}" text-anchor="middle" class="gb-name">${esc(name)}</text><text x="${x}" y="${y + 17}" text-anchor="middle" class="gb-value" fill="${color}">${esc(value)}</text></g>`;
}

/** 札から部位へ引く線 */
const lead = (x1: number, y1: number, x2: number, y2: number, color: string) => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${color}" stroke-width="1.4" stroke-dasharray="3 2" fill="none" opacity="0.85"/><circle cx="${x2}" cy="${y2}" r="2.6" fill="${color}"/>`;

/** 横から見た自転車（左が後ろ）。viewBox 0 0 380 200 */
export function gearBikeSvg(s: GearBikeState): string {
  const tc = careColor(s.tire);
  const cc = careColor(s.chain);
  const bc = careColor(s.brake);
  const frame = "#c9d3de";
  const dark = "#59636f";
  // 後輪・前輪の軸、ペダルの軸、シートチューブの上、ヘッドの上下
  const R = { x: 110, y: 135 };
  const F = { x: 270, y: 135 };
  const B = { x: 182, y: 138 };
  const S = { x: 166, y: 78 };
  const Ht = { x: 248, y: 76 };
  const Hb = { x: 253, y: 90 };
  const wheel = (c: { x: number; y: number }) =>
    `<circle cx="${c.x}" cy="${c.y}" r="37" fill="none" stroke="${tc}" stroke-width="7"/>` +
    `<circle cx="${c.x}" cy="${c.y}" r="32" fill="none" stroke="${dark}" stroke-width="2"/>` +
    [0, 30, 60, 90, 120, 150].map((a) => `<path d="M${c.x} ${c.y} m${(31 * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(31 * Math.sin((a * Math.PI) / 180)).toFixed(1)} l${(-62 * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(-62 * Math.sin((a * Math.PI) / 180)).toFixed(1)}" stroke="${dark}" stroke-width="0.8"/>`).join("") +
    `<circle cx="${c.x}" cy="${c.y}" r="3.5" fill="${frame}"/>`;
  // リアキャリア: 後輪の上の台と、後ろの軸・シートステーへの脚
  const rackStyle = s.carrier ? `stroke="${frame}" stroke-width="3.2"` : `stroke="#8a95a3" stroke-width="2" stroke-dasharray="4 3" opacity="0.8"`;
  const rack = `<g class="gear-bike-rack" data-has="${s.carrier ? 1 : 0}" fill="none" ${rackStyle}><path d="M78 88 H150"/><path d="M84 88 L${R.x} ${R.y}"/><path d="M146 88 L152 98"/>${s.carrier ? `<path d="M82 84 H146" stroke-width="2"/>` : ""}</g>`;
  // ブレーキ: 後ろはシートステーの橋、前はフォークの肩。タイヤの上に被さる形
  const caliper = (x: number, y: number) => `<path d="M${x - 9} ${y + 8} Q${x} ${y - 6} ${x + 9} ${y + 8}" stroke="${bc}" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="3.2" fill="${bc}"/>`;
  return `<svg class="gear-bike-svg" viewBox="0 0 380 200" role="img" aria-label="${esc(L("自転車の具合", "Bike condition"))}" xmlns="http://www.w3.org/2000/svg">
${wheel(R)}${wheel(F)}
${rack}
<g stroke="${frame}" stroke-width="5" stroke-linecap="round" fill="none">
<path d="M${R.x} ${R.y} L${B.x} ${B.y}"/><path d="M${R.x} ${R.y} L${S.x} ${S.y}"/><path d="M${S.x} ${S.y} L${B.x} ${B.y}"/>
<path d="M${S.x} ${S.y} L${Ht.x} ${Ht.y}"/><path d="M${Hb.x} ${Hb.y} L${B.x} ${B.y}"/><path d="M${Ht.x} ${Ht.y} L${Hb.x} ${Hb.y}"/>
<path d="M${Hb.x} ${Hb.y} L${F.x} ${F.y}" stroke-width="4"/>
<path d="M${S.x} ${S.y} L${S.x - 4} ${S.y - 12}" stroke-width="3.5"/><path d="M${Ht.x} ${Ht.y} L${Ht.x - 3} ${Ht.y - 12} L${Ht.x + 14} ${Ht.y - 15}" stroke-width="3.5"/>
</g>
<path d="M${S.x - 18} ${S.y - 14} H${S.x + 10}" stroke="#1d232b" stroke-width="6" stroke-linecap="round"/>
<g class="gear-bike-chain" fill="none" stroke="${cc}" stroke-width="3">
<circle cx="${B.x}" cy="${B.y}" r="13"/><circle cx="${R.x}" cy="${R.y}" r="7"/>
<path d="M${B.x} ${B.y - 13} L${R.x} ${R.y - 7}"/><path d="M${B.x} ${B.y + 13} L${R.x} ${R.y + 7}"/>
</g>
<path d="M${B.x} ${B.y} L${B.x + 10} ${B.y + 20}" stroke="${frame}" stroke-width="3" stroke-linecap="round"/><path d="M${B.x + 4} ${B.y + 21} H${B.x + 17}" stroke="#1d232b" stroke-width="4" stroke-linecap="round"/>
<g class="gear-bike-brake">${caliper(146, 98)}${caliper(262, 96)}</g>
${lead(118, 52, 112, 86, s.carrier ? frame : "#8a95a3")}
${label(118, 26, L("リアキャリア", "Rear rack"), s.carrier ? L("付いている", "Fitted") : L("無し", "None"), s.carrier ? GOOD : "#aab4c0", "carrier")}
${lead(322, 58, 266, 95, bc)}
${label(338, 30, L("ブレーキ", "Brakes"), pct(s.brake), bc, "brake")}
${lead(340, 140, 307, 140, tc)}
${label(348, 158, L("タイヤの空気", "Tire air"), pct(s.tire), tc, "tire")}
${lead(200, 176, 188, 152, cc)}
${label(214, 184, L("チェーン", "Chain"), pct(s.chain), cc, "chain")}
</svg>`;
}

/** 車の装備の絵の中身（2026-12-04 ユーザーの指定「車に乗り始めても、装備が自転車のまま」） */
export interface GearCarState {
  kind: "kei" | "van" | "truck";
  /** 塗装の色 */
  color: string;
  /** 燃料の割合（0〜1）と、残りの量 (L) */
  fuel: number;
  liters: number;
  tire: number;
  oil: number;
  brake: number;
}

/** 横から見た車（左が後ろ）。燃料・オイル・ブレーキ・タイヤの空気を具合の色で示す。viewBox 0 0 380 200 */
export function gearCarSvg(s: GearCarState): string {
  const tc = careColor(s.tire);
  const oc = careColor(s.oil);
  const bc = careColor(s.brake);
  const fc = careColor(s.fuel);
  const dark = "#2a3038";
  const glass = "#9fb6c8";
  const truck = s.kind === "truck";
  const R = { x: truck ? 92 : 108, y: 146 };
  const F = { x: truck ? 268 : 262, y: 146 };
  const r = truck ? 21 : 19;
  // 車体: 軽は丸めの箱、軽バンは高い箱、2 トンは運転台と白い荷箱
  const body = truck
    ? `<rect x="40" y="58" width="168" height="80" rx="4" fill="#eef0ee" stroke="${dark}" stroke-width="2"/>` +
      `<rect x="40" y="124" width="168" height="10" fill="${s.color}"/>` +
      `<path d="M214 138 V78 Q214 66 226 66 H262 Q280 66 288 92 L296 108 V138 Z" fill="${s.color}" stroke="${dark}" stroke-width="2"/>` +
      `<path d="M232 74 H262 Q274 74 280 92 H232 Z" fill="${glass}"/>` +
      `<rect x="30" y="134" width="270" height="8" rx="2" fill="${dark}"/>`
    : `<path d="M64 140 V${s.kind === "van" ? 62 : 86} Q64 ${s.kind === "van" ? 52 : 76} 76 ${s.kind === "van" ? 52 : 76} H${s.kind === "van" ? 236 : 214} Q250 ${s.kind === "van" ? 52 : 76} 262 ${s.kind === "van" ? 76 : 88} L296 108 Q306 112 306 122 V140 Z" fill="${s.color}" stroke="${dark}" stroke-width="2"/>` +
      `<path d="M${s.kind === "van" ? 186 : 166} ${s.kind === "van" ? 60 : 82} H${s.kind === "van" ? 234 : 212} Q244 ${s.kind === "van" ? 60 : 82} 254 ${s.kind === "van" ? 80 : 92} L264 104 H${s.kind === "van" ? 186 : 166} Z" fill="${glass}"/>` +
      `<path d="M${s.kind === "van" ? 80 : 90} ${s.kind === "van" ? 60 : 84} H${s.kind === "van" ? 176 : 156} V104 H${s.kind === "van" ? 80 : 90} Z" fill="${glass}"/>` +
      `<rect x="58" y="132" width="254" height="10" rx="3" fill="${dark}"/>`;
  const wheel = (c: { x: number; y: number }) =>
    `<circle cx="${c.x}" cy="${c.y}" r="${r + 4}" fill="#1b2027"/>` +
    `<circle cx="${c.x}" cy="${c.y}" r="${r}" fill="none" stroke="${tc}" stroke-width="6"/>` +
    `<circle cx="${c.x}" cy="${c.y}" r="${r - 8}" fill="#aeb7c2"/>` +
    `<path d="M${c.x - 7} ${c.y - r + 9} A${r - 8} ${r - 8} 0 0 1 ${c.x + 7} ${c.y - r + 9}" stroke="${bc}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  // オイル: 前のボンネットの中の滴の印。燃料: 後ろの給油口と目盛り
  const oil = truck ? { x: 262, y: 116 } : { x: 284, y: 120 };
  const drop = `<path d="M${oil.x} ${oil.y - 11} Q${oil.x + 8} ${oil.y} ${oil.x} ${oil.y + 6} Q${oil.x - 8} ${oil.y} ${oil.x} ${oil.y - 11} Z" fill="${oc}" stroke="${dark}" stroke-width="1.2"/>`;
  const cap = truck ? { x: 226, y: 126 } : { x: 84, y: 116 };
  const gauge = `<rect x="${cap.x - 9}" y="${cap.y - 9}" width="18" height="18" rx="3" fill="${dark}"/><rect x="${cap.x - 6}" y="${cap.y + 6 - 12 * Math.max(0, Math.min(1, s.fuel))}" width="12" height="${(12 * Math.max(0, Math.min(1, s.fuel))).toFixed(1)}" fill="${fc}"/>`;
  return `<svg class="gear-bike-svg gear-car-svg" viewBox="0 0 380 200" role="img" aria-label="${esc(L("車の具合", "Vehicle condition"))}" xmlns="http://www.w3.org/2000/svg">
${body}${wheel(R)}${wheel(F)}
<g class="gear-car-oil">${drop}</g><g class="gear-car-fuel">${gauge}</g>
${lead(truck ? 226 : 72, 30, cap.x, cap.y - 9, fc)}
${label(truck ? 226 : 72, 16, L("燃料", "Fuel"), `${pct(s.fuel)}（${s.liters.toFixed(1)}L）`, fc, "fuel")}
${lead(338, 64, oil.x + 4, oil.y - 6, oc)}
${label(338, 40, L("オイル", "Oil"), pct(s.oil), oc, "oil")}
${lead(F.x + 46, 176, F.x + 6, F.y - r + 8, bc)}
${label(F.x + 60, 178, L("ブレーキ", "Brakes"), pct(s.brake), bc, "brake")}
${lead(R.x + 40, 178, R.x + 10, R.y + 10, tc)}
${label(R.x + 62, 180, L("タイヤの空気", "Tire air"), pct(s.tire), tc, "tire")}
</svg>`;
}
