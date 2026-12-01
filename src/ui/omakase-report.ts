// おまかせの間の報告（配達の草案 42.5）: 戻った時に、届けた件数・稼ぎ・食事代・時間の帯（配達・サボり・サイクリング）・長く続いた出来事を出す。
// 文言は事実だけ。一言だけ、おまかせの自分の口調で添える（42.8 の 91、人の言葉の規則 38.6）。計算は src/shared/omakase.ts。

import "./omakase-report.css";
import { L, tr, yen } from "../shared/i18n.ts";
import { type OmakaseResult, SELF_HOURLY, omakaseBand, omakaseNet, omakaseRuns, omakaseTimes } from "../shared/omakase.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

/** 「7時間12分」の形 */
export function fmtSpan(ms: number): string {
  const m = Math.round(ms / 60_000);
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  if (!hh) return L(`${mm}分`, `${mm} min`);
  return mm ? L(`${hh}時間${mm}分`, `${hh} h ${mm} min`) : L(`${hh}時間`, `${hh} h`);
}

const clock = (ms: number) => {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const km = (m: number) => (m / 1000).toFixed(1);

/** おまかせの自分の一言（いちばん長かった事に結びつける） */
function remark(r: OmakaseResult): string {
  const t = omakaseTimes(r);
  if (r.capped) return L("途中から寝てた。", "Fell asleep partway through.");
  if (t.ride >= t.work && t.ride >= t.slack) return L(`ちょっと遠くまで走ってた。${km(r.rideM)}km。`, `Went for a ride. ${km(r.rideM)} km.`);
  if (t.slack >= t.work) return L("だいぶ休んでた。", "Took a lot of breaks.");
  return L(`${r.delivered}件、ちゃんと届けたよ。`, `Delivered ${r.delivered}. Really.`);
}

export class OmakaseReport {
  readonly root: HTMLElement;
  private card: HTMLElement;
  onClose: () => void = () => {};

  constructor(parent: HTMLElement = document.body) {
    this.root = h("div", "omakase-report hidden", "", parent);
    this.card = h("div", "omakase-card", "", this.root);
    this.root.setAttribute("role", "dialog");
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  show(r: OmakaseResult, seed: number) {
    this.card.replaceChildren();
    // 横の低い画面では 2 列に並べる（omakase-report.css）
    let c = h("div", "omakase-col", "", this.card);
    const t = omakaseTimes(r);
    const head = h("div", "omakase-head", "", c);
    h("span", "omakase-title", L("おまかせの間", "While on autopilot"), head);
    h("span", "omakase-span", fmtSpan(r.to - r.from), head);
    if (r.capped) h("div", "omakase-note", L("24時間で止めた", "Stopped at 24 h"), c);
    h("div", "omakase-remark", remark(r), c);

    const rows = h("dl", "omakase-rows", "", c);
    const row = (k: string, v: string, cls = "") => {
      h("dt", "", k, rows);
      h("dd", cls, v, rows);
    };
    row(tr("届けた"), L(`${r.delivered} 件`, `${r.delivered}`));
    row(L("稼ぎ", "Earned"), yen(r.earned));
    row(L("食事・飲み物", "Food & drinks"), r.food ? `−${yen(r.food)}` : yen(0));
    const net = omakaseNet(r);
    row(L("差し引き", "Net"), `${net >= 0 ? "+" : "−"}${yen(Math.abs(net))}`, "omakase-net");

    c = h("div", "omakase-col", "", this.card);
    const band = h("div", "omakase-band", "", c);
    for (const k of omakaseBand(r)) h("i", `k-${k}`, "", band);
    const legend = h("div", "omakase-legend", "", c);
    const item = (k: string, label: string, ms: number, extra = "") => {
      const e = h("span", "", "", legend);
      h("i", `k-${k}`, "", e);
      e.append(`${label} ${fmtSpan(ms)}${extra}`);
    };
    item("w", tr("配達"), t.work);
    item("s", L("サボり", "Breaks"), t.slack);
    item("r", tr("サイクリング"), t.ride, L(`（${km(r.rideM)} km）`, ` (${km(r.rideM)} km)`));

    const runs = omakaseRuns(r, seed, 3);
    if (runs.length) {
      const ul = h("ul", "omakase-events", "", c);
      for (const x of runs) {
        const span = `${clock(x.from)}〜${clock(x.to)}`;
        h("li", "", x.kind === "r" ? L(`${span} サイクリング ${km(x.rideM)} km`, `${span} Ride ${km(x.rideM)} km`) : L(`${span} サボり`, `${span} Break`), ul);
      }
    }
    h("div", "omakase-note", L(`自分で走ると 1 時間 ${yen(SELF_HOURLY.bag)}ほど`, `Riding yourself: about ${yen(SELF_HOURLY.bag)} an hour`), c);
    const btn = h("button", "btn primary omakase-close", tr("閉じる"), c);
    btn.type = "button";
    btn.addEventListener("click", () => {
      this.root.classList.add("hidden");
      this.onClose();
    });
    this.root.classList.remove("hidden");
  }
}
