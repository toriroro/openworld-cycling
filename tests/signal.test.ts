import { describe, expect, it } from "vitest";
import { CAR, carLight, PED, pedLight, SIGNAL_CYCLE, signalCode } from "../src/shared/world/signal.ts";

describe("信号の色（都市と交通の草案 6.4）", () => {
  const seeds = [0, 1, 37, 499, 999];

  it("交わる 2 つの組が同時に青・黄にならない", () => {
    for (const seed of seeds)
      for (let t = 0; t < SIGNAL_CYCLE * 2; t += 0.25) {
        const a = carLight(t, signalCode(seed, 0)), b = carLight(t, signalCode(seed, 1));
        expect(a === CAR.red || b === CAR.red).toBe(true);
      }
  });

  it("1 周で青 → 黄 → 赤の順に変わり、周は SIGNAL_CYCLE 秒", () => {
    for (const axis of [0, 1] as const) {
      const code = signalCode(37, axis);
      const seq: number[] = [];
      for (let t = 0; t < SIGNAL_CYCLE; t += 0.5) {
        const c = carLight(1000 + t, code);
        if (seq[seq.length - 1] !== c) seq.push(c);
        expect(carLight(1000 + t + SIGNAL_CYCLE, code)).toBe(c);
      }
      const s = seq.join("");
      // 周の切り方で始まりがずれるので、2 周つないだ中に青黄赤が並ぶこと
      expect((s + s).includes(`${CAR.green}${CAR.yellow}${CAR.red}`)).toBe(true);
      expect(seq.filter((c) => c === CAR.yellow).length).toBeLessThanOrEqual(2);
    }
  });

  it("歩行者の青は、その腕を通る車が赤の間だけ", () => {
    for (const seed of seeds)
      for (const axis of [0, 1] as const)
        for (let t = 0; t < SIGNAL_CYCLE; t += 0.25) {
          const code = signalCode(seed, axis);
          if (pedLight(t, code) !== PED.red) expect(carLight(t, code)).toBe(CAR.red);
        }
  });

  it("時刻が負でも同じ規則で決まる", () => {
    const code = signalCode(5, 1);
    expect(carLight(-3, code)).toBe(carLight(-3 + SIGNAL_CYCLE * 10, code));
  });
});
