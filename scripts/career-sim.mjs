// 開業から先の段に届く日数の試算（配達の草案 36 章 D8a）。経済の計算だけで、開業から WEEKS 週を 3 か所で進める。
// 決め方は balance-sim.mjs の GROW=1 と同じ（人と営業所を足す）に、次を足した:
// - 自分の車: 資金が軽自動車の値段 + 10 万円を超えた最初の日に買って乗る（乗る 1 台は配達員に割り当てない）
// - 長距離の便: 便を持てる（中堅）ようになり、資金が 2 トンの値段 + TRUCK_BUFFER（既定 5 万円）を超えたら、2 トンで運べる申し込みのうち見込みの利益が最大の物を 1 本ずつ（上限まで）
// - 10 トン: 大手になり、資金が 10 トンの値段を超えた日を記録する（買わない）
// 日数は世界の日（世界の 7 日 = 現実の 1 日）。RIDE_H（既定 0）: 経営者が現実の 1 日に自分で走る時間。RIDE_YEN（既定 5500）: 走った 1 時間の稼ぎ。業者の資金に足す。
// 経営と縄張り争い（経営と縄張り争いの草案 18 章）:
// - FIGHT=0 で NPC の争いの手（値下げ・人・出店・チラシ・攻め込む・退く・身売り・値下げ合戦）を止める（R-0 と同じ形で比べる）。既定は 1（今の規則）
// - RESPOND=1 で経営者が応じる（rivalry-sim.mjs と同じ: 3 日ごとに値段 ±20 円・赤字の営業所を閉じる・チラシ・営業所を買う）
// - RIDE_H は資金に足すのに加えて、世界の 1 日に RIDE_H × 10 / 7 件を期限内に届けたことにする（信頼と地元の評判に効く）。届け先は接戦の丁目、無ければ営業所の近く
// - PLACES を渡さない島では、空いた丁目を注文の多さで並べた上から 5%・50%・85% の 3 か所
// LABEL で結果の名前（result-<LABEL>.json）。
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
const PLACES = process.env.PLACES ? process.env.PLACES.split(",") : process.env.WORLD === "island" ? null : ["南5条東3丁目", "南7条西2丁目", "北4条西7丁目"];
const FIGHT = process.env.FIGHT !== "0";
const RESPOND = process.env.RESPOND === "1";
const LABEL = process.env.LABEL || `${RIDE_H}h`;

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=${process.env.WORLD || "hokkaido"}&fresh=1&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.market && window.__dev.game.roads?.world?.local, null, { timeout: 240000, polling: 250 });

const runs = await page.evaluate(
  async ({ PLACES: PLACES0, WEEKS, RIDE_H, RIDE_YEN, TRUCK_BUFFER, TUNE, TUNE_VEH, OPEN, FIGHT, RESPOND }) => {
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
    // 争いの手を止める（RIVAL・TEMPER_RULES は economy.ts から。別に読んだ rivals.ts は開発サーバーの印で別物になることがある）
    const rdef = { ...E.RIVAL };
    const tdef = JSON.parse(JSON.stringify(E.TEMPER_RULES));
    if (!FIGHT) {
      Object.assign(E.RIVAL, { press: 0, pressLong: 0, weakShare: 0, sellLeft: -1e9, matchGap: 0 });
      for (const r of Object.values(E.TEMPER_RULES)) Object.assign(r, { cut: 0, hire: 0, raid: 0, flyer: 0, invade: 0 });
    }
    const s0 = JSON.parse(JSON.stringify(m.state));
    const pick = () => {
      const t = JSON.parse(JSON.stringify(s0));
      E.advance(arena, t, t.day + 28);
      const free = arena.chomes.filter((x) => !E.depotCheck(arena, t, x.name, null)).sort((a, b) => b.base - a.base);
      return [0.05, 0.5, 0.85].map((f) => free[Math.min(free.length - 1, Math.floor(f * free.length))].name);
    };
    const PLACES = PLACES0 ?? pick();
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
      let rideLeft = 0;
      const moves = { price: 0, depotPrice: 0, close: 0, flyer: 0, buy: 0, rides: 0 };
      const gain = (d, alt) => {
        const e = E.estimate(arena, s, c, d, alt);
        return e.revenue - e.cost;
      };
      const respond = (d) => {
        let best = null;
        let bv = gain(d);
        for (const dp of [-20, 20]) {
          const p = c.price + dp;
          if (p < E.PRICE_MIN || p > E.PRICE_MAX) continue;
          const v = gain(d, { ...c, price: p });
          if (v > bv * 1.01 + 50) (bv = v), (best = () => E.setPrice(c, p));
        }
        if (!E.depotPriceCheck(c))
          for (const dep of c.depots)
            for (const dp of [-20, 20]) {
              const p = E.priceOf(c, dep) + dp;
              if (p < E.PRICE_MIN || p > E.PRICE_MAX) continue;
              const v = gain(d, { ...c, prices: { ...(c.prices ?? {}), [dep]: p } });
              if (v > bv * 1.01 + 50) (bv = v), (best = () => (E.setDepotPrice(c, dep, p), moves.depotPrice++));
            }
        if (best) (best(), moves.price++);
        if (c.depots.length > 1) {
          let cut = null;
          let cv = gain(d) + 4000;
          for (const dep of c.depots) {
            const v = gain(d, { ...c, depots: c.depots.filter((x) => x !== dep) });
            if (v > cv) (cv = v), (cut = dep);
          }
          if (cut && E.closeDepot(c, cut)) moves.close++;
        }
        if (c.cash > 50_000) {
          const base = gain(d);
          let fd = null;
          let fv = (E.HANDS.flyerPrice * 1.2) / E.HANDS.flyerDays;
          for (const dep of c.depots) {
            if (E.flyerCheck(c, dep, d)) continue;
            const v = gain(d, { ...c, flyers: [...(c.flyers ?? []), { depot: dep, from: d, until: d + E.HANDS.flyerDays - 1 }] }) - base;
            if (v > fv) (fv = v), (fd = dep);
          }
          if (fd && E.putFlyer(c, fd, d)) moves.flyer++;
        }
        for (const o of E.buyOffers(s)) {
          if (c.cash > o.price + 100_000 && !E.buyCheck(s, c, o) && gain(d, { ...c, depots: [...c.depots, o.depot] }) > gain(d) && E.buyDepot(s, c, d, o)) {
            moves.buy++;
            break;
          }
        }
      };
      const cache = new Map();
      const ride = (d) => {
        rideLeft += (RIDE_H * 10) / 7;
        if (rideLeft < 1) return;
        const t = E.territory(arena, s, d - 1, cache);
        const targets = [];
        for (let i = 0; i < arena.chomes.length; i++) {
          if (t.owner[i] < 0 || t.runner[i] < 0 || t.lead[i] - t.second[i] > 0.1 * t.lead[i]) continue;
          if (t.entities[t.owner[i]].id === c.id || t.entities[t.runner[i]].id === c.id) targets.push(arena.chomes[i].name);
        }
        if (!targets.length) {
          const p = arena.chomes[arena.index.get(c.depots[0])];
          targets.push(...arena.chomes.filter((x) => Math.hypot(x.x - p.x, x.z - p.z) < 600).sort((a, b) => b.base - a.base).slice(0, 3).map((x) => x.name));
        }
        let k = 0;
        while (rideLeft >= 1) {
          E.recordPlayer(s, d, targets[k++ % targets.length], 0);
          rideLeft -= 1;
          moves.rides++;
        }
      };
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
        if (RESPOND && (d - today) % 3 === 2) respond(d);
        if (RIDE_H) ride(d);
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
      out.push({ place, reached, moves, price: c.price, events, weekly, ledger: (c.ledger ?? []).slice(-60).map((l) => ({ d: l.day - today, sales: l.sales, served: l.served, wages: l.wages, depots: l.depots, vehicles: l.vehicles, dist: l.dist, fsales: l.fsales, fuel: l.fuel, fee: l.fee, trips: l.trips, late: l.late, dropped: l.dropped, cash: l.cash })) });
    }
    Object.assign(E.BALANCE, defaults);
    Object.assign(E.RIVAL, rdef);
    for (const [k, v] of Object.entries(tdef)) Object.assign(E.TEMPER_RULES[k], v);
    for (const [k, p] of Object.entries(prices)) E.VEHICLES[k].price = p;
    return out;
  },
  { PLACES, WEEKS, RIDE_H, RIDE_YEN, TRUCK_BUFFER, TUNE, TUNE_VEH, OPEN, FIGHT, RESPOND },
);
writeFileSync(`${out}/result-${LABEL}.json`, JSON.stringify({ errors, weeks: WEEKS, rideH: RIDE_H, rideYen: RIDE_YEN, fight: FIGHT, respond: RESPOND, runs }, null, 2));
for (const r of runs) {
  const last = r.weekly?.[r.weekly.length - 1];
  console.log(r.place.padEnd(10), JSON.stringify(r.reached), last ? `${last.w}週 ${Math.round(last.cash / 1000)}k ${last.staff}人 営${last.depots} 便${last.contracts} ${r.price}円` : r.error ?? "", r.moves ? JSON.stringify(r.moves) : "");
}
console.log("errors", errors.length, errors.slice(0, 3));
await browser.close();
