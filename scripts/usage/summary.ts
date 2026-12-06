// 利用状況のまとめ（npm run stats。scripts/usage-stats.ts が D1 から読んだ行を渡す）。
// 行にはアカウントの ID・ログイン ID・セーブの中身を入れない（数と時刻だけ）。DOM・ブラウザに依存しない純粋な関数（tests/usage-stats.test.ts）。

/** アカウント 1 つ分（users と saves・sessions を合わせた行。世界は島だけを細かく見る） */
export interface AccountRow {
  /** 登録した時刻 (ms) */
  created: number;
  status: string;
  /** セーブを最後に受けた時刻 (ms)。セーブが無ければ null */
  saved: number | null;
  /** ログイン中の端末が最後に来た時刻 (ms。1 日に 1 回だけ進む)。無ければ null */
  seen: number | null;
  /** セーブに世界があるか（1 / 0） */
  island: number;
  generated: number;
  hokkaido: number;
  /** 島の保存の中身（無ければ null） */
  stage: number | null;
  delivered: number | null;
  onTime: number | null;
  money: number | null;
  /** 走った距離 (m) */
  odometer: number | null;
  /** 開いた地区の数 */
  areas: number | null;
  /** 業者に所属している（1 / 0） */
  company: number;
  /** 中古の軽自動車を持っている（1 / 0） */
  ownCar: number;
}

export interface UsageInput {
  now: number;
  accounts: AccountRow[];
  /** 影の記録を最後に送った時刻 (ms) */
  tracks: number[];
  /** 問い合わせを受けた時刻 (ms) */
  support: number[];
  /** 遊んだ端末の 1 日 1 行（device_days。表がまだ無ければ null） */
  devices?: DeviceRow[] | null;
}

/** 遊んだ端末の 1 日 1 行（src/shared/visit.ts）。端末の ID の代わりに、SQL の中で振った通し番号 */
export interface DeviceRow {
  /** 日本時間の日の通し番号 */
  day: number;
  /** 端末の通し番号（この読み出しの中だけで同じ端末を指す） */
  k: number;
  /** その端末がはじめて来た日 */
  first: number;
  platform: string;
  account: number;
  stage: number | null;
  delivered: number | null;
}

/** 遊んだ端末の数（今日・7 日・30 日。日本時間の日で数える） */
export interface DeviceRecent {
  today: number;
  week: number;
  month: number;
}

export interface DeviceSummary {
  active: DeviceRecent;
  /** 30 日の内訳（ログインは 30 日のうちに 1 度でもログインしていた端末） */
  month: { ios: number; web: number; guest: number; account: number };
  /** 日ごとの遊んだ端末と、はじめて来た端末（古い順） */
  byDay: { date: string; active: number; new: number }[];
  /** はじめて来た次の日にも来た割合（30 日のうちに来はじめた端末で。n は数えた台数） */
  nextDay: { rate: number | null; n: number };
  /** はじめて来た日から 7 日のうちにまた来た割合 */
  week: { rate: number | null; n: number };
  /** 30 日に遊んだ端末の、分かっている最新の島の段と届けた件数 */
  stages: { stage: number | null; label: string; count: number }[];
  delivered: Spread;
}

const H = 3_600_000;
const DAY = 24 * H;
const JST = 9 * H;

/** 段の名前（src/shared/unlock.ts の STAGE） */
export const STAGE_LABEL: Record<number, string> = {
  0: "配達だけ",
  1: "困りごと",
  2: "配達圏を広げる",
  3: "商圏",
  4: "所属を選ぶ",
  5: "成り上がる",
  6: "開業",
  7: "業態を選ぶ",
};

/** 届けた件数の分け方（下限） */
export const DELIVERED_BINS = [0, 1, 10, 50, 200, 1000] as const;

export interface Spread {
  n: number;
  median: number;
  mean: number;
  max: number;
  sum: number;
}

export function spread(values: number[]): Spread {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const n = v.length;
  if (!n) return { n: 0, median: 0, mean: 0, max: 0, sum: 0 };
  const sum = v.reduce((a, b) => a + b, 0);
  const median = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
  return { n, median, mean: sum / n, max: v[n - 1], sum };
}

/** 直近の数（24 時間・7 日・30 日） */
export interface Recent {
  day: number;
  week: number;
  month: number;
}

const recent = (times: (number | null)[], now: number): Recent => {
  const t = times.filter((x): x is number => typeof x === "number" && x > 0);
  return { day: t.filter((x) => x > now - DAY).length, week: t.filter((x) => x > now - 7 * DAY).length, month: t.filter((x) => x > now - 30 * DAY).length };
};

/** 日本時間の日付（MM-DD） */
export const jstDate = (t: number) => new Date(t + JST).toISOString().slice(5, 10);
const jstDay = (t: number) => Math.floor((t + JST) / DAY);

export interface UsageSummary {
  now: number;
  accounts: {
    total: number;
    /** 止めたアカウント（status が active でない） */
    inactive: number;
    created: Recent;
    /** 直近の日ごとの登録（日本時間。古い順） */
    byDay: { date: string; count: number }[];
  };
  /** 遊んだアカウント（セーブを送った時刻か、ログイン中の端末が来た時刻の新しい方） */
  active: Recent;
  saves: { total: number; island: number; generated: number; hokkaido: number; synced: Recent };
  island: {
    players: number;
    /** 段ごとの人数（段の記録が無い前の版の保存は null） */
    stages: { stage: number | null; label: string; count: number }[];
    delivered: Spread;
    /** 届けた件数の分布（下限と人数） */
    deliveredBins: { from: number; to: number | null; count: number }[];
    /** 期限内の割合（全員の合計で） */
    onTimeRate: number | null;
    money: Spread;
    /** 走った距離 (km) */
    km: Spread;
    areas: Spread;
    company: number;
    ownCar: number;
  };
  riders: Recent;
  support: Recent & { total: number };
  /** 遊んだ端末（ゲストも）。表がまだ無ければ null */
  devices: DeviceSummary | null;
}

const stageLabel = (stage: number | null) => (stage === null ? "段が分からない" : (STAGE_LABEL[stage] ?? `段 ${stage}`));

/** 遊んだ端末のまとめ。today は日本時間の日の通し番号 */
export function summarizeDevices(rows: DeviceRow[], today: number, days = 14): DeviceSummary {
  const within = (from: number) => new Set(rows.filter((r) => r.day > today - from && r.day <= today).map((r) => r.k));
  const monthRows = rows.filter((r) => r.day > today - 30 && r.day <= today);
  const month = new Set(monthRows.map((r) => r.k));
  const acct = new Set(monthRows.filter((r) => r.account).map((r) => r.k));
  const ios = new Set(monthRows.filter((r) => r.platform === "ios").map((r) => r.k));

  const byDay = Array.from({ length: days }, (_, j) => {
    const d = today - (days - 1 - j);
    const on = rows.filter((r) => r.day === d);
    return { date: jstDate(d * DAY - JST + 1), active: new Set(on.map((r) => r.k)).size, new: new Set(on.filter((r) => r.first === d).map((r) => r.k)).size };
  });

  // 来はじめた日ごとに、その後に来たか
  const seen = new Map<number, Set<number>>();
  const firstOf = new Map<number, number>();
  for (const r of rows) {
    firstOf.set(r.k, r.first);
    let s = seen.get(r.k);
    if (!s) seen.set(r.k, (s = new Set()));
    s.add(r.day);
  }
  const back = (after: number) => {
    // after 日のうちに来たかが分かる（その日が過ぎた）端末だけを数える
    const cohort = [...firstOf.entries()].filter(([, f]) => f > today - 30 && f + after < today);
    const hit = cohort.filter(([k, f]) => [...(seen.get(k) ?? [])].some((d) => d > f && d <= f + after)).length;
    return { rate: cohort.length ? hit / cohort.length : null, n: cohort.length };
  };

  // 30 日に遊んだ端末の、段の分かっている最新の行
  const latest = new Map<number, DeviceRow>();
  for (const r of monthRows) {
    const cur = latest.get(r.k);
    const known = r.stage !== null;
    if (!cur || (known && (cur.stage === null || r.day > cur.day))) latest.set(r.k, r);
  }
  const counts = new Map<number | null, number>();
  for (const r of latest.values()) counts.set(r.stage, (counts.get(r.stage) ?? 0) + 1);
  const stages = [...counts.entries()].sort((x, y) => (x[0] ?? -1) - (y[0] ?? -1)).map(([stage, count]) => ({ stage, label: stageLabel(stage), count }));

  return {
    active: { today: within(1).size, week: within(7).size, month: month.size },
    month: { ios: ios.size, web: month.size - ios.size, guest: month.size - acct.size, account: acct.size },
    byDay,
    nextDay: back(1),
    week: back(7),
    stages,
    delivered: spread([...latest.values()].filter((r) => r.delivered !== null).map((r) => r.delivered as number)),
  };
}

export function summarizeUsage(i: UsageInput, days = 14): UsageSummary {
  const { now, accounts: a } = i;
  const today = jstDay(now);
  const byDay = Array.from({ length: days }, (_, k) => {
    const d = today - (days - 1 - k);
    return { date: jstDate(d * DAY - JST + 1), count: a.filter((r) => jstDay(r.created) === d).length };
  });
  const lastActive = a.map((r) => Math.max(r.saved ?? 0, r.seen ?? 0) || null);

  const isl = a.filter((r) => r.island);
  const stageCounts = new Map<number | null, number>();
  for (const r of isl) {
    const s = typeof r.stage === "number" ? r.stage : null;
    stageCounts.set(s, (stageCounts.get(s) ?? 0) + 1);
  }
  const stages = [...stageCounts.entries()]
    .sort((x, y) => (x[0] ?? -1) - (y[0] ?? -1))
    .map(([stage, count]) => ({ stage, label: stage === null ? "段の記録なし（前の版の保存）" : (STAGE_LABEL[stage] ?? `段 ${stage}`), count }));
  const delivered = isl.map((r) => r.delivered ?? 0);
  const deliveredBins = DELIVERED_BINS.map((from, k) => {
    const next = DELIVERED_BINS[k + 1];
    const to = next === undefined ? null : next - 1;
    return { from, to, count: delivered.filter((d) => d >= from && (to === null || d <= to)).length };
  });
  const dSum = delivered.reduce((x, y) => x + y, 0);
  const onSum = isl.reduce((x, r) => x + (r.onTime ?? 0), 0);

  return {
    now,
    accounts: { total: a.length, inactive: a.filter((r) => r.status !== "active").length, created: recent(a.map((r) => r.created), now), byDay },
    active: recent(lastActive, now),
    saves: {
      total: a.filter((r) => r.saved !== null).length,
      island: isl.length,
      generated: a.filter((r) => r.generated).length,
      hokkaido: a.filter((r) => r.hokkaido).length,
      synced: recent(a.map((r) => r.saved), now),
    },
    island: {
      players: isl.length,
      stages,
      delivered: spread(delivered),
      deliveredBins,
      onTimeRate: dSum > 0 ? onSum / dSum : null,
      money: spread(isl.map((r) => r.money ?? 0)),
      km: spread(isl.map((r) => (r.odometer ?? 0) / 1000)),
      areas: spread(isl.map((r) => r.areas ?? 0)),
      company: isl.filter((r) => r.company).length,
      ownCar: isl.filter((r) => r.ownCar).length,
    },
    riders: recent(i.tracks, now),
    support: { ...recent(i.support, now), total: i.support.length },
    devices: i.devices ? summarizeDevices(i.devices, today, days) : null,
  };
}

const n0 = (v: number) => Math.round(v).toLocaleString("ja-JP");
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString("ja-JP");
const rec = (r: Recent) => `24 時間 ${r.day} ／ 7 日 ${r.week} ／ 30 日 ${r.month}`;
const sp = (s: Spread, f: (v: number) => string, unit: string) => `中央 ${f(s.median)}${unit} ／ 平均 ${f(s.mean)}${unit} ／ 最大 ${f(s.max)}${unit}`;

/** 端末に出す文 */
export function formatUsage(s: UsageSummary): string {
  const at = new Date(s.now + JST).toISOString().replace("T", " ").slice(0, 16);
  const L: string[] = [];
  L.push(`利用状況（${at} 日本時間）`, "");
  const d = s.devices;
  L.push("■ 遊んだ端末（ゲストも。起動の時に 1 日 1 回の記録）");
  if (!d) L.push("  まだ記録の表が無い（npm run db:migrate と、記録を送る版のデプロイの後に出る）");
  else {
    const pct = (r: { rate: number | null; n: number }) => (r.rate === null ? "-" : `${n1(r.rate * 100)}%（${r.n} 台のうち）`);
    L.push(`  今日 ${d.active.today} ／ 7 日 ${d.active.week} ／ 30 日 ${d.active.month}`);
    L.push(`  30 日の内訳: アプリ ${d.month.ios} ／ ウェブ ${d.month.web} ／ ゲスト ${d.month.guest} ／ ログイン ${d.month.account}`);
    L.push(`  日ごと（遊んだ／はじめて）: ${d.byDay.map((x) => `${x.date} ${x.active}/${x.new}`).join("  ")}`);
    L.push(`  また来た: 次の日 ${pct(d.nextDay)} ／ 7 日のうち ${pct(d.week)}`);
    if (d.stages.length) {
      L.push("  島の段（30 日に遊んだ端末の、分かっている最新）:");
      for (const st of d.stages) L.push(`    ${st.stage === null ? "-" : st.stage} ${st.label}: ${st.count}`);
      if (d.delivered.n) L.push(`  届けた件数: ${sp(d.delivered, n0, " 件")}`);
    }
  }
  L.push("");
  L.push("■ アカウント（ここから下はログインしたアカウントだけ）");
  L.push(`  総数 ${s.accounts.total}${s.accounts.inactive ? `（止めた ${s.accounts.inactive}）` : ""}`);
  L.push(`  新しく登録: ${rec(s.accounts.created)}`);
  L.push(`  日ごとの登録: ${s.accounts.byDay.map((d) => `${d.date} ${d.count}`).join("  ")}`);
  L.push(`  遊んだ: ${rec(s.active)}`);
  L.push("");
  L.push("■ セーブ");
  L.push(`  有る ${s.saves.total}（島 ${s.saves.island} ／ 生成の世界 ${s.saves.generated} ／ 北海道 ${s.saves.hokkaido}）`);
  L.push(`  送ってきた: ${rec(s.saves.synced)}`);
  L.push("");
  const i = s.island;
  L.push(`■ 島の進み具合（${i.players} 人）`);
  if (i.players) {
    L.push("  段:");
    for (const st of i.stages) L.push(`    ${st.stage === null ? "-" : st.stage} ${st.label}: ${st.count}`);
    L.push(`  届けた件数: ${sp(i.delivered, n0, " 件")} ／ 合計 ${n0(i.delivered.sum)} 件`);
    L.push(`    ${i.deliveredBins.map((b) => `${b.from}${b.to === null ? "+" : b.to === b.from ? "" : `〜${b.to}`}: ${b.count}`).join("  ")}`);
    L.push(`  期限内: ${i.onTimeRate === null ? "-" : `${n1(i.onTimeRate * 100)}%`}`);
    L.push(`  所持金: ${sp(i.money, n0, " 円")}`);
    L.push(`  走った距離: ${sp(i.km, n1, " km")} ／ 合計 ${n1(i.km.sum)} km`);
    L.push(`  開いた地区: ${sp(i.areas, n1, "")}`);
    L.push(`  業者（出前アプリ）に所属 ${i.company} ／ 中古の軽自動車 ${i.ownCar}`);
  }
  L.push("");
  L.push("■ そのほか");
  L.push(`  影を送った: ${rec(s.riders)}`);
  L.push(`  問い合わせ: ${rec(s.support)}（全部で ${s.support.total}。中身は npm run support:list）`);
  return L.join("\n");
}
