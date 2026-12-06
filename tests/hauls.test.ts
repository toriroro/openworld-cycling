import { describe, expect, it } from "vitest";
import { addFull, advance, applicants, Arena, LINE_RULES, buyVehicle, createEconomy, haulCtx, hire, nameChoices, openCompany, sanitizeEconomy, stepDay, territory } from "../src/shared/economy.ts";
import { bidCheck, bidContract, type FreightDest, freightOffers, playerScore, rivalBids } from "../src/shared/freight.ts";
import { awardOf, HAUL, haulDay, idleTrucks, npcBids, offerBase } from "../src/shared/hauls.ts";
import { temperOf } from "../src/shared/rivals.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";
import { dayStartMs } from "../src/shared/world/weather.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（freight.test.ts と同じ） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}

const arena = town();
const TODAY = 20_000;
const T0 = dayStartMs(TODAY) + 3_600_000;
const DESTS: FreightDest[] = [
  { town: "千歳市", x: 24612, z: 26514, km: 41, min: 64 },
  { town: "江別市", x: 15132, z: -4876, km: 19.2, min: 32 },
];

/** 開業して配達員を 8 人（中堅）雇い、2 トンを 2 台買った業者 */
function setup(days = 40) {
  const s = createEconomy(arena, 7, TODAY - days);
  advance(arena, s, TODAY - 1);
  const taken = new Set(s.companies.filter((c) => c.closed === null).flatMap((c) => c.depots));
  const chome = ["c15_15", "c14_15", "c15_14", "c16_16"].find((n) => !taken.has(n))!;
  const c = openCompany(arena, s, TODAY, chome, nameChoices(s, TODAY)[0], 1e8)!;
  addFull(c, { id: "f0-0", no: 0, role: "full", speed: 1, wage: 7000, since: TODAY, cmd: 15, prep: 0, read: 0 }); // 直下の 5 人を超えて雇うための正社員（雇用の草案 3.1）
  for (let d = 0; d < 3; d++) for (const a of applicants(s, c, TODAY - d)) hire(s, c, TODAY - d, a.id);
  buyVehicle(c, "truck");
  buyVehicle(c, "truck");
  return { s, c };
}

describe("長距離の取り合い（業態の草案 B-1）", () => {
  it("申し込みの荷主・荷・便数・量は世界で同じ（行き先と運賃だけが本店からの道で決まる）", () => {
    const { s, c } = setup(0);
    const offers = freightOffers(s, c, TODAY, DESTS);
    expect(offers).toHaveLength(HAUL.offers);
    for (const o of offers) {
      const b = offerBase(s.seed, TODAY, Number(o.id.split("-")[1]));
      expect([o.shipper, o.cargo, o.loads, o.tons, o.big]).toEqual([b.shipper, b.cargo, b.loads, b.tons, b.big]);
      expect(o.big).toBe(o.tons >= HAUL.bigTons);
    }
  });

  it("NPC の中堅・大手は申し込みを取り合い、便の運賃が順位の長距離の売上に入る。速報に出る", () => {
    const { s } = setup(60);
    const npc = s.companies.filter((c) => c.closed === null && !c.player);
    const haulers = npc.filter((c) => c.hauled?.length);
    expect(haulers.length).toBeGreaterThan(0);
    // 持てる数（大手の上限）を超えない
    for (const c of npc) expect((c.hauls ?? []).length).toBeLessThanOrEqual(LINE_RULES.long.hauls[2]);
    const t = territory(arena, s, TODAY - 1, new Map());
    const e = t.entities.find((x) => x.id === haulers[0].id)!;
    expect(e.byLine.long.month).toBeGreaterThan(0);
    expect(e.salesMonth).toBe(e.byLine.town.month + e.byLine.island.month + e.byLine.long.month);
    expect((s.news ?? []).some((n) => n.kind === "haul" && /便を取った/.test(n.text))).toBe(true);
    // 便を付けたトラックを持つ
    for (const c of haulers) for (const h of c.hauls ?? []) expect(c.fleet?.[h.truck] ?? 0).toBeGreaterThanOrEqual(h.trucks);
  });

  it("NPC の入札は種・日・業者の形で決まる（何度求めても同じ）", () => {
    const { s } = setup(30);
    for (let i = 0; i < HAUL.offers; i++) {
      const b = offerBase(s.seed, TODAY, i);
      expect(npcBids(s, TODAY, b, haulCtx(), temperOf)).toEqual(npcBids(s, TODAY, b, haulCtx(), temperOf));
    }
  });

  it("入札: 点が相手より高ければ契約、低ければ負けて相手が日の締めで取る。1 件に 1 回", () => {
    const { s, c } = setup(30);
    const offers = freightOffers(s, c, TODAY, DESTS).filter((o) => !o.big);
    let won = 0;
    let lost = 0;
    for (const o of offers) {
      const best = rivalBids(s, TODAY, o.id)[0];
      const mine = playerScore(s, c, TODAY, o, 0.9);
      const r = bidContract(s, c, TODAY, T0, DESTS, o.id, 0.9);
      expect(r.error).toBeUndefined();
      if (!best || mine > best.score) {
        expect(r.won).not.toBeNull();
        expect(r.won!.rate).toBe(Math.round((o.rate * 0.9) / 100) * 100);
        expect(awardOf(s, o.id)?.co).toBe(c.id);
        won++;
      } else {
        expect(r.won).toBeNull();
        expect(r.to).toBe(best.name);
        expect(awardOf(s, o.id)).toMatchObject({ co: best.id, lost: true });
        lost++;
      }
      // もう出ない（入札は 1 回）
      expect(freightOffers(s, c, TODAY, DESTS).some((x) => x.id === o.id)).toBe(false);
    }
    expect(won + lost).toBe(offers.length);
    // 日を締めると、負けた申し込みは相手が取る（同じ業者の形で決まるので、入札の時の相手と同じ）
    const lostIds = (s.awarded ?? []).filter((a) => a.lost).map((a) => [a.id, a.co]);
    stepDay(arena, s);
    for (const [id, co] of lostIds) expect(s.companies.find((x) => x.id === co)!.hauls?.some((h) => h.id === id)).toBe(true);
    expect((s.news ?? []).filter((n) => n.kind === "bid" && n.mine).length).toBe(offers.length);
  });

  it("相手がいなければ入札は勝つ。運賃の割合が低いほど点が高い", () => {
    const { s, c } = setup(0);
    for (const x of s.companies) if (!x.player) x.cash = 0;
    const o = freightOffers(s, c, TODAY, DESTS).find((x) => !x.big)!;
    expect(rivalBids(s, TODAY, o.id)).toHaveLength(0);
    expect(playerScore(s, c, TODAY, o, 0.9)).toBeGreaterThan(playerScore(s, c, TODAY, o, 1));
    expect(bidContract(s, c, TODAY, T0, DESTS, o.id, 1).won).not.toBeNull();
  });

  it("大口は信頼と定時の率と便の数が要る", () => {
    const { c } = setup(0);
    expect(bidCheck(c, TODAY, { big: true })).toMatch(/大口は信頼/);
    expect(bidCheck(c, TODAY, { big: false })).toBeNull();
    c.trust = 1.2;
    c.ledger = [{ day: TODAY - 1, sales: 0, served: 0, lost: 0, own: 0, ownCount: 0, wages: 0, depots: 0, vehicles: 0, dist: 0, fsales: 0, fuel: 0, fee: 0, trips: 12, late: 1, dropped: 0, cash: 0 }];
    expect(bidCheck(c, TODAY, { big: true })).toBeNull();
    c.ledger[0].late = 3;
    expect(bidCheck(c, TODAY, { big: true })).toMatch(/定時/);
  });

  it("NPC の便: 空いたトラックを抱え続けると 1 台売る", () => {
    const { s } = setup(0);
    const c = s.companies.find((x) => !x.player && x.closed === null)!;
    delete c.hauls;
    c.fleet = { truck: 2 };
    const cash = c.cash;
    const ctx = haulCtx();
    let net = 0;
    for (let d = 0; d < HAUL.sellIdleDays; d++) net += haulDay(s.seed, c, TODAY + d, ctx);
    expect(c.fleet.truck).toBe(1);
    expect(idleTrucks(c, "truck")).toBe(1);
    // トラックの 1 日の費用を払い、売った半値は資金に入る
    expect(net).toBeLessThan(0);
    expect(c.cash).toBe(cash + 250_000);
  });

  it("便と取り手は保存して読み直せる。前の保存（欄が無い）も読める", () => {
    const { s } = setup(60);
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(back.companies.map((c) => [c.hauls, c.hauled, c.fleet, c.idle])).toEqual(s.companies.map((c) => [c.hauls, c.hauled, c.fleet, c.idle]));
    expect(back.awarded).toEqual(s.awarded);
    const old = JSON.parse(JSON.stringify(s));
    delete old.awarded;
    for (const c of old.companies) {
      delete c.hauls;
      delete c.hauled;
    }
    const o2 = sanitizeEconomy(old)!;
    expect(o2.awarded).toBeUndefined();
    expect(o2.companies.every((c) => !c.hauls)).toBe(true);
  });
});
