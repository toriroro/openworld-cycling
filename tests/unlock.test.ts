import { describe, expect, it } from "vitest";
import { featuresAt, nextStage, STAGE, stageFromLegacy, type UnlockInput } from "../src/shared/unlock.ts";

const base: UnlockInput = { delivered: 0, areasOpen: 1, energy: 1, care: 1, joinAnswered: false, owns: false, mid: false };

describe("段で開く仕組み", () => {
  it("はじめは配達だけ。頼み事・店・順位・経営は出さない", () => {
    expect(nextStage(0, base)).toBe(STAGE.deliver);
    const f = featuresAt(STAGE.deliver);
    expect(Object.values(f).every((v) => !v)).toBe(true);
  });

  it("件数・地区・問いかけの答えで順に進む", () => {
    expect(nextStage(0, { ...base, delivered: 3 })).toBe(STAGE.trouble);
    expect(nextStage(0, { ...base, delivered: 6 })).toBe(STAGE.areas);
    // 地区が 3 つ開くまで商圏は出ない
    expect(nextStage(0, { ...base, delivered: 20 })).toBe(STAGE.areas);
    expect(nextStage(0, { ...base, delivered: 8, areasOpen: 3 })).toBe(STAGE.turf);
    expect(nextStage(0, { ...base, delivered: 15, areasOpen: 3 })).toBe(STAGE.join);
    expect(nextStage(0, { ...base, delivered: 15, areasOpen: 3, joinAnswered: true })).toBe(STAGE.rise);
    expect(nextStage(0, { ...base, owns: true })).toBe(STAGE.open);
    expect(nextStage(0, { ...base, owns: true, mid: true })).toBe(STAGE.lines);
  });

  it("困りごと（体力・自転車の傷み）が先に起きたら、件数を待たずに店を開く", () => {
    expect(nextStage(0, { ...base, energy: 0.3 })).toBe(STAGE.trouble);
    expect(nextStage(0, { ...base, care: 0.4 })).toBe(STAGE.trouble);
  });

  it("段は下がらない", () => {
    expect(nextStage(STAGE.rise, base)).toBe(STAGE.rise);
  });

  it("段の無かった保存は、今の状態から決め、遊び込んだ人には問わない", () => {
    expect(stageFromLegacy({ ...base, delivered: 0 })).toBe(STAGE.deliver);
    expect(stageFromLegacy({ ...base, delivered: 40, areasOpen: 6 })).toBe(STAGE.rise);
    expect(stageFromLegacy({ ...base, delivered: 40, areasOpen: 6, owns: true })).toBe(STAGE.open);
  });

  it("段ごとの出し分け", () => {
    expect(featuresAt(STAGE.trouble)).toMatchObject({ requests: true, shops: true, areas: false });
    expect(featuresAt(STAGE.turf)).toMatchObject({ areas: true, turf: true, join: false });
    expect(featuresAt(STAGE.rise)).toMatchObject({ join: true, company: true, lines: false });
    expect(featuresAt(STAGE.lines).lines).toBe(true);
  });
});
