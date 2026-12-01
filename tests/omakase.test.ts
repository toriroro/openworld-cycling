import { describe, expect, it } from "vitest";
import { OMAKASE_MAX_MS, SELF_HOURLY, SLOT_MS, omakaseBand, omakaseEnd, omakaseNet, omakaseRuns, omakaseTimes, runOmakase } from "../src/shared/omakase.ts";

const H = 3600_000;
const T0 = Date.UTC(2026, 11, 1, 3, 0, 0); // 日本時間の昼

describe("おまかせ配達（配達の草案 42 章）", () => {
  it("同じ入力なら同じ結果（端末とサーバーで一致させる）", () => {
    const a = runOmakase({ seed: 7, from: T0, to: T0 + 9 * H, gear: "bag", energy: 80 });
    const b = runOmakase({ seed: 7, from: T0, to: T0 + 9 * H, gear: "bag", energy: 80 });
    expect(b).toEqual(a);
    const c = runOmakase({ seed: 8, from: T0, to: T0 + 9 * H, gear: "bag", energy: 80 });
    expect(c.slots).not.toBe(a.slots);
  });

  it("10 分に満たない留守と、時計が戻った時は何も起きない", () => {
    expect(runOmakase({ seed: 1, from: T0, to: T0 + SLOT_MS - 1, gear: "bag", energy: 50 })).toMatchObject({ slots: "", earned: 0, delivered: 0, energy: 50 });
    expect(runOmakase({ seed: 1, from: T0, to: T0 - 5 * H, gear: "bag", energy: 50 })).toMatchObject({ slots: "", earned: 0, capped: false });
  });

  it("24 時間で止める", () => {
    const r = runOmakase({ seed: 3, from: T0, to: T0 + 72 * H, gear: "bag", energy: 100 });
    expect(r.capped).toBe(true);
    expect(r.slots.length).toBe(OMAKASE_MAX_MS / SLOT_MS);
    expect(r.to).toBe(T0 + OMAKASE_MAX_MS);
    const t = omakaseTimes(r);
    expect(t.work + t.slack + t.ride).toBe(OMAKASE_MAX_MS);
  });

  it("途中で区切って足しても、まとめて計算しても枠の並びは同じ（枠の乱数は時刻で決まる）", () => {
    const whole = runOmakase({ seed: 5, from: T0, to: T0 + 4 * H, gear: "bag", energy: 100 });
    const first = runOmakase({ seed: 5, from: T0, to: T0 + 2 * H, gear: "bag", energy: 100 });
    const second = runOmakase({ seed: 5, from: first.to, to: T0 + 4 * H, gear: "bag", energy: first.energy });
    expect(first.slots + second.slots).toBe(whole.slots);
    expect(first.earned + second.earned).toBe(whole.earned);
  });

  it("自分で走るより明らかに稼げない: 1 時間あたり自分の 1〜3 割、24 時間で 1〜2.6 万円（背負い鞄、多くの種の平均）", () => {
    let sum8 = 0;
    let sum24 = 0;
    const N = 200;
    for (let s = 0; s < N; s++) {
      const from = T0 + s * 37 * SLOT_MS; // 始める時刻もずらす（夜を含む）
      sum8 += omakaseNet(runOmakase({ seed: s, from, to: from + 8 * H, gear: "bag", energy: 100 }));
      sum24 += omakaseNet(runOmakase({ seed: s, from, to: from + 24 * H, gear: "bag", energy: 100 }));
    }
    const hourly8 = sum8 / N / 8;
    expect(hourly8 / SELF_HOURLY.bag).toBeGreaterThan(0.1);
    expect(hourly8 / SELF_HOURLY.bag).toBeLessThan(0.25);
    expect(sum24 / N).toBeGreaterThan(10_000);
    expect(sum24 / N).toBeLessThan(26_000);
    // 8 時間を超えると怠ける
    expect((sum24 - sum8) / N / 16).toBeLessThan(hourly8);
  });

  it("サボりとサイクリングがちゃんと多い", () => {
    const r = runOmakase({ seed: 11, from: T0, to: T0 + 24 * H, gear: "bag", energy: 100 });
    const t = omakaseTimes(r);
    expect(t.slack + t.ride).toBeGreaterThan(t.work * 2);
    expect(r.rideM).toBeGreaterThan(10_000);
  });

  it("体力が少ないと先に店で食べ、体力は 0〜100% に収まる", () => {
    const r = runOmakase({ seed: 2, from: T0, to: T0 + 3 * H, gear: "bag", energy: 10 });
    expect(r.slots[0]).toBe("e");
    expect(r.food).toBeGreaterThanOrEqual(480);
    for (let s = 0; s < 50; s++) {
      const x = runOmakase({ seed: s, from: T0, to: T0 + 24 * H, gear: "carrier", energy: s * 2 });
      expect(x.energy).toBeGreaterThanOrEqual(0);
      expect(x.energy).toBeLessThanOrEqual(100);
      expect(x.earned % 10).toBe(0);
    }
  });

  it("リアキャリアは少しだけ多い", () => {
    const a = runOmakase({ seed: 4, from: T0, to: T0 + 8 * H, gear: "bag", energy: 100 });
    const b = runOmakase({ seed: 4, from: T0, to: T0 + 8 * H, gear: "carrier", energy: 100 });
    expect(b.slots).toBe(a.slots);
    expect(b.earned).toBeGreaterThanOrEqual(a.earned);
  });

  it("報告の帯と出来事", () => {
    const r = runOmakase({ seed: 9, from: T0, to: T0 + 24 * H, gear: "bag", energy: 100 });
    const band = omakaseBand(r, 48);
    expect(band.length).toBe(48);
    expect(new Set(band).size).toBeGreaterThan(1);
    const runs = omakaseRuns(r, 9, 3);
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < runs.length; i++) expect(runs[i].from).toBeGreaterThan(runs[i - 1].from);
    const rides = omakaseRuns(r, 9, 99).filter((x) => x.kind === "r");
    for (const x of rides) expect(x.rideM).toBeGreaterThanOrEqual(2500 * ((x.to - x.from) / SLOT_MS));
  });

  it("戻った時にいる所は最後の枠で決まる（配達の草案 45 章）", () => {
    expect(omakaseEnd(runOmakase({ seed: 1, from: T0, to: T0 + 5 * 60_000, gear: "bag", energy: 50 }), 1)).toBeNull();
    const r = runOmakase({ seed: 5, from: T0, to: T0 + 6 * H, gear: "bag", energy: 70 });
    const e = omakaseEnd(r, 5)!;
    const last = r.slots[r.slots.length - 1];
    expect(e.kind).toBe({ e: "food", s: "slack", r: "ride", w: "work" }[last]);
    expect(Number.isInteger(e.pick) && e.pick >= 0).toBe(true);
    expect(omakaseEnd(r, 5)).toEqual(e);
    // 種と時刻で、4 種類とも出る
    const kinds = new Set<string>();
    for (let seed = 0; seed < 200; seed++) kinds.add(omakaseEnd(runOmakase({ seed, from: T0, to: T0 + 3 * H, gear: "bag", energy: 40 }), seed)!.kind);
    expect([...kinds].sort()).toEqual(["food", "ride", "slack", "work"]);
  });
});
