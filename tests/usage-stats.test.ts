// 利用状況のまとめ（scripts/usage/summary.ts。npm run stats）
import { describe, expect, it } from "vitest";
import { type AccountRow, type DeviceRow, formatUsage, spread, summarizeDevices, summarizeUsage } from "../scripts/usage/summary.ts";

const NOW = Date.parse("2026-12-06T06:00:00Z"); // 日本時間 15:00
const H = 3_600_000;
const D = 24 * H;
const row = (o: Partial<AccountRow>): AccountRow => ({
  created: NOW - 40 * D,
  status: "active",
  saved: null,
  seen: null,
  island: 0,
  generated: 0,
  hokkaido: 0,
  stage: null,
  delivered: null,
  onTime: null,
  money: null,
  odometer: null,
  areas: null,
  company: 0,
  ownCar: 0,
  ...o,
});

describe("利用状況のまとめ", () => {
  const accounts = [
    row({ created: NOW - 2 * H, saved: NOW - H, island: 1, stage: 0, delivered: 0, onTime: 0, money: 1000, odometer: 500, areas: 1 }),
    row({ created: NOW - 3 * D, saved: NOW - 2 * D, seen: NOW - 10 * H, island: 1, stage: 6, delivered: 137, onTime: 120, money: 250_000, odometer: 84_000, areas: 5, company: 1, ownCar: 1 }),
    row({ created: NOW - 20 * D, saved: NOW - 25 * D, island: 1, delivered: 12, onTime: 8, money: 3000, odometer: 9000, areas: 2 }),
    row({ saved: NOW - 50 * D, generated: 1, hokkaido: 1 }),
    row({ status: "deleted" }),
  ];
  const s = summarizeUsage({ now: NOW, accounts, tracks: [NOW - H, NOW - 8 * D], support: [NOW - 2 * D] }, 7);

  it("アカウントの数・新しい登録・日ごとの登録（日本時間）", () => {
    expect(s.accounts).toMatchObject({ total: 5, inactive: 1, created: { day: 1, week: 2, month: 3 } });
    expect(s.accounts.byDay).toHaveLength(7);
    expect(s.accounts.byDay.at(-1)).toEqual({ date: "12-06", count: 1 });
    expect(s.accounts.byDay.at(-4)).toEqual({ date: "12-03", count: 1 });
  });

  it("遊んだ人は、セーブを送った時刻とログイン中の端末が来た時刻の新しい方で数える", () => {
    expect(s.active).toEqual({ day: 2, week: 2, month: 3 });
    expect(s.saves).toMatchObject({ total: 4, island: 3, generated: 1, hokkaido: 1, synced: { day: 1, week: 2, month: 3 } });
  });

  it("島の段・届けた件数の分布・期限内の割合", () => {
    expect(s.island.stages.map((x) => [x.stage, x.count])).toEqual([
      [null, 1],
      [0, 1],
      [6, 1],
    ]);
    expect(s.island.stages[2].label).toBe("開業");
    expect(s.island.delivered).toMatchObject({ n: 3, median: 12, max: 137, sum: 149 });
    expect(s.island.deliveredBins.map((b) => b.count)).toEqual([1, 0, 1, 1, 0, 0]);
    expect(s.island.onTimeRate).toBeCloseTo(128 / 149);
    expect(s.island.km).toMatchObject({ median: 9, max: 84 });
    expect(s.island).toMatchObject({ company: 1, ownCar: 1 });
  });

  it("影と問い合わせ", () => {
    expect(s.riders).toEqual({ day: 1, week: 1, month: 2 });
    expect(s.support).toEqual({ day: 0, week: 1, month: 1, total: 1 });
  });

  it("文にする（誰もいなくても崩れない）", () => {
    expect(formatUsage(s)).toContain("6 開業: 1");
    const empty = formatUsage(summarizeUsage({ now: NOW, accounts: [], tracks: [], support: [] }));
    expect(empty).toContain("総数 0");
    expect(empty).toContain("島の進み具合（0 人）");
  });

  it("中央値は偶数の時に真ん中の 2 つの平均", () => {
    expect(spread([4, 1, 3, 2])).toMatchObject({ median: 2.5, mean: 2.5, max: 4, sum: 10 });
    expect(spread([])).toMatchObject({ n: 0, median: 0 });
  });
});

describe("遊んだ端末のまとめ（ゲストも）", () => {
  const T = 20_000; // 今日（日本時間の日の通し番号）
  const r = (day: number, k: number, first: number, o: Partial<DeviceRow> = {}): DeviceRow => ({ day, k, first, platform: "web", account: 0, stage: null, delivered: null, ...o });
  const rows: DeviceRow[] = [
    // 1: 10 日前から毎日ではなく、次の日と 5 日後に来た iPhone のゲスト
    r(T - 10, 1, T - 10, { platform: "ios", stage: 0, delivered: 0 }),
    r(T - 9, 1, T - 10, { platform: "ios", stage: 1, delivered: 4 }),
    r(T - 5, 1, T - 10, { platform: "ios", stage: 2, delivered: 9 }),
    // 2: 8 日前に 1 度だけ来たウェブのゲスト
    r(T - 8, 2, T - 8, { stage: 0, delivered: 1 }),
    // 3: 今日来たログインの端末（段はまだ分からない）
    r(T, 3, T - 40, { account: 1 }),
    // 4: 今日はじめて来た
    r(T, 4, T, { stage: 0, delivered: 0 }),
  ];
  const d = summarizeDevices(rows, T, 7);

  it("今日・7 日・30 日の数と内訳", () => {
    expect(d.active).toEqual({ today: 2, week: 3, month: 4 });
    expect(d.month).toEqual({ ios: 1, web: 3, guest: 3, account: 1 });
  });

  it("日ごとの遊んだ・はじめての数", () => {
    expect(d.byDay).toHaveLength(7);
    expect(d.byDay.at(-1)).toMatchObject({ active: 2, new: 1 });
    expect(d.byDay.at(-6)).toMatchObject({ active: 1, new: 0 });
  });

  it("また来た割合は、日が過ぎて分かる端末だけで数える", () => {
    // 次の日: 1（来た）・2（来ない）。4 は今日はじめてなので数えない。3 は 30 日より前に来はじめた
    expect(d.nextDay).toEqual({ rate: 0.5, n: 2 });
    // 7 日のうち: 1（来た）・2（8 日前。7 日目は昨日で過ぎた。来ない）
    expect(d.week).toEqual({ rate: 0.5, n: 2 });
  });

  it("段は端末ごとに分かっている最新の行で数える", () => {
    expect(d.stages.map((x) => [x.stage, x.count])).toEqual([
      [null, 1],
      [0, 2],
      [2, 1],
    ]);
    expect(d.delivered).toMatchObject({ n: 3, max: 9 });
  });

  it("表がまだ無い時の文", () => {
    const s = summarizeUsage({ now: NOW, accounts: [], tracks: [], support: [], devices: null });
    expect(formatUsage(s)).toContain("まだ記録の表が無い");
    const t = formatUsage(summarizeUsage({ now: NOW, accounts: [], tracks: [], support: [], devices: [] }));
    expect(t).toContain("今日 0 ／ 7 日 0 ／ 30 日 0");
  });
});
