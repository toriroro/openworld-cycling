import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMPANY_NAMES } from "../src/shared/economy.ts";
import { addressEn, COMPANY_NAMES_EN, nameEn, PLACE_NAMES_EN, SHOP_SIGNS_EN } from "../src/shared/names-en.ts";
import { SHOP_SIGNS } from "../src/shared/work-places.ts";
import { ISLAND_FREIGHT, ISLAND_HOME } from "../src/shared/world/island.ts";

const JA = /[぀-ヿ㐀-鿿＀-￯]/;
const json = <T>(p: string): T => JSON.parse(readFileSync(new URL(`../public/data/island/${p}`, import.meta.url), "utf-8"));

describe("英語の名前の表（英語の名前の草案）", () => {
  it("出前アプリ 12 と前の業者 16 社にどれも英語の名前があり、重ならない", () => {
    const en = COMPANY_NAMES.map((n) => COMPANY_NAMES_EN[n]);
    expect(en.every((e) => e && !JA.test(e))).toBe(true);
    const all = Object.values(COMPANY_NAMES_EN);
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(COMPANY_NAMES.length + 16);
    expect(Math.max(...all.map((e) => e.length))).toBeLessThanOrEqual(22);
  });

  it("店の種類 32 種にどれも英語の名前がある", () => {
    for (const s of SHOP_SIGNS) expect(JA.test(SHOP_SIGNS_EN[s]), s).toBe(false);
    expect(new Set(SHOP_SIGNS.map((s) => SHOP_SIGNS_EN[s])).size).toBe(SHOP_SIGNS.length);
  });

  it("住所の形", () => {
    expect(addressEn("南1条東1丁目")).toBe("S1 E1");
    expect(addressEn("北10条西2丁目15番地")).toBe("N10 W2-15");
    expect(addressEn("北山町27番地")).toBe("North Hill 27");
    expect(addressEn("岬町3番地")).toBe("Capeside 3");
    expect(addressEn(ISLAND_HOME)).toBe("S1 E1");
    expect(addressEn("知らない町")).toBe("知らない町");
  });

  it("島の住所 499 か所と、番地の付く丁目がどれも英語になり、重ならない", () => {
    const names = json<{ name: string }[]>("main/addresses.json").map((a) => a.name);
    expect(names.length).toBeGreaterThan(400);
    const en = names.map(addressEn);
    expect(en.filter((e) => JA.test(e))).toEqual([]);
    expect(new Set(en).size).toBe(new Set(names).size);
    for (const chome of Object.keys(json<Record<string, number[]>>("main/banchi.json"))) expect(JA.test(addressEn(`${chome}3番地`)), chome).toBe(false);
  });

  it("名所と長距離の便の行き先に英語の名前がある", () => {
    const landmarks = new Set(JSON.stringify(json("landmarks-main.json")).match(/"name":"[^"]*"/g)!.map((m) => m.slice(8, -1)));
    for (const n of landmarks) expect(PLACE_NAMES_EN[n], n).toBeTruthy();
    for (const f of ISLAND_FREIGHT) expect(JA.test(nameEn(f.name)), f.name).toBe(false);
  });
});
