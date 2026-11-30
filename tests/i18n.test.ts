import { afterEach, describe, expect, it } from "vitest";
import { detectLang, L, nm, setLang, tr, yen } from "../src/shared/i18n.ts";
import { UI_EN } from "../src/shared/i18n-en.ts";
import { PACE_LABELS } from "../src/shared/stamina.ts";
import { WEATHER_LABELS } from "../src/shared/world/weather.ts";

const JA = /[぀-ヿ㐀-鿿]/;

describe("画面の言葉（英語の名前の草案 7 章）", () => {
  afterEach(() => setLang("ja"));

  it("端末の言語から選ぶ: 日本語なら日本語、ほかは英語", () => {
    expect(detectLang(["ja-JP", "en-US"])).toBe("ja");
    expect(detectLang(["en-GB"])).toBe("en");
    expect(detectLang(["fr-FR", "ja"])).toBe("ja");
    expect(detectLang(["de-DE"])).toBe("en");
    expect(detectLang([])).toBe("ja");
  });

  it("日本語の時は何も変えない", () => {
    expect(tr("設定")).toBe("設定");
    expect(L("所持金", "Money")).toBe("所持金");
    expect(nm("はまなす便")).toBe("はまなす便");
    expect(yen(1200)).toBe("1,200 円");
  });

  it("英語の時は表を引き、無い物は日本語のまま", () => {
    setLang("en");
    expect(tr("設定")).toBe("Settings");
    expect(tr("はまなす便")).toBe("Beach Rose Courier");
    expect(tr("南1条東1丁目")).toBe("S1 E1");
    expect(tr("表に無い文言")).toBe("表に無い文言");
    expect(L("所持金", "Money")).toBe("Money");
    expect(yen(1200)).toBe("¥1,200");
  });

  it("英語の表に日本語が混ざらない。ペースと天候の名前がそろっている", () => {
    expect(Object.values(UI_EN).filter((v) => JA.test(v))).toEqual([]);
    for (const p of PACE_LABELS) expect(UI_EN[p], p).toBeTruthy();
    for (const w of Object.values(WEATHER_LABELS)) expect(UI_EN[w], w).toBeTruthy();
  });
});

describe("画面ごとの英語の表", () => {
  it("同じ日本語に違う英語が付いていない（後から読む表が黙って上書きしないように）", async () => {
    const parts = [
      (await import("../src/shared/i18n-en/delivery.ts")).EN_DELIVERY,
      (await import("../src/shared/i18n-en/business.ts")).EN_BUSINESS,
      (await import("../src/shared/i18n-en/people.ts")).EN_PEOPLE,
      (await import("../src/shared/i18n-en/cycling.ts")).EN_CYCLING,
    ];
    // 表どうし・共通の表（UI_EN が最後に読む）と食い違う訳が無い。同じ訳が二つにあるのは構わない
    const clash = parts.flatMap((p) => Object.entries(p).filter(([k, v]) => UI_EN[k] !== v).map(([k, v]) => `${k}: ${v} / ${UI_EN[k]}`));
    expect(clash).toEqual([]);
    const JA2 = /[\u3040-\u30ff\u3400-\u9fff]/;
    for (const p of parts) expect(Object.values(p).filter((v) => JA2.test(v))).toEqual([]);
  });
});
