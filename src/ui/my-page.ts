// マイページ（配達の草案 32 章）: 今の自分の様子を一通り見る画面。メニューの上の列の「マイページ」から開く。
// 段（アルバイト・個人・経営）、お金と今日の稼ぎ、届けた件数、体の具合、自転車、装備、持っている注文、段の道筋（36 章）、直近の稼ぎ。
// 数字は src/game.ts が集めて渡す。この画面は表示だけ。文言は操作・状態・事実情報だけ。

import type { Achievement } from "../shared/achievements.ts";
import type { CareerStep, DayRecord } from "../shared/career.ts";
import { DAILY_BONUS, type DailyGoal } from "../shared/daily-goals.ts";
import { L } from "../shared/i18n.ts";
import { bars, chip, el, kpi, kpis, meter, progress, section, yen } from "./widgets.ts";

export interface MyPageInfo {
  /** 段の札（「アルバイト」「経営 ○○便（中堅）」など）と、その色 */
  stage: string;
  stageColor: string | null;
  /** 所持金（経営している時は業者の資金も） */
  money: number;
  companyCash: number | null;
  today: { weekday: string; delivered: number; earned: number };
  delivered: number;
  onTime: number;
  /** 常連になった店の数 */
  regulars: number;
  energy: number;
  legs: number;
  exhausted: boolean;
  care: { label: string; share: number }[];
  /** 乗り物の欄の見出しと右の補足（自転車・自分の車） */
  vehicleTitle: string;
  vehicleNote: string;
  gear: string;
  carry: number;
  deliveries: { phase: "pickup" | "dropoff"; target: string; reward: number; remaining: number }[];
  /** 段の道筋（配達の草案 36 章 D8b）。並びの順に、済んだか・条件・使えるようになる物 */
  career: CareerStep[];
  /** 今日の目当て（App Store の草案 3.1 の 2）。無ければ欄を出さない */
  daily?: DailyGoal[];
  /** 実績（島の草案 6 章） */
  achievements: Achievement[];
  /** 直近の日ごとの稼ぎ（古い順、今日を含む） */
  days: DayRecord[];
  /** 世界の日の数から曜日の字 */
  weekdayOf: (day: number) => string;
}

// 英語は数だけ（「3 / 10」。単位は欄の名前で分かる）
const fmtUnit = (u: "yen" | "count" | "person" | "area") => (n: number) => (u === "yen" ? yen(n) : L(u === "count" ? `${Math.round(n)} 件` : u === "area" ? `${Math.round(n)} 地区` : `${Math.round(n)} 人`, `${Math.round(n)}`));
/** 曜日の字（英語は略した名前。1 字の鍵は表に置かず、ここで引く） */
const WEEKDAYS_EN: Record<string, string> = { 月: "Mon", 火: "Tue", 水: "Wed", 木: "Thu", 金: "Fri", 土: "Sat", 日: "Sun" };
const wd = (s: string) => L(s, WEEKDAYS_EN[s] ?? s);
/** 届けた件数（「3 件」「3 deliveries」） */
const jobs = (n: number) => L(`${n} 件`, `${n} ${n === 1 ? "delivery" : "deliveries"}`);
const mmss = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export class MyPage {
  readonly root: HTMLElement;
  private body: HTMLElement;
  private info: (() => MyPageInfo | null) | null = null;
  private timer = 0;

  constructor() {
    this.root = el("div", "stamp-book my-page hidden");
    document.body.appendChild(this.root);
    const head = el("div", "stamp-head", "", this.root);
    el("div", "stamp-title", "マイページ", head);
    const close = el("button", "btn", "閉じる", head);
    close.type = "button";
    close.addEventListener("click", () => this.close());
    this.body = el("div", "stamp-list my-page-body", "", this.root);
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  open(info: () => MyPageInfo | null) {
    this.info = info;
    this.render();
    this.root.classList.remove("hidden");
    clearInterval(this.timer);
    // 開いている間は 1 秒ごとに描き直す（残りの時間・体力が動く）
    this.timer = window.setInterval(() => this.render(), 1000);
  }

  close() {
    this.root.classList.add("hidden");
    clearInterval(this.timer);
  }

  private render() {
    const i = this.info?.();
    if (!i) return;
    const top = this.body.scrollTop;
    this.body.replaceChildren();
    const badge = el("div", "my-stage", "", this.body);
    const b = el("span", "w-badge", i.stage, badge);
    if (i.stageColor) {
      b.style.background = i.stageColor;
      b.style.color = "#fff";
    }

    const k = kpis(this.body);
    kpi(k, "所持金", yen(i.money), i.companyCash !== null ? L(`業者の資金 ${yen(i.companyCash)}`, `Company funds ${yen(i.companyCash)}`) : "", "accent");
    kpi(k, L(`今日（${i.today.weekday}）の稼ぎ`, `Today (${wd(i.today.weekday)})`), yen(i.today.earned), jobs(i.today.delivered), i.today.earned > 0 ? "good" : "plain");
    kpi(k, "届けた件数", L(`${i.delivered} 件`, `${i.delivered}`), L(`常連の店 ${i.regulars} 店`, `${i.regulars} regular ${i.regulars === 1 ? "shop" : "shops"}`));
    kpi(k, "期限内", i.delivered ? `${Math.round((i.onTime / i.delivered) * 100)}%` : "−", L(`${i.onTime} 件`, `${i.onTime} on time`), i.delivered && i.onTime / i.delivered < 0.8 ? "bad" : "plain");

    if (i.daily?.length) {
      const got = i.daily.filter((g) => g.done).length;
      const dg = section(this.body, "今日の目当て", L(`${got} / ${i.daily.length}・1 つ ${yen(DAILY_BONUS)}`, `${got} / ${i.daily.length} · ${yen(DAILY_BONUS)} each`));
      for (const g of i.daily) {
        const card = el("div", `w-card daily-goal ${g.done ? "career-done" : "career-now"}`, "", dg);
        const head = el("div", "w-card-head", "", card);
        chip(head, g.done ? "済み" : "まだ", g.done ? "good" : "accent");
        el("span", "w-card-title", g.title, head);
        if (!g.done) progress(card, "進み具合", g.now, g.goal, g.unit === "yen" ? yen : (n) => `${Math.round(n)}`);
      }
    }

    const body = section(this.body, "体の具合", i.exhausted ? "脚が尽きた（20% まで抑える）" : "");
    meter(body, "体力", i.energy, `${Math.round(i.energy * 100)}%`);
    meter(body, "脚", i.legs, `${Math.round(i.legs * 100)}%`);

    const bike = section(this.body, i.vehicleTitle, i.vehicleNote);
    for (const c of i.care) meter(bike, c.label, c.share, `${Math.round(c.share * 100)}%`);
    const gear = el("div", "my-chips", "", bike);
    chip(gear, i.gear, "accent");
    chip(gear, L(`同時に ${i.carry} 件まで`, `Up to ${i.carry} at once`));

    const dl = section(this.body, "持っている注文", L(`${i.deliveries.length} / ${i.carry} 件`, `${i.deliveries.length} / ${i.carry}`));
    if (!i.deliveries.length) el("div", "w-note", "無い（配達アプリで受ける）", dl);
    for (const d of i.deliveries) {
      const card = el("div", "w-card", "", dl);
      const head = el("div", "w-card-head", "", card);
      chip(head, d.phase === "pickup" ? "受け取り" : "届け先", d.phase === "pickup" ? "warn" : "good");
      el("span", "w-card-title", d.target, head);
      el("span", "w-card-right", yen(d.reward), head);
      el("div", "w-note", L(`残り ${mmss(d.remaining)}`, `${mmss(d.remaining)} left`), card).classList.toggle("my-late", d.remaining < 60);
    }

    if (i.days.length) {
      const sum = i.days.reduce((a, d) => a + d.earned, 0);
      const n = i.days.reduce((a, d) => a + d.delivered, 0);
      const s = section(this.body, L(`直近 ${i.days.length} 日の稼ぎ`, `Earnings, last ${i.days.length} days`), L(`${yen(sum)}・${n} 件`, `${yen(sum)} · ${jobs(n)}`));
      const last = i.days.length - 1;
      bars(
        s,
        i.days.map((d) => d.earned),
        i.days.map((d, k) => (k === last ? "今日" : wd(i.weekdayOf(d.day)))),
        (v) => (v >= 10_000 ? `${Math.round(v / 1000)}k` : v ? `${Math.round(v / 100) / 10}k` : ""),
      );
    }

    const now = i.career.find((c) => !c.done) ?? null;
    const done = i.career.filter((c) => c.done).length;
    const road = section(this.body, "段の道筋", `${done} / ${i.career.length}`);
    for (const c of i.career) {
      const state = c.done ? "done" : c === now ? "now" : "later";
      const card = el("div", `w-card career-step career-${state}`, "", road);
      const head = el("div", "w-card-head", "", card);
      chip(head, c.done ? "済み" : c === now ? L("次", "Next") : L("先", "Later"), c.done ? "good" : c === now ? "accent" : "plain");
      el("span", "w-card-title", c.title, head);
      el("div", "w-note", c.unlocks, card);
      if (c === now) for (const r of c.rows) progress(card, r.label, r.now, r.goal, fmtUnit(r.unit));
    }

    // 実績: 取った物を先に、取っていない物は進み具合
    const got = i.achievements.filter((a) => a.done);
    const ach = section(this.body, "実績", `${got.length} / ${i.achievements.length}`);
    for (const a of [...got, ...i.achievements.filter((x) => !x.done)]) {
      const card = el("div", `w-card achievement ${a.done ? "career-done" : "career-later"}`, "", ach);
      const head = el("div", "w-card-head", "", card);
      chip(head, a.done ? "済み" : "まだ", a.done ? "good" : "plain");
      el("span", "w-card-title", a.title, head);
      el("div", "w-note", a.detail, card);
      if (!a.done && a.goal) progress(card, "進み具合", a.now ?? 0, a.goal, (n) => `${Math.round(n)}`);
    }
    this.body.scrollTop = top;
  }
}
