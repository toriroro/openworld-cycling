// 縄張り争いの戦況の試算（経営と縄張り争いの草案 7 章、R-0）。経済の計算だけで、場を WEEKS 週進め、次を書き出す:
// - 週ごとの社数・区分・丁目の数・値段の分布
// - 持ち主が変わった丁目の数（1 日あたり）と、接戦の丁目の数（持ち主と 2 番手の件数の差が 1 割以内）
// - 起きたこと（廃業・新しい業者・営業所の開閉・人の増減・値段の変更）の回数と一覧
// - プレイヤーあり（PLAYER=1、既定）の時は、開業から区分に届いた日（決め方は career-sim.mjs から便・車を除いた物）
// 種は SEEDS（読点区切りの足し算。既定 0,1,2）で、場の種に足して経済を作り直す（0 は今の種）。
// WORLD=island（既定）。開発サーバーが動いている前提（MAP_BASE、既定 5180）。結果は artifacts/rivalry/<LABEL>.json。
// TUNE='{"closeDays":21}' で BALANCE を上書き。TUNE_HANDS で HANDS、TUNE_TEMPER='{"attack":{"cut":0.2}}' で TEMPER_RULES を上書き。
// RESPOND=1（既定）: 試算のプレイヤーが 3 日ごとに応じる（R-4）。値段（業者・中堅からは営業所ごと）を ±20 円試して見込みの利益が上がれば変える、
//   赤字の営業所を閉じる、見込みで元が取れるならチラシ、空き営業所・買える営業所も営業所を足す先に入れる。RESPOND=0 で R-3 までの決め方。
// RIDE（既定 0）: 経営者が世界の 1 日に自分で期限内に届ける件数（小数可。現実の 1 日に 1 時間走ると、世界の 1 日に約 1.5 件）。接戦の丁目、無ければ営業所の近くへ。値段は営業所ごとの値段の平均（R-3 から）。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const out = process.env.OUT || "artifacts/rivalry";
const LABEL = process.env.LABEL || "now";
const WEEKS = Number(process.env.WEEKS || 12);
const PLAYER = process.env.PLAYER !== "0";
const SEEDS = (process.env.SEEDS || "0,1,2").split(",").map(Number);
const TUNE = JSON.parse(process.env.TUNE || "{}");
// 争いの数値（rivals.ts の RIVAL）の上書き。例 TUNE_RIVAL='{"weakShare":0.2}'
const TUNE_RIVAL = JSON.parse(process.env.TUNE_RIVAL || "{}");
const TUNE_HANDS = JSON.parse(process.env.TUNE_HANDS || "{}");
const TUNE_TEMPER = JSON.parse(process.env.TUNE_TEMPER || "{}");
const RESPOND = process.env.RESPOND !== "0";
const RIDE = Number(process.env.RIDE || 0);
// 試算のプレイヤーが下げる値段の下限（PRICE_MIN を上げた時の試し。既定は PRICE_MIN）
const BOT_MIN = Number(process.env.BOT_MIN || 0);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=${process.env.WORLD || "island"}&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.market, null, { timeout: 240000, polling: 250 });

const result = await page.evaluate(
  async ({ WEEKS, PLAYER, SEEDS, TUNE, TUNE_RIVAL, TUNE_HANDS, TUNE_TEMPER, RESPOND, RIDE, BOT_MIN }) => {
    const E = await import("/src/shared/economy.ts");
    // RIVAL などは economy.ts から（別に読んだ rivals.ts は、開発サーバーの印で別物になることがある）
    const R = E;
    const rdef = { ...R.RIVAL };
    Object.assign(R.RIVAL, TUNE_RIVAL);
    const hdef = { ...R.HANDS };
    Object.assign(R.HANDS, TUNE_HANDS);
    const tdef = JSON.parse(JSON.stringify(R.TEMPER_RULES));
    for (const [k, v] of Object.entries(TUNE_TEMPER)) Object.assign(R.TEMPER_RULES[k], v);
    const m = window.__dev.game.market;
    const arena = m.arena;
    const defaults = { ...E.BALANCE };
    Object.assign(E.BALANCE, TUNE);
    const C = arena.chomes.length;
    const totalArea = arena.chomes.reduce((a, c) => a + c.area, 0);
    const today0 = m.state.day + 1;
    const seed0 = m.state.seed;

    // 開業する所: 注文の多さで並べた空いている丁目の、上から 5%・50%・85% の所
    const pickPlaces = (s) => {
      const free = arena.chomes.filter((x) => !E.depotCheck(arena, s, x.name, null)).sort((a, b) => b.base - a.base);
      return [0.05, 0.5, 0.85].map((f) => free[Math.min(free.length - 1, Math.floor(f * free.length))].name);
    };

    const runOne = (seedAdd, place) => {
      const s = seedAdd === 0 ? JSON.parse(JSON.stringify(m.state)) : E.createEconomy(arena, (seed0 + seedAdd) >>> 0, today0);
      // 件数の窓（28 日）を割り振りから自分で持つ（接戦を数えるため）
      const win = [];
      const cache = new Map();
      let c = null;
      const today = s.day + 1;
      const reached = {};
      if (place) {
        c = E.openCompany(arena, s, today, place, E.nameChoices(s, today)[0], E.OPEN_MONEY);
        if (!c) return { seedAdd, place, error: E.depotCheck(arena, s, place, null) };
        s.player.company = c.id;
      }
      const hire = (d) => {
        const apps = E.applicants(s, c, d).sort((a, b) => a.wage - b.wage);
        return apps.length && E.hire(s, c, d, apps[0].id);
      };
      let idle = 0;
      let rideLeft = 0;
      const moves = { price: 0, depotPrice: 0, close: 0, flyer: 0, vacant: 0, buy: 0, rides: 0 };
      const at = (n) => arena.chomes[arena.index.get(n)];
      const gain = (d, alt) => {
        const e = E.estimate(arena, s, c, d, alt);
        return e.revenue - e.cost;
      };
      // 応じ方（RESPOND）: 3 日ごとに、見込みの利益が上がる手を 1 つずつ
      const respond = (d) => {
        const now = gain(d);
        // 値段
        let best = null;
        let bv = now;
        for (const dp of [-20, 20]) {
          const p = c.price + dp;
          if (p < Math.max(E.PRICE_MIN, BOT_MIN) || p > E.PRICE_MAX) continue;
          const v = gain(d, { ...c, price: p });
          if (v > bv * 1.01 + 50) (bv = v), (best = () => E.setPrice(c, p));
        }
        if (!E.depotPriceCheck(c))
          for (const dep of c.depots)
            for (const dp of [-20, 20]) {
              const p = E.priceOf(c, dep) + dp;
              if (p < Math.max(E.PRICE_MIN, BOT_MIN) || p > E.PRICE_MAX) continue;
              const v = gain(d, { ...c, prices: { ...(c.prices ?? {}), [dep]: p } });
              if (v > bv * 1.01 + 50) (bv = v), (best = () => (E.setDepotPrice(c, dep, p), moves.depotPrice++));
            }
        if (best) (best(), moves.price++);
        // 赤字の営業所を閉じる（閉じた方が 1 日の営業所の費用より多く得をする時）
        if (c.depots.length > 1) {
          const base = gain(d);
          let cut = null;
          let cv = base + 4000;
          for (const dep of c.depots) {
            const v = gain(d, { ...c, depots: c.depots.filter((x) => x !== dep) });
            if (v > cv) (cv = v), (cut = dep);
          }
          if (cut && E.closeDepot(c, cut)) moves.close++;
        }
        // チラシ（3 日の見込みの得がチラシの費用の 1.2 倍を超える営業所）
        if (c.cash > 50_000) {
          const base = gain(d);
          let fd = null;
          let fv = (R.HANDS.flyerPrice * 1.2) / R.HANDS.flyerDays;
          for (const dep of c.depots) {
            if (E.flyerCheck(c, dep, d)) continue;
            const v = gain(d, { ...c, flyers: [...(c.flyers ?? []), { depot: dep, from: d, until: d + R.HANDS.flyerDays - 1 }] }) - base;
            if (v > fv) (fv = v), (fd = dep);
          }
          if (fd && E.putFlyer(c, fd, d)) moves.flyer++;
        }
        // 営業所を買う（中堅から。資金に 10 万円の余裕）
        for (const o of E.buyOffers(s)) {
          if (c.cash > o.price + 100_000 && !E.buyCheck(s, c, o) && gain(d, { ...c, depots: [...c.depots, o.depot] }) > gain(d) && E.buyDepot(s, c, d, o)) {
            moves.buy++;
            break;
          }
        }
      };
      // 自分で届ける（RIDE）: 接戦の丁目（自分が 1・2 番）、無ければ営業所の近くの注文の多い丁目へ、期限内
      const ride = (d) => {
        rideLeft += RIDE;
        if (rideLeft < 1) return;
        const t = E.territory(arena, s, d - 1, cache);
        const mine = c.id;
        const targets = [];
        for (let i = 0; i < C; i++) {
          if (t.owner[i] < 0 || t.runner[i] < 0 || t.lead[i] - t.second[i] > 0.1 * t.lead[i]) continue;
          if (t.entities[t.owner[i]].id === mine || t.entities[t.runner[i]].id === mine) targets.push(arena.chomes[i].name);
        }
        if (!targets.length) {
          const p = at(c.depots[0]);
          targets.push(...arena.chomes.filter((x) => Math.hypot(x.x - p.x, x.z - p.z) < 600).sort((a, b) => b.base - a.base).slice(0, 3).map((x) => x.name));
        }
        let k = 0;
        while (rideLeft >= 1) {
          E.recordPlayer(s, d, targets[k++ % targets.length], 500);
          rideLeft -= 1;
          moves.rides++;
        }
      };
      let prevOwner = null;
      const shape = () => new Map(s.companies.filter((x) => x.closed === null).map((x) => [x.id, { name: x.name, staff: x.staff, depots: [...x.depots], price: x.depots.map((d) => E.priceOf(x, d)).join("/") }]));
      let before = shape();
      const events = [];
      const counts = { closed: 0, opened: 0, depotOpen: 0, depotClose: 0, staffUp: 0, staffDown: 0, price: 0 };
      const daily = [];
      const weekly = [];
      const nameOf = new Map();
      const allKinds = {};
      const allNews = [];
      for (let d = today; d < today + WEEKS * 7; d++) {
        if (c && c.closed === null) {
          c.seen = d;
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
            // 応じる時は、空き営業所（半値）を注文の量の 1.6 倍で比べる（NPC と同じ）
            const vac = new Set(RESPOND ? E.vacantList(s).map((v) => v.chome) : []);
            const score = (x) => x.base * (vac.has(x.name) ? 1.6 : 1);
            const spot = arena.chomes.filter((x) => !E.depotCheck(arena, s, x.name, null) && mine.every((p) => Math.hypot(p.x - x.x, p.z - x.z) >= 800)).sort((a, b) => score(b) - score(a))[0];
            if (spot && vac.has(spot.name)) moves.vacant++;
            if (spot && E.openDepot(arena, s, c, spot.name)) {
              hire(d);
              hire(d);
            }
          }
        }
        if (c && c.closed === null && RESPOND && (d - today) % 3 === 2) respond(d);
        if (c && c.closed === null && RIDE > 0) ride(d);
        const a = E.stepDay(arena, s);
        for (const n of s.news ?? []) if (n.day === a.day) (allKinds[n.kind] = (allKinds[n.kind] ?? 0) + 1), n.kind !== "kind" && allNews.push(`${n.day - today} ${n.text}`);
        cache.set(a.day, a);
        win.push(a);
        while (win.length > E.MONTH) win.shift();
        for (const x of s.companies) nameOf.set(x.id, x.name);
        // 起きたこと
        const after = shape();
        for (const [id, b] of before) {
          const n = after.get(id);
          if (!n) {
            counts.closed++;
            const x = s.companies.find((y) => y.id === id);
            events.push({ d: d - today, what: `${b.name} 廃業（${x?.reason ?? "?"}）` });
            continue;
          }
          if (n.staff > b.staff) counts.staffUp += n.staff - b.staff;
          if (n.staff < b.staff) counts.staffDown += b.staff - n.staff;
          for (const dp of n.depots) if (!b.depots.includes(dp)) (counts.depotOpen++, events.push({ d: d - today, what: `${n.name} 営業所 ${dp}` }));
          for (const dp of b.depots) if (!n.depots.includes(dp)) (counts.depotClose++, events.push({ d: d - today, what: `${n.name} 営業所を閉じた ${dp}` }));
          if (n.price !== b.price && n.depots.join() === b.depots.join()) (counts.price++, events.push({ d: d - today, what: `${n.name} 値段 ${b.price} → ${n.price}` }));
        }
        for (const [id, n] of after) if (!before.has(id)) (counts.opened++, events.push({ d: d - today, what: `${n.name} 開業（${n.depots.join("・")}、${n.staff} 人）` }));
        before = after;
        // 縄張り（ゲームと同じ territory）と接戦
        const t = E.territory(arena, s, d, cache);
        const owner = Array.from(t.owner, (e) => (e >= 0 ? t.entities[e].id : ""));
        let flips = 0;
        if (prevOwner) for (let i = 0; i < C; i++) if (owner[i] !== prevOwner[i]) flips++;
        prevOwner = owner;
        // 丁目ごとに 1 番・2 番を出す
        const per = Array.from({ length: C }, () => new Map());
        for (const x of win)
          x.ids.forEach((id, k) => {
            for (let i = 0; i < C; i++) {
              const v = x.served[i * x.ids.length + k];
              if (v > 0) per[i].set(id, (per[i].get(id) ?? 0) + v);
            }
          });
        let close = 0;
        let unowned = 0;
        for (let i = 0; i < C; i++) {
          const v = [...per[i].values()].sort((p, q) => q - p);
          if (!v.length) unowned++;
          else if (v.length > 1 && v[0] - v[1] <= 0.1 * v[0]) close++;
        }
        const act = s.companies.filter((x) => x.closed === null);
        daily.push({ d: d - today, flips, close, unowned, companies: act.length, demand: Math.round(a.demand), cap: Math.round(act.reduce((p, x) => p + (x.player ? E.crewPlan(x, d).cap : x.staff * 22), 0)) });
        if (c) {
          if (c.closed === null && E.kindOf(c.staff) !== "solo") reached.mid ??= d - today;
          if (c.closed === null && E.kindOf(c.staff) === "large") reached.large ??= d - today;
          if (c.closed !== null) reached.closed ??= d - today;
        }
        if ((d - today) % 7 === 6) {
          const ents = t.entities.filter((e) => e.id !== E.SELF);
          weekly.push({
            w: (d - today + 1) / 7,
            companies: act.map((x) => {
              const e = t.entities.find((y) => y.id === x.id);
              return { name: x.name, player: !!x.player, kind: E.kindOf(x.staff), policy: x.policy, staff: x.staff, depots: x.depots.length, price: x.depots.length ? Math.round(x.depots.reduce((p, d) => p + E.priceOf(x, d), 0) / x.depots.length) : x.price, cash: x.cash, trust: Math.round(x.trust * 100) / 100, chomes: e?.chomes ?? 0, areaPct: Math.round(((e?.area ?? 0) / totalArea) * 1000) / 10, salesWeek: e?.salesWeek ?? 0 };
            }).sort((p, q) => q.chomes - p.chomes),
            top2AreaPct: Math.round((ents.map((e) => e.area).sort((p, q) => q - p).slice(0, 2).reduce((p, q) => p + q, 0) / totalArea) * 1000) / 10,
          });
        }
      }
      const fl = daily.slice(7).map((x) => x.flips);
      const newsKinds = allKinds;
      const tempers = Object.fromEntries(s.companies.map((x) => [x.name, x.player ? "player" : R.temperOf(x)]));
      return {
        seedAdd,
        place,
        reached,
        moves: c ? moves : null,
        counts,
        newsKinds,
        tempers,
        news: allNews,
        flipsPerDay: Math.round((fl.reduce((p, q) => p + q, 0) / Math.max(1, fl.length)) * 10) / 10,
        flipsPctPerDay: Math.round((fl.reduce((p, q) => p + q, 0) / Math.max(1, fl.length) / C) * 1000) / 10,
        closeAvg: Math.round(daily.reduce((p, x) => p + x.close, 0) / daily.length),
        weekly,
        daily,
        events,
      };
    };

    const runs = [];
    for (const k of SEEDS) {
      runs.push(runOne(k, null));
      if (PLAYER) {
        const s = k === 0 ? m.state : E.createEconomy(arena, (seed0 + k) >>> 0, today0);
        for (const p of pickPlaces(s)) runs.push(runOne(k, p));
      }
    }
    Object.assign(E.BALANCE, defaults);
    Object.assign(R.RIVAL, rdef);
    Object.assign(R.HANDS, hdef);
    for (const [k, v] of Object.entries(tdef)) Object.assign(R.TEMPER_RULES[k], v);
    return { chomes: C, areaKm2: Math.round(totalArea / 1e4) / 100, runs };
  },
  { WEEKS, PLAYER, SEEDS, TUNE, TUNE_RIVAL, TUNE_HANDS, TUNE_TEMPER, RESPOND, RIDE, BOT_MIN },
);
writeFileSync(`${out}/${LABEL}.json`, JSON.stringify({ errors, weeks: WEEKS, tune: TUNE, tuneRival: TUNE_RIVAL, tuneHands: TUNE_HANDS, tuneTemper: TUNE_TEMPER, respond: RESPOND, ride: RIDE, botMin: BOT_MIN, ...result }, null, 2));
console.log(`丁目 ${result.chomes}・${result.areaKm2}km²`);
for (const r of result.runs) {
  if (r.error) {
    console.log(r.seedAdd, r.place, r.error);
    continue;
  }
  const last = r.weekly[r.weekly.length - 1];
  const me = last?.companies.find((x) => x.player);
  const prices = last?.companies.map((x) => x.price) ?? [];
  console.log(
    `種+${r.seedAdd} ${(r.place ?? "（プレイヤー無し）").padEnd(12)} 変わる/日 ${r.flipsPerDay}（${r.flipsPctPerDay}%） 接戦 ${r.closeAvg} 社 ${last?.companies.length} 上位2社の面積 ${last?.top2AreaPct}% 値段 ${Math.min(...prices)}〜${Math.max(...prices)} 起きた ${JSON.stringify(r.counts)} 速報 ${JSON.stringify(r.newsKinds)} ${me ? `自分 ${me.staff}人 営${me.depots} 丁目${me.chomes} 資金${Math.round(me.cash / 1000)}k` : ""} ${JSON.stringify(r.reached)}`,
  );
}
// まとめ（7 章の目安と比べる数）
console.log("--- まとめ: 種 所 | NPC の値段の平均 | 上位2社 | 変わる/日 | 廃業・新しい | 中堅・大手・廃業の日 | 自分の最後 | 応じた手");
for (const r of result.runs) {
  if (r.error) continue;
  const last = r.weekly[r.weekly.length - 1];
  const npc = last.companies.filter((x) => !x.player);
  const me = last.companies.find((x) => x.player);
  const avg = Math.round(npc.reduce((a, x) => a + x.price, 0) / Math.max(1, npc.length));
  console.log(
    `${r.seedAdd} ${(r.place ?? "-").padEnd(8)} | ${avg} | ${last.top2AreaPct}% | ${r.flipsPctPerDay}% | ${r.counts.closed}・${r.counts.opened} | ${r.reached.mid ?? "-"}・${r.reached.large ?? "-"}・${r.reached.closed ?? "-"} | ${me ? `${me.staff}人 営${me.depots} ${me.chomes}丁目 ${Math.round(me.cash / 10000)}万 ${me.price}円` : "-"} | ${r.moves ? JSON.stringify(r.moves) : ""}`,
  );
}
console.log("errors", errors.length, errors.slice(0, 3));
await browser.close();
