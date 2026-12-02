// 店の仕入れ（業態の草案 16 章）: 工業地帯の工場・倉庫から、市街地の店へ届ける車の注文。
import { describe, expect, it } from "vitest";
import { Delivery, ORDER_KIND_LABELS, orderReward, rideBlocks, SUPPLY_DROP_RANGE, SUPPLY_PICKUP_RANGE, supplyOrder } from "../src/shared/delivery.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";
import { BUILDING_REC, BUILDING_STYLES, type HokkaidoBuildings } from "../src/shared/world/hokkaido.ts";
import { ISLAND_INDUSTRY } from "../src/shared/world/island.ts";
import type { Road } from "../src/shared/world/types.ts";
import { DEPOT_KINDS, depotKindOf, depotsNear, SHOP_SIGNS, shopsNear, signOf, supplyPairs } from "../src/shared/work-places.ts";
import { StreetWork } from "../src/sim/street-work.ts";

/** 東西の道を 120m おきに南北へ並べた格子（x −1,000〜3,000m、2m ごとの点、幅 8m） */
function streets(): Road[] {
  const out: Road[] = [];
  const n = 2001;
  for (let k = -8; k <= 8; k++) {
    const pts = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pts[i * 3] = i * 2 - 1000;
    out.push({ id: `r${k}`, cls: 2, width: 8, surface: "paved", origin: [0, k * 120], points: pts, length: 4000, spans: [], name: "", kind: "branch", start: `a${k}`, end: `b${k}` });
  }
  return out;
}

/** 建物の記録の入れ物の代わり（区画 250m。tests/work-places.test.ts と同じ形） */
function fakeBuildings(recs: { x: number; z: number; style: (typeof BUILDING_STYLES)[number]; seed: number }[]): HokkaidoBuildings {
  const cell = 250;
  const data = new Float32Array(recs.length * BUILDING_REC);
  const cells: Record<string, [number, number]> = {};
  const sorted = [...recs].sort((a, b) => Math.floor(a.x / cell) - Math.floor(b.x / cell) || Math.floor(a.z / cell) - Math.floor(b.z / cell));
  sorted.forEach((r, i) => {
    const o = i * BUILDING_REC;
    data[o] = r.x;
    data[o + 1] = r.z;
    data[o + 12] = BUILDING_STYLES.indexOf(r.style);
    data[o + 15] = r.seed;
    const k = `${Math.floor(r.x / cell)},${Math.floor(r.z / cell)}`;
    if (cells[k]) cells[k][1]++;
    else cells[k] = [i, 1];
  });
  return { index: { cell, rec: BUILDING_REC, cells }, data, cell: (cx: number, cz: number) => cells[`${cx},${cz}`] ?? null } as unknown as HokkaidoBuildings;
}

/** 看板が sign になる k 番目の種 */
const seedFor = (sign: number, k: number) => {
  for (let s = 1, n = 0; ; s++) if (signOf(s) === sign && n++ === k) return s;
};

/** 工場・倉庫（x 1,000m より東、道の脇）と、市街地の店（x −600〜600m、業種は全部）、工業地帯の外の大型店（strip）と家 */
function town() {
  const recs: { x: number; z: number; style: (typeof BUILDING_STYLES)[number]; seed: number }[] = [];
  for (let k = 0; k < 24; k++) recs.push({ x: 1060 + (k % 6) * 100, z: -350 + Math.floor(k / 6) * 240 + 12, style: "strip", seed: 900_000 + k });
  for (let sign = 0; sign < 32; sign++) recs.push({ x: -600 + (sign % 8) * 160, z: -360 + Math.floor(sign / 8) * 240 + 12, style: "shop", seed: seedFor(sign, 0) });
  recs.push({ x: 300, z: 132, style: "strip", seed: 800_001 });
  recs.push({ x: 1200, z: 252, style: "house", seed: 800_002 });
  return recs;
}

const zone = { ...ISLAND_INDUSTRY };

describe("店の仕入れ（業態の草案 16 章）", () => {
  it("工場・倉庫の種類は、どれも仕入れ先の業種を持ち、業種の番号は看板の範囲", () => {
    expect(DEPOT_KINDS.length).toBeGreaterThan(3);
    for (const k of DEPOT_KINDS) {
      expect(k.signs.length).toBeGreaterThan(0);
      for (const s of k.signs) expect(SHOP_SIGNS[s]).toBeDefined();
    }
    // 種から決まり、どの種類も出る
    const seen = new Set<number>();
    for (let s = 1; s < 2000; s++) seen.add(depotKindOf(s));
    expect(seen.size).toBe(DEPOT_KINDS.length);
    expect(depotKindOf(1234)).toBe(depotKindOf(1234));
  });

  it("工場・倉庫は、工業地帯の中の strip 型の建物だけ（工業地帯の外の大型店・家・店は入らない）", () => {
    const b = fakeBuildings(town());
    const ds = depotsNear(b, 0, 0, 3000, zone);
    expect(ds.length).toBe(24);
    for (const d of ds) {
      expect(d.x).toBeGreaterThanOrEqual(zone.x0);
      expect(DEPOT_KINDS[d.sign]).toBeDefined();
      expect(d.sign).toBe(depotKindOf(d.seed));
    }
    // 範囲 r と inside で絞れる
    expect(depotsNear(b, 0, 0, 900, zone).length).toBe(0);
    expect(depotsNear(b, 0, 0, 3000, zone, (x) => x < 1300).length).toBe(12);
  });

  it("組の候補: 受け取りは今いる所から決まった距離、届け先は種類の業種の店で決まった距離。同じ番号・種なら同じ組", () => {
    const b = fakeBuildings(town());
    const ds = depotsNear(b, 0, 0, 3000, zone);
    const shopsOf = (d: { x: number; z: number; sign: number }) => shopsNear(b, d.x, d.z, SUPPLY_DROP_RANGE[1], DEPOT_KINDS[d.sign].signs);
    let made = 0;
    for (let no = 1; no <= 40; no++) {
      const pairs = [...supplyPairs(ds, shopsOf, 0, 0, no, 77, SUPPLY_PICKUP_RANGE, SUPPLY_DROP_RANGE)];
      const again = [...supplyPairs(ds, shopsOf, 0, 0, no, 77, SUPPLY_PICKUP_RANGE, SUPPLY_DROP_RANGE)];
      expect(again.map(([d, s]) => `${d.id}>${s.id}`)).toEqual(pairs.map(([d, s]) => `${d.id}>${s.id}`));
      for (const [d, s] of pairs) {
        made++;
        const dp = Math.hypot(d.x, d.z);
        expect(dp).toBeGreaterThanOrEqual(SUPPLY_PICKUP_RANGE[0]);
        expect(dp).toBeLessThanOrEqual(SUPPLY_PICKUP_RANGE[1]);
        expect(DEPOT_KINDS[d.sign].signs).toContain(s.sign);
        const ds2 = Math.hypot(d.x - s.x, d.z - s.z);
        expect(ds2).toBeGreaterThanOrEqual(SUPPLY_DROP_RANGE[0]);
        expect(ds2).toBeLessThanOrEqual(SUPPLY_DROP_RANGE[1]);
      }
    }
    expect(made).toBeGreaterThan(40);
    // 近くに工場・倉庫が無ければ出ない
    expect([...supplyPairs(ds, shopsOf, -3000, 0, 1, 77, SUPPLY_PICKUP_RANGE, SUPPLY_DROP_RANGE)]).toEqual([]);
  });

  it("注文: 車の注文で、報酬・期限は大きい荷と同じ決め方。自転車では受けられない", () => {
    const depot = { name: "食品工場（東町1番地）", x: 1200, z: 0, kind: "shop" as const, id: "d" };
    const shop = { name: "食堂（南1条東1丁目）", x: 100, z: 0, kind: "shop" as const, id: "s" };
    const o = supplyOrder(depot, shop, 400, 0, 5);
    expect(o.kind).toBe("supply");
    expect(ORDER_KIND_LABELS[o.kind]).toBe("運輸・店の仕入れ");
    expect(o.source).toBe("app");
    expect(o.car).toBe(true);
    expect(o.pickedAtStart).toBe(false);
    expect(o.distance).toBeCloseTo(1100, 3);
    expect(o.approach).toBeCloseTo(800, 3);
    expect(o.reward).toBe(orderReward(1100, "cargo"));
    expect(rideBlocks(o, null)).not.toBeNull();
    expect(rideBlocks(o, "kei")).toBeNull();
    expect(rideBlocks(o, "van")).toBeNull();
    expect(rideBlocks(o, "truck")).toBeNull();
    // 受け取ってから届けると報酬が入る
    const d = new Delivery(o, 0, 0);
    expect(d.handoff(100, 0)).toBe("picked");
    const r = d.handoff(200, 1500);
    expect(r).not.toBe("picked");
    if (r !== "picked") {
      expect(r.late).toBe(false);
      expect(r.reward).toBe(o.reward + r.bonus);
    }
  });

  it("町の仕事から作る: 工場・倉庫の前で受け、市街地の店の前へ届ける。名前は種類と住所", () => {
    const pts: AddressPoint[] = [];
    for (let e = -8; e < 24; e++) for (let n = -4; n < 4; n++) pts.push({ name: `c${e}_${n}`, x: e * 120 + 60, z: n * 120 + 60 });
    const sw = new StreetWork({ roads: new Map(streets().map((r) => [r.id, r])) }, fakeBuildings(town()), new AddressBook(pts), () => true);
    const city = (x: number) => x < 1000;
    let n = 0;
    for (let no = 1; no <= 20; no++) {
      const o = sw.supplyOrder(0, 0, no, 31, zone, () => true, (x) => city(x));
      if (!o) continue;
      n++;
      expect(o.kind).toBe("supply");
      expect(o.car).toBe(true);
      expect(o.pickup.bx!).toBeGreaterThanOrEqual(zone.x0);
      expect(city(o.dropoff.bx!)).toBe(true);
      expect(DEPOT_KINDS.some((k) => o.pickup.name.startsWith(`${k.name}（`))).toBe(true);
      // 止まる所は道の上（建物の前）
      expect(Math.abs(o.pickup.z - Math.round(o.pickup.z / 120) * 120)).toBeLessThan(1);
      expect(Math.abs(o.dropoff.z - Math.round(o.dropoff.z / 120) * 120)).toBeLessThan(1);
    }
    expect(n).toBeGreaterThan(15);
    // 受け取りにしてよい所が無ければ出ない
    expect(sw.supplyOrder(0, 0, 1, 31, zone, () => false, () => true)).toBeNull();
  });
});
