// 開業から商圏が広がる様子の試算（アプリの奪い合いの草案 22 章）。島（出前アプリ 4 つ）を 28 日進めてから、空いた丁目を注文の多さで並べた
// 上から 5%・50%・85% の 3 か所に開業し、経済の計算だけで週ごとに資金・人・営業所・利益・商圏（取った・取られた丁目）・NPC の運べる量を出す。
// 経営者は走らず、値段に応じない。人はあふれが 1 日 10 件を超え資金が日給の 15 日分あれば 1 人足し、運んだ件数が運べる件数の 7 割未満の日が
// 3 日続けば 1 人減らす（正社員は減らさない）。資金が 8 万円を超えれば、自分の営業所から 800m 以上離れた注文の多い丁目に営業所を足して 2 人雇う。
// 雇用の草案（2026-12-06）: 直下の 5 人が埋まったら、正社員の応募から履歴書の段の合計が高い人をその日に面接して雇う（面接に走る手間は見ない）。
// ads: true なら、資金が 8 万円を超えた時に正社員の求人を出す。nofull: true なら正社員を雇わない（直下 5 人で止まる）
// 使い方: node scripts/expansion-sim.mjs <名前> '<TUNE_JSON>'（開発サーバーが動いている前提。MAP_BASE、既定 5180）
// TUNE_JSON: { balance:{}, hands:{}, rival:{}, full:{}（staff.ts の FULL）, price: 520, weeks: 8, drop: 週（その週の頭に配達員を半分にし、以後は足さない。取られやすさを見る）, ads: false, nofull: false }
// 結果は artifacts/expansion/result-<名前>.json
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const label = process.argv[2] || "now";
const tune = JSON.parse(process.argv[3] || "{}");
mkdirSync("artifacts/expansion", { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?world=island&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.game.market, null, { timeout: 240000, polling: 250 });

const res = await page.evaluate(async (tune) => {
  const E = await import("/src/shared/economy.ts");
  const S = await import("/src/shared/staff.ts");
  const m = window.__dev.game.market;
  const arena = m.arena;
  const bdef = { ...E.BALANCE }, hdef = { ...E.HANDS }, rdef = { ...E.RIVAL };
  Object.assign(E.BALANCE, tune.balance ?? {});
  Object.assign(E.HANDS, tune.hands ?? {});
  Object.assign(E.RIVAL, tune.rival ?? {});
  const fdef = { ...S.FULL };
  Object.assign(S.FULL, tune.full ?? {});
  const WEEKS = tune.weeks ?? 8;
  const PRICE = tune.price ?? 520;
  const s0 = JSON.parse(JSON.stringify(m.state));
  // 市場の姿（開業前に 28 日進めた後）
  const sm = JSON.parse(JSON.stringify(s0));
  E.advance(arena, sm, sm.day + 28);
  const market = sm.companies.filter((c) => c.closed === null).map((c) => ({ name: c.name, staff: c.staff, depots: c.depots.length, price: c.price, trust: +c.trust.toFixed(2), cash: Math.round(c.cash / 1000) + "k" }));
  const lastA = E.allocate(arena, sm.history.at(-1).snaps, sm.day, sm.seed, sm.history.at(-1).home);
  const capAll = sm.companies.filter((c) => c.closed === null).reduce((p, c) => p + c.staff * 22, 0);
  const free = arena.chomes.filter((x) => !E.depotCheck(arena, sm, x.name, null)).sort((a, b) => b.base - a.base);
  const places = [0.05, 0.5, 0.85].map((f) => free[Math.min(free.length - 1, Math.floor(f * free.length))].name);
  const out = [];
  for (const place of places) {
    const s = JSON.parse(JSON.stringify(sm));
    const today = s.day + 1;
    const c = E.openCompany(arena, s, today, place, E.nameChoices(s, today)[0], E.OPEN_MONEY);
    if (!c) { out.push({ place, error: E.depotCheck(arena, s, place, null) }); continue; }
    s.player.company = c.id;
    E.setPrice(c, PRICE);
    let fulls = 0;
    const hire = (d) => {
      if (!E.partCheck(c)) {
        const apps = E.applicants(s, c, d).sort((a, b) => a.wage - b.wage);
        return apps.length && E.hire(s, c, d, apps[0].id);
      }
      if (tune.nofull || E.fullCheck(c)) return false;
      if (tune.ads && !E.adOn(c, "full", d) && c.cash > 80_000) S.placeAd(c, d, "full", "sim", "center", false);
      const score = (id) => S.shownLevels(s.seed, id).reduce((p, x) => p + x, 0);
      const f = S.fullApplicants(s, c, d).sort((a, b) => score(b.id) - score(a.id))[0];
      if (!f || !S.callInterview(s, c, d, f.id)) return false;
      const r = S.decideInterview(s, c, d, f.id, true);
      if (r.ok) fulls++;
      return r.ok;
    };
    hire(today); hire(today);
    let idle = 0;
    const weekly = [];
    const cache = new Map();
    let prevIds = null;
    const ev = { closed: 0, opened: 0, kind: 0 };
    for (let d = today; d < today + WEEKS * 7; d++) {
      c.seen = d;
      const a = E.stepDay(arena, s);
      for (const n of s.news ?? []) if (n.day === d && (n.kind === 'closed' || n.kind === 'opened' || n.kind === 'kind')) ev[n.kind]++;
      cache.set(d, a);
      if (c.closed !== null) { weekly.push({ w: "閉", reason: c.reason }); break; }
      const k = a.ids.indexOf(c.id);
      const l = c.ledger.at(-1);
      const cap = E.crewPlan(c, d).cap;
      const lost = a.lost[k];
      const wages = c.crew.reduce((p, x) => p + x.wage, 0);
      const dropped = !!tune.drop && d - today >= tune.drop * 7 - 1;
      if (!dropped && lost > 10 && c.cash > wages / c.crew.length * 15 && c.crew.length < 60) hire(d + 1);
      if (a.total[k] < 0.7 * cap) idle++; else idle = 0;
      if (!dropped && idle >= 3 && c.crew.length > 1) { const w = [...c.crew].filter((x) => x.role !== "full").sort((x, y) => y.wage - x.wage)[0]; if (w) E.dismiss(c, w.id); c.staff = c.crew.length; idle = 0; }
      // 手を抜く試し: drop 週の頭に配達員を半分にし、それ以後は足さない
      if (tune.drop && d - today === tune.drop * 7) { for (const w of [...c.crew].slice(0, Math.floor(c.crew.length / 2))) E.dismiss(c, w.id); c.staff = c.crew.length; }
      // 営業所を足す（資金 8 万超・上限まで）: 自分の営業所から 800m 以上の注文の多い丁目
      if (!dropped && c.cash > 80_000 && c.depots.length < E.depotMax(c.staff)) {
        const at = (n) => arena.chomes[arena.index.get(n)];
        const pts = c.depots.map(at);
        const cand = arena.chomes.filter((ch) => pts.every((p) => (p.x - ch.x) ** 2 + (p.z - ch.z) ** 2 >= 800 * 800) && !E.depotCheck(arena, s, ch.name, c)).sort((x, y) => y.base - x.base)[0];
        if (cand && E.openDepot(arena, s, c, cand.name)) { hire(d + 1); hire(d + 1); }
      }
      if ((d - today) % 7 === 6) {
        const t = E.territory(arena, s, d, cache);
        const ei = t.entities.findIndex((x) => x.id === c.id);
        let mine = 0;
        for (let i = 0; i < t.owner.length; i++) if (t.owner[i] === ei) mine++;
        const ids = Array.from(t.owner, (e) => (e < 0 ? "" : t.entities[e].id));
        let churn = 0, lostN = 0, tookN = 0;
        if (prevIds) for (let i = 0; i < ids.length; i++) if (ids[i] !== prevIds[i]) { churn++; if (prevIds[i] === c.id) lostN++; if (ids[i] === c.id) tookN++; }
        prevIds = ids;
        const live = s.companies.filter((x) => x.closed === null && !x.player);
        const npcCap = live.reduce((p, x) => p + x.staff * 22, 0);
        const lastW = c.ledger.slice(-7);
        const prof = lastW.reduce((p, x) => p + x.sales - x.wages - x.depots - x.vehicles - x.dist, 0) / 7;
        weekly.push({ w: (d - today + 1) / 7, cash: Math.round(c.cash / 1000) + "k", crew: c.crew.length, full: c.crew.filter((x) => x.role === "full").length, idleN: E.crewPlan(c, d).idle.length, depots: c.depots.length, served: Math.round(lastW.reduce((p, x) => p + x.served, 0) / 7), lost: Math.round(lastW.reduce((p, x) => p + x.lost, 0) / 7), cap: Math.round(cap), profitDay: Math.round(prof), chomes: mine, took: tookN, lostCh: lostN, churn, npcCapPct: Math.round((npcCap / a.demand) * 100), npcN: live.length, top: t.entities.filter((x) => x.kind !== "player").sort((x, y) => y.chomes - x.chomes).slice(0, 4).map((x) => `${x.name}${x.chomes}(${x.staff}人)`).join(" ") });
      }
    }
    const nw = (s.news ?? []).filter((x) => x.day >= today);
    out.push({ place, closedN: ev.closed, openedN: ev.opened, kindN: ev.kind, base: Math.round(arena.chomes[arena.index.get(place)].base * 10) / 10, weekly });
  }
  Object.assign(E.BALANCE, bdef); Object.assign(E.HANDS, hdef); Object.assign(E.RIVAL, rdef); Object.assign(S.FULL, fdef);
  return { market, demand: Math.round(lastA.demand), capAll, chomes: arena.chomes.length, out };
}, tune);

writeFileSync(`artifacts/expansion/result-${label}.json`, JSON.stringify({ tune, errors, ...res }, null, 2));
console.log(`== ${label} ${JSON.stringify(tune)}`);
console.log("丁目", res.chomes, "注文/日", res.demand, "NPC の運べる量/日", res.capAll);
console.log("NPC", res.market.map((x) => `${x.name} ${x.staff}人 営${x.depots} ${x.price}円 信${x.trust} ${x.cash}`).join(" / "));
for (const r of res.out) {
  console.log(`-- ${r.place} (注文の多さ ${r.base}) ${r.error ?? ""} NPC 廃業${r.closedN} 開業${r.openedN} 区分の速報${r.kindN}`);
  for (const w of r.weekly ?? []) console.log(w.w === "閉" ? `  廃業 ${w.reason}` : `  ${w.w}週 資金${w.cash} ${w.crew}人(正${w.full}・休${w.idleN}) 営${w.depots} 運ぶ${w.served}/${w.cap} あふれ${w.lost} 利益/日${w.profitDay} 商圏${w.chomes}丁目(+${w.took}/-${w.lostCh}) 入替${w.churn} NPC${w.npcN}社 運べる${w.npcCapPct}% | ${w.top}`);
}
console.log("errors", errors.length, errors.slice(0, 2));
await browser.close();
