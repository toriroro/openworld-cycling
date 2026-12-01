import { describe, expect, it } from "vitest";
import { GaugeTrend, fmtLeft, gaugeText, paceLegsMark } from "../src/ui/gauge-trend.ts";
import { DEFAULT_STAMINA, Stamina, paceWatts } from "../src/shared/stamina.ts";

describe("脚・体力の棒の増減（配達の草案 44 章）", () => {
  it("全力で漕ぐと脚が減り、尽きるまでの残りが約 2 分と出る", () => {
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
    expect(g.tone).toBe("down");
    expect(g.text).toBe("▼ あと 2分");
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
    expect(gaugeText("legs", s.legsShare, legs.rate, false)).toEqual({ text: "▲ 戻る", tone: "up" });
    const e = gaugeText("energy", s.energyShare, energy.rate, false);
    expect(e.tone).toBe("down");
    // 体力 1,200kJ を 170W で約 118 分
    expect(e.text).toMatch(/^▼ あと 11[0-9]分$/);
  });

  it("食べた時の一度きりの増え方は、戻っている扱いにしない", () => {
    const tr = new GaugeTrend();
    tr.push(0.3, 0);
    tr.push(0.3, 0.3);
    tr.push(0.8, 0.6);
    expect(tr.rate).toBe(0);
    expect(gaugeText("energy", 0.8, tr.rate, false)).toEqual({ text: "80%", tone: "" });
  });

  it("尽きた時の字と、満タンの字", () => {
    expect(gaugeText("legs", 0.05, 0.001, true).text).toBe("尽きた 20%まで遅い");
    expect(gaugeText("energy", 0, 0, true).text).toBe("尽きた 食べると戻る");
    expect(gaugeText("plain", 0, 0, true).text).toBe("0%");
    expect(gaugeText("legs", 1, 0.001, false).text).toBe("100%");
  });

  it("残りの時間の字", () => {
    expect(fmtLeft(45.2)).toBe("46秒");
    expect(fmtLeft(125)).toBe("3分");
    expect(fmtLeft(7080)).toBe("118分");
  });

  it("ペースの脚への効き目（雪では ふつう も減る）", () => {
    expect([0, 1, 2, 3, 4].map((p) => paceLegsMark(p))).toEqual(["up", "up", "up", "down", "down2"]);
    expect(paceLegsMark(2, 1.2)).toBe("down");
    expect(paceLegsMark(3, 1.2)).toBe("down2");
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
