// 縄張り争いの速報（経営と縄張り争いの草案 4.2・7 章、R-1）: 日の締めで起きたこと（業者の手・廃業・開業、丁目の取り合い、順位）を
// 短い行にして経済の状態に残す。接戦の丁目と次に抜く相手も、ここで縄張りから求める。DOM に依存しない純粋な関数（D6 でサーバーへ移す）。
// 文言は画面の文言の規則どおり、事実と数値だけ。

import type { Arena, EconomyState, Territory } from "./economy.ts";
import { L, lang, tr } from "./i18n.ts";
import { shipperLabel } from "./isle.ts";

export type NewsKind = "took" | "lost" | "rank" | "top" | "depot" | "depotClose" | "closed" | "opened" | "kind" | "price" | "hire" | "raid" | "invade" | "retreat" | "sold" | "flyer" | "buy" | "haul" | "bid";

export interface News {
  /** 締めた日（世界の日の通し番号） */
  day: number;
  kind: NewsKind;
  text: string;
  /** 関わる業者の id（自分の業者・所属の業者を含む） */
  co?: string;
  /** 関わる丁目（地図の印に使う） */
  chomes?: string[];
  /** 自分（経営・所属・個人）に関わる */
  mine?: boolean;
}

/** 残す日数と行の数 */
export const NEWS_DAYS = 28;
const NEWS_MAX = 400;
/** 接戦: 1 番と 2 番の件数の差が、1 番の件数のこの割合以内 */
export const CLOSE_GAP = 0.1;
/** 1 行に名前を並べる丁目の数 */
const LIST_N = 2;

export function pushNews(s: EconomyState, n: News) {
  // 保存して読み直しても同じ形にする（無い値は持たない）
  if (!n.mine) delete n.mine;
  if (n.co === undefined) delete n.co;
  const list = (s.news ??= []);
  list.push(n);
  const from = n.day - NEWS_DAYS;
  let cut = 0;
  while (cut < list.length && list[cut].day <= from) cut++;
  if (cut) list.splice(0, cut);
  if (list.length > NEWS_MAX) list.splice(0, list.length - NEWS_MAX);
}

/** 自分として数える entity の id（経営・所属している業者、無ければ個人） */
export const mineId = (s: EconomyState) => s.player.company ?? "self";

const names = (list: string[]) => (list.length <= LIST_N ? list.join("・") : `${list.slice(0, LIST_N).join("・")}ほか ${list.length - LIST_N} か所`);

/** 順位（売上 1 週。町の配達と長距離の便の運賃を合わせた全体の売上。業態の草案 B-0）の並び。同じ値は id で並べる（どこで計算しても同じ） */
export function salesOrder(t: Territory): number[] {
  return t.entities.map((_, i) => i).sort((a, b) => t.entities[b].salesWeek - t.entities[a].salesWeek || (t.entities[a].id < t.entities[b].id ? -1 : 1));
}

/**
 * 前の日と今の日の縄張りを比べて、速報の行を作る（day は cur の締めた日）。
 * - 自分が丁目を取った・取られた（相手ごとに 1 行）
 * - 自分の売上 1 週の順位が上がった・下がった
 * - 商圏面積の 1 位が入れ替わった
 */
export function territoryNews(arena: Arena, prev: Territory, cur: Territory, mine: string, day: number): News[] {
  const out: News[] = [];
  const idOf = (t: Territory, i: number) => (t.owner[i] >= 0 ? t.entities[t.owner[i]].id : "");
  const nameOf = new Map<string, string>();
  for (const e of prev.entities) nameOf.set(e.id, e.name);
  for (const e of cur.entities) nameOf.set(e.id, e.name);
  const took = new Map<string, string[]>();
  const lost = new Map<string, string[]>();
  for (let i = 0; i < arena.chomes.length; i++) {
    const a = idOf(prev, i);
    const b = idOf(cur, i);
    if (a === b) continue;
    const name = arena.chomes[i].name;
    if (b === mine) took.set(a, [...(took.get(a) ?? []), name]);
    else if (a === mine) lost.set(b, [...(lost.get(b) ?? []), name]);
  }
  for (const [from, list] of took) out.push({ day, kind: "took", mine: true, co: from || undefined, chomes: list, text: `${names(list)}を取った${from ? `（${nameOf.get(from) ?? "—"}から）` : ""}` });
  for (const [to, list] of lost) out.push({ day, kind: "lost", mine: true, co: to || undefined, chomes: list, text: to ? `${names(list)}を${nameOf.get(to) ?? "—"}に取られた` : `${names(list)}の持ち主が無くなった` });
  // 順位（売上 1 週）
  const pa = salesOrder(prev).map((i) => prev.entities[i].id);
  const ca = salesOrder(cur).map((i) => cur.entities[i].id);
  const r0 = pa.indexOf(mine);
  const r1 = ca.indexOf(mine);
  if (r0 >= 0 && r1 >= 0 && r0 !== r1) {
    const passed = r1 < r0 ? pa.slice(r1, r0).filter((id) => ca.indexOf(id) > r1) : pa.slice(r0 + 1, r1 + 1).filter((id) => ca.indexOf(id) < r1);
    const who = passed.map((id) => nameOf.get(id) ?? "—").join("・");
    out.push({ day, kind: "rank", mine: true, text: `売上 1 週で ${r0 + 1} 位 → ${r1 + 1} 位${who ? (r1 < r0 ? `（${who}を抜いた）` : `（${who}に抜かれた）`) : ""}` });
  }
  // 商圏面積の 1 位
  const top = (t: Territory) => t.entities.reduce<{ id: string; area: number } | null>((b, e) => (!b || e.area > b.area ? { id: e.id, area: e.area } : b), null);
  const t0 = top(prev);
  const t1 = top(cur);
  if (t0 && t1 && t0.id !== t1.id && t1.area > 0) out.push({ day, kind: "top", co: t1.id, mine: t1.id === mine || t0.id === mine, text: `商圏面積の 1 位が ${nameOf.get(t0.id) ?? "—"} → ${nameOf.get(t1.id) ?? "—"}` });
  return out;
}

export interface CloseFight {
  chome: string;
  /** 自分が 1 番か */
  leading: boolean;
  /** 自分と相手の件数（直近 BALANCE.turfDays 日） */
  mine: number;
  other: number;
  otherId: string;
  otherName: string;
}

/** 接戦の丁目（自分が 1 番か 2 番で、差が CLOSE_GAP 以内）。件数の多い順 */
export function closeFights(arena: Arena, t: Territory, mine: string): CloseFight[] {
  const me = t.entities.findIndex((e) => e.id === mine);
  if (me < 0) return [];
  const out: CloseFight[] = [];
  for (let i = 0; i < arena.chomes.length; i++) {
    const a = t.owner[i];
    const b = t.runner[i];
    if (a < 0 || b < 0 || (a !== me && b !== me)) continue;
    if (t.lead[i] - t.second[i] > CLOSE_GAP * t.lead[i]) continue;
    const leading = a === me;
    const o = t.entities[leading ? b : a];
    out.push({ chome: arena.chomes[i].name, leading, mine: leading ? t.lead[i] : t.second[i], other: leading ? t.second[i] : t.lead[i], otherId: o.id, otherName: o.name });
  }
  return out.sort((p, q) => q.mine + q.other - (p.mine + p.other) || (p.chome < q.chome ? -1 : 1));
}

/** 接戦の丁目の名前（自分の分だけでなく、場の全部。地図の縞に使う） */
export function closeMask(t: Territory): Uint8Array {
  const m = new Uint8Array(t.owner.length);
  for (let i = 0; i < t.owner.length; i++) if (t.owner[i] >= 0 && t.runner[i] >= 0 && t.lead[i] - t.second[i] <= CLOSE_GAP * t.lead[i]) m[i] = 1;
  return m;
}

/** 次に抜く相手（売上 1 週で一つ上）。自分が 1 位、または並んでいなければ null */
export function nextRival(t: Territory, mine: string): { rank: number; id: string; name: string; gapSales: number; gapChomes: number } | null {
  const order = salesOrder(t);
  const r = order.findIndex((i) => t.entities[i].id === mine);
  if (r <= 0) return null;
  const a = t.entities[order[r - 1]];
  const me = t.entities[order[r]];
  return { rank: r + 1, id: a.id, name: a.name, gapSales: Math.max(0, a.salesWeek - me.salesWeek), gapChomes: a.chomes - me.chomes };
}

/** 速報の日の見出し（今日・昨日・n 日前） */
export const newsAgo = (day: number, today: number) => (day >= today ? tr("今日") : day === today - 1 ? tr("昨日") : L(`${today - day} 日前`, `${today - day} days ago`));

// ---- 速報の英語（保存した text は日本語のまま。画面に出す時だけ、決まった形の文を組み直す） ----

/** 業者・丁目・荷主の名前（島内の運輸の荷主は「業種 (地区)」） */
const nmx = shipperLabel;
/** 「A・B」「A・Bほか 2 か所」 */
const listEn = (x: string) => {
  const m = /^(.+)ほか (\d+) か所$/.exec(x);
  const parts = (m ? m[1] : x).split("・").map(nmx).join(", ");
  return m ? `${parts} +${m[2]} more` : parts;
};
/** 廃業の理由（Company.reason） */
const reasonEn = (r: string) => {
  const dur = (d: string) => (d === "1 か月" ? "1 month" : d.replace(/^(\d+) 日$/, "$1 days"));
  let m = /^資金がマイナスのまま (.+)$/.exec(r);
  if (m) return `negative funds for ${dur(m[1])}`;
  m = /^シェア ([\d.]+)% 未満のまま (.+)$/.exec(r);
  if (m) return `share under ${m[1]}% for ${dur(m[2])}`;
  m = /^営業所の周りの取り分 (\d+)% 未満が (\d+) 日$/.exec(r);
  if (m) return `local share under ${m[1]}% for ${m[2]} days`;
  return tr(r);
};
/** 廃業の理由の英語（画面に出す時だけ。日本語の時は使わない） */
export const closeReasonEn = reasonEn;
const yenEn = (n: string) => `¥${Number(n).toLocaleString("en-US")}`;
const NEWS_EN: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^(.+?)が廃業（(.+?)）(?:。(.+)の営業所が空いた（(\d+) 日）)?$/, (m) => `${nmx(m[1])} closed (${reasonEn(m[2])})${m[3] ? `. Depots free at ${listEn(m[3])} (${m[4]} days)` : ""}`],
  [/^(.+?)が(.+?)の(.+?)の便を取った（1 日 (\d+) 便(・大口)?・1 便 ([\d,]+) 千円）$/, (m) => `${nmx(m[1])} won ${nmx(m[2])}'s ${tr(m[3]).toLowerCase()} freight (${m[4]} runs/day${m[5] ? ", bulk" : ""}, ¥${m[6]}k/run)`],
  [/^(.+?)の(.+?)の便を取った（(.+?)へ、入札 (\d+)%(?:、相手 (\d+) 社)?）$/, (m) => `Won ${nmx(m[1])}'s ${tr(m[2]).toLowerCase()} freight (to ${nmx(m[3])}, bid ${m[4]}%${m[5] ? `, ${m[5]} rivals` : ""})`],
  [/^(.+?)の(.+?)の入札で(.+?)に負けた（入札 (\d+)%）$/, (m) => `Lost the ${nmx(m[1])} ${tr(m[2]).toLowerCase()} bid to ${nmx(m[3])} (bid ${m[4]}%)`],
  [/^(.+?)が(.+?)の(.+?)の営業所を買った（配達員 (\d+) 人も移る）$/, (m) => `${nmx(m[1])} bought ${nmx(m[2])}'s depot at ${nmx(m[3])} (${m[4]} couriers move too)`],
  [/^(.+?)が(.+?)の営業所を(.+?)に売った（配達員 (\d+) 人も移る）$/, (m) => `${nmx(m[1])} sold its ${nmx(m[2])} depot to ${nmx(m[3])} (${m[4]} couriers move too)`],
  [/^(.+?)が(.+?)の営業所を閉じた（周りの取り分 (\d+)% 未満が (\d+) 日）$/, (m) => `${nmx(m[1])} closed its ${nmx(m[2])} depot (local share under ${m[3]}% for ${m[4]} days)`],
  [/^(.+?)が(.+?)の営業所を閉じた$/, (m) => `${nmx(m[1])} closed its ${nmx(m[2])} depot`],
  [/^(.+?)が値段を戻した（(\d+) → (\d+) 円）$/, (m) => `${nmx(m[1])} reset its price (${yenEn(m[2])} → ${yenEn(m[3])})`],
  [/^(.+?)が(.+?)の値段を戻した（(\d+) → (\d+) 円）$/, (m) => `${nmx(m[1])} reset prices at ${listEn(m[2])} (${yenEn(m[3])} → ${yenEn(m[4])})`],
  [/^(.+?)が(.+?)の営業所で値下げ（(\d+) → (\d+) 円。(.+?)に押されて）$/, (m) => `${nmx(m[1])} cut prices at ${nmx(m[2])} (${yenEn(m[3])} → ${yenEn(m[4])}, pressed by ${nmx(m[5])})`],
  [/^(.+?)が配達員を (\d+) 人足した（(.+?)に押されて、(\d+) 人）$/, (m) => `${nmx(m[1])} hired ${m[2]} couriers (pressed by ${nmx(m[3])}, now ${m[4]})`],
  [/^(.+?)が(.+?)の周りにチラシ（(\d+) 日。(.+?)に押されて）$/, (m) => `${nmx(m[1])} put out flyers around ${nmx(m[2])} (${m[3]} days, pressed by ${nmx(m[4])})`],
  [/^(.+?)が(.+?)の地元の(.+?)に営業所（(.+?)は赤字）$/, (m) => `${nmx(m[1])} opened a depot at ${nmx(m[3])} on ${nmx(m[2])}'s home turf (${nmx(m[4])} is losing money)`],
  [/^(.+?)が(.+?)の多く運ぶ(.+?)に営業所$/, (m) => `${nmx(m[1])} opened a depot at ${nmx(m[3])}, a busy block for ${nmx(m[2])}`],
  [/^(.+?)が(.+)の近くの(.+?)に営業所（運輸）$/, (m) => `${nmx(m[1])} opened a depot at ${nmx(m[3])} near ${nmx(m[2])} (transport)`],
  [/^(.+?)が(.+?)に営業所$/, (m) => `${nmx(m[1])} opened a depot at ${nmx(m[2])}`],
  [/^(.+?)が開業（(.+?)、配達員 (\d+) 人）$/, (m) => `${nmx(m[1])} started (${listEn(m[2])}, ${m[3]} couriers)`],
  [/^(.+?)が(大手|中堅|個人)に（配達員 (\d+) 人）$/, (m) => `${nmx(m[1])} is now ${tr(m[2])} (${m[3]} couriers)`],
  [/^(.+?)を取った(?:（(.+?)から）)?$/, (m) => `Took ${listEn(m[1])}${m[2] ? ` from ${nmx(m[2])}` : ""}`],
  [/^(.+?)を(.+?)に取られた$/, (m) => `Lost ${listEn(m[1])} to ${nmx(m[2])}`],
  [/^(.+?)の持ち主が無くなった$/, (m) => `${listEn(m[1])} now has no owner`],
  [/^売上 1 週で (\d+) 位 → (\d+) 位(?:（(.+?)を抜いた）|（(.+?)に抜かれた）)?$/, (m) => `Weekly sales rank ${m[1]} → ${m[2]}${m[3] ? ` (passed ${listEn(m[3])})` : m[4] ? ` (passed by ${listEn(m[4])})` : ""}`],
  [/^商圏面積の 1 位が (.+?) → (.+)$/, (m) => `Largest territory: ${nmx(m[1])} → ${nmx(m[2])}`],
];

/** 速報の 1 行を今の言語にする（英語の形が無ければ日本語のまま） */
export function newsText(text: string): string {
  if (lang() !== "en") return text;
  for (const [re, f] of NEWS_EN) {
    const m = re.exec(text);
    if (m) return f(m);
  }
  return text;
}

/** 速報の行（新しい順に n 行）。mineOnly で自分に関わる行だけ */
export function newsLines(s: EconomyState, today: number, n: number, mineOnly = false): { ago: string; text: string; mine: boolean }[] {
  // 日の新しい順（同じ日は記録した順のまま）
  const list = (s.news ?? []).filter((x) => !mineOnly || x.mine).sort((a, b) => a.day - b.day);
  const out: { ago: string; text: string; mine: boolean }[] = [];
  for (let i = list.length - 1; i >= 0 && out.length < n; i--) out.push({ ago: newsAgo(list[i].day, today), text: newsText(list[i].text), mine: !!list[i].mine });
  return out;
}

/** 次に抜く相手と接戦の丁目の数を 1 行にする（無ければ空） */
export function rivalLine(arena: Arena, t: Territory, mine: string): string {
  const r = nextRival(t, mine);
  const f = closeFights(arena, t, mine);
  const parts: string[] = [];
  if (r) parts.push(L(`次に抜く相手 ${r.name}（売上 1 週 ${r.rank - 1} 位、差 ${Math.round(r.gapSales / 1000).toLocaleString("ja-JP")} 千円）`, `Next to pass: ${tr(r.name)} (#${r.rank - 1} weekly sales, gap ¥${Math.round(r.gapSales / 1000).toLocaleString("en-US")}k)`));
  else if (t.entities.some((e) => e.id === mine)) parts.push(tr("売上 1 週 1 位"));
  if (f.length) parts.push(L(`接戦の丁目 ${f.length}（リード ${f.filter((x) => x.leading).length}）`, `Close blocks ${f.length} (leading ${f.filter((x) => x.leading).length})`));
  return parts.join("  ");
}
