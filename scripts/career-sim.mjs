// 開業から先の段に届く日数の試算（配達の草案 36 章 D8a）。経済の計算だけで、開業から WEEKS 週を 3 か所で進める。
// 決め方は balance-sim.mjs の GROW=1 と同じ（人と営業所を足す）に、次を足した:
// - 自分の車: 資金が軽自動車の値段 + 10 万円を超えた最初の日に買って乗る（乗る 1 台は配達員に割り当てない）
// - 長距離の便: 便を持てる（中堅）ようになり、資金が 2 トンの値段 + TRUCK_BUFFER（既定 5 万円）を超えたら、2 トンで運べる申し込みのうち見込みの利益が最大の物を 1 本ずつ（上限まで）
// - 10 トン: 大手になり、資金が 10 トンの値段を超えた日を記録する（買わない）
// 日数は世界の日（世界の 7 日 = 現実の 1 日）。RIDE_H（既定 0）: 経営者が現実の 1 日に自分で走る時間。RIDE_YEN（既定 5500）: 走った 1 時間の稼ぎ。業者の資金に足す。
// WORLD=island で、はまなす島（島の草案）。開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/career-sim.mjs。結果は artifacts/career/result-<RIDE_H>h.json。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/career";
const WEEKS = Number(process.env.WEEKS || 8);
const RIDE_H = Number(process.env.RIDE_H || 0);
const RIDE_YEN = Number(process.env.RIDE_YEN || 5500);
const TRUCK_BUFFER = Number(process.env.TRUCK_BUFFER || 50_000);
// 試す数値（BALANCE に上書き。JSON、例 TUNE='{"contractMax":[0,4,8]}'）
const TUNE = JSON.parse(process.env.TUNE || "{}");
// 乗り物の値段の上書き（JSON、例 TUNE_VEH='{"truck":400000}'）
const TUNE_VEH = JSON.parse(process.env.TUNE_VEH || "{}");
// 開業の時の資金（既定は OPEN_MONEY。配達の草案 37 章）
const OPEN = process.env.OPEN ? Number(process.env.OPEN) : null;
mkdirSync(out, { recursive: true });
// 開業する丁目（PLACES に読点区切りで上書き）
const PLACES = process.env.PLACES ? process.env.PLACES.split(",") : ["南5条東3丁目", "南7条西2丁目", "北4条西7丁目"];

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=${process.env.WORLD || "hokkaido"}&fresh=1&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.market && window.__dev.game.roads?.world?.local, null, { timeout: 240000, polling: 250 });

const runs = await page.evaluate(
  async ({ PLACES, WEEKS, RIDE_H, RIDE_YEN, TRUCK_BUFFER, TUNE, TUNE_VEH, OPEN }) => {
    const E = await import("/src/shared/economy.ts");
    const F = await import("/src/shared/freight.ts");
    const W = await import("/src/shared/world/weather.ts");
    const gm = window.__dev.game;
    const m = gm.market;
    const defaults = { ...E.BALANCE };
    Object.assign(E.BALANCE, TUNE);
    const prices = Object.fromEntries(Object.keys(TUNE_VEH).map((k) => [k, E.VEHICLES[k].price]));
    for (const [k, p] of Object.entries(TUNE_VEH)) E.VEHICLES[k].price = p;
    const arena = m.arena;
    const s0 = JSON.parse(JSON.stringify(m.state));
    const towns = gm.roads.world.local.meta.nodes.filter((n) => n.kind === "town" && n.name !== "札幌市" && !n.name.endsWith("区"));
    const destsFrom = new Map();
    const dests = async (from) => {
      if (destsFrom.has(from)) return destsFrom.get(from);
      const p = arena.chomes[arena.index.get(from)];
      const routes = await Promise.all(towns.map((t) => gm.roads.truckRoute(p.x, p.z, t.x, t.z)));
      const o = [];
      routes.forEach((r, j) => r && o.push({ town: towns[j].name, x: towns[j].x, z: towns[j].z, km: Math.round(r.m / 100) / 10, min: Math.round(r.s / 60) }));
      destsFrom.set(from, o);
      return o;
    };
    const out = [];
    for (const place of PLACES) {
      const s = JSON.parse(JSON.stringify(s0));
      E.advance(arena, s, s.day + 28);
      const today = s.day + 1;
      const c = E.openCompany(arena, s, today, place, E.nameChoices(s, today)[0], OPEN ?? E.OPEN_MONEY);
      if (!c) {
        out.push({ place, error: E.depotCheck(arena, s, place, null) });
        continue;
      }
      s.player.company = c.id;
      const hire = (d) => {
        const apps = E.applicants(s, c, d).sort((a, b) => a.wage - b.wage);
        return apps.length && E.hire(s, c, d, apps[0].id);
      };
      const reached = {};
      const mark = (key, d) => reached[key] ?? (reached[key] = d - today);
      const events = [];
      const weekly = [];
      let idle = 0;
      for (let d = today; d < today + WEEKS * 7; d++) {
        c.seen = d;
        const noon = W.dayStartMs(d) + W.DAY_MS / 2;
        if (c.staff < 2) hire(d);
        const est = E.estimate(arena, s, c, d);
        const wage = Math.min(...E.applicants(s, c, d).map((a) => a.wage), 9e9);
        if (est.lost > 10 && c.cash > wage * 15) hire(d);
        const cap = E.crewPlan(c, d).cap;
        idle = est.lost === 0 && est.served < cap * 0.7 ? idle + 1 : 0;
        if (idle >= 3 && c.staff > 1) {
          E.dismiss(c, [...c.crew].sort((a, b) => b.wage - a.wage)[0].id);
          idle = 0;
        }
        if (c.cash > 80_000 && c.depots.length < E.depotMax(c.staff + 2)) {
          const mine = c.depots.map((n) => arena.chomes[arena.index.get(n)]);
          const spot = arena.chomes.filter((x) => !E.depotCheck(arena, s, x.name, null) && mine.every((p) => Math.hypot(p.x - x.x, p.z - x.z) >= 800)).sort((a, b) => b.base - a.base)[0];
          if (spot && E.openDepot(arena, s, c, spot.name)) {
            hire(d);
            hire(d);
          }
        }
        // 自分の車
        if (reached.kei === undefined && c.cash > E.VEHICLES.kei.price + 100_000 && E.buyVehicle(c, "kei")) {
          E.setDrive(c, "kei");
          mark("kei", d);
          events.push({ d: d - today, what: `軽自動車を買って乗る（資金 ${c.cash}）` });
        }
        // 長距離の便
        if (!F.freightCheck(c) && (c.contracts ?? []).length < F.contractMax(c.staff) && c.cash > E.VEHICLES.truck.price + TRUCK_BUFFER) {
          const ds = await dests(c.depots[0]);
          // 要るトラックを全部買える申し込みだけ（足りないと便を落として違約金がかさむ）
          const can = Math.floor((c.cash - TRUCK_BUFFER) / E.VEHICLES.truck.price);
          const offers = F.freightOffers(s, c, d, ds).filter((o) => o.tons <= 2 && F.trucksNeeded(o) <= can);
          const best = offers.map((o) => ({ o, e: F.contractEstimate(o, F.trucksNeeded(o), 7000) })).sort((a, b) => b.e.profit - a.e.profit)[0];
          if (best && best.e.profit > 0) {
            const k = F.takeContract(s, c, d, noon, ds, best.o.id);
            if (k) {
              const need = F.trucksNeeded(best.o);
              // 運転手は配達員から回すので、その分を雇い足す
              for (let i = 0; i < need; i++) {
                hire(d);
                if (E.buyVehicle(c, "truck")) F.addTruck(c, k, noon);
              }
              mark("freight", d);
              events.push({ d: d - today, what: `便（${k.town}・1 日 ${k.loads} 便・トラック ${k.runs.length} 台）` });
            }
          }
        }
        // 世界の 1 日 = 現実の 1/7 日
        // 契約は切れる前に更新する
        for (const k of c.contracts ?? []) if (F.canRenew(k, noon)) F.renewContract(k, noon);
        if (RIDE_H) c.cash += Math.round((RIDE_H * RIDE_YEN) / 7);
        E.advance(arena, s, d, (dd) => F.runFreight(s, Math.min(noon, W.dayStartMs(dd + 1))));
        F.runFreight(s, noon);
        if (E.kindOf(c.staff) !== "solo") mark("mid", d);
        if (E.kindOf(c.staff) === "large") mark("large", d);
        if (c.staff >= 20) mark("s20", d);
        if (E.kindOf(c.staff) === "large" && c.cash > E.VEHICLES.t10.price) mark("t10", d);
        if (c.closed !== null) {
          events.push({ d: d - today, what: `廃業（${c.reason}）` });
          break;
        }
        if ((d - today) % 7 === 6) weekly.push({ w: (d - today + 1) / 7, cash: c.cash, staff: c.staff, depots: c.depots.length, contracts: (c.contracts ?? []).length });
      }
      out.push({ place, reached, events, weekly, ledger: (c.ledger ?? []).slice(-60).map((l) => ({ d: l.day - today, sales: l.sales, served: l.served, wages: l.wages, depots: l.depots, vehicles: l.vehicles, dist: l.dist, fsales: l.fsales, fuel: l.fuel, fee: l.fee, trips: l.trips, late: l.late, dropped: l.dropped, cash: l.cash })) });
    }
    Object.assign(E.BALANCE, defaults);
    for (const [k, p] of Object.entries(prices)) E.VEHICLES[k].price = p;
    return out;
  },
  { PLACES, WEEKS, RIDE_H, RIDE_YEN, TRUCK_BUFFER, TUNE, TUNE_VEH, OPEN },
);
writeFileSync(`${out}/result-${RIDE_H}h.json`, JSON.stringify({ errors, weeks: WEEKS, rideH: RIDE_H, rideYen: RIDE_YEN, runs }, null, 2));
for (const r of runs) {
  const last = r.weekly?.[r.weekly.length - 1];
  console.log(r.place.padEnd(10), JSON.stringify(r.reached), last ? `${last.w}週 ${Math.round(last.cash / 1000)}k ${last.staff}人 営${last.depots} 便${last.contracts}` : r.error ?? "");
}
console.log("errors", errors.length, errors.slice(0, 3));
await browser.close();
