import { describe, expect, it } from "vitest";
import {
  AD,
  addFull,
  applicants,
  Arena,
  createEconomy,
  crewPlan,
  type Crew,
  DIRECT_MAX,
  dismiss,
  hire,
  moveCheck,
  moveCrew,
  nameChoices,
  openCompany,
  partCheck,
  sanitizeEconomy,
  stepDay,
  teamsOf,
} from "../src/shared/economy.ts";
import { callCheck, callInterview, decideInterview, FULL, fullApplicants, fullOffer, pickJobOffices, placeAd, resumeOf, shownLevels, verdictOf } from "../src/shared/staff.ts";
import { setLang } from "../src/shared/i18n.ts";
import { AddressBook, type AddressPoint } from "../src/shared/world/address.ts";

/** 120m 四方の丁目を 30 × 30 並べた町（company.test.ts と同じ） */
function town() {
  const pts: AddressPoint[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) pts.push({ name: `c${i}_${j}`, x: (i - 15) * 120 + 60, z: (j - 15) * 120 + 60 });
  const book = new AddressBook(pts);
  return new Arena(pts, { x0: -1800, z0: -1800, x1: 1800, z1: 1800 }, { x: 0, z: 0 }, (x, z) => book.at(x, z), 42, 40);
}
const arena = town();
const TODAY = 20_000;

function opened() {
  const s = createEconomy(arena, 7, TODAY);
  const taken = new Set(s.companies.filter((c) => c.closed === null).flatMap((c) => c.depots));
  const chome = ["c15_15", "c14_15", "c15_14", "c16_16"].find((n) => !taken.has(n))!;
  const c = openCompany(arena, s, TODAY, chome, nameChoices(s, TODAY)[0], 1_000_000)!;
  return { s, c };
}

/** 正社員（試しの値） */
const lead = (id: string, cmd: number, prep = 0, read = 0): Crew => ({ id, no: 0, role: "full", speed: 1.1, wage: 12_000, since: TODAY, cmd, prep, read });

/** 何日分かの応募から n 人雇う */
function hireN(s: ReturnType<typeof opened>["s"], c: ReturnType<typeof opened>["c"], n: number) {
  for (let d = TODAY; d > TODAY - 30 && (c.crew?.length ?? 0) < n; d--) for (const a of applicants(s, c, d)) if ((c.crew?.length ?? 0) < n) hire(s, c, d, a.id);
}

describe("アルバイトと正社員・組（雇用の草案 2・3 章）", () => {
  it("経営者の直下は 5 人まで。正社員を雇うと、直下のアルバイトが組に入り、また雇える", () => {
    const { s, c } = opened();
    hireN(s, c, 10);
    expect(c.crew).toHaveLength(DIRECT_MAX);
    expect(partCheck(c)).toMatch(/チームに空きが無い/);
    expect(c.crew!.every((m) => m.role === "part" && !m.lead)).toBe(true);
    expect(addFull(c, lead("f1-0", 6))).toBe(true);
    const t = teamsOf(c);
    // 直下のアルバイト 5 人がみな組に入り、直下は正社員 1 人
    expect(t.teams[0].members).toHaveLength(5);
    expect(t.direct.map((m) => m.id)).toEqual(["f1-0"]);
    expect(partCheck(c)).toBeNull();
    hireN(s, c, 20);
    const t2 = teamsOf(c);
    expect(t2.teams[0].members).toHaveLength(6);
    expect(t2.direct).toHaveLength(DIRECT_MAX);
    expect(t2.idle).toHaveLength(0);
    expect(c.crew).toHaveLength(1 + 6 + 4);
  });

  it("組のアルバイトには段取りが掛かる。働いていない人は運ばないが日給は掛かる", () => {
    const { s, c } = opened();
    hireN(s, c, 5);
    const before = crewPlan(c, TODAY).cap;
    addFull(c, lead("f1-0", 5, 0.1));
    const p = crewPlan(c, TODAY);
    const members = p.slots.filter((sl) => sl.crew.role !== "full");
    expect(members).toHaveLength(5);
    expect(members.reduce((a, sl) => a + sl.cap, 0)).toBeCloseTo(before * 1.1, 5);
    // 正社員を辞めさせると、組の 5 人は直下へ戻る（直下の枠 5 人に収まる）
    dismiss(c, "f1-0");
    expect(teamsOf(c).idle).toHaveLength(0);
    // 枠を超えた分は働かない
    addFull(c, lead("f2-0", 5));
    hireN(s, c, 11);
    dismiss(c, "f2-0");
    const q = crewPlan(c, TODAY);
    expect(q.idle.length).toBe(c.crew!.length - DIRECT_MAX);
    expect(q.slots).toHaveLength(DIRECT_MAX);
    expect(q.wages).toBe(c.crew!.reduce((a, m) => a + m.wage, 0));
  });

  it("組の入れ替え: 直下と組の間で移せる（空きがある時だけ）", () => {
    const { s, c } = opened();
    hireN(s, c, 3);
    addFull(c, lead("f1-0", 3));
    const id = c.crew!.find((m) => m.lead === "f1-0")!.id;
    expect(moveCheck(c, id, null)).toBeNull();
    expect(moveCrew(c, id, null)).toBe(true);
    expect(c.crew!.find((m) => m.id === id)!.lead).toBeUndefined();
    expect(moveCrew(c, id, "f1-0")).toBe(true);
    expect(moveCheck(c, "f1-0", null)).toBeTruthy();
  });

  it("前の保存（雇い方の印の無い配達員）は全員アルバイト・直下。枠を超えた分も働き、枠に収まると印が外れる（H8）", () => {
    const { s, c } = opened();
    c.crew = Array.from({ length: 8 }, (_, i) => ({ id: `a${TODAY}-x${i}`, no: i + 1, speed: 1, wage: 7000, since: TODAY - 10 }));
    c.staff = 8;
    const back = sanitizeEconomy(JSON.parse(JSON.stringify(s)))!;
    const c2 = back.companies.find((x) => x.id === c.id)!;
    expect(c2.legacy).toBe(true);
    expect(c2.crew!.every((m) => m.role === "part")).toBe(true);
    expect(crewPlan(c2, TODAY).slots).toHaveLength(8);
    expect(partCheck(c2)).toMatch(/チームに空きが無い/);
    // 読み直しても印は残る（配達員に印が付いた後）
    expect(sanitizeEconomy(JSON.parse(JSON.stringify(back)))!.companies.find((x) => x.id === c.id)!.legacy).toBe(true);
    // 正社員を雇って枠に収まると、次の日の締めで印が外れる
    addFull(c2, lead("f1-0", 5));
    stepDay(arena, back);
    expect(c2.legacy).toBeUndefined();
  });

  it("土地読み 1 段から、あふれた丁目へ組の働く辺りを寄せる。指示があれば指示が勝つ", () => {
    const { s, c } = opened();
    hireN(s, c, 3);
    addFull(c, lead("f1-0", 3, 0, 1));
    // 運べる件数が足りず、あふれる日
    let zone: string | undefined;
    for (let i = 0; i < 3 && !zone; i++) {
      const a = stepDay(arena, s);
      const k = a.ids.indexOf(c.id);
      if (a.lost[k] > 1) zone = c.crew!.find((m) => m.id === "f1-0")!.zone;
    }
    expect(zone).toBeTruthy();
    c.area = c.depots[0];
    stepDay(arena, s);
    expect(c.crew!.find((m) => m.id === "f1-0")!.zone).toBeUndefined();
  });
});

describe("正社員の応募・面接・履歴書（雇用の草案 5・6 章）", () => {
  it("同じ種と id なら同じ人。能力は幅の内", () => {
    for (let i = 0; i < 50; i++) {
      const id = `f${TODAY + i}-0${i % 2 ? "-port" : ""}`;
      const m = fullOffer(7, id)!;
      expect(fullOffer(7, id)).toEqual(m);
      expect(m.speed).toBeGreaterThanOrEqual(FULL.speedMin);
      expect(m.speed).toBeLessThanOrEqual(FULL.speedMin + FULL.speedSpan);
      expect(m.cmd).toBeGreaterThanOrEqual(FULL.cmdMin);
      expect(m.cmd).toBeLessThanOrEqual(FULL.cmdMin + FULL.cmdSpan);
      expect(m.read).toBeGreaterThanOrEqual(0);
      expect(m.read).toBeLessThanOrEqual(3);
      expect(m.wage).toBeGreaterThanOrEqual(FULL.wageMin);
      expect(m.wage).toBeLessThanOrEqual(FULL.wageMin + FULL.wageSpan);
      const r = resumeOf(7, id)!;
      expect(r.jobs.length).toBeGreaterThan(0);
      expect(r.line.length).toBeGreaterThan(0);
    }
  });

  it("履歴書の文は差し込みが残らず、日本語と英語で同じ文を選ぶ（Dot の素材 2026-12-06）", () => {
    const pick = (id: string) => {
      const r = resumeOf(7, id)!;
      return [r.strengths[0], r.roads, r.line, ...r.jobs];
    };
    const lines = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const id = `f${TODAY + i}-${i % 3}${i % 2 ? "-port" : ""}`;
      setLang("ja");
      const ja = pick(id);
      setLang("en");
      const en = pick(id);
      setLang("ja");
      for (const t of [...ja, ...en]) expect(t).not.toMatch(/[{}]/);
      expect(en.length).toBe(ja.length);
      // 英語は日本語を含まない（地区名も英語）
      for (const t of en) expect(t).not.toMatch(/[ぁ-んァ-ヶ一-龠]/);
      lines.add(ja[2]);
    }
    // 同じ一言ばかりにならない
    expect(lines.size).toBeGreaterThan(8);
  });

  it("求人の無い時は 3〜4 日に 1 人ほど、正社員の求人を出すと 1 日 1〜2 人で、能力も上がる", () => {
    const { s, c } = opened();
    let none = 0;
    let quiet = 0;
    for (let d = TODAY; d < TODAY + 300; d += FULL.show) {
      const l = fullApplicants(s, c, d);
      none += l.length;
      for (const m of l) quiet += (m.cmd! - FULL.cmdMin) / FULL.cmdSpan;
    }
    // 300 日で 100 日分×3 日の窓 → 1 日 0.3 人ほど
    expect(none / 300).toBeGreaterThan(0.2);
    expect(none / 300).toBeLessThan(0.45);
    c.ads = [{ kind: "full", office: "jobs:1", area: "center", from: TODAY, until: TODAY + 400 }];
    let ad = 0;
    let good = 0;
    for (let d = TODAY + 3; d < TODAY + 303; d += FULL.show) {
      const l = fullApplicants(s, c, d);
      ad += l.length;
      for (const m of l) good += (m.cmd! - FULL.cmdMin) / FULL.cmdSpan;
    }
    expect(ad / 300).toBeGreaterThan(1.2);
    expect(good / ad).toBeGreaterThan(quiet / none);
  });

  it("面接に呼ぶと面接待ち（3 人まで）。採用で組を作り、不採用で消える。期限が過ぎるとほかの会社に決める", () => {
    const { s, c } = opened();
    c.ads = [{ kind: "full", office: "jobs:1", area: "center", from: TODAY - 5, until: TODAY + 30 }];
    const list = fullApplicants(s, c, TODAY);
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (const m of list.slice(0, 3)) expect(callInterview(s, c, TODAY, m.id)).toBe(true);
    const more = fullApplicants(s, c, TODAY)[0];
    if (more) expect(callCheck(c, more.id)).toMatch(/3 人まで/);
    const [a, b, x] = c.interviews!.map((iv) => iv.id);
    const r = decideInterview(s, c, TODAY, a, true);
    expect(r.ok).toBe(true);
    expect(r.crew?.role).toBe("full");
    expect(r.verdict).toBe(verdictOf(s.seed, a));
    expect(decideInterview(s, c, TODAY, b, false).ok).toBe(true);
    expect(c.crew!.some((m) => m.id === b)).toBe(false);
    expect(fullApplicants(s, c, TODAY).some((m) => m.id === a || m.id === b)).toBe(false);
    // 期限切れ
    const until = c.interviews!.find((iv) => iv.id === x)!.until;
    while (s.day <= until) stepDay(arena, s);
    expect(c.interviews!.some((iv) => iv.id === x)).toBe(false);
    expect(s.news!.some((n) => n.text.includes("ほかの会社に決めた"))).toBe(true);
  });

  it("履歴書の段は、多くの人で本当の段から ±1 の内。盛る人がいて、採用すると「履歴書より下」と分かる", () => {
    const N = 400;
    const count = { above: 0, match: 0, below: 0 };
    let far = 0;
    for (let i = 0; i < N; i++) {
      const id = `f${TODAY + i}-1`;
      const m = fullOffer(7, id)!;
      const sh = shownLevels(7, id)!;
      if (sh[3] - m.read! >= 2) far++;
      count[verdictOf(7, id)]++;
    }
    expect(far).toBeGreaterThan(0);
    expect(count.match).toBeGreaterThan(count.below);
    expect(count.below / N).toBeGreaterThan(0.1);
    expect(count.below / N).toBeLessThan(0.4);
    expect(count.above).toBeGreaterThan(0);
  });
});

describe("職業安定所と求人（雇用の草案 4 章）", () => {
  it("アルバイトの求人で応募が 4 人に増え、速さの幅の下が上がる", () => {
    const { s, c } = opened();
    expect(applicants(s, c, TODAY + 1)).toHaveLength(3);
    expect(placeAd(c, TODAY, "part", "jobs:9", "port", true)).toBe(true);
    const l = applicants(s, c, TODAY + 1);
    expect(l).toHaveLength(AD.partCount);
    for (const m of l) {
      expect(m.speed).toBeGreaterThanOrEqual(AD.partSpeedMin);
      expect(m.home).toBe("port");
      // 自分の営業所のある地区の求人で来た人は、土地勘 +10%（勤めて 2 週の扱い）
      expect(m.since).toBe(TODAY + 1 - 14);
    }
    // 出し直すと効く日を延ばす
    const until = c.ads![0].until;
    placeAd(c, TODAY + 2, "part", "jobs:3", "center", false);
    expect(c.ads).toHaveLength(1);
    expect(c.ads![0].until).toBe(until + AD.days);
    expect(c.ads![0].area).toBe("center");
  });

  it("安定所は 10 か所で、どの地区にも 1 か所以上、中心に 3 か所", () => {
    const areas = ["center", "arcade", "port", "hill", "forest", "cape"];
    const cands = Array.from({ length: 300 }, (_, i) => ({ seed: 1000 + i * 7, area: areas[i % 6] }));
    const pick = pickJobOffices(cands, 7);
    expect(pick.size).toBe(10);
    const by = (a: string) => cands.filter((c) => c.area === a && pick.has(c.seed)).length;
    for (const a of areas) expect(by(a)).toBeGreaterThanOrEqual(1);
    expect(by("center")).toBeGreaterThanOrEqual(3);
    expect(pickJobOffices([...cands].reverse(), 7)).toEqual(pick);
  });
});
