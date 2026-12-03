// 経済の場（配達の草案 18 章、D3）: 業者の状態を世界の日に合わせて進め、縄張りと順位を出す。描画・DOM には依存しない。
// 一人用の段階では端末で回す（保存は SaveData.work.economy）。

import { AWAY_MS, type FreightSummary, runFreight } from "../shared/freight.ts";
import { dayStartMs } from "../shared/world/weather.ts";
import { CLOSE_GAP, mineId, type News, pushNews, territoryNews } from "../shared/news.ts";
import { advance, Arena, type Company, createEconomy, type DayAlloc, type EconomyState, type Entity, MONTH, ownCompany, recordPlayer, territory, type Territory } from "../shared/economy.ts";

export class Market {
  state: EconomyState;
  /** 今日まで（今日を含む）と、昨日までの縄張り */
  now: Territory;
  yesterday: Territory;
  /** 縄張りが変わるたびに増える（地図を描き直すため） */
  version = 0;
  /** 経営していた業者が廃業した（進めた時に分かった物。読んだら null にする） */
  closed: Company | null = null;
  /** 留守の間の便（閉じていた・進めていなかった間にまとめて進めた分。読んだら null にする。22.1 の 46） */
  away: FreightSummary | null = null;
  /** 進めた時に新しく出た速報（読んだら空にする。経営と縄張り争いの草案 4.2） */
  fresh: News[] = [];
  private cache = new Map<number, DayAlloc>();

  constructor(
    readonly arena: Arena,
    seed: number,
    today: number,
    saved: EconomyState | null,
    now = dayStartMs(today),
  ) {
    this.state = saved && saved.seed === seed ? saved : createEconomy(arena, seed, today);
    this.now = this.yesterday = this.compute(today);
    this.update(today, now);
  }

  private compute(end: number): Territory {
    return territory(this.arena, this.state, end, this.cache);
  }

  /**
   * 世界の日が変わっていれば、昨日まで進めて縄張りを計算し直す。長距離の便は now（Unix ミリ秒）まで進める
   * （日をまたぐ分は、その日を締める前にその日の終わりまで）。進めた日数を返す
   */
  update(today: number, now = dayStartMs(today)): number {
    const own = this.state.player.company;
    const was = ownCompany(this.state)?.freightAt;
    const sums: FreightSummary[] = [];
    const run = (t: number) => {
      const r = runFreight(this.state, t);
      if (r) sums.push(r);
    };
    const from = this.state.day;
    const n = advance(this.arena, this.state, today - 1, (d) => run(Math.min(now, dayStartMs(d + 1))));
    // 締めた日ごとに、前の日と縄張りを比べて速報にする（長く閉じていた時は直近 7 日だけ）
    if (n > 0) {
      const mine = mineId(this.state);
      const first = Math.max(from + 1, this.state.day - 6);
      let prev = first - 1 === this.yesterday.day ? this.yesterday : this.compute(first - 1);
      for (let d = first; d <= this.state.day; d++) {
        const cur = this.compute(d);
        for (const x of territoryNews(this.arena, prev, cur, mine, d)) pushNews(this.state, x);
        prev = cur;
      }
      this.fresh.push(...(this.state.news ?? []).filter((x) => x.day > from));
    }
    run(now);
    if (was !== undefined && now - was > AWAY_MS && sums.length) {
      const a: FreightSummary = { from: was, to: now, trips: 0, late: 0, accidents: 0, dropped: 0, sales: 0, fuel: 0, fee: 0, ended: [] };
      for (const x of sums) {
        a.trips += x.trips;
        a.late += x.late;
        a.accidents += x.accidents;
        a.dropped += x.dropped;
        a.sales += x.sales;
        a.fuel += x.fuel;
        a.fee += x.fee;
        a.ended.push(...x.ended);
      }
      if (a.trips || a.dropped || a.ended.length) this.away = a;
    }
    if (own) {
      const c = this.state.companies.find((x) => x.id === own);
      if (c?.player && c.closed !== null) {
        this.state.player.company = null;
        this.closed = c;
      }
    }
    const mine = ownCompany(this.state);
    if (mine) mine.seen = today;
    if (n > 0 || this.now.day !== today) {
      for (const d of this.cache.keys()) if (d <= today - MONTH - 1) this.cache.delete(d);
      this.now = this.compute(today);
      this.yesterday = this.compute(today - 1);
      this.version++;
    } else if (sums.some((x) => x.sales > 0)) {
      // 今日の便の運賃も順位の売上に入る（業態の草案 B-0）
      this.now = this.compute(today);
      this.version++;
    }
    return n;
  }

  /** 縄張りを計算し直す（所属を替えた時。自分のアプリの丁目の取り分が替わる。app-orders.ts） */
  recompute(today: number) {
    this.now = this.compute(today);
    this.yesterday = this.compute(today - 1);
    this.version++;
  }

  /** プレイヤーが届けた。届け先の丁目が場の中なら件数に入れ、縄張りを計算し直す。isleFrom は運輸の荷の受け取りの位置 */
  record(today: number, chome: string, reward: number, late = false, isleFrom?: { x: number; z: number }, bike = false): boolean {
    if (!this.arena.index.has(chome)) return false;
    // 運輸の荷（大きい荷・家具・家電）は島内の運輸の売上と荷主との取引に入れる（業態の草案 B-2）
    recordPlayer(this.state, today, chome, reward, late, isleFrom ? { arena: this.arena, from: isleFrom } : undefined, bike);
    this.now = this.compute(today);
    this.version++;
    return true;
  }

  /** 経営している業者 */
  own(): Company | null {
    return ownCompany(this.state);
  }

  /** 経営の形を変えた後（営業所・名前の表示を描き直す） */
  touch(today: number) {
    this.now = this.compute(today);
    this.version++;
  }

  /** 丁目の持ち主 */
  ownerOf(chome: string): Entity | null {
    const i = this.arena.index.get(chome);
    if (i === undefined) return null;
    const e = this.now.owner[i];
    return e >= 0 ? this.now.entities[e] : null;
  }

  /** 丁目での自分のアプリの取り分と、自分のアプリの丁目のならし（個人の時は null。app-orders.ts） */
  myShare(chome: string): { share: number | null; avg: number } | null {
    const m = this.now.mine;
    if (!m) return null;
    const i = this.arena.index.get(chome);
    return { share: i === undefined ? null : m.share[i], avg: m.avg };
  }

  /** 丁目の持ち主が自分（所属・経営の業者）か */
  mineOwns(chome: string): boolean {
    const o = this.ownerOf(chome);
    return !!o && !!this.state.player.company && o.id === this.state.player.company;
  }

  /** 接戦の丁目で、自分（所属・経営の業者、無ければ個人）が持ち主か 2 番手（配達アプリの印。草案 5.3） */
  contested(chome: string): boolean {
    const i = this.arena.index.get(chome);
    if (i === undefined) return false;
    const t = this.now;
    if (t.owner[i] < 0 || t.runner[i] < 0 || t.lead[i] - t.second[i] > CLOSE_GAP * t.lead[i]) return false;
    const mine = mineId(this.state);
    return t.entities[t.owner[i]].id === mine || t.entities[t.runner[i]].id === mine;
  }

  /** 地図の印: 直近 2 日に締めた日に自分が取った・取られた丁目（経営と縄張り争いの草案 4.2） */
  marks(): { x: number; z: number; took: boolean }[] {
    const out: { x: number; z: number; took: boolean }[] = [];
    for (const n of this.state.news ?? []) {
      if (n.day < this.state.day - 1 || (n.kind !== "took" && n.kind !== "lost")) continue;
      for (const name of n.chomes ?? []) {
        const i = this.arena.index.get(name);
        if (i !== undefined) out.push({ x: this.arena.chomes[i].x, z: this.arena.chomes[i].z, took: n.kind === "took" });
      }
    }
    return out;
  }

  /** 営業所（世界座標と業者） */
  depots(): { x: number; z: number; name: string; color: string; company: string }[] {
    const out: { x: number; z: number; name: string; color: string; company: string }[] = [];
    for (const c of this.state.companies) {
      if (c.closed !== null) continue;
      for (const d of c.depots) {
        const i = this.arena.index.get(d);
        if (i === undefined) continue;
        const ch = this.arena.chomes[i];
        out.push({ x: ch.x, z: ch.z, name: d, color: c.color, company: c.name });
      }
    }
    return out;
  }

  /** 自分が経営している業者か、入っている業者（どちらも無ければ null） */
  myCompany(): { id: string; name: string; color: string; depots: string[] } | null {
    const id = this.own()?.id ?? this.state.player.company;
    const c = id ? this.state.companies.find((x) => x.id === id && x.closed === null) : null;
    return c ? { id: c.id, name: c.name, color: c.color, depots: c.depots } : null;
  }

  /** 自分の業者の営業所（世界座標。並びは業者の営業所の順で、はじめが本店） */
  myDepots(): { x: number; z: number; name: string }[] {
    const c = this.myCompany();
    if (!c) return [];
    const out: { x: number; z: number; name: string }[] = [];
    for (const d of c.depots) {
      const i = this.arena.index.get(d);
      if (i === undefined) continue;
      const ch = this.arena.chomes[i];
      out.push({ x: ch.x, z: ch.z, name: d });
    }
    return out;
  }

  /** 昨日から持ち主が変わった丁目の数 */
  changedSinceYesterday(): number {
    let n = 0;
    const a = this.now;
    const b = this.yesterday;
    for (let i = 0; i < a.owner.length; i++) {
      const x = a.owner[i] >= 0 ? a.entities[a.owner[i]].id : "";
      const y = b.owner[i] >= 0 ? b.entities[b.owner[i]].id : "";
      if (x !== y) n++;
    }
    return n;
  }
}
