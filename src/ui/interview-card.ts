// 正社員の面接（雇用の草案 5.2。2026-12-06 のユーザーの指定「事業所のどこかで面接（最初はダイアローグベースでOK）」）。
// 自分の営業所か事務所の近くで止まると「面接」の釦が出て、押すとダイアログ: 左に顔、右に履歴書、下に採用・不採用。
// 採用すると能力（配達の力・統率・段取り・土地読み）が開く。計算は src/shared/staff.ts。この札は表示と操作だけ。

import type { Crew } from "../shared/economy.ts";
import { L, yen } from "../shared/i18n.ts";
import { type Resume, type Verdict, VERDICT_LABELS } from "../shared/staff.ts";

export interface InterviewView {
  id: string;
  resume: Resume;
  /** 顔の SVG（crew-face.ts が作った物だけ） */
  face: string;
  /** 残りの日数 */
  left: number;
}

export class InterviewCard {
  private call: HTMLButtonElement | null = null;
  private root: HTMLElement | null = null;

  constructor(private readonly parent: HTMLElement) {}

  get isOpen() {
    return this.root !== null;
  }

  get calling() {
    return this.call !== null;
  }

  /** 止まった所の「面接」の釦（押すと onOpen） */
  showCall(name: string, more: number, onOpen: () => void) {
    const text = more > 0 ? L(`面接（${name}さんほか ${more} 人）`, `Interview (${name} +${more})`) : L(`面接（${name}さん）`, `Interview (${name})`);
    if (this.call?.textContent === text) return;
    this.hideCall();
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn interview-call";
    b.textContent = text;
    b.addEventListener("click", () => {
      this.hideCall();
      onOpen();
    });
    this.parent.append(b);
    this.call = b;
  }

  hideCall() {
    this.call?.remove();
    this.call = null;
  }

  /** 面接のダイアログ。決めたら onDecide（true で採用、false で不採用、null で後で）。why は採用できない理由（自分の組の枠・資金） */
  show(v: InterviewView, why: string | null, onDecide: (hire: boolean | null) => void) {
    this.hide();
    const root = document.createElement("div");
    root.className = "interview-card";
    root.setAttribute("role", "dialog");
    const body = document.createElement("div");
    body.className = "interview-body";
    const left = document.createElement("div");
    left.className = "interview-left";
    const face = document.createElement("span");
    face.className = "crew-face interview-face";
    face.innerHTML = v.face;
    const name = document.createElement("div");
    name.className = "interview-name";
    name.textContent = v.resume.name;
    const age = document.createElement("div");
    age.className = "interview-sub";
    age.textContent = L(`${v.resume.age} 歳・あと ${v.left} 日`, `Age ${v.resume.age}, ${v.left} days left`);
    left.append(face, name, age);
    const sheet = document.createElement("div");
    sheet.className = "interview-sheet";
    const head = document.createElement("div");
    head.className = "interview-title";
    head.textContent = L("履歴書", "Résumé");
    sheet.append(head);
    const row = (k: string, val: string) => {
      const r = document.createElement("div");
      r.className = "resume-row";
      const a = document.createElement("span");
      a.className = "resume-key";
      a.textContent = k;
      const b = document.createElement("span");
      b.className = "resume-val";
      b.textContent = val;
      r.append(a, b);
      sheet.append(r);
    };
    row(L("住まい", "Home"), v.resume.area);
    row(L("職歴", "Work"), v.resume.jobs.join(" ／ "));
    row(L("得意なこと", "Strengths"), v.resume.strengths.join(" ／ "));
    row(L("島の道", "Island roads"), v.resume.roads);
    row(L("資格", "Licenses"), v.resume.licenses.length ? v.resume.licenses.join("・") : L("無し", "None"));
    row(L("希望の日給", "Daily wage"), yen(v.resume.wage));
    body.append(left, sheet);
    const line = document.createElement("div");
    line.className = "interview-line";
    line.textContent = L(`「${v.resume.line}」`, `“${v.resume.line}”`);
    const acts = document.createElement("div");
    acts.className = "interview-actions";
    const btn = (label: string, cls: string, run: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn ${cls}`;
      b.textContent = label;
      b.addEventListener("click", run);
      acts.append(b);
    };
    btn(L("採用", "Hire"), "primary", () => onDecide(true));
    if (why) {
      (acts.lastElementChild as HTMLButtonElement).disabled = true;
      const w = document.createElement("span");
      w.className = "interview-why";
      w.textContent = why;
      acts.prepend(w);
    }
    btn(L("不採用", "Decline"), "", () => onDecide(false));
    btn(L("後で", "Later"), "", () => {
      this.hide();
      onDecide(null);
    });
    root.append(body, line, acts);
    this.parent.append(root);
    this.root = root;
  }

  /** 採用した後: 開いた能力と、履歴書との差の一言。next があれば「次の人」 */
  showHired(v: InterviewView, m: Crew, verdict: Verdict, joined: number, why: string | null, next: (() => void) | null) {
    this.hide();
    const root = document.createElement("div");
    root.className = "interview-card";
    root.setAttribute("role", "dialog");
    const body = document.createElement("div");
    body.className = "interview-body";
    const left = document.createElement("div");
    left.className = "interview-left";
    const face = document.createElement("span");
    face.className = "crew-face interview-face";
    face.innerHTML = v.face;
    const name = document.createElement("div");
    name.className = "interview-name";
    name.textContent = v.resume.name;
    const tag = document.createElement("div");
    tag.className = `interview-verdict v-${verdict}`;
    tag.textContent = L(VERDICT_LABELS[verdict], verdict === "above" ? "Better than the résumé" : verdict === "below" ? "Worse than the résumé" : "About as written");
    left.append(face, name, tag);
    const sheet = document.createElement("div");
    sheet.className = "interview-sheet";
    const head = document.createElement("div");
    head.className = "interview-title";
    head.textContent = L("採用！ 能力", "Hired! Abilities");
    sheet.append(head);
    const row = (k: string, val: string) => {
      const r = document.createElement("div");
      r.className = "resume-row";
      const a = document.createElement("span");
      a.className = "resume-key";
      a.textContent = k;
      const b = document.createElement("span");
      b.className = "resume-val";
      b.textContent = val;
      r.append(a, b);
      sheet.append(r);
    };
    row(L("配達の力", "Delivery"), L(`速さ ${m.speed.toFixed(2)} 倍`, `Speed ×${m.speed.toFixed(2)}`));
    row(L("受け持ち", "Team size"), L(`アルバイト ${m.cmd} 人まで受け持てる`, `Up to ${m.cmd} part-timers`));
    row(L("段取り", "Planning"), L(`チームのアルバイトの配達件数 +${Math.round((m.prep ?? 0) * 100)}%`, `Team deliveries +${Math.round((m.prep ?? 0) * 100)}%`));
    row(L("土地読み", "Area sense"), [L("0 段（営業所の周りで働く）", "0 (works around depots)"), L("1 段（運びきれない注文の多い辺りへチームを回す）", "1 (sends the team where orders go undelivered)"), L("2 段（ほかの業者に取られそうな丁目も守る）", "2 (also defends blocks rivals are taking)"), L("3 段（2 段に加えて、配達できる距離 +15%）", "3 (level 2, plus delivery range +15%)")][m.read ?? 0]);
    row(L("日給", "Daily wage"), yen(m.wage));
    body.append(left, sheet);
    const line = document.createElement("div");
    line.className = "interview-line plain";
    line.textContent = why ?? (joined > 0 ? L(`自分のチームのアルバイト ${joined} 人がこのチームに移った`, `${joined} part-timers moved from your team to this one`) : L("チームはまだ空き。アルバイトを雇うと、このチームに入る", "The team is empty. New part-timers will join it"));
    const acts = document.createElement("div");
    acts.className = "interview-actions";
    const btn = (label: string, cls: string, run: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn ${cls}`;
      b.textContent = label;
      b.addEventListener("click", run);
      acts.append(b);
    };
    if (next) btn(L("次の人", "Next"), "primary", next);
    btn(L("閉じる", "Close"), next ? "" : "primary", () => this.hide());
    root.append(body, line, acts);
    this.parent.append(root);
    this.root = root;
  }

  hide() {
    this.root?.remove();
    this.root = null;
  }
}
