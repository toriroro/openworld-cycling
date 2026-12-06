import { describe, expect, it } from "vitest";
import { addFull, advance, applicants, Arena, LINE_RULES, buyVehicle, createEconomy, crewPlan, hire, isleCheck, isleCtx, nameChoices, openCompany, recordPlayer, sanitizeEconomy, setIsleCars, stepDay, territory } from "../src/shared/economy.ts";
import { ISLE, isleAllocate, isleCap, isleDay, isleShippers, shipperNear, tiesOf } from "../src/shared/isle.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（economy.test.ts と同じ。地区は東西 3・南北 2） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}

const arena = town();
const TODAY = 20_000;

/** NPC の運輸の車を止めた経済（取り分を手で決めるため） */
function quiet() {
  const s = createEconomy(arena, 7, TODAY);
  for (const c of s.companies) delete c.isleCars, delete c.ties, delete c.isled;
  return s;
}

/** 開業して配達員を 3 日分雇い、軽バンを 2 台買った業者 */
function own(s = quiet(), chome = "c15_15") {
  const taken = new Set(s.companies.filter((c) => c.closed === null).flatMap((c) => c.depots));
  const at = [chome, "c14_15", "c15_14", "c16_16"].find((n) => !taken.has(n))!;
  const c = openCompany(arena, s, TODAY, at, nameChoices(s, TODAY)[0], 1e8)!;
  s.player.company = c.id;
  addFull(c, { id: "f0-0", no: 0, role: "full", speed: 1, wage: 7000, since: TODAY, cmd: 15, prep: 0, read: 0 }); // 直下の 5 人を超えて雇うための正社員（雇用の草案 3.1）
  for (let d = 0; d < 3; d++) for (const a of applicants(s, c, TODAY - d)) hire(s, c, TODAY - d, a.id);
  buyVehicle(c, "van");
  buyVehicle(c, "van");
  return { s, c };
}

describe("島内の運輸（業態の草案 B-2）", () => {
  it("荷主は地区ごとに 3 社。場と種で決まり、名前は架空で重ならない。運賃は町の配達の 2 倍より高い", () => {
    const ships = isleShippers(arena, 7);
    expect(new Set(arena.zone)).toEqual(new Set(["g0", "g1", "g2", "g3", "g4", "g5"]));
    expect(ships).toHaveLength(6 * ISLE.shippers);
    expect(new Set(ships.map((x) => x.name)).size).toBe(ships.length);
    for (const sh of ships) {
      expect(arena.zone[arena.index.get(sh.chome)!]).toBe(sh.zone);
      expect(sh.loads).toBeGreaterThanOrEqual(ISLE.loadsMin);
      expect(sh.rate).toBeGreaterThan(2 * 520);
    }
    // 別の場（同じ点）でも同じ荷主
    expect(isleShippers(town(), 7).map((x) => [x.id, x.name, x.loads, x.rate])).toEqual(ships.map((x) => [x.id, x.name, x.loads, x.rate]));
  });

  it("運輸に回す車は、空いた車と運転手に回せる配達員の数まで。回した車と運転手は町の配達から外れる", () => {
    const { c } = own();
    const town0 = crewPlan(c, TODAY);
    expect(setIsleCars(c, "van", 5)).toBe(false);
    expect(c.isleCars?.van).toBe(2);
    const town1 = crewPlan(c, TODAY);
    expect(town1.slots.length).toBe(town0.slots.length - 2);
    expect(town1.slots.some((sl) => sl.vehicle === "van")).toBe(false);
    expect(isleCap(c, isleCtx())).toBe(2 * ISLE.perCar.van);
    setIsleCars(c, "van", 0);
    expect(c.isleCars).toBeUndefined();
    // 個人（配達員 7 人未満）は運輸を始められない
    const s2 = quiet();
    const solo = openCompany(arena, s2, TODAY, "c2_2", nameChoices(s2, TODAY)[0], 1e8)!;
    for (const a of applicants(s2, solo, TODAY)) hire(s2, solo, TODAY, a.id);
    buyVehicle(solo, "van");
    expect(isleCheck(solo)).toMatch(/中堅/);
    expect(setIsleCars(solo, "van", 1)).toBe(false);
    expect(solo.isleCars).toBeUndefined();
  });

  it("取り分は車の数・信頼・近さ・取引の深さで分け、運べる数を超えない", () => {
    const { s, c } = own();
    setIsleCars(c, "van", 2);
    const npc = s.companies.find((x) => !x.player && x.closed === null)!;
    npc.isleCars = { van: 2 };
    const ctx = isleCtx();
    const a = isleAllocate(arena, s, ctx);
    const mine = a.by.get(c.id)!;
    expect(mine.loads).toBeGreaterThan(0);
    expect(mine.loads).toBeLessThanOrEqual(isleCap(c, ctx) + 1e-9);
    expect(a.by.get(npc.id)!.cost).toBe(2 * (ctx.spec("van").daily + ctx.wage));
    // 自分の営業所に近い荷主ほど自分の取り分が多い
    const ships = isleShippers(arena, s.seed);
    const depot = arena.chomes[arena.index.get(c.depots[0])!];
    const near = [...ships].sort((p, q) => Math.hypot(p.x - depot.x, p.z - depot.z) - Math.hypot(q.x - depot.x, q.z - depot.z));
    const share = (id: string) => (a.served.get(id)!.get(c.id) ?? 0) / ships.find((x) => x.id === id)!.loads;
    expect(share(near[0].id)).toBeGreaterThan(share(near[near.length - 1].id));
    // 取引が深いと取り分が増える
    const far = near[near.length - 1];
    c.ties = { [far.id]: 1 };
    const b = isleAllocate(arena, s, ctx);
    expect(b.served.get(far.id)!.get(c.id)!).toBeGreaterThan(a.served.get(far.id)!.get(c.id)!);
  });

  it("日の締め: 運んだ荷主とは取引が深まり、運ばない荷主とは浅くなる。売上は資金と収支、順位の運輸に入る", () => {
    const { s, c } = own();
    setIsleCars(c, "van", 2);
    const cash = c.cash;
    advance(arena, s, TODAY);
    const l = c.ledger!.at(-1)!;
    expect(l.isales).toBeGreaterThan(0);
    expect(l.iloads).toBeGreaterThan(0);
    expect(c.isled!.at(-1)!.sales).toBe(l.isales);
    expect(Object.values(c.ties!).some((t) => t > 0 && t < 0.5)).toBe(true);
    // 資金: 町の配達の差し引きに運輸の売上が足される（車と運転手は町の費用に入っている）
    expect(c.cash).toBe(cash + l.sales - (l.wages + l.depots + l.vehicles + l.dist) + l.isales!);
    const t = territory(arena, s, TODAY, new Map());
    const e = t.entities.find((x) => x.id === c.id)!;
    expect(e.byLine.island.week).toBe(l.isales);
    expect(e.salesWeek).toBe(e.byLine.town.week + e.byLine.island.week + e.byLine.long.week);
    // 続けて運ぶと取引が深まる（B-4 で深まりを 0.08 → 0.03 にした。軽バン 2 台では 120 日で 2 割を超える荷主が出る）
    const max0 = Math.max(...Object.values(c.ties!));
    // 経営者は毎日来る（来ないと 1 か月で配達員が減り、2 か月で畳む）
    for (let d = 1; d <= 120; d++) {
      c.seen = s.day + 1;
      stepDay(arena, s);
    }
    expect(Math.max(...Object.values(c.ties!))).toBeGreaterThan(Math.max(0.2, max0));
    expect(tiesOf(c)).toBe(Object.values(c.ties!).filter((t) => t >= ISLE.tieAt).length);
  });

  it("遅れが多いと取引は深まらない。車を外すと少しずつ浅くなり、場に無い荷主は外す", () => {
    const run = (late: number) => {
      const was = ISLE.late;
      ISLE.late = late;
      const { s, c } = own();
      setIsleCars(c, "van", 2);
      const ctx = isleCtx();
      for (let d = 0; d < 10; d++) isleDay(arena, s, TODAY + d, ctx, true);
      ISLE.late = was;
      return { s, c, sum: Object.values(c.ties ?? {}).reduce((p, x) => p + x, 0) };
    };
    const ok = run(0.05);
    expect(ok.sum).toBeGreaterThan(0);
    expect(run(0.3).sum).toBe(0);
    const { s, c } = ok;
    const before = { ...c.ties! };
    setIsleCars(c, "van", 0);
    c.ties = { ...c.ties, "zz-0": 0.4 };
    isleDay(arena, s, TODAY + 10, isleCtx(), true);
    for (const [k, t] of Object.entries(c.ties ?? {})) expect(t).toBeCloseTo(before[k] - ISLE.tieDecay, 6);
    expect(c.ties?.["zz-0"]).toBeUndefined();
  });

  it("NPC の中堅・大手は資金があれば運輸の車を足し、運輸の運賃が順位に入る", () => {
    const s = createEconomy(arena, 7, TODAY - 60);
    advance(arena, s, TODAY);
    const npc = s.companies.filter((c) => !c.player && c.closed === null);
    expect(npc.some((c) => (c.isleCars?.van ?? 0) > 0)).toBe(true);
    for (const c of npc) expect((c.isleCars?.van ?? 0) + (c.isleCars?.kei ?? 0)).toBeLessThanOrEqual(LINE_RULES.island.isle[2]);
    const t = territory(arena, s, TODAY, new Map());
    expect(t.entities.some((e) => e.byLine.island.month > 0)).toBe(true);
  });

  it("自分で運んだ運輸の荷は、丁目の件数に入れず、運輸の売上と受け取りに近い荷主との取引に入る", () => {
    const { s, c } = own();
    const from = arena.chomes[arena.index.get("c3_3")!];
    recordPlayer(s, TODAY, "c25_25", 1800, false, { arena, from });
    const d = s.player.days.find((x) => x.day === TODAY)!;
    expect(d.isle![c.id]).toBe(1800);
    expect(Object.keys(d.counts)).toHaveLength(0);
    const sh = shipperNear(arena, s.seed, from)!;
    expect(c.ties![sh.id]).toBe(ISLE.ownTie);
    const e = territory(arena, s, TODAY, new Map()).entities.find((x) => x.id === c.id)!;
    expect(e.byLine.island.week).toBe(1800);
    expect(e.chomes).toBe(0);
  });

  it("保存して読み直せる。前の保存（欄が無い）も読める", () => {
    const { s, c } = own();
    setIsleCars(c, "van", 1);
    for (let d = 0; d < 5; d++) stepDay(arena, s);
    recordPlayer(s, s.day + 1, "c25_25", 1800, false, { arena, from: { x: 0, z: 0 } });
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(back.companies.map((x) => [x.isleCars, x.ties, x.isled])).toEqual(s.companies.map((x) => [x.isleCars, x.ties, x.isled]));
    expect(back.player.days).toEqual(s.player.days);
    expect(back.companies.find((x) => x.id === c.id)!.ledger).toEqual(c.ledger);
    const old = JSON.parse(JSON.stringify(s));
    for (const x of old.companies) {
      delete x.isleCars;
      delete x.ties;
      delete x.isled;
      for (const l of x.ledger ?? []) delete l.isales, delete l.iloads;
    }
    const o2 = sanitizeEconomy(old)!;
    expect(o2.companies.every((x) => !x.isleCars && !x.ties && !x.isled)).toBe(true);
    expect(o2.companies.find((x) => x.id === c.id)!.ledger!.every((l) => l.isales === undefined)).toBe(true);
  });
});
