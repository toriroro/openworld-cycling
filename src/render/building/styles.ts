// 建物の型ごとの組み立て。北海道・東北の町を手本にする:
// - 一軒家: 金属の三角屋根（急な勾配）か無落雪屋根（箱形）、高い基礎、玄関フード、灯油タンク、集合煙突。塀は少ない
// - 古い家: 下見板・モルタル・トタンの壁、金属の屋根
// - アパート: 2 階建て。内階段型（中央に共用の入口と階段室、ベランダなし、裏に灯油タンクの列）か、外階段と外廊下の型
// - マンション: 3〜10 階、タイルか塗りの壁（下の階だけれんが色も）、道路側に連続したベランダ（腰壁・ガラス・柱と梁の枠）、裏に開放廊下とエレベーターの塔、塔屋と高架水槽
// - 商店: 看板建築（正面だけ高く立ち上げた平らな壁）、木造の古い商店（平入り、庇、木のガラス戸）
// - テナント: 3〜5 階のテナントビル（1 階の店、階ごとの看板、積み重ねた袖看板）、平屋の貸店舗（店が横に並ぶ）
// - オフィスビル: 6〜28 階。看板は無い。横長の窓の帯・ガラスの壁・柱の間の窓・縦のルーバー。低層部の上の塔・上の階を下げた形・吹きさらしの 1 階・屋上のルーバーやガラスの枠
// - 高層のマンション: 12〜18 階。4 面のベランダ、角の柱、最上部の枠
// - 工事中: 仮囲い、足場と養生シート、タワークレーン（町並みの草案 3 章）
// 形は寸法と種（seed）だけから決まる。

import type { Building, BuildingStyle } from "../town-layout.ts";
import {
  acUnit,
  at,
  balcony,
  band,
  blockFence,
  C_ALUMI,
  C_BASE,
  C_DARK,
  C_GLASSRAIL,
  C_RAIL,
  C_SLAB,
  C_STEEL,
  chimney,
  type Face,
  faces,
  fbox,
  flatRoof,
  type Fr,
  gableRoof,
  gambrelRoof,
  hipRoof,
  type Kit,
  on,
  pent,
  pic,
  porch,
  type RoofKind,
  rooftop,
  shed,
  shedRoof,
  sideSign,
  signBand,
  stairs,
  tank,
  tent,
  vestibule,
  type WallKind,
  walls,
} from "./kit.ts";
import { hex, neg, type Rect, type Rgb, shade, unit, type V3, v3, WHITE } from "./mesher.ts";

const SIDING = ["#efe6d0", "#dccfb4", "#d9d9d4", "#f1efe8", "#c9d6c0", "#c3d0d8", "#a08568", "#767b80", "#6b7a8e", "#c29a7c", "#e6dcc6", "#b9b4a8"].map(hex);
const MORTAR = ["#e9e4d6", "#d9d5cb", "#cfc6b2", "#e6ddc8", "#c4c8c6", "#d6cdbd"].map(hex);
const ENTRY_CLADDING = ["#805f4a", "#59616a", "#776855", "#565d55"].map(hex);
const OLD_MORTAR = ["#c9c3b3", "#b9b5a8", "#d3cab4", "#a9a79f"].map(hex);
const LAP = ["#e8e2d0", "#8a9aa0", "#7d8f7a", "#6b5546", "#b9c7c9", "#9c6a55", "#d8cfb8", "#56605f"].map(hex);
const TOTAN = ["#6f8794", "#7a8c78", "#8f7a66", "#9a9d9c", "#5d6b78", "#a0705a"].map(hex);
const CEDAR: Rgb[] = [[0.42, 0.37, 0.33], [0.55, 0.47, 0.4]];
const SEAM = ["#7d4039", "#3b5a7a", "#46644f", "#5b4638", "#36383c", "#80868a", "#6a3632", "#3d5269", "#4d5256"].map(hex);
const TILE = ["#ffffff", "#c9ced6", "#b3a49a", "#9da6ad"].map(hex);
const RC = ["#e3e0d8", "#cfcbc0", "#d9cfb8", "#b9bcbd", "#e8dfd0", "#c7bfb0", "#aeb6b3"].map(hex);
const TILEWALL = ["#9a5a43", "#b98a64", "#e6e2d8", "#7a6a5c", "#c9b79a", "#5f6a70", "#a8553f", "#d9d2c2"].map(hex);
const FACADE = ["#7fa08f", "#e3d9bf", "#d9b9a3", "#a9c0cc", "#c9c7c0", "#e8e4d8", "#b08a6a", "#8c9a78", "#c7a7a0", "#6f8f9a"].map(hex);
const TENT = ["#2f5d43", "#7a2e2a", "#28456b", "#c9a227", "#e6e1d3", "#3b3b3b", "#a65a2a", "#4d6b7a"].map(hex);
const C_PANEL = [hex("#eceae4"), hex("#cfd2d2"), hex("#d9d2c0")];

const pick = <T>(a: T[], i: number): T => a[((i % a.length) + a.length) % a.length];

/** 面の a0〜a1 に、窓を等間隔に並べる。skip はところどころ抜く割合 */
function row(k: Kit, fc: Face, a0: number, a1: number, y: number, w: number, h: number, pitch: number, cell: Rect, seed: number, skip = 0) {
  if (a1 - a0 < w + 0.3) return;
  const n = Math.max(1, Math.floor((a1 - a0) / pitch));
  const step = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    if (n > 1 && unit(seed, i) < skip) continue;
    pic(k, fc, a0 + step * (i + 0.5) - w / 2, y, w, h, cell, unit(seed, i + 40) < 0.5, 0.035, shade(WHITE, 0.82 + 0.18 * unit(seed, i + 80)));
  }
}

interface Ctx {
  k: Kit;
  b: Building;
  f: Fr;
  fc: [Face, Face, Face, Face];
  r: (i: number) => number;
  /** 敷地の高さ（1 階の床の基準）、壁の上端 */
  y0: number;
  yW: number;
  roofKind: RoofKind;
  roofCol: Rgb;
}

/** 集落の建物（型が決まっていない）に型を当てる */
function legacyStyle(b: Building): BuildingStyle {
  if (b.floors >= 3) return "mansion";
  return unit(b.seed, 90) < 0.4 ? "oldhouse" : "house";
}

export function buildBuilding(k: Kit, b: Building, c: V3) {
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
  const Z = v3(-sa, 0, ca);
  const F = b.front > 0 ? Z : neg(Z);
  const U = v3(F.z, 0, -F.x);
  const f: Fr = { c, U, F, hw: b.w / 2, hd: b.d / 2 };
  const style = b.style ?? legacyStyle(b);
  if (b.site !== undefined) return site({ k, b, f, fc: faces(f), r: (i) => unit(b.seed, i), y0: b.top, yW: b.top + b.h, roofKind: "seam", roofCol: C_DARK });
  // 屋根: 金属が基本。瓦は少数（型の決まっていない集落の建物は、元の指定の 3 割だけ瓦にする）
  const tile = b.roofMat === "tile" && (b.style !== undefined || unit(b.seed, 91) < 0.3);
  const roofKind: RoofKind = tile ? "tile" : "seam";
  const x: Ctx = { k, b, f, fc: faces(f), r: (i) => unit(b.seed, i), y0: b.top, yW: b.top + b.h, roofKind, roofCol: tile ? pick(TILE, b.tone) : pick(SEAM, b.tone + (b.seed % 5)) };
  switch (style) {
    case "house":
      return house(x, false);
    case "oldhouse":
      return house(x, true);
    case "apartment":
      return apartment(x);
    case "mansion":
      return mansion(x);
    case "shop":
      return shop(x);
    case "oldshop":
      return oldShop(x);
    case "tenant":
      return tenant(x);
    case "strip":
      return strip(x);
    case "office":
      return office(x);
    case "tower":
      return tower(x);
  }
}

/** 一軒家（old = 古い木造） */
function house(x: Ctx, old: boolean) {
  const { k, b, f, fc, r, y0, yW } = x;
  const fl = 0.5; // 高い基礎
  let wk: WallKind, wc: Rgb;
  if (old) {
    const t = r(1);
    wk = t < 0.45 ? "lap" : t < 0.78 ? "plaster" : t < 0.9 ? "metal" : "cedar";
    wc = wk === "lap" ? pick(LAP, b.tone) : wk === "plaster" ? pick(OLD_MORTAR, b.tone) : wk === "metal" ? pick(TOTAN, b.tone) : pick(CEDAR, b.tone);
  } else {
    wk = b.wallMat === "plaster" ? "mortar" : "siding";
    wc = wk === "siding" ? pick(SIDING, b.tone + (b.seed % 3)) : pick(MORTAR, b.tone);
  }
  const wm = k.out[wk], wt = k.tex[wk];
  walls(wm, f, b.base, yW, wc, wt);
  const foundation = old ? k.out.trim : k.out.mortar;
  const foundationTex = old ? 1 : k.tex.mortar;
  const foundationTint = old ? C_BASE : shade(C_BASE, 1.38);
  const foundationStart = foundation.pos.length;
  for (const face of fc) band(foundation, face, 0, face.len, b.base, y0 + fl - 0.05, 0.02, foundationTint, foundationTex);
  if (!old) {
    // 外壁がかぶさる基礎の上の縁を暗くする（現代の家だけ。基礎はモルタルの面）。
    for (let i = foundationStart; i < foundation.pos.length; i += 3) {
      if (foundation.pos[i + 1] > b.base) {
        foundation.col[i] *= 0.64;
        foundation.col[i + 1] *= 0.64;
        foundation.col[i + 2] *= 0.64;
      }
    }
  }
  const left = r(5) < 0.5;
  if (!old && b.floors === 2 && r(2) < 0.3) {
    // 玄関側の外装を角で折り返す。既存の外壁材を使い、縦張りは UV の向きだけで表す。
    const front = fc[0], side = left ? fc[3] : fc[1];
    const bay = front.len / Math.max(2, Math.floor((front.len - 1) / 2.7)) + 0.25;
    const wrap = Math.min(side.len * 0.32, 2.4);
    const accent = pick(ENTRY_CLADDING, b.tone);
    const uvStart = wm.uv.length;
    band(wm, front, left ? 0 : front.len - bay, left ? bay : front.len, y0 + fl - 0.05, yW, 0.014, accent, wt);
    band(wm, side, left ? side.len - wrap : 0, left ? side.len : wrap, y0 + fl - 0.05, yW, 0.014, accent, wt);
    if (wk === "siding") {
      for (let i = uvStart; i < wm.uv.length; i += 2) {
        const u = wm.uv[i];
        wm.uv[i] = wm.uv[i + 1];
        wm.uv[i + 1] = -u;
      }
    }
  }

  // 屋根
  const wallRef = { m: wm, tex: wt, col: wc };
  const longU = f.hw >= f.hd;
  let top = yW + 1.2;
  const gambrel = old && b.roof === "gable" && b.floors === 1 && r(22) < 0.45;
  if (b.roof === "flat") {
    flatRoof(k, f, yW, 0.35, wm, wt, wc, shade(x.roofCol, 0.8));
    for (const face of fc) band(k.out.trim, face, -0.03, face.len + 0.03, yW + 0.05, yW + 0.35, 0.03, shade(x.roofCol, 0.8), 1);
    top = yW + 1.1;
  } else if (gambrel) {
    // 腰折れ屋根（屋根の中が 2 階）。妻の壁に窓
    const R = longU ? f.U : f.F, hr = longU ? f.hw : f.hd, hs = longU ? f.hd : f.hw;
    gambrelRoof(k, f.c, R, hr, hs, yW, 0.35, 0.3, x.roofKind, x.roofCol, wallRef);
    for (const i of longU ? [1, 3] : [0, 2]) pic(k, fc[i], fc[i].len / 2 - 0.7, yW + 0.55, 1.4, 1.05, k.atlas.cell.wood);
    top = yW + hs * 0.97 + 0.7;
  } else if (b.roof === "shed") {
    const rise = Math.min(2.4, f.hd * 2 * 0.28);
    shedRoof(k, f.c, r(3) < 0.6 ? f.U : neg(f.U), f.hw, f.hd, yW, rise, 0.35, x.roofKind, x.roofCol, wallRef);
    top = yW + rise + 0.6;
  } else if (b.roof === "hip") {
    hipRoof(k, f.c, longU ? f.U : f.F, longU ? f.hw : f.hd, longU ? f.hd : f.hw, yW, 0.42, 0.45, x.roofKind, x.roofCol);
    top = yW + Math.min(f.hw, f.hd) * 0.42 + 0.5;
  } else {
    // 三角屋根。古い家と一部の家は勾配が急
    const pitch = x.roofKind === "tile" ? 0.5 : old ? 0.55 + 0.3 * r(3) : 0.42 + 0.4 * r(3);
    const verticalGable = !old && wk === "siding";
    const gableWall = verticalGable ? { ...wallRef, col: shade(wc, 0.74) } : wallRef;
    const gableUvStart = wm.uv.length;
    gableRoof(k, f.c, longU ? f.U : f.F, longU ? f.hw : f.hd, longU ? f.hd : f.hw, yW, pitch, 0.4, 0.3, x.roofKind, x.roofCol, gableWall);
    if (verticalGable) {
      for (let i = gableUvStart; i < wm.uv.length; i += 2) {
        const u = wm.uv[i];
        wm.uv[i] = wm.uv[i + 1];
        wm.uv[i + 1] = -u;
      }
    }
    top = yW + Math.min(f.hw, f.hd) * pitch + 0.7;
  }

  const bronze = r(4) < 0.4;
  const wS = old ? k.atlas.cell.wood : bronze ? k.atlas.cell.winB : k.atlas.cell.winA;
  const wT = old ? k.atlas.cell.wood : bronze ? k.atlas.cell.tallB : k.atlas.cell.tallA;
  const front = fc[0], L = front.len;
  const y1 = y0 + fl, y2 = y0 + 3.3;
  // 玄関
  const aD0 = L < 6.5 ? L * 0.28 : 1.45;
  const aD = left ? aD0 : L - aD0;
  const setback = b.gap - 0.5;
  if (setback > 1.75 && r(6) < (old ? 0.4 : 0.62)) vestibule(k, front, aD, y0, fl);
  else if (setback > 1.05) porch(k, front, aD, y0, fl, old ? k.atlas.cell.doorSlide : r(7) < 0.5 ? k.atlas.cell.doorA : k.atlas.cell.doorB, left);
  else {
    fbox(k.out.trim, front, aD - 0.6, aD + 0.6, y0 - 0.2, y1, 0, Math.max(0.25, setback - 0.1), C_SLAB);
    pic(k, front, aD - 0.5, y1, 1.0, 2.15, old ? k.atlas.cell.doorSlide : k.atlas.cell.doorA, left);
  }
  // 正面の窓。玄関と反対の側
  const s0 = left ? aD + 1.35 : 0.5, s1 = left ? L - 0.5 : aD - 1.35;
  const garage = !old && b.roof === "flat" && b.floors === 2 && s1 - s0 > 3.2 && setback > 1.2 && r(8) < 0.35;
  if (garage) {
    const g0 = left ? s1 - 2.9 : s0;
    pic(k, front, g0, y0 + 0.02, 2.9, 2.2, k.atlas.cell.shutter);
    band(k.out.trim, front, g0 - 0.1, g0 + 3.0, y0, y0 + 2.3, 0.025, C_BASE, 1);
    if (s1 - s0 > 5.4) row(k, front, left ? s0 : g0 + 3.1, left ? g0 - 0.2 : s1, y1 + 0.85, 1.6, 1.1, 2.6, wS, b.seed + 1);
  } else if (r(9) < 0.5) row(k, front, s0, s1, y1 + 0.08, 1.7, 1.9, 2.7, wT, b.seed + 1);
  else row(k, front, s0, s1, y1 + 0.85, 1.6, 1.1, 2.5, wS, b.seed + 1);
  if (b.floors >= 2) {
    const bal = !old && r(10) < 0.3 && s1 - s0 > 3;
    if (bal) {
      const b0 = Math.max(0.2, s0 - 0.3), b1 = Math.min(L - 0.2, b0 + 3.4);
      balcony(k, front, b0, b1, y2, 1.0, r(11) < 0.5 ? shade(wc, 0.92) : C_PANEL[0], r(12) < 0.6 ? "solid" : "rail");
      pic(k, front, (b0 + b1) / 2 - 0.85, y2 + 0.05, 1.7, 1.9, wT);
      row(k, front, left ? 0.4 : b1 + 0.3, left ? b0 - 0.3 : L - 0.4, y2 + 0.85, 1.5, 1.1, 2.6, wS, b.seed + 2);
    } else row(k, front, 0.5, L - 0.5, y2 + 0.85, 1.6, 1.1, 2.7, wS, b.seed + 2, 0.15);
  }
  // 横と裏
  for (const i of [1, 3] as const) {
    const s = fc[i];
    row(k, s, 0.7, s.len - 0.7, y1 + 1.0, 1.2, 0.95, 3.6, r(13 + i) < 0.4 ? k.atlas.cell.small : wS, b.seed + 3 + i, 0.35);
    if (b.floors >= 2) row(k, s, 0.7, s.len - 0.7, y2 + 0.9, 1.4, 1.05, 3.4, wS, b.seed + 5 + i, 0.3);
  }
  const back = fc[2];
  row(k, back, 0.5, back.len - 0.5, y1 + 0.08, 1.7, 1.9, 3.4, wT, b.seed + 9, 0.3);
  if (b.floors >= 2) row(k, back, 0.5, back.len - 0.5, y2 + 0.85, 1.6, 1.1, 2.8, wS, b.seed + 10, 0.2);
  // 灯油タンク、煙突、室外機
  const ts = r(17) < 0.5 ? 1 : 3;
  const side = fc[ts], other = fc[ts === 1 ? 3 : 1];
  if (r(18) < (old ? 0.85 : 0.72)) tank(k, side, ts === 1 ? side.len - 1.3 : 1.3, y0, b.seed);
  if (r(19) < (old ? 0.6 : 0.18)) chimney(k, other, other.len * (0.35 + 0.3 * r(20)), b.base, top);
  if (!old && r(21) < 0.25) acUnit(k, back, back.len * 0.25, y0 + 0.05);
  // 物置
  if (r(23) < 0.4 && back.len > 5) shed(k, back, back.len * (0.55 + 0.25 * r(24)), y0, b.seed);
  // 雪の多い土地では塀が少ない。型の決まっていない集落の建物は、元の指定の 3 割だけ塀を立てる
  if (b.fence && (b.style !== undefined || r(25) < 0.3)) blockFence(k, front, b.gap - 0.6, Math.min(b.base, b.roadY - 0.8), b.roadY + 0.55, aD - 0.9, aD + 0.9);
}

/** アパート（2 階建て） */
function apartment(x: Ctx) {
  const { k, b, f, fc, r, y0, yW } = x;
  const wk: WallKind = r(1) < 0.7 ? "siding" : "mortar";
  const wc = wk === "siding" ? pick(SIDING, b.tone + 3) : pick(MORTAR, b.tone);
  const wm = k.out[wk], wt = k.tex[wk];
  walls(wm, f, b.base, yW, wc, wt);
  for (const face of fc) band(k.out.trim, face, 0, face.len, b.base, y0 + 0.3, 0.02, C_BASE, 1);
  if (b.roof === "flat") {
    flatRoof(k, f, yW, 0.35, wm, wt, wc, shade(x.roofCol, 0.8));
    for (const face of fc) band(k.out.trim, face, -0.03, face.len + 0.03, yW + 0.05, yW + 0.35, 0.03, shade(x.roofCol, 0.8), 1);
  } else gableRoof(k, f.c, f.U, f.hw, f.hd, yW, 0.28, 0.45, 0.3, "seam", x.roofCol, { m: wm, tex: wt, col: wc });
  const [front, right, back, left] = fc;
  const L = front.len, y1 = y0 + 0.35, y2 = y0 + 3.0;
  const A = k.atlas.cell;
  const inner = r(2) < 0.55;
  if (inner) {
    // 内階段型: 中央に共用の入口と階段室。両側に住戸
    const core = 2.4, a0 = (L - core) / 2;
    fbox(k.out.trim, front, a0 + 0.2, a0 + core - 0.2, y0 - 0.2, y1 - 0.2, 0, 1.0, C_SLAB);
    pic(k, front, a0 + 0.4, y1 - 0.2, 1.6, 2.15, A.doorGlass);
    fbox(k.out.trim, front, a0, a0 + core, y1 + 2.1, y1 + 2.22, 0, 1.1, C_DARK, true);
    pic(k, front, a0 + 0.6, y1 + 2.5, 1.2, Math.min(2.6, yW - y1 - 2.9), A.stair);
    for (const yy of [y1, y2])
      for (const [s0, s1] of [[0.4, a0 - 0.2], [a0 + core + 0.2, L - 0.4]]) row(k, front, s0, s1, yy + 0.9, 1.6, 1.1, 2.9, A.winA, b.seed + Math.round(yy * 7 + s0));
    for (const yy of [y1, y2]) row(k, back, 0.5, L - 0.5, yy + 0.9, 1.6, 1.1, 3.0, A.winA, b.seed + 20 + Math.round(yy));
    // 裏に灯油タンクの列（住戸の数）
    const units = Math.max(2, Math.round((L - core) / 6)) * 2;
    for (let i = 0; i < units; i++) tank(k, back, 1.2 + ((L - 2.4) * (i + 0.5)) / units, y0, b.seed + i);
  } else {
    // 外階段と外廊下の型: 道路側に廊下と扉、裏にベランダ
    const n = Math.max(2, Math.round(L / 6)), uw = L / n;
    const yc = y2;
    fbox(k.out.trim, front, 0, L, yc - 0.14, yc, 0, 1.2, C_SLAB, true);
    // 腰板は既存の外壁材で両面を張り、上は隙間を空けて金属の笠木を通す。
    const panelColor = shade(x.roofCol, 0.85);
    const railStart = 1.25, railWidth = L - railStart;
    band(wm, front, railStart, L, yc + 0.08, yc + 0.85, 1.20, panelColor, wt);
    wm.wall(on(front, L, 1.16, yc + 0.08), neg(front.n), railWidth, 0.77, panelColor, wt);
    const a = on(front, railStart, 1.22, yc + 1.05), bEnd = on(front, L, 1.22, yc + 1.05);
    const railUV: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    k.out.trim.quad2([on(front, railStart, 1.22, yc + 0.99), on(front, L, 1.22, yc + 0.99), bEnd, a], railUV, C_STEEL);
    k.out.trim.quad2([a, bEnd, on(front, L, 1.12, yc + 1.05), on(front, railStart, 1.12, yc + 1.05)], railUV, C_ALUMI);
    fbox(k.out.trim, front, 0, L, yW - 0.1, yW, 0, 1.35, shade(x.roofCol, 0.8), true);
    for (let i = 0; i <= n; i++) {
      const a = Math.min(L - 0.05, Math.max(0.05, i * uw));
      fbox(k.out.trim, front, a - 0.04, a + 0.04, y0, yW - 0.1, 1.12, 1.2, C_STEEL);
    }
    // 階段: 道路側の左の端へ上る
    const run = Math.min(4.6, L - 1.6);
    fbox(k.out.trim, front, 0, 1.25, yc - 0.14, yc, 1.2, 2.15, C_SLAB, true);
    stairs(k, front, 1.25 + run, 1.25, y0, yc, 1.25, 0.9);
    for (const yy of [y1, yc])
      for (let i = 0; i < n; i++) {
        const a = i * uw;
        pic(k, front, a + 0.55, yy === y1 ? y1 - 0.2 : yy, 0.9, 2.05, A.doorApt, i % 2 === 1);
        if (uw > 3.6) pic(k, front, a + 2.1, yy + 1.05, 1.1, 0.9, A.small);
        pic(k, back, L - a - uw / 2 - 0.85, yy + 0.05, 1.7, 1.9, A.tallA);
        if (yy === yc) balcony(k, back, L - a - uw + 0.25, L - a - 0.25, yc, 0.9, C_PANEL[b.tone % 3], "rail");
      }
    tank(k, right, right.len - 1.2, y0, b.seed);
    tank(k, right, right.len - 2.5, y0, b.seed + 1);
  }
  for (const s of [right, left]) for (const yy of [y1, y2]) row(k, s, 0.8, s.len - 0.8, yy + 1.0, 1.2, 0.95, 4, A.small, b.seed + 30 + Math.round(yy), 0.3);
}

/**
 * マンション（3〜10 階。町並みの草案 4 章）: 道路側に住戸のベランダ、裏に開放廊下とエレベーターの塔、屋上に塔屋。
 * 手本は北国の中層のマンション。種で次を変える:
 * - ベランダ: 腰壁（パネル）、ガラスの手すり、柱と梁の枠（各戸の間に袖壁が出て、ベランダが奥まって見える）
 * - 下の 1〜2 階をれんが色のタイルにした 2 色の壁、最上階を正面から下げた形（6 階以上）
 * - 角の住戸のベランダを横へ回す、横の壁の色の帯、1 階の店（下駄履き。印の「1 階が店」の物）、入口の庇と植え込み
 */
function mansion(x0: Ctx) {
  // 奥行きが間口の 1.4 倍を超える物は、長い辺（横の面）にベランダを並べる（住戸は長い辺に並ぶ）
  const x = deepTurn(x0);
  const { k, b, f, fc, r, y0, yW } = x;
  const wk: WallKind = r(1) < 0.6 ? "tilewall" : "mortar";
  const wc = wk === "tilewall" ? pick(TILEWALL, b.tone) : pick(RC, b.tone);
  const wm = k.out[wk], wt = k.tex[wk];
  const floors = b.floors, fh = b.h / floors;
  const A = k.atlas.cell;
  // 2 色の壁: 下の階をれんが色のタイル
  const twoTone = floors >= 5 && r(30) < 0.45;
  const lowFl = twoTone ? (floors >= 8 ? 2 : 1) : 0;
  const lowCol = pick(TILEWALL, b.tone + 3);
  // 最上階を正面から下げる
  const setTop = floors >= 6 && r(31) < 0.45;
  const yMain = setTop ? y0 + (floors - 1) * fh : yW;
  if (lowFl) {
    walls(k.out.tilewall, f, b.base, y0 + lowFl * fh, lowCol, k.tex.tilewall);
    walls(wm, f, y0 + lowFl * fh, yMain, wc, wt);
  } else if (wk === "tilewall" && wc === TILEWALL[2]) {
    // ベランダの側は砂色のタイル、妻側はアイボリーのタイル。
    for (const face of fc) {
      const color = face === fc[0] ? TILEWALL[1] : wc;
      band(wm, face, 0, face.len, b.base, yMain, 0, color, wt);
    }
  } else walls(wm, f, b.base, yMain, wc, wt);
  const stairLeft = r(3) < 0.5;
  if (setTop) {
    // 最上階: 正面を 2m 下げた箱。下の階の屋上はルーフバルコニー（ガラスの手すり）
    flatRoof(k, f, yMain, 0.12, wm, wt, wc, C_SLAB);
    const back = Math.min(2.2, f.hd * 0.3);
    const tf: Fr = { ...f, c: at(f, 0, -back / 2, 0), hd: f.hd - back / 2 };
    walls(wm, tf, yMain, yW, wc, wt);
    flatRoof(k, tf, yW, 0.6, wm, wt, wc, C_DARK);
    rooftop(k, tf, yW + 0.6, wm, wt, wc, true, r(2) < 0.4, stairLeft ? -1 : 1);
    const tfc = faces(tf);
    fbox(k.out.trim, fc[0], 0.1, fc[0].len - 0.1, yMain + 0.12, yMain + 1.1, -0.04, 0.02, C_GLASSRAIL);
    row(k, tfc[0], 0.6, tfc[0].len - 0.6, yMain + 0.1, 1.8, 2.0, 3.2, A.tallB, b.seed + 77);
  } else {
    flatRoof(k, f, yW, 0.6, wm, wt, wc, C_DARK);
    rooftop(k, f, yW + 0.6, wm, wt, wc, true, r(2) < 0.5, stairLeft ? -1 : 1);
  }
  const [front, right, back, left] = fc;
  const L = front.len;
  const n = Math.max(2, Math.round(L / 6.5)), uw = L / n;
  const panel = r(4) < 0.4 ? shade(wc, 0.9) : C_PANEL[b.tone % 3];
  const bk = r(5);
  const balKind: "solid" | "glass" | "frame" = bk < 0.42 ? "solid" : bk < 0.72 ? "glass" : "frame";
  const entry = Math.floor(r(6) * n);
  const topFl = setTop ? floors - 1 : floors;
  // 1 階: 店（下駄履き）か、住戸と入口
  const shopFloor = !!b.shop;
  if (shopFloor) {
    const e = entry * uw;
    shopGlass(k, front, 0.3, Math.max(0.5, e - 0.2), y0 + 0.08, b.seed, r(7) < 0.12);
    shopGlass(k, front, Math.min(L - 0.5, e + uw + 0.2), L - 0.3, y0 + 0.08, b.seed + 5, r(8) < 0.12);
    signBand(k, front, 0.25, Math.max(0.6, e - 0.1), y0 + 2.75, 0.62, 0.14, signOf(b));
    if (e + uw + 0.1 < L - 0.8) signBand(k, front, e + uw + 0.1, L - 0.25, y0 + 2.75, 0.62, 0.14, (signOf(b) + 11) % 32);
  }
  for (let fl = 0; fl < topFl; fl++) {
    const y = y0 + fl * fh + 0.12;
    for (let i = 0; i < n; i++) {
      const a = i * uw;
      if (fl === 0 && i === entry) {
        // 入口: ガラスの扉、脇のガラス、広い庇、表札の板、植え込み
        pic(k, front, a + uw / 2 - 0.9, y0 + 0.05, 1.8, 2.2, A.doorGlass);
        pic(k, front, a + uw / 2 + 0.95, y0 + 0.05, 0.9, 2.2, A.glassPanel);
        pic(k, front, a + uw / 2 - 1.85, y0 + 0.05, 0.9, 2.2, A.glassPanel, true);
        fbox(k.out.trim, front, a + uw / 2 - 2.2, a + uw / 2 + 2.2, y0 + 2.45, y0 + 2.65, 0, 2.2, C_DARK, true);
        fbox(k.out.trim, front, a + uw / 2 - 2.1, a + uw / 2 - 2.0, y0, y0 + 2.45, 2.0, 2.1, C_STEEL);
        fbox(k.out.trim, front, a + uw / 2 + 2.0, a + uw / 2 + 2.1, y0, y0 + 2.45, 2.0, 2.1, C_STEEL);
        fbox(k.out.trim, front, a + uw / 2 - 2.6, a + uw / 2 - 2.2, y0 + 1.2, y0 + 2.0, 0, 0.06, hex("#e8e4da"));
        continue;
      }
      if (fl === 0 && shopFloor) continue;
      pic(k, front, a + uw / 2 - 0.9, y + 0.03, 1.8, 1.95, i % 2 ? A.tallA : A.tallB, i % 2 === 0);
      if (uw > 6.2) pic(k, front, a + uw / 2 + 1.3, y + 0.85, 1.3, 1.1, A.winA);
      if (fl > 0 && r(20 + fl * 8 + i) < 0.35) acUnit(k, front, a + 0.9, y);
      // 裏: 開放廊下の扉と小窓
      pic(k, back, L - a - uw + 0.6, y, 0.9, 2.05, A.doorApt, i % 2 === 0);
      pic(k, back, L - a - uw + 2.2, y + 1.05, 1.1, 0.9, A.small);
    }
    if (fl === 0 && !shopFloor) {
      // 1 階の住戸の前の植え込み
      for (let i = 0; i < n; i++) if (i !== entry) fbox(k.out.trim, front, i * uw + 0.5, (i + 1) * uw - 0.5, y0, y0 + 0.55, 0.3, 1.1, hex("#56704a"));
    }
    if (fl > 0) {
      if (balKind === "frame") {
        // 柱と梁の枠: 階の床の縁、住戸の間の袖壁（ベランダが奥まって見える）、腰の手すり
        fbox(k.out.trim, front, -0.1, L + 0.1, y - 0.2, y + 0.06, 0, 1.25, shade(wc, 1.06), true);
        fbox(k.out.trim, front, 0.1, L - 0.1, y + 0.06, y + 1.0, 1.1, 1.2, C_RAIL, true);
      } else {
        balcony(k, front, 0.12, L - 0.12, y, 1.2, balKind === "glass" ? C_GLASSRAIL : panel, balKind);
        for (let i = 1; i < n; i++) fbox(k.out.trim, front, i * uw - 0.03, i * uw + 0.03, y, y + 1.9, 0, 1.12, C_PANEL[1]);
      }
      fbox(k.out.trim, back, 0, L, y - 0.14, y, 0, 1.2, C_SLAB, true);
      fbox(k.out.trim, back, 0, L, y, y + 1.1, 1.13, 1.2, panel);
    }
  }
  if (balKind === "frame") {
    // 袖壁と両端の壁（2 階から上の階の上まで）
    const yA = y0 + fh, yB = y0 + topFl * fh;
    for (let i = 0; i <= n; i++) {
      const a = Math.min(L - 0.15, Math.max(0.15, i * uw));
      fbox(wm, front, a - 0.15, a + 0.15, yA - 0.2, yB, 0, 1.25, shade(wc, 1.06));
    }
  } else if (r(9) < 0.55 && topFl >= 3) {
    // 角の住戸のベランダを横へ回す（2.6m）
    const side = r(10) < 0.5 ? right : left;
    const a0 = side === right ? 0 : side.len - 2.6, a1 = side === right ? 2.6 : side.len;
    for (let fl = 1; fl < topFl; fl++) balcony(k, side, a0, a1, y0 + fl * fh + 0.12, 1.2, balKind === "glass" ? C_GLASSRAIL : panel, balKind);
  }
  // 裏: エレベーターの塔（5 階以上）
  if (floors >= 5) {
    const a = L * (0.35 + 0.3 * r(11));
    fbox(wm, back, a - 1.5, a + 1.5, b.base, yW + 1.6, 0, 2.3, wc);
    for (let fl = 0; fl < floors; fl++) pic(k, back, a - 0.6, y0 + fl * fh + 0.6, 1.2, fh - 1.0, A.glassPanel, false, 2.31);
  }
  // 横: 階段室のガラスブロックと小窓、色の帯
  const st = stairLeft ? left : right, ot = st === right ? left : right;
  pic(k, st, st.len / 2 - 0.6, y0 + 1.2, 1.2, yMain - y0 - 2.2, A.stair);
  for (let fl = 0; fl < topFl; fl++) row(k, ot, 1, ot.len - 1, y0 + fl * fh + 1.0, 1.3, 1.0, 4.5, A.winA, b.seed + 60 + fl, 0.3);
  if (r(12) < 0.4) band(k.out.trim, ot, ot.len * 0.62, ot.len * 0.62 + 1.4, y0 + lowFl * fh, yMain, 0.012, pick(FACADE, b.seed), 1);
}

/**
 * 高層のマンション（12〜18 階。建て替えで中心部に建つ。町並みの草案 4 章）: 4 面にベランダが回り、ガラスの手すり、
 * 住戸の間の仕切りの板、角に通る柱、2 階分の高さのガラスのエントランス、最上部の枠と航空障害灯
 */
function tower(x: Ctx) {
  const { k, b, f, fc, r, y0, yW } = x;
  const wc = pick(RC, b.tone + 2);
  const wm = k.out.mortar, wt = k.tex.mortar;
  const A = k.atlas.cell;
  const h1 = 4.2, fh = (b.h - h1) / Math.max(1, b.floors - 1);
  walls(wm, f, b.base, yW, wc, wt);
  // 最上部の枠（屋上の設備を隠す高い立ち上がり）
  const crown = 2.6;
  walls(wm, f, yW, yW + crown, shade(wc, 0.94), wt);
  k.out.trim.box(v3(f.c.x, yW + 0.1, f.c.z), f.U, f.F, 2 * f.hw - 0.2, 0.2, 2 * f.hd - 0.2, C_DARK);
  k.out.trim.box(v3(f.c.x, yW + crown + 0.05, f.c.z), f.U, f.F, 2 * f.hw + 0.3, 0.1, 2 * f.hd + 0.3, C_DARK);
  // 屋上の機械室
  k.out.trim.box(at(f, 0, -f.hd * 0.2, yW + 1.6), f.U, f.F, f.hw, 3.2, f.hd * 0.8, hex("#b9bdbe"));
  const glass = r(1) < 0.5;
  const rail = glass ? C_GLASSRAIL : C_PANEL[b.tone % 3];
  for (const s of fc) {
    const n = Math.max(2, Math.round(s.len / 7));
    const uw = s.len / n;
    for (let fl = 1; fl < b.floors; fl++) {
      const y = y0 + h1 + (fl - 1) * fh + 0.1;
      for (let i = 0; i < n; i++) {
        pic(k, s, i * uw + uw / 2 - 1.3, y + 0.05, 2.6, 2.1, i % 2 ? A.tallA : A.tallB, i % 2 === 0);
        if (uw > 6) pic(k, s, i * uw + 0.6, y + 0.9, 1.0, 1.2, A.winA);
      }
      balcony(k, s, 0.6, s.len - 0.6, y, 1.6, rail, glass ? "glass" : "solid");
      for (let i = 1; i < n; i++) fbox(k.out.trim, s, i * uw - 0.04, i * uw + 0.04, y, y + 2.2, 0, 1.55, C_PANEL[1]);
    }
    // 角の柱（ベランダの外を通る）
    fbox(wm, s, -0.2, 0.6, y0 + h1 - 0.4, yW + crown, 0, 1.7, wc);
    // 1 階: ガラスのエントランス（正面）と、ほかの面の窓
    if (s === fc[0]) {
      fill(k, s, 1.0, s.len - 1.0, y0 + 0.08, h1 - 0.6, 2.0, 0.1, A.glassPanel);
      fbox(k.out.trim, s, s.len / 2 - 3.5, s.len / 2 + 3.5, y0 + h1 - 0.9, y0 + h1 - 0.65, 0, 3.4, C_DARK, true);
      for (const a of [s.len / 2 - 3.3, s.len / 2 + 3.3]) fbox(k.out.trim, s, a - 0.08, a + 0.08, y0, y0 + h1 - 0.9, 3.2, 3.36, C_STEEL);
      pic(k, s, s.len / 2 - 0.9, y0 + 0.05, 1.8, 2.3, A.doorGlass, false, 0.05);
    } else fill(k, s, 1.0, s.len - 1.0, y0 + 0.9, 1.6, 3.2, 0.4, A.ribbon);
    // 2 階の床の縁（エントランスの上の帯）
    fbox(k.out.trim, s, -0.2, s.len + 0.2, y0 + h1 - 0.45, y0 + h1, 0, 0.3, C_SLAB, true);
  }
  if (b.h > 45) aviation(k, f, yW + crown + 0.1);
}

/** 航空障害灯（高い建物の屋上の 4 隅の赤い灯） */
function aviation(k: Kit, f: Fr, y: number) {
  const red = hex("#c8312b");
  for (const [a, bb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.out.trim.box(at(f, a * (f.hw - 0.4), bb * (f.hd - 0.4), y + 0.25), f.U, f.F, 0.3, 0.5, 0.3, red);
}

/** 奥行きの長い建物の向きを、長い辺が正面になるように回す（右か左の面を正面にする。種で選ぶ） */
function deepTurn(x: Ctx): Ctx {
  const { f } = x;
  if (f.hd <= f.hw * 1.4) return x;
  const right = x.r(97) < 0.5;
  const g: Fr = right ? { c: f.c, U: neg(f.F), F: f.U, hw: f.hd, hd: f.hw } : { c: f.c, U: f.F, F: neg(f.U), hw: f.hd, hd: f.hw };
  return { ...x, f: g, fc: faces(g) };
}

/** 1 階の店の正面（ガラスの面かシャッター）を a0〜a1 に張る */
function shopGlass(k: Kit, fc: Face, a0: number, a1: number, y: number, seed: number, shut: boolean, singleEntrance = false, frontage?: Rect) {
  const A = k.atlas.cell;
  const w = a1 - a0;
  if (shut) {
    const n = Math.max(1, Math.round(w / 3.2));
    for (let i = 0; i < n; i++) pic(k, fc, a0 + (w * i) / n + 0.04, y, w / n - 0.08, 2.55, A.shutter);
    return;
  }
  const n = w > 7 ? 2 : 1;
  const displayBay = singleEntrance && n === 2 ? Math.floor(unit(seed, 74) * n) : -1;
  for (let i = 0; i < n; i++) {
    let cell = frontage ?? (unit(seed, 70 + i) < 0.5 ? A.shopA : A.shopB);
    if (i === displayBay) {
      // shopA の左の 2 区画は陳列の窓、3 区画目が扉。幅の広い店は片方を陳列だけにして、入口を 1 つにする。
      const [u0, v0, u1, v1] = A.shopA;
      cell = [u0, v0, (u0 + u1) / 2, v1];
    }
    pic(k, fc, a0 + (w * i) / n, y, w / n, 2.55, cell, unit(seed, 72 + i) < 0.5);
  }
}

const signOf = (b: Building) => (b.sign ?? b.seed) % 32;

/** 看板建築: 正面だけ平らな壁を高く立ち上げた商店 */
function shop(x: Ctx) {
  const { k, b, f, fc, r, y0, yW } = x;
  const t = r(1);
  const wk: WallKind = t < 0.35 ? "metal" : t < 0.7 ? "siding" : "mortar";
  const wc = wk === "metal" ? pick(TOTAN, b.tone) : wk === "siding" ? pick(SIDING, b.tone) : pick(OLD_MORTAR, b.tone);
  const wm = k.out[wk], wt = k.tex[wk];
  walls(wm, f, b.base, yW, wc, wt);
  let ridge = yW + 0.35;
  if (b.roof === "flat") flatRoof(k, f, yW, 0.3, wm, wt, wc, shade(x.roofCol, 0.8));
  else {
    gableRoof(k, f.c, f.F, f.hd, f.hw, yW, 0.3, 0.15, 0.1, "seam", x.roofCol, { m: wm, tex: wt, col: wc });
    ridge = yW + f.hw * 0.3 + 0.2;
  }
  const [front, right, back, left] = fc;
  const L = front.len, A = k.atlas.cell;
  // 正面の壁
  const ft = r(2);
  const fk: WallKind = ft < 0.6 ? "mortar" : ft < 0.82 ? "tilewall" : "lap";
  const fcol = fk === "tilewall" ? pick(TILEWALL, b.seed) : pick(FACADE, b.seed);
  const fm = k.out[fk], ftex = k.tex[fk];
  const yTop = Math.min(yW + 2.3, Math.max(yW + 0.9, ridge + 0.25));
  const fp = on(front, L / 2, 0.06, (b.base + yTop) / 2);
  fm.box(fp, front.u, front.n, L + 0.16, yTop - b.base, 0.12, fcol, ftex);
  const capCol = r(3) < 0.5 ? C_DARK : shade(fcol, 0.75);
  fbox(k.out.trim, front, -0.16, L + 0.16, yTop, yTop + 0.12, -0.04, 0.24, capCol, true);
  if (r(4) < 0.3 && L > 5) {
    // 中央を一段高くする
    const cp = on(front, L / 2, 0.06, yTop + 0.37);
    fm.box(cp, front.u, front.n, L * 0.5, 0.5, 0.12, fcol, ftex);
    fbox(k.out.trim, front, L * 0.25 - 0.08, L * 0.75 + 0.08, yTop + 0.62, yTop + 0.72, -0.04, 0.24, capCol, true);
  }
  const off = 0.12 + 0.03;
  const sign = signOf(b);
  if (b.floors >= 2) {
    // 2 階の窓と、階の境の帯
    const cell = r(5) < 0.35 ? A.wood : r(5) < 0.7 ? A.winA : A.bldg;
    const n = Math.max(2, Math.floor(L / 2.5)), step = L / n;
    const sash = b.floors === 2 && cell !== A.bldg;
    const sillTop = y0 + (sash ? 4.15 : 3.62);
    const sillColor = sash ? shade(C_STEEL, 0.85) : capCol;
    fbox(k.out.trim, front, -0.06, L + 0.06, sillTop - (sash ? 0.18 : 0.12), sillTop, 0.12, sash ? 0.32 : 0.2, sillColor, true);
    const windowWidth = sash ? Math.min(1.95, step * 0.75) : 1.3;
    for (let i = 0; i < n; i++) pic(k, front, step * (i + 0.5) - windowWidth / 2, y0 + 4.15, windowWidth, 1.5, cell, i % 2 === 0, off);
    signBand(k, front, 0.3, L - 0.3, y0 + 2.75, 0.68, 0.14 + 0.12, sign);
  } else {
    // 平屋: 立ち上げた壁に大きな看板
    signBand(k, front, 0.3, L - 0.3, y0 + 2.9, Math.min(1.0, yTop - y0 - 3.1), 0.14 + 0.12, sign);
  }
  shopGlass(k, { ...front, p0: on(front, 0, 0.12, 0) }, 0.4, L - 0.4, y0 + 0.08, b.seed, r(6) < 0.16, true);
  if (r(7) < 0.45) tent(k, front, 0.25, L - 0.25, y0 + 2.74, 1.15, pick(TENT, b.seed >> 3));
  if (sign < 16 && r(8) < 0.4 && b.floors >= 2) sideSign(k, front, r(9) < 0.5 ? 0.3 : L - 0.3, y0 + 3.8, y0 + 6.0, 0.55, sign);
  // 横と裏
  for (const s of [right, left]) if (b.floors >= 2) row(k, s, s.len * 0.35, s.len - 1, y0 + 4.3, 1.2, 1.0, 5, A.winA, b.seed + 12, 0.4);
  pic(k, back, 0.6, y0 + 0.1, 0.9, 2.05, A.doorApt);
  row(k, back, 2, back.len - 0.5, y0 + 1.1, 1.4, 1.05, 3, A.winA, b.seed + 14, 0.2);
  if (b.floors >= 2) row(k, back, 0.5, back.len - 0.5, y0 + 4.3, 1.4, 1.05, 2.8, A.winA, b.seed + 15, 0.2);
  if (r(10) < 0.55) tank(k, back, back.len - 1.1, y0, b.seed);
  if (r(11) < 0.3) chimney(k, r(12) < 0.5 ? right : left, f.hd * 1.3, b.base, yW + f.hw * 0.3 + 0.8);
}

/** 木造の古い商店: 平入りの屋根、庇、木のガラス戸 */
function oldShop(x: Ctx) {
  const { k, b, f, fc, r, y0, yW } = x;
  const t = r(1);
  const wk: WallKind = t < 0.45 ? "lap" : t < 0.75 ? "plaster" : "cedar";
  const wc = wk === "lap" ? pick(LAP, b.tone) : wk === "plaster" ? pick(OLD_MORTAR, b.tone) : pick(CEDAR, b.tone);
  const wm = k.out[wk], wt = k.tex[wk];
  if (wk === "cedar" && b.floors >= 2) {
    // 2 階建ての杉板の店は、正面を塗り壁にして木の窓枠を見せ、横と裏は杉板のまま。
    band(k.out.plaster, fc[0], 0, fc[0].len, b.base, yW, 0, pick(OLD_MORTAR, b.tone), k.tex.plaster);
    for (const face of fc.slice(1)) band(wm, face, 0, face.len, b.base, yW, 0, wc, wt);
  } else walls(wm, f, b.base, yW, wc, wt);
  const pitch = x.roofKind === "tile" ? 0.5 : 0.45;
  gableRoof(k, f.c, f.U, f.hw, f.hd, yW, pitch, 0.5, 0.2, x.roofKind, x.roofCol, { m: wm, tex: wt, col: wc });
  const [front, right, back, left] = fc;
  const L = front.len, A = k.atlas.cell;
  const sign = signOf(b);
  const two = b.floors >= 2;
  // 1 階: 木のガラス戸を並べる
  const n = Math.max(2, Math.floor((L - 0.5) / 1.95)), step = (L - 0.5) / n;
  const shut = r(2) < 0.14;
  for (let i = 0; i < n; i++) pic(k, front, 0.25 + step * i + 0.04, y0 + 0.1, step - 0.08, 2.35, shut ? A.shutter : A.shopWood, i % 2 === 1);
  if (two) {
    pent(k, front, -0.2, L + 0.2, y0 + 3.05, 0.95, 0.28, x.roofKind, x.roofCol);
    signBand(k, front, L / 2 - 1.45, L / 2 + 1.45, y0 + 3.12, 0.6, 0.1, sign);
    row(k, front, 0.4, L - 0.4, y0 + 3.95, 1.5, 1.15, 2.3, A.wood, b.seed + 3);
  } else signBand(k, front, 0.4, L - 0.4, y0 + 2.6, 0.62, 0.12, sign);
  if (r(3) < 0.35) {
    // のれん（無地の布）
    const a = 0.25 + step * Math.floor(n / 2);
    k.out.trim.quad2([on(front, a + 0.1, 0.09, y0 + 1.95), on(front, a + step - 0.1, 0.09, y0 + 1.95), on(front, a + step - 0.1, 0.09, y0 + 2.45), on(front, a + 0.1, 0.09, y0 + 2.45)], [[0, 0], [1, 0], [1, 1], [0, 1]], pick(TENT, b.seed >> 4));
  }
  for (const s of [right, left]) row(k, s, s.len * 0.4, s.len - 0.8, y0 + 1.1, 1.3, 1.05, 4.5, A.wood, b.seed + 5, 0.4);
  pic(k, back, 0.6, y0 + 0.1, 0.9, 2.05, A.doorSlide);
  row(k, back, 2, back.len - 0.5, y0 + 1.0, 1.5, 1.1, 2.8, A.wood, b.seed + 6, 0.2);
  if (two) row(k, back, 0.5, back.len - 0.5, y0 + 3.9, 1.5, 1.1, 2.8, A.wood, b.seed + 7, 0.2);
  if (r(4) < 0.6) tank(k, back, back.len - 1.1, y0, b.seed);
  if (r(5) < 0.6) chimney(k, r(6) < 0.5 ? right : left, f.hd * (0.6 + 0.6 * r(7)), b.base, yW + f.hd * pitch + 0.7);
}

/** テナントビル（3〜5 階）: 1 階の店、階ごとの窓と看板、積み重ねた袖看板 */
function tenant(x: Ctx) {
  const { k, b, f, fc, r, y0, yW } = x;
  const wk: WallKind = r(1) < 0.5 ? "tilewall" : "mortar";
  const wc = wk === "tilewall" ? pick(TILEWALL, b.tone + 1) : pick(RC, b.tone);
  const wm = k.out[wk], wt = k.tex[wk];
  walls(wm, f, b.base, yW, wc, wt);
  flatRoof(k, f, yW, 0.6, wm, wt, shade(wc, 0.64), C_ALUMI);
  const stairLeft = r(2) < 0.5;
  rooftop(k, f, yW + 0.6, wm, wt, wc, true, r(3) < 0.5, stairLeft ? -1 : 1);
  const [front, right, back, left] = fc;
  const L = front.len, A = k.atlas.cell;
  const h1 = 3.6, fh = (b.h - h1) / Math.max(1, b.floors - 1);
  const sign = signOf(b);
  // 1 階: 上の階への入口と、店
  const e0 = stairLeft ? 0.3 : L - 1.5;
  pic(k, front, e0, y0 + 0.08, 1.2, 2.25, A.doorGlass);
  fbox(k.out.trim, front, e0 - 0.25, e0 + 1.45, y0 + 2.42, y0 + 2.76, 0, 1.25, C_ALUMI, true);
  const s0 = stairLeft ? 1.8 : 0.35, s1 = stairLeft ? L - 0.35 : L - 1.8;
  shopGlass(k, front, s0, s1, y0 + 0.08, b.seed, r(4) < 0.14);
  signBand(k, front, s0 - 0.1, s1 + 0.1, y0 + 2.8, 0.7, 0.16, sign);
  if (r(5) < 0.3) tent(k, front, s0, s1, y0 + 2.78, 1.1, pick(TENT, b.seed >> 3));
  // 上の階
  const wkind = r(6);
  for (let fl = 1; fl < b.floors; fl++) {
    const y = y0 + h1 + (fl - 1) * fh;
    if (wkind < 0.4) row(k, front, 0.35, L - 0.35, y + 0.95, 2.6, 1.45, 2.9, A.ribbon, b.seed + fl);
    else row(k, front, 0.4, L - 0.4, y + 0.95, 1.5, 1.4, 2.2, r(30 + fl) < 0.35 ? A.winFilm : A.bldg, b.seed + fl);
    if (r(40 + fl) < 0.45) signBand(k, front, L * 0.18, L * 0.82, y + 0.16, 0.56, 0.1, (sign + fl * 7) % 32);
    // 袖看板（入口と反対の角）
    sideSign(k, front, stairLeft ? L - 0.25 : 0.25, y + 0.45, y + 0.45 + Math.min(2.4, fh - 0.5), 0.6, (sign + fl * 3) % 16);
  }
  // 横: 階段室の小窓の列。裏: 窓と室外機
  const st = stairLeft ? left : right;
  for (let fl = 1; fl < b.floors; fl++) {
    const y = y0 + h1 + (fl - 1) * fh;
    pic(k, st, stairLeft ? st.len - 2.2 : 1.0, y + 1.2, 1.1, 0.9, A.small);
    row(k, back, 0.5, L - 0.5, y + 0.95, 1.5, 1.4, 2.6, A.bldg, b.seed + 50 + fl, 0.15);
    if (r(60 + fl) < 0.6) acUnit(k, back, 1 + (L - 2) * r(70 + fl), y0 + 0.05);
  }
  pic(k, back, L - 1.5, y0 + 0.1, 0.9, 2.05, A.doorApt);
}

/** 平屋の貸店舗: 店が横に並び、1 軒ごとに看板 */
function strip(x: Ctx) {
  const { k, b, f, fc, r, y0, yW } = x;
  const wk: WallKind = r(1) < 0.5 ? "siding" : "mortar";
  const wc = wk === "siding" ? pick(SIDING, b.tone) : pick(RC, b.tone);
  const wm = k.out[wk], wt = k.tex[wk];
  walls(wm, f, b.base, yW, wc, wt);
  flatRoof(k, f, yW, 0.3, wm, wt, wc, C_DARK);
  const [front, , back] = fc;
  const L = front.len, A = k.atlas.cell;
  const n = Math.max(2, Math.round(L / 6)), uw = L / n;
  const sign = signOf(b);
  for (let i = 0; i < n; i++) {
    const a = i * uw;
    const frontage = (sign + i) % 2 === 0 ? A.shopA : A.shopB;
    shopGlass(k, front, a + 0.35, a + uw - 0.35, y0 + 0.08, b.seed + i * 11, r(10 + i) < 0.15, false, frontage);
    signBand(k, front, a + 0.12, a + uw - 0.12, y0 + 2.85, Math.min(0.95, yW - y0 - 2.95), 0.2, (sign + i * 9) % 32);
    pic(k, back, L - a - uw + 0.8, y0 + 0.1, 0.9, 2.05, A.doorApt);
    if (r(20 + i) < 0.7) acUnit(k, back, L - a - uw + 2.6, y0 + 0.05);
  }
  // 店の前のひさし（通し）
  fbox(k.out.trim, front, 0, L, y0 + 2.7, y0 + 2.82, 0, 1.2, C_DARK, true);
}


/** オフィスビルの壁: ガラスの壁の色（青みの灰・緑みの灰）と、窓の帯の間の壁（タイル・塗り） */
const GLASS_WALL = ["#4c5f6b", "#5a6b70", "#465868", "#55665f", "#3f4f5a", "#6a7b86", "#3b4650"].map(hex);
const OFFICE_TILE = ["#c9c1b2", "#b5aea2", "#d8d3c8", "#8f8a82", "#a7998a", "#e2ded4", "#6f6a64", "#b9b2a6"].map(hex);
/** ガラスの壁の窓に掛ける色（空を映す青み） */
const GLASS_TINT: Rgb = [0.78, 0.88, 0.98];
/** 方立て（ガラスの壁の縦の枠）・ルーバーの色 */
const MULLION = ["#c9ccce", "#3a3f44", "#8c9094", "#e4e2dc"].map(hex);

/**
 * 面の a0〜a1 を、すき間 gap の窓で埋める（横長の窓の帯・ガラスの壁）。1 枚の幅は pitch に近い長さ。
 * 窓の数が多くなり過ぎないよう、1 枚は 2.4m 以上にする（三角形を増やさない）。区切りの位置を返す
 */
function fill(k: Kit, fc: Face, a0: number, a1: number, y: number, h: number, pitch: number, gap: number, cell: Rect, tint: Rgb = WHITE): number[] {
  if (a1 - a0 < 1.2 || h < 0.4) return [];
  const n = Math.max(1, Math.round((a1 - a0) / Math.max(2.4, pitch)));
  const step = (a1 - a0) / n;
  const cuts: number[] = [];
  for (let i = 0; i < n; i++) pic(k, fc, a0 + step * i + gap / 2, y, step - gap, h, cell, false, 0.035, tint);
  for (let i = 0; i <= n; i++) cuts.push(a0 + step * i);
  return cuts;
}

type OfficeFace = "band" | "glass" | "grid" | "fin";

interface OfficeLook {
  kind: OfficeFace;
  wm: Kit["out"]["mortar"];
  wt: number;
  solid: Rgb;
  glassCol: Rgb;
  mull: Rgb;
  cell: Rect;
  /** 窓の帯の上の庇（band の一部） */
  shade: boolean;
}

/**
 * オフィスビルの一段（地上 h1 の上の fl0〜fl1 階。fl は 1 が 2 階）の壁と窓。
 * band: 横長の窓の帯と、帯の間の壁（タイルか塗り）。一部は窓の上に庇
 * glass: ガラスの壁（階の境の帯と、縦の方立て）
 * grid: 柱の間の窓（縦の柱を壁から出す）
 * fin: 縦長の窓と、窓の間に立つ縦のルーバー（アルミの板）
 */
function officeTier(k: Kit, f: Fr, yOf: (fl: number) => number, fl0: number, fl1: number, look: OfficeLook, wallFrom: number) {
  const { kind, wm, wt, solid, glassCol, mull, cell } = look;
  const yA = yOf(fl0), yB = yOf(fl1);
  if (kind === "glass") {
    walls(wm, f, wallFrom, yA, solid, wt);
    walls(k.out.trim, f, yA, yB, glassCol, 1);
  } else walls(wm, f, wallFrom, yB, solid, wt);
  for (const s of faces(f)) {
    for (let fl = fl0; fl < fl1; fl++) {
      const y = yOf(fl), fh = yOf(fl + 1) - y;
      if (kind === "band") {
        fill(k, s, 0.5, s.len - 0.5, y + fh * 0.3, fh * 0.55, 3.2, 0.1, cell);
        if (look.shade) fbox(k.out.trim, s, 0.2, s.len - 0.2, y + fh * 0.86, y + fh * 0.9, 0, 0.55, shade(solid, 0.92), true);
      } else if (kind === "glass") {
        const cuts = fill(k, s, 0.15, s.len - 0.15, y + 0.12, fh - 0.24, 3.0, 0.06, cell, GLASS_TINT);
        if (fl === fl0) for (const a of cuts) fbox(k.out.trim, s, a - 0.05, a + 0.05, yA, yB, 0, 0.16, mull);
        fbox(k.out.trim, s, 0, s.len, y - 0.1, y + 0.1, 0, 0.06, shade(glassCol, 0.8));
      } else if (kind === "fin") {
        const cuts = fill(k, s, 0.6, s.len - 0.6, y + fh * 0.12, fh * 0.76, 2.4, 0.35, cell);
        if (fl === fl0) for (const a of cuts) fbox(k.out.trim, s, a - 0.06, a + 0.06, yA, yB, 0, 0.6, mull);
      } else fill(k, s, 0.9, s.len - 0.9, y + fh * 0.22, fh * 0.62, 2.6, 0.7, cell);
    }
    // 柱の間の窓: 角と間の縦の柱を壁から少し出す
    if (kind === "grid") {
      const n = Math.max(1, Math.round((s.len - 1.8) / 7.5));
      for (let i = 0; i <= n; i++) {
        const a = 0.45 + ((s.len - 0.9) * i) / n;
        fbox(wm, s, a - 0.45, a + 0.45, yA, yB, 0, 0.25, solid);
      }
    }
  }
}

/**
 * オフィスビル（6〜28 階。島のオフィス街と、建て替えで高くなった所。島の草案 15.26・町並みの草案 4 章）。看板・袖看板は付けない。
 * - 壁は 4 通り（officeTier）
 * - 形: 箱のまま、低層部（2〜4 階）の上に一回り細い塔が載る形（大きく高い物）、上の 2 階を下げた形
 * - 1 階: ガラスのロビーと風除室、柱の並ぶ吹きさらし（1 階の壁を奥へ下げる）、店（印の「1 階が店」の物）
 * - 屋上: 設備を囲うルーバーの壁か、高く立ち上げたガラスの枠か、冷却塔の箱。60m を超える物は航空障害灯、一部はアンテナ
 */
function office(x: Ctx) {
  const { k, b, f, r, y0, yW } = x;
  const t = r(1);
  const kind: OfficeFace = t < 0.3 ? "band" : t < 0.56 ? "glass" : t < 0.78 ? "grid" : "fin";
  const wk: WallKind = r(2) < 0.55 ? "tilewall" : "mortar";
  const solid = wk === "tilewall" ? pick(OFFICE_TILE, b.tone + (b.seed % 3)) : pick(RC, b.tone);
  const A = k.atlas.cell;
  const look: OfficeLook = {
    kind,
    wm: k.out[wk],
    wt: k.tex[wk],
    solid,
    glassCol: pick(GLASS_WALL, b.tone + (b.seed % 5)),
    mull: pick(MULLION, b.seed >> 3),
    cell: kind === "grid" ? (r(4) < 0.5 ? A.bldg : A.tallA) : kind === "fin" ? (r(4) < 0.5 ? A.tallA : A.bldg) : r(4) < 0.6 ? A.ribbon : A.bldg,
    shade: kind === "band" && r(11) < 0.5,
  };
  const h1 = Math.min(4.4, b.h * 0.5);
  const up = Math.max(1, b.floors - 1);
  const fh = (b.h - h1) / up;
  const yOf = (fl: number) => (fl <= 0 ? y0 : y0 + h1 + (fl - 1) * fh);
  // 形
  const big = f.hw >= 11 && f.hd >= 9;
  const podium = big && b.floors >= 10 && r(7) < 0.6 ? 2 + Math.floor(r(8) * 3) : 0;
  const stepTop = !podium && b.floors >= 9 && r(9) < 0.4 ? 2 : 0;
  const colonnade = !b.shop && f.hd >= 7 && r(10) < 0.4;
  const side = r(3) < 0.5 ? -1 : 1;
  // 1 階の壁（吹きさらしは正面を 2m 奥へ）
  const deep = colonnade ? 2.0 : 0;
  const gf: Fr = deep ? { ...f, c: at(f, 0, -deep / 2, 0), hd: f.hd - deep / 2 } : f;
  walls(look.wm, gf, b.base, y0 + h1, solid, look.wt);
  // 塔の部分の外形
  let top: Fr = f;
  if (podium) {
    // 低層部（2 階〜podium 階）: 低層部の屋上は緑の庭と縁の手すり
    officeTier(k, f, yOf, 1, podium, look, y0 + h1);
    const yP = yOf(podium);
    flatRoof(k, f, yP, 1.0, look.wm, look.wt, solid, C_SLAB);
    k.out.trim.box(v3(f.c.x, yP + 0.12, f.c.z), f.U, f.F, 2 * f.hw - 1, 0.1, 2 * f.hd - 1, hex("#6d8a5c"));
    const ins = Math.min(5, f.hw * 0.25, f.hd * 0.3);
    top = { ...f, c: at(f, 0, -ins * 0.3, 0), hw: f.hw - ins, hd: f.hd - ins * 0.85 };
    officeTier(k, top, yOf, podium, b.floors, look, yP);
  } else if (stepTop) {
    officeTier(k, f, yOf, 1, b.floors - stepTop, look, y0 + h1);
    const yS = yOf(b.floors - stepTop);
    flatRoof(k, f, yS, 1.1, look.wm, look.wt, solid, C_SLAB);
    top = { ...f, c: at(f, 0, -1.2, 0), hw: f.hw - 2.2, hd: f.hd - 1.8 };
    officeTier(k, top, yOf, b.floors - stepTop, b.floors, look, yS);
  } else officeTier(k, f, yOf, 1, b.floors, look, y0 + h1);
  // 屋上
  const cr = r(12);
  const crown = b.floors >= 8 ? (cr < 0.4 ? "screen" : cr < 0.65 ? "frame" : "plain") : "plain";
  if (crown === "frame") {
    // 高く立ち上げたガラスの枠（屋上の設備を隠す）
    walls(look.wm, top, yW, yW + 0.9, solid, look.wt);
    walls(k.out.trim, top, yW + 0.9, yW + 3.2, shade(look.glassCol, 1.12), 1);
    k.out.trim.box(v3(top.c.x, yW + 0.12, top.c.z), top.U, top.F, 2 * top.hw - 0.2, 0.2, 2 * top.hd - 0.2, hex("#8d8c88"));
    for (const s of faces(top)) fbox(k.out.trim, s, -0.05, s.len + 0.05, yW + 3.2, yW + 3.3, -0.25, 0.05, look.mull, true);
  } else {
    flatRoof(k, top, yW, 0.9, look.wm, look.wt, solid, hex("#8d8c88"));
    rooftop(k, top, yW + 0.9, look.wm, look.wt, solid, true, false, side);
  }
  if (crown === "screen") {
    // 設備を囲うルーバーの壁（屋上の真ん中）
    const sf: Fr = { ...top, c: at(top, side * top.hw * 0.15, -top.hd * 0.1, 0), hw: top.hw * 0.55, hd: top.hd * 0.55 };
    walls(k.out.trim, sf, yW + 0.9, yW + 4.3, hex("#8f9396"), 1);
    for (const s of faces(sf)) fill(k, s, 0.1, s.len - 0.1, yW + 1.0, 3.2, 2.6, 0.08, A.vent, [0.85, 0.87, 0.88]);
    k.out.trim.box(v3(sf.c.x, yW + 4.35, sf.c.z), sf.U, sf.F, 2 * sf.hw + 0.1, 0.1, 2 * sf.hd + 0.1, C_DARK);
  } else if (crown === "plain") {
    k.out.trim.box(at(top, -side * (top.hw * 0.35), -top.hd * 0.25, yW + 0.9 + 0.9), top.U, top.F, Math.min(4, top.hw), 1.8, Math.min(3, top.hd), hex("#b9bdbe"));
  }
  if (b.h > 55) aviation(k, top, yW + (crown === "frame" ? 3.3 : crown === "screen" ? 4.4 : 1.0));
  if (b.floors >= 14 && r(13) < 0.35) {
    // 通信のアンテナ
    const p = at(top, side * top.hw * 0.5, top.hd * 0.4, 0);
    k.out.trim.box(v3(p.x, yW + 6, p.z), top.U, top.F, 0.25, 12, 0.25, hex("#c9c6c0"));
    k.out.trim.box(v3(p.x, yW + 9, p.z), top.U, top.F, 1.2, 0.12, 1.2, hex("#c9c6c0"));
  }
  const [front, right, back, left] = faces(f);
  const gfc = faces(gf);
  const L = front.len;
  // 1 階と 2 階の境の帯（石張りの軒）
  for (const s of faces(f)) fbox(k.out.trim, s, -0.05, s.len + 0.05, y0 + h1 - 0.45, y0 + h1, 0, 0.18, C_SLAB, true);
  if (deep) {
    // 吹きさらし: 2 階の床の下（軒裏）と、正面の柱の並び
    fbox(k.out.trim, front, 0, L, y0 + h1 - 0.5, y0 + h1, -deep, 0, C_SLAB, true);
    const n = Math.max(2, Math.round(L / 7));
    for (let i = 0; i <= n; i++) {
      const a = Math.min(L - 0.35, Math.max(0.35, (L * i) / n));
      fbox(look.wm, front, a - 0.35, a + 0.35, y0, y0 + h1 - 0.45, -0.7, 0, solid);
    }
  }
  const gfront = gfc[0];
  if (b.shop) {
    // 1 階が店: 端にビルの入口、ほかは店の正面と看板の帯
    const e0 = side < 0 ? 0.4 : L - 2.4;
    pic(k, front, e0, y0 + 0.08, 2.0, 2.4, A.doorGlass);
    fbox(k.out.trim, front, e0 - 0.2, e0 + 2.2, y0 + 2.6, y0 + 2.72, 0, 1.2, C_ALUMI, true);
    const s0 = side < 0 ? 3.0 : 0.4, s1 = side < 0 ? L - 0.4 : L - 3.0;
    // 長い 1 階の店は、入口を 1 つにして残りを陳列の窓にする。
    const shopWidth = s1 - s0;
    const closed = r(5) < 0.1;
    if (shopWidth >= 18 && !closed) {
      const split = side < 0 ? s0 + shopWidth * 0.38 : s1 - shopWidth * 0.38;
      const [u0, v0, u1, v1] = A.shopA;
      const display: Rect = [u0, v0, (u0 + u1) / 2, v1];
      pic(k, front, s0, y0 + 0.08, split - s0, 2.55, side < 0 ? A.shopB : display);
      pic(k, front, split, y0 + 0.08, s1 - split, 2.55, side < 0 ? display : A.shopB);
    } else {
      shopGlass(k, front, s0, s1, y0 + 0.08, b.seed, closed);
    }
    signBand(k, front, s0 - 0.1, s1 + 0.1, y0 + 2.85, 0.7, 0.16, signOf(b));
  } else {
    // ロビー: ガラスを並べ、真ん中に風除室と庇
    const lobbyPanels = k.out.atlas;
    const lobbyStart = lobbyPanels.pos.length;
    fill(k, gfront, 0.4, L - 0.4, y0 + 0.08, Math.min(3.4, h1 - 0.7), 1.8, 0.12, A.glassPanel);
    // ロビーのガラスは、上に明るい空、下に暗い路面を映す（頂点の色だけ）。
    for (let i = lobbyStart; i < lobbyPanels.pos.length; i += 3) {
      const upper = lobbyPanels.pos[i + 1] > y0 + 1;
      lobbyPanels.col[i] *= upper ? 1.35 : 0.45;
      lobbyPanels.col[i + 1] *= upper ? 1.55 : 0.55;
      lobbyPanels.col[i + 2] *= upper ? 1.65 : 0.60;
    }
    vestibule(k, gfront, L / 2, y0, 0.12, 3.2, 1.8);
    if (!deep) fbox(k.out.trim, front, L / 2 - 3.2, L / 2 + 3.2, y0 + h1 - 0.95, y0 + h1 - 0.75, 0, 3.0, C_ALUMI, true);
    // 植え込みの箱
    if (r(14) < 0.6) for (const a of [1.2, L - 3.2]) fbox(k.out.trim, front, a, a + 2.0, y0, y0 + 0.6, deep + 0.6, deep + 1.6, hex("#56704a"));
  }
  // 横の 1 階は窓の帯、裏は通用口と室外機
  for (const s of [right, left]) fill(k, s, 1.0 + deep, s.len - 1.0, y0 + 1.0, 1.6, 3.2, 0.3, A.ribbon);
  pic(k, back, 1.0, y0 + 0.1, 0.95, 2.1, A.doorApt);
  fill(k, back, 3.0, L - 1.0, y0 + 1.0, 1.6, 3.2, 0.3, A.ribbon);
  for (let i = 0; i < 3; i++) if (r(60 + i) < 0.7) acUnit(k, back, 2.2 + (L - 4) * r(70 + i), y0 + 0.05);
}

/** 工事の進み具合（0〜1）→ 足場の高さの割合。はじめの 2 割は解体と基礎（足場なし） */
export const siteHeight = (t: number): number => (t < 0.22 ? 0 : Math.min(1, (t - 0.22) / 0.7));

/**
 * タワークレーンの置き方（建物の中心から、幅の向き u・正面の向き v。町並みの草案 3 章）。
 * 建物の周り（4m まで）と敷地の重なる所に柱を立て、腕はその長い方の辺に沿わせる。
 * 腕の先（柱から sgn の向きへ len）も釣り合いの腕（反対へ back）もその中に収め、道路や隣の上へ出さない
 */
export function craneLayout(hw: number, hd: number, L: { u0: number; u1: number; v0: number; v1: number }, r3: number, r4: number) {
  const gu0 = Math.max(L.u0 + 0.2, -hw - 4), gu1 = Math.min(L.u1 - 0.2, hw + 4);
  const gv0 = Math.max(L.v0 + 0.2, -hd - 4), gv1 = Math.min(L.v1 - 0.2, hd + 4);
  const cu = (gu0 + gu1) / 2, cv = (gv0 + gv1) / 2, gw = (gu1 - gu0) / 2, gd = (gv1 - gv0) / 2;
  const cs = r3 < 0.5 ? -1 : 1;
  const alongU = gw > gd * 1.2 ? true : gd > gw * 1.2 ? false : r4 < 0.5;
  const span = 2 * (alongU ? gw : gd);
  const back = Math.min(9, Math.max(3, span * 0.22));
  const mast = back + 0.6;
  const len = Math.min(40, Math.max(4, span - 0.6 - mast));
  // 腕は、幅の向きなら柱の側の反対へ、奥行きの向きなら道路の側へ
  return alongU
    ? { alongU, u: cu + cs * (gw - mast), v: cv - gd + 2.2, sgn: -cs, len, back }
    : { alongU, u: cu + cs * (gw - 2.2), v: cv - gd + mast, sgn: 1, len, back };
}

/**
 * 工事中の敷地（町並みの草案 3 章）: 敷地の縁の仮囲い（白い鋼板と色の帯、正面にゲート、工事のお知らせの板）、
 * はじめは解体と基礎（重機と土の山）、その後は養生シートで覆った足場が進み具合の高さまで。5 階以上はタワークレーン
 */
function site(x: Ctx) {
  const { k, b, f, r, y0 } = x;
  const m = k.out.trim;
  const t = b.site ?? 0;
  // 敷地の u は (cos, sin) の向き。f.U は正面の側で向きが変わる（front < 0 で逆）ので、f の向きに直す
  const L0 = b.lot ?? { u0: -f.hw - 1.5, u1: f.hw + 1.5, v0: -f.hd - 1.5, v1: f.hd + 1.5, walk: 4 };
  const L = b.front < 0 ? { ...L0, u0: -L0.u1, u1: -L0.u0 } : L0;
  const fr: Fr = { ...f, c: at(f, (L.u0 + L.u1) / 2, (L.v0 + L.v1) / 2, 0), hw: (L.u1 - L.u0) / 2 - 0.2, hd: (L.v1 - L.v0) / 2 - 0.2 };
  const stripe = pick(["#2f6b4f", "#2c5a8c", "#c9a227", "#3d4f6b"].map(hex), b.seed);
  const white = hex("#e8e9e4");
  const fh = 3.0;
  const front = faces(fr)[0];
  for (const s of faces(fr)) {
    const gate = s === front && s.len > 8;
    const g0 = s.len / 2 - 2.6, g1 = s.len / 2 + 2.6;
    for (const [a0, a1] of gate ? [[0, g0], [g1, s.len]] : [[0, s.len]]) {
      fbox(m, s, a0, a1, y0 - 0.3, y0 + fh, -0.06, 0, white);
      fbox(m, s, a0, a1, y0 + fh - 0.45, y0 + fh - 0.2, 0, 0.02, stripe);
    }
    if (gate) {
      // ゲート（蛇腹の門。灰色）とお知らせの板
      fbox(m, s, g0, g1, y0 - 0.1, y0 + fh - 0.3, -0.5, -0.4, hex("#a9adb0"));
      fbox(m, s, g0 - 2.2, g0 - 0.6, y0 + 1.0, y0 + 2.1, 0, 0.04, hex("#f4f4ef"));
      fbox(m, s, g0 - 2.2, g0 - 0.6, y0 + 1.95, y0 + 2.1, 0.04, 0.06, stripe);
    }
  }
  const hp = siteHeight(t);
  if (hp <= 0) {
    // 解体と基礎: 掘った土の山と重機（ショベルカー）
    const p = at(f, f.hw * 0.3 * (r(1) < 0.5 ? -1 : 1), 0, 0);
    m.box(v3(p.x, y0 + 0.8, p.z), f.U, f.F, Math.min(6, f.hw), 1.6, Math.min(5, f.hd), hex("#7d6a55"));
    const q = at(f, -f.hw * 0.3, f.hd * 0.3, 0);
    m.box(v3(q.x, y0 + 0.5, q.z), f.U, f.F, 2.4, 0.9, 3.2, hex("#3a3a38"));
    m.box(v3(q.x, y0 + 1.6, q.z), f.U, f.F, 2.2, 1.4, 2.4, hex("#e0b12a"));
    const arm = at(f, -f.hw * 0.3 + 1.8, f.hd * 0.3 + 1.2, 0);
    m.box(v3(arm.x, y0 + 2.2, arm.z), f.U, f.F, 0.4, 0.4, 3.4, hex("#e0b12a"));
    return;
  }
  // 足場と養生シート（建物の外形 + 0.8m）。上は開いていて、中の躯体（コンクリートか、家は木の骨組み）が見える。階ごとの足場の板の帯
  const H = Math.max(3.6, b.h * hp + 1.2);
  const sf: Fr = { ...f, hw: f.hw + 0.8, hd: f.hd + 0.8 };
  const sheet = r(2) < 0.6 ? hex("#c9ccc6") : hex("#7f9c86");
  const wood = b.style === "house" || b.style === "oldhouse" || b.style === "shop" || b.style === "oldshop";
  const core = wood ? hex("#c9a878") : hex("#a9a8a2");
  m.box(v3(f.c.x, y0 + (H - 1.2) / 2, f.c.z), f.U, f.F, 2 * f.hw, H - 1.2, 2 * f.hd, core);
  const step = b.floors > 2 ? 3.2 : 2.6;
  for (const s of faces(sf)) {
    fbox(m, s, 0, s.len, y0, y0 + H, -0.05, 0, sheet);
    for (let y = y0 + step; y < y0 + H - 0.3; y += step) fbox(m, s, -0.02, s.len + 0.02, y - 0.12, y + 0.05, 0, 0.05, hex("#6f7276"));
    // 角の支柱
    fbox(m, s, -0.06, 0.06, y0, y0 + H + 1.0, 0, 0.12, C_STEEL);
  }
  // 上の階の柱（シートの上に出る鉄骨）
  if (hp < 1) for (const [a, bb] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]]) m.box(at(f, a * (f.hw - 0.5), bb * (f.hd - 0.5), y0 + H - 1.2 + 1.5), f.U, f.F, 0.35, 3.0, 0.35, wood ? hex("#b8925f") : hex("#8a5a3c"));
  // タワークレーン
  if (b.floors >= 5) {
    const cr = craneLayout(f.hw, f.hd, L, r(3), r(4));
    const { alongU, len, back } = cr;
    const base = at(f, cr.u, cr.v, 0);
    const top = y0 + Math.max(H, b.h * 0.6) + 12;
    const yellow = hex("#e3b52b");
    m.box(v3(base.x, (y0 + top) / 2, base.z), f.U, f.F, 1.6, top - y0, 1.6, yellow);
    // 腕（運転室から敷地の中へ）
    const dir = alongU ? f.U : f.F;
    const sgn = cr.sgn;
    const jx = base.x + dir.x * sgn * (len / 2 - 0.4), jz = base.z + dir.z * sgn * (len / 2 - 0.4);
    const perp = alongU ? f.F : f.U;
    m.box(v3(jx, top + 0.6, jz), dir, perp, len + 0.8, 1.2, 1.2, yellow);
    // 釣り合いの腕と重り、運転室
    const cx = base.x - dir.x * sgn * (back / 2), cz = base.z - dir.z * sgn * (back / 2);
    m.box(v3(cx, top + 0.6, cz), dir, perp, back, 1.0, 1.4, yellow);
    m.box(v3(base.x - dir.x * sgn * (back - 1), top - 0.4, base.z - dir.z * sgn * (back - 1)), dir, perp, 2, 2.4, 2.2, hex("#8d8f8c"));
    m.box(v3(base.x, top + 2.4, base.z), dir, perp, 1.6, 2.4, 1.6, yellow);
    m.box(v3(base.x + perp.x * 1.4, top - 0.8, base.z + perp.z * 1.4), dir, perp, 1.8, 1.8, 1.3, hex("#f0efe8"));
    // 吊り下げのワイヤーと荷
    const hx = base.x + dir.x * sgn * (len * 0.55), hz = base.z + dir.z * sgn * (len * 0.55);
    const yl = y0 + H + 4;
    m.box(v3(hx, (yl + top) / 2, hz), dir, perp, 0.06, top - yl, 0.06, C_DARK);
    m.box(v3(hx, yl - 0.4, hz), dir, perp, 3.2, 0.8, 1.0, hex("#8a5a3c"));
  }
}
