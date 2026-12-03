// NPC の業態（業態の草案 5 章、B-3）: NPC の業者は得意の業態（町の配達・島内の運輸・長距離・総合）を持つ。
// 便（長距離）と運輸の車を持てる数、配達員と営業所の上限は得意で決まる。業態ごとの手（運輸: 荷主の近くに出る・車を足す、
// 長距離: 入札の値を下げる・トラックを足す）もここに置く。順位の業態の札は今までどおり売上の割合で決まる（B5 a）。
// DOM に依存しない純粋な関数。乱数はハッシュで、分岐に関わる計算は加減乗除と sqrt・min・max だけ（モック 4.2）。
// economy.ts との循環を避けるため、economy.ts からは型だけを読む。

import type { Arena, Company, CompanyKind, EconomyState } from "./economy.ts";
import { idleTrucks } from "./hauls.ts";
import { isleShippers } from "./isle.ts";
import { pushNews } from "./news.ts";
import { hashString, hashUnit } from "./world/hash.ts";

export type Focus = "town" | "island" | "long" | "mixed";
export const FOCUS_LABELS: Record<Focus, string> = { town: "町の配達", island: "島内の運輸", long: "長距離", mixed: "総合" };
const FOCI: Focus[] = ["town", "island", "long", "mixed"];

/**
 * 得意ごとの決め事【初期値】（試算で直す）。hauls・isle は個人・中堅・大手ごとの便の数・運輸の車の上限（大きさは配達員と運転手の合計）、
 * startTrucks・startCars は開業の時に持つ 2 トン・軽バン、staffMax・depotMax は町の配達の配達員・営業所の上限、
 * lowShare は町の配達の取り分が低い日が続くと廃業する規則を使うか
 */
export const LINE_RULES: Record<Focus, { hauls: [number, number, number]; isle: [number, number, number]; startTrucks: [number, number, number]; startCars: [number, number, number]; staffMax: number; depotMax: number; lowShare: boolean }> = {
  town: { hauls: [0, 0, 0], isle: [0, 0, 0], startTrucks: [0, 0, 0], startCars: [0, 0, 0], staffMax: Infinity, depotMax: 8, lowShare: true },
  island: { hauls: [0, 0, 0], isle: [2, 4, 6], startTrucks: [0, 0, 0], startCars: [1, 2, 3], staffMax: 6, depotMax: 3, lowShare: false },
  long: { hauls: [1, 2, 3], isle: [0, 0, 0], startTrucks: [1, 2, 3], startCars: [0, 0, 0], staffMax: 6, depotMax: 2, lowShare: false },
  mixed: { hauls: [0, 1, 2], isle: [0, 1, 2], startTrucks: [0, 0, 0], startCars: [0, 0, 0], staffMax: Infinity, depotMax: 8, lowShare: true },
};

/**
 * 前の始めの 8 社（大手 2・中堅 3・個人 3 の順）の得意: 大手 2 社は総合、中堅は運輸 2・長距離 1、個人は町の配達（草案 5 章）。
 * 2026-12-03 から新しい経済は出前アプリ 4 つで始める（economy.ts の APP_LINEUP）。この並びは economy.ts の OLD_LINEUP に残す
 */
export const START_FOCUS: Focus[] = ["mixed", "mixed", "island", "island", "long", "town", "town", "town"];
/** 新しく出る業者は、この数に足りない得意に寄せる（総合は町の配達に数える） */
export const FOCUS_TARGET: Record<Exclude<Focus, "mixed">, number> = { town: 5, island: 2, long: 1 };

/** 業態ごとの手の数値【初期値】 */
export const LINE_HANDS = {
  /** 長距離: 入札に負けるたびに運賃の割合を下げる幅と下限、勝つと戻す */
  bidStep: 0.05,
  bidFloor: 0.85,
  /** 長距離: 空いた 2 トンを 1 台持っておく（入札の点が上がる）。1 日の確率 */
  spareTruck: 0.1,
  /** 運輸: 運べる数を超えた日がこの日数続いたら軽バンを足す */
  fullDays: 2,
  /** 運輸: 荷主の近くに営業所を出す 1 日の確率と、営業所からの距離（m）がこれより遠い荷主を狙う */
  reach: 0.05,
  reachM: 1200,
};

/** 業者の得意（前の保存の業者は、持っている物と大きさから決める） */
export function focusOf(c: Company): Focus {
  if (c.focus && FOCI.includes(c.focus)) return c.focus;
  if ((c.isleCars?.van ?? 0) + (c.isleCars?.kei ?? 0) > 0) return "island";
  if (c.hauls?.length) return "long";
  return "town";
}

/** 新しく出る業者の得意（足りない数のいちばん多い得意。同じなら町の配達・運輸・長距離の順） */
export function nextFocus(s: EconomyState): Focus {
  const n: Record<Exclude<Focus, "mixed">, number> = { town: 0, island: 0, long: 0 };
  for (const c of s.companies) {
    if (c.closed !== null || c.player) continue;
    const f = focusOf(c);
    n[f === "mixed" ? "town" : f]++;
  }
  let best: Exclude<Focus, "mixed"> = "town";
  for (const f of ["town", "island", "long"] as const) if (FOCUS_TARGET[f] - n[f] > FOCUS_TARGET[best] - n[best]) best = f;
  return best;
}

/** NPC の大きさ（町の配達の配達員と、運輸の車・便のトラックの運転手の合計） */
export const npcSize = (c: Company) => c.staff + (c.isleCars?.van ?? 0) + (c.isleCars?.kei ?? 0) + (c.hauls ?? []).reduce((a, h) => a + h.trucks, 0);
const slot = (k: CompanyKind) => (k === "large" ? 2 : k === "mid" ? 1 : 0);

/** NPC が持てる便の数・運輸の車の数（得意と大きさから。プレイヤーは 0） */
export function lineCap(c: Company, what: "hauls" | "isle", kindOf: (n: number) => CompanyKind): number {
  if (c.player) return 0;
  return LINE_RULES[focusOf(c)][what][slot(kindOf(npcSize(c)))];
}

/** 長距離の入札の運賃の割合（気質の値から、負けると下げ、勝つと戻す） */
export const bidRatioOf = (c: Company, base: number) => Math.min(base, c.bidRatio ?? base);
/** 入札の結果で割合を動かす（長距離・総合の NPC だけ） */
export function bidResult(c: Company, base: number, won: boolean) {
  if (c.player || (focusOf(c) !== "long" && focusOf(c) !== "mixed")) return;
  const r = bidRatioOf(c, base);
  const next = Math.round((won ? Math.min(base, r + LINE_HANDS.bidStep) : Math.max(LINE_HANDS.bidFloor, r - LINE_HANDS.bidStep)) * 100) / 100;
  if (next >= base) delete c.bidRatio;
  else c.bidRatio = next;
}

export interface LineCtx {
  kindOf: (n: number) => CompanyKind;
  /** 営業所を置ける丁目か・営業所の上限・営業所を足す費用 */
  depotOk: (c: Company, chome: string) => boolean;
  depotMax: (c: Company) => number;
  depotPrice: number;
  /** 2 トンの値段と、便を始める資金の余裕 */
  truckPrice: number;
  buffer: number;
}

const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);

/**
 * 日の締めの後に、業態ごとの手を打つ（NPC。frozen の日は呼ばない）。
 * 長距離: 空いた 2 トンが無ければ 1 台足す。運輸: 営業所から遠い荷の多い荷主の近くに営業所を出す
 */
export function lineStep(arena: Arena, s: EconomyState, day: number, ctx: LineCtx) {
  const ships = isleShippers(arena, s.seed);
  for (const c of s.companies) {
    if (c.closed !== null || c.player || !c.depots.length) continue;
    const f = focusOf(c);
    const u = (salt: number) => hashUnit(s.seed ^ 0x1e5, hashString(c.id), day, salt);
    if (f === "long" && lineCap(c, "hauls", ctx.kindOf) > 0 && idleTrucks(c, "truck") === 0 && c.cash > ctx.truckPrice + ctx.buffer && u(1) < LINE_HANDS.spareTruck) {
      c.cash -= ctx.truckPrice;
      c.fleet = { ...(c.fleet ?? {}), truck: (c.fleet?.truck ?? 0) + 1 };
      continue;
    }
    if (f === "island" && ships.length && c.depots.length < ctx.depotMax(c) && c.cash > ctx.depotPrice * 3 && u(2) < LINE_HANDS.reach) {
      const pts = c.depots.map((d) => arena.chomes[arena.index.get(d) ?? -1]).filter(Boolean);
      let target = null as (typeof ships)[number] | null;
      let tv = 0;
      for (const sh of ships) {
        let dmin = Infinity;
        for (const p of pts) dmin = Math.min(dmin, d2(p, sh));
        if (dmin < LINE_HANDS.reachM * LINE_HANDS.reachM) continue;
        const v = sh.loads * (1 - (c.ties?.[sh.id] ?? 0));
        if (v > tv || (v === tv && target && sh.id < target.id)) {
          tv = v;
          target = sh;
        }
      }
      if (!target) continue;
      // 荷主のいる丁目から近い順に、置ける丁目
      const spot = arena.chomes
        .filter((ch) => d2(ch, target) <= 600 * 600 && ctx.depotOk(c, ch.name))
        .sort((a, b) => d2(a, target) - d2(b, target) || (a.name < b.name ? -1 : 1))[0];
      if (!spot) continue;
      c.cash -= ctx.depotPrice;
      c.depots = [...c.depots, spot.name];
      if (s.vacant) s.vacant = s.vacant.filter((v) => v.chome !== spot.name);
      pushNews(s, { day, kind: "depot", co: c.id, chomes: [spot.name], text: `${c.name}が${target.name}の近くの${spot.name}に営業所（運輸）` });
    }
  }
}
