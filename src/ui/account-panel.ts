// アカウントの画面（配達の草案 23.3、D6a）: ログイン・新しく作る・同期の状態・ログアウト・パスワードの変更・削除、
// ほかの端末の保存との食い違い、ゲストの保存を移すか。文言は操作・状態・事実情報だけ（CLAUDE.md）。
// 食い違いは、新しい方を先に・目立たせて並べ、選んだらもう一度確かめる（2026-12-06 のユーザーの指定。誤タップで違う方を上書きしないように）。

import * as acc from "../online/account.ts";
import { api, ApiError } from "../online/api.ts";
import { type CloudDoc, loginIdProblem, PASSWORD_MAX, passwordProblem } from "../shared/online.ts";
import { type SyncPick, type SyncSide, summarizeDoc } from "../shared/save-sync.ts";
import { WORLD_LABELS } from "../world-choice.ts";
import { L, lang, tr, yen } from "../shared/i18n.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

const btn = (label: string, parent: HTMLElement, cls = "") => {
  const b = h("button", `btn ${cls}`.trim(), label, parent);
  b.type = "button";
  return b;
};

/** 同期した時刻（「12/5 11:20」の形。0 は「—」）。ホームのアカウントの行でも使う */
export const when = (ms: number) => (ms ? new Date(ms).toLocaleString(lang() === "en" ? "en-US" : "ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

/** 保存一式の中身の要約（世界ごと）。読めない項目は飛ばす。time: 世界ごとの保存の時刻も出す */
export function docLines(d: CloudDoc, time = true): string[] {
  const out: string[] = [];
  for (const s of summarizeDoc(d)) {
    const parts = [tr(WORLD_LABELS[s.world])];
    if (s.odometer !== null) parts.push(`${(s.odometer / 1000).toFixed(1)} km`);
    if (s.money !== null) parts.push(L(`所持金 ${Math.round(s.money).toLocaleString("ja-JP")} 円`, `Money ${yen(Math.round(s.money))}`));
    if (s.delivered !== null) parts.push(L(`届けた ${s.delivered} 件`, `${s.delivered} delivered`));
    if (time && s.savedAt) parts.push(L(`保存 ${when(s.savedAt)}`, `Saved ${when(s.savedAt)}`));
    out.push(parts.join(L("・", " · ")));
  }
  return out.length ? out : ["保存なし"];
}

const SIDE_NAME: Record<SyncSide, [string, string]> = { local: ["この端末の保存", "This device's save"], server: ["サーバーの保存", "Server save"] };
const sideName = (s: SyncSide) => L(...SIDE_NAME[s]);
const other = (s: SyncSide): SyncSide => (s === "local" ? "server" : "local");

/** 勧める理由（事実だけ） */
function pickReason(p: SyncPick): string {
  switch (p.reason) {
    case "only":
      return p.pick === "local" ? L("サーバーの保存は空", "The server save is empty") : L("この端末の保存は空", "This device's save is empty");
    case "unchanged":
      return L("前の同期の後、ほかの端末で進んだ", "Progress was made on another device after the last sync");
    case "newer":
      return L("最後に変わった日時が新しい", "Changed more recently");
    case "progress":
      return L("日時が近いので、届けた件数・走った距離の多い方", "Times are close: more deliveries / distance");
    case "tie":
      return L("決め手が無いので、サーバーの方", "No difference: the server's");
  }
}

/** 再確認の「上書きする」を押せるようになるまで（選ぶボタンの連打がそのまま確定にならないように） */
const CONFIRM_ARM_MS = 800;

export class AccountPanel {
  readonly root: HTMLElement;
  private body: HTMLElement;
  private busy = false;
  /** 処理の間に同期の状態が変わった（終わってから描き直す） */
  private stale = false;
  /** ゲストの保存を移すかを聞いている間は描き直さない（答えると読み込み直す） */
  private asking = false;
  /** 食い違いで選んだ方（もう一度確かめている間） */
  private confirming: SyncSide | null = null;
  /** 読み込み直す。save: 今の状態を保存してから（false なら保存せずに。サーバーの保存を手元に入れた後） */
  onReload: (save: boolean) => void = () => {};
  /** 読み込み直さずに、今のゲームをログインしたアカウントの保存として続ける（ゲストの保存を移した時・アカウントの保存がまだ無い時） */
  onKeep: () => void = () => {};
  /** 今の状態をすぐ保存する（ログイン・ログアウトの前） */
  onSaveNow: () => Promise<void> = async () => {};

  constructor() {
    this.root = h("div", "stamp-book account hidden");
    document.body.appendChild(this.root);
    const head = h("div", "stamp-head", "", this.root);
    h("div", "stamp-title", "アカウント", head);
    btn("閉じる", head).addEventListener("click", () => this.close());
    this.body = h("div", "stamp-list account-body", "", this.root);
    acc.onSyncState(() => {
      if (!this.isOpen || this.asking) return;
      if (this.busy) this.stale = true;
      else void this.render();
    });
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  open() {
    this.root.classList.remove("hidden");
    void this.render();
  }

  close() {
    this.root.classList.add("hidden");
    this.confirming = null;
  }

  private section(title: string) {
    h("div", "company-sub", title, this.body);
  }

  private row(k: string, v: string) {
    const r = h("div", "account-row", "", this.body);
    h("span", "account-key", k, r);
    return h("span", "account-val", v, r);
  }

  private async render() {
    const choice = await acc.syncChoice();
    this.body.replaceChildren();
    this.root.classList.toggle("choosing", !!choice);
    if (choice) return this.renderRemote(choice);
    this.confirming = null;
    const a = acc.currentAccount();
    if (a) return await this.renderSignedIn();
    const expired = acc.expiredAccount();
    if (expired) {
      h("div", "account-note", L(`${expired.loginId} のログインの期限が切れた。ログインし直すと、この端末で進めた分を送る。`, `${expired.loginId}: sign-in expired. Sign in again to send the progress made on this device.`), this.body);
      this.renderForm("login", expired.loginId);
      this.section("ゲストで遊ぶ");
      h("div", "account-note", "この端末のゲストの保存で走る。アカウントの保存はこの端末に残る。", this.body);
      btn("ゲストで遊ぶ", this.body).addEventListener("click", () => void this.run(async () => {
        await acc.signOut();
        this.onReload(false);
      }));
      return;
    }
    h("div", "account-note", "ログインすると、保存をサーバーに置き、ほかの端末でも同じ続きから走れる。メールを持たないので、パスワードを忘れると戻せない。", this.body);
    this.renderForm("login", acc.lastLoginId());
    this.section("新しく作る");
    this.renderForm("register", "");
  }

  /** ログイン・新しく作るの入力 */
  private renderForm(kind: "login" | "register", id0: string) {
    const form = h("form", "account-form", "", this.body);
    const field = (label: string, type: string, auto: string, value = "") => {
      const l = h("label", "account-field", "", form);
      h("span", "", label, l);
      const i = h("input", "", "", l);
      i.type = type;
      i.autocomplete = auto as AutoFill;
      i.value = value;
      i.maxLength = PASSWORD_MAX;
      i.spellcheck = false;
      i.autocapitalize = "off";
      return i;
    };
    const id = field("ユーザー ID", "text", "username", id0);
    const pw = field("パスワード", "password", kind === "login" ? "current-password" : "new-password");
    const pw2 = kind === "register" ? field("パスワード（もう一度）", "password", "new-password") : null;
    const err = h("div", "account-error", "", form);
    const submit = h("button", "btn primary", kind === "login" ? "ログイン" : "作ってログイン", form);
    submit.type = "submit";
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (this.busy) return;
      const loginId = id.value.trim();
      const problem = kind === "register" ? loginIdProblem(loginId) ?? passwordProblem(pw.value, loginId) ?? (pw.value !== pw2!.value ? "2 つのパスワードが違う" : null) : !loginId || !pw.value ? "ユーザー ID とパスワードを入れる" : null;
      if (problem) {
        err.textContent = tr(problem);
        return;
      }
      // 今どの段かを出す（ログインに時間がかかると止まって見えたため。2026-12-03 のユーザーの指摘）
      const step = (t: string) => {
        err.textContent = `${tr(t)}…`;
        err.classList.add("working");
        submit.textContent = tr(t);
      };
      step("この端末の保存を書いている");
      void this.run(async () => {
        try {
          await this.onSaveNow();
          step(kind === "login" ? "ログインしている" : "アカウントを作っている");
          const res = kind === "login" ? await api.login(loginId, pw.value) : await api.register(loginId, pw.value);
          step("アカウントの保存を受け取っている");
          const r = await acc.signIn(res);
          err.classList.remove("working");
          submit.textContent = tr(kind === "login" ? "ログイン" : "作ってログイン");
          if (r.canTakeGuest) await this.renderTakeGuest(r.accountToo);
          else if (r.check === "conflict") await this.render();
          else if (r.check !== "updated" && !(await acc.accountHasLocal())) {
            // アカウントの保存がまだ無い: 読み込み直さずにそのまま続ける（2026-12-03 のユーザーの指定）
            this.onKeep();
            await this.render();
          } else this.onReload(false);
        } catch (e) {
          err.classList.remove("working");
          submit.textContent = tr(kind === "login" ? "ログイン" : "作ってログイン");
          err.textContent = tr(e instanceof ApiError ? e.message : "ログインできなかった");
        }
      });
    });
  }

  /**
   * ゲストの保存を、作った（入った）アカウントへ移すか。accountToo: アカウントの保存もある（どちらで続けるかを選ぶ。
   * 移すとアカウントの保存を上書きする。2026-12-04 のユーザーの報告で足した）
   */
  private async renderTakeGuest(accountToo: boolean) {
    this.asking = true;
    const guest = docLines(await acc.guestSnapshot());
    const mine = accountToo ? docLines(await acc.localSnapshot()) : [];
    this.body.replaceChildren();
    this.section("この端末のゲストの保存");
    for (const l of guest) h("div", "account-note", l, this.body);
    if (accountToo) {
      this.section("このアカウントの保存");
      for (const l of mine) h("div", "account-note", l, this.body);
      h("div", "account-note", "移すと、アカウントの保存はゲストの保存で上書きされ、ゲストの方からは消える。戻せない。", this.body);
    } else h("div", "account-note", "このアカウントへ移すと、ゲストの方からは消える。", this.body);
    const actions = h("div", "account-actions", "", this.body);
    btn("このアカウントへ移す", actions, "primary").addEventListener("click", () => void this.run(async () => {
      await acc.takeGuestData();
      // 移した保存は今のゲームと同じなので、読み込み直さずにそのまま続ける
      this.asking = false;
      this.onKeep();
      await this.render();
    }));
    btn(accountToo ? "アカウントの保存で続ける" : "移さない", actions).addEventListener("click", () => this.onReload(false));
  }

  private async renderSignedIn() {
    const a = acc.currentAccount()!;
    const sent = await acc.lastSyncedAt();
    // 読んでいる間にほかの描き直しが入っても、二重にならないように
    this.body.replaceChildren();
    this.row("ユーザー ID", a.loginId);
    this.row("登録番号", String(a.regNo));
    const sync = this.row("同期", acc.SYNC_LABELS[acc.syncState()]);
    this.row("最後に同期した", when(sent));
    h("div", "account-note", L("遊んでいる間は自動で送る（保存のあと、1 分に 1 回まで）。アプリを閉じる時も送る。", "Sent automatically while you play (after saving, at most once a minute) and when you leave the app."), this.body);
    const actions = h("div", "account-actions", "", this.body);
    const send = btn("今すぐ送る", actions);
    send.addEventListener("click", () => void this.run(async () => {
      // 押したらすぐ、送っていると分かるように（保存と送るのに数秒かかることがある）
      send.textContent = tr("送っている…");
      sync.textContent = tr(acc.SYNC_LABELS.syncing);
      sync.classList.add("working");
      await this.onSaveNow();
      await acc.pushNow();
      this.stale = true;
    }));
    btn("ログアウト", actions).addEventListener("click", () => void this.run(async () => {
      await this.onSaveNow();
      const sent = await acc.signOut();
      if (!sent) window.alert(tr("送れていない保存はこの端末に残した。次にログインした時に送る。"));
      this.onReload(false);
    }));

    this.section("パスワードを変える");
    const pf = h("form", "account-form", "", this.body);
    const input = (label: string, auto: string, form: HTMLElement) => {
      const l = h("label", "account-field", "", form);
      h("span", "", label, l);
      const i = h("input", "", "", l);
      i.type = "password";
      i.autocomplete = auto as AutoFill;
      i.maxLength = PASSWORD_MAX;
      return i;
    };
    const cur = input("今のパスワード", "current-password", pf);
    const next = input("新しいパスワード", "new-password", pf);
    const perr = h("div", "account-error", "", pf);
    h("button", "btn", "変える", pf).setAttribute("type", "submit");
    pf.addEventListener("submit", (e) => {
      e.preventDefault();
      const problem = passwordProblem(next.value, a.loginId);
      if (problem) {
        perr.textContent = tr(problem);
        return;
      }
      perr.textContent = tr("確かめている");
      void this.run(async () => {
        try {
          await acc.changePassword(cur.value, next.value);
          perr.textContent = tr("変えた。ほかの端末はログアウトした");
          cur.value = next.value = "";
        } catch (err) {
          perr.textContent = tr(err instanceof ApiError ? err.message : "変えられなかった");
        }
      });
    });

    this.section("アカウントを消す");
    h("div", "account-note", "サーバーの保存とアカウントを消す。この端末のゲストの保存は残る。戻せない。", this.body);
    const df = h("form", "account-form", "", this.body);
    const dpw = input("パスワード", "current-password", df);
    const derr = h("div", "account-error", "", df);
    const del = h("button", "btn danger", "消す", df);
    del.type = "submit";
    let armed = false;
    df.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!armed) {
        armed = true;
        del.textContent = tr("もう一度押すと消す");
        return;
      }
      derr.textContent = tr("確かめている");
      void this.run(async () => {
        try {
          await acc.deleteAccount(dpw.value);
          this.onReload(false);
        } catch (err) {
          armed = false;
          del.textContent = tr("消す");
          derr.textContent = tr(err instanceof ApiError ? err.message : "消せなかった");
        }
      });
    });
  }

  /**
   * ほかの端末で進んだ保存、または食い違い。新しい方（勧める方）を先に・目立たせて並べる。
   * どちらかを押すと、何が消えるかを出してもう一度確かめる（renderConfirm）
   */
  private renderRemote(c: acc.SyncChoice) {
    if (this.confirming) return this.renderConfirm(c, this.confirming);
    this.row("同期", acc.SYNC_LABELS[acc.syncState()]);
    h(
      "div",
      "account-note",
      c.kind === "conflict"
        ? L("この端末とサーバーの両方で進んでいる。残す方を選ぶと、もう一方は消える。", "Both this device and the server have progress. Pick the one to keep; the other is erased.")
        : L("ほかの端末で進んだ保存がサーバーにある。残す方を選ぶと、もう一方は消える。", "The server has progress from another device. Pick the one to keep; the other is erased."),
      this.body,
    );
    const grid = h("div", "sync-choice", "", this.body);
    for (const side of [c.pick.pick, other(c.pick.pick)]) {
      const best = side === c.pick.pick;
      const card = h("div", `sync-card${best ? " best" : ""}`, "", grid);
      card.dataset.side = side;
      const head = h("div", "sync-card-head", "", card);
      h("span", "sync-card-title", sideName(side), head);
      if (best) h("span", "sync-badge", ["newer", "unchanged", "only"].includes(c.pick.reason) ? L("新しい", "Newer") : L("おすすめ", "Suggested"), head);
      const at = side === "local" ? c.pick.localAt : c.pick.serverAt;
      h("div", "sync-card-when", L(`最後に変わった ${when(at)}`, `Last changed ${when(at)}`), card);
      if (best) h("div", "sync-card-why", pickReason(c.pick), card);
      for (const l of docLines(side === "local" ? c.local : c.server.data, false)) h("div", "account-note", l, card);
      btn(L(`${sideName(side)}で上書き`, `Overwrite with ${sideName(side).toLowerCase()}`), card, best ? "primary" : "").addEventListener("click", () => {
        if (this.busy) return;
        this.confirming = side;
        void this.render();
      });
    }
  }

  /** 選んだ方でもう一度確かめる: 何で上書きし、何が消えるか。「戻る」を先（左）に、「上書きする」は少し待ってから押せる */
  private renderConfirm(c: acc.SyncChoice, keep: SyncSide) {
    const lose = other(keep);
    const doc = (s: SyncSide) => (s === "local" ? c.local : c.server.data);
    const at = (s: SyncSide) => (s === "local" ? c.pick.localAt : c.pick.serverAt);
    this.section(L(`${sideName(keep)}で上書きする`, `Overwrite with ${sideName(keep).toLowerCase()}`));
    h("div", "account-note sync-warn", L(`${sideName(lose)}（最後に変わった ${when(at(lose))}）は消える。戻せない。`, `${sideName(lose)} (last changed ${when(at(lose))}) will be erased. This can't be undone.`), this.body);
    if (keep !== c.pick.pick) h("div", "account-note sync-warn", L("新しい方（勧めた方）ではない方を選んでいる。", "You picked the one that is not suggested (not the newer one)."), this.body);
    const grid = h("div", "sync-choice", "", this.body);
    const card = (s: SyncSide, label: string, cls: string) => {
      const el = h("div", `sync-card ${cls}`, "", grid);
      el.dataset.side = s;
      const head = h("div", "sync-card-head", "", el);
      h("span", "sync-card-title", label, head);
      h("div", "sync-card-when", `${sideName(s)}・${L(`最後に変わった ${when(at(s))}`, `last changed ${when(at(s))}`)}`, el);
      for (const l of docLines(doc(s), false)) h("div", "account-note", l, el);
    };
    card(keep, L("残る", "Kept"), "keep");
    card(lose, L("消える", "Erased"), "lose");
    const actions = h("div", "account-actions sync-confirm", "", this.body);
    btn("戻る", actions).addEventListener("click", () => {
      if (this.busy) return;
      this.confirming = null;
      void this.render();
    });
    const ok = btn(L("上書きする", "Overwrite"), actions, "danger");
    ok.disabled = true;
    setTimeout(() => (ok.disabled = false), CONFIRM_ARM_MS);
    ok.addEventListener("click", () => void this.run(async () => {
      this.confirming = null;
      if (keep === "server") {
        await acc.resolveConflict("server");
        this.onReload(false);
      } else {
        await acc.resolveConflict("local");
        await this.render();
      }
    }));
  }

  private async run(f: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.stale = false;
    this.root.classList.add("busy");
    try {
      await f();
    } finally {
      this.busy = false;
      this.root.classList.remove("busy");
      if (this.stale && this.isOpen && !this.asking) void this.render();
    }
  }
}

