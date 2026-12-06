// 正社員の応募・履歴書・面接と、職業安定所の求人（雇用の草案 docs/history/specs/2026-12-06-staff-hiring-draft.md。2026-12-06 のユーザーの指定）。
// 正社員の能力（配達の力・統率・段取り・土地読み）は、種と応募の id から決める（同じ人はいつも同じ値）。採用するまでは数字で出さず、履歴書の中身に表す。
// 組・直下の枠・割り振りへの効きは economy.ts（teamsOf・crewPlan・pickZones）。
// DOM・Three.js に依存しない。分岐に関わる計算は加減乗除と floor・min・max だけ（モック 4.2）。

import { AD, addFull, adOn, type Company, type Crew, type EconomyState, fullCheck, type JobAd } from "./economy.ts";
import { ISLAND_AREAS } from "./areas.ts";
import { crewName } from "./crew-looks.ts";
import { L, lang, nm, tr } from "./i18n.ts";
import { hashUnit } from "./world/hash.ts";

/**
 * 正社員の値【初期値案】（雇用の草案 2・3・5 章）:
 * - show: 応募の見える日数。wait: 面接待ちの日数（過ぎるとほかの会社に決める）。waitMax: 面接待ちの人数
 * - 日給 wageMin〜+wageSpan、速さ speedMin〜+speedSpan、統率 cmdMin〜+cmdSpan 人、段取り 0〜prepMax、土地読み 0〜3 段
 * - noAd: 求人の無い日に 1 人来る割合（世界の 3〜4 日に 1 人）。noAdTop: その時の能力の幅の上（下寄り）
 * - adLow: 正社員の求人の効いている時の能力の幅の下。adTwo: 求人の日に 2 人来る割合
 * - puff: 履歴書を盛る人の割合（6 章）
 */
export const FULL = {
  show: 3,
  wait: 3,
  waitMax: 3,
  wageMin: 9_500,
  wageSpan: 4_000,
  speedMin: 1.0,
  speedSpan: 0.35,
  cmdMin: 3,
  cmdSpan: 12,
  prepMax: 0.15,
  noAd: 0.3,
  noAdTop: 0.75,
  adLow: 0.35,
  adTwo: 0.5,
  puff: 0.2,
} as const;

/** 能力の 4 つ（並びは履歴書の欄の並び） */
export const SKILLS = ["speed", "cmd", "prep", "read"] as const;
export type Skill = (typeof SKILLS)[number];
export const SKILL_LABELS: Record<Skill, string> = { speed: "配達の力", cmd: "受け持ち", prep: "段取り", read: "土地読み" };

/** 正社員の応募の id: f<日>-<番号>（求人の無い日）、f<日>-<番号>-<地区>（求人で来た人） */
function parseFull(id: string): { day: number; i: number; area: string | null } | null {
  const m = /^f(-?\d+)-(\d+)(?:-([a-z]+))?$/.exec(id);
  if (!m) return null;
  return { day: Number(m[1]), i: Number(m[2]), area: m[3] ?? null };
}

/** 能力の割合（0〜1）。求人の人は幅の下が上がり、求人の無い人は上が下がる */
function quality(seed: number, id: string): number[] | null {
  const p = parseFull(id);
  if (!p) return null;
  const lo = p.area ? FULL.adLow : 0;
  const hi = p.area ? 1 : FULL.noAdTop;
  return SKILLS.map((_, k) => lo + (hi - lo) * hashUnit(seed ^ 0xf011, p.day, p.i, k + 1));
}

/** 段（0〜3）: 割合を 4 つに分ける */
const level = (q: number) => Math.min(3, Math.floor(q * 4));

/** 正社員の応募の人（能力の値を含む。画面には採用するまで出さない）。id が正社員の応募の形でなければ null */
export function fullOffer(seed: number, id: string): Crew | null {
  const p = parseFull(id);
  const q = quality(seed, id);
  if (!p || !q) return null;
  const score = (q[0] + q[1] + q[2] + q[3]) / 4;
  // 日給は能力に弱く結び付ける（高いのに見かけ倒し、安いのに良い人もいる。3.2）
  const wage = Math.round((FULL.wageMin + FULL.wageSpan * (0.6 * score + 0.4 * hashUnit(seed ^ 0xf012, p.day, p.i))) / 100) * 100;
  const m: Crew = {
    id,
    no: 0,
    role: "full",
    speed: Math.round((FULL.speedMin + FULL.speedSpan * q[0]) * 100) / 100,
    wage,
    since: p.day,
    cmd: FULL.cmdMin + Math.round(FULL.cmdSpan * q[1]),
    prep: Math.round(FULL.prepMax * q[2] * 100) / 100,
    read: level(q[3]),
  };
  if (p.area) m.home = p.area;
  return m;
}

/** その日に正社員の応募が来る数（求人の日は 1〜2 人、無い日は 3〜4 日に 1 人） */
function fullCount(seed: number, c: Company, day: number): { n: number; ad: JobAd | null } {
  const ad = adOn(c, "full", day);
  if (ad) return { n: hashUnit(seed ^ 0xf013, day) < FULL.adTwo ? 2 : 1, ad };
  return { n: hashUnit(seed ^ 0xf014, day) < FULL.noAd ? 1 : 0, ad: null };
}

/** 今見える正社員の応募（直近 FULL.show 日。新しい順。雇った・断った・面接待ちの人は出さない） */
export function fullApplicants(s: EconomyState, c: Company, day: number): Crew[] {
  const skip = new Set([...(c.taken ?? []), ...(c.crew ?? []).map((m) => m.id), ...(c.interviews ?? []).map((x) => x.id)]);
  const out: Crew[] = [];
  for (let d = day; d > day - FULL.show; d--) {
    const { n, ad } = fullCount(s.seed, c, d);
    for (let i = 0; i < n; i++) {
      const id = ad ? `f${d}-${i}-${ad.area}` : `f${d}-${i}`;
      if (skip.has(id)) continue;
      const m = fullOffer(s.seed, id);
      if (m) out.push(m);
    }
  }
  return out;
}

/** 応募の残りの日数（見えなくなるまで） */
export const fullLeft = (id: string, day: number) => {
  const p = parseFull(id);
  return p ? Math.max(0, p.day + FULL.show - 1 - day) : 0;
};

// ---- 面接（5.2） ----

/** 面接に呼べるか（できなければ理由） */
export function callCheck(c: Company, id: string): string | null {
  if ((c.interviews ?? []).some((x) => x.id === id)) return L("面接待ち", "Waiting for interview");
  if ((c.interviews?.length ?? 0) >= FULL.waitMax) return L(`面接待ちは ${FULL.waitMax} 人まで`, `Up to ${FULL.waitMax} waiting`);
  return fullCheck(c);
}

/** 面接に呼ぶ（面接待ちにする。期限は世界の FULL.wait 日） */
export function callInterview(s: EconomyState, c: Company, day: number, id: string): boolean {
  if (callCheck(c, id) || !fullApplicants(s, c, day).some((m) => m.id === id)) return false;
  c.interviews = [...(c.interviews ?? []), { id, until: day + FULL.wait }];
  return true;
}

/** 面接の結果: 採用した時は、履歴書との差の一言 */
export type Verdict = "above" | "match" | "below";
export const VERDICT_LABELS: Record<Verdict, string> = { above: "履歴書より上", match: "ほぼ履歴書どおり", below: "履歴書より下" };

/**
 * 面接で決める（採用なら雇い、能力を開く。不採用なら応募から消す）。
 * near は、その人の住まいの地区に自分の営業所がある（土地勘 +10%。4.1）
 */
export function decideInterview(s: EconomyState, c: Company, day: number, id: string, hire: boolean, near = false): { ok: boolean; verdict?: Verdict; crew?: Crew } {
  if (!(c.interviews ?? []).some((x) => x.id === id)) return { ok: false };
  const m = fullOffer(s.seed, id);
  if (!m) return { ok: false };
  if (hire && fullCheck(c)) return { ok: false };
  c.interviews = (c.interviews ?? []).filter((x) => x.id !== id);
  c.taken = [...(c.taken ?? []), id];
  if (!hire) return { ok: true };
  const ok = addFull(c, { ...m, since: near && m.home ? day - 14 : day });
  if (!ok) return { ok: false };
  return { ok: true, verdict: verdictOf(s.seed, id), crew: c.crew?.find((x) => x.id === id) };
}

// ---- 履歴書（6 章） ----

/** 履歴書に書いた段（本当の段に、ずれ。多くの人は ±1 の内、FULL.puff の人は 1〜2 段盛る） */
export function shownLevels(seed: number, id: string): number[] | null {
  const q = quality(seed, id);
  const p = parseFull(id);
  if (!q || !p) return null;
  const u = (k: number) => hashUnit(seed ^ 0xf015, p.day, p.i, k);
  const puff = u(0) < FULL.puff;
  return q.map((x, k) => {
    const t = level(x);
    const v = u(k + 1);
    const d = puff ? (v < 0.5 ? 1 : 2) : v < 0.25 ? -1 : v < 0.75 ? 0 : 1;
    return Math.min(3, Math.max(0, t + d));
  });
}

/** 採用した後の一言: 本当の段の合計と、履歴書の段の合計の差 */
export function verdictOf(seed: number, id: string): Verdict {
  const q = quality(seed, id);
  const sh = shownLevels(seed, id);
  if (!q || !sh) return "match";
  let d = 0;
  for (let k = 0; k < q.length; k++) d += level(q[k]) - sh[k];
  return d >= 1 ? "above" : d <= -2 ? "below" : "match";
}

/** 前の勤め先（架空。CLAUDE.md）。後ろの 16 は Dot の素材（handoff-claude/2026-12-06-staff-materials） */
const PLACES: readonly [string, string][] = [
  ["うみねこ急便", "Umineko Express"],
  ["しろくま運送", "Shirokuma Transport"],
  ["はまなす食堂", "Hamanasu Diner"],
  ["ゆうなぎ弁当", "Yunagi Bento"],
  ["みなと青果", "Minato Produce"],
  ["つばめ配送", "Tsubame Delivery"],
  ["北のパン工房", "North Bakery"],
  ["こまち便", "Komachi Courier"],
  ["波綴り配送", "Namitsuzuri Couriers"],
  ["灯端ふ頭便", "Tomobata Wharf Courier"],
  ["帆継ぎ小荷物", "Hotsugi Parcel Service"],
  ["岬棚配送", "Misakidana Couriers"],
  ["浜編み共同便", "Hamaami Shared Delivery"],
  ["結び帆倉庫", "Musubi Sail Warehouse"],
  ["里波青果便", "Satonami Produce Delivery"],
  ["坂風仕出し", "Sakakaze Catering"],
  ["風紐梱包所", "Kazehimo Packing House"],
  ["こぐま朝便", "Little Bear Morning Delivery"],
  ["汐垣配達所", "Shiogaki Parcel Depot"],
  ["凪縫い食料品店", "Naginui Groceries"],
  ["浜簿小荷物", "Hamabo Parcel Service"],
  ["入江糸便", "Irieito Couriers"],
  ["浜灯り共同配送", "Hamaakari Shared Delivery"],
  ["坂渡り郵便代配所", "Sakawatari Mail Service"],
];
/** 前の前の勤め（配達でない仕事）。後ろの 12 は Dot の素材 */
const OTHER_JOBS: readonly [string, string][] = [
  ["ホテルの厨房", "Hotel kitchen"],
  ["港の荷役", "Dock work"],
  ["コンビニの店員", "Convenience store clerk"],
  ["工場の検品", "Factory inspection"],
  ["引っ越しの手伝い", "Moving crew"],
  ["スキー場の係", "Ski resort staff"],
  ["港の倉庫で荷札の仕分け", "Sorted labels at a wharf warehouse"],
  ["町の食堂で仕込み", "Prep cook at a town diner"],
  ["自転車店で受付", "Front desk at a bicycle shop"],
  ["集会所の会場設営", "Set up rooms at a community hall"],
  ["漁具店で品出し", "Stocked shelves at a fishing supply shop"],
  ["図書館の返却棚の整理", "Shelved returned books at a library"],
  ["製パン所で箱詰め", "Packed boxes at a bakery"],
  ["公園で遊歩道の手入れ", "Maintained paths at a park"],
  ["青果店で入荷品の確認", "Checked incoming stock at a produce shop"],
  ["宿のリネン係", "Handled linens at an inn"],
  ["町工場で部品の袋詰め", "Bagged parts at a small factory"],
  ["市場で開場前の清掃", "Cleaned a market before opening"],
];
/** 配達の年数（配達の力の段ごと） */
const YEARS = [1, 3, 6, 10];
/** まとめた人数（統率の段ごと。0 は無し） */
const LED = [0, 4, 8, 14];
/** 得意なこと（段取りの段ごと。外の配列が履歴書に書いた段 0〜3、中から 1 つ。Dot の素材。3 段の「10 人分」は便の段取りの数で、受け持ちの人数ではない） */
const PREP_LINES: readonly (readonly [string, string][])[] = [
  [
    ["配達前に荷札と番地を照合していた", "Checked labels against street addresses before leaving"],
    ["事務所で指示された順に回っていた", "Followed the route order set by the depot"],
    ["受け渡しの控えを一件ずつ残していた", "Kept a record of each handover"],
    ["出発前に当日の配達先を確認していた", "Checked the day's stops before leaving"],
  ],
  [
    ["担当地区の届け先を通りごとに並べていた", "Grouped stops by street on the assigned route"],
    ["同じ建物への荷物をまとめていた", "Bundled parcels for the same building"],
    ["担当地区の荷物を回る順に積んでいた", "Loaded parcels in stop order for the assigned area"],
    ["戻りの便で寄れる集荷先を選んでいた", "Picked collection stops along the return route"],
  ],
  [
    ["店ごとの集荷時間に合わせて順路を変えていた", "Adjusted routes to match each shop's pickup window"],
    ["受け取り先の店休日を見て順路を引き直していた", "Reworked routes around shop closing days"],
    ["遅れが出た日は締切の早い便から回していた", "Prioritized early deadlines when rounds fell behind"],
    ["混み合う時間帯を避けて集荷の順を組んでいた", "Ordered pickups to avoid busy periods"],
  ],
  [
    ["毎朝 10 人分の配達順を組んでいた", "Planned rounds for 10 riders each morning"],
    ["欠員の日も 10 人分の持ち場を組み直していた", "Reworked a ten-rider schedule when someone was out"],
    ["集荷時間に合わせて 10 人分の出発順を決めていた", "Set departure order for 10 riders around pickup windows"],
    ["10 人分の便を、積む順まで割り振っていた", "Planned rounds and loading order for 10 riders"],
  ],
];
/** 島の道（土地読みの段ごと。{area} は住まいの地区。Dot の素材） */
const ROAD_LINES: readonly (readonly [string, string][])[] = [
  [
    ["島の道はまだ覚え始めたところ", "Just starting to learn the island roads"],
    ["島で配達をするのは初めて", "New to delivering on the island"],
    ["島の道は案内図を頼りに回る", "Relies on a map to get around the island"],
    ["島の道はこれから覚える", "Still has the island roads to learn"],
  ],
  [
    ["島暮らし 2 年。普段は大通りを使う", "Two years on the island; mostly uses main roads"],
    ["島に来て 2 年。よく使う道は覚えた", "Two years on the island; knows the usual roads"],
    ["島に住んで 2 年。生活圏の道が分かる", "Two years on the island; knows the roads near home"],
    ["島暮らし 2 年。初めての道は地図で確認", "Two years on the island; checks a map on unfamiliar roads"],
  ],
  [
    ["{area}に住んで 10 年。普段通る道を把握", "Ten years in {area}; knows the everyday routes"],
    ["{area}で 10 年暮らし、近所の通りに詳しい", "Ten years in {area}; knows the local streets well"],
    ["居住歴 10 年。{area}の生活道路が分かる", "Ten years in {area}; familiar with its neighborhood roads"],
    ["{area}に 10 年。地区内の道をひととおり把握", "Ten years in {area}; knows the area's road network"],
  ],
  [
    ["島育ち。{area}の裏道まで分かる", "Grew up on the island; knows the back streets of {area}"],
    ["島で育ち、{area}は表通りから路地まで把握", "Grew up here; knows {area} from main roads to side lanes"],
    ["島育ち。{area}では細い抜け道も使い分ける", "Raised on the island; knows how to use the lanes of {area}"],
    ["生まれ育ちは島。{area}の入り組んだ路地にも詳しい", "Born and raised here; knows the winding lanes of {area}"],
  ],
];
/** 本人の一言（いちばん高く書いた欄ごと。全部 0 段なら novice。{drops} は 1 日の件数、{led} は班の人数、{area} は住まい。Dot の素材） */
const QUOTES: Record<"novice" | (typeof SKILLS)[number], readonly [string, string][]> = {
  novice: [
    ["配達はまだ日が浅いです。渡す前の確認なら任せてください。", "I'm new to delivery, but I always double-check a handover."],
    ["まずは一軒ずつ、きっちり覚えます。", "I'll learn the stops one at a time and get them right."],
    ["分からない道は最初に聞きます。配達先で迷うより早いので。", "I ask about unfamiliar roads before I set out. Better than getting lost on a round."],
    ["まだ慣れていませんが、遅れそうなら早めに連絡します。", "I'm still learning, but I'll call ahead if I'm running late."],
  ],
  speed: [
    ["前の職場では、一日にだいたい {drops} 件回っていました。", "At my last job I made about {drops} drops a day."],
    ["前は一日 {drops} 件くらい。出発前の確認だけは急がないです。", "About {drops} drops a day at my old job. I never rushed the last check before leaving."],
    ["前の便は一日 {drops} 件ほどでした。順番を崩さず回ってました。", "My old round was about {drops} drops a day. I kept to the stop order."],
    ["一日 {drops} 件くらいが前の持ち場でした。", "My previous route ran to about {drops} drops a day."],
  ],
  cmd: [
    ["前は {led} 人の班を見ていました。困ったら声をかけてもらうようにしてました。", "I led a team of {led}. I told everyone to speak up if they ran into trouble."],
    ["前の店では {led} 人分の持ち場を見ていました。", "At my old shop I looked after the rounds for {led} people."],
    ["{led} 人の班を担当してました。出発前に一声かけるようにしてます。", "I looked after a team of {led}. I like to check in with people before they leave."],
    ["前は {led} 人の班でした。誰がどこを回るか、出る前に合わせていました。", "My old team had {led} people. We agreed on who was covering which stops before leaving."],
  ],
  prep: [
    ["出発する前に、荷物を回る順に並べておくのが好きです。", "I like to lay the parcels out in stop order before I leave."],
    ["朝いちばんに、今日の回り方を決めておきます。", "First thing in the morning, I work out the order of the day's stops."],
    ["順番が決まっていると、戻る時間も読みやすいんです。", "Once the stops are in order, it's easier to tell when I'll be back."],
    ["届け先を並べてから出るだけで、慌てずに済みます。", "Sorting the stops before I head out helps me stay calm."],
  ],
  read: [
    ["{area}の道なら、少しはお役に立てると思います。", "I think I can help with the roads in {area}."],
    ["{area}は普段から通っています。", "I go through {area} regularly."],
    ["{area}の道なら、落ち着いて回れます。", "I feel comfortable doing rounds in {area}."],
    ["{area}はよく行くので、出る前に道を思い浮かべられます。", "I'm in {area} often enough to picture the route before I leave."],
  ],
};
/** 資格（飾り。H7） */
const LICENSES: readonly [string, string][] = [
  ["普通免許", "Car license"],
  ["二輪免許", "Motorcycle license"],
  ["中型免許", "Medium truck license"],
];

export interface Resume {
  name: string;
  age: number;
  /** 住まい（島の地区） */
  area: string;
  /** 職歴（新しい順） */
  jobs: string[];
  licenses: string[];
  /** 得意なこと */
  strengths: string[];
  /** 島の道 */
  roads: string;
  wage: number;
  /** 本人の一言（人の言葉。その人の口調で 1〜2 行） */
  line: string;
}

const pickOf = <T>(list: readonly T[], u: number): T => list[Math.min(list.length - 1, Math.floor(u * list.length))];
const areaName = (id: string) => tr(ISLAND_AREAS.find((a) => a.id === id)?.name ?? "中心");

/** 履歴書（6 章）。closed は廃業した業者の名前（前の勤め先に混ぜる） */
export function resumeOf(seed: number, id: string, closed: readonly string[] = []): Resume | null {
  const m = fullOffer(seed, id);
  const sh = shownLevels(seed, id);
  const p = parseFull(id);
  if (!m || !sh || !p) return null;
  const u = (k: number) => hashUnit(seed ^ 0xf016, p.day, p.i, k);
  const ja = lang() === "ja";
  const two = (x: readonly [string, string]) => (ja ? x[0] : x[1]);
  const area = m.home ?? pickOf(ISLAND_AREAS, u(1)).id;
  const an = areaName(area);
  const [ys, ls, ps, rs] = sh;
  // 前の勤め先: 廃業した業者があれば 3 割でそこ
  const place = closed.length && u(2) < 0.3 ? nm(pickOf(closed, u(3))) : two(pickOf(PLACES, u(4)));
  const role = LED[ls] > 0 ? L(`${LED[ls]} 人の班の担当`, `ran a team of ${LED[ls]}`) : L("配達員", "courier");
  const jobs = [L(`${place}　${role}（${YEARS[ys]} 年）`, `${place}: ${role} (${YEARS[ys]} yr)`)];
  if (u(5) < 0.6) jobs.push(L(`${two(pickOf(OTHER_JOBS, u(6)))}（${1 + Math.floor(u(7) * 4)} 年）`, `${two(pickOf(OTHER_JOBS, u(6)))} (${1 + Math.floor(u(7) * 4)} yr)`));
  const licenses = LICENSES.filter((_, k) => u(10 + k) < [0.8, 0.4, 0.25][k]).map(two);
  const fill = (t: string) => t.replaceAll("{area}", an).replaceAll("{drops}", String(20 + 10 * ys)).replaceAll("{led}", String(LED[ls]));
  const strengths = [two(pickOf(PREP_LINES[ps], u(30)))];
  if (ls >= 2) strengths.push(L("新人の教え役をしていた", "Trained new riders"));
  const roads = fill(two(pickOf(ROAD_LINES[rs], u(31))));
  // 本人の一言: いちばん高く書いた欄に結び付ける
  let top = 0;
  for (let k = 1; k < 4; k++) if (sh[k] > sh[top]) top = k;
  const line = fill(two(pickOf(QUOTES[sh[top] === 0 ? "novice" : SKILLS[top]], u(32))));
  return {
    name: crewName(seed, id)[ja ? "ja" : "en"],
    age: 23 + Math.floor(u(20) * 32),
    area: an,
    jobs,
    licenses,
    strengths,
    roads,
    wage: m.wage,
    line,
  };
}

// ---- 求人（4.1） ----

/** 求人を出せるか（できなければ理由） */
export function adCheck(c: Company, kind: "part" | "full"): string | null {
  if (c.cash < (kind === "part" ? AD.partPrice : AD.fullPrice)) return tr("資金が足りない");
  return null;
}

/**
 * 求人を出す（費用は業者の資金。次の日から AD.days 日効く）。同じ種類の求人が出ていれば、効く日を延ばし、出した安定所を替える。
 * near は、その地区に自分の営業所がある（来た人に土地勘）
 */
export function placeAd(c: Company, day: number, kind: "part" | "full", office: string, area: string, near: boolean): boolean {
  if (adCheck(c, kind)) return false;
  c.cash -= kind === "part" ? AD.partPrice : AD.fullPrice;
  const old = (c.ads ?? []).find((x) => x.kind === kind && x.until >= day);
  const ad: JobAd = { kind, office, area, from: old ? old.from : day + 1, until: (old ? old.until : day) + AD.days, ...(near ? { near: true } : {}) };
  c.ads = [...(c.ads ?? []).filter((x) => x !== old), ad];
  return true;
}

/** 出している求人（種類ごと。効き終わった物は出さない） */
export const adsNow = (c: Company, day: number) => (c.ads ?? []).filter((x) => x.until >= day);

// ---- 職業安定所の置き場所（4 章） ----

/** 職業安定所の数【初期値案】 */
export const JOB_OFFICES = 10;

/**
 * 職業安定所にする建物を選ぶ: 地区ごとに 1 か所（種の小さい順）、中心は 3 か所、残りは全体から。
 * cands は候補の建物（種と地区）。同じ候補ならいつも同じ所
 */
export function pickJobOffices(cands: readonly { seed: number; area: string }[], seed: number): Set<number> {
  const order = [...cands].sort((a, b) => hashUnit(seed ^ 0x10b5, a.seed) - hashUnit(seed ^ 0x10b5, b.seed) || a.seed - b.seed);
  const out = new Set<number>();
  for (const a of ISLAND_AREAS) {
    const want = a.id === "center" ? 3 : 1;
    let got = 0;
    for (const c of order) {
      if (got >= want) break;
      if (c.area === a.id && !out.has(c.seed)) {
        out.add(c.seed);
        got++;
      }
    }
  }
  for (const c of order) {
    if (out.size >= JOB_OFFICES) break;
    out.add(c.seed);
  }
  return out;
}

/** 安定所の名前（一般名。H5）。同じ地区に 2 つ以上あれば番号を付ける */
export const JOB_OFFICE_NAME = "職業安定所";

/** 職業安定所の id（rest-stops の id）から建物の種 */
export const officeSeed = (id: string) => Number(id.slice(id.indexOf(":") + 1)) >>> 0;
