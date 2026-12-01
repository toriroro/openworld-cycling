// 近くの NPC の配達員を、プレイヤーと同じ人の形・自転車で描く（配達の草案 30 章）。
// 交通の箱の形（vehicle-shapes.ts の courier）はプレイヤーの形の横で浮いて見えたので、近い数人だけ置き換える。遠くは箱の形のまま。
// sim/traffic の状態を読むだけ。

import * as THREE from "three";
import { type BodyType, DEFAULT_OUTFIT, type Outfit } from "../shared/outfit.ts";
import type { Traffic, Vehicle } from "../sim/traffic/traffic.ts";
import { CyclistModel } from "./cyclist/cyclist.ts";

/** 置き換える人数と距離 (m)【初期値】 */
const SLOTS = 4;
const RANGE = 70;

const FRAMES = ["#2a2d30", "#8e9497", "#e9e7e0", "#2b4f8e", "#16191c"];
const SKINS = ["#b07850", "#c99a74", "#8d5a3a", "#d8b08c"];
const HELMETS = ["#e9e7e0", "#16191c", "#8e9497"];
/** 配達員の体の割合（2026-11-30、ユーザーの指定「女性や老若男女」）【初期値】: 20 人あたり 男性 6・女性 5・若者 4・年配の男性 3・年配の女性 2 */
const BODIES: BodyType[] = [...Array(6).fill("man"), ...Array(5).fill("woman"), ...Array(4).fill("youth"), ...Array(3).fill("senior"), ...Array(2).fill("senior-woman")];
/** 髪の色: 年配は灰・白、ほかは黒・焦げ茶・茶（若者は金も） */
const HAIR: Record<BodyType, string[]> = {
  man: ["#141210", "#141210", "#3b2a1e"],
  woman: ["#141210", "#3b2a1e", "#7a5434"],
  youth: ["#141210", "#3b2a1e", "#7a5434", "#c09a62"],
  senior: ["#8c8a86", "#e2e0da", "#8c8a86"],
  "senior-woman": ["#8c8a86", "#e2e0da", "#3b2a1e"],
};

function outfitFor(v: Vehicle): Outfit {
  const k = v.id;
  // 体は識別子を混ぜて選ぶ（色の選び方 k % n と並びがそろわないように）
  const body = BODIES[(Math.imul(k, 0x9e3779b1) >>> 7) % BODIES.length];
  return {
    ...DEFAULT_OUTFIT,
    bike: { ...DEFAULT_OUTFIT.bike, frame: k % 3 === 0 ? "steel" : "climb", frameColor: FRAMES[k % FRAMES.length], accentColor: "#16191c", tireWall: "black", wheels: "low" },
    rider: {
      ...DEFAULT_OUTFIT.rider,
      jerseyPattern: "plain",
      jerseyColor: v.color,
      jerseyAccent: "#16191c",
      bibColor: "#1c1d20",
      helmetColor: HELMETS[(k >>> 2) % HELMETS.length],
      skinColor: SKINS[(k >>> 1) % SKINS.length],
      body,
      hairColor: HAIR[body][(k >>> 3) % HAIR[body].length],
      sockLength: "short",
      sockColor: "#1c1d20",
      shoeColor: "#2a2d30",
    },
  } as Outfit;
}

interface Slot {
  model: CyclistModel;
  id: number | null;
  distance: number;
}

export class NpcRiderView {
  readonly group = new THREE.Group();
  private slots: Slot[] = [];
  /** 人の形で描いている配達員（交通の描画で箱の形を隠す） */
  readonly drawn = new Set<number>();

  constructor() {
    this.group.name = "npc-riders";
  }

  /** 描く。enabled でなければ全部隠す。cx, cz は自転車（プレイヤー）の位置 */
  update(traffic: Traffic, originX: number, originZ: number, cx: number, cz: number, dt: number, enabled: boolean) {
    this.drawn.clear();
    const near = enabled
      ? traffic.vehicles
          .filter((v) => v.type === "courier" && Math.abs(v.x - cx) < RANGE && Math.abs(v.z - cz) < RANGE)
          .map((v) => ({ v, d: Math.hypot(v.x - cx, v.z - cz) }))
          .filter((x) => x.d < RANGE)
          .sort((a, b) => a.d - b.d)
          .slice(0, SLOTS)
          .map((x) => x.v)
      : [];
    if (near.length && !this.slots.length) {
      // 人の形は使う時に作る（形の読み込みがあるので、配達の範囲に入るまで作らない）
      for (let i = 0; i < SLOTS; i++) {
        const model = new CyclistModel(DEFAULT_OUTFIT, "low");
        model.group.visible = false;
        this.group.add(model.group);
        this.slots.push({ model, id: null, distance: 0 });
      }
    }
    const want = new Set(near.map((v) => v.id));
    // 続けて描いている人は同じ形のまま（向きの追いかけが途切れないように）
    for (const s of this.slots) if (s.id !== null && !want.has(s.id)) s.id = null;
    for (const v of near) {
      let s = this.slots.find((x) => x.id === v.id);
      if (!s) {
        s = this.slots.find((x) => x.id === null);
        if (!s) continue;
        s.id = v.id;
        s.distance = 0;
        s.model.setOutfit(outfitFor(v));
        s.model.setCargo({ bag: v.color, rack: false, basket: v.color });
      }
      s.distance += v.speed * dt;
      s.model.group.visible = true;
      s.model.update(dt, v.x - originX, v.y + 0.02, v.z - originZ, v.dx, v.dz, v.grade, v.speed, v.speed > 0.5 ? 140 : 0, s.distance, false);
      this.drawn.add(v.id);
    }
    for (const s of this.slots) if (s.id === null) s.model.group.visible = false;
  }

  /**
   * 「横」で押された配達員をよろけさせる（配達の草案 39 章）。side は押された向き（相手の右が 1）。
   * 押された向きへ傾き、ハンドルを振って戻る。人の形で描いていなければ何もしない
   */
  stagger(id: number, side: 1 | -1) {
    const s = this.slots.find((x) => x.id === id);
    // 傾きは左が正なので、右（side 1）へ傾ける時は負
    s?.model.nudge(-side * STAGGER_LEAN, STAGGER_WOBBLE, STAGGER_S);
  }
}

/** よろけ: 傾き (rad)・ハンドルの振れ (rad)・時間 (s)【初期値】 */
const STAGGER_LEAN = 0.3;
const STAGGER_WOBBLE = 0.3;
const STAGGER_S = 0.9;
