import { describe, expect, it } from "vitest";
import { GaugeTrend, gaugeText, trendLevel } from "../src/ui/gauge-trend.ts";
import { DEFAULT_STAMINA, Stamina, paceWatts } from "../src/shared/stamina.ts";

describe("脚・体力の棒の増減（配達の草案 44 章）", () => {
  it("全力で漕ぐと脚が減り、▼ がいちばん濃い（約 2 分で尽きる）", () => {
    const s = new Stamina();
    const tr = new GaugeTrend();
    const w = paceWatts(4, DEFAULT_STAMINA.cp);
    for (let t = 0; t <= 10; t += 1 / 60) {
      s.update(w, 1 / 60);
      tr.push(s.legsShare, t);
    }
    expect(tr.rate).toBeLessThan(0);
    const left = s.legsShare / -tr.rate;
    expect(left).toBeGreaterThan(100);
    expect(left).toBeLessThan(130);
    const g = gaugeText("legs", s.legsShare, tr.rate, false);
    expect(g).toEqual({ text: "▼", tone: "down", level: 3 });
  });

  it("ふつうで漕ぐと、減った脚は戻り、体力は減る", () => {
    const s = new Stamina();
    s.legs = DEFAULT_STAMINA.wPrime * 0.5;
    const legs = new GaugeTrend();
    const energy = new GaugeTrend();
    const w = paceWatts(2, DEFAULT_STAMINA.cp);
    for (let t = 0; t <= 10; t += 1 / 60) {
      s.update(w, 1 / 60);
      legs.push(s.legsShare, t);
      energy.push(s.energyShare, t);
    }
    // ふつうでは脚はゆっくり戻り、体力はゆっくり減る（どちらも薄い色）
    expect(gaugeText("legs", s.legsShare, legs.rate, false)).toEqual({ text: "▲", tone: "up", level: 1 });
    expect(gaugeText("energy", s.energyShare, energy.rate, false)).toEqual({ text: "▼", tone: "down", level: 1 });
  });

  it("食べた時の一度きりの増え方は、戻っている扱いにしない", () => {
    const tr = new GaugeTrend();
    tr.push(0.3, 0);
    tr.push(0.3, 0.3);
    tr.push(0.8, 0.6);
    expect(tr.rate).toBe(0);
    expect(gaugeText("energy", 0.8, tr.rate, false)).toEqual({ text: "", tone: "", level: 0 });
  });

  it("尽きた時の字と、満タンの字", () => {
    expect(gaugeText("legs", 0.05, 0.001, true).text).toBe("尽きた 20%まで遅い");
    expect(gaugeText("energy", 0, 0, true).text).toBe("尽きた 食事をとると戻る");
    expect(gaugeText("plain", 0, 0, true).text).toBe("0%");
    expect(gaugeText("legs", 1, 0.001, false).text).toBe("");
  });

  it("ペースごとの激しさ（脚・体力）", () => {
    const lv = (kind: "legs" | "energy", pace: 0 | 1 | 2 | 3 | 4, legs = 1) => {
      const s = new Stamina();
      s.legs = DEFAULT_STAMINA.wPrime * legs;
      const tr = new GaugeTrend();
      for (let t = 0; t <= 10; t += 1 / 60) {
        s.update(paceWatts(pace, DEFAULT_STAMINA.cp), 1 / 60);
        tr.push(kind === "legs" ? s.legsShare : s.energyShare, t);
      }
      return gaugeText(kind, kind === "legs" ? s.legsShare : s.energyShare, tr.rate, false);
    };
    expect(lv("legs", 3)).toMatchObject({ tone: "down", level: 2 });
    expect(lv("legs", 0, 0.3)).toMatchObject({ tone: "up", level: 3 });
    expect(lv("legs", 1, 0.3)).toMatchObject({ tone: "up", level: 2 });
    expect(lv("energy", 4)).toMatchObject({ tone: "down", level: 3 });
    expect(lv("energy", 3)).toMatchObject({ tone: "down", level: 2 });
    expect(trendLevel("energy", -1 / 7080)).toBe(1);
  });
});

describe("ならしを始め直した直後", () => {
  it("食べた後の最初の測りから、減り方をそのまま使う（残りが長く出ない）", () => {
    const tr = new GaugeTrend();
    tr.push(0.15, 0);
    tr.push(0.8, 0.3); // 食べた（一度きり）
    tr.push(0.8 - 0.0003, 0.6);
    expect(tr.rate).toBeCloseTo(-0.001, 6);
  });
});
