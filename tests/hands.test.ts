import { describe, expect, it } from "vitest";
import {
  addFull,
  advance,
  BALANCE,
  allocate,
  applicants,
  Arena,
  buyCheck,
  buyDepot,
  buyOffers,
  createEconomy,
  depotPriceCheck,
  type EconomyState,
  estimate,
  fameOf,
  flyerCheck,
  HANDS,
  hire,
  nameChoices,
  openCompany,
  openDepot,
  PRICE_MIN,
  priceOf,
  putFlyer,
  recordPlayer,
  sanitizeEconomy,
  setDepotPrice,
  type Snap,
  stepDay,
  vacantList,
  OLD_LINEUP,
} from "../src/shared/economy.ts";
import { closeMask } from "../src/shared/news.ts";
import { RIVAL, TEMPER_RULES } from "../src/shared/rivals.ts";
import { Market } from "../src/sim/market.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（economy.test.ts と同じ） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}
const arena = town();
const TODAY = 20_000;

function freeChome(s: EconomyState, list = ["c15_15", "c14_15", "c15_14", "c16_16", "c13_13", "c17_14"]) {
  const taken = new Set(s.companies.filter((c) => c.closed === null).flatMap((c) => c.depots));
  for (const n of list) if (!taken.has(n)) return n;
  throw new Error("空いた丁目が無い");
}

/** 開業して、応募から n 人雇う（7 人で中堅） */
function opened(n = 0) {
  const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
  const c = openCompany(arena, s, TODAY, freeChome(s), nameChoices(s, TODAY)[0], 2_000_000)!;
  // 直下の 5 人を超えて雇うための正社員（雇用の草案 3.1）
  if (n > 5) addFull(c, { id: "f0-0", no: 0, role: "full", speed: 1, wage: 7000, since: TODAY, cmd: 15, prep: 0, read: 0 });
  for (let d = 0; d < 4 && (c.crew?.length ?? 0) < n; d++) for (const a of applicants(s, c, TODAY - d)) if ((c.crew?.length ?? 0) < n) hire(s, c, TODAY - d, a.id) || c.crew?.push({ ...a, no: 99 });
  c.staff = c.crew?.length ?? 0;
  return { s, c };
}

/** 2 社だけの割り振り: 同じ所に営業所を置いた a と b */
const two = (pa: Partial<Snap>, pb: Partial<Snap> = {}): Snap[] => [
  { id: "a", depots: ["c10_10", "c20_20"], staff: 5, trust: 1, price: 520, policy: "fast", ...pa },
  { id: "b", depots: ["c10_11", "c20_21"], staff: 5, trust: 1, price: 520, policy: "fast", ...pb },
];
const servedNear = (snaps: Snap[], k: number, chome: string) => {
  const a = allocate(arena, snaps, TODAY, 3);
  return a.served[arena.index.get(chome)! * snaps.length + k];
};

describe("プレイヤーの手（経営と縄張り争いの草案 5 章、R-3）", () => {
  it("営業所ごとの値段: いちばん近い営業所の値段で割り振り、売上もその値段で数える", () => {
    const flat = allocate(arena, two({}), TODAY, 3);
    const cut = two({ prices: [480, 520] });
    // 値下げした営業所の近くだけ取り分が増え、もう一つの営業所の近くは変わらない
    expect(servedNear(cut, 0, "c10_10")).toBeGreaterThan(servedNear(two({}), 0, "c10_10"));
    expect(servedNear(cut, 0, "c20_20")).toBeCloseTo(servedNear(two({}), 0, "c20_20"), 6);
    const a = allocate(arena, cut, TODAY, 3);
    // 売上 = 丁目ごとの件数 × その丁目の値段（全部 520 円の時より 1 件あたりが安い）
    expect(a.revenue[0] / a.total[0]).toBeLessThan(520);
    expect(flat.revenue[0] / flat.total[0]).toBeCloseTo(520, 6);
  });

  it("営業所ごとの値段は中堅から。業者の値段と同じにすると消える", () => {
    const solo = opened(0);
    expect(depotPriceCheck(solo.c)).toMatch(/中堅/);
    expect(setDepotPrice(solo.c, solo.c.depots[0], 480)).toBe(false);
    const { c } = opened(7);
    expect(depotPriceCheck(c)).toBeNull();
    expect(setDepotPrice(c, c.depots[0], 487)).toBe(true);
    expect(priceOf(c, c.depots[0])).toBe(480);
    setDepotPrice(c, c.depots[0], c.price);
    expect(c.prices?.[c.depots[0]]).toBeUndefined();
  });

  it("チラシ: 1 万円で今日から 3 日、その営業所の近くで取りやすさが上がる。同じ営業所に重ねられない", () => {
    expect(servedNear(two({ boost: ["c10_10"] }), 0, "c10_10")).toBeGreaterThan(servedNear(two({}), 0, "c10_10"));
    expect(servedNear(two({ boost: ["c10_10"] }), 0, "c20_20")).toBeCloseTo(servedNear(two({}), 0, "c20_20"), 6);
    const { s, c } = opened(2);
    const d = c.depots[0];
    // 運べる量に関わらず、取れる注文（運んだ分 + あふれた分）で比べる
    const got = (e: { served: number; lost: number }) => e.served + e.lost;
    const before = got(estimate(arena, s, c, TODAY));
    const cash = c.cash;
    expect(putFlyer(c, d, TODAY)).toBe(true);
    expect(c.cash).toBe(cash - HANDS.flyerPrice);
    expect(got(estimate(arena, s, c, TODAY))).toBeGreaterThan(before);
    expect(flyerCheck(c, d, TODAY + 2)).toMatch(/効いている/);
    expect(putFlyer(c, d, TODAY + 1)).toBe(false);
    expect(flyerCheck(c, d, TODAY + HANDS.flyerDays)).toBeNull();
    expect(got(estimate(arena, s, c, TODAY + HANDS.flyerDays))).toBeCloseTo(got(estimate(arena, s, c, TODAY + HANDS.flyerDays, { ...c, flyers: [] })), 6);
  });

  it("地元の評判: 期限内の 1 件で HANDS.famePer、丁目ごとに HANDS.fameMax まで、HANDS.fameDays 日で消える。遅れた分は入らない", () => {
    const { s, c } = opened(2);
    recordPlayer(s, TODAY, "c15_16", 500, true);
    expect(fameOf(s, c.id, TODAY)).toEqual({});
    for (let i = 0; i < 3; i++) recordPlayer(s, TODAY, "c15_16", 500);
    expect(fameOf(s, c.id, TODAY)["c15_16"]).toBeCloseTo(3 * HANDS.famePer, 6);
    for (let i = 0; i < 10; i++) recordPlayer(s, TODAY, "c15_16", 500);
    expect(fameOf(s, c.id, TODAY)["c15_16"]).toBeCloseTo(HANDS.fameMax, 6);
    expect(fameOf(s, c.id, TODAY + HANDS.fameDays - 1)["c15_16"]).toBeCloseTo(HANDS.fameMax, 6);
    expect(fameOf(s, c.id, TODAY + HANDS.fameDays)).toEqual({});
    // 割り振りでも、評判のある丁目で自分の業者が多く取る
    const k = s.companies.filter((x) => x.closed === null).indexOf(c);
    const snaps = (fame: boolean) => s.companies.filter((x) => x.closed === null).map((x) => ({ id: x.id, depots: x.depots, staff: x.id === c.id ? 2 : x.staff, trust: x.trust, price: x.price, policy: x.policy, ...(fame && x.id === c.id ? { fame: { c15_16: 0.3 } } : {}) }));
    const i = arena.index.get("c15_16")!;
    const K = snaps(false).length;
    expect(allocate(arena, snaps(true), TODAY, 7).served[i * K + k]).toBeGreaterThan(allocate(arena, snaps(false), TODAY, 7).served[i * K + k]);
  });

  it("弱っている NPC の営業所を買える（中堅から）。営業所と配達員が移り、営業所が無くなった相手は廃業", () => {
    const { s, c } = opened(7);
    const o = s.companies.find((x) => !x.player && x.closed === null && x.depots.length === 1)!;
    expect(buyOffers(s).some((x) => x.co === o.id)).toBe(false);
    o.negDays = HANDS.buyWeakDays;
    const offer = buyOffers(s).find((x) => x.co === o.id)!;
    expect(offer.price).toBe(20_000 + offer.crew * 7000 * HANDS.buyWageDays);
    const solo = opened(0);
    expect(buyCheck(solo.s, solo.c, offer)).toMatch(/中堅/);
    const crew = c.crew!.length;
    const cash = c.cash;
    expect(buyCheck(s, c, offer)).toBeNull();
    expect(buyDepot(s, c, TODAY, offer)).toBe(true);
    expect(c.depots).toContain(offer.depot);
    expect(c.crew!.length).toBe(crew + offer.crew);
    expect(c.cash).toBe(cash - offer.price);
    expect(o.closed).toBe(TODAY);
    expect(s.news?.some((n) => n.kind === "buy" && n.mine)).toBe(true);
    // 廃業した相手の営業所は買ったので空き営業所にならない
    expect(vacantList(s).some((v) => v.chome === offer.depot)).toBe(false);
  });

  it("空き営業所は今いる丁目でなくても開ける。廃業した業者の配達員が 7 日のうちに応募に出る", () => {
    const { s, c } = opened(7);
    const o = s.companies.find((x) => !x.player && x.closed === null)!;
    o.staff = 10;
    o.negDays = 1000;
    o.cash = -1e9;
    stepDay(arena, s);
    expect(o.closed).not.toBeNull();
    const v = vacantList(s)[0];
    expect(v).toBeDefined();
    expect(openDepot(arena, s, c, v.chome)).toBe(true);
    // 3 割 = 3 人。廃業の次の日から 1 日 1 人
    const vets = [1, 2, 3, 4, 5].map((d) => applicants(s, c, o.closed! + d).filter((a) => a.from === o.name).length);
    expect(vets).toEqual([1, 1, 1, 0, 0]);
    const a = applicants(s, c, o.closed! + 1).find((x) => x.from)!;
    expect(hire(s, c, o.closed! + 1, a.id)).toBe(true);
    expect(c.crew!.at(-1)!.from).toBeUndefined();
    expect(c.crew!.at(-1)!.since).toBeLessThan(o.closed! + 1);
  });

  it("NPC の値下げは押されている営業所だけ。業者の値段は動かさず、下限より下げない", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    const base = new Map(s.companies.map((c) => [c.id, c.price]));
    let cuts = 0;
    for (let d = TODAY; d <= TODAY + 120; d++) {
      advance(arena, s, d);
      cuts += (s.news ?? []).filter((n) => n.day === d && n.kind === "price" && /の営業所で値下げ/.test(n.text)).length;
    }
    const floor = Math.min(...Object.values(TEMPER_RULES).map((r) => r.floor));
    for (const c of s.companies) {
      if (base.has(c.id)) expect(c.price).toBe(base.get(c.id));
      for (const p of Object.values(c.prices ?? {})) expect(p).toBeGreaterThanOrEqual(floor);
    }
    expect(cuts).toBeGreaterThan(0);
  });

  it("配達アプリの接戦の印: 接戦の丁目で、自分の業者が持ち主か 2 番手の時だけ", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    advance(arena, s, TODAY + 20);
    const m = new Market(arena, 7, TODAY + 21, s);
    const close = closeMask(m.now);
    const i = close.findIndex((x) => x === 1);
    expect(i).toBeGreaterThanOrEqual(0);
    const name = arena.chomes[i].name;
    const owner = m.now.entities[m.now.owner[i]].id;
    const third = m.now.entities.find((e) => e.id !== owner && e.id !== m.now.entities[m.now.runner[i]].id && e.kind !== "player")!.id;
    m.state.player.company = owner;
    expect(m.contested(name)).toBe(true);
    m.state.player.company = third;
    expect(m.contested(name)).toBe(false);
    m.state.player.company = owner;
    const calm = close.findIndex((x, j) => x === 0 && m.now.owner[j] >= 0 && m.now.entities[m.now.owner[j]].id === owner);
    expect(m.contested(arena.chomes[calm].name)).toBe(false);
  });

  it("値下げ合戦（R-4）: 押している相手が近くで 40 円以上安ければ、確率によらず値下げで合わせに行く", () => {
    const cuts = (gap: number) => {
      const was = RIVAL.matchGap;
      RIVAL.matchGap = gap;
      // NPC の配達員の上限（B-4 で 30 人）は外して見る
      const staff0 = BALANCE.npcStaffMax;
      BALANCE.npcStaffMax = Infinity;
      const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
      // 町の配達の争いだけを見る（NPC はみな町の配達が得意にし、便・運輸の車を外す。業態の草案 B-1〜B-3）
      for (const x of s.companies) {
        x.focus = "town";
        delete x.hauls;
        delete x.isleCars;
      }
      const o = s.companies.find((x) => !x.player && x.closed === null)!;
      o.temper = "defend";
      o.cash = 1e8;
      const near = arena.chomes[arena.index.get(o.depots[0])!];
      const spot = arena.chomes.filter((x) => !s.companies.some((c) => c.depots.includes(x.name))).sort((a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z))[3];
      const c = openCompany(arena, s, TODAY, spot.name, nameChoices(s, TODAY)[0], 1e8)!;
      for (let d = 0; d < 7; d++) for (const a of applicants(s, c, TODAY - d)) c.crew!.push({ ...a, no: 1 });
      c.staff = c.crew!.length;
      c.price = PRICE_MIN;
      let n = 0;
      for (let d = TODAY; d < TODAY + 40; d++) {
        advance(arena, s, d);
        n += (s.news ?? []).filter((x) => x.day === d && x.kind === "price" && x.co === o.id && /値下げ/.test(x.text)).length;
      }
      RIVAL.matchGap = was;
      BALANCE.npcStaffMax = staff0;
      return n;
    };
    expect(cuts(40)).toBeGreaterThan(cuts(0));
  });

  it("プレイヤーの値段は読み直す時に下限・上限の内に入れる（前の保存の 420 円）", () => {
    const { s, c } = opened(0);
    c.price = 420;
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(back.companies.find((x) => x.id === c.id)!.price).toBe(PRICE_MIN);
  });

  it("保存して読み直すと同じ（営業所ごとの値段・チラシ・評判）", () => {
    const { s, c } = opened(7);
    setDepotPrice(c, c.depots[0], 480);
    putFlyer(c, c.depots[0], TODAY);
    recordPlayer(s, TODAY, "c15_16", 500);
    stepDay(arena, s);
    expect(s.history.at(-1)!.snaps.find((x) => x.id === c.id)).toMatchObject({ prices: [480], boost: [c.depots[0]], fame: { c15_16: HANDS.famePer } });
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(JSON.parse(JSON.stringify(back))).toEqual(JSON.parse(JSON.stringify(s)));
  });
});
