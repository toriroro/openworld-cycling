// 経営の画面（配達の草案 21 章、D4。見た目は 32 章）: 開業、収支、配達員（応募から雇う）、乗り物、営業所、値段、畳む。
// 上に数字の札、項目はカード（見出し・右の値・小さな札・補足・釦）、収支は日ごとの棒グラフ、配達員の速さ・開業の条件は棒。
// 計算は src/shared/economy.ts の純粋な関数。この画面は表示と操作だけ。文言は操作・状態・事実情報だけ。

import { askConfirm, gainLine, payLine } from "./confirm.ts";
import {
  applicants,
  buyCheck,
  buyDepot,
  buyOffers,
  buyVehicle,
  depotPriceCheck,
  fameOf,
  flyerCheck,
  flyerOn,
  HANDS,
  priceOf,
  putFlyer,
  setDepotPrice,
  vacantList,
  CARRIER_FACTOR,
  reachOf,
  CARRIER_PRICE,
  chomeInfo,
  closeDepot,
  type Company,
  type Crew,
  crewPlan,
  DRIVE_CARRY,
  drivesFleet,
  type DriveKind,
  DEPOT_OPEN,
  depotCheck,
  depotPrice,
  dismiss,
  estimate,
  hireDelta,
  BALANCE,
  giveCarrier,
  hire,
  KIND_LABELS,
  kindOf,
  cleanName,
  NAME_MAX,
  nameCheck,
  nameChoices,
  OPEN_DELIVERED,
  OPEN_MONEY,
  openCheck,
  openDepot,
  PRICE_MAX,
  PRICE_MIN,
  PRICE_STEP,
  sellVehicle,
  setPrice,
  TRUCK_KINDS,
  vehicleCheck,
  VEHICLE_KINDS,
  VEHICLES,
  isleCheck,
  isleCtx,
  setIsleCars,
  AREA,
  areaCheck,
  areaOf,
  setArea,
  DIRECT_MAX,
  isFull,
  moveCheck,
  moveCrew,
  partCheck,
  partSeat,
  teamsOf,
} from "../shared/economy.ts";
import { adsNow, callCheck, callInterview, FULL, fullApplicants, fullLeft, type Resume, resumeOf } from "../shared/staff.ts";
import { ISLAND_AREAS } from "../shared/areas.ts";
import {
  addTruck,
  bidCheck,
  bidContract,
  cancelContract,
  canRenew,
  contractEnd,
  contractEstimate,
  contractMax,
  type FreightDest,
  freightCheck,
  freightOffers,
  type FreightSummary,
  removeTruck,
  renewContract,
  rivalBids,
  truckCheck,
  truckFor,
  freeTruckFor,
  trucksNeeded,
  truckState,
} from "../shared/freight.ts";
import { awardOf, BID_RATIOS, offerBase } from "../shared/hauls.ts";
import { L, nm, tr, yen as yenOf } from "../shared/i18n.ts";
import { ISLE, ISLE_CARS, isleAllocate, isleCap, isleCarsOf, isleShippers, shipperLabel, tiesOf } from "../shared/isle.ts";
import { CLOSE_GAP, closeFights, newsAgo, newsLines, newsText, rivalLine } from "../shared/news.ts";
import { DAY_MS, WEEKDAYS, worldDay } from "../shared/world/weather.ts";
import type { Market } from "../sim/market.ts";
import { bars, chip, kpi, kpis, meter, progress, section, type Tone } from "./widgets.ts";
import { TurfMap, type TurfView } from "./turf-map.ts";
import { crewName } from "../shared/crew-looks.ts";
import { CREW_WORK, crewSpots } from "../shared/crew-work.ts";
import { crewFaceImage, crewFaceSvg } from "./crew-face.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

const yen = (n: number) => yenOf(Math.round(n));
const signedN = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(Math.round(n))}`;
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${yen(Math.abs(Math.round(n)))}`;
const ha = (m2: number) => `${(m2 / 10000).toFixed(1)} ha`;
const weekday = (day: number) => WEEKDAYS[day - Math.floor(day / 7) * 7];
/** 曜日の英語（Mon など。日本語の時は使わない） */
const wdEn = (day: number) => tr(`${weekday(day)}曜`);
/** 件数（英語は数だけ） */
const cnt = (n: number | string) => L(`${n} 件`, `${n}`);
/** 便の行き先・荷・荷主 */
const haulTitle = (town: string, cargo: string, shipper: string) => L(`${town}へ ${cargo}（${shipper}）`, `${tr(cargo)} to ${nm(town)} (${tr(shipper)})`);

/** 画面を開いている間、操作のたびに読み直す今の様子 */
export interface CompanyContext {
  market: Market;
  /** 世界の今日（日の通し番号） */
  today: number;
  /** 所持金（経営していない時） */
  money: number;
  delivered: number;
  /** 今いる丁目（配達の範囲の外なら null） */
  here: string | null;
  /** 今の時刻（Unix ミリ秒） */
  now: number;
  /** 長距離の便の行き先（本店からの道。調べている間は null） */
  dests: FreightDest[] | null;
  /** 業態の段（開放の草案）。無ければ運輸・便のタブを隠す */
  lines?: boolean;
}

export type CompanyTab = "ledger" | "crew" | "vehicles" | "depots" | "turf" | "isle" | "freight";
type Tab = CompanyTab;
const TABS: [Tab, string, string][] = [
  ["ledger", "収支", "Ledger"],
  ["crew", "配達員", "Couriers"],
  ["vehicles", "乗り物", "Vehicles"],
  ["depots", "営業所", "Depots"],
  ["turf", "商圏", "Territory"],
  ["isle", "運輸", "Transport"],
  ["freight", "便", "Freight"],
];
/** 現実の時間の長さ（分・時間） */
const span = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? L(`${m} 分`, `${m} min`) : L(`${Math.floor(m / 60)} 時間 ${m - Math.floor(m / 60) * 60} 分`, `${Math.floor(m / 60)} h ${m - Math.floor(m / 60) * 60} min`);
};

export class CompanyPanel {
  readonly root: HTMLElement;
  private title: HTMLElement;
  private note: HTMLElement;
  private tabs: HTMLElement;
  private list: HTMLElement;
  private tab: Tab = "ledger";
  private ctx: (() => CompanyContext | null) | null = null;
  private pickedName: string | null = null;
  /** 留守の間の便（開いた時に便の画面の上に出す。22.1 の 46） */
  away: FreightSummary | null = null;
  /** 廃業・畳んだ時の知らせ（次に開業の画面を出す時に見せる） */
  closedNote = "";
  /** 経営の形を変えた（保存・地図の描き直し） */
  onChange: () => void = () => {};
  /** 開業する（名前と今いる丁目） */
  onOpen: (name: string, chome: string) => void = () => {};
  /** 畳む */
  onWindUp: () => void = () => {};
  /** 自分で乗る車を決める（null で自転車に戻る）。できなければ理由（配達の草案 33 章） */
  onDrive: (k: DriveKind | null) => string | null = () => null;
  /** 今乗っている車で同時に持てる注文の数（荷室の棚の分も。D7c） */
  carryNow: () => number = () => 0;
  private driveNote = "";
  /** 商圏のタブの地図の見え方と選んだ丁目（描き直しても同じ所を出す） */
  private turfView: TurfView | null = null;
  private turfSel: number | null = null;
  /** 商圏のタブに入った（最初の描画で地図の上まで送る） */
  private turfEnter = false;
  /** 配達員のタブ: 働く辺りを指示する相手（配達員の id、"all" は全員）、地図の見え方、指示の結果の知らせ（2026-12-04） */
  private areaWho = "all";
  private crewView: TurfView | null = null;
  private areaNote = "";
  /** 応募の札（アルバイト・正社員）と、開いている履歴書（雇用の草案 5・6 章） */
  private appTab: "part" | "full" = "part";
  private resumeOpen: string | null = null;
  /** 正社員を面接に呼んだ（案内を出す） */
  onCalled: () => void = () => {};
  private shownTab: Tab | null = null;

  constructor() {
    this.root = h("div", "stamp-book ranking company hidden");
    document.body.appendChild(this.root);
    const head = h("div", "stamp-head", "", this.root);
    this.title = h("div", "stamp-title", "経営", head);
    const close = h("button", "btn", "閉じる", head);
    close.type = "button";
    close.addEventListener("click", () => this.close());
    this.note = h("div", "ranking-note company-note", "", this.root);
    this.tabs = h("div", "ranking-tabs", "", this.root);
    for (const [k, ja, en] of TABS) {
      const b = h("button", "btn ranking-tab", L(ja, en), this.tabs);
      b.type = "button";
      b.dataset.key = k;
      b.addEventListener("click", () => {
        this.tab = k;
        this.render();
      });
    }
    this.list = h("div", "stamp-list ranking-list", "", this.root);
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  open(ctx: () => CompanyContext | null, tab?: Tab) {
    this.ctx = ctx;
    if (tab) this.tab = tab;
    this.render();
    this.root.classList.remove("hidden");
    // 開くたびに上から見せる（前に送った位置を残さない。隠れている間は送れないので、出してから）
    this.list.scrollTop = 0;
  }

  close() {
    this.root.classList.add("hidden");
    this.shownTab = null;
    this.away = null;
  }

  /** 次に配達員のタブを開いた時の応募の札（職業安定所の「応募を見る」） */
  showApplicants(kind: "part" | "full") {
    this.appTab = kind;
    this.resumeOpen = null;
  }

  /** 便の画面を開いていれば描き直す（トラックの様子） */
  refreshFreight() {
    if (this.isOpen && this.tab === "freight") this.render();
  }

  /** 開いていれば描き直す（世界の日が変わった時など） */
  refresh() {
    if (this.isOpen) this.render();
  }

  private changed() {
    this.onChange();
    this.render();
  }

  private button(parent: HTMLElement, label: string, onClick: () => void, disabled = false) {
    const b = h("button", "btn", label, parent);
    b.type = "button";
    b.disabled = disabled;
    b.addEventListener("click", onClick);
    return b;
  }

  /** カード: 見出し・右の値・小さな札・補足の行・釦の並び（釦の並びを返す） */
  private item(name: string, meta: string[], swatch?: string, opt: { right?: string; tone?: Tone; chips?: [string, Tone?][]; parent?: HTMLElement; face?: string; label?: string } = {}) {
    const card = h("div", "w-card company-card", "", opt.parent ?? this.list);
    const head = h("div", "w-card-head", "", card);
    if (swatch) h("span", "ranking-swatch", "", head).style.background = swatch;
    // 配達員の顔（SVG。中身は crew-face.ts が作った物だけ）
    if (opt.face) h("span", "crew-face", "", head).innerHTML = opt.face;
    const title = h("span", "w-card-title", name, head);
    if (opt.label) h("span", "crew-label", opt.label, title);
    if (opt.right) h("span", `w-card-right tone-${opt.tone ?? "plain"}`, opt.right, head);
    if (opt.chips?.length) {
      const row = h("div", "company-chips", "", card);
      for (const [t, tone] of opt.chips) chip(row, tr(t), tone ?? "plain");
    }
    for (const m of meta) if (m) h("div", "w-note company-meta", m, card);
    return h("div", "w-card-actions", "", card);
  }

  /**
   * 値段ごとの今日の見込み（2026-12-04 のユーザーの指摘「1 件あたりの価格がどう効いているか分かりづらい」）。
   * 今の値段の前後 2 段と、利益のいちばん多い値段を並べる。行を押すとその値段にする。見込みは estimate（1 回 2ms ほど）
   */
  private priceTable(ctx: CompanyContext, c: Company, card: HTMLElement) {
    const m = ctx.market;
    const rows: { p: number; served: number; lost: number; revenue: number; profit: number }[] = [];
    for (let p = PRICE_MIN; p <= PRICE_MAX; p += PRICE_STEP) {
      const e = estimate(m.arena, m.state, c, ctx.today, { ...c, price: p });
      rows.push({ p, served: e.served, lost: e.lost, revenue: e.revenue, profit: e.revenue - e.cost });
    }
    const best = rows.reduce((a, b) => (b.profit > a.profit ? b : a));
    const at = Math.max(0, rows.findIndex((r) => r.p >= c.price));
    const from = Math.max(0, Math.min(rows.length - 5, at - 2));
    const shown = rows.slice(from, from + 5);
    if (!shown.includes(best)) shown.push(best);
    shown.sort((a, b) => a.p - b.p);
    const now = rows[at];
    const lost = now && now.lost >= 1;
    h(
      "div",
      "w-note company-meta",
      lost
        ? L(`今の値段では運びきれない注文が ${Math.round(now.lost)} 件ある。上げても運ぶ件数は減りにくく、1 件の売上が増える`, `${Math.round(now.lost)} orders overflow at this price. Raising it barely lowers deliveries and earns more per order`)
        : L("配達員に空きがある。下げると取れる注文が増え、上げると減る", "Couriers have spare capacity. Lower price wins more orders, higher wins fewer"),
      card,
    );
    // 表は見込み（2026-12-05 のユーザーの指定）: 表の上で、締めた日の結果とずれることを先に書く
    h("div", "price-caption", L("値段ごとの 1 日の見込み（締めた日の結果ではない）", "Estimated per day at each price (not actual results)"), card);
    const table = h("div", "price-table", "", card);
    const head = h("div", "price-row price-head", "", table);
    for (const t of [L("値段", "Price"), L("運ぶ", "Orders"), L("あふれ", "Overflow"), L("売上", "Sales"), L("利益", "Profit")]) h("span", "", t, head);
    for (const r of shown) {
      const row = h("button", `price-row${r.p === c.price ? " now" : ""}${r === best ? " best" : ""}`, "", table) as HTMLButtonElement;
      h("span", "", yen(r.p), row);
      h("span", "", cnt(Math.round(r.served)), row);
      h("span", r.lost >= 1 ? "tone-bad" : "", cnt(Math.round(r.lost)), row);
      h("span", "", yen(Math.round(r.revenue)), row);
      h("span", r.profit >= 0 ? "tone-good" : "tone-bad", signed(Math.round(r.profit)), row);
      row.disabled = r.p === c.price;
      row.onclick = () => {
        setPrice(c, r.p);
        this.changed();
      };
    }
    h("div", "w-note company-meta", L("今の配達員・乗り物・ほかの業者の値段で計算した見込み。実際の件数・売上・利益は、その日の注文やほかの業者の動きで変わる。行を押すとその値段にする。黄色の枠が見込みの利益のいちばん多い値段", "An estimate from current couriers, vehicles and rival prices. Actual orders, sales and profit change with each day's demand and rivals' moves. Tap a row to set it. Yellow outline: highest estimated profit"), card);
  }

  /**
   * 働く辺りの指示（2026-12-04 のユーザーの指定「配達員にどのエリア周辺で仕事するようにマップ上を指して指示。個別指示と全体指示」）:
   * 上の札で「全員」か配達員を選び、地図の丁目を押すと、その辺りで働く。指示を変えた時は今日の見込みの変わり方を出す
   */
  private renderAreas(ctx: CompanyContext, c: Company, crew: Crew[]) {
    const m = ctx.market;
    const s = m.state;
    if (this.areaWho !== "all" && !crew.some((x) => x.id === this.areaWho)) this.areaWho = "all";
    this.sub(L("働く辺り", "Work areas"));
    const who = h("div", "area-who", "", this.list);
    const pick = (id: string, label: string, face?: string) => {
      const b = h("button", `area-who-btn${this.areaWho === id ? " on" : ""}`, "", who) as HTMLButtonElement;
      if (face) h("span", "crew-face", "", b).innerHTML = face;
      h("span", "", label, b);
      b.onclick = () => {
        this.areaWho = id;
        this.areaNote = "";
        this.changed();
      };
    };
    pick("all", L("全員", "Everyone"));
    for (const x of crew) {
      const n = crewName(s.seed, x.id);
      pick(x.id, L(n.ja.split(" ")[0], n.en.split(" ")[0]), crewFaceSvg(s.seed, x.id, c.color));
    }
    const sel = this.areaWho === "all" ? null : crew.find((x) => x.id === this.areaWho) ?? null;
    const now = sel ? areaOf(c, sel) : c.area ?? null;
    const selName = sel ? L(crewName(s.seed, sel.id).ja, crewName(s.seed, sel.id).en) : L("全員", "Everyone");
    const spots = crewSpots(m.arena, c, ctx.today, ctx.now, s.seed);
    h(
      "div",
      "w-note company-meta",
      `${spots.some((p) => p.off) ? L(`今は休み（働くのは ${CREW_WORK.from}〜${CREW_WORK.to} 時）。`, `Off duty now (works ${CREW_WORK.from}:00–${CREW_WORK.to}:00). `) : ""}${selName}: ${now ? L(`${now}の辺りで働く`, `works around ${nm(now)}`) : L("営業所の周りで働く", "works around the depots")}${sel && !sel.area && c.area ? L("（全員の指示）", " (everyone's order)") : ""}。${L("地図の丁目を押すとその辺りに指示する", "Tap a block on the map to send them there")}`,
      this.list,
    );
    const plan = crewPlan(c, ctx.today);
    const reach = reachOf(c.policy) * plan.reach;
    const at = (n: string) => m.arena.chomes[m.arena.index.get(n) ?? -1];
    const areas = new Map<string, number>();
    for (const x of crew) {
      const a = areaOf(c, x);
      if (a) areas.set(a, (areas.get(a) ?? 0) + 1);
    }
    const map = new TurfMap(
      this.list,
      {
        arena: m.arena,
        now: m.now,
        version: m.version,
        mine: c.id,
        depots: c.depots.flatMap((d) => {
          const p = at(d);
          return p ? [{ x: p.x, z: p.z, color: c.color, mine: true }] : [];
        }),
        rings: c.depots.flatMap((d) => {
          const p = at(d);
          return p ? [{ x: p.x, z: p.z, reach: AREA.range, flyer: 0 }] : [];
        }),
        marks: [],
        crew: spots.filter((p) => !p.off).map((p) => ({ x: p.x, z: p.z, img: crewFaceImage(s.seed, p.id, c.color), color: c.color, sel: this.areaWho === "all" || p.id === this.areaWho })),
        areas: [...areas].flatMap(([n, k]) => {
          const p = at(n);
          const mine = sel ? areaOf(c, sel) === n : c.area === n;
          return p ? [{ x: p.x, z: p.z, r: reach * AREA.reach, label: L(`${n}（${k} 人）`, `${nm(n)} (${k})`), sel: mine }] : [];
        }),
      },
      this.crewView,
    );
    map.root.classList.add("area-map");
    // 配達員の位置は時刻で動くので、出している間は 2 秒ごとに描き直す
    const live = () => {
      if (!map.root.isConnected) return;
      const now = (ctx.now ?? Date.now()) + (Date.now() - drawnAt);
      map.setCrew(crewSpots(m.arena, c, ctx.today, now, s.seed).filter((p) => !p.off).map((p) => ({ x: p.x, z: p.z, img: crewFaceImage(s.seed, p.id, c.color), color: c.color, sel: this.areaWho === "all" || p.id === this.areaWho })));
      setTimeout(live, 2000);
    };
    const drawnAt = Date.now();
    setTimeout(live, 2000);
    map.onView = (v) => (this.crewView = v);
    map.onPick = (i) => {
      if (i === null) return;
      const name = m.arena.chomes[i].name;
      const why = areaCheck(m.arena, c, name);
      if (why) {
        this.areaNote = why;
        this.changed();
        return;
      }
      const before = estimate(m.arena, s, c, ctx.today);
      setArea(m.arena, c, sel ? sel.id : null, name);
      this.areaNote = this.areaDelta(before, estimate(m.arena, s, c, ctx.today));
      this.changed();
    };
    h("div", "w-note turf-legend", L(`点線の白: 指示できる範囲（営業所から ${(AREA.range / 1000).toFixed(1)} km）　黄色: 働く辺り`, `White dotted: range you can assign (${(AREA.range / 1000).toFixed(1)} km from depots)  Yellow: work areas`), this.list);
    if (this.areaNote) h("div", "w-note company-meta area-note", this.areaNote, this.list);
    const act = h("div", "w-card-actions", "", this.list);
    this.button(act, L("営業所の周りに戻す", "Back to depots"), () => {
      const before = estimate(m.arena, s, c, ctx.today);
      setArea(m.arena, c, sel ? sel.id : null, null);
      this.areaNote = this.areaDelta(before, estimate(m.arena, s, c, ctx.today));
      this.changed();
    }, !now);
  }

  /** 指示を変えた時の今日の見込みの変わり方 */
  private areaDelta(a: { served: number; revenue: number; cost: number }, b: { served: number; revenue: number; cost: number }) {
    const pa = Math.round(a.revenue - a.cost);
    const pb = Math.round(b.revenue - b.cost);
    return L(
      `今日の見込み: 運ぶ ${Math.round(a.served)} → ${Math.round(b.served)} 件、利益 ${signed(pa)} → ${signed(pb)}`,
      `Today's estimate: orders ${Math.round(a.served)} → ${Math.round(b.served)}, profit ${signed(pa)} → ${signed(pb)}`,
    );
  }

  /** 見出し（小さな欄の題） */
  private sub(text: string) {
    h("div", "company-sub", text, this.list);
  }

  private render() {
    const ctx = this.ctx?.();
    if (!ctx) return;
    const c = ctx.market.own();
    // 名前を入れている間に日が変わって描き直しても、入れる欄から外さない
    const typing = document.activeElement instanceof HTMLInputElement && document.activeElement.classList.contains("company-name-input");
    this.list.replaceChildren();
    this.tabs.classList.toggle("hidden", !c);
    if (!c) {
      this.renderOpen(ctx);
      if (typing) this.list.querySelector<HTMLInputElement>(".company-name-input")?.focus();
    } else this.renderOwn(ctx, c);
  }

  // ---- 開業の前 ----

  private renderOpen(ctx: CompanyContext) {
    const m = ctx.market;
    const s = m.state;
    const joined = s.player.company ? s.companies.find((x) => x.id === s.player.company) : null;
    const ready = ctx.money >= OPEN_MONEY && ctx.delivered >= OPEN_DELIVERED;
    this.title.textContent = tr("開業");
    this.note.textContent = [this.closedNote, L(`段 ${joined ? `アルバイト（所属 ${joined.name}）` : "個人"}`, `Stage ${joined ? `Part-time (${nm(joined.name)})` : "Solo"}`)].filter(Boolean).join("\n");
    const cond = section(this.list, tr("開業の条件"), ready ? L("満たした", "Met") : L("両方を満たすと開業できる", "Meet both to start"));
    progress(cond, tr("所持金"), ctx.money, OPEN_MONEY, (n) => yen(n));
    progress(cond, tr("届けた件数"), ctx.delivered, OPEN_DELIVERED, (n) => cnt(Math.round(n)));
    h("div", "w-note", L("開業すると、今いる丁目に営業所を 1 か所開き（費用なし）、所持金がすべて業者の資金になる", "Starting opens a depot in your current block (free) and moves all your money into the company"), cond);
    if (!ready) {
      this.renderPerks();
      return;
    }
    const info = ctx.here ? chomeInfo(m.arena, s, ctx.here, null) : null;
    this.item(this.hereTitle(ctx.here), info ? [info.nearest ? this.nearestLine(info.nearest) : L("近いほかの営業所 無し", "No other depot nearby")] : [], undefined, info ? { right: L(`注文 約 ${info.base.toFixed(1)} 件/日`, `~${info.base.toFixed(1)} orders/day`), chips: [["平日の見込み"]] } : {});
    // 名前: 自分で入れる。候補の造語を押すと欄に入る（配達の草案 36 の決め直し）
    const names = nameChoices(s, ctx.today);
    if (this.pickedName === null) this.pickedName = names[0] ?? "";
    this.sub(L(`名前（${NAME_MAX} 文字まで）`, `Name (up to ${NAME_MAX} characters)`));
    const input = h("input", "company-name-input", "", this.list) as HTMLInputElement;
    input.type = "text";
    input.value = this.pickedName;
    input.maxLength = NAME_MAX * 2;
    input.autocomplete = "off";
    input.enterKeyHint = "done";
    input.setAttribute("aria-label", L("業者の名前", "Company name"));
    const row = h("div", "company-names", "", this.list);
    h("span", "company-names-label", L("候補", "Ideas"), row);
    for (const n of names) {
      const b = this.button(row, n, () => {
        this.pickedName = n;
        input.value = n;
        update();
      });
      b.classList.add("ranking-tab", "company-name-idea");
    }
    const act = h("div", "company-open", "", this.list);
    const go = this.button(act, ctx.here ? L(`${ctx.here}で開業する`, `Start at ${nm(ctx.here)}`) : L("開業する", "Start"), () => {
      if (!ctx.here || nameCheck(s, this.pickedName ?? "")) return;
      const name = cleanName(this.pickedName ?? "");
      const here = ctx.here;
      askConfirm(
        {
          title: L(`${here}で「${name}」を開業する`, `Start "${name}" at ${nm(here)}`),
          lines: [L(`所持金 ${yen(Math.round(ctx.money))} が業者の資金になる`, `Your ${yen(Math.round(ctx.money))} becomes company funds`), joined ? L(`${joined.name}をやめる`, `You leave ${nm(joined.name)}`) : ""],
          ok: L("開業する", "Start"),
        },
        () => this.onOpen(name, here),
      );
    });
    const why = h("div", "stamp-meta", "", act);
    if (joined) h("div", "stamp-meta", L(`開業すると ${joined.name}をやめる`, `Starting a company leaves ${nm(joined.name)}`), act);
    const update = () => {
      const bad = openCheck(m.arena, s, ctx.here, ctx.money, ctx.delivered) ?? nameCheck(s, this.pickedName ?? "");
      go.disabled = !!bad;
      why.textContent = bad ?? "";
      for (const b of row.querySelectorAll<HTMLButtonElement>(".company-name-idea")) b.classList.toggle("selected", b.textContent === cleanName(this.pickedName ?? ""));
    };
    input.addEventListener("input", () => {
      this.pickedName = input.value;
      update();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") input.blur();
    });
    update();
  }

  /** 開業の前: 開業するとできること（事実と数値。配達の草案 38.6 の文言の規則） */
  private renderPerks() {
    const box = section(this.list, L("開業するとできること", "After you start"));
    const [mid, large] = BALANCE.kindStaff;
    const rows: [string, string][] = [
      [L("配達員を雇う", "Hire couriers"), L("営業所の周りの注文を配達員が運ぶ。売上は業者の資金に入る（走っていない間も締める）", "Couriers deliver orders around your depots. Sales go to the company, even while you're not riding")],
      [L("営業所を増やす", "Open more depots"), L(`1 か所 ${yen(DEPOT_OPEN)}。近い丁目ほど注文が取りやすい`, `${yen(DEPOT_OPEN)} each. Nearby blocks are easier to win`)],
      [L("値段・チラシ", "Price and flyers"), L(`値段は ${PRICE_MIN}〜${PRICE_MAX} 円。チラシは ${yen(HANDS.flyerPrice)} で ${HANDS.flyerDays} 日、取りやすさ ${HANDS.flyerFactor} 倍`, `Price ¥${PRICE_MIN}–${PRICE_MAX}. Flyers ${yen(HANDS.flyerPrice)} for ${HANDS.flyerDays} days, ×${HANDS.flyerFactor} pull`)],
      [L("乗り物を買う", "Buy vehicles"), L("配達員に渡すと、1 日に運べる件数と届く距離が増える", "Give them to couriers to carry more and reach farther")],
      [L("商圏", "Territory"), L(`配達の件数が 1 位の丁目を持つ。持っている丁目は取りやすさ +${Math.round((HANDS.homeFactor - 1) * 100)}%`, `Own the blocks where you deliver the most. Owned blocks get +${Math.round((HANDS.homeFactor - 1) * 100)}% pull`)],
      [L(`中堅（配達員 ${mid} 人）`, `Mid-size (${mid} couriers)`), L("長距離の便・島内の運輸・営業所ごとの値段・営業所を買う", "Long-haul runs, island transport, per-depot prices, buying depots")],
      [L(`大手（配達員 ${large} 人）`, `Large (${large} couriers)`), L("10 トントラック", "10-ton trucks")],
    ];
    for (const [title, text] of rows) this.item(title, [text], undefined, { parent: box });
    h("div", "w-note", L("開業の後も、自分で走って届けられる。期限内に届けた丁目は取りやすくなる", "You can still ride and deliver yourself. On-time deliveries make that block easier to win"), box);
  }

  /** 「今いる丁目 …」 */
  private hereTitle(here: string | null) {
    return L(`今いる丁目 ${here ?? "配達の範囲の外"}`, `Current block ${here ? nm(here) : tr("配達の範囲の外")}`);
  }

  /** 「近いほかの営業所 …」 */
  private nearestLine(n: { name: string; m: number }) {
    return L(`近いほかの営業所 ${n.name} ${Math.round(n.m)} m`, `Nearest other depot ${nm(n.name)} ${Math.round(n.m)} m`);
  }

  // ---- 経営 ----

  private renderOwn(ctx: CompanyContext, c: Company) {
    const m = ctx.market;
    const ent = m.now.entities.find((e) => e.id === c.id);
    this.title.textContent = nm(c.name);
    // 次に抜く相手・接戦と、自分に関わる速報の新しい 2 行（経営と縄張り争いの草案 4.2・6 章）
    this.note.textContent = [rivalLine(m.arena, m.now, c.id), ...newsLines(m.state, ctx.today, 2, true).map((n) => `${n.ago}  ${n.text}`)].filter(Boolean).join("\n");
    // 上の数字の札: 資金・今日の見込みの利益・配達員と段・商圏
    const e = estimate(m.arena, m.state, c, ctx.today);
    const k = kpis(this.list);
    k.classList.add("company-kpis");
    kpi(k, tr("資金"), yen(c.cash), L(`信頼 ${c.trust.toFixed(2)}`, `Trust ${c.trust.toFixed(2)}`), c.cash < 0 ? "bad" : "accent");
    // 島内の運輸の運賃も足す（車と運転手の費用は町の費用に入っている。業態の草案 B-2）
    const isleSales = isleCarsOf(c) ? (isleAllocate(m.arena, m.state, isleCtx()).by.get(c.id)?.sales ?? 0) : 0;
    const est = e.revenue + isleSales - e.cost;
    kpi(k, this.todayEst(ctx.today), signed(est), L(`売上 ${yen(e.revenue + isleSales)}${isleSales ? `（運輸 ${yen(isleSales)}）` : ""}`, `Sales ${yen(e.revenue + isleSales)}${isleSales ? ` (transport ${yen(isleSales)})` : ""}`), est >= 0 ? "good" : "bad");
    kpi(k, L("配達員", "Couriers"), L(`${c.staff} 人`, `${c.staff}`), tr(KIND_LABELS[kindOf(c.staff)]));
    // 商圏の札を押すと商圏のタブ（経営と縄張り争いの草案 19.3）
    const turf = kpi(k, tr("商圏"), L(`${ent?.chomes ?? 0} 丁目`, `${ent?.chomes ?? 0} blocks`), ha(ent?.area ?? 0));
    turf.classList.add("w-kpi-link");
    turf.setAttribute("role", "button");
    turf.tabIndex = 0;
    const toTurf = () => {
      this.tab = "turf";
      this.render();
    };
    turf.addEventListener("click", toTurf);
    turf.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") toTurf();
    });
    // 運輸・便は業態の段から（開放の草案）
    if (!ctx.lines && (this.tab === "isle" || this.tab === "freight")) this.tab = "ledger";
    for (const b of this.tabs.children) {
      const k = (b as HTMLElement).dataset.key;
      (b as HTMLElement).classList.toggle("selected", k === this.tab);
      (b as HTMLElement).classList.toggle("hidden", !ctx.lines && (k === "isle" || k === "freight"));
    }
    const was = this.shownTab;
    this.shownTab = this.tab;
    if (this.tab === "turf") this.turfEnter ||= was !== "turf";
    if (this.tab === "ledger") this.renderLedger(ctx, c);
    else if (this.tab === "crew") this.renderCrew(ctx, c);
    else if (this.tab === "vehicles") this.renderVehicles(ctx, c);
    else if (this.tab === "freight") this.renderFreight(ctx, c);
    else if (this.tab === "isle") this.renderIsle(ctx, c);
    else if (this.tab === "turf") this.renderTurf(ctx, c);
    else this.renderDepots(ctx, c);
  }

  /** 「今日（月）の見込み」 */
  private todayEst(day: number) {
    return L(`今日（${weekday(day)}）の見込み`, `Today (${wdEn(day)}) estimate`);
  }

  private renderLedger(ctx: CompanyContext, c: Company) {
    const m = ctx.market;
    const e = estimate(m.arena, m.state, c, ctx.today);
    // 今日の見込み（今の形で 1 日分）
    const today = section(this.list, this.todayEst(ctx.today), tr("世界の 1 日の終わりに締める"));
    const tk = kpis(today);
    kpi(tk, tr("運ぶ件数"), cnt(Math.round(e.served)), L(`場の注文の ${((e.served / Math.max(1, e.demand)) * 100).toFixed(1)}%`, `${((e.served / Math.max(1, e.demand)) * 100).toFixed(1)}% of all orders`));
    kpi(tk, tr("あふれ"), cnt(Math.round(e.lost)), tr("運びきれない注文"), e.lost > 0 ? "bad" : "plain");
    kpi(tk, tr("売上"), yen(e.revenue));
    kpi(tk, tr("費用"), yen(e.cost));
    // この 7 日の利益
    const ledger7 = [...(c.ledger ?? [])].slice(-7);
    if (ledger7.length) {
      const chart = section(this.list, tr("締めた日の利益"), L(`${ledger7.length} 日`, `${ledger7.length} days`));
      const profit = (l: (typeof ledger7)[number]) => l.sales + l.own + l.fsales + (l.isales ?? 0) - (l.wages + l.depots + l.vehicles + l.dist + l.fuel + l.fee);
      bars(chart, ledger7.map(profit), ledger7.map((l) => L(weekday(l.day), wdEn(l.day))), (v) => L(`${v >= 0 ? "" : "−"}${Math.abs(Math.round(v / 1000))}千`, `${v >= 0 ? "" : "−"}${Math.abs(Math.round(v / 1000))}k`));
    }
    const pr = this.item("値段 1 件", [L(`${yen(PRICE_MIN)}〜${yen(PRICE_MAX)}。高いほど取れる注文が減る`, `${yen(PRICE_MIN)}–${yen(PRICE_MAX)}. Higher price, fewer orders`), c.prices && Object.keys(c.prices).length ? "営業所ごとの値段を決めた営業所は、その値段（営業所のタブ）" : ""], undefined, { right: yen(c.price), tone: "accent" });
    this.button(pr, "−", () => {
      setPrice(c, c.price - PRICE_STEP);
      this.changed();
    }, c.price <= PRICE_MIN);
    this.button(pr, "+", () => {
      setPrice(c, c.price + PRICE_STEP);
      this.changed();
    }, c.price >= PRICE_MAX);
    this.priceTable(ctx, c, pr.parentElement!);
    this.sub("締めた日");
    const ledger = [...(c.ledger ?? [])].reverse().slice(0, 7);
    if (!ledger.length) h("div", "stamp-empty", "締めた日はまだ無い", this.list);
    for (const l of ledger) {
      const cost = l.wages + l.depots + l.vehicles + l.dist + l.fuel + l.fee;
      const sales = l.sales + l.own + l.fsales + (l.isales ?? 0);
      this.item(
        L(`${weekday(l.day)}曜`, wdEn(l.day)),
        [
          L(
            `売上 ${yen(sales)}（配達員 ${l.served} 件 ${yen(l.sales)}、自分 ${l.ownCount} 件 ${yen(l.own)}${l.isales ? `、運輸 ${l.iloads ?? 0} 件 ${yen(l.isales)}` : ""}${l.trips || l.dropped ? `、便 ${l.trips} 便 ${yen(l.fsales)}` : ""}）`,
            `Sales ${yen(sales)} (couriers ${l.served}, ${yen(l.sales)}; you ${l.ownCount}, ${yen(l.own)}${l.isales ? `; transport ${l.iloads ?? 0}, ${yen(l.isales)}` : ""}${l.trips || l.dropped ? `; freight ${l.trips} runs, ${yen(l.fsales)}` : ""})`,
          ),
          L(
            `費用 ${yen(cost)}（給料 ${yen(l.wages)}・営業所 ${yen(l.depots)}・乗り物 ${yen(l.vehicles)}・距離 ${yen(l.dist)}${l.fuel ? `・燃料 ${yen(l.fuel)}` : ""}${l.fee ? `・違約金 ${yen(l.fee)}` : ""}）`,
            `Costs ${yen(cost)} (wages ${yen(l.wages)}, depots ${yen(l.depots)}, vehicles ${yen(l.vehicles)}, distance ${yen(l.dist)}${l.fuel ? `, fuel ${yen(l.fuel)}` : ""}${l.fee ? `, penalties ${yen(l.fee)}` : ""})`,
          ),
          L(`締めた後の資金 ${yen(l.cash)}`, `Funds after close ${yen(l.cash)}`),
        ],
        undefined,
        { right: signed(sales - cost), tone: sales - cost >= 0 ? "good" : "bad", chips: [[L(`あふれ ${l.lost} 件`, `Overflow ${l.lost}`), l.lost ? "bad" : "plain"], ...(l.late ? [[L(`便の遅れ ${l.late}`, `Late runs ${l.late}`), "warn"] as [string, Tone]] : []), ...(l.dropped ? [[L(`落とした荷 ${l.dropped}`, `Dropped loads ${l.dropped}`), "bad"] as [string, Tone]] : [])] },
      );
    }
  }

  private renderCrew(ctx: CompanyContext, c: Company) {
    const s = ctx.market.state;
    const plan = crewPlan(c, ctx.today);
    const t = teamsOf(c);
    const ck = kpis(this.list);
    const fulls = t.teams.length;
    kpi(ck, L("配達員", "Couriers"), L(`${plan.slots.length} 人`, `${plan.slots.length}`), [fulls ? L(`正社員 ${fulls} 人`, `Full-time ${fulls}`) : "", plan.drivers.length ? L(`便の運転手 ${plan.drivers.length} 人`, `Freight drivers ${plan.drivers.length}`) : ""].filter(Boolean).join("  "));
    kpi(ck, tr("1 日に運べる"), cnt(Math.round(plan.cap)));
    kpi(ck, tr("給料 1 日"), yen(plan.wages));
    if (plan.idle.length) h("div", "w-note company-meta tone-bad", L(`チームに入っていないアルバイト ${plan.idle.length} 人（日給は掛かるが働いていない）。正社員のチームか自分のチームに空きができると働く`, `${plan.idle.length} part-timers have no team (not working, still paid). Make room in a team or your own team`), this.list);
    if (c.legacy) h("div", "w-note company-meta", L(`前からの配達員は、自分のチームの枠（${DIRECT_MAX} 人）を超えても働く。正社員を雇ってチームに入れ、自分のチームが ${DIRECT_MAX} 人に収まると、ほかの業者と同じ決まりになる`, `Couriers from before still work beyond your own team's ${DIRECT_MAX}. Once full-time staff take them into their teams and yours is down to ${DIRECT_MAX}, the normal rule applies`), this.list);
    if (plan.slots.length) this.renderAreas(ctx, c, plan.slots.map((sl) => sl.crew));
    const slotOf = new Map(plan.slots.map((sl) => [sl.crew.id, sl]));
    const driver = new Set(plan.drivers.map((m) => m.id));
    const firstName = (id: string) => L(crewName(s.seed, id).ja.split(" ")[0], crewName(s.seed, id).en.split(" ")[0]);
    const card = (m: Crew, parent?: HTMLElement) => {
      const sl = slotOf.get(m.id) ?? null;
      const idle = !sl && !driver.has(m.id);
      const bike = sl && (sl.vehicle === "own" || sl.vehicle === "ebike");
      const gear = m.carrier ? L(`リアキャリア${bike ? `（件数 ${CARRIER_FACTOR} 倍）` : ""}`, `Rear rack${bike ? ` (×${CARRIER_FACTOR} orders)` : ""}`) : "背負い鞄";
      const who = crewName(s.seed, m.id);
      const full = isFull(m);
      const team = full ? t.teams.find((x) => x.lead.id === m.id) : null;
      const chips: [string, Tone?][] = [];
      if (full) chips.push([L(`受け持ち ${m.cmd} 人`, `Team of ${m.cmd}`), "accent"], [L(`段取り: 配達件数 +${Math.round((m.prep ?? 0) * 100)}%`, `Planning: deliveries +${Math.round((m.prep ?? 0) * 100)}%`), (m.prep ?? 0) > 0 ? "good" : "plain"], [L(`土地読み ${m.read ?? 0} 段`, `Area sense ${m.read ?? 0}`), (m.read ?? 0) > 0 ? "good" : "plain"]);
      if (sl) chips.push([VEHICLES[sl.vehicle].label, "accent"], [gear], [L(`土地勘 +${Math.round(sl.skill * 100)}%`, `Local knowledge +${Math.round(sl.skill * 100)}%`), sl.skill > 0 ? "good" : "plain"], [areaOf(c, m) ? L(`働く辺り ${areaOf(c, m)}`, `Area ${nm(areaOf(c, m)!)}`) : L("営業所の周り", "Around depots")]);
      else if (driver.has(m.id)) chips.push(["便の運転手", "accent"]);
      else chips.push([L("働いていない（チームに入っていない）", "Not working (no team)"), "bad"]);
      const meta: string[] = [];
      if (sl) meta.push(L(`1 日 ${Math.round(sl.cap)} 件`, `${Math.round(sl.cap)}/day`));
      if (team) meta.push(L(`チーム ${team.members.length}/${m.cmd} 人${m.zone && !c.area ? `。土地読みで${m.zone}の辺りへチームを回している` : ""}`, `Team ${team.members.length}/${m.cmd}${m.zone && !c.area ? `. Area sense: working around ${nm(m.zone)}` : ""}`));
      const act = this.item(L(who.ja, who.en), meta, undefined, {
        parent,
        face: crewFaceSvg(s.seed, m.id, c.color),
        label: full ? L(`正社員 ${m.no}`, `Full-time ${m.no}`) : driver.has(m.id) ? L(`運転手 ${m.no}`, `Driver ${m.no}`) : idle ? L(`アルバイト ${m.no}`, `Part-time ${m.no}`) : L(`アルバイト ${m.no}`, `Part-time ${m.no}`),
        right: L(`日給 ${yen(m.wage)}`, `${yen(m.wage)}/day`),
        chips,
      });
      meter(act.parentElement!, tr("速さ"), m.speed / 1.4, L(`${m.speed.toFixed(2)} 倍`, `×${m.speed.toFixed(2)}`), m.speed >= 1 ? "good" : m.speed >= 0.85 ? "accent" : "warn");
      act.parentElement!.appendChild(act);
      // 組の入れ替え（3.1）: 空きのある所へ移す
      if (!full) {
        const dests: [string | null, string][] = [[null, L("自分のチームへ", "To your team")], ...t.teams.map((x) => [x.lead.id, L(`${firstName(x.lead.id)}のチームへ`, `To ${firstName(x.lead.id)}'s team`)] as [string, string])];
        for (const [lead, label] of dests) {
          if ((m.lead ?? null) === lead && !idle) continue;
          if (moveCheck(c, m.id, lead)) continue;
          this.button(act, label, () => {
            moveCrew(c, m.id, lead);
            this.changed();
          });
        }
      }
      if (!m.carrier)
        this.button(act, L(`リアキャリア ${yen(CARRIER_PRICE)}`, `Rear rack ${yen(CARRIER_PRICE)}`), () =>
          askConfirm({ title: L(`${who.ja}にリアキャリアを買う`, `Buy a rear rack for ${who.en}`), lines: [payLine(CARRIER_PRICE, c.cash, true)], ok: L("買う", "Buy") }, () => {
            giveCarrier(c, m.id);
            this.changed();
          }), c.cash < CARRIER_PRICE);
      this.button(act, "辞めてもらう", () => {
        const go = () => {
          dismiss(c, m.id);
          this.changed();
        };
        // 正社員は組のアルバイトが直下へ戻るので確かめる
        if (team?.members.length) askConfirm({ title: L(`${who.ja}に辞めてもらう`, `Let ${who.en} go`), lines: [L(`チームのアルバイト ${team.members.length} 人は自分のチームへ移る。自分のチームの枠（${DIRECT_MAX} 人）を超えた分は働かない`, `${team.members.length} team members move to your own team. Those beyond ${DIRECT_MAX} stop working`)], ok: L("辞めてもらう", "Let go"), danger: true }, go);
        else go();
      });
    };
    // 組ごとの並び（8 章）: 経営者の直下（正社員と直下のアルバイト）、正社員ごとの組、働いていない人
    if (!c.crew?.length) {
      this.sub(L("配達員", "Couriers"));
      h("div", "stamp-empty", "配達員がいない", this.list);
    } else {
      this.sub(L(`自分のチーム ${t.direct.length}/${DIRECT_MAX} 人`, `Your team ${t.direct.length}/${DIRECT_MAX}`));
      for (const m of t.direct) card(m);
      for (const tm of t.teams) {
        this.sub(L(`${crewName(s.seed, tm.lead.id).ja}（正社員）のチーム ${tm.members.length}/${tm.lead.cmd} 人`, `${crewName(s.seed, tm.lead.id).en}'s team ${tm.members.length}/${tm.lead.cmd}`));
        if (!tm.members.length) h("div", "stamp-empty", L("チームのアルバイトはまだいない（雇うと空きのあるチームに入る）", "No members yet (new part-timers join teams with room)"), this.list);
        for (const m of tm.members) card(m);
      }
      if (t.idle.length) {
        this.sub(L(`働いていないアルバイト ${t.idle.length} 人`, `Part-timers not working: ${t.idle.length}`));
        for (const m of t.idle) card(m);
      }
    }
    this.renderApplicants(ctx, c);
  }

  /** 応募（雇用の草案 5 章）: アルバイトと正社員の札、求人の様子、面接待ち */
  private renderApplicants(ctx: CompanyContext, c: Company) {
    const s = ctx.market.state;
    const ads = adsNow(c, ctx.today);
    const tabs = h("div", "ranking-tabs company-apptabs", "", this.list);
    const fullList = fullApplicants(s, c, ctx.today);
    for (const [k, label] of [
      ["part", L("アルバイトの応募", "Part-time")],
      ["full", L(`正社員の応募${fullList.length ? `（${fullList.length}）` : ""}`, `Full-time${fullList.length ? ` (${fullList.length})` : ""}`)],
    ] as ["part" | "full", string][]) {
      const b = h("button", `btn ranking-tab${this.appTab === k ? " selected" : ""}`, label, tabs) as HTMLButtonElement;
      b.type = "button";
      b.onclick = () => {
        this.appTab = k;
        this.render();
      };
    }
    // 求人の様子（4.1）
    const adLine = (k: "part" | "full") => {
      const a = ads.find((x) => x.kind === k);
      if (!a) return L("求人は出していない。職業安定所で出すと応募が増える（アルバイトは速い人、正社員は能力が高めの人）", "No job ad. Post one at a job center for more applicants (faster part-timers, more capable full-timers)");
      const area = tr(ISLAND_AREAS.find((x) => x.id === a.area)?.name ?? "");
      return a.from > ctx.today
        ? L(`求人: ${area}の職業安定所。明日から ${a.until - a.from + 1} 日`, `Job ad: ${area} job center. From tomorrow, ${a.until - a.from + 1} days`)
        : L(`求人: ${area}の職業安定所。あと ${a.until - ctx.today + 1} 日`, `Job ad: ${area} job center. ${a.until - ctx.today + 1} days left`);
    };
    h("div", "w-note company-meta", adLine(this.appTab), this.list);
    if (this.appTab === "part") {
      const why = partCheck(c);
      const seat = partSeat(c);
      h("div", `w-note company-meta${why ? " tone-bad" : ""}`, why ?? (seat ? L(`雇うと${crewName(s.seed, seat).ja}（正社員）のチームに入る`, `New hires join ${crewName(s.seed, seat).en}'s team`) : L(`雇うと自分のチームに入る（あと ${DIRECT_MAX - teamsOf({ ...c, legacy: false }).direct.length} 人）`, `New hires join your team (${DIRECT_MAX - teamsOf({ ...c, legacy: false }).direct.length} more)`)), this.list);
      const list = applicants(s, c, ctx.today);
      if (!list.length) h("div", "stamp-empty", "今日の応募は無い", this.list);
      for (const a of list) {
        const d = hireDelta(ctx.market.arena, s, c, ctx.today, a);
        const gain = d.revenue - d.cost;
        const who = crewName(s.seed, a.id);
        const home = a.home ? tr(ISLAND_AREAS.find((x) => x.id === a.home)?.name ?? "") : "";
        const act = this.item(
          L(who.ja, who.en),
          [
            L(`自前の自転車で 1 日 ${Math.round(VEHICLES.own.cap * a.speed)} 件`, `Own bike: ${Math.round(VEHICLES.own.cap * a.speed)}/day`),
            L(`雇うと今日の見込み: 運ぶ件数 ${signedN(d.served)} 件  売上 ${signed(d.revenue)}  費用 ${signed(d.cost)}`, `If hired, today: orders ${signedN(d.served)}  sales ${signed(d.revenue)}  costs ${signed(d.cost)}`),
            home ? L(`住まい: ${home}${a.since < ctx.today ? "（土地勘 +10%）" : ""}`, `Lives in ${home}${a.since < ctx.today ? " (local knowledge +10%)" : ""}`) : "",
          ],
          undefined,
          {
            face: crewFaceSvg(s.seed, a.id),
            label: a.from ? L(`アルバイト・元 ${a.from}`, `Part-time, ex-${nm(a.from)}`) : L("アルバイト", "Part-time"),
            right: L(`日給 ${yen(a.wage)}`, `${yen(a.wage)}/day`),
            chips: [[L(`雇うと利益 ${signed(gain)}/日`, `Profit if hired ${signed(gain)}/day`), gain >= 0 ? "good" : "bad"]],
          },
        );
        meter(act.parentElement!, tr("速さ"), a.speed / 1.4, L(`${a.speed.toFixed(2)} 倍`, `×${a.speed.toFixed(2)}`), a.speed >= 1 ? "good" : a.speed >= 0.85 ? "accent" : "warn");
        act.parentElement!.appendChild(act);
        this.button(act, "雇う", () => {
          hire(s, c, ctx.today, a.id);
          this.changed();
        }, !!why);
      }
      return;
    }
    // 正社員（5.2）: 面接待ち、応募（履歴書を見る・面接に呼ぶ）
    h("div", "w-note company-meta", L(`正社員は受け持ちの人数までアルバイトのチームを持ち、チームの配達件数を上げる。面接に呼ぶと、自分の営業所か事務所の近くで止まった時に面接できる（面接待ちは ${FULL.waitMax} 人・${FULL.wait} 日まで。地図の緑の「面」）。能力は採用するまで分からない`, `Full-time staff run a team of part-timers and raise their team's output. Call one in, then stop near your depot or office to interview (up to ${FULL.waitMax}, ${FULL.wait} days). Abilities show after hiring`), this.list);
    const closed = s.companies.filter((x) => x.closed !== null).map((x) => x.name);
    const iv = c.interviews ?? [];
    if (iv.length) {
      this.sub(L(`面接待ち ${iv.length}/${FULL.waitMax} 人`, `Waiting for interview ${iv.length}/${FULL.waitMax}`));
      for (const x of iv) {
        const r = resumeOf(s.seed, x.id, closed);
        if (!r) continue;
        const left = x.until - ctx.today + 1;
        this.item(r.name, [L(`${r.age} 歳・${r.area}`, `${r.age}, ${r.area}`), r.jobs[0]], undefined, {
          face: crewFaceSvg(s.seed, x.id),
          label: L("面接待ち", "Interview"),
          right: L(`希望 ${yen(r.wage)}`, `Asks ${yen(r.wage)}`),
          chips: [[L(`あと ${left} 日`, `${left} days left`), left <= 1 ? "bad" : "warn"], [L("営業所か事務所で止まる", "Stop at a depot or office"), "accent"]],
        });
      }
    }
    this.sub(L("正社員の応募", "Full-time applicants"));
    if (!fullList.length) h("div", "stamp-empty", L("今は応募が無い（求人を出さないと、3〜4 日に 1 人ほど）", "None now (about one every 3–4 days without an ad)"), this.list);
    for (const a of fullList) {
      const r = resumeOf(s.seed, a.id, closed);
      if (!r) continue;
      const left = fullLeft(a.id, ctx.today) + 1;
      const open = this.resumeOpen === a.id;
      const act = this.item(r.name, [L(`${r.age} 歳・${r.area}`, `${r.age}, ${r.area}`), r.jobs[0]], undefined, {
        face: crewFaceSvg(s.seed, a.id),
        label: L("正社員の応募", "Full-time"),
        right: L(`希望 ${yen(r.wage)}`, `Asks ${yen(r.wage)}`),
        chips: [[L(`あと ${left} 日`, `${left} days left`), left <= 1 ? "warn" : "plain"], ...(a.home ? [[L("求人で来た", "Via job ad"), "good"] as [string, Tone]] : [])],
      });
      if (open) this.resumeBlock(act.parentElement!, r, act);
      this.button(act, open ? L("履歴書を閉じる", "Close résumé") : L("履歴書を見る", "View résumé"), () => {
        this.resumeOpen = open ? null : a.id;
        this.render();
      });
      const why = callCheck(c, a.id);
      this.button(act, L("面接に呼ぶ", "Call to interview"), () => {
        callInterview(s, c, ctx.today, a.id);
        this.resumeOpen = null;
        this.changed();
        this.onCalled();
      }, !!why);
      if (why) h("div", "w-note company-meta", why, act.parentElement!);
    }
  }

  /** 履歴書（6 章）を札の中に出す */
  private resumeBlock(card: HTMLElement, r: Resume, before: HTMLElement) {
    const box = h("div", "resume-box", "");
    const row = (k: string, v: string) => {
      const e = h("div", "resume-row", "", box);
      h("span", "resume-key", k, e);
      h("span", "resume-val", v, e);
    };
    row(L("住まい", "Home"), r.area);
    row(L("職歴", "Work"), r.jobs.join(" ／ "));
    row(L("得意なこと", "Strengths"), r.strengths.join(" ／ "));
    row(L("島の道", "Island roads"), r.roads);
    row(L("資格", "Licenses"), r.licenses.length ? r.licenses.join("・") : L("無し", "None"));
    row(L("希望の日給", "Daily wage"), yen(r.wage));
    h("div", "resume-line", `「${r.line}」`, box);
    card.insertBefore(box, before);
  }

  private renderVehicles(ctx: CompanyContext, c: Company) {
    const plan = crewPlan(c, ctx.today);
    // 自分で乗る車（D7a）
    const me = this.item(c.drive ? L(`自分で乗っている: ${VEHICLES[c.drive].label}`, `You drive: ${tr(VEHICLES[c.drive].label)}`) : "自分は自転車", [this.driveNote, "軽自動車・軽バン・2 トン（便に付けていない物）を持っていれば、1 台を自分で乗れる。その 1 台は配達員・便に割り当てない。2 トンは大きい荷だけを運ぶ。止まっている時だけ乗り換える", ...(c.mine?.length ? [L(`整備工場で買った自分の車: ${c.mine.map((k) => VEHICLES[k].label).join("・")}（配達員・便には回さない）`, `Your own cars from the garage: ${c.mine.map((k) => tr(VEHICLES[k].label)).join(", ")} (not used by couriers or runs)`)] : [])], undefined, {
      right: c.drive ? L(`同時に ${this.carryNow() || DRIVE_CARRY[c.drive]} 件`, `${this.carryNow() || DRIVE_CARRY[c.drive]} at once`) : "",
      chips: c.drive ? [["円の中で止まって歩いて渡す", "warn"], ["体力を使わない", "good"]] : [],
    });
    const drive = (k: DriveKind | null) => {
      this.driveNote = this.onDrive(k) ?? "";
      this.changed();
    };
    for (const k of ["kei", "van", "truck"] as DriveKind[]) {
      const has = (c.fleet?.[k] ?? 0) > 0 || !!c.mine?.includes(k);
      if (c.drive !== k && (k !== "truck" || has)) this.button(me, L(`${VEHICLES[k].label}に乗る`, `Drive ${tr(VEHICLES[k].label)}`), () => drive(k), !has);
    }
    if (c.drive) this.button(me, "自転車に戻る", () => drive(null));
    this.sub(L(`乗り物の費用 1 日 ${yen(plan.vehicles)}  届く距離 ${plan.reach.toFixed(2)} 倍（配達員の平均）`, `Vehicle costs ${yen(plan.vehicles)}/day  Reach ×${plan.reach.toFixed(2)} (courier average)`));
    for (const k of VEHICLE_KINDS) {
      const v = VEHICLES[k];
      const n = c.fleet?.[k] ?? 0;
      const used = plan.slots.filter((sl) => sl.vehicle === k).length;
      const act = this.item(v.label, [L(`買う ${yen(v.price)}  維持 1 日 ${yen(v.daily)}`, `Buy ${yen(v.price)}  Upkeep ${yen(v.daily)}/day`)], undefined, {
        right: L(`${n} 台`, `${n} owned`),
        chips: [[L(`割り当て ${used} 台`, `Assigned ${used}`), used ? "accent" : "plain"], ...(drivesFleet(c, k) ? [["自分で 1 台", "warn"] as [string, Tone]] : []), [L(`1 人 1 日 ${v.cap} 件`, `${v.cap}/courier/day`)], [L(`届く距離 ${v.reach.toFixed(2)} 倍`, `Reach ×${v.reach.toFixed(2)}`)]],
      });
      this.button(act, "買う", () =>
        askConfirm({ title: L(`${v.label}を買う`, `Buy a ${tr(v.label)}`), lines: [payLine(v.price, c.cash, true), L(`維持 1 日 ${yen(v.daily)}`, `Upkeep ${yen(v.daily)}/day`)], ok: L("買う", "Buy") }, () => {
          buyVehicle(c, k);
          this.changed();
        }), !!vehicleCheck(c, k));
      this.button(act, L(`売る ${yen(v.price / 2)}`, `Sell ${yen(v.price / 2)}`), () =>
        askConfirm({ title: L(`${v.label}を 1 台売る`, `Sell one ${tr(v.label)}`), lines: [gainLine(v.price / 2, c.cash), L(`買った値段 ${yen(v.price)} の半値`, `Half of the ${yen(v.price)} price`)], ok: L("売る", "Sell"), danger: true }, () => {
          sellVehicle(c, k);
          this.changed();
        }), n === 0);
    }
    this.sub(L(`リアキャリア ${yen(CARRIER_PRICE)}: 自前の自転車・電動自転車の配達員の件数が ${CARRIER_FACTOR} 倍（配達員のタブで渡す）`, `Rear rack ${yen(CARRIER_PRICE)}: ×${CARRIER_FACTOR} orders for own-bike and e-bike couriers (give one in Couriers)`));
    const own = plan.slots.filter((sl) => sl.vehicle === "own").length;
    this.item(VEHICLES.own.label, [], undefined, { right: L(`${own} 人`, `${own}`), chips: [["割り当ての無い配達員"], [L(`1 人 1 日 ${VEHICLES.own.cap} 件`, `${VEHICLES.own.cap}/courier/day`)], ["届く距離 1.00 倍"]] });
  }

  // ---- 長距離の便（22 章） ----

  private renderFreight(ctx: CompanyContext, c: Company) {
    const s = ctx.market.state;
    const plan = crewPlan(c, ctx.today);
    const a = this.away;
    if (a) {
      this.item(L(`留守の間の便（${span(a.to - a.from)}）`, `Freight while away (${span(a.to - a.from)})`), [
        L(`着いた ${a.trips} 便（遅れ ${a.late}、事故 ${a.accidents}）  落とした荷 ${a.dropped}`, `Arrived ${a.trips} runs (late ${a.late}, accidents ${a.accidents})  Dropped loads ${a.dropped}`),
        L(`運賃 ${yen(a.sales)}  燃料 ${yen(a.fuel)}${a.fee ? `  違約金 ${yen(a.fee)}` : ""}`, `Fares ${yen(a.sales)}  Fuel ${yen(a.fuel)}${a.fee ? `  Penalties ${yen(a.fee)}` : ""}`),
        ...(a.ended.length ? [L(`期間が終わった契約 ${a.ended.join("、")}`, `Contracts ended: ${a.ended.map((x) => x.replace(/^(.+)（(.+)）$/, (_, t: string, s: string) => `${nm(t)} (${tr(s)})`)).join(", ")}`)] : []),
      ]);
    }
    // トラック（2 トン・3 トン・10 トン）
    this.sub("トラック  運転手は遅い配達員から回す。世界の 1 日待たせた荷は落とし、運賃の半分を違約金で払う");
    for (const v of TRUCK_KINDS) {
      const tv = VEHICLES[v];
      const n = c.fleet?.[v] ?? 0;
      const used = (c.contracts ?? []).reduce((a, k) => a + k.runs.filter((r) => r.v === v).length, 0);
      const why = vehicleCheck(c, v);
      const ta = this.item(L(`トラック ${tv.label}`, tr(tv.label)), [L(`持っている ${n} 台（便に付けている ${used} 台）`, `Own ${n} (${used} on runs)`), L(`積める ${tv.tons} トン  ${yen(tv.price)}  1 日 ${yen(tv.daily)}  燃料 1 km ${tv.fuel} 円`, `Load ${tv.tons} t  ${yen(tv.price)}  ${yen(tv.daily)}/day  Fuel ¥${tv.fuel}/km`), ...(why && why !== tr("資金が足りない") ? [why] : [])]);
      this.button(ta, "買う", () =>
        askConfirm({ title: L(`トラック ${tv.label}を買う`, `Buy a ${tr(tv.label)}`), lines: [payLine(tv.price, c.cash, true), L(`維持 1 日 ${yen(tv.daily)}`, `Upkeep ${yen(tv.daily)}/day`)], ok: L("買う", "Buy") }, () => {
          buyVehicle(c, v);
          this.changed();
        }), !!why);
      this.button(ta, L(`売る ${yen(tv.price / 2)}`, `Sell ${yen(tv.price / 2)}`), () =>
        askConfirm({ title: L(`トラック ${tv.label}を 1 台売る`, `Sell one ${tr(tv.label)}`), lines: [gainLine(tv.price / 2, c.cash), L(`買った値段 ${yen(tv.price)} の半値`, `Half of the ${yen(tv.price)} price`)], ok: L("売る", "Sell"), danger: true }, () => {
          sellVehicle(c, v);
          this.changed();
        }), n <= used);
    }
    // 契約
    const list = c.contracts ?? [];
    this.sub(L(`契約 ${list.length} / ${contractMax(c.staff)} 本`, `Contracts ${list.length} / ${contractMax(c.staff)}`));
    if (!list.length) h("div", "stamp-empty", "契約は無い", this.list);
    const driverNos = plan.drivers.map((m) => m.no);
    let di = 0;
    for (const k of list) {
      const end = contractEnd(k);
      const left = Math.max(0, (end - ctx.now) / DAY_MS);
      const nos = driverNos.slice(di, di + k.runs.length);
      di += k.runs.length;
      const runs = k.runs.map((r, i) => {
        const st = truckState(r, ctx.now);
        return L(
          `${i + 1} 台目（${VEHICLES[r.v].label}） ${st.leg === "home" ? "営業所" : st.leg === "out" ? (ctx.now < r.arr ? `${k.town}へ 着くまで ${span(r.arr - ctx.now)}` : `${k.town}で降ろしている`) : `戻る 着くまで ${span(r.free - ctx.now)}`}`,
          `Truck ${i + 1} (${tr(VEHICLES[r.v].label)}) ${st.leg === "home" ? "At depot" : st.leg === "out" ? (ctx.now < r.arr ? `To ${nm(k.town)}, ${span(r.arr - ctx.now)} left` : `Unloading at ${nm(k.town)}`) : `Returning, ${span(r.free - ctx.now)} left`}`,
        );
      });
      const endDay = worldDay(end).day;
      const act = this.item(haulTitle(k.town, k.cargo, k.shipper), [
        L(
          `1 日 ${k.loads} 便  荷 ${k.tons} トン（${VEHICLES[truckFor(k.tons) ?? "t10"].label}から）  1 便 ${yen(k.rate)}  片道 ${k.km.toFixed(1)} km・${Math.round(k.min)} 分`,
          `${k.loads} runs/day  Load ${k.tons} t (${tr(VEHICLES[truckFor(k.tons) ?? "t10"].label)} or larger)  ${yen(k.rate)}/run  One way ${k.km.toFixed(1)} km, ${Math.round(k.min)} min`,
        ),
        L(`残り 世界の ${left.toFixed(1)} 日（${weekday(endDay)}曜まで）${canRenew(k, ctx.now) ? "  更新できる" : ""}`, `${left.toFixed(1)} world days left (until ${wdEn(endDay)})${canRenew(k, ctx.now) ? "  Renewable" : ""}`),
        L(
          `トラック ${k.runs.length} 台（1 日 ${k.loads} 便に要る ${trucksNeeded(k)} 台）${nos.length ? `  運転手 ${nos.map((n) => `${n} 番`).join("・")}` : ""}`,
          `Trucks ${k.runs.length} (${trucksNeeded(k)} needed for ${k.loads} runs/day)${nos.length ? `  Drivers ${nos.map((n) => `#${n}`).join(", ")}` : ""}`,
        ),
        ...runs,
        L(`これまで 着いた ${k.sum.trips} 便（遅れ ${k.sum.late}）  落とした荷 ${k.sum.dropped}  運賃 ${yen(k.sum.sales)}`, `So far: arrived ${k.sum.trips} (late ${k.sum.late})  Dropped ${k.sum.dropped}  Fares ${yen(k.sum.sales)}`),
      ]);
      this.button(act, "−", () => {
        removeTruck(k);
        this.changed();
      }, !k.runs.length);
      const why = truckCheck(c, k);
      this.button(act, "+", () => {
        addTruck(c, k, ctx.now);
        this.changed();
      }, !!why || k.next >= k.total).title = why ? tr(why) : "";
      if (canRenew(k, ctx.now))
        this.button(act, "更新", () => {
          renewContract(k, ctx.now);
          this.changed();
        });
      if (k.next < k.total)
        this.button(act, L("やめる…", "Cancel…"), () =>
          askConfirm({ title: L(`${haulTitle(k.town, k.cargo, k.shipper)}の契約をやめる`, `Cancel the ${haulTitle(k.town, k.cargo, k.shipper)} contract`), lines: [], ok: L("契約をやめる", "Cancel contract"), danger: true }, () => {
            cancelContract(k);
            this.changed();
          }));
    }
    // 今日の申し込み
    this.sub(L(`今日（${weekday(ctx.today)}）の申し込み`, `Requests today (${wdEn(ctx.today)})`));
    const why = freightCheck(c);
    if (why) h("div", "stamp-meta", why, this.list);
    if (!ctx.dests) {
      h("div", "stamp-empty", "行き先までの道を調べている", this.list);
      return;
    }
    const offers = freightOffers(s, c, ctx.today, ctx.dests);
    if (!offers.length) h("div", "stamp-empty", "今日の申し込みは無い", this.list);
    else h("div", "stamp-meta", "入札は 1 件に 1 回。荷主は運賃・信頼・定時の率・空いたトラックで選ぶ。負けた申し込みは相手が取る", this.list);
    const wage = plan.drivers[0]?.wage ?? 7000;
    for (const o of offers) {
      const need = trucksNeeded(o);
      const e = contractEstimate(o, need, wage);
      const bwhy = bidCheck(c, ctx.today, o);
      const rivals = rivalBids(s, ctx.today, o.id).length;
      const chips: [string, Tone?][] = [[L(`入札する業者 ${rivals} 社`, `Bidders ${rivals}`), rivals ? "accent" : "plain"]];
      if (o.big) chips.unshift(["大口", "good"]);
      const act = this.item(haulTitle(o.town, o.cargo, o.shipper), [
        L(
          `1 日 ${o.loads} 便  荷 ${o.tons} トン（${VEHICLES[truckFor(o.tons) ?? "t10"].label}から${freeTruckFor(c, o.tons) ? "。空いたトラックあり" : ""}）  1 便 ${yen(o.rate)}  片道 ${o.km.toFixed(1)} km・${Math.round(o.min)} 分  期間 世界の 28 日`,
          `${o.loads} runs/day  Load ${o.tons} t (${tr(VEHICLES[truckFor(o.tons) ?? "t10"].label)} or larger${freeTruckFor(c, o.tons) ? ", free truck available" : ""})  ${yen(o.rate)}/run  One way ${o.km.toFixed(1)} km, ${Math.round(o.min)} min  Term 28 world days`,
        ),
        L(
          `トラック ${need} 台で 1 日 ${e.trips.toFixed(1)} 便。見込み 1 日 運賃 ${yen(e.sales)} − 燃料 ${yen(e.fuel)} − トラック ${yen(e.trucks)} − 運転手 ${yen(e.wages)} = ${signed(e.profit)}`,
          `${need} trucks: ${e.trips.toFixed(1)} runs/day. Est. per day: fares ${yen(e.sales)} − fuel ${yen(e.fuel)} − trucks ${yen(e.trucks)} − drivers ${yen(e.wages)} = ${signed(e.profit)}`,
        ),
        ...(bwhy && bwhy !== why ? [bwhy] : []),
      ], undefined, { chips });
      for (const r of BID_RATIOS)
        this.button(act, L(`入札 ${Math.round(r * 100)}%（${yen(Math.round((o.rate * r) / 100) * 100)}）`, `Bid ${Math.round(r * 100)}% (${yen(Math.round((o.rate * r) / 100) * 100)})`), () => {
          if (ctx.dests) bidContract(s, c, ctx.today, ctx.now, ctx.dests, o.id, r);
          this.changed();
        }, !!bwhy);
    }
    // 今日、入札で負けた申し込み
    for (const a of s.awarded ?? []) {
      if (a.day !== ctx.today || !a.lost) continue;
      const b = offerBase(s.seed, a.day, Number(a.id.slice(a.id.indexOf("-") + 1)));
      const to = s.companies.find((x) => x.id === awardOf(s, a.id)?.co);
      h("div", "stamp-meta", L(`${b.cargo}（${b.shipper}） 入札で負けた（${to?.name ?? "—"}が取る）`, `${tr(b.cargo)} (${tr(b.shipper)}) bid lost (${to ? nm(to.name) : "—"} takes it)`), this.list);
    }
  }

  /** 島内の運輸（業態の草案 B-2）: 運輸に回す車、今日の見込み、荷主と取引の深さ */
  private renderIsle(ctx: CompanyContext, c: Company) {
    const m = ctx.market;
    const s = m.state;
    const ictx = isleCtx();
    const cap = isleCap(c, ictx);
    const a = isleAllocate(m.arena, s, ictx);
    const mine = a.by.get(c.id);
    const tk = kpis(section(this.list, this.todayEst(ctx.today), tr("世界の 1 日の終わりに締める")));
    kpi(tk, tr("運ぶ荷"), cnt((mine?.loads ?? 0).toFixed(1)), L(`1 日に運べる ${cap} 件`, `Capacity ${cap}/day`));
    kpi(tk, tr("運賃"), yen(mine?.sales ?? 0));
    kpi(tk, L("取引先", "Clients"), L(`${tiesOf(c)} 社`, `${tiesOf(c)}`), L(`取引 ${Math.round(ISLE.tieAt * 100)}% から`, `Ties ${Math.round(ISLE.tieAt * 100)}%+`));
    const iwhy = isleCheck(c);
    if (iwhy) h("div", "stamp-meta", iwhy, this.list);
    h("div", "stamp-meta", `地区をまたぐ大きめの荷。車 1 台に配達員 1 人を運転手に回す（町の配達からは外れる）。荷主は運輸の車の数・信頼・営業所からの近さ・取引の深さで頼む先を分ける。遅れると取引が浅くなる`, this.list);
    // 運輸に回す車
    const freeCrew = ictx.freeCrew(c);
    for (const v of ISLE_CARS) {
      const own = c.fleet?.[v] ?? 0;
      const used = c.isleCars?.[v] ?? 0;
      const spare = own - used - (c.drive === v ? 1 : 0);
      const act = this.item(`${VEHICLES[v].label}`, [L(`持っている ${own} 台（運輸 ${used} 台${c.drive === v ? "・自分で乗る 1 台" : ""}）  1 台 1 日 ${ISLE.perCar[v]} 件`, `Own ${own} (transport ${used}${c.drive === v ? ", 1 you drive" : ""})  ${ISLE.perCar[v]}/vehicle/day`)], undefined, { right: L(`運輸 ${used} 台`, `Transport ${used}`), tone: used ? "accent" : "plain" });
      this.button(act, "−", () => {
        setIsleCars(c, v, used - 1);
        this.changed();
      }, used <= 0);
      const why = isleCheck(c) ?? (spare <= 0 ? tr("空いた車が無い（乗り物のタブで買う）") : freeCrew <= isleCarsOf(c) ? tr("運転手に回せる配達員がいない") : null);
      this.button(act, "+", () => {
        setIsleCars(c, v, used + 1);
        this.changed();
      }, !!why).title = why ?? "";
    }
    // 荷主（取引の深い順、次に近い順）
    const ships = isleShippers(m.arena, s.seed);
    if (!ships.length) {
      h("div", "stamp-empty", "荷主がいない（地区が 1 つだけの場）", this.list);
      return;
    }
    this.sub(L(`荷主 ${ships.length} 社（地区ごとに ${ISLE.shippers} 社）`, `Shippers ${ships.length} (${ISLE.shippers} per district)`));
    const depot = c.depots.map((d) => m.arena.chomes[m.arena.index.get(d) ?? -1]).filter(Boolean);
    const dist = (x: { x: number; z: number }) => Math.min(...depot.map((p) => Math.hypot(p.x - x.x, p.z - x.z)), 1e9);
    const rows = [...ships].sort((p, q) => (c.ties?.[q.id] ?? 0) - (c.ties?.[p.id] ?? 0) || dist(p) - dist(q));
    for (const sh of rows) {
      const tie = c.ties?.[sh.id] ?? 0;
      const got = a.served.get(sh.id)?.get(c.id) ?? 0;
      const chips: [string, Tone?][] = [[L(`取引 ${Math.round(tie * 100)}%`, `Ties ${Math.round(tie * 100)}%`), tie >= ISLE.tieAt ? "good" : tie > 0 ? "accent" : "plain"]];
      if (tie >= ISLE.tieAt) chips.unshift(["取引先", "good"]);
      this.item(
        shipperLabel(sh.name),
        [
          L(`${sh.chome}  1 日 ${sh.loads} 件  1 件 ${yen(sh.rate)}  営業所から ${(dist(sh) / 1000).toFixed(1)} km`, `${nm(sh.chome)}  ${sh.loads}/day  ${yen(sh.rate)}/load  ${(dist(sh) / 1000).toFixed(1)} km from depot`),
          got > 0 ? L(`今日の見込み ${got.toFixed(1)} 件`, `Today est. ${got.toFixed(1)}`) : "",
        ],
        undefined,
        { chips },
      );
    }
    // 直近 7 日
    const rows7 = (c.isled ?? []).slice(-7).reverse();
    if (rows7.length) {
      this.sub("締めた日の運輸");
      for (const r of rows7) h("div", "stamp-meta", L(`${weekday(r.day)}曜  ${r.loads} 件  ${yen(r.sales)}${r.late ? `  遅れ ${r.late} 件` : ""}`, `${wdEn(r.day)}  ${r.loads} loads  ${yen(r.sales)}${r.late ? `  late ${r.late}` : ""}`), this.list);
    }
  }

  // ---- 商圏（経営と縄張り争いの草案 19.3） ----

  private renderTurf(ctx: CompanyContext, c: Company) {
    const m = ctx.market;
    const t = m.now;
    const me = t.entities.findIndex((e) => e.id === c.id);
    const ent = me >= 0 ? t.entities[me] : null;
    const prev = m.yesterday.entities.find((e) => e.id === c.id);
    const fights = closeFights(m.arena, t, c.id);
    // 上: 丁目・広さ（昨日から）・商圏面積の順位・接戦と、決まり方（上の数字の札と重ならないよう、2 行に詰める）
    const dCh = (ent?.chomes ?? 0) - (prev?.chomes ?? 0);
    const dArea = (ent?.area ?? 0) - (prev?.area ?? 0);
    const order = t.entities.map((e, i) => ({ a: e.area, i })).sort((p, q) => q.a - p.a || (t.entities[p.i].id < t.entities[q.i].id ? -1 : 1));
    const rank = order.findIndex((o) => o.i === me) + 1;
    const gapPct = Math.round(CLOSE_GAP * 100);
    const dA = `${dArea >= 0 ? "+" : "−"}${ha(Math.abs(dArea))}`;
    const head = h("div", "turf-head", "", this.list);
    h(
      "div",
      "turf-head-main",
      L(
        `${ent?.chomes ?? 0} 丁目・${ha(ent?.area ?? 0)}（昨日から ${signedN(dCh)}・${dA}）　商圏面積 ${rank} 位／${t.entities.length} 社　接戦 ${fights.length} 丁目`,
        `${ent?.chomes ?? 0} blocks, ${ha(ent?.area ?? 0)} (${signedN(dCh)}, ${dA} since yesterday) · Area rank #${rank} of ${t.entities.length} · Close ${fights.length}`,
      ),
      head,
    );
    const homePct = Math.round((HANDS.homeFactor - 1) * 100);
    h(
      "div",
      "w-note",
      L(
        `丁目ごとに、直近 ${BALANCE.turfDays} 日の配達の件数が 1 位の業者が持つ。持っている丁目は次の日から取りやすさ +${homePct}%（ほかの業者も同じ）。接戦は 1 位と 2 位の差が ${gapPct}% 以内`,
        `Each block goes to the company with the most deliveries there in the last ${BALANCE.turfDays} days. Owned blocks get +${homePct}% pull from the next day (same for rivals). Close: 1st and 2nd within ${gapPct}%`,
      ),
      head,
    );
    // 商圏のタブに入った時は、上の 2 行が一覧の上に来るまで送る。それで地図の下が隠れる時（横の低い画面）は、地図が全部見えるまで送る
    const enter = this.turfEnter;
    this.turfEnter = false;
    // 地図
    const reach = reachOf(c.policy) * crewPlan(c, ctx.today).reach;
    const at = (n: string) => m.arena.chomes[m.arena.index.get(n) ?? -1];
    const map = new TurfMap(
      this.list,
      {
        arena: m.arena,
        now: t,
        version: m.version,
        mine: c.id,
        depots: m.state.companies
          .filter((x) => x.closed === null)
          .flatMap((x) => x.depots.flatMap((d) => {
            const p = at(d);
            return p ? [{ x: p.x, z: p.z, color: x.color, mine: x.id === c.id }] : [];
          })),
        rings: c.depots.flatMap((d) => {
          const p = at(d);
          return p ? [{ x: p.x, z: p.z, reach, flyer: flyerOn(c, d, ctx.today) ? HANDS.flyerM : 0 }] : [];
        }),
        marks: m.marks(),
      },
      this.turfView,
    );
    map.selected = this.turfSel;
    map.onView = (v) => (this.turfView = v);
    if (enter)
      requestAnimationFrame(() => {
        const top = this.list.getBoundingClientRect().top;
        const y = (e: Element) => this.list.scrollTop + e.getBoundingClientRect().top - top;
        const mb = map.root.getBoundingClientRect();
        const mapTop = y(map.root);
        this.list.scrollTop = Math.max(y(head), Math.min(mapTop - 4, mapTop + mb.height + 4 - this.list.clientHeight));
      });
    // 地図の印の見本と意味を 1 つずつ並べる（2026-12-06 のユーザーの指摘「文章が改行されていて読みづらい。構造化した表示に」）
    const legend = h("div", "turf-legend", "", this.list);
    const sample = (cls: string, text: string, mark = "") => {
      const row = h("div", "turf-legend-item", "", legend);
      h("span", `turf-legend-mark ${cls}`, mark, row);
      h("span", "turf-legend-text", text, row);
    };
    sample("dotted", L(`営業所の届く範囲（${Math.round(reach)} m）`, `Depot reach (${Math.round(reach)} m)`));
    sample("flyer", L("チラシの範囲", "Flyer area"));
    sample("close", L("接戦の丁目", "Close blocks"));
    sample("took", L("取った・取られた（2 日）", "Won / lost (2 days)"), "＋−");
    const info = h("div", "turf-info", "", this.list);
    const showInfo = (i: number | null) => {
      info.replaceChildren();
      if (i === null) {
        h("div", "w-note", L("丁目を押すと、持ち主と件数を出す", "Tap a block to see its owner and counts"), info);
        return;
      }
      const ch = m.arena.chomes[i];
      const o = t.owner[i];
      const r = t.runner[i];
      const line = (e: number, n: number) => (e >= 0 ? L(`${t.entities[e].name} ${Math.round(n)} 件`, `${nm(t.entities[e].name)} ${Math.round(n)}`) : "—");
      const chips: [string, Tone?][] = [];
      if (o === me && me >= 0) chips.push([L(`持っている（+${homePct}%）`, `Yours (+${homePct}%)`), "good"]);
      else if (r === me && me >= 0) chips.push([L("2 番手", "2nd"), "warn"]);
      if (o >= 0 && r >= 0 && t.lead[i] - t.second[i] <= CLOSE_GAP * t.lead[i]) chips.push([L("接戦", "Close"), "warn"]);
      this.item(
        nm(ch.name),
        [L(`持ち主 ${line(o, t.lead[i])}`, `Owner ${line(o, t.lead[i])}`), L(`2 番手 ${line(r, t.second[i])}`, `2nd ${line(r, t.second[i])}`), L(`件数は直近 ${BALANCE.turfDays} 日。注文 約 ${ch.base.toFixed(1)} 件/日（平日）`, `Counts over the last ${BALANCE.turfDays} days. ~${ch.base.toFixed(1)} orders/day (weekday)`)],
        o >= 0 ? t.entities[o].color : undefined,
        { chips, parent: info },
      );
    };
    map.onPick = (i) => {
      this.turfSel = i;
      showInfo(i);
    };
    showInfo(this.turfSel);
    // 接戦の丁目（差の小さい順）
    this.sub(L("接戦の丁目", "Close blocks"));
    if (!fights.length) h("div", "stamp-empty", L(`接戦の丁目は無い（1 位と 2 位の差が ${gapPct}% 以内の丁目）`, `No close blocks (1st and 2nd within ${gapPct}%)`), this.list);
    const list = [...fights].sort((p, q) => Math.abs(p.mine - p.other) - Math.abs(q.mine - q.other) || (p.chome < q.chome ? -1 : 1)).slice(0, 8);
    for (const f of list) {
      const gap = Math.round(Math.abs(f.mine - f.other));
      const act = this.item(nm(f.chome), [L(`自分 ${Math.round(f.mine)} 件・${f.otherName} ${Math.round(f.other)} 件（${BALANCE.turfDays} 日）`, `You ${Math.round(f.mine)}, ${nm(f.otherName)} ${Math.round(f.other)} (${BALANCE.turfDays} days)`)], undefined, {
        right: L(`差 ${gap} 件`, `Gap ${gap}`),
        tone: f.leading ? "good" : "warn",
        chips: [[f.leading ? L("持っている", "Yours") : L("2 番手", "2nd"), f.leading ? "good" : "warn"]],
      });
      this.button(act, L("地図で見る", "Show on map"), () => {
        const i = m.arena.index.get(f.chome);
        if (i === undefined) return;
        this.turfSel = i;
        map.focus(i);
        showInfo(i);
        map.root.scrollIntoView({ block: "nearest" });
      });
    }
    // 直近 7 日の取った・取られた
    this.sub(L("取った・取られた（7 日）", "Won and lost (7 days)"));
    const recent = (m.state.news ?? []).filter((n) => (n.kind === "took" || n.kind === "lost") && n.day > ctx.today - 8).sort((a, b) => b.day - a.day).slice(0, 8);
    if (!recent.length) h("div", "stamp-empty", L("この 7 日は無い", "None in the last 7 days"), this.list);
    for (const n of recent) this.item(newsText(n.text), [], undefined, { chips: [[newsAgo(n.day, ctx.today)]], tone: n.kind === "took" ? "good" : "bad" });
    // 広げる手
    this.sub(L("広げる手", "Ways to grow"));
    const toTab = (tab: Tab) => () => {
      this.tab = tab;
      this.render();
    };
    const depotsBtn = (act: HTMLElement) => this.button(act, L("営業所のタブ", "Depots tab"), toTab("depots"));
    depotsBtn(this.item(L("営業所を開く", "Open a depot"), [L(`今いる丁目に開く。営業所に近い丁目ほど取りやすい（${Math.round(reach)} m の内が地元）`, `Opens at your current block. Blocks near a depot are easier to win (home area ${Math.round(reach)} m)`)], undefined, { right: yen(DEPOT_OPEN) }));
    depotsBtn(this.item(L("値段を下げる", "Lower the price"), [L(`${PRICE_STEP} 円ずつ。安いほど取りやすく、1 件の売上は減る`, `¥${PRICE_STEP} at a time. Cheaper wins more orders but earns less each`)], undefined, { right: L(`${yen(PRICE_MIN)} まで`, `Min ${yen(PRICE_MIN)}`) }));
    depotsBtn(this.item(L("チラシ", "Flyers"), [L(`営業所の ${HANDS.flyerM} m の内で取りやすさ ${HANDS.flyerFactor} 倍、${HANDS.flyerDays} 日`, `×${HANDS.flyerFactor} pull within ${HANDS.flyerM} m of a depot, ${HANDS.flyerDays} days`)], undefined, { right: yen(HANDS.flyerPrice) }));
    this.item(L("自分で届ける", "Deliver yourself"), [L(`期限内に届けた丁目は 1 件ごとに取りやすさ +${Math.round(HANDS.famePer * 100)}%（+${Math.round(HANDS.fameMax * 100)}% まで、${HANDS.fameDays} 日）。届けた件数も入る`, `Each on-time delivery adds +${Math.round(HANDS.famePer * 100)}% pull in that block (up to +${Math.round(HANDS.fameMax * 100)}%, ${HANDS.fameDays} days) and counts toward it`)]);
    this.button(this.item(L("配達員を足す", "Hire couriers"), [L("運べる件数が増える。運びきれないと、営業所から遠い丁目から取りこぼす", "Carry more orders. Overflow drops the blocks farthest from depots first")]), L("配達員のタブ", "Couriers tab"), toTab("crew"));
  }

  private renderDepots(ctx: CompanyContext, c: Company) {
    const m = ctx.market;
    const day = ctx.today;
    const pwhy = depotPriceCheck(c);
    // 地元の評判（自分で期限内に届けた丁目。草案 5.3）。数字の札に分けて出す（2026-12-06 のユーザーの指摘「評判→43 丁目の意味が分からない。
    // 文章で書かれていて見づらい。構造化した表示に」。前は 1 つの文）
    const fame = Object.values(fameOf(m.state, c.id, day));
    if (fame.length) {
      this.sub(L("地元の評判（自分で期限内に届けた丁目は取りやすい）", "Local reputation (blocks where you delivered on time are easier to win)"));
      const k = kpis(this.list);
      k.classList.add("company-kpis", "company-kpis-3");
      kpi(k, L("評判のある丁目", "Blocks with reputation"), L(`${fame.length} 丁目`, `${fame.length} blocks`));
      kpi(k, L("いちばん高い取りやすさ", "Highest pull bonus"), `+${Math.round(Math.max(...fame) * 100)}%`, L(`上限 +${Math.round(HANDS.fameMax * 100)}%`, `Max +${Math.round(HANDS.fameMax * 100)}%`), "good");
      kpi(k, L("期限内に 1 件届けると", "Per on-time delivery"), `+${Math.round(HANDS.famePer * 100)}%`, L(`${HANDS.fameDays} 日で消える`, `Lasts ${HANDS.fameDays} days`));
    }
    for (const d of c.depots) {
      const info = chomeInfo(m.arena, m.state, d, c);
      const fl = flyerOn(c, d, day);
      const p = priceOf(c, d);
      const chips: [string, Tone?][] = [];
      if (info) chips.push([L(`注文 約 ${info.base.toFixed(1)} 件/日（平日）`, `~${info.base.toFixed(1)} orders/day (weekday)`)]);
      chips.push([L(`値段 ${yen(p)}`, `Price ${yen(p)}`), p !== c.price ? "accent" : "plain"]);
      if (fl) chips.push([L(`チラシ あと ${fl.until - day + 1} 日`, `Flyers ${fl.until - day + 1} days left`), "good"]);
      const act = this.item(L(`営業所 ${d}`, `Depot ${nm(d)}`), [], c.color, { right: L(`1 日 ${yen(BALANCE.depotCost)}`, `${yen(BALANCE.depotCost)}/day`), chips });
      this.button(act, L(`−${PRICE_STEP} 円`, `−¥${PRICE_STEP}`), () => {
        setDepotPrice(c, d, p - PRICE_STEP);
        this.changed();
      }, !!pwhy || p <= PRICE_MIN);
      this.button(act, L(`+${PRICE_STEP} 円`, `+¥${PRICE_STEP}`), () => {
        setDepotPrice(c, d, p + PRICE_STEP);
        this.changed();
      }, !!pwhy || p >= PRICE_MAX);
      const fwhy = flyerCheck(c, d, day);
      this.button(act, L(`チラシ ${yen(HANDS.flyerPrice)}`, `Flyers ${yen(HANDS.flyerPrice)}`), () =>
        askConfirm({ title: L(`営業所 ${d}でチラシを配る`, `Hand out flyers at ${nm(d)}`), lines: [payLine(HANDS.flyerPrice, c.cash, true), L(`${HANDS.flyerDays} 日、${HANDS.flyerM} m の内で取りやすさ ${HANDS.flyerFactor} 倍`, `${HANDS.flyerDays} days, ×${HANDS.flyerFactor} pull within ${HANDS.flyerM} m`)], ok: L("買う", "Buy") }, () => {
          putFlyer(c, d, day);
          this.changed();
        }), !!fwhy);
      // 閉じる前に確認（2026-12-05 のユーザーの指定。開いた時の費用は戻らない）
      this.button(act, "閉じる", () =>
        askConfirm(
          {
            title: L(`営業所 ${d}を閉じる`, `Close the ${nm(d)} depot`),
            lines: [L(`1 日の費用 ${yen(BALANCE.depotCost)} が無くなる`, `Saves ${yen(BALANCE.depotCost)}/day`), L(`開いた時に払った額は戻らない。また開くと ${yen(DEPOT_OPEN)}`, `The opening cost is not refunded. Reopening costs ${yen(DEPOT_OPEN)}`), fl ? L("配ったチラシも無くなる", "Its flyers end too") : ""],
            ok: L("閉じる", "Close"),
            danger: true,
          },
          () => {
            closeDepot(c, d);
            this.changed();
          },
        ), c.depots.length <= 1);
    }
    h("div", "stamp-meta", L(`チラシ: ${HANDS.flyerDays} 日、営業所の ${HANDS.flyerM} m の内で取りやすさ ${HANDS.flyerFactor} 倍`, `Flyers: ${HANDS.flyerDays} days, ×${HANDS.flyerFactor} pull within ${HANDS.flyerM} m of the depot`), this.list);
    if (pwhy) h("div", "stamp-meta", pwhy, this.list);
    const why = depotCheck(m.arena, m.state, ctx.here, c);
    const info = ctx.here ? chomeInfo(m.arena, m.state, ctx.here, c) : null;
    const act = this.item(this.hereTitle(ctx.here), [info ? L(`注文 1 日 約 ${info.base.toFixed(1)} 件（平日）`, `~${info.base.toFixed(1)} orders/day (weekday)`) : "", info?.nearest ? this.nearestLine(info.nearest) : "", why ?? ""].filter(Boolean));
    const price = ctx.here ? depotPrice(m.state, ctx.here) : DEPOT_OPEN;
    this.button(act, L(`営業所を開く ${yen(price)}${price < DEPOT_OPEN ? "（空き営業所）" : ""}`, `Open depot ${yen(price)}${price < DEPOT_OPEN ? " (vacant)" : ""}`), () => {
      const here = ctx.here;
      if (!here) return;
      askConfirm({ title: L(`${here}に営業所を開く`, `Open a depot at ${nm(here)}`), lines: [payLine(price, c.cash, true), L(`1 日の費用 ${yen(BALANCE.depotCost)}`, `${yen(BALANCE.depotCost)}/day`)], ok: L("開く", "Open") }, () => {
        openDepot(m.arena, m.state, c, here);
        this.changed();
      });
    }, !!why);
    // 空き営業所（倒れた業者の跡。走って行かずに開ける。草案 5.4）
    const vac = vacantList(m.state).filter((v) => v.chome !== ctx.here);
    if (vac.length) {
      this.sub("空き営業所（行かずに開ける）");
      for (const v of vac) {
        const vi = chomeInfo(m.arena, m.state, v.chome, c);
        const vwhy = depotCheck(m.arena, m.state, v.chome, c);
        const va = this.item(v.chome, [L(`元 ${v.from}  あと ${v.until - day + 1} 日`, `Ex-${nm(v.from)}  ${v.until - day + 1} days left`), vi?.nearest ? this.nearestLine(vi.nearest) : "", vwhy ?? ""].filter(Boolean), undefined, vi ? { right: L(`注文 約 ${vi.base.toFixed(1)} 件/日`, `~${vi.base.toFixed(1)} orders/day`) } : {});
        this.button(va, L(`開く ${yen(v.price)}`, `Open ${yen(v.price)}`), () =>
          askConfirm({ title: L(`空き営業所 ${v.chome}を開く`, `Open the vacant depot at ${nm(v.chome)}`), lines: [payLine(v.price, c.cash, true), L(`1 日の費用 ${yen(BALANCE.depotCost)}`, `${yen(BALANCE.depotCost)}/day`)], ok: L("開く", "Open") }, () => {
            openDepot(m.arena, m.state, c, v.chome);
            this.changed();
          }), !!vwhy);
      }
    }
    // 買える営業所（弱っている NPC の営業所。中堅から）
    const offers = buyOffers(m.state).slice(0, 5);
    if (offers.length) {
      this.sub("買える営業所");
      for (const o of offers) {
        const bwhy = buyCheck(m.state, c, o);
        const bi = chomeInfo(m.arena, m.state, o.depot, c);
        const ba = this.item(L(`${o.name}  ${o.depot}`, `${nm(o.name)}  ${nm(o.depot)}`), [`${o.why}`, L(`配達員 ${o.crew} 人も移る（日給 ${yen(7000)}）`, `${o.crew} couriers move too (${yen(7000)}/day each)`), bwhy ?? ""].filter(Boolean), o.color, bi ? { right: L(`注文 約 ${bi.base.toFixed(1)} 件/日`, `~${bi.base.toFixed(1)} orders/day`) } : {});
        this.button(ba, L(`買う ${yen(o.price)}`, `Buy ${yen(o.price)}`), () =>
          askConfirm({ title: L(`${o.name}の営業所 ${o.depot}を買う`, `Buy ${nm(o.name)}'s depot at ${nm(o.depot)}`), lines: [payLine(o.price, c.cash, true), L(`配達員 ${o.crew} 人も移る（日給 ${yen(7000)}）`, `${o.crew} couriers move too (${yen(7000)}/day each)`)], ok: L("買う", "Buy") }, () => {
            buyDepot(m.state, c, day, o);
            this.changed();
          }), !!bwhy);
      }
    }
    this.sub("畳む");
    const w = this.item("業者を畳む", ["乗り物を半値で売り、資金がプラスならそれが所持金。マイナスなら 0 円", "配達員は辞める。個人に戻る"]);
    this.button(w, "畳む…", () =>
      askConfirm({ title: L(`${c.name}を畳む`, `Close ${nm(c.name)}`), lines: [L("乗り物を半値で売り、資金がプラスならそれが所持金。マイナスなら 0 円", "Vehicles sell at half price. Positive funds become your money; otherwise ¥0"), L("配達員は辞める。個人に戻る", "Couriers leave. You go solo")], ok: L("畳む", "Close"), danger: true }, () => this.onWindUp()),
    );
  }
}
