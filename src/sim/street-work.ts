// 町を走っていて見つかる仕事（配達の草案 16 章、D2）: 道端の頼み事の人、旗の立つ家、店（受け取りの場所・常連）。
// 世界のデータと時刻から、いま近くにある物を拾い、止まった所にあれば注文を作る。描画・DOM には依存しない。

import { errandOrder, type DeliveryOrder, type Place, parcelOrder, REGULAR_AFTER, SUPPLY_DROP_RANGE, SUPPLY_PICKUP_RANGE, supplyOrder } from "../shared/delivery.ts";
import { type AddressBook, shortAddress } from "../shared/world/address.ts";
import { hash } from "../shared/world/hash.ts";
import type { HokkaidoBuildings } from "../shared/world/hokkaido.ts";
import type { Road } from "../shared/world/types.ts";
import { CHAIN_NAMES, chainOf } from "../shared/rest-stops.ts";
import { worldDay } from "../shared/world/weather.ts";
import { DEPOT_KINDS, depotsNear, type Errand, errandsNear, GOODS_SIGNS, houseFlag, housesNear, MEAL_SIGNS, type Rect, roadSpot, type RoadSpot, SHOP_SIGNS, shopsNear, supplyPairs, type WorkBuilding } from "../shared/work-places.ts";

/** 頼み事の人・旗の家を拾う範囲 (m)、拾い直す間隔 (s)【初期値】 */
const ERRAND_RANGE = 450;
const FLAG_RANGE = 320;
const REFRESH_S = 1;
/** 止まった所からこの距離 (m) 以内の頼み事・旗の家で頼まれる【初期値】（経路の終わりで止まると 15m ほど前後するので、受け渡しの 30m と揃える） */
export const ASK_REACH = 30;
/** 店・家の前の止まる所を探す距離 (m) */
const SPOT_SEARCH = 40;

export interface FlaggedHouse {
  /** 家と窓から作る識別子 */
  id: string;
  house: WorkBuilding;
  /** 家の前の止まる所 */
  spot: RoadSpot;
  /** 旗を立てる所（道の端から家の側へ寄せた所） */
  x: number;
  y: number;
  z: number;
}

/** 地図の工場・倉庫の印（店の仕入れの受け取り。業態の草案 16 章）。name は DEPOT_KINDS の名前 */
export interface DepotMark {
  x: number;
  z: number;
  name: string;
  kind: "factory" | "warehouse";
}

export type StreetAsk = { kind: "errand"; errand: Errand } | { kind: "house"; flag: FlaggedHouse };

export class StreetWork {
  errands: Errand[] = [];
  flags: FlaggedHouse[] = [];
  /** 受けた・断った頼み事と旗（同じ窓の間はもう出さない） */
  readonly used = new Set<string>();
  private refreshT = -Infinity;
  private spots = new Map<string, RoadSpot | null>();
  /** 世界の日（工事中・空き地の敷地の店と家を出さない。町並みの草案 3 章）。refresh で替わる */
  private day: number | undefined = undefined;

  constructor(
    private net: { roads: Map<string, Road> },
    private buildings: HokkaidoBuildings | null,
    private book: AddressBook,
    private inside: (x: number, z: number) => boolean,
  ) {}

  /** 近くの頼み事の人と旗の家を拾い直す（REFRESH_S ごと）。t は走行の時間 (s)、unix は世界の時刻 */
  refresh(x: number, z: number, t: number, unix: number) {
    if (t - this.refreshT < REFRESH_S && t >= this.refreshT) return;
    this.refreshT = t;
    this.day = worldDay(unix).day;
    this.errands = errandsNear(this.roads(), x, z, ERRAND_RANGE, unix, this.inside).filter((e) => !this.used.has(e.id));
    const flags: FlaggedHouse[] = [];
    if (this.buildings)
      for (const h of housesNear(this.buildings, x, z, FLAG_RANGE, this.inside, this.day)) {
        const w = houseFlag(h.seed, unix);
        if (w === null) continue;
        const id = `${h.id}@${w}`;
        if (this.used.has(id)) continue;
        const spot = this.spotOf(h);
        if (!spot) continue;
        // 旗は道の端（幅の半分 + 0.8m）から家の側に立てる
        const dx = h.x - spot.x;
        const dz = h.z - spot.z;
        const l = Math.sqrt(dx * dx + dz * dz) || 1;
        const road = this.net.roads.get(spot.road);
        const off = Math.min(l * 0.6, (road?.width ?? 6) / 2 + 0.8);
        flags.push({ id, house: h, spot, x: spot.x + (dx / l) * off, y: spot.y, z: spot.z + (dz / l) * off });
      }
    this.flags = flags;
  }

  /** 古い記録を捨てる（読み直した道路が変わった時など） */
  forget() {
    this.refreshT = -Infinity;
    this.spots.clear();
  }

  private roads(): Iterable<Road> {
    return this.net.roads.values();
  }

  private spotOf(b: WorkBuilding): RoadSpot | null {
    let s = this.spots.get(b.id);
    if (s === undefined) {
      s = roadSpot(this.roads(), b.x, b.z, SPOT_SEARCH);
      this.spots.set(b.id, s);
    }
    return s;
  }

  /** 止まった所の近くの頼み事の人・旗の家（いちばん近い物） */
  askAt(x: number, z: number): StreetAsk | null {
    let best: StreetAsk | null = null;
    let bd = ASK_REACH * ASK_REACH;
    for (const e of this.errands) {
      const d = (e.roadX - x) * (e.roadX - x) + (e.roadZ - z) * (e.roadZ - z);
      if (d < bd) {
        bd = d;
        best = { kind: "errand", errand: e };
      }
    }
    for (const f of this.flags) {
      const d = (f.spot.x - x) * (f.spot.x - x) + (f.spot.z - z) * (f.spot.z - z);
      if (d < bd) {
        bd = d;
        best = { kind: "house", flag: f };
      }
    }
    return best;
  }

  /** (x, z) から 30m 以内の頼み事・旗の家の止まる所（地図で押した所を寄せる） */
  snap(x: number, z: number, reach = 30): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bd = reach * reach;
    for (const p of [...this.errands.map((e) => ({ x: e.roadX, z: e.roadZ })), ...this.flags.map((f) => ({ x: f.spot.x, z: f.spot.z }))]) {
      const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  private short(x: number, z: number): string {
    const a = this.book.at(x, z);
    return a ? shortAddress(a) : "";
  }

  /** 名前のある建物（魚市場など）を、注文の受け取りの場所にする。名前の後ろに住所を付ける */
  namedPlace(name: string, id: string, at: { x: number; z: number; bx: number; bz: number }): Place {
    return { name: `${name}（${this.short(at.bx, at.bz)}）`, x: at.x, z: at.z, kind: "shop", id, bx: at.bx, bz: at.bz };
  }

  /** 店を、注文の受け取りの場所にする（止まる所が見つからない店は除く） */
  shopPlaces(x: number, z: number, r: number, signs: readonly number[]): Place[] {
    if (!this.buildings) return [];
    const out: Place[] = [];
    for (const s of shopsNear(this.buildings, x, z, r, signs, this.inside, this.day)) {
      const spot = this.spotOf(s);
      if (!spot) continue;
      // チェーンの牛丼屋・定食屋は、店の名前で出す（配達の草案 28 章）
      const chain = chainOf(s.seed, s.sign);
      out.push({ name: `${chain ? CHAIN_NAMES[chain] : SHOP_SIGNS[s.sign]}（${this.short(s.x, s.z)}）`, x: spot.x, z: spot.z, kind: "shop", id: s.id, bx: s.x, bz: s.z });
    }
    return out;
  }

  /**
   * 店の仕入れの注文（業態の草案 16 章）: (x, z) の近くの zone（工業地帯）の工場・倉庫から、shopOk の店（市街地・開いた地区）へ。
   * depotOk は工場・倉庫を受け取りにしてよいか（開いた地区）。作れなければ null
   */
  supplyOrder(x: number, z: number, no: number, seed: number, zone: Rect, depotOk: (x: number, z: number) => boolean, shopOk: (x: number, z: number) => boolean): DeliveryOrder | null {
    const b = this.buildings;
    if (!b) return null;
    const depots = depotsNear(b, x, z, SUPPLY_PICKUP_RANGE[1], zone, (dx, dz) => this.inside(dx, dz) && depotOk(dx, dz), this.day);
    const shopsOf = (d: WorkBuilding) => shopsNear(b, d.x, d.z, SUPPLY_DROP_RANGE[1], DEPOT_KINDS[d.sign].signs, (sx, sz) => this.inside(sx, sz) && shopOk(sx, sz), this.day);
    for (const [depot, shop] of supplyPairs(depots, shopsOf, x, z, no, seed, SUPPLY_PICKUP_RANGE, SUPPLY_DROP_RANGE)) {
      const ds = this.spotOf(depot);
      const ss = this.spotOf(shop);
      if (!ds || !ss) continue;
      const chain = chainOf(shop.seed, shop.sign);
      const from: Place = { name: `${DEPOT_KINDS[depot.sign].name}（${this.short(depot.x, depot.z)}）`, x: ds.x, z: ds.z, kind: "shop", id: depot.id, bx: depot.x, bz: depot.z };
      const to: Place = { name: `${chain ? CHAIN_NAMES[chain] : SHOP_SIGNS[shop.sign]}（${this.short(shop.x, shop.z)}）`, x: ss.x, z: ss.z, kind: "shop", id: shop.id, bx: shop.x, bz: shop.z };
      return supplyOrder(from, to, x, z, no);
    }
    return null;
  }

  private depotCache: { key: string; list: DepotMark[] } | null = null;

  /**
   * 地図に出す工場・倉庫の印（業態の草案 16 章）: zone（工業地帯）の中で ok（開いた地区）の物すべて。
   * key が同じ間（開いた地区の数など）は前の結果を返す（世界地図・小地図は毎回呼ぶので）
   */
  depotMarks(zone: Rect, ok: (x: number, z: number) => boolean, key: string | number): DepotMark[] {
    const b = this.buildings;
    if (!b) return [];
    const k = `${key}:${b.data.length}`;
    if (this.depotCache?.key === k) return this.depotCache.list;
    const cx = (zone.x0 + zone.x1) / 2, cz = (zone.z0 + zone.z1) / 2;
    const r = Math.sqrt((zone.x1 - cx) * (zone.x1 - cx) + (zone.z1 - cz) * (zone.z1 - cz));
    const list = depotsNear(b, cx, cz, r, zone, (x, z) => this.inside(x, z) && ok(x, z)).map((d): DepotMark => {
      const name = DEPOT_KINDS[d.sign].name;
      return { x: d.x, z: d.z, name, kind: name.endsWith("工場") ? "factory" : "warehouse" };
    });
    this.depotCache = { key: k, list };
    return list;
  }

  /** 出前の店のうち、届けた件数が常連の数に達した物 */
  regularPlaces(x: number, z: number, r: number, counts: Record<string, number>): Place[] {
    return this.shopPlaces(x, z, r, MEAL_SIGNS).filter((p) => (counts[p.id!] ?? 0) >= REGULAR_AFTER);
  }

  /** 頼まれた注文を作る。candidates は届け先にしてよい丁目。作れなければ null */
  orderFor(ask: StreetAsk, candidates: Place[], no: number, seed: number): DeliveryOrder | null {
    if (ask.kind === "errand") {
      const e = ask.errand;
      const from: Place = { name: `頼んだ人（${this.short(e.x, e.z)}）`, x: e.roadX, z: e.roadZ, kind: "person", id: e.id, bx: e.x, bz: e.z };
      const shops = e.kind === "shopping" ? this.shopPlaces(e.roadX, e.roadZ, 650, GOODS_SIGNS) : [];
      return errandOrder(e.kind, from, candidates, shops, no, hash(seed, 0xe77, no));
    }
    const f = ask.flag;
    const house: Place = { name: `家（${this.short(f.house.x, f.house.z)}）`, x: f.spot.x, z: f.spot.z, kind: "house", id: f.house.id, bx: f.house.x, bz: f.house.z };
    return parcelOrder(house, candidates, no, hash(seed, 0x40c, no));
  }
}
