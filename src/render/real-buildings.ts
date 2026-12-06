// 北海道の世界の建物（OSM の外形から変換したもの。北海道の草案 15〜18 章）。
// 近く（nearRange 以内の区画）は生成の世界と同じ 8 つの型で細部まで、遠く（farRange 以内）は色の付いた箱で描く。敷地の地面も一緒に描く。
// 形は city.worker.ts で作り（city-build.ts）、ここでは届いた配列を描画の形にして入れ替えるだけ（1 フレームに作る時間を目安の 4ms に収めるため）。
// どちらも 1 組のメッシュ（近くは材質の数、遠くは 1 つの描画命令）。作っている間は古い組を出しておく。

import * as THREE from "three";
import { BUILDING_REC, type HokkaidoBuildings, LOT_REC } from "../shared/world/hokkaido.ts";
import type { Rect } from "../shared/world/world.ts";
import { toGeometry } from "./building/to-geometry.ts";
import type { BuildingMeshes } from "./buildings.ts";
import { BUILDING_KINDS, type TownAt, townBuilding } from "./city-build.ts";
import { type OfficeLook, officeSigns } from "./company-office.ts";
import { type CompanyOffice, findLot } from "../shared/company-office.ts";
import type { Building } from "./town-layout.ts";
import type { CityClient } from "./city-client.ts";

interface Layer {
  key: string;
  meshes: THREE.Mesh[];
  ox: number;
  oz: number;
  triangles: number;
  buildings: number;
}

/** 開発用: 町並みだけを N 日先にする（URL の townday） */
const TOWN_SHIFT = typeof location !== "undefined" ? Number(new URLSearchParams(location.search).get("townday") ?? 0) || 0 : 0;

export class RealBuildings {
  readonly group = new THREE.Group();
  nearRange = 260;
  /** この距離までの区画の建物は細部まで作り、近くの他の建物は細い部品を省く（北海道の草案 24 章） */
  detailRange = 100;
  farRange = 1300;
  private near: Layer | null = null;
  private far: Layer | null = null;
  private lastT = 0;
  private originX = 0;
  private originZ = 0;
  private nearKey = "";
  private farKey = "";
  /** Worker で作るのにかかった時間 (ms) と、届いた配列を描画の形にした時間 (ms) */
  readonly workerMs: number[] = [];
  readonly buildMs: number[] = [];
  readonly cell: number;

  constructor(
    readonly data: HokkaidoBuildings,
    private kit: BuildingMeshes,
    private client: CityClient,
  ) {
    this.group.name = "real-buildings";
    this.cell = data.index.cell;
    client.on("near", (key, r, ox, oz) => {
      if (r.type !== "near") return;
      const t0 = performance.now();
      const meshes: THREE.Mesh[] = [];
      r.kinds.forEach((a, i) => {
        if (a) meshes.push(this.kit.meshFor(BUILDING_KINDS[i], toGeometry(a)));
      });
      this.swap("near", { key, meshes, ox, oz, triangles: r.triangles, buildings: r.buildings });
      this.note(r.ms, t0);
    });
    client.on("far", (key, r, ox, oz) => {
      if (r.type !== "far") return;
      const t0 = performance.now();
      // 500m 四方のまとまりごとのメッシュ（視野の外のまとまりは描かない）
      const meshes: THREE.Mesh[] = [];
      for (const a of r.meshes) {
        const m = new THREE.Mesh(toGeometry(a), this.kit.boxMaterial);
        m.name = "real-buildings:far";
        m.castShadow = false;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        meshes.push(m);
      }
      this.swap("far", { key, meshes, ox, oz, triangles: r.triangles, buildings: r.buildings });
      this.note(r.ms, t0);
    });
  }

  private note(workerMs: number, t0: number) {
    this.workerMs.push(workerMs);
    this.buildMs.push(performance.now() - t0);
    if (this.buildMs.length > 2000) {
      this.buildMs.splice(0, 1000);
      this.workerMs.splice(0, 1000);
    }
  }

  /** reach は見える距離の倍率（画質の段。src/render/quality.ts） */
  setQuality(light: boolean, reach = 1) {
    this.nearRange = (light ? 160 : 260) * reach;
    this.detailRange = (light ? 60 : 100) * reach;
    this.farRange = (light ? 650 : 1300) * reach;
    this.lastT = 0;
  }

  setOrigin(x: number, z: number) {
    this.originX = x;
    this.originZ = z;
    for (const l of [this.near, this.far]) if (l) this.place(l);
    this.placeSignAt();
  }

  private place(l: Layer) {
    for (const m of l.meshes) {
      m.position.set(l.ox - this.originX, 0, l.oz - this.originZ);
      m.updateMatrix();
    }
  }

  get pending(): number {
    return (this.client.busy("near") ? 1 : 0) + (this.client.busy("far") ? 1 : 0);
  }

  stats() {
    return {
      near: this.near ? { buildings: this.near.buildings, triangles: this.near.triangles, meshes: this.near.meshes.length } : null,
      far: this.far ? { buildings: this.far.buildings, triangles: this.far.triangles } : null,
      pending: this.pending,
    };
  }

  /**
   * 町並みの世界の日（町並みの草案 3 章）と、経営している会社の事務所（5 章）。日・事務所が替わると近く・遠くの組を頼み直す
   * （建て替え・工事の進み具合が変わるため）。確かめる時は URL の townday=N で N 日先の町並みにできる（開発用）
   */
  private town: TownAt | null = null;
  private officeLook: (OfficeLook & { office: CompanyOffice }) | null = null;
  private sign: { key: string; group: THREE.Group; dispose: () => void; glow: (v: number) => void; x: number; z: number } | null = null;
  setTown(day: number | null, office: (OfficeLook & { office: CompanyOffice }) | null = null) {
    const d = day === null ? null : day + TOWN_SHIFT;
    const o = office?.office ?? null;
    const same = (a: CompanyOffice | null, b: CompanyOffice | null) => a === b || (!!a && !!b && a.stage === b.stage && a.x === b.x && a.z === b.z && a.since === b.since);
    const lookKey = office ? `${office.name}|${office.color}` : "";
    const prevKey = this.officeLook ? `${this.officeLook.name}|${this.officeLook.color}` : "";
    this.officeLook = office;
    if (d === (this.town?.day ?? null) && same(o, this.town?.office ?? null)) {
      if (lookKey !== prevKey) this.placeSign();
      return;
    }
    this.town = d === null ? null : { day: d, office: o };
    this.client.setTown(this.town);
    this.refresh();
    this.placeSign();
  }
  get day(): number | null {
    return this.town?.day ?? null;
  }
  /** 記録 k の今の建物（確かめる用。町並みの草案 3 章） */
  now(k: number): Building {
    return townBuilding(this.data, k, this.town);
  }

  /** 事務所の看板を置き直す（建物の形が替わった時・頁が読めた時。町並みの草案 5 章） */
  private placeSign() {
    const look = this.officeLook;
    const town = this.town;
    const k = look && town ? findLot(this.data.data, look.office) : -1;
    if (!look || !town || k < 0) {
      this.dropSign();
      return;
    }
    const b = townBuilding(this.data, k, town);
    const key = `${look.name}|${look.color}|${look.office.stage}|${b.site === undefined ? "built" : "site"}|${b.x}|${b.z}|${b.w}|${b.d}|${b.h}`;
    if (this.sign?.key === key) return;
    this.dropSign();
    const s = officeSigns(b, look);
    const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
    // 正面の向き F と幅の向き U（styles.ts の buildBuilding と同じ）。U × 上 = F の右手系
    const F = new THREE.Vector3(-sa * b.front, 0, ca * b.front);
    const U = new THREE.Vector3(F.z, 0, -F.x);
    s.group.matrixAutoUpdate = false;
    const basis = new THREE.Matrix4().makeBasis(U, new THREE.Vector3(0, 1, 0), F);
    s.group.userData.basis = basis;
    this.sign = { key, ...s, x: b.x, z: b.z };
    s.group.userData.y = b.top;
    this.placeSignAt();
    this.group.add(s.group);
  }
  private placeSignAt() {
    const s = this.sign;
    if (!s) return;
    const m = (s.group.userData.basis as THREE.Matrix4).clone();
    m.setPosition(s.x - this.originX, s.group.userData.y as number, s.z - this.originZ);
    s.group.matrix.copy(m);
    s.group.matrixWorldNeedsUpdate = true;
  }
  private dropSign() {
    if (!this.sign) return;
    this.group.remove(this.sign.group);
    this.sign.dispose();
    this.sign = null;
  }
  /** 看板の夜の明かり（0〜1） */
  setSignGlow(v: number) {
    this.sign?.glow(v);
  }

  /** 描かない建物が変わった時: 次の update で近く・遠くの組を頼み直す */
  refresh() {
    this.nearKey = "";
    this.farKey = "";
    this.lastT = 0;
  }

  /** 区画の組（中心からの距離が range 以内の区画）。exclude の区画は除く */
  private cellsWithin(cx: number, cz: number, range: number, exclude?: Set<string>): string[] {
    const C = this.cell;
    const out: string[] = [];
    for (let i = Math.floor((cx - range) / C); i <= Math.floor((cx + range) / C); i++)
      for (let j = Math.floor((cz - range) / C); j <= Math.floor((cz + range) / C); j++) {
        const dx = Math.max(i * C - cx, 0, cx - (i + 1) * C);
        const dz = Math.max(j * C - cz, 0, cz - (j + 1) * C);
        if (dx * dx + dz * dz > range * range) continue;
        const k = `${i},${j}`;
        if (exclude?.has(k) || !this.data.index.cells[k]) continue;
        out.push(k);
      }
    return out.sort();
  }

  update(cx: number, cz: number) {
    const now = performance.now();
    if (now - this.lastT < 300) return;
    this.lastT = now;
    const nearCells = this.cellsWithin(cx, cz, this.nearRange);
    const detailCells = this.cellsWithin(cx, cz, this.detailRange);
    const nearKey = `${nearCells.join("|")}#${detailCells.join("|")}`;
    const farCells = this.cellsWithin(cx, cz, this.farRange, new Set(nearCells));
    const farKey = `${farCells.join("|")}#${nearCells.join("|")}`;
    const ox = Math.round(cx / 256) * 256;
    const oz = Math.round(cz / 256) * 256;
    // 近くを先に頼む
    if (nearKey !== this.nearKey) {
      this.nearKey = nearKey;
      this.client.request("near", nearKey, nearCells, ox, oz, detailCells);
    }
    if (farKey !== this.farKey) {
      this.farKey = farKey;
      this.client.request("far", farKey, farCells, ox, oz);
    }
  }

  private swap(kind: "near" | "far", l: Layer) {
    this.place(l);
    const old = kind === "near" ? this.near : this.far;
    if (old)
      for (const m of old.meshes) {
        this.group.remove(m);
        m.geometry.dispose();
      }
    if (kind === "near") this.near = l;
    else this.far = l;
    for (const m of l.meshes) this.group.add(m);
    if (kind === "near" && this.officeLook && !this.sign) this.placeSign();
  }

  /** 矩形にかかる建物の敷地（植生を置かない円）を、矩形の左上からの相対で [x, z, r, ...] */
  lotsIn(r: Rect): number[] {
    const C = this.cell;
    const out: number[] = [];
    const D = this.data.data;
    for (let i = Math.floor(r.x0 / C) - 1; i <= Math.floor(r.x1 / C); i++)
      for (let j = Math.floor(r.z0 / C) - 1; j <= Math.floor(r.z1 / C); j++) {
        const c = this.data.cell(i, j);
        if (!c) continue;
        for (let k = c[0]; k < c[0] + c[1]; k++) {
          const o = k * BUILDING_REC;
          // 敷地の記録があれば（島）、敷地いっぱいに置かない（建て替えで建物が敷地の中で動くため。町並みの草案 2 章）
          const q = k * LOT_REC;
          const Lt = this.data.lots;
          if (q + LOT_REC <= Lt.length && !Number.isNaN(Lt[q])) {
            const a = D[o + 5], zs = D[o + 10] > 0 ? 1 : -1;
            const ux = Math.cos(a), uz = Math.sin(a), fx = -Math.sin(a) * zs, fz = Math.cos(a) * zs;
            const du = (Lt[q + 1] - Lt[q]) / 2, dv = (Lt[q + 2] - Lt[q + 3]) / 2;
            const lx = D[o] + ux * du + fx * dv, lz = D[o + 1] + uz * du + fz * dv;
            const lr = Math.hypot(D[o + 2] + Lt[q] + Lt[q + 1], D[o + 3] + Lt[q + 2] + Lt[q + 3]) / 2;
            if (lx + lr < r.x0 || lx - lr > r.x1 || lz + lr < r.z0 || lz - lr > r.z1) continue;
            out.push(lx - r.x0, lz - r.z0, lr);
            continue;
          }
          const rad = Math.hypot(D[o + 2], D[o + 3]) / 2 + 1;
          if (D[o] + rad < r.x0 || D[o] - rad > r.x1 || D[o + 1] + rad < r.z0 || D[o + 1] - rad > r.z1) continue;
          out.push(D[o] - r.x0, D[o + 1] - r.z0, rad);
          // 正面の駐車場（city-build.ts の pad と同じ範囲）にも木を置かない
          const front = Math.max(0, Math.min(D[o + 9] - 0.6, 9));
          if (front > 1) {
            const a = D[o + 5];
            const zs = D[o + 10] > 0 ? 1 : -1;
            const fx = -Math.sin(a) * zs;
            const fz = Math.cos(a) * zs;
            const d = D[o + 3] / 2 + front / 2;
            out.push(D[o] + fx * d - r.x0, D[o + 1] + fz * d - r.z0, Math.max(D[o + 2] / 2 + 1.5, front / 2 + 0.5));
          }
        }
      }
    return out;
  }
}
