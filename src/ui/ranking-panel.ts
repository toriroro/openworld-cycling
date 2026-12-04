// 順位と縄張り（配達の草案 14.5・18 章、D3）: 経済の場の業者とプレイヤーを、売上（1 週・1 か月）・従業員・商圏面積で並べる。
// 全体と業態ごと（町の配達・島内の運輸・長距離）に分け、業者の行に業態の札を出す（業態の草案 B-0・B-2）。
// 所属する業者を選べる。行は畳んでおき、押すと規模・方針・売上・内訳・商圏を名前と値の表で出す（配達の草案 46 章）。
// NPC の個人配達員（英字の ID）も並べる。文言は操作・状態・事実情報だけ。

import { type Entity, KIND_LABELS, LINE_LABELS, POLICY_LABELS, type Policy, SELF } from "../shared/economy.ts";
import { L, tr } from "../shared/i18n.ts";
import { SOLO_PREFIX } from "../shared/solo-riders.ts";
import { crewFaceSvg } from "./crew-face.ts";
import { chip, el, line, meter } from "./widgets.ts";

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
  /** NPC の個人配達員（配達の草案 46 章。solo-riders.ts） */
  solos: Entity[];
  /** 速報（新しい順。経営と縄張り争いの草案 4.2） */
  news: { ago: string; text: string; mine: boolean }[];
  /** 業態の段（開放の草案）。無ければ町の配達・島内の運輸・長距離のタブを隠す */
  lines?: boolean;
  /** 所属の段（開放の草案）。無ければ「入る」を出さない */
  join?: boolean;
  /** 世界の種（個人配達員の顔を描く） */
  seed?: number;
  /** スカウト（経営している時だけ）: 個人配達員の id → 1 か月に来た日の数・日給・できない理由（2026-12-04 のユーザーの指定。solo-riders.ts） */
  scouts?: Map<string, { days: number; wage: number; why: string | null }>;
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
  /** 開いている行（業者・人の id）。画面を閉じても覚える */
  private opened = new Set<string>();
  onJoin: (id: string | null) => void = () => {};
  /** 個人配達員をスカウトする（名前 = ID） */
  onScout: (name: string) => void = () => {};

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
    // 業態のタブは業態の段から（開放の草案）
    if (!v.lines && this.group !== "all" && this.group !== "news") this.group = "all";
    for (const b of this.groups.children) {
      const g = (b as HTMLElement).dataset.key;
      (b as HTMLElement).classList.toggle("hidden", !v.lines && g !== "all" && g !== "news");
    }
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
    // NPC の個人配達員（配達の草案 46 章）は町の配達の売上だけを持つので、全体と町の配達の売上の物差しに並べる
    const isMe = (e: Entity) => e.id === SELF || e.id === v.company;
    const line = this.group === "long" || this.group === "island" ? this.group : null;
    const all = line || this.key === "area" || this.key === "staff" ? v.entities : [...v.entities, ...v.solos];
    const rows = all.filter((e) => !line || e.byLine[line].month > 0 || isMe(e)).sort((a, b) => this.value(b) - this.value(a) || (a.id < b.id ? -1 : 1));
    this.list.replaceChildren();
    if (line && !rows.some((e) => e.byLine[line].month > 0)) h("div", "stamp-meta ranking-news", line === "long" ? "直近 1 か月に便の運賃のある業者は無い" : "直近 1 か月に運輸の運賃のある業者は無い", this.list);
    rows.forEach((e, i) => {
      const me = isMe(e);
      const open = this.opened.has(e.id);
      const item = h("div", `ranking-item${me ? " mine" : ""}${open ? " open" : ""}`, "", this.list);
      // 畳んだ行: 順位・色・名前（業態の札）・今の物差しの値。押すと詳しく（配達の草案 46 章）
      const row = h("button", "ranking-row", "", item);
      row.type = "button";
      row.setAttribute("aria-expanded", String(open));
      row.addEventListener("click", () => {
        if (this.opened.has(e.id)) this.opened.delete(e.id);
        else this.opened.add(e.id);
        this.render();
      });
      h("span", "ranking-rank", String(i + 1), row);
      // 個人配達員は顔（スカウトして雇っても同じ顔）
      if (e.id.startsWith(SOLO_PREFIX) && v.seed !== undefined) h("span", "crew-face ranking-face", "", row).innerHTML = crewFaceSvg(v.seed, e.id);
      else h("span", "ranking-swatch", "", row).style.background = e.color;
      const name = h("span", "ranking-name", "", row);
      // 個人配達員の ID は訳さない
      const nameText = document.createElement("span");
      nameText.className = "ranking-name-text";
      nameText.textContent = e.id.startsWith(SOLO_PREFIX) ? e.name : tr(e.name);
      name.appendChild(nameText);
      if (e.id === v.company) chip(name, v.owns ? "経営" : "所属", "accent");
      else if (e.kind !== "player") h("span", `ranking-line line-${e.line}`, LINE_LABELS[e.line], name);
      h("span", "ranking-value", this.valueText(e), row);
      h("span", "ranking-chev", open ? "▴" : "▾", row);
      if (open) this.detail(item, e, v, before.get(e.id));
    });
  }

  /** 今の物差しの値の字 */
  private valueText(e: Entity): string {
    const n = this.value(e);
    if (this.key === "area") return ha(n);
    if (this.key === "staff") return L(`${n} 人`, `${n}`);
    return yen(n);
  }

  /** 開いた行の詳しい中身: 規模と方針・売上・内訳・従業員と商圏・入る */
  private detail(item: HTMLElement, e: Entity, v: RankingView, prev: Entity | undefined) {
    const box = el("div", "ranking-detail", "", item);
    const solo = e.kind === "player";
    if (e.kind === "player") {
      line(box, L("形", "Type"), e.id === SELF ? L("個人（あなた）", "Solo (you)") : L("個人の配達員", "Solo courier"));
    } else {
      const inf = v.info.get(e.id);
      line(box, L("規模", "Size"), tr(KIND_LABELS[e.kind]));
      line(box, L("業態", "Line"), tr(LINE_LABELS[e.line]));
      if (inf) line(box, L("方針", "Strategy"), tr(POLICY_LABELS[inf.policy]));
      if (inf?.focus) line(box, L("得意", "Focus"), tr(inf.focus));
      if (inf?.temper) line(box, L("気質", "Style"), tr(inf.temper));
      line(box, "営業所", L(`${inf?.depots ?? 0} か所`, `${inf?.depots ?? 0}`));
      if (inf?.price) line(box, L("値段", "Price"), inf.price);
    }
    el("div", "ranking-sub", "売上", box);
    line(box, L("1 週", "1 wk"), yen(e.salesWeek));
    line(box, L("1 か月", "1 mo"), yen(e.salesMonth));
    // 1 か月の内訳（業態ごと。運輸・長距離がある業者だけ）
    if (e.byLine.island.month > 0 || e.byLine.long.month > 0) {
      el("div", "ranking-sub", L("1 か月の内訳", "1 mo by line"), box);
      const total = Math.max(1, e.salesMonth);
      meter(box, "町の配達", e.byLine.town.month / total, yen(e.byLine.town.month), "accent");
      if (e.byLine.island.month > 0) meter(box, "島内の運輸", e.byLine.island.month / total, yen(e.byLine.island.month), "good");
      if (e.byLine.long.month > 0) meter(box, "長距離", e.byLine.long.month / total, yen(e.byLine.long.month), "warn");
    }
    if (!solo || e.id === SELF) {
      el("div", "ranking-sub", L("人と商圏", "Staff and territory"), box);
      line(box, "従業員", L(`${e.staff} 人`, `${e.staff}`));
      const dArea = prev ? e.area - prev.area : e.area;
      line(box, "商圏", L(`${ha(e.area)}（${e.chomes} 丁目）`, `${ha(e.area)} (${e.chomes} blocks)`));
      line(box, L("昨日から", "Since yesterday"), `${dArea >= 0 ? "+" : "−"}${ha(Math.abs(dArea))}`, dArea > 0 ? "good" : dArea < 0 ? "bad" : "plain");
    }
    // スカウト: 見せるのは成績だけ（能力の値は出さない）
    const sc = v.scouts?.get(e.id);
    if (sc) {
      line(box, L("来た日", "Days out"), L(`1 か月に ${sc.days} 日`, `${sc.days} of 28 days`));
      const b = h("button", "btn ranking-join", L(`スカウトする（日給 ${sc.wage.toLocaleString("ja-JP")} 円）`, `Scout (¥${sc.wage.toLocaleString("en-US")}/day)`), box) as HTMLButtonElement;
      b.type = "button";
      b.disabled = !!sc.why;
      if (sc.why) el("div", "ranking-sub", tr(sc.why), box);
      b.addEventListener("click", () => this.onScout(e.name));
    }
    if (!solo && !v.owns && v.join !== false) {
      const join = h("button", "btn ranking-join", e.id === v.company ? L("やめる", "Leave") : "入る", box);
      join.type = "button";
      join.addEventListener("click", () => this.onJoin(e.id === v.company ? null : e.id));
    }
  }
}
