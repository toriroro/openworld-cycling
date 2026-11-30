// 順位と縄張り（配達の草案 14.5・18 章、D3）: 経済の場の業者とプレイヤーを、売上（1 週・1 か月）・従業員・商圏面積で並べる。
// 全体と業態ごと（町の配達・島内の運輸・長距離）に分け、業者の行に業態の札を出す（業態の草案 B-0・B-2）。
// 所属する業者を選べる。文言は操作・状態・事実情報だけ。

import { type Entity, KIND_LABELS, LINE_LABELS, POLICY_LABELS, type Policy } from "../shared/economy.ts";
import { L, tr } from "../shared/i18n.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

/**
 * タブは 2 段（業態の草案 B-0・B-2）: 上は 全体／町の配達／島内の運輸／長距離／速報、下はその物差し。
 * 全体: 売上 1 週・1 か月（全部の業態の合計）・従業員・商圏面積。町の配達: 売上 1 週・1 か月・商圏面積。島内の運輸・長距離: 運賃 1 週・1 か月
 */
export type RankGroup = "all" | "town" | "island" | "long" | "news";
export type RankKey = "salesWeek" | "salesMonth" | "staff" | "area";
const GROUPS: [RankGroup, string][] = [
  ["all", "全体"],
  ["town", "町の配達"],
  ["island", "島内の運輸"],
  ["long", "長距離"],
  ["news", "速報"],
];
const KEYS: Record<Exclude<RankGroup, "news">, [RankKey, string][]> = {
  all: [
    ["salesWeek", "売上 1 週"],
    ["salesMonth", "売上 1 か月"],
    ["staff", "従業員"],
    ["area", "商圏面積"],
  ],
  town: [
    ["salesWeek", "売上 1 週"],
    ["salesMonth", "売上 1 か月"],
    ["area", "商圏面積"],
  ],
  island: [
    ["salesWeek", "運賃 1 週"],
    ["salesMonth", "運賃 1 か月"],
  ],
  long: [
    ["salesWeek", "運賃 1 週"],
    ["salesMonth", "運賃 1 か月"],
  ],
};

export interface RankingView {
  entities: Entity[];
  /** 昨日までの縄張り（商圏面積の差を出す） */
  yesterday: Entity[];
  /** 会社ごとの方針と営業所の数 */
  info: Map<string, { policy: Policy; depots: number; temper?: string; focus?: string; price?: string }>;
  /** 所属・経営している業者の id（個人なら null） */
  company: string | null;
  /** 経営している（ほかの業者に入れない） */
  owns: boolean;
  /** 世界の日付の表示（「木曜」など）と、昨日から持ち主が変わった丁目の数 */
  weekday: string;
  changed: number;
  /** 次に抜く相手と接戦の丁目（news.ts の rivalLine。無ければ空） */
  rival: string;
  /** 速報（新しい順。経営と縄張り争いの草案 4.2） */
  news: { ago: string; text: string; mine: boolean }[];
}

const yen = (n: number) => L(`${Math.round(n / 1000).toLocaleString("ja-JP")} 千円`, `¥${Math.round(n / 1000).toLocaleString("en-US")}k`);
const ha = (m2: number) => `${(m2 / 10000).toFixed(1)} ha`;

export class RankingPanel {
  readonly root: HTMLElement;
  private title: HTMLElement;
  private note: HTMLElement;
  private groups: HTMLElement;
  private tabs: HTMLElement;
  private list: HTMLElement;
  private group: RankGroup = "all";
  private key: RankKey = "area";
  private view: RankingView | null = null;
  onJoin: (id: string | null) => void = () => {};

  constructor() {
    this.root = h("div", "stamp-book ranking hidden");
    document.body.appendChild(this.root);
    const head = h("div", "stamp-head", "", this.root);
    this.title = h("div", "stamp-title", "順位", head);
    const close = h("button", "btn", "閉じる", head);
    close.type = "button";
    close.addEventListener("click", () => this.close());
    this.note = h("div", "ranking-note", "", this.root);
    this.groups = h("div", "ranking-tabs ranking-groups", "", this.root);
    for (const [g, label] of GROUPS) {
      const b = h("button", "btn ranking-tab", label, this.groups);
      b.type = "button";
      b.dataset.key = g;
      b.addEventListener("click", () => {
        this.group = g;
        // 選んでいた物差しが無い業態なら、その業態の最初の物差しにする
        if (g !== "news" && !KEYS[g].some(([k]) => k === this.key)) this.key = KEYS[g][0][0];
        this.render();
      });
    }
    this.tabs = h("div", "ranking-tabs", "", this.root);
    this.list = h("div", "stamp-list ranking-list", "", this.root);
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  open(v: RankingView) {
    this.view = v;
    this.render();
    this.root.classList.remove("hidden");
  }

  close() {
    this.root.classList.add("hidden");
  }

  private value(e: Entity): number {
    if (this.key === "area") return e.area;
    if (this.key === "staff") return e.staff;
    const week = this.key === "salesWeek";
    if (this.group === "town") return week ? e.byLine.town.week : e.byLine.town.month;
    if (this.group === "long") return week ? e.byLine.long.week : e.byLine.long.month;
    if (this.group === "island") return week ? e.byLine.island.week : e.byLine.island.month;
    return week ? e.salesWeek : e.salesMonth;
  }

  private renderTabs() {
    for (const b of this.groups.children) (b as HTMLElement).classList.toggle("selected", (b as HTMLElement).dataset.key === this.group);
    this.tabs.replaceChildren();
    this.tabs.classList.toggle("hidden", this.group === "news");
    if (this.group === "news") return;
    for (const [k, label] of KEYS[this.group]) {
      const b = h("button", `btn ranking-tab${k === this.key ? " selected" : ""}`, label, this.tabs);
      b.type = "button";
      b.addEventListener("click", () => {
        this.key = k;
        this.render();
      });
    }
  }

  private render() {
    const v = this.view;
    if (!v) return;
    const mine = v.company ? v.entities.find((e) => e.id === v.company) : null;
    this.title.textContent = L(`順位  ${v.weekday}`, `Ranking  ${tr(v.weekday)}`);
    this.note.textContent = [L(`${v.owns ? "経営" : "所属"} ${mine ? mine.name : "個人"}  昨日から持ち主が変わった丁目 ${v.changed}`, `${v.owns ? "Running" : "Member of"} ${mine ? tr(mine.name) : "Solo"}  Blocks that changed hands since yesterday ${v.changed}`), v.rival].filter(Boolean).join("\n");
    this.renderTabs();
    if (this.group === "news") {
      this.list.replaceChildren();
      if (!v.news.length) h("div", "stamp-meta ranking-news", "まだ無い（世界の 1 日の終わりに締めると出る）", this.list);
      let last = "";
      for (const n of v.news) {
        if (n.ago !== last) h("div", "company-sub ranking-news-day", (last = n.ago), this.list);
        h("div", `stamp-meta ranking-news${n.mine ? " mine" : ""}`, n.text, this.list);
      }
      return;
    }
    const before = new Map(v.yesterday.map((e) => [e.id, e]));
    // 島内の運輸・長距離は運賃のある業者だけ（自分は 0 でも出す）。同じ値は id で並べる（news.ts の salesOrder と同じ）
    const isMe = (e: Entity) => e.kind === "player" || e.id === v.company;
    const line = this.group === "long" || this.group === "island" ? this.group : null;
    const rows = [...v.entities].filter((e) => !line || e.byLine[line].month > 0 || isMe(e)).sort((a, b) => this.value(b) - this.value(a) || (a.id < b.id ? -1 : 1));
    this.list.replaceChildren();
    if (line && !rows.some((e) => e.byLine[line].month > 0)) h("div", "stamp-meta ranking-news", line === "long" ? "直近 1 か月に便の運賃のある業者は無い" : "直近 1 か月に運輸の運賃のある業者は無い", this.list);
    rows.forEach((e, i) => {
      const me = isMe(e);
      const item = h("div", `stamp-item ranking-item${me ? " mine" : ""}`, "", this.list);
      h("div", "ranking-rank", String(i + 1), item);
      const sw = h("span", "ranking-swatch", "", item);
      sw.style.background = e.color;
      const text = h("div", "stamp-text", "", item);
      const inf = v.info.get(e.id);
      const name = h("div", "stamp-name", L(`${e.name}${e.id === v.company ? (v.owns ? "（経営）" : "（所属）") : ""}`, `${tr(e.name)}${e.id === v.company ? (v.owns ? " (yours)" : " (member)") : ""}`), text);
      if (e.kind !== "player") h("span", `ranking-line line-${e.line}`, LINE_LABELS[e.line], name);
      const prev = before.get(e.id);
      const dArea = prev ? e.area - prev.area : e.area;
      const meta = [
        e.kind === "player"
          ? "個人"
          : L(
              `${KIND_LABELS[e.kind]}  方針 ${inf ? POLICY_LABELS[inf.policy] : "—"}${inf?.focus ? `  得意 ${inf.focus}` : ""}${inf?.temper ? `  気質 ${inf.temper}` : ""}  営業所 ${inf?.depots ?? 0}${inf?.price ? `  ${inf.price}` : ""}`,
              `${tr(KIND_LABELS[e.kind])}  Strategy ${inf ? tr(POLICY_LABELS[inf.policy]) : "—"}${inf?.focus ? `  Focus ${tr(inf.focus)}` : ""}${inf?.temper ? `  Style ${tr(inf.temper)}` : ""}  Depots ${inf?.depots ?? 0}${inf?.price ? `  ${inf.price}` : ""}`,
            ),
        L(`売上 1 週 ${yen(e.salesWeek)}  1 か月 ${yen(e.salesMonth)}`, `Sales 1 wk ${yen(e.salesWeek)}  1 mo ${yen(e.salesMonth)}`),
        ...(e.byLine.long.month > 0 || e.byLine.island.month > 0
          ? [
              L(
                `1 か月の内訳  町の配達 ${yen(e.byLine.town.month)}${e.byLine.island.month > 0 ? `  運輸 ${yen(e.byLine.island.month)}` : ""}${e.byLine.long.month > 0 ? `  長距離 ${yen(e.byLine.long.month)}` : ""}`,
                `1 mo by line  Town ${yen(e.byLine.town.month)}${e.byLine.island.month > 0 ? `  Transport ${yen(e.byLine.island.month)}` : ""}${e.byLine.long.month > 0 ? `  Long haul ${yen(e.byLine.long.month)}` : ""}`,
              ),
            ]
          : []),
        L(`従業員 ${e.staff} 人  商圏 ${ha(e.area)}（${e.chomes} 丁目、昨日から ${dArea >= 0 ? "+" : "−"}${ha(Math.abs(dArea))}）`, `Staff ${e.staff}  Territory ${ha(e.area)} (${e.chomes} blocks, ${dArea >= 0 ? "+" : "−"}${ha(Math.abs(dArea))} since yesterday)`),
      ];
      for (const m of meta) h("div", "stamp-meta", m, text);
      if (e.kind !== "player" && !v.owns) {
        const join = h("button", "btn", e.id === v.company ? L("やめる", "Leave") : "入る", item);
        join.type = "button";
        join.addEventListener("click", () => this.onJoin(e.id === v.company ? null : e.id));
      }
    });
  }
}
