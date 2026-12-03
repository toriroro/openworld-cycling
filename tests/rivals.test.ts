import { describe, expect, it } from "vitest";
import { advance, Arena, createEconomy, DEPOT_OPEN, depotPrice, type EconomyState, nameChoices, openCompany, openDepot, sanitizeEconomy, stepDay, OLD_LINEUP } from "../src/shared/economy.ts";
import { isVacant, RIVAL, TEMPER_RULES, temperOf } from "../src/shared/rivals.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（economy.test.ts と同じ） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}
const TODAY = 20_000;
const live = (s: EconomyState) => s.companies.filter((c) => c.closed === null && !c.player);

describe("NPC 業者の争い（経営と縄張り争いの草案 3 章、R-2）", () => {
  const arena = town();

  it("気質: 始めの大手 2 社は攻めと守り。気質の無い前の保存の業者も id から同じ気質になる", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    expect(temperOf(s.companies[0])).toBe("attack");
    expect(temperOf(s.companies[1])).toBe("defend");
    const old = { ...s.companies[3], temper: undefined };
    expect(temperOf(old)).toBe(temperOf({ ...old }));
  });

  it("同じ種なら同じ争い（値段・営業所・廃業・速報）", () => {
    const a = createEconomy(arena, 11, TODAY, OLD_LINEUP);
    const b = createEconomy(arena, 11, TODAY, OLD_LINEUP);
    advance(arena, a, TODAY + 60);
    advance(arena, b, TODAY + 60);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("押されると値下げし、下限より下げない。押されなくなると戻す", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    advance(arena, s, TODAY + 120);
    const prices = s.news?.filter((n) => n.kind === "price") ?? [];
    for (const c of s.companies) {
      const floor = Math.min(...Object.values(TEMPER_RULES).map((r) => r.floor));
      expect(c.price).toBeGreaterThanOrEqual(Math.min(floor, c.basePrice ?? c.price));
    }
    // 値段を動かした行は「値下げ」か「戻した」
    for (const n of prices) expect(n.text).toMatch(/値下げ|値段を戻した/);
  });

  it("営業所の周りの取り分が低い日が続くと退き、最後の営業所なら廃業して空き営業所が残る（R7）", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    // 町の端に配達員 1 人の業者を置き、隣に大きな業者を置いて押しつぶす
    const weak = live(s)[live(s).length - 1];
    weak.depots = ["c0_0"];
    weak.staff = 1;
    weak.cash = 100_000;
    weak.temper = "steady";
    weak.price = 680;
    weak.lowDays = 0;
    weak.negDays = 0;
    const big = live(s)[0];
    big.depots = [...big.depots, "c0_1", "c1_0"];
    big.staff = 60;
    big.cash = 1e9;
    // 取り分の境を上げて、身売り（シェア 0.5% 未満の日数）より先に退く方へ確実に入れる
    const share = RIVAL.weakShare;
    RIVAL.weakShare = 0.3;
    let n = 0;
    while (weak.closed === null && n++ < 80) stepDay(arena, s);
    RIVAL.weakShare = share;
    expect(weak.closed).not.toBeNull();
    expect(weak.reason).toMatch(/取り分/);
    const closedNews = s.news?.find((x) => x.kind === "closed" && x.co === weak.id);
    expect(closedNews?.text).toContain("空いた");
    // 空き営業所は 7 日のあいだ、プレイヤーには半値で開ける
    if (isVacant(s, "c0_0", s.day + 1)) expect(depotPrice(s, "c0_0")).toBe(Math.round(DEPOT_OPEN * RIVAL.vacantFactor));
  });

  it("身売り: 廃業が近い業者は営業所を近くの業者に売り、配達員の半分が移る", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    const seller = live(s).find((c) => c.depots.length === 1)!;
    seller.cash = -1e9;
    seller.staff = 6;
    seller.negDays = 25;
    const before = new Map(live(s).map((c) => [c.id, c.staff]));
    stepDay(arena, s);
    const sold = s.news?.find((x) => x.kind === "sold");
    expect(sold?.text).toContain(seller.name);
    const buyer = s.companies.find((c) => c.id === sold!.co)!;
    expect(buyer.depots).toContain(sold!.chomes![0]);
    expect(buyer.staff).toBeGreaterThan(before.get(buyer.id)!);
    expect(seller.closed).not.toBeNull();
  });

  it("空き営業所はプレイヤーが半値で開け、開くと空きでなくなる", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    const me = openCompany(arena, s, TODAY, "c29_29", nameChoices(s, TODAY)[0], 400_000)!;
    expect(me).not.toBeNull();
    // 中堅にして営業所の上限を上げる
    me.crew = Array.from({ length: 10 }, (_, i) => ({ id: `a${i}`, no: i + 1, speed: 1, wage: 7000, since: TODAY }) as never);
    me.staff = 10;
    s.vacant = [{ chome: "c28_20", until: s.day + 5, from: "跡" }];
    expect(depotPrice(s, "c28_20")).toBe(Math.round(DEPOT_OPEN * RIVAL.vacantFactor));
    const cash = me.cash;
    expect(openDepot(arena, s, me, "c28_20")).toBe(true);
    expect(cash - me.cash).toBe(Math.round(DEPOT_OPEN * RIVAL.vacantFactor));
    expect(isVacant(s, "c28_20", s.day + 1)).toBe(false);
    expect(depotPrice(s, "c27_10")).toBe(DEPOT_OPEN);
  });

  it("保存して読み直すと、気質・値段の元・空き営業所が同じ", () => {
    const s = createEconomy(arena, 7, TODAY, OLD_LINEUP);
    advance(arena, s, TODAY + 90);
    s.vacant = [{ chome: "c1_1", until: s.day + 3, from: "跡" }];
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    expect(JSON.parse(JSON.stringify(back))).toEqual(JSON.parse(JSON.stringify(s)));
  });
});
