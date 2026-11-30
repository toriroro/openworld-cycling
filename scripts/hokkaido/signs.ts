// 道路標識（北海道の草案 27 章）。OSM には標識の位置がほとんど無いので、道の等級・接続点・一方通行・速度の札から決める。
// 日本の道は左側を走るので、標識は進む向きの左の道端に、向かってくる車の方へ向けて立てる。
// - 規制標識: 止まれ（下位の道が上位の道に出る所。住宅街の道が走る道に出る所）、横断歩道（横断歩道の両端）、
//   一方通行（入る端、板は道に沿う向き）と進入禁止（出る端）、最高速度（OSM の maxspeed。無ければ等級と町の中かで決める）
// - 案内標識: 幹線を含む接続点の手前の、幹線・一般道の上に張り出す青い板。文字は分岐の表示と同じく、腕の道路名と方向だけ
//
// 出力は区画（cell m 四方）ごとの番号の並び。点ごとに [x, y, z, fx, fz, 種類, 値, 張り出し]（SIGN_REC）:
//   (fx, fz) は板の表の向き（向かってくる車の方）。一方通行だけは矢印の向き（板は道に沿う）。
//   y が NaN なら高さは描く側が地形から取る（住宅街の道の止まれ）。
//   値は最高速度 (km/h) か、案内標識の文字の番号（guides の [左, 直進, 右]）。張り出しは案内標識の柱から板の中心まで (m)
// 北海道の草案 28 章: 案内標識は幹線どうしの交差点だけにし、同じ向きの案内標識を 300m 以内に重ねない。
//   町の外の道の端に矢羽根（固定式視線誘導柱）、開けた農地・草地の道の北西側に防雪柵、住宅街の道の止まれに停止線
// 北海道の草案 29 章: 走る道の止まれの腕にも停止線（接続点へ入る側の車線）と路面の「止まれ」の文字。住宅街の道にも文字
// 信号機（都市と交通の草案 6.4）: 町の中の、幹線・一般道の腕が 3 本以上ある接続点。腕ごとに、出ていく向きの左の角の少し外に
//   縦型の信号機（車の灯は向かってくる車の方、歩行者の灯はその腕の横断歩道の向こう側の方）。信号のある接続点には止まれを立てない

import { hashString } from "../../src/shared/world/hash.ts";
import { SIGN_REC, SIGN_TYPES, type HokkaidoStreetIndex } from "../../src/shared/world/hokkaido.ts";
import { signalCode } from "../../src/shared/world/signal.ts";
import type { JunctionShape } from "../../src/sim/junction-shape.ts";
import type { BuiltRoad } from "./roads.ts";
import { type BuildingIndex, coverageAt, type CoverageGrid, type CrossMark, CURB, type RideIndex, type RoadsideSample, type StreetIndex } from "./sidewalks.ts";

/** 道ごとの OSM の札から分かること。forward は一方通行の向きが道のりの増える向きか（分からなければ null） */
export interface WayInfo {
  maxspeed: number | null;
  forward: boolean | null;
}

/** 最高速度の標識の間隔 (m)【初期値】 */
const SPEED_EVERY = 1000;
/** 最高速度の標識を立てる道の長さの下限 (m)【初期値】（接続点の多い町の中で、区間ごとに立てすぎない） */
const SPEED_MIN_ROAD = 200;
/** 案内標識の、接続点の口からの距離 (m)【初期値】 */
const GUIDE_AHEAD = 50;
/** 同じ向きの案内標識の間の下限 (m)【初期値】 */
const GUIDE_SPACING = 300;
/** 矢羽根の間隔 (m)【初期値】 */
const YABANE_PITCH = 48;
/** 防雪柵: 道の端からの距離、続く長さの下限 (m)【初期値】 */
const FENCE_OFFSET = 6;
const FENCE_MIN_RUN = 120;
/** 信号を置く接続点の込み具合の下限【初期値】: 幹線を含む接続点と、一般道どうしの接続点 */
const SIGNAL_COV_MAIN = 0.06;
const SIGNAL_COV = 0.2;
/** 信号機の柱の、口からの道のり (m)【初期値】（横断歩道 0.8〜4.8m のすぐ外） */
const SIGNAL_AT = 5.6;
/** 冬の季節風の吹いてくる向き（北西。世界座標の北は −z） */
const WIND = [-Math.SQRT1_2, -Math.SQRT1_2];

export function buildSigns(
  roads: BuiltRoad[],
  shapes: JunctionShape[],
  cross: Record<string, CrossMark[]>,
  roadIndex: Map<string, number>,
  roadside: Map<string, RoadsideSample[]>,
  streets: { pts: Float32Array; index: HokkaidoStreetIndex },
  idx: { bidx: BuildingIndex; ridx: RideIndex; sidx: StreetIndex | null },
  cov: CoverageGrid,
  wayInfo: (road: BuiltRoad) => WayInfo,
  cell: number,
  /** (x, z) の土地利用（HOKKAIDO_LANDUSE の番号、無ければ 0）。水の上は −1 */
  land: (x: number, z: number) => number,
  /** 接続点の舗装面（住宅街の道が走る道に出る所を見つける。北海道の草案 31 章） */
  pads?: { inside(x: number, z: number, margin: number): boolean },
  /** 道をまたぐ名所の物（門など）の線分 [x0, z0, x1, z1]。向こう側の信号機を隠すなら、手前に置く */
  screens: number[][] = [],
) {
  const pts: number[] = [];
  const index: Record<string, number[]> = {};
  const guides: [string, string, string][] = [];
  const stats = { signalJunctions: 0, signals: 0, signalSkipped: 0, signalNearSide: 0, stop: 0, streetStop: 0, crosswalk: 0, oneway: 0, noEntry: 0, speed: 0, speedFromOsm: 0, guide: 0, guideSkippedNear: 0, yabane: 0, fencePanels: 0, fenceKm: 0, stopLine: 0, rideStopLine: 0, roadText: 0 };
  // 置いた案内標識（同じ向きのものを近くに重ねない）
  const guideGrid = new Map<string, number[]>();
  const guideNear = (x: number, z: number, fx: number, fz: number) => {
    const G = GUIDE_SPACING;
    for (let i = Math.floor(x / G) - 1; i <= Math.floor(x / G) + 1; i++)
      for (let j = Math.floor(z / G) - 1; j <= Math.floor(z / G) + 1; j++) {
        const l = guideGrid.get(i + "," + j) ?? [];
        for (let q = 0; q + 3 < l.length; q += 4) if (Math.hypot(l[q] - x, l[q + 1] - z) < G && l[q + 2] * fx + l[q + 3] * fz > 0.7) return true;
      }
    return false;
  };
  const guideMark = (x: number, z: number, fx: number, fz: number) => {
    const k = Math.floor(x / GUIDE_SPACING) + "," + Math.floor(z / GUIDE_SPACING);
    (guideGrid.get(k) ?? guideGrid.set(k, []).get(k)!).push(x, z, fx, fz);
  };
  const { bidx, ridx } = idx;
  const info = roads.map((r) => wayInfo(r));
  const push = (x: number, y: number, z: number, fx: number, fz: number, type: number, value = 0, extra = 0) => {
    const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    (index[k] ??= []).push(pts.length / SIGN_REC);
    const r = (v: number) => (Number.isNaN(v) ? v : Math.round(v * 1000) / 1000);
    pts.push(r(x), r(y), r(z), r(fx), r(fz), type, value, r(extra));
  };
  /** 走る道 ri の side 側の、道のり s に近い道端の点。歩道があれば歩道の上 */
  const roadsideAt = (ri: number, side: 1 | -1, s: number, sidewalkOff = 0.5, shoulderOff = 0.8) => {
    const list = roadside.get(`${ri}|${side}`);
    if (!list || !list.length) return null;
    let best = list[0];
    for (const q of list) if (Math.abs(q.s - s) < Math.abs(best.s - s)) best = q;
    if (Math.abs(best.s - s) > 4 || best.span) return null;
    const hw = roads[ri].width / 2;
    const off = best.walk > 0 ? hw + Math.min(sidewalkOff, best.walk - 0.3) : hw + shoulderOff;
    const x = best.x + best.nx * off, z = best.z + best.nz * off;
    if (bidx.inside(x, z, 0.2) || ridx.onOther(x, z, ri, 0.3) || ridx.inside(x, z, -0.2)) return null;
    return { x, z, y: best.walk > 0 ? best.y + CURB : best.y - 0.04, q: best, off };
  };
  /** 一方通行で、腕 a から接続点へ入れないか（forward = 道のりの増える向きだけ走れる） */
  const noInbound = (ri: number, dir: 1 | -1) => {
    const r = roads[ri];
    const f = info[ri].forward;
    if (!r.oneway || f === null) return false;
    // 接続点へ入る = 外向き (dir) の逆へ走る
    return f ? dir > 0 : dir < 0;
  };

  // ---- 接続点ごと: 止まれ・横断歩道・案内標識 ----
  const guideAt = new Map<string, number[]>();
  for (const sh of shapes) {
    const n = sh.arms.length;
    if (n < 3) continue;
    const minCls = Math.min(...sh.arms.map((a) => a.road.cls));
    const marks = cross[sh.junction.id];
    // 案内標識を立てる接続点: 名前の違う幹線が 2 本以上交わる所（北海道の草案 28 章。前は幹線と名前のある一般道でも立て、碁盤の目の中心部でほぼ全部の交差点に立った）
    const names = new Set(sh.arms.filter((a) => a.road.cls === 0 && a.road.name).map((a) => a.road.name));
    const guideJunction = names.size >= 2;
    // 信号のある接続点: 舗装の幹線・一般道の腕が 3 本以上。幹線を含めば町の中、一般道だけなら町の中心
    const majors = sh.arms.filter((a) => a.road.cls <= 1 && a.road.surface === "paved" && a.road.kind !== "cycleway");
    const cvAt = coverageAt(cov, sh.center.x, sh.center.z);
    const signal = majors.length >= 3 && cvAt >= (majors.some((a) => a.road.cls === 0) ? SIGNAL_COV_MAIN : SIGNAL_COV);
    if (signal) {
      stats.signalJunctions++;
      const seed = hashString(sh.junction.id) % 1000;
      const first = [...majors].sort((p, q) => p.road.cls - q.road.cls)[0];
      for (const a of sh.arms) {
        const ri = roadIndex.get(a.road.id);
        if (ri === undefined || a.road.surface !== "paved" || a.hw < 2) continue;
        const dir = a.arm.dir;
        // 一方通行でこの腕へ出ていけないなら、向かってくる車がいない
        if (noInbound(ri, dir === 1 ? -1 : 1)) continue;
        // 出ていく向きの左（外向きに見て左 = −dir の側）の角の少し外
        let p: ReturnType<typeof roadsideAt> = null;
        for (const extra of [0, 1.2, 2.4, -0.8]) {
          p = roadsideAt(ri, dir === 1 ? -1 : 1, a.mouthS + dir * (SIGNAL_AT + extra), 0.6, 0.9);
          if (p) break;
        }
        if (!p) {
          stats.signalSkipped++;
          continue;
        }
        const axis = Math.abs(a.ux * first.ux + a.uz * first.uz) >= 0.5 ? 0 : 1;
        // 車の灯は出ていく向きの左の車線の上（道の中心から半幅の半分）
        let reach = Math.max(0.6, p.off - a.hw * 0.5);
        let fx = -a.ox, fz = -a.oz;
        // 門などが接続点と灯の間をまたぐなら、向かい側の腕（入ってくる腕）の手前の左に置く
        const hx = p.x + fz * reach, hz = p.z - fx * reach;
        if (screens.some((g) => segmentsCross(sh.center.x, sh.center.z, hx, hz, g[0], g[1], g[2], g[3]))) {
          const b = sh.arms.find((q) => q !== a && q.ux * a.ux + q.uz * a.uz < -0.7);
          const rb = b ? roadIndex.get(b.road.id) : undefined;
          const pb = b && rb !== undefined ? roadsideAt(rb, b.arm.dir, b.mouthS + b.arm.dir * SIGNAL_AT, 0.6, 0.9) : null;
          if (!b || !pb) {
            stats.signalSkipped++;
            continue;
          }
          p = pb;
          fx = b.ox;
          fz = b.oz;
          reach = Math.max(0.6, pb.off - b.hw * 0.5);
          stats.signalNearSide++;
        }
        push(p.x, p.y, p.z, fx, fz, SIGN_TYPES.signal, signalCode(seed, axis), reach);
        stats.signals++;
      }
    }
    for (const a of sh.arms) {
      const ri = roadIndex.get(a.road.id);
      if (ri === undefined) continue;
      const dir = a.arm.dir;
      const mark = marks?.[sh.junction.arms.indexOf(a.arm)] ?? 0;
      const ox = a.ox, oz = a.oz;
      // 信号のある接続点: 横断歩道の無い舗装の腕に停止線だけ（入る側の車線）
      if (signal) {
        if (!mark && a.road.surface === "paved" && a.hw >= 2 && !noInbound(ri, dir)) {
          const list = roadside.get(ri + "|" + dir);
          let best: RoadsideSample | null = null;
          for (const q of list ?? []) if (!best || Math.abs(q.s - (a.mouthS + dir * 1.5)) < Math.abs(best.s - (a.mouthS + dir * 1.5))) best = q;
          if (best && Math.abs(best.s - (a.mouthS + dir * 1.5)) <= 2.5 && !best.span) {
            const oneway = roads[ri].oneway && info[ri].forward !== null;
            const lo = oneway ? -(a.hw - 0.3) : 0.1, hi = a.hw - 0.3;
            const c = (lo + hi) / 2;
            push(best.x + best.nx * c, best.y, best.z + best.nz * c, -ox, -oz, SIGN_TYPES.stopLine, Math.round((hi - lo) * 100) / 100, 0.016);
            stats.rideStopLine++;
          }
        }
      }
      // 止まれ: 下位の道（横断歩道の無い腕）。信号のある接続点には立てない
      else if (a.road.cls > minCls && !mark && !noInbound(ri, dir)) {
        const p = roadsideAt(ri, dir, a.mouthS + dir * 2.5);
        if (p) {
          push(p.x, p.y, p.z, ox, oz, SIGN_TYPES.stop);
          stats.stop++;
        }
        // 舗装の道には停止線と路面の文字。一方通行で入るだけの道は幅いっぱい、両方向の道は入る側の車線（外向きに見て右 = dir の側）
        const list = roadside.get(ri + "|" + dir);
        const at = (s: number) => {
          if (!list) return null;
          let best = list[0];
          for (const q of list) if (Math.abs(q.s - s) < Math.abs(best.s - s)) best = q;
          return Math.abs(best.s - s) <= 2.5 && !best.span ? best : null;
        };
        if (a.road.surface === "paved" && a.hw >= 2) {
          const oneway = roads[ri].oneway && info[ri].forward !== null;
          const lo = oneway ? -(a.hw - 0.3) : 0.1, hi = a.hw - 0.3;
          const ql = at(a.mouthS + dir * 1.5);
          if (ql) {
            const c = (lo + hi) / 2;
            push(ql.x + ql.nx * c, ql.y, ql.z + ql.nz * c, -ox, -oz, SIGN_TYPES.stopLine, Math.round((hi - lo) * 100) / 100, 0.016);
            stats.rideStopLine++;
          }
          const qt = at(a.mouthS + dir * 6.5);
          if (qt) {
            const c = oneway ? 0 : a.hw / 2;
            push(qt.x + qt.nx * c, qt.y, qt.z + qt.nz * c, -ox, -oz, SIGN_TYPES.roadText, Math.min(1.8, (oneway ? a.hw : a.hw / 2) * 1.4), 0.017);
            stats.roadText++;
          }
        }
      }
      // 横断歩道の両端（両面）
      if (mark)
        for (const side of [1, -1] as const) {
          const p = roadsideAt(ri, side, a.mouthS + dir * 2.8, 0.45, 0.6);
          if (p) {
            push(p.x, p.y, p.z, ox, oz, SIGN_TYPES.crosswalk);
            stats.crosswalk++;
          }
        }
      // 案内標識
      if (guideJunction && a.road.cls <= 1 && a.road.surface === "paved" && !noInbound(ri, dir)) {
        const list = roadside.get(`${ri}|${dir}`);
        if (!list || list.length < 2) continue;
        const room = list[list.length - 1].s - list[0].s;
        if (room < 80) continue;
        const s = a.mouthS + dir * Math.min(GUIDE_AHEAD, room * 0.45);
        const p = roadsideAt(ri, dir, s, 0.6, 0.9);
        if (!p) continue;
        // 同じ道の同じ側に 100m 以内の案内標識があれば立てない
        const gk = `${ri}|${dir}`;
        const seen = guideAt.get(gk) ?? [];
        if (seen.some((t) => Math.abs(t - s) < 100)) continue;
        // 腕ごとの方向: 接続点へ入る向き h から見て、直進（50 度以内）・左・右。同じ方向には等級の高い腕
        const hx = -ox, hz = -oz;
        const slot: ({ name: string; cls: number } | null)[] = [null, null, null];
        for (const b of sh.arms) {
          if (b === a || !b.road.name) continue;
          const d = b.ux * hx + b.uz * hz;
          const left = b.ux * hz - b.uz * hx;
          const k = d > 0.64 ? 1 : left > 0 ? 0 : 2;
          if (!slot[k] || b.road.cls < slot[k]!.cls) slot[k] = { name: b.road.name, cls: b.road.cls };
        }
        const filled = slot.filter(Boolean);
        if (filled.length < 2 || filled.every((q) => q!.name === a.road.name)) continue;
        if (guideNear(p.x, p.z, ox, oz)) {
          stats.guideSkippedNear++;
          continue;
        }
        guideMark(p.x, p.z, ox, oz);
        seen.push(s);
        guideAt.set(gk, seen);
        // 板の中心は左の車線の上（道の中心から半幅の半分）
        const reach = p.off - a.hw * 0.5;
        push(p.x, p.y, p.z, ox, oz, SIGN_TYPES.guide, guides.length, reach);
        guides.push([slot[0]?.name ?? "", slot[1]?.name ?? "", slot[2]?.name ?? ""]);
        stats.guide++;
      }
    }
  }

  // ---- 道ごと: 一方通行・進入禁止・最高速度 ----
  roads.forEach((road, ri) => {
    if (road.kind === "cycleway") return;
    const s0 = roadside.get(`${ri}|1`);
    if (!s0 || s0.length < 2) return;
    const first = s0[0].s, last = s0[s0.length - 1].s;
    const ds = road.length / (road.points.length / 3 - 1);
    // 道のりの増える向き（区間の点の向き）
    const tangent = (s: number) => {
      const P = road.points;
      const n = P.length / 3;
      const i = Math.max(0, Math.min(n - 2, Math.round(s / ds)));
      const tx = P[i * 3 + 3] - P[i * 3], tz = P[i * 3 + 5] - P[i * 3 + 2];
      const l = Math.hypot(tx, tz) || 1;
      return [tx / l, tz / l];
    };
    const f = info[ri].forward;
    if (road.oneway && f !== null && road.cls <= 2 && last - first > 20) {
      const sg = f ? 1 : -1;
      // 入る端: 進む向きの左に、矢印の板（道に沿う向き）
      const sIn = f ? first + 6 : last - 6;
      const pIn = roadsideAt(ri, sg > 0 ? -1 : 1, sIn);
      if (pIn) {
        const [tx, tz] = tangent(sIn);
        push(pIn.x, pIn.y, pIn.z, tx * sg, tz * sg, SIGN_TYPES.oneway);
        stats.oneway++;
      }
      // 出る端: 逆向きに入ってくる車の左に、進入禁止
      const sOut = f ? last - 3 : first + 3;
      const pOut = roadsideAt(ri, sg > 0 ? 1 : -1, sOut);
      if (pOut) {
        const [tx, tz] = tangent(sOut);
        push(pOut.x, pOut.y, pOut.z, tx * sg, tz * sg, SIGN_TYPES.noEntry);
        stats.noEntry++;
      }
    }
    // 矢羽根: 町の外の舗装の道の両側に。柱は路肩の外、矢印は道の端の上
    if (road.cls <= 2 && road.surface === "paved")
      for (const side of [1, -1] as const) {
        const list = roadside.get(ri + "|" + side);
        if (!list) continue;
        const hw = road.width / 2;
        let next = first + 10 + (side > 0 ? 0 : YABANE_PITCH / 2);
        for (const q of list) {
          if (q.s < next || q.s > last - 10) continue;
          if (q.walk > 0 || q.span || coverageAt(cov, q.x, q.z) >= 0.03) {
            next = q.s + 4;
            continue;
          }
          const x = q.x + q.nx * (hw + 1.0), z = q.z + q.nz * (hw + 1.0);
          if (bidx.inside(x, z, 0.3) || ridx.onOther(x, z, ri, 0.5) || (idx.sidx && idx.sidx.on(x, z, 0.5)) || land(x, z) < 0) {
            next = q.s + 4;
            continue;
          }
          push(x, q.y - 0.04, z, -q.nx, -q.nz, SIGN_TYPES.yabane, 0, 1.25);
          stats.yabane++;
          next = q.s + YABANE_PITCH;
        }
      }
    // 防雪柵: 町の外の幹線・一般道の冬の風上（北西）の側で、道の外 6m と 25m が農地か草地の所が 120m 以上続く所
    if (road.cls <= 1 && road.surface === "paved")
      for (const side of [1, -1] as const) {
        const list = roadside.get(ri + "|" + side);
        if (!list || list.length < 3) continue;
        const hw = road.width / 2;
        const openLand = (x: number, z: number) => {
          const l = land(x, z);
          return l === 2 || l === 4;
        };
        const ok = list.map((q) => {
          if (q.walk > 0 || q.span || q.nx * WIND[0] + q.nz * WIND[1] < 0.35 || coverageAt(cov, q.x, q.z) >= 0.03) return false;
          const fx = q.x + q.nx * (hw + FENCE_OFFSET), fz = q.z + q.nz * (hw + FENCE_OFFSET);
          if (!openLand(fx, fz) || !openLand(q.x + q.nx * (hw + 25), q.z + q.nz * (hw + 25))) return false;
          return !bidx.inside(fx, fz, 8) && !ridx.onOther(fx, fz, ri, 3) && !(idx.sidx && idx.sidx.on(fx, fz, 2));
        });
        for (let k = 0; k < list.length; ) {
          if (!ok[k]) {
            k++;
            continue;
          }
          let e = k;
          while (e + 1 < list.length && ok[e + 1]) e++;
          // 端は 8m ずつ空ける
          const a = k + 2, b = e - 2;
          if (b > a && list[b].s - list[a].s >= FENCE_MIN_RUN)
            for (let m = a; m < b; m++) {
              const q0 = list[m], q1 = list[m + 1];
              const x0 = q0.x + q0.nx * (hw + FENCE_OFFSET), z0 = q0.z + q0.nz * (hw + FENCE_OFFSET);
              const x1 = q1.x + q1.nx * (hw + FENCE_OFFSET), z1 = q1.z + q1.nz * (hw + FENCE_OFFSET);
              const l = Math.hypot(x1 - x0, z1 - z0);
              if (l < 0.5) continue;
              push(x0, Number.NaN, z0, (x1 - x0) / l, (z1 - z0) / l, SIGN_TYPES.fence, Math.round(l * 100) / 100);
              stats.fencePanels++;
              stats.fenceKm += l / 1000;
            }
          k = e + 1;
        }
      }
    if (road.cls <= 1 && road.surface === "paved" && last - first >= SPEED_MIN_ROAD) {
      const town = coverageAt(cov, s0[0].x, s0[0].z) >= 0.06;
      const osm = info[ri].maxspeed;
      const v = osm ?? (road.cls === 0 ? (town ? 50 : 60) : town ? 40 : 50);
      for (const sg of [1, -1] as const) {
        if (road.oneway && f !== null && (f ? sg < 0 : sg > 0)) continue;
        for (let k = 0; ; k++) {
          const s = sg > 0 ? first + 25 + k * SPEED_EVERY : last - 25 - k * SPEED_EVERY;
          if (s < first + 10 || s > last - 10) break;
          // 進む向きの左に、向かってくる車の方へ
          const p = roadsideAt(ri, sg > 0 ? -1 : 1, s);
          if (!p) continue;
          const [tx, tz] = tangent(s);
          push(p.x, p.y, p.z, -tx * sg, -tz * sg, SIGN_TYPES.speed, v);
          stats.speed++;
          if (osm !== null) stats.speedFromOsm++;
        }
      }
    }
  });

  // ---- 住宅街の道（車の通る走らない道、幅 4m 以上）が走る道に出る所: 止まれ ----
  const P = streets.pts;
  for (const list of Object.values(streets.index.pieces))
    for (const [off, count, w10, kind] of list) {
      if (kind !== 0 || w10 < 40 || count < 2) continue;
      const hw = w10 / 20;
      for (const end of [0, count - 1]) {
        const prev = end === 0 ? 1 : count - 2;
        const ex = P[(off + end) * 2], ez = P[(off + end) * 2 + 1];
        let dx = ex - P[(off + prev) * 2], dz = ez - P[(off + prev) * 2 + 1];
        const l = Math.hypot(dx, dz);
        if (l < 3) continue;
        dx /= l;
        dz /= l;
        if (!ridx.onOther(ex + dx * 2.5, ez + dz * 2.5, -1, 0.3) && !(pads && pads.inside(ex + dx * 2.5, ez + dz * 2.5, 0.3))) continue;
        // 進む向きの左 (dz, −dx)
        const x = ex - dx * 2.5 + dz * (hw + 0.4), z = ez - dz * 2.5 - dx * (hw + 0.4);
        if (bidx.inside(x, z, 0.2) || ridx.onOther(x, z, -1, 0.3)) continue;
        push(x, Number.NaN, z, -dx, -dz, SIGN_TYPES.stop);
        stats.streetStop++;
        // 停止線: 走る道の歩道（込み具合から歩道の幅を見込む。sidewalks.ts と同じ決め方）の手前 1m、道の幅いっぱい（住宅街の道は中央線が無い）
        const cv = coverageAt(cov, ex, ez);
        const walk = cv >= 0.25 ? 3 : cv >= 0.06 ? 2.4 : 0;
        const back = (walk ? walk + 1 : 0) + 2.2;
        let plen = 0;
        for (let i = 0; i + 1 < count; i++) plen += Math.hypot(P[(off + i + 1) * 2] - P[(off + i) * 2], P[(off + i + 1) * 2 + 1] - P[(off + i) * 2 + 1]);
        if (plen < back + 1) continue;
        push(ex - dx * back, Number.NaN, ez - dz * back, dx, dz, SIGN_TYPES.stopLine, w10 / 10 - 0.4);
        stats.stopLine++;
        // 路面の「止まれ」の文字（道の中ほど）
        if (plen >= back + 6) {
          push(ex - dx * (back + 3.4), Number.NaN, ez - dz * (back + 3.4), dx, dz, SIGN_TYPES.roadText, Math.min(1.8, hw * 0.8));
          stats.roadText++;
        }
      }
    }

  return { pts: Float32Array.from(pts), index, guides, stats: { ...stats, fenceKm: Math.round(stats.fenceKm * 10) / 10, MB: +((pts.length * 4) / 1048576).toFixed(1) } };
}

/** 線分 (a0, a1) と (b0, b1) が交わるか */
function segmentsCross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
  const o = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = o(ax, az, bx, bz, cx, cz), d2 = o(ax, az, bx, bz, dx, dz);
  const d3 = o(cx, cz, dx, dz, ax, az), d4 = o(cx, cz, dx, dz, bx, bz);
  return d1 * d2 < 0 && d3 * d4 < 0;
}
