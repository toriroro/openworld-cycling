// 会社の事務所（町並みの草案 5 章）: 経営している業者の事務所が、規模に合わせて町の建物を移っていく。
// - 家（配達員が 7 人に満たない間）: 本社の丁目（最初の営業所）の近くの家か、アパートの一室
// - フロア（7 人から）: 近くのテナントビル・オフィスビルの 1 フロア
// - 数フロア（20 人から）: 近くのオフィスビル（6 階以上）の何フロアか
// - 自社ビル（20 人以上で、売上 1 週の順位が島で 1 位）: 近くの大きい敷地に自社ビルを一棟建てる（工事の後に建つ）
// 入っている建物は、事務所のある間は建て替えない（入った日の建物のまま）。
// 決め方は加減乗除と hash だけ（モック仕様 4.2）。DOM・Three.js に依存しない。

import { BALANCE } from "./economy.ts";
import { fitStyle, lotBaseAt, type LotBase, lotNow, type LotNow, wallHeight } from "./townscape.ts";
import { BUILDING_REC, LOT_REC } from "./world/hokkaido.ts";

export type OfficeStage = "home" | "floor" | "floors" | "tower";
export const OFFICE_STAGES: readonly OfficeStage[] = ["home", "floor", "floors", "tower"];

/** 事務所の今（Company.office に保存する）。x, z は入っている敷地の元の記録の中心（記録の番号は頁の読み込みの順で変わるため） */
export interface CompanyOffice {
  stage: OfficeStage;
  x: number;
  z: number;
  /** 入った日（世界の日）。建物はこの日の物のまま。自社ビルはこの日から工事 */
  since: number;
}

/**
 * 決め事【初期値】
 * - staff: フロア・数フロアに移る配達員の数（業態を選べる人数と同じ。BALANCE.kindStaff）
 * - shrink: 人が減って、今の段の人数の半分を切ったら下の段へ移る（自社ビルは手放さない）
 * - reach: 本社の丁目の中心から探す距離 (m)
 * - tower: 自社ビルの階数（島の建て替えの上限 28 階より高い）・工事の日数（世界の日）・敷地に収まる最小の幅と奥行き・最大の幅と奥行き (m)
 */
export const OFFICE = {
  staff: { floor: BALANCE.kindStaff[0], floors: BALANCE.kindStaff[1] },
  shrink: 0.5,
  reach: { home: 300, floor: 700, floors: 900, tower: 1200 } as Record<OfficeStage, number>,
  tower: { floors: 30, siteDays: 28, minW: 20, minD: 16, maxW: 36, maxD: 26 },
};

/** 人数と順位から、移りたい段 */
export function officeGoal(staff: number, top: boolean): OfficeStage {
  if (top && staff >= OFFICE.staff.floors) return "tower";
  if (staff >= OFFICE.staff.floors) return "floors";
  if (staff >= OFFICE.staff.floor) return "floor";
  return "home";
}

/** 今の段から次の段（上へはすぐ移る。下へは人が今の段の半分を切った時だけ。自社ビルはそのまま） */
export function officeStage(prev: OfficeStage | null, staff: number, top: boolean): OfficeStage {
  const goal = officeGoal(staff, top);
  if (!prev || OFFICE_STAGES.indexOf(goal) >= OFFICE_STAGES.indexOf(prev)) return goal;
  if (prev === "tower") return prev;
  const need = prev === "floors" ? OFFICE.staff.floors : OFFICE.staff.floor;
  return staff < need * OFFICE.shrink ? goal : prev;
}

/** 段に合う建物か（今の建物） */
function suits(stage: OfficeStage, n: LotNow): boolean {
  if (n.vacant || n.site !== undefined) return false;
  if (stage === "home") return n.style === "house" || n.style === "apartment" || (n.style === "mansion" && n.floors <= 4);
  if (stage === "floor") return (n.style === "tenant" && n.floors >= 3) || n.style === "office";
  if (stage === "floors") return (n.style === "office" && n.floors >= 6) || (n.style === "tenant" && n.floors >= 5);
  return false;
}

/** 自社ビルの形（敷地に収まらなければ null） */
function towerFit(b: LotBase) {
  const f = fitStyle(b, "office", OFFICE.tower.floors, b.seed);
  if (!f || f.w < OFFICE.tower.minW || f.d < OFFICE.tower.minD) return null;
  // 塔は細めにする（正面の線はそのまま）
  const w = Math.min(f.w, OFFICE.tower.maxW);
  const d = Math.min(f.d, OFFICE.tower.maxD);
  return { ...f, w, d, dv: f.dv + (f.d - d) / 2 };
}

/** 元の記録の中心が (x, z) の敷地か */
export const sameLot = (b: { x: number; z: number }, o: { x: number; z: number }) => Math.abs(b.x - o.x) < 0.05 && Math.abs(b.z - o.z) < 0.05;

/**
 * 段に合う建物を、本社の丁目 (cx, cz) の近くから選ぶ（読み込んでいない頁の建物は選ばない）。
 * 家・フロアは近い順。自社ビルは敷地の広さを距離で割った値の大きい順。近くに無ければ島じゅうから近い物（それも無ければ null）
 */
export function pickOffice(stage: OfficeStage, data: Float32Array, lots: Float32Array, cx: number, cz: number, day: number): { x: number; z: number } | null {
  return pickWithin(stage, data, lots, cx, cz, day, OFFICE.reach[stage]) ?? pickWithin(stage, data, lots, cx, cz, day, Infinity);
}

function pickWithin(stage: OfficeStage, data: Float32Array, lots: Float32Array, cx: number, cz: number, day: number, reach: number): { x: number; z: number } | null {
  const n = Math.min(Math.floor(data.length / BUILDING_REC), Math.floor(lots.length / LOT_REC));
  let best: { x: number; z: number } | null = null;
  let bestScore = Infinity;
  for (let k = 0; k < n; k++) {
    const o = k * BUILDING_REC;
    const dx = data[o] - cx, dz = data[o + 1] - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 > reach * reach) continue;
    const b = lotBaseAt(data, lots, k);
    if (!b) continue;
    let score: number;
    if (stage === "tower") {
      if (b.zone !== "office" && b.zone !== "commercial") continue;
      const now = lotNow(b, day);
      if (now.vacant || now.site !== undefined) continue;
      const f = towerFit(b);
      if (!f) continue;
      score = -(f.w * f.d) / (1 + Math.sqrt(d2) / 400);
    } else {
      if (!suits(stage, lotNow(b, day))) continue;
      score = d2;
    }
    if (score < bestScore || (score === bestScore && best && (b.x < best.x || (b.x === best.x && b.z < best.z)))) {
      bestScore = score;
      best = { x: b.x, z: b.z };
    }
  }
  return best;
}

/** 事務所の入っている敷地の今（day の日）。自社ビルは工事の後に建つ。ほかは入った日の建物のまま */
export function officeLotNow(b: LotBase, office: CompanyOffice, day: number): LotNow {
  if (office.stage !== "tower") return lotNow(b, Math.min(day, office.since));
  const f = towerFit(b) ?? fitStyle(b, "office", OFFICE.tower.floors, b.seed);
  const seed = (b.seed ^ 0x5a17c0de) >>> 0;
  const now: LotNow = f
    ? { ...f, gen: -2, vacant: false, seed, rung: 0 }
    : { gen: -2, vacant: false, style: "office", floors: OFFICE.tower.floors, h: wallHeight("office", OFFICE.tower.floors), w: b.w, d: b.d, du: 0, dv: 0, roof: "flat", shop: false, seed, rung: 0 };
  const t = (day - office.since) / OFFICE.tower.siteDays;
  if (t < 1) now.site = t < 0 ? 0 : t;
  return now;
}

/** 記録 k の敷地（読み込んである物）を元の記録の中心で探す（無ければ −1） */
export function findLot(data: Float32Array, at: { x: number; z: number }): number {
  const n = Math.floor(data.length / BUILDING_REC);
  for (let k = 0; k < n; k++) if (sameLot({ x: data[k * BUILDING_REC], z: data[k * BUILDING_REC + 1] }, at)) return k;
  return -1;
}

/**
 * 事務所を今の規模に合わせる（段が替われば移る。移り先が見つからなければ今のまま）。
 * 段が上がる時、今の建物が次の段にも合えば移らない。保存する値（Company.office）を返す
 */
export function settleOffice(
  prev: CompanyOffice | null,
  staff: number,
  top: boolean,
  day: number,
  hq: { x: number; z: number },
  data: Float32Array,
  lots: Float32Array,
): CompanyOffice | null {
  const stage = officeStage(prev?.stage ?? null, staff, top);
  if (prev && prev.stage === stage) return prev;
  if (prev && stage !== "tower") {
    const k = findLot(data, prev);
    const b = k >= 0 ? lotBaseAt(data, lots, k) : null;
    if (b && suits(stage, lotNow(b, prev.since))) return { ...prev, stage };
  }
  const at = pickOffice(stage, data, lots, hq.x, hq.z, day);
  return at ? { stage, x: at.x, z: at.z, since: day } : prev;
}
