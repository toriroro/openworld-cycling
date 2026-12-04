// 配達アプリの画面（配達の草案 27・31 章）: スマートフォンの形（黒い縁・上の時刻と電波・電池の印・明るいアプリの画面・下のホームバー）。届いた注文が上から並び、それぞれの残りの時間の帯が縮んで、
// 期限が来ると薄くなって消える。押すと開いて「受ける」。見出しを押すと畳む（畳んだ時は件数だけ）。sim の状態は読むだけ。
// 2026-12-01: アプリを切り替えられるスマートフォンにした（App Store の草案 7.13）。下のホームバーか見出しの右の印でホーム画面を開き、
// 「配達アプリ」と「ラジオ」を選ぶ。ラジオの中身は radio-app.ts。ラジオを点けている間は、見出しの下に今の曲の 1 行（畳んでいても出す）。

import { platform } from "../platform/index.ts";
import { type DeliveryOrder, ORDER_KIND_LABELS, ORDER_SOURCE_LABELS } from "../shared/delivery.ts";
import { fmtDuration, placeName } from "./delivery-panel.ts";
import { L, nm, tr, yen } from "../shared/i18n.ts";
import type { Talk, TalkLook } from "../shared/talk.ts";
import { talkRow } from "./talk-view.ts";
import { PHONE_THEME_VARS, type PhoneBrand, phoneTheme } from "./app-theme.ts";
import { chip, el, kpi, kpis, line, yen as wyen } from "./widgets.ts";

/** アプリの下のタブ（配達の草案 32 章）: 注文（届いた物の一覧）・配達中（持っている注文）・記録（今日と合わせての数） */
export type PhoneTab = "orders" | "active" | "record";
const PHONE_TABS: [PhoneTab, string][] = [
  ["orders", "注文"],
  ["active", "配達中"],
  ["record", "記録"],
];

/** スマートフォンのアプリ */
export type PhoneApp = "delivery" | "radio";

/** 配達中・記録のタブの中身（src/game.ts が集める） */
export interface PhoneInfo {
  active: { no: number; phase: "pickup" | "dropoff"; target: string; reward: number; remaining: number; limit: number; heading: boolean }[];
  carry: number;
  today: { weekday: string; delivered: number; earned: number; onTime: number };
  total: { delivered: number; onTime: number; regulars: number };
  money: number;
  company: string | null;
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};
/** お金（日本語は「1,200 円」、英語は ¥1,200） */
const money = wyen;
const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
const OPEN_KEY = "phone-open";

export interface PhoneItem {
  order: DeliveryOrder;
  /** 一覧から消えるまで (s) と、載っている長さ (s) */
  remain: number;
  life: number;
  /** 今いる所から受け取りまでの直線 (m) */
  fromHere: number;
  /** 受けられない理由（持てる数・装備） */
  block: string | null;
  /** 目の前の頼み事・家からの発送（止まった所で頼まれた。消える時間の帯を出さない。配達の草案 30 章） */
  here?: boolean;
  /** ほかの配達員が受けた（取り合い。少しの間薄く見せてから消す。2026-12-03 のユーザーの指定） */
  taken?: boolean;
  /** 持っている注文と同じ方面（配達の草案 36.8 の 81） */
  sameWay?: boolean;
  /** 届け先が接戦の丁目（自分が持ち主か 2 番手。経営と縄張り争いの草案 5.3） */
  contested?: boolean;
  /** 届け先が自分のアプリの商圏（持ち主の丁目。アプリの奪い合いの草案 19 章） */
  home?: boolean;
  /** 頼む人の言葉（目の前の頼み事・家からの発送。配達の草案 38.2） */
  talk?: { talk: Talk; look: TalkLook } | null;
}

interface Row {
  root: HTMLElement;
  bar: HTMLElement;
  remain: HTMLElement;
  way: HTMLElement;
  fight: HTMLElement;
  home: HTMLElement;
  from: HTMLElement;
  fromKm: HTMLElement;
  ok: HTMLButtonElement;
  why: HTMLElement;
  gone: boolean;
}

export class OrderPhone {
  readonly root: HTMLElement;
  private head: HTMLButtonElement;
  private count: HTMLElement;
  private state: HTMLElement;
  private clock: HTMLElement;
  private list: HTMLElement;
  private empty: HTMLElement;
  /** 注文の一覧の上の帯（地区を開ける・次の地区まで。配達の草案 36.7） */
  private tip: HTMLButtonElement;
  private tipTap: (() => void) | null = null;
  private rows = new Map<number, Row>();
  private selected: number | null = null;
  open = true;
  tab: PhoneTab = "orders";
  private pane: HTMLElement;
  private tabBtns = new Map<PhoneTab, HTMLButtonElement>();
  private paneKey = "";
  app: PhoneApp = "delivery";
  /** ホーム画面を出している */
  home = false;
  /** 配達アプリが使える（配達の範囲がある。サイクリングではラジオだけ） */
  private deliveryOn = true;
  private icon: HTMLElement;
  private title: HTMLElement;
  private tabBar: HTMLElement;
  private homePane: HTMLElement;
  private homeDelivery: HTMLButtonElement;
  private homeBadge: HTMLElement;
  private ticker: HTMLButtonElement;
  /** ラジオのアプリの中身を置く所（radio-app.ts が描く） */
  readonly radioPane: HTMLElement;
  /** アプリを替えた */
  onApp: (app: PhoneApp) => void = () => {};
  onAccept: (no: number) => void = () => {};
  /** 配達中のタブで「向かう」を押した（注文の番号） */
  onFocus: (no: number) => void = () => {};
  /** 受けた注文をやめる（罰金。聞いてから決める） */
  onCancel: (no: number) => void = () => {};
  /** やめる罰金（表示用） */
  cancelFee: (reward: number) => number = () => 0;
  /** やめるかを聞いている注文と、その期限 */
  private cancelAsk: { no: number; until: number } | null = null;
  /** 注文のカードを押して選んだ・選び直した（null で選んでいない）。地図と小地図に受け取りと届け先の印を出すのに使う（2026-12-02） */
  onSelect: (no: number | null) => void = () => {};
  /** 選んでいる注文の番号 */
  get selectedNo(): number | null {
    return this.selected;
  }

  constructor(parent: HTMLElement) {
    this.root = h("div", "phone hidden", "", parent);
    const screen = h("div", "phone-screen", "", this.root);
    // 上の帯: 世界の時刻・カメラの穴・電波と電池の印（印は飾り）
    const status = h("div", "phone-status", "", screen);
    this.clock = h("span", "phone-clock", "", status);
    h("span", "phone-island", "", status);
    const icons = h("span", "phone-icons", "", status);
    const signal = h("span", "phone-signal", "", icons);
    for (let i = 0; i < 4; i++) h("i", "", "", signal);
    h("span", "phone-battery", "", icons);
    this.head = h("button", "phone-head", "", screen);
    this.head.type = "button";
    this.head.setAttribute("aria-label", tr("配達アプリを開く・畳む"));
    this.icon = h("span", "phone-app-icon", "", this.head);
    this.title = h("span", "phone-title", "配達アプリ", this.head);
    this.count = h("span", "phone-count", "", this.head);
    this.state = h("span", "phone-state", "", this.head);
    this.head.addEventListener("click", () => {
      // ホーム画面を出している時は、見出しを押すと今のアプリへ戻る
      if (this.home && this.open) return this.showHome(false);
      this.setOpen(!this.open);
    });
    // 見出しの右: ホーム画面を開く印（見出しの button の中に button を置けないので、帯の上に重ねる）
    const appsBtn = h("button", "phone-apps-btn", "", screen);
    appsBtn.type = "button";
    appsBtn.setAttribute("aria-label", L("アプリを選ぶ", "Choose app"));
    for (let i = 0; i < 4; i++) h("i", "", "", appsBtn);
    appsBtn.addEventListener("click", () => this.showHome(!this.home || !this.open));
    // ラジオの今の曲（畳んでいても出す。押すとラジオのアプリを開く）
    this.ticker = h("button", "phone-ticker hidden", "", screen);
    this.ticker.type = "button";
    this.ticker.addEventListener("click", () => {
      this.setApp("radio");
      this.setOpen(true);
    });
    this.list = h("div", "phone-list", "", screen);
    // 地区の帯は一覧の先頭に置く（一覧と一緒に送られる。横画面では一覧の高さが 1 件分ほどしか無いため）
    this.tip = h("button", "phone-tip hidden", "", this.list);
    this.tip.type = "button";
    this.tip.addEventListener("click", () => this.tipTap?.());
    this.empty = h("div", "phone-empty", "", this.list);
    // 配達中・記録のタブの中身（一覧と同じ所に、どちらかを出す）
    this.pane = h("div", "phone-list phone-pane hidden", "", screen);
    this.radioPane = h("div", "phone-list phone-radio hidden", "", screen);
    // ホーム画面: アプリのアイコンを並べる
    this.homePane = h("div", "phone-list phone-homescreen hidden", "", screen);
    const grid = h("div", "phone-app-grid", "", this.homePane);
    const appBtn = (app: PhoneApp, label: string) => {
      const b = h("button", `phone-app-tile app-${app}`, "", grid);
      b.type = "button";
      h("span", `phone-app-icon${app === "radio" ? " radio" : ""}`, "", b);
      h("span", "phone-app-name", label, b);
      b.addEventListener("click", () => this.setApp(app));
      return b;
    };
    this.homeDelivery = appBtn("delivery", "配達アプリ");
    this.homeBadge = h("span", "phone-app-badge", "", this.homeDelivery);
    appBtn("radio", L("ラジオ", "Radio"));
    const bar = (this.tabBar = h("div", "phone-tabs", "", screen));
    for (const [k, label] of PHONE_TABS) {
      const b = h("button", `phone-tab tab-${k}`, "", bar);
      b.type = "button";
      h("span", "phone-tab-icon", "", b);
      h("span", "phone-tab-label", label, b);
      b.addEventListener("click", () => this.setTab(k));
      this.tabBtns.set(k, b);
    }
    const homeBar = h("button", "phone-home", "", screen);
    homeBar.type = "button";
    homeBar.setAttribute("aria-label", L("ホーム画面", "Home screen"));
    homeBar.addEventListener("click", () => this.showHome(true));
    this.setTab("orders");
    // 既定は大きな画面で開き、スマホの大きさでは畳む。端末に覚える
    this.setOpen(innerWidth >= 700 && innerHeight >= 500, false);
    void platform.storage.load(OPEN_KEY).then((t) => {
      if (t === "1" || t === "0") this.setOpen(t === "1", false);
    });
  }

  setOpen(on: boolean, remember = true) {
    this.open = on;
    this.root.classList.toggle("folded", !on);
    if (remember) void platform.storage.save(OPEN_KEY, on ? "1" : "0");
  }

  /** アプリを開く（ホーム画面を閉じる） */
  setApp(app: PhoneApp) {
    if (app === "delivery" && !this.deliveryOn) app = "radio";
    const changed = app !== this.app;
    this.app = app;
    this.home = false;
    this.layout();
    if (changed) this.onApp(app);
  }

  /** ホーム画面を出す・閉じる（出す時は畳んでいれば開く） */
  showHome(on: boolean) {
    this.home = on;
    if (on && !this.open) this.setOpen(true);
    this.layout();
  }

  /** 配達アプリを使えるか（サイクリングではラジオだけ） */
  setDeliveryOn(on: boolean) {
    if (on === this.deliveryOn) return;
    this.deliveryOn = on;
    this.homeDelivery.classList.toggle("hidden", !on);
    if (!on && this.app === "delivery") this.setApp("radio");
    else this.layout();
  }

  /** ラジオの今の曲の 1 行（null で隠す） */
  setTicker(text: string | null) {
    const t = text ?? "";
    if (this.ticker.textContent !== t) {
      this.ticker.textContent = t;
      this.ticker.title = t;
    }
    this.ticker.classList.toggle("hidden", !text);
  }

  /** 所属・独立した出前アプリ（個人は null） */
  private brand: PhoneBrand | null = null;
  private brandKey = "";

  /**
   * 配達アプリを、所属・独立した出前アプリの名前と見た目にする（null で「配達アプリ」の見た目。アプリの奪い合いの草案 19.3）。
   * 毎フレーム呼んでよい（変わった時だけ替える）
   */
  setBrand(b: PhoneBrand | null) {
    const key = b ? `${b.name}|${b.color}|${b.style ?? ""}` : "";
    if (key === this.brandKey) return;
    this.brandKey = key;
    this.brand = b;
    const st = this.root.style;
    for (const k of PHONE_THEME_VARS) st.removeProperty(k);
    const t = b ? phoneTheme(b) : null;
    if (t) for (const [k, v] of Object.entries(t.vars)) st.setProperty(k, v);
    for (const s of ["city", "errand", "far", "island"]) this.root.classList.toggle(`ph-${s}`, b?.style === s);
    const name = this.homeDelivery.querySelector<HTMLElement>(".phone-app-name");
    if (name) name.textContent = b ? nm(b.name) : tr("配達アプリ");
    this.homeDelivery.style.setProperty("--ph-accent", b?.color ?? "");
    this.homeDelivery.classList.toggle("branded", !!b);
    this.layout();
  }

  /** アプリ・ホーム画面に合わせて、見える物を替える */
  private layout() {
    const d = this.app === "delivery" && !this.home;
    const r = this.app === "radio" && !this.home;
    this.root.classList.toggle("app-radio", this.app === "radio");
    this.root.classList.toggle("on-home", this.home);
    this.icon.classList.toggle("radio", this.app === "radio");
    // 出前アプリの見た目は配達アプリを出している時だけ（ラジオ・ホーム画面は今までの見た目）
    this.root.classList.toggle("branded", d && !!this.brand);
    const title = this.home ? L("ホーム", "Home") : this.app === "radio" ? L("ラジオ", "Radio") : this.brand ? nm(this.brand.name) : tr("配達アプリ");
    if (this.title.textContent !== title) this.title.textContent = title;
    this.state.classList.toggle("hidden", !d);
    // 見出しの「7 件」（受けられる注文の数）は配達アプリの時だけ。ラジオ・ホームの名前の横に出ると紛らわしい（2026-12-04 のユーザーの指定）。
    // ホームの配達アプリの印の数（homeBadge）は残す
    this.count.classList.toggle("hidden", !d);
    this.tabBar.classList.toggle("hidden", !d);
    this.list.classList.toggle("hidden", !d || this.tab !== "orders");
    this.pane.classList.toggle("hidden", !d || this.tab === "orders");
    this.radioPane.classList.toggle("hidden", !r);
    this.homePane.classList.toggle("hidden", !this.home);
    this.tip.classList.toggle("hidden", !this.tip.textContent || this.tab !== "orders");
  }

  /** タブを選ぶ */
  setTab(t: PhoneTab) {
    this.tab = t;
    for (const [k, b] of this.tabBtns) b.classList.toggle("selected", k === t);
    this.layout();
    this.paneKey = "";
    if (t !== "orders" && this.lastInfo) this.setInfo(this.lastInfo);
  }

  private lastInfo: PhoneInfo | null = null;

  /** 配達中・記録のタブの中身。選んでいるタブで、中身が変わった時だけ描き直す */
  setInfo(info: PhoneInfo) {
    this.lastInfo = info;
    const ab = this.tabBtns.get("active")!;
    const n = info.active.length;
    ab.dataset.badge = n ? String(n) : "";
    if (this.tab === "orders" || !this.open) return;
    const ask = this.cancelAsk && performance.now() < this.cancelAsk.until ? this.cancelAsk.no : null;
    const key = this.tab === "active" ? JSON.stringify([ask, info.active.map((a) => [a.no, a.phase, a.heading, Math.floor(a.remaining)])]) : JSON.stringify([info.today, info.total, Math.round(info.money)]);
    if (key === this.paneKey) return;
    this.paneKey = key;
    const p = this.pane;
    const top = p.scrollTop;
    p.replaceChildren();
    if (this.tab === "active") {
      if (!n) el("div", "phone-empty", L(`持っている注文は無い（同時に ${info.carry} 件まで）`, `No orders held (up to ${info.carry})`), p);
      for (const a of info.active) {
        const card = el("div", `phone-item phone-active${a.heading ? " heading" : ""}`, "", p);
        const top = el("div", "phone-top", "", card);
        el("span", "phone-reward", money(a.reward), top);
        chip(top, tr(a.phase === "pickup" ? "受け取り" : "届け先"), a.phase === "pickup" ? "warn" : "good");
        const left = el("span", "phone-remain", L(`残り ${fmtDuration(a.remaining)}`, `${fmtDuration(a.remaining)} left`), top);
        if (a.remaining < 60) left.classList.add("late");
        el("div", "phone-line", placeName(a.target), card);
        const track = el("div", "phone-track", "", card);
        el("div", "phone-bar", "", track).style.transform = `scaleX(${Math.max(0, Math.min(1, a.remaining / Math.max(1, a.limit)))})`;
        if (!a.heading) {
          const go = el("button", "btn delivery-primary phone-ok phone-go", tr("こちらへ向かう"), card);
          go.type = "button";
          go.addEventListener("click", () => this.onFocus(a.no));
        } else el("div", "phone-line phone-limit", tr("向かっている"), card);
        // やめる（罰金）。押すと「罰金を払ってやめるか」を聞き、「やめる」「続ける」から選ぶ（2026-12-03 のユーザーの指定。
        // 前は「もう一度押すとやめる」で、意味が伝わりにくかった）。10 秒選ばなければ元に戻る
        const fee = this.cancelFee(a.reward);
        const feeText = L(`${fee.toLocaleString("ja-JP")} 円`, yen(fee));
        const redraw = () => {
          this.paneKey = "";
          this.setInfo(info);
        };
        if (ask === a.no) {
          const box = el("div", "phone-cancel-ask", "", card);
          el("div", "phone-cancel-q", L(`罰金 ${feeText} を払って、この注文をやめる？`, `Pay a ${feeText} fee and cancel this order?`), box);
          const row = el("div", "phone-cancel-row", "", box);
          const yes = el("button", "btn phone-cancel-yes", L("やめる", "Cancel order"), row);
          yes.type = "button";
          yes.addEventListener("click", () => {
            this.cancelAsk = null;
            this.onCancel(a.no);
          });
          const no = el("button", "btn phone-cancel-no", L("続ける", "Keep"), row);
          no.type = "button";
          no.addEventListener("click", () => {
            this.cancelAsk = null;
            redraw();
          });
        } else {
          const cancel = el("button", "btn phone-cancel", L(`注文をやめる（罰金 ${feeText}）`, `Cancel order (fee ${feeText})`), card);
          cancel.type = "button";
          cancel.addEventListener("click", () => {
            this.cancelAsk = { no: a.no, until: performance.now() + 10000 };
            redraw();
          });
        }
      }
    } else {
      const k = kpis(p);
      k.classList.add("phone-kpis");
      kpi(k, L(`今日（${info.today.weekday}）`, `Today (${tr(`${info.today.weekday}曜`)})`), money(info.today.earned), L(`${info.today.delivered} 件`, `${info.today.delivered} delivered`));
      kpi(k, tr("所持金"), money(info.money), info.company ? nm(info.company) : "");
      const box = el("div", "phone-item phone-record", "", p);
      line(box, tr("今日 届けた"), L(`${info.today.delivered} 件（期限内 ${info.today.onTime} 件）`, `${info.today.delivered} (${info.today.onTime} on time)`));
      line(box, tr("合わせて 届けた"), L(`${info.total.delivered} 件`, `${info.total.delivered}`));
      line(box, tr("期限内"), info.total.delivered ? `${Math.round((info.total.onTime / info.total.delivered) * 100)}%` : "−");
      line(box, tr("常連の店"), L(`${info.total.regulars} 店`, `${info.total.regulars}`));
    }
    p.scrollTop = top;
  }

  /** 一覧の上の帯。text が空なら隠す。onTap があれば押せる（押すと経路を引く） */
  setTip(ja: string, onTap: (() => void) | null) {
    const text = tr(ja);
    if (this.tip.textContent !== text) {
      this.tip.textContent = text;
      this.tip.title = text;
    }
    this.tip.classList.toggle("hidden", !text || this.tab !== "orders");
    this.tip.classList.toggle("tappable", !!onTap);
    this.tip.disabled = !onTap;
    this.tipTap = onTap;
  }

  /** 上の帯の時刻（世界の時計。「11:24」） */
  setClock(text: string) {
    if (this.clock.textContent !== text) this.clock.textContent = text;
  }

  show(on: boolean) {
    this.root.classList.toggle("hidden", !on);
  }

  /** 一覧を描き直す（届いた物を足し、消えた物を薄くしてから外す） */
  update(items: PhoneItem[], note: string) {
    const n = items.filter((it) => !it.taken).length;
    const c = n ? L(`${n} 件`, `${n}`) : "";
    if (this.count.textContent !== c) this.count.textContent = c;
    if (this.homeBadge.textContent !== (n ? String(n) : "")) this.homeBadge.textContent = n ? String(n) : "";
    note = tr(note);
    if (this.state.textContent !== note) this.state.textContent = note;
    this.root.classList.toggle("has-items", n > 0);
    const emptyText = n ? "" : note ? note : tr("注文を待っている");
    if (this.empty.textContent !== emptyText) this.empty.textContent = emptyText;
    this.empty.classList.toggle("hidden", n > 0);
    const live = new Set(items.map((x) => x.order.no));
    for (const [no, r] of this.rows) {
      if (live.has(no) || r.gone) continue;
      // 期限が来た・受けた: 薄くしてから外す
      r.gone = true;
      r.root.classList.add("gone");
      setTimeout(() => {
        r.root.remove();
        this.rows.delete(no);
      }, 450);
      if (this.selected === no) {
        this.selected = null;
        this.onSelect(null);
      }
    }
    let prev: HTMLElement | null = null;
    for (const it of items) {
      let r = this.rows.get(it.order.no);
      if (!r || r.gone) {
        r = this.makeRow(it.order, it.talk ?? null);
        this.rows.set(it.order.no, r);
        // 新しい物は上（prev の後ろ、無ければ先頭）
        if (prev) prev.after(r.root);
        else this.tip.after(r.root);
      }
      prev = r.root;
      // 一覧から消えるまで（受けられる残り）。届ける期限（上の行の右）と取り違えないよう「受付」と書く
      const left = it.taken ? L("ほかの配達員が受けた", "Taken by another courier") : it.here ? tr("目の前") : L(`受付 残り ${fmtDuration(it.remain)}`, `Accept ${fmtDuration(it.remain)}`);
      if (r.remain.textContent !== left) r.remain.textContent = left;
      r.bar.style.transform = `scaleX(${it.here ? 1 : Math.max(0, Math.min(1, it.remain / it.life))})`;
      r.root.classList.toggle("soon", !it.here && it.remain < 15);
      r.root.classList.toggle("here", !!it.here);
      r.root.classList.toggle("taken", !!it.taken);
      r.way.classList.toggle("hidden", !it.sameWay);
      r.fight.classList.toggle("hidden", !it.contested);
      r.home.classList.toggle("hidden", !it.home || !!it.contested);
      const from = it.order.pickedAtStart ? L("その場で受け取り", "Pickup here") : placeName(it.order.pickup.name);
      if (r.from.textContent !== from) r.from.textContent = from;
      const fromKm = it.order.pickedAtStart ? "" : km(it.fromHere);
      if (r.fromKm.textContent !== fromKm) r.fromKm.textContent = fromKm;
      r.ok.disabled = !!it.block;
      const why = tr(it.block ?? "");
      if (r.why.textContent !== why) r.why.textContent = why;
      r.root.classList.toggle("open", this.selected === it.order.no);
    }
  }

  private makeRow(o: DeliveryOrder, talk: PhoneItem["talk"] = null): Row {
    const root = h("div", "phone-item new");
    setTimeout(() => root.classList.remove("new"), 600);
    if (talk) root.append(talkRow(talk.talk, talk.look, "talk-row phone-talk"));
    const top = h("div", "phone-top", "", root);
    h("span", "phone-reward", L(`${o.reward} 円`, yen(o.reward)), top);
    // 札は報酬と期限の間の枠に入れ、入りきらなければ枠の中で横に折り返す（前は札が 1 字ずつ縦に伸びて、カードが縦長になった。2026-12-04 のユーザーの指摘）
    const tags = h("span", "phone-tags", "", top);
    h("span", "phone-kind", o.source === "app" ? ORDER_KIND_LABELS[o.kind] : L(`${ORDER_KIND_LABELS[o.kind]}・${ORDER_SOURCE_LABELS[o.source]}`, `${tr(ORDER_KIND_LABELS[o.kind])} · ${tr(ORDER_SOURCE_LABELS[o.source])}`), tags);
    if (o.big) h("span", "phone-kind", "大きめ", tags);
    if (o.car) h("span", "phone-kind car-only", "車", tags);
    const way = h("span", "phone-kind same-way hidden", "同じ方面", tags);
    const fight = h("span", "phone-kind contested hidden", "接戦", tags);
    const home = h("span", "phone-kind turf-home hidden", "商圏", tags);
    // 2026-12-02 カードを詰めた（ユーザーの指定）: 報酬と札 / 受け取り / 届け先と届ける期限 / 受付の残りの帯と時間
    // 受け取りと届け先を 1 行ずつ。頭の点は地図・小地図の印と同じ色（受け取りは桃、届け先は緑）。名前は長いと「…」で切り、距離はいつも見せる
    const pick = h("div", "phone-line phone-stop pickup", "", root);
    const from = h("span", "phone-place", "", pick);
    const fromKm = h("span", "phone-km", "", pick);
    const drop = h("div", "phone-line phone-stop dropoff", "", root);
    h("span", "phone-place", placeName(o.dropoff.name), drop);
    h("span", "phone-km", km(o.distance), drop);
    // 届ける期限は届け先の行の右（2026-12-04。前は 1 行目の右で、札の入る幅が狭く、札が折り返してカードが縦に伸びた）
    h("span", "phone-due", L(`期限 ${fmtDuration(o.limit)}`, `Limit ${fmtDuration(o.limit)}`), drop);
    const foot = h("div", "phone-foot", "", root);
    const track = h("div", "phone-track", "", foot);
    const bar = h("div", "phone-bar", "", track);
    const remain = h("span", "phone-remain", "", foot);
    const act = h("div", "phone-act", "", root);
    const ok = h("button", "btn delivery-primary phone-ok", "受ける", act);
    ok.type = "button";
    ok.addEventListener("click", (e) => {
      e.stopPropagation();
      this.onAccept(o.no);
    });
    const why = h("div", "phone-why", "", act);
    root.addEventListener("click", () => {
      this.selected = this.selected === o.no ? null : o.no;
      for (const [no, r] of this.rows) r.root.classList.toggle("open", this.selected === no);
      this.onSelect(this.selected);
    });
    return { root, bar, remain, way, fight, home, from, fromKm, ok, why, gone: false };
  }
}
