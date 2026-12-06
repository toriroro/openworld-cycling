// 道路網の上を走る（モック仕様 6.2・6.3）。状態は 道路・道のり・向き・左右位置・速度。
// - 左側通行。既定の左右位置は左車線の中央
// - カーブの手前で自動的に減速する（先の曲率から上限速度を求め、間に合うように制動する）
// - 接続点の 150m 手前から進路の候補を出す。選ばなければいちばん直進に近い道
// - 行き止まりでは自動で折り返す。停止中は U ターンできる
// - 別の道路へ曲がる時は、接続点の口から口まで、左側の車線から左側の車線へ曲線で走る
// 描画に依存しない。

import type { Junction, JunctionArm, Road } from "../shared/world/types.ts";
import { type BikeParams, CRR, DEFAULT_BIKE, DT, integrateSpeed } from "./bicycle.ts";
import { cornerCurve, junctionShape, type Vec3 } from "./junction-shape.ts";
import type { PowerSource } from "./power.ts";
import { RIDDEN_BIN, RiddenLog } from "./ridden.ts";
import { type RoadNetwork, type RoadPosition, roadSpacing, sampleRoad } from "./road-network.ts";
import { planPath, planRoute, type RoutePlan, type RouteStyle } from "./route-plan.ts";
import { SPEED_LIMIT } from "./traffic/vehicle-types.ts";

/** カーブで許す横加速度 (m/s²)【初期値】 */
export const LATERAL_ACCEL = 4;
/** カーブ手前の減速に使う減速度 (m/s²) */
export const CURVE_DECEL = 2.5;
/** 冒険の距離が尽きる所の手前で止まる減速度 (m/s²) と、止まる所の余り (m)、先を見る道のり (m) */
const ADVENTURE_DECEL = 2.5;
const EDGE_MARGIN = 0.5;
const EDGE_LOOK = 120;
/** 進路の候補を出し始める距離 (m) */
export const CHOICE_DISTANCE = 150;
/** 分岐の腕が通れない所へ入るかを、腕の口からこれだけ先で見る (m)【初期値】 */
const GATE_ARM = 25;
/** 通れない所の中にいた時、出てから gate を効かせ始めるまでの距離 (m)【初期値】 */
const GATE_FREE = 40;
/** 先読みする距離 (m) */
const LOOKAHEAD = 140;

export interface Choice {
  arm: JunctionArm;
  /** 進行方向に対する角度（ラジアン、右が正） */
  angle: number;
  destination: string;
  /** その道路の先の端までの距離 (m) */
  distance: number;
  /** 同じ道路をそのまま進む */
  straightOn: boolean;
}

export interface Upcoming {
  junction: Junction;
  /** 接続点までの距離 (m) */
  distance: number;
  /** 接続点がある道路上の位置 */
  s: number;
  choices: Choice[];
  /** 選ばなかった時に進む候補 */
  defaultIndex: number;
  /** 選んだ候補（選んでいなければ null） */
  selected: number | null;
  /** まだ通れない地区へ入る腕（候補から外した。地区の開放の草案） */
  closed?: Choice[];
  /** 経路に沿って自動で選んだ */
  byPlan?: boolean;
}

/** 接続点を曲がる途中の線 */
interface Turn {
  junction: string;
  pts: Vec3[];
  /** 各点までの距離 */
  acc: number[];
  /** 両端の向き（入る道路・出る道路の向き） */
  d0: [number, number];
  d1: [number, number];
  length: number;
  /** 進んだ距離 */
  d: number;
  /** 曲がり終えた所（出る腕の口） */
  to: RoadPosition;
  /** 線の終わりの左右位置。曲がる途中は、今の左右位置（offset）との差だけ線の右へずらして描く（配達の草案 40 章） */
  off: number;
}

/** 曲がる線の計画（状態を変えない） */
interface TurnPlan {
  /** 入る道路で曲がり始める道のり */
  entryS: number;
  to: RoadPosition;
  offOut: number;
}

/** 走っている時の U ターン: 回り始める速さ (m/s) と、回り終える所までの先の距離 (m)【初期値】（配達の草案 27 章） */
const UTURN_SPEED = 3;
/** U ターンを待つ間、接続点を曲がり終えるまで漕ぐ出力 (W) */
const UTURN_CRAWL_W = 60;
const UTURN_AHEAD = 2;
/** 経路で U ターンを選ぶのは、今の向きの先に経路が無いか、U ターンした方がこれだけ短い時 (m)【初期値】（配達の草案 37 章） */
const UTURN_PLAN_GAIN = 200;

/** ペースの速さまで前へ押す力 (N) と、弱め始める速さの差 (m/s)【初期値】（配達の草案 26 章）。平らな道で 0→36km/h が約 10 秒 */
export const CRUISE_FORCE = 110;
const CRUISE_TAPER = 1.5;

/** 車に当たった時のはね返り（配達の草案 28 章）: 跳ねる時間 (s)・高さ (m)、速さに掛ける倍率、横へずれる速さの倍率【初期値】 */
export const BUMP_S = 0.55;
/** 「横」（幅寄せ。配達の草案 30 章）: 相手の方へ寄って戻る時間 (s) と寄る量 (m)【初期値】 */
export const YOSE_S = 0.5;
const YOSE_M = 0.35;
/** 左右位置を動かす速さの下限 (m/s)【初期値】。1 回押した分（0.8m）は約 0.3 秒で動く */
const LANE_RATE = 2.5;
const BUMP_H = 0.35;
const BUMP_KEEP = 0.45;
const BUMP_SLIDE = 9;

export class Ride {
  pos: RoadPosition;
  speed = 0;
  /** 進行方向に対する左右位置 (m、右が正)。道路の中心から */
  offset = 0;
  /** 利用者が動かした左右位置の量 (m) */
  laneShift = 0;
  /**
   * 車で走る（D7a。配達の草案 33 章）: 速さの目標 (m/s)・加速・ブレーキ (m/s²)。null なら自転車。
   * 車の時は自転車の物理（出力）を使わず、目標の速さへ加速し、ブレーキで減速する。自転車道へは曲がらない
   */
  /** 車の加速・ブレーキ (m/s²)。speed は道の制限速度に掛ける倍率（雪の日、冬タイヤが無い時。省くと 1） */
  car: { accel: number; brake: number; speed?: number } | null = null;
  carTarget = 0;
  /** はね返りの残りの時間 (s)。0 なら跳ねていない */
  bumpT = 0;
  /** 「横」の残りの時間 (s) と向き（右が 1） */
  yoseT = 0;
  private yoseDir: 1 | -1 = 1;
  /** 自転車の傷みの効き目（配達の草案 29 章）: 転がりの抵抗の倍率、推進に使える割合、ブレーキの効きの倍率 */
  careCrr = 1;
  careDrive = 1;
  careBrake = 1;
  watts = 0;
  /** 推進に使う出力の倍率（ペースの補助。配達の草案 26 章）。watts は漕いだ出力のまま */
  assist = 1;
  /** ペースの速さ (m/s)。漕いでいて、これより遅い間は前へ押す力を足す。0 なら足さない（配達の草案 26 章） */
  cruise = 0;
  brake = 0;
  autoBrake = 0;
  grade = 0;
  odometer = 0;
  climb = 0;
  time = 0;
  upcoming: Upcoming | null = null;
  /** 行き止まりで折り返した回数（確認用） */
  uTurns = 0;
  bike: BikeParams = { ...DEFAULT_BIKE };
  /** 行き先と、そこまでの経路（モック仕様 6.3） */
  goal: { x: number; z: number } | null = null;
  plan: RoutePlan | null = null;
  /** 経路の引き方（配達の草案 14.1） */
  routeStyle: RouteStyle = "short";
  /** 経路を引く時に、後ろ向きの経路も比べて、そちらなら U ターンする（眺める乗り方では使わない。配達の草案 37 章） */
  autoUTurn = false;
  goalReached = false;
  private replanT = 0;
  private replanAfterJunction = false;
  private lastY = NaN;
  private curveT = 0;
  private curveLimit = Infinity;
  /** 接続点を曲がっている途中なら、その線（pos は曲がり終える所） */
  turn: Turn | null = null;
  /** 接続点を通る時（曲がる時は曲がり始め、まっすぐなら接続点の上）。(dx, dz) は入ってきた向き（信号の確かめ。2026-12-03） */
  onJunction: ((j: Junction, dx: number, dz: number) => void) | null = null;
  /** 走った道路の区間 */
  ridden = new RiddenLog();
  /** 冒険の乗り方（冒険の草案 2.2）: 未走行の道を進む時に使う距離。null なら制限しない（自由・トレーナー） */
  adventure: { readonly balance: number; spend(d: number): void } | null = null;
  /** 冒険の距離が無く、未走行の区間の手前で止まっている */
  blocked = false;
  /**
   * まだ通れない所（地区の開放の草案。2026-12-02 ユーザーの指定「まだ行けない方向へ舵を切れないように」）。
   * 世界座標 (x, z) が通れない所なら true。今いる所が通れない所なら効かない（出られなくならないように）。他の人・NPC には効かない
   */
  gate: ((x: number, z: number) => boolean) | null = null;
  /** 通れない所に当たった最後の所（分岐で腕を外した・道の先で止まった）。n は当たるたびに増える */
  gateHit: { x: number; z: number; n: number } | null = null;
  /** 通れない所の手前で止まっている */
  gated = false;

  constructor(
    private net: RoadNetwork,
    start: RoadPosition,
    public power: PowerSource,
  ) {
    this.pos = { ...start };
    this.offset = this.defaultOffset();
  }

  get road(): Road | undefined {
    return this.net.roads.get(this.pos.road);
  }

  /** 左車線の中央（利用者のずらしを含む） */
  defaultOffset(): number {
    const r = this.road;
    if (!r) return 0;
    const hw = r.width / 2;
    return Math.max(-hw + 0.5, Math.min(hw - 0.5, -r.width / 4 + this.laneShift));
  }

  shiftLane(delta: number) {
    const r = this.road;
    const lim = r ? r.width / 2 : 3;
    this.laneShift = Math.max(-lim, Math.min(lim, this.laneShift + delta));
  }

  /**
   * 車に当たった: 1 回跳ねて、side（自転車の右が 1）へ shift m ずれ、速さを keep 倍にする（配達の草案 28 章）。
   * ずれる量は道の幅の中に収める。同じ向きの相手と横が触れただけの時は keep = 1（押し出すだけ。配達の草案 36.12・41 章）
   */
  bump(side: 1 | -1, shift: number, keep = BUMP_KEEP) {
    this.shiftLane(side * shift);
    this.bumpT = BUMP_S;
    this.speed *= keep;
  }

  /** 「横」: side（右が 1）の相手の方へ YOSE_M 寄って、YOSE_S で戻る。左右位置の目標（laneShift）は変えない */
  yose(side: 1 | -1) {
    this.yoseT = YOSE_S;
    this.yoseDir = side;
  }

  /** 跳ねている高さ (m)（描く時だけ使う） */
  get hopHeight(): number {
    if (this.bumpT <= 0) return 0;
    const t = 1 - this.bumpT / BUMP_S;
    return 4 * BUMP_H * t * (1 - t);
  }

  /** 今いる所で gate が効くか（今いる所が通れない所なら効かない） */
  private gateOn(): boolean {
    const g = this.gate;
    const r = this.road;
    if (!g || !r || this.odometer < this.gateFreeUntil) return false;
    const p = sampleRoad(r, this.pos.s);
    if (!g(p.x, p.z)) return true;
    // 通れない所の中にいる: 出るまで（出てから GATE_FREE m 走るまで）効かせない
    this.gateFreeUntil = this.odometer + GATE_FREE;
    return false;
  }
  /** この走った距離 (m) までは gate を効かせない（通れない所の中にいた・両の向きとも塞がっていた） */
  private gateFreeUntil = -1;

  private hitGate(x: number, z: number) {
    this.gateHit = { x, z, n: (this.gateHit?.n ?? 0) + 1 };
  }

  /** 候補を選ぶ（候補の番号） */
  choose(index: number) {
    if (this.upcoming && index >= 0 && index < this.upcoming.choices.length) {
      this.upcoming.selected = index;
      this.upcoming.byPlan = false;
    }
  }

  /** 角度の向き（−1 左、0 直進、1 右）に近い候補を選ぶ */
  chooseDirection(dir: -1 | 0 | 1) {
    const u = this.upcoming;
    if (!u) return;
    let best = -1;
    let bestScore = -Infinity;
    u.choices.forEach((c, i) => {
      const target = dir * (Math.PI / 2);
      const score = -Math.abs(c.angle - target);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best >= 0) {
      u.selected = best;
      u.byPlan = false;
    }
  }

  /** 行き先を指定する（null で解除）。分岐は経路に沿って自動で選ぶ */
  setGoal(x: number, z: number): boolean;
  setGoal(goal: null): boolean;
  setGoal(x: number | null, z?: number): boolean {
    this.goalReached = false;
    if (x === null) {
      this.goal = null;
      this.plan = null;
      return true;
    }
    this.goal = { x, z: z! };
    this.replan();
    return this.plan !== null;
  }

  /** 受注票用の道路線。案内や走行は変更しない。引き直した直後なら既存計画を再利用する。 */
  orderPreviewLine(target?: { x: number; z: number }): number[] | undefined {
    if (!this.road) return;
    const dir: 1 | -1 = this.uTurnPending ? (this.pos.dir === 1 ? -1 : 1) : this.pos.dir;
    let from: RoadPosition = { ...this.pos, dir };
    const gate = this.gateOn() ? this.gate : null;
    let plan = target ? planRoute(this.net, from, target.x, target.z, this.routeStyle, !!this.car, gate) : this.plan;
    if (target && this.autoUTurn && !this.uTurnPending) {
      const reverse: RoadPosition = { ...from, dir: dir === 1 ? -1 : 1 };
      const back = planRoute(this.net, reverse, target.x, target.z, this.routeStyle, !!this.car, gate);
      if (back && (!plan || back.length + UTURN_PLAN_GAIN < plan.length)) { plan = back; from = reverse; }
    }
    if (!plan || plan.length < 5) return;
    const goal = this.net.roads.get(plan.goal.road);
    if (!goal) return;
    const pts = planPath(this.net, from, plan);
    if (pts.length < 4) return;
    const end = sampleRoad(goal, plan.goal.s);
    if (Math.hypot(pts.at(-2)! - end.x, pts.at(-1)! - end.z) > 2) return;
    return pts;
  }

  private replan() {
    this.replanT = 30;
    const goal = this.goal;
    const gate = this.gateOn() ? this.gate : null;
    const plan = (dir: 1 | -1) => (goal ? planRoute(this.net, { ...this.pos, dir }, goal.x, goal.z, this.routeStyle, !!this.car, gate) : null);
    // U ターンを待っている間は、回った後の向きで引く
    const dir = this.uTurnPending ? ((-this.pos.dir) as 1 | -1) : this.pos.dir;
    this.plan = plan(dir);
    if (this.upcoming && this.upcoming.selected !== null && this.upcoming.byPlan) this.upcoming.selected = null;
    // 今の向きの先に経路が無い（行き止まりの脇道など）か、後ろ向きの方がずっと短ければ U ターンする（前は今の向きにしか経路を探さず、
    // 行き止まりの脇道に入ると経路が引けないまま走っていた。配達の草案 36.13・37 章）
    if (this.autoUTurn && goal && !this.uTurnPending && this.road) {
      const back = plan((-dir) as 1 | -1);
      if (back && (!this.plan || back.length + UTURN_PLAN_GAIN < this.plan.length)) {
        this.plan = back;
        this.upcoming = null;
        // 止まっていればその場で向きを変えて引き直す。走っていれば減速して回る（回り始める時に引き直す）
        this.uTurn();
        return;
      }
    }
    this.applyPlan();
  }

  /** 近づいた接続点で、経路の腕を選んだ状態にする */
  private applyPlan() {
    const u = this.upcoming;
    const step = this.plan?.steps[0];
    if (!u || !step || step.junction !== u.junction.id || (u.selected !== null && !u.byPlan)) return;
    const i = u.choices.findIndex((c) => c.arm.road === step.arm.road && c.arm.dir === step.arm.dir && Math.abs(c.arm.s - step.arm.s) < 0.5);
    if (i >= 0) {
      u.selected = i;
      u.byPlan = true;
    }
  }

  /** 走っている時に頼まれた U ターン（減速してから回る） */
  uTurnPending = false;

  /**
   * U ターン。止まっていればその場で向きを変える。走っていれば UTURN_SPEED まで減速してから、
   * 道の反対側の車線へ小さく回る（配達の草案 27 章）。接続点を曲がっている途中は、曲がり終えてから
   */
  uTurn(): boolean {
    if (!this.road) return false;
    if (this.speed <= 0.5 && !this.turn) {
      this.pos.dir = (-this.pos.dir) as 1 | -1;
      this.upcoming = null;
      this.uTurns++;
      this.uTurnPending = false;
      if (this.goal) this.replan();
      return true;
    }
    this.uTurnPending = true;
    return true;
  }

  /** 道の反対側の車線へ回る線を引いて、その線を走り始める */
  private startUTurnArc() {
    const road = this.road!;
    const dir = this.pos.dir;
    const s2 = Math.max(0, Math.min(road.length, this.pos.s + dir * UTURN_AHEAD));
    const a = sampleRoad(road, this.pos.s);
    const dx = a.dx * dir;
    const dz = a.dz * dir;
    const p0 = { x: a.x - dz * this.offset, y: a.y, z: a.z + dx * this.offset };
    const b = sampleRoad(road, s2);
    const ex = -b.dx * dir;
    const ez = -b.dz * dir;
    const hw = road.width / 2;
    this.laneShift = 0;
    const offOut = Math.max(-hw + 0.5, Math.min(hw - 0.5, -road.width / 4));
    const p1 = { x: b.x - ez * offOut, y: b.y, z: b.z + ex * offOut };
    const pts = cornerCurve(p0, dx, dz, p1, ex, ez, 12);
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.sqrt((pts[i].x - pts[i - 1].x) ** 2 + (pts[i].z - pts[i - 1].z) ** 2));
    this.pos = { road: road.id, s: s2, dir: (-dir) as 1 | -1 };
    this.offset = offOut;
    this.turn = { junction: "", pts, acc, d0: [dx, dz], d1: [ex, ez], length: acc[acc.length - 1], d: 0, to: { ...this.pos }, off: offOut };
    this.upcoming = null;
    this.uTurns++;
    this.uTurnPending = false;
    if (this.goal) this.replan();
  }

  /**
   * 推進に使う出力 (W)。漕いだ出力 × 補助の倍率。ペースの速さより遅い間は、少なくとも CRUISE_FORCE の力になるようにする
   * （速さとの差が CRUISE_TAPER より小さくなると弱める。上りでは坂の分を引くので、上りの速さは倍率だけの時と同じ）
   */
  private propulsionWatts(): number {
    const w = this.watts * this.assist * this.careDrive;
    if (this.uTurnPending) return this.watts;
    if (this.cruise <= 0 || this.watts <= 0 || this.speed >= this.cruise) return w;
    const k = Math.min(1, (this.cruise - this.speed) / CRUISE_TAPER);
    const climb = this.bike.mass * 9.80665 * Math.max(0, this.grade);
    const force = Math.max(0, CRUISE_FORCE - climb) * k;
    return Math.max(w, force * this.careDrive * Math.max(0.5, this.speed));
  }

  /** 1歩進める（DT 秒）。道路が読み込まれていなければ止まって待つ */
  step(dt = DT) {
    const road = this.road;
    if (!road) {
      this.speed = 0;
      return;
    }
    const { watts, brake } = this.power.read(dt);
    const here = sampleRoad(road, this.pos.s);
    this.grade = this.turn ? this.turnGrade() : here.grade * this.pos.dir;
    this.bike.crr = CRR[road.surface] * this.careCrr;
    this.bike.brakeDecel = DEFAULT_BIKE.brakeDecel * this.careBrake;
    // カーブの上限速度は 1/20 秒ごとに求める
    this.curveT -= dt;
    if (this.curveT <= 0) {
      this.curveT = 0.05;
      this.curveLimit = this.curveSpeedLimit();
    }
    // 冒険の距離が足りない時は、未走行の区間の手前で止まれるように減速する（冒険の草案 2.1）
    const gEdge = this.gateEdge();
    const edge = Math.min(this.adventureEdge(), gEdge);
    const limit = edge < Infinity ? Math.min(this.curveLimit, Math.sqrt(2 * ADVENTURE_DECEL * Math.max(0, edge - EDGE_MARGIN))) : this.curveLimit;
    this.autoBrake = this.speed > limit ? Math.min(1, (this.speed - limit) * 0.6 + 0.15) : 0;
    // U ターンを頼まれていたら UTURN_SPEED まで減速する。それより遅くても接続点を曲がっている途中なら、
    // 止まって動けなくならないよう、曲がり終えるまで軽く漕いで進む（ブラウザで、交差点の中で止まったまま回らなかった）
    const pend = this.uTurnPending;
    const slowEnough = pend && this.speed <= UTURN_SPEED;
    this.brake = Math.max(brake, this.autoBrake, pend && !slowEnough ? 1 : 0);
    this.watts = this.autoBrake > 0 || (pend && !slowEnough) ? 0 : slowEnough ? (this.turn ? UTURN_CRAWL_W : 0) : watts;
    let dist: number;
    if (this.car) {
      // 車: 目標の速さ（道の制限速度まで）へ加速。ブレーキ・自動の減速・U ターンの減速で減速。上りでは加速が鈍る
      const lim = (SPEED_LIMIT[road.cls] ?? 8) * (this.car.speed ?? 1);
      const target = this.uTurnPending && !slowEnough ? 0 : Math.min(this.carTarget, lim, slowEnough && this.turn ? 2 : Infinity);
      const v0 = this.speed;
      let v = v0;
      if (this.brake > 0) v = Math.max(0, v - this.car.brake * this.brake * dt);
      else if (v < target) v = Math.min(target, v + this.car.accel * Math.max(0.3, 1 - Math.max(0, this.grade) * 6) * dt);
      else v = Math.max(target, v - 1.2 * dt);
      this.watts = 0;
      this.speed = v;
      dist = ((v0 + v) / 2) * dt;
    } else {
      const r = integrateSpeed(this.speed, this.grade, this.brake, this.propulsionWatts(), dt, this.bike);
      dist = r.distance;
      this.speed = r.speed;
    }
    if (edge < Infinity && dist >= edge - EDGE_MARGIN) {
      dist = Math.max(0, edge - EDGE_MARGIN);
      this.speed = 0;
    }
    const stuck = edge < Infinity && edge - EDGE_MARGIN < 0.05;
    this.gated = stuck && gEdge - EDGE_MARGIN < 0.05;
    this.blocked = stuck && !this.gated;
    // 通れない所の手前で止まったら折り返す（行き止まりと同じ）
    if (this.gated && this.speed < 0.5 && !this.uTurnPending) {
      this.uTurn();
      // 回った先もすぐ塞がっている（通れない所に挟まれた短い区間）なら、出られるまで効かせない
      if (this.gateEdge() < RIDDEN_BIN) this.gateFreeUntil = this.odometer + GATE_FREE;
    }
    this.advance(dist);
    if (this.uTurnPending && !this.turn && this.speed <= UTURN_SPEED && this.road) this.startUTurnArc();
    this.time += dt;
    // 冒険の距離は、未走行の 10m の区切りに入った時に 1 区切り分を使う
    if (dist > 0 && this.ridden.mark(this.pos.road, this.pos.s) && this.adventure) this.adventure.spend(RIDDEN_BIN);
    // 左右位置は目標へ: 少なくとも LANE_RATE の速さで動き、離れている時はその割合で速く（はね返りの間はさらに速く）。
    // 前は割合だけで寄せていて、0.8m 動くのに 2 秒以上かかり、押してもすぐ動かないように見えた（ユーザーの指摘 2026-11-26）
    let target = this.defaultOffset();
    if (this.yoseT > 0) {
      target += this.yoseDir * YOSE_M * Math.sin(Math.PI * (1 - this.yoseT / YOSE_S));
      this.yoseT = Math.max(0, this.yoseT - dt);
    }
    const gap = target - this.offset;
    const step = Math.max(LANE_RATE * dt, Math.abs(gap) * Math.min(1, dt * (this.bumpT > 0 ? BUMP_SLIDE : 1.5)));
    this.offset += Math.max(-step, Math.min(step, gap));
    if (this.bumpT > 0) this.bumpT = Math.max(0, this.bumpT - dt);
    const y = this.turn ? this.turnPoint(this.turn.d).y : sampleRoad(this.road!, this.pos.s).y;
    if (!Number.isNaN(this.lastY) && y > this.lastY) this.climb += y - this.lastY;
    this.lastY = y;
    if (this.replanAfterJunction) {
      this.replanAfterJunction = false;
      this.replan();
    }
    if (this.goal) {
      // 読み込んだ道路が増えるので、ときどき引き直す
      this.replanT -= dt;
      if (this.replanT <= 0) this.replan();
      if (this.plan && this.atGoal(this.plan.goal)) {
        this.goal = null;
        this.plan = null;
        this.goalReached = true;
      }
    }
    this.updateUpcoming();
    this.applyPlan();
  }

  /**
   * 通れない所までの道のり (m)。今の道路の先を次の接続点まで（最大 EDGE_LOOK m）10m ごとに見る。
   * 接続点の先は、分岐の候補から通れない腕を外して止める（choicesAt）。gate が効かない・曲がっている途中は Infinity
   */
  gateEdge(): number {
    if (this.turn || !this.gateOn()) return Infinity;
    const road = this.road!;
    const g = this.gate!;
    const dir = this.pos.dir;
    const nj = this.nextJunction(road);
    const stop = nj ? Math.abs(nj.s - this.pos.s) : Infinity;
    // 次の接続点の上（接続点そのものが通れない所の中なら、その手前で止める）まで見る
    for (let d = RIDDEN_BIN; d <= EDGE_LOOK + RIDDEN_BIN; d += RIDDEN_BIN) {
      const last = d >= stop;
      const dd = last ? stop : d;
      if (dd > EDGE_LOOK) break;
      const s = this.pos.s + dir * dd;
      if (s < 0 || s > road.length) break;
      const p = sampleRoad(road, s);
      if (g(p.x, p.z)) {
        if (dd <= 40) this.hitGate(p.x, p.z);
        return Math.max(0, dd - RIDDEN_BIN);
      }
      if (last) break;
    }
    return Infinity;
  }

  /**
   * 冒険の距離で進める所までの道のり (m)。今の道路の先を 10m の区切りごとに見て、未走行の区切りに入るたびに 1 区切り分（10m）を残りから引く。
   * 残りが 1 区切りに足りない未走行の区切りの手前までを返す。
   * 残りが十分ある・冒険でない・接続点を曲がっている間は Infinity（曲がり終えた先の道路でまた見る）
   */
  adventureEdge(): number {
    const adv = this.adventure;
    if (!adv || this.turn || adv.balance > EDGE_LOOK) return Infinity;
    const road = this.road;
    if (!road) return Infinity;
    const dir = this.pos.dir;
    let s = this.pos.s;
    let left = adv.balance;
    let dist = 0;
    while (dist < EDGE_LOOK) {
      // この区切りの終わり（進む向き）
      let end = dir > 0 ? (Math.floor(s / RIDDEN_BIN) + 1) * RIDDEN_BIN : (Math.ceil(s / RIDDEN_BIN) - 1) * RIDDEN_BIN;
      end = Math.max(0, Math.min(road.length, end));
      const len = Math.abs(end - s);
      if (len < 1e-9) return Infinity; // 道路の端（その先は接続点を越えた道路で見る）
      const mid = (s + end) / 2;
      if (!this.ridden.has(road.id, mid)) {
        if (left < RIDDEN_BIN) return dist;
        left -= RIDDEN_BIN;
      }
      dist += len;
      s = end;
    }
    return Infinity;
  }

  /** ds だけ道路網を進む */
  private advance(ds: number) {
    let left = ds;
    for (let guard = 0; left > 1e-9 && guard < 16; guard++) {
      const t = this.turn;
      if (t) {
        const rest = t.length - t.d;
        if (rest > left) {
          t.d += left;
          this.odometer += left;
          return;
        }
        this.odometer += rest;
        left -= rest;
        this.turn = null;
        continue;
      }
      const road = this.road;
      if (!road) return;
      const next = this.nextJunction(road);
      // 別の道路へ曲がるなら、入る腕の口で曲がり始める
      const plan = next && (next.s - this.pos.s) * this.pos.dir < 40 ? this.turnPlanAt(next.junction, next.s) : null;
      const end = plan ? plan.entryS : next ? next.s : this.pos.dir > 0 ? road.length : 0;
      const remain = (end - this.pos.s) * this.pos.dir;
      if (remain > left) {
        this.pos.s += left * this.pos.dir;
        this.odometer += left;
        return;
      }
      if (remain > 0) {
        this.pos.s = end;
        this.odometer += remain;
        left -= remain;
      }
      if (!next) {
        // 接続点が読み込まれていない道路の端: 止まって待つ
        this.speed = 0;
        return;
      }
      if (plan) this.startTurn(next.junction, next.s, plan);
      else {
        this.pos.s = next.s;
        this.passJunction(next.junction, next.s);
      }
    }
  }

  /** 接続点 j で選んでいる（選んでいなければ既定の）候補 */
  private pickAt(j: Junction, s: number): Choice | undefined {
    const u = this.upcoming && this.upcoming.junction.id === j.id ? this.upcoming : null;
    if (u) return u.choices[u.selected ?? u.defaultIndex];
    const c = this.choicesAt(j, s);
    return c.choices[c.defaultIndex];
  }

  /** 接続点 j（今の道路の道のり s）で別の道路・向きへ曲がるなら、曲がり始める所と曲がり終える所 */
  private turnPlanAt(j: Junction, s: number, pick = this.pickAt(j, s)): TurnPlan | null {
    if (!pick) return null;
    const road = this.road!;
    if (pick.arm.road === road.id && pick.arm.dir === this.pos.dir) return null;
    const shape = junctionShape(this.net, j);
    const inArm = shape.arms.find((a) => a.arm.road === road.id && a.arm.dir === -this.pos.dir && Math.abs(a.arm.s - s) < 0.5);
    const outArm = shape.arms.find((a) => a.arm.road === pick.arm.road && a.arm.dir === pick.arm.dir && Math.abs(a.arm.s - pick.arm.s) < 0.5);
    if (!inArm || !outArm) return null;
    const out = this.net.roads.get(pick.arm.road)!;
    const hw = out.width / 2;
    const offOut = Math.max(-hw + 0.5, Math.min(hw - 0.5, -out.width / 4 + this.laneShift));
    return { entryS: inArm.mouthS, to: { road: out.id, s: outArm.mouthS, dir: pick.arm.dir }, offOut };
  }

  /** 曲がる線: 入る道路の fromS（左右位置 offIn）から、出る腕の口の車線へ */
  private turnLine(plan: TurnPlan, fromS: number, offIn: number): { pts: Vec3[]; acc: number[]; d0: [number, number]; d1: [number, number] } {
    const road = this.road!;
    const a = sampleRoad(road, fromS);
    const dx = a.dx * this.pos.dir;
    const dz = a.dz * this.pos.dir;
    const p0 = { x: a.x - dz * offIn, y: a.y, z: a.z + dx * offIn };
    const out = this.net.roads.get(plan.to.road)!;
    const b = sampleRoad(out, plan.to.s);
    const ex = b.dx * plan.to.dir;
    const ez = b.dz * plan.to.dir;
    const p1 = { x: b.x - ez * plan.offOut, y: b.y, z: b.z + ex * plan.offOut };
    const chord = Math.sqrt((p1.x - p0.x) ** 2 + (p1.z - p0.z) ** 2);
    const pts = cornerCurve(p0, dx, dz, p1, ex, ez, Math.max(4, Math.ceil(chord / 1.5)));
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.sqrt((pts[i].x - pts[i - 1].x) ** 2 + (pts[i].z - pts[i - 1].z) ** 2));
    return { pts, acc, d0: [dx, dz], d1: [ex, ez] };
  }

  private startTurn(j: Junction, s: number, plan: TurnPlan) {
    const line = this.turnLine(plan, this.pos.s, this.offset);
    // 接続点を通った扱い（経路の段を進める、候補を消す）は曲がり始めた時にする
    this.passJunction(j, s, true);
    this.pos = { ...plan.to };
    this.offset = plan.offOut;
    const length = line.acc[line.acc.length - 1];
    this.turn = length > 0.05 ? { junction: j.id, pts: line.pts, acc: line.acc, d0: line.d0, d1: line.d1, length, d: 0, to: plan.to, off: plan.offOut } : null;
  }

  /** 曲がる線の上で距離 d の点と向き */
  private turnPoint(d: number): Vec3 & { dx: number; dz: number } {
    const t = this.turn!;
    let i = 1;
    while (i < t.pts.length - 1 && t.acc[i] < d) i++;
    const a = t.pts[i - 1];
    const b = t.pts[i];
    const seg = t.acc[i] - t.acc[i - 1] || 1;
    const f = Math.max(0, Math.min(1, (d - t.acc[i - 1]) / seg));
    // 向きは点ごとの向き（前後の点の差）の間を補間する
    const dirAt = (k: number) => {
      if (k <= 0) return t.d0;
      if (k >= t.pts.length - 1) return t.d1;
      const p = t.pts[Math.max(0, k - 1)];
      const q = t.pts[Math.min(t.pts.length - 1, k + 1)];
      const x = q.x - p.x;
      const z = q.z - p.z;
      const l = Math.sqrt(x * x + z * z) || 1;
      return [x / l, z / l];
    };
    const da = dirAt(i - 1);
    const db = dirAt(i);
    let dx = da[0] + (db[0] - da[0]) * f;
    let dz = da[1] + (db[1] - da[1]) * f;
    const l = Math.sqrt(dx * dx + dz * dz) || 1;
    dx /= l;
    dz /= l;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, dx, dz };
  }

  private turnGrade(): number {
    const t = this.turn!;
    const a = this.turnPoint(Math.max(0, t.d - 1));
    const b = this.turnPoint(Math.min(t.length, t.d + 1));
    const h = Math.sqrt((b.x - a.x) ** 2 + (b.z - a.z) ** 2);
    return h > 0.01 ? (b.y - a.y) / h : 0;
  }

  /** 進む向きで次にある接続点（今いる位置ちょうどのものは除く） */
  private nextJunction(road: Road): { junction: Junction; s: number } | null {
    const list = this.net.junctionsOn(road.id);
    if (this.pos.dir > 0) {
      for (const j of list) if (j.s > this.pos.s + 1e-6) return j;
    } else {
      for (let i = list.length - 1; i >= 0; i--) if (list[i].s < this.pos.s - 1e-6) return list[i];
    }
    return null;
  }

  private choicesAt(j: Junction, s: number): { choices: Choice[]; defaultIndex: number; closed: Choice[] } {
    const road = this.road!;
    const here = sampleRoad(road, s);
    const hx = here.dx * this.pos.dir;
    const hz = here.dz * this.pos.dir;
    const choices: Choice[] = [];
    const closed: Choice[] = [];
    const gate = this.gateOn() ? this.gate : null;
    for (const a of j.arms) {
      const r = this.net.roads.get(a.road);
      if (!r) continue;
      // 来た道へ戻る腕は除く
      if (a.road === road.id && Math.abs(a.s - s) < 0.5 && a.dir === -this.pos.dir) continue;
      // 車は自転車道へ曲がらない（配達の草案 33 章）
      if (this.car && r.kind === "cycleway") continue;
      const p0 = sampleRoad(r, a.s);
      const p1 = sampleRoad(r, Math.max(0, Math.min(r.length, a.s + a.dir * 20)));
      let ax = p1.x - p0.x;
      let az = p1.z - p0.z;
      const l = Math.hypot(ax, az) || 1;
      ax /= l;
      az /= l;
      const angle = Math.atan2(hx * az - hz * ax, hx * ax + hz * az);
      const dest = this.net.destinationOf(a);
      const c = { arm: a, angle, destination: dest.name, distance: dest.distance, straightOn: a.road === road.id && a.dir === this.pos.dir };
      // まだ通れない地区へ入る腕は候補にしない（腕の口から GATE_ARM m 先で見る）
      if (gate) {
        const q = sampleRoad(r, Math.max(0, Math.min(r.length, a.s + a.dir * GATE_ARM)));
        if (gate(q.x, q.z)) {
          closed.push(c);
          continue;
        }
      }
      choices.push(c);
    }
    choices.sort((p, q) => p.angle - q.angle);
    let def = -1;
    let best = Infinity;
    choices.forEach((c, i) => {
      // 同じ道路をそのまま進むなら少し優先する
      const score = Math.abs(c.angle) - (c.straightOn ? 0.2 : 0);
      if (score < best) {
        best = score;
        def = i;
      }
    });
    return { choices, defaultIndex: def, closed };
  }

  private passJunction(j: Junction, s: number, turning = false) {
    if (this.onJunction && this.road) {
      const a = sampleRoad(this.road, s);
      this.onJunction(j, a.dx * this.pos.dir, a.dz * this.pos.dir);
    }
    let u = this.upcoming;
    if (!u || u.junction.id !== j.id) {
      const c = this.choicesAt(j, s);
      u = { junction: j, distance: 0, s, choices: c.choices, defaultIndex: c.defaultIndex, selected: null };
    }
    const pick = u.choices[u.selected ?? u.defaultIndex];
    this.upcoming = null;
    // 経路: 予定どおりなら次の段へ、外れたら引き直す
    if (this.plan) {
      const st = this.plan.steps[0];
      const onPlan = st && st.junction === j.id && pick && st.arm.road === pick.arm.road && st.arm.dir === pick.arm.dir;
      if (onPlan) this.plan.steps.shift();
      else this.replanAfterJunction = true;
    }
    if (!pick) {
      // 行き止まり: 折り返す
      this.pos.dir = (-this.pos.dir) as 1 | -1;
      this.speed = Math.min(this.speed, 2);
      this.uTurns++;
      if (this.goal) this.replanAfterJunction = true;
      return;
    }
    if (!turning && (pick.arm.road !== this.pos.road || pick.arm.dir !== this.pos.dir)) {
      this.pos = { road: pick.arm.road, s: pick.arm.s, dir: pick.arm.dir };
    }
  }

  private updateUpcoming() {
    const road = this.road;
    if (!road) return;
    const next = this.nextJunction(road);
    if (!next) {
      this.upcoming = null;
      return;
    }
    const d = (next.s - this.pos.s) * this.pos.dir;
    if (d > CHOICE_DISTANCE) {
      if (this.upcoming && this.upcoming.junction.id !== next.junction.id) this.upcoming = null;
      return;
    }
    if (!this.upcoming || this.upcoming.junction.id !== next.junction.id) {
      const c = this.choicesAt(next.junction, next.s);
      this.upcoming = { junction: next.junction, distance: d, s: next.s, choices: c.choices, defaultIndex: c.defaultIndex, selected: null, closed: c.closed };
      const shut = c.closed[0];
      const sr = shut && this.net.roads.get(shut.arm.road);
      if (sr) {
        const q = sampleRoad(sr, Math.max(0, Math.min(sr.length, shut.arm.s + shut.arm.dir * GATE_ARM)));
        this.hitGate(q.x, q.z);
      }
    }
    this.upcoming.distance = d;
  }

  /** 先 140m の道（選んだ進路に沿う）の曲率から、今出してよい速度の上限 */
  private curveSpeedLimit(): number {
    const pts = this.pathAhead(LOOKAHEAD, 4);
    let limit = Infinity;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1];
      const abx = b.x - a.x, abz = b.z - a.z, bcx = c.x - b.x, bcz = c.z - b.z;
      const cross = abx * bcz - abz * bcx;
      const la = Math.hypot(abx, abz), lb = Math.hypot(bcx, bcz), lc = Math.hypot(c.x - a.x, c.z - a.z);
      if (cross === 0 || la < 0.5 || lb < 0.5) continue;
      const R = (la * lb * lc) / (2 * Math.abs(cross));
      const vmax = Math.sqrt(LATERAL_ACCEL * R);
      // その地点までに CURVE_DECEL で落とせる速度
      const allowed = Math.sqrt(vmax * vmax + 2 * CURVE_DECEL * Math.max(0, b.d - 4));
      if (allowed < limit) limit = allowed;
    }
    return limit;
  }

  /** 進む向きの先の点の列（接続点では選んだ／既定の進路へ、曲がる線に沿って） */
  pathAhead(dist: number, step: number): { x: number; y: number; z: number; d: number }[] {
    const out: { x: number; y: number; z: number; d: number }[] = [];
    let road = this.road;
    if (!road) return out;
    let s = this.pos.s;
    let dir = this.pos.dir;
    let d = 0;
    // 道路の上の点も、曲がる線と同じく今の車線の位置で取る（中心線で取ると、曲がる線とのつなぎ目で横に跳び、
    // 急なカーブに見えて直進の交差点でも減速していた。北海道の世界は交差点ごとに道路が分かれるので、ほぼ全部の交差点で起きた）
    let off = this.offset;
    if (this.turn) {
      const t = this.turn;
      const p = this.turnPoint(t.d);
      out.push({ x: p.x, y: p.y, z: p.z, d: 0 });
      for (let q = 0; q < t.pts.length; q++) {
        if (t.acc[q] <= t.d) continue;
        d = t.acc[q] - t.d;
        out.push({ x: t.pts[q].x, y: t.pts[q].y, z: t.pts[q].z, d });
      }
      if (d > dist) return out;
      d += step;
      s += dir * step;
    }
    let usedChoice = false;
    for (let guard = 0; d <= dist && guard < 200; guard++) {
      if (s < 0 || s > road.length) break;
      const p = sampleRoad(road, s);
      out.push({ x: p.x - p.dz * dir * off, y: p.y, z: p.z + p.dx * dir * off, d });
      let ns = s + dir * step;
      // 接続点を越える時は進路の先へ
      const u = this.upcoming;
      if (!usedChoice && u && road.id === this.pos.road && (u.s - s) * dir >= 0 && (u.s - ns) * dir < 0) {
        const pick = u.choices[u.selected ?? u.defaultIndex];
        usedChoice = true;
        const plan = pick ? this.turnPlanAt(u.junction, u.s, pick) : null;
        if (plan) {
          // 入る口から出る口までは曲がる線をたどる（口が後ろにあれば今の位置から）
          const from = (plan.entryS - this.pos.s) * dir > 0 ? plan.entryS : this.pos.s;
          const line = this.turnLine(plan, from, this.defaultOffset());
          const base = d - (s - from) * dir;
          // 入る口より先に置いた点は捨てる
          while (out.length > 1 && out[out.length - 1].d > base) out.pop();
          for (let q = 0; q < line.pts.length; q++) out.push({ x: line.pts[q].x, y: line.pts[q].y, z: line.pts[q].z, d: base + line.acc[q] });
          road = this.net.roads.get(plan.to.road)!;
          dir = plan.to.dir;
          off = plan.offOut;
          d = base + line.acc[line.acc.length - 1] + step;
          s = plan.to.s + dir * step;
          continue;
        }
        if (pick && (pick.arm.road !== road.id || pick.arm.dir !== dir)) {
          const r2 = this.net.roads.get(pick.arm.road);
          if (r2) {
            const over = step - Math.abs(u.s - s);
            road = r2;
            dir = pick.arm.dir;
            ns = pick.arm.s + dir * over;
          }
        }
      }
      if (ns < 0 || ns > road.length) break;
      s = ns;
      d += step;
    }
    return out;
  }

  /** 行き先に着いたか（goalReached。判定は下の reachedGoal） */
  private atGoal(goal: { road: string; s: number }): boolean {
    if (this.pos.road !== goal.road) return false;
    const road = this.net.roads.get(goal.road);
    if (!road) return false;
    return reachedGoal(this.pos, this.pose(), goal, sampleRoad(road, goal.s));
  }

  /** 今の位置（世界座標、左右位置を含む）と進行方向 */
  pose() {
    const road = this.road!;
    if (this.turn) {
      const p = this.turnPoint(this.turn.d);
      // 曲がる途中に押した左右の操作・「横」も、線の右へずらして出す。前は線だけをたどり、左右位置は見えない所で動いて、
      // 出た所で押した方へ跳んでいた（配達の草案 40 章）。曲がり始めは offset = off なので、線の始まりとつながる
      const k = this.offset - this.turn.off;
      return { x: p.x - p.dz * k, y: p.y, z: p.z + p.dx * k, dx: p.dx, dz: p.dz, grade: this.turnGrade(), spacing: roadSpacing(road) };
    }
    const p = sampleRoad(road, this.pos.s);
    const dx = p.dx * this.pos.dir;
    const dz = p.dz * this.pos.dir;
    // 右向き = (−dz, dx)
    return { x: p.x - dz * this.offset, y: p.y, z: p.z + dx * this.offset, dx, dz, grade: p.grade * this.pos.dir, spacing: roadSpacing(road) };
  }
}

/**
 * 行き先に着いたか。行き先の道（pos.road === goal.road）を走っている時だけ数える。
 * - 道の上の距離 |s − goal.s| が GOAL_REACH m 未満、または
 * - 行き先の点 goalPt の GOAL_REACH m 以内（高さの差 5m 以内。上を通る橋では着かない）。行き先が交差点の真ん中（道の端 s = 0）だと、
 *   道は交差点の口から始まるので道の上の距離では近づけず、通り過ぎては U ターンを繰り返していた（島の港、島の草案 15.8）。
 *   行き先の道を走っていない時は数えない（交わる道を素通りしただけで、角のそばの行き先に着いたことになるため。島の草案 15.13）
 */
export function reachedGoal(
  pos: { road: string; s: number },
  pose: { x: number; y: number; z: number },
  goal: { road: string; s: number },
  goalPt: { x: number; y: number; z: number },
): boolean {
  if (pos.road !== goal.road) return false;
  if (Math.abs(pos.s - goal.s) < GOAL_REACH) return true;
  const dx = pose.x - goalPt.x;
  const dz = pose.z - goalPt.z;
  return dx * dx + dz * dz < GOAL_REACH * GOAL_REACH && Math.abs(pose.y - goalPt.y) < 5;
}

/** 行き先に着いたとする距離 (m) */
export const GOAL_REACH = 15;
