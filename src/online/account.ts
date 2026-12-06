// ログインの状態と、セーブの同期（端末をまたいだ引き継ぎ。配達の草案 23.3、D6a）。keirin-3D の src/online/account.ts を写して直した。
//
// - 同期するのは、世界ごとの一人用の保存データ（save・save-hokkaido）。走った記録の書き出し用の記録は送らない。
// - ログインしている間は、端末の保存の鍵の後ろに「@r<登録番号>」を付けて、ゲストの保存と分ける（scopeSuffix）。
// - サーバーのセーブには rev（書くたびに +1）がある。端末は元にした rev と、その後に手元で変わったか（dirty）を覚える。
// - 手元で保存が書き換わると少し待ってから送る。続けて遊んでいる間は 60 秒に 1 回まで、配達・お金が動いた後は 8 秒に 1 回まで
//   （2026-12-06 のユーザーの指定「遊んでいる間はできるだけ同期」。間合いは src/shared/save-sync.ts）。
//   サーバーの rev が元と違えば上書きせず「競合」にする。ほかの端末で進んでいないかは、起動の時と裏から戻った時に確かめる
//   （遊んでいる間に時々確かめるのは、要求が増えるのでしない。2026-12-06 のユーザーの指定）。
// - 食い違った時は、どちらが新しいかを pickNewer で決めて、アカウントの画面で新しい方を勧める（選ぶのは遊ぶ人。選んだ後にもう一度確かめる）。
// - サーバーのセーブを手元に入れるのは、ゲームが保存を読む前（起動の時）か、読み込み直す直前だけ。遊んでいる間に入れると、
//   遊んでいる状態の保存で上書きしてしまうため。
// - 送る前に、元にした rev と送る中身の指紋を覚える（inflight）。送った物はサーバーに届いたのに、返事を受け取る前にアプリが
//   止まると（iPhone で裏に回った時）、手元の rev が古いまま残る。次にサーバーの rev が 1 つ進んでいて中身が覚えた指紋と同じなら、
//   自分が送った物として受け入れ、食い違いにしない（2026-12-06: アプリを開くたびに食い違いの確認が出た。ユーザーの報告）。
// - 同期の記録（rev など）の読み書きは withMeta で 1 つずつにする。前は保存の時（noteLocalWrite）と送った後（doPush）が
//   それぞれ読んでから書いていて、送った後に進めた rev を、保存の時の古い記録で書き戻していた。次に送ると自分の送った物と
//   食い違って見え、遊んでいる間に何度も選ぶ画面が出た（2026-12-06 のユーザーの報告）。
// - 食い違って見えても、サーバーの方が先に進んでいなければ（serverAhead）、この端末の保存を正として確かめずに上書きする。
//   選ぶ画面は、ほかの端末で遊んでサーバーの方が進んでいる時だけ（2026-12-06 のユーザーの指定）。

import { platform } from "../platform/index.ts";
import { type Account, type AuthResponse, CLOUD_DOC_VERSION, CLOUD_WORLDS, type CloudDoc, cleanCloudDoc, type CloudWorld } from "../shared/online.ts";
import { docProgress, docSavedAt, isUrgentChange, nextPushAt, pickNewer, type Progress, retryDelay, serverAhead, type SyncPick } from "../shared/save-sync.ts";
import { SAVE_KEYS } from "../world-choice.ts";
import { api, ApiError } from "./api.ts";

interface AuthStore {
  token: string | null;
  account: Account | null;
  lastLoginId?: string;
}

interface SyncMeta {
  rev: number;
  dirty: boolean;
  syncedAt: number;
  /** サーバーと同じ時のセーブ一式の指紋（保存し直しただけなら変わったとみなさない） */
  hash?: string;
  /** 手元の中身の指紋（最後に書いた時。changedAt を動かすかの判断） */
  localHash?: string;
  /** 手元の中身が最後に変わった時刻（食い違いの時にどちらが新しいかを比べる。保存の時刻は変わらなくても進むので使わない） */
  changedAt?: number;
  /** 最後に送れた物の進み具合（配達・お金が動いたら早めに送る） */
  sent?: Progress;
  /** 送ったが返事をまだ受け取っていない物: 元にした rev と、その rev から送った中身の指紋（新しい 4 つまで） */
  inflight?: { baseRev: number; hashes: string[] };
}

export interface Conflict {
  rev: number;
  updatedAt: number;
  data: CloudDoc;
}

export type SyncState = "off" | "synced" | "pending" | "syncing" | "offline" | "conflict" | "remote" | "expired" | "too_large";

export const SYNC_LABELS: Record<SyncState, string> = {
  off: "ゲスト（この端末だけ）",
  synced: "同期済み",
  // 「送る前」では伝わりにくかった（2026-12-05 のユーザーの指摘）
  pending: "新しい分はまだ送っていない（自動で送る）",
  syncing: "送っている",
  offline: "サーバーにつながらない（つながったら送る）",
  conflict: "ほかの端末の保存と食い違っている",
  remote: "ほかの端末で進んだ保存がある",
  expired: "ログインの期限が切れた",
  too_large: "保存が大きすぎて送れない",
};

const AUTH_KEY = "auth";
const SYNC_KEY = "sync";
/** ほかの端末で進んでいないか確かめる間隔の下限（裏から戻った時などに続けて呼ばれても 1 回にする） */
const CHECK_GAP_MS = 60_000;

let auth: AuthStore = { token: null, account: null };
let state: SyncState = "off";
let conflict: Conflict | null = null;
let seq = 0;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pushTimerAt = 0;
let pushing: Promise<void> | null = null;
let lastPushAt = 0;
let lastCheckAt = 0;
let retryAt = 0;
let pushFails = 0;
/** ゲームが保存を読んだ後か（それより後は、起動の時の確かめでもサーバーの保存を手元に入れない） */
let started = false;
const listeners = new Set<(s: SyncState) => void>();

const scopeOf = (a: Account) => `@r${a.regNo}`;
let scope = "";

/** ゲームが保存を読み始める（main.ts。起動の時の確かめが長引いても、ここから後は手元に入れない） */
export function markStarted() {
  started = true;
}

/** 端末の保存の鍵の後ろに付ける印（ゲストは ""） */
export function scopeSuffix(): string {
  return scope;
}

function setState(s: SyncState) {
  state = s;
  for (const f of listeners) f(s);
}
export const syncState = () => state;
export function onSyncState(f: (s: SyncState) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
export const currentAccount = (): Account | null => (auth.token ? auth.account : null);
export const isLoggedIn = () => !!auth.token && !!auth.account;
/** ログインのトークン（無ければ null）。影の記録を送る時に使う（島でほかの人と走る草案 3.1） */
export const authToken = (): string | null => auth.token;
export const lastLoginId = () => auth.lastLoginId ?? auth.account?.loginId ?? "";
/** 期限の切れたアカウント（再ログインを勧める） */
export const expiredAccount = (): Account | null => (state === "expired" ? auth.account : null);
export const pendingConflict = (): Conflict | null => (state === "conflict" ? conflict : null);

function token(): string {
  if (!auth.token) throw new ApiError(401, "unauthorized", "ログインしていない");
  return auth.token;
}

const parse = <T>(s: string | null, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};

const saveAuth = () => platform.storage.save(AUTH_KEY, JSON.stringify(auth));
const readMeta = async (): Promise<SyncMeta | null> => parse<SyncMeta | null>(await platform.storage.load(SYNC_KEY + scope), null);
const writeMeta = (m: SyncMeta) => platform.storage.save(SYNC_KEY + scope, JSON.stringify(m));

let metaLock: Promise<unknown> = Promise.resolve();
/**
 * 同期の記録を読んでから書くまでを 1 つずつにする（間にほかの所が書いた物を、古い記録で書き戻さない）。
 * f の中では通信を待たない・withMeta を呼ばない（止まる）
 */
function withMeta<T>(f: () => Promise<T>): Promise<T> {
  const run = metaLock.then(f);
  metaLock = run.catch(() => undefined);
  return run;
}

/** サーバーへ最後に送れた時刻（ms。まだなら 0） */
export const lastSyncedAt = async (): Promise<number> => (await readMeta())?.syncedAt ?? 0;

/** 手元のセーブ一式（scope の保存） */
async function localDoc(sc = scope): Promise<CloudDoc> {
  const worlds: CloudDoc["worlds"] = {};
  for (const w of CLOUD_WORLDS) {
    const v = parse<unknown>(await platform.storage.load(SAVE_KEYS[w] + sc), null);
    if (v && typeof v === "object" && !Array.isArray(v)) worlds[w] = v;
  }
  return { v: CLOUD_DOC_VERSION, worlds };
}

const hasData = (d: CloudDoc) => Object.keys(d.worlds).length > 0;

/** セーブ一式の指紋（FNV-1a。保存した時刻は比べない） */
function docHash(d: CloudDoc): string {
  const s = JSON.stringify(d, (k, v) => (k === "savedAt" ? undefined : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

/** サーバーのセーブで手元を置き換える（ゲームが保存を読む前か、読み込み直す直前だけ） */
async function applyDoc(doc: CloudDoc, rev: number) {
  for (const w of CLOUD_WORLDS) {
    const v = doc.worlds[w as CloudWorld];
    if (v) await platform.storage.save(SAVE_KEYS[w] + scope, JSON.stringify(v));
    else await platform.storage.remove(SAVE_KEYS[w] + scope);
  }
  await withMeta(async () => {
    const local = await localDoc();
    const h = docHash(local);
    await writeMeta({ rev, dirty: false, syncedAt: Date.now(), hash: h, localHash: h, changedAt: docSavedAt(local), sent: docProgress(local) });
  });
  seq++;
  setState("synced");
}

// ---- 送る ----

function clearPushTimer() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
  pushTimerAt = 0;
}

/** 次に送る時刻を決める。urgent: 配達・お金が動いた（短い間で送る）。もっと早く送る予定があれば、それを残す */
function schedulePush(urgent = false) {
  const now = Date.now();
  const at = nextPushAt({ now, lastPushAt, retryAt, urgent });
  if (pushTimer && pushTimerAt <= at) return;
  clearPushTimer();
  pushTimerAt = at;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    pushTimerAt = 0;
    void pushNow();
  }, at - now);
}

/** ゲームが保存を書いた（game.ts の onSaved） */
export async function noteLocalWrite() {
  if (!isLoggedIn() && state !== "expired") return;
  const r = await withMeta(async () => {
    const m: SyncMeta = (await readMeta()) ?? { rev: 0, dirty: true, syncedAt: 0 };
    const doc = await localDoc();
    const h = docHash(doc);
    if (!m.dirty && m.hash && m.hash === h) return null;
    // 送る前の分を、中身を変えずに保存し直しただけ（止まっている間の 10 秒ごとの保存など）: 時刻も送る予定も動かさない
    const changed = !m.dirty || m.localHash !== h;
    if (changed) {
      m.dirty = true;
      m.localHash = h;
      // 食い違いを選んでいる間は、比べる時刻を動かさない（enterChoice）
      if (state !== "conflict" && state !== "remote") m.changedAt = Date.now();
      await writeMeta(m);
      seq++;
    }
    return { m, doc };
  });
  if (!r) return;
  const { m, doc } = r;
  if (isLoggedIn() && state !== "conflict" && state !== "remote" && state !== "too_large") {
    setState("pending");
    schedulePush(isUrgentChange(m.sent, docProgress(doc)));
  }
}

/** 手元の変更をすぐ送る。leaving: 裏に回る・閉じる時（ページが閉じても届くように keepalive で送る。大きい物はふつうに送る） */
export async function pushNow(opts: { leaving?: boolean } = {}): Promise<void> {
  if (pushing) {
    await pushing;
    if (!((await readMeta())?.dirty ?? false)) return;
  }
  pushing = doPush(!!opts.leaving).finally(() => (pushing = null));
  return pushing;
}

async function doPush(leaving: boolean) {
  if (!isLoggedIn() || state === "conflict" || state === "remote") return;
  const sc = scope;
  // 返事を受け取れなかった時に自分の物と分かるように、送る前に覚える（同じ rev から送り直した物も残す）
  const pre = await withMeta(async () => {
    const m: SyncMeta = (await readMeta()) ?? { rev: 0, dirty: true, syncedAt: 0 };
    if (!m.dirty) return null;
    const doc = await localDoc();
    const h = docHash(doc);
    const before = m.inflight?.baseRev === m.rev ? m.inflight.hashes.filter((x) => x !== h) : [];
    await writeMeta({ ...m, inflight: { baseRev: m.rev, hashes: [...before, h].slice(-4) } });
    return { base: m.rev, doc, h, at: seq };
  });
  if (!pre) return;
  const { base, doc, h, at } = pre;
  lastPushAt = Date.now();
  setState("syncing");
  try {
    const res = await api.putSave(token(), base, doc, leaving);
    pushFails = 0;
    retryAt = 0;
    if (scope !== sc) return;
    // 送っている間に書いた分の指紋・時刻（localHash・changedAt）は、読み直した記録の物を残す
    const dirty = await withMeta(async () => {
      const now: SyncMeta = (await readMeta()) ?? { rev: base, dirty: true, syncedAt: 0 };
      const d = seq !== at;
      await writeMeta({ ...now, rev: res.rev, dirty: d, syncedAt: Date.now(), hash: h, sent: docProgress(doc), inflight: undefined });
      return d;
    });
    setState(dirty ? "pending" : "synced");
    if (dirty) schedulePush();
  } catch (e) {
    await handleError(e, true);
  }
}

/**
 * 食い違い・ほかの端末で進んだ状態にする。この端末の「最後に変わった」時刻はここで止める（この後もゲームは保存し続けるので、
 * 止めないと選ぶ画面を出している間にこの端末の方が新しく見えてくる。2026-12-06 の確かめで見つけた）。
 * 前の版の同期の記録には changedAt が無いので、その時の保存の時刻で代えておく
 */
async function enterChoice(s: "conflict" | "remote", c: Conflict) {
  if (!serverAhead(await localDoc(), c.data)) {
    await takeLocal(c);
    return;
  }
  await withMeta(async () => {
    const m = await readMeta();
    if (m && !m.changedAt) {
      const at = docSavedAt(await localDoc());
      if (at) await writeMeta({ ...m, changedAt: at });
    }
  });
  conflict = c;
  setState(s);
}

/**
 * サーバーの方が進んでいない食い違い: この端末の保存を正として、確かめずにサーバーを上書きする（2026-12-06 のユーザーの指定）。
 * 中身が同じなら送らずに rev だけ合わせる。送っている途中（doPush の中）からも呼ばれるので、送るのは待たずに予定に入れる
 */
async function takeLocal(c: Conflict) {
  const same = await withMeta(async () => {
    const m: SyncMeta = (await readMeta()) ?? { rev: c.rev, dirty: true, syncedAt: 0 };
    const h = docHash(await localDoc());
    const eq = docHash(c.data) === h;
    await writeMeta({ ...m, rev: c.rev, dirty: !eq, syncedAt: Date.now(), hash: eq ? h : m.hash, sent: eq ? docProgress(c.data) : undefined, inflight: undefined });
    return eq;
  });
  conflict = null;
  seq++;
  if (same) {
    setState("synced");
    return;
  }
  lastPushAt = 0;
  retryAt = 0;
  setState("pending");
  schedulePush(true);
}

async function handleError(e: unknown, retry: boolean) {
  if (!(e instanceof ApiError)) {
    setState("offline");
    return;
  }
  if (e.status === 409 && e.body.data) {
    const data = cleanCloudDoc(e.body.data);
    // 前に送って返事を受け取れなかった物が届いていた: 自分の物として受け入れ、残りを送る
    if (data && (await adoptOwn(Number(e.body.rev), Number(e.body.updatedAt), data))) {
      if (syncState() === "pending") schedulePush();
      return;
    }
    if (data) {
      await enterChoice("conflict", { rev: Number(e.body.rev), updatedAt: Number(e.body.updatedAt), data });
      return;
    }
  }
  if (e.status === 401) {
    await expire();
  } else if (e.status === 413) {
    setState("too_large");
  } else {
    // 通信できない・サーバーの一時のエラー: 間を延ばしながら送り直す
    setState("offline");
    if (retry) {
      retryAt = Date.now() + retryDelay(pushFails);
      pushFails++;
      clearPushTimer();
      schedulePush();
    }
  }
}

/** ログインの期限切れ。手元のデータ（送っていない分を含む）は残し、次にログインした時に送る */
async function expire() {
  auth = { token: null, account: auth.account, lastLoginId: auth.account?.loginId ?? auth.lastLoginId };
  await saveAuth();
  setState("expired");
}

// ---- サーバーとの突き合わせ ----

/**
 * サーバーの物が、この端末が送ったのに返事を受け取れなかった物なら、自分の物として受け入れる（rev を進め、まだ送っていない分が
 * あれば pending にする）。違えば false
 */
async function adoptOwn(rev: number, updatedAt: number, data: CloudDoc): Promise<boolean> {
  const dirty = await withMeta(async () => {
    const m = await readMeta();
    const f = m?.inflight;
    if (!m || !f || rev !== f.baseRev + 1) return null;
    const h = docHash(data);
    if (!f.hashes.includes(h)) return null;
    const d = docHash(await localDoc()) !== h;
    await writeMeta({ ...m, rev, dirty: d, syncedAt: updatedAt || Date.now(), hash: h, sent: docProgress(data), inflight: undefined });
    return d;
  });
  if (dirty === null) return false;
  seq++;
  setState(dirty ? "pending" : "synced");
  return true;
}

export type CheckResult = "same" | "updated" | "conflict" | "remote" | "offline" | "expired";

/**
 * サーバーのセーブが手元より新しいか確かめる。
 * apply: 手元に送っていない変更が無ければサーバーの物を手元に入れる（ログインの直後に読み込み直す時）。
 * boot: 起動の時。ゲームが保存を読み始める前（markStarted の前）だけ手元に入れる。
 * どちらでもない時（遊んでいる間）は入れずに "remote" にする。
 */
export async function checkRemote(opts: { force?: boolean; apply?: boolean; boot?: boolean } = {}): Promise<CheckResult> {
  if (!isLoggedIn()) return state === "expired" ? "expired" : "same";
  if (state === "conflict") return "conflict";
  if (state === "remote") return "remote";
  if (!opts.force && Date.now() - lastCheckAt < CHECK_GAP_MS) return "same";
  lastCheckAt = Date.now();
  if (pushing) await pushing;
  const m0 = await readMeta();
  try {
    const res = await api.getSave(token(), m0?.rev ?? -1, 6000);
    // 聞いている間に送った分があれば、その後の記録で比べる
    if (pushing) await pushing;
    const m = await readMeta();
    const local = await localDoc();
    // 聞いた後に送って rev が進んだ: サーバーの返事の方が古い
    if (m && res.rev > 0 && res.rev < m.rev) return afterPush();
    if (res.rev === 0) {
      // サーバーにまだ無い: 手元にあれば送る
      if (hasData(local)) {
        await withMeta(async () => writeMeta({ rev: 0, dirty: true, syncedAt: (await readMeta())?.syncedAt ?? 0 }));
        await pushNow();
      } else setState("synced");
      return afterPush();
    }
    if (m && res.rev === m.rev) {
      if (m.dirty) {
        if (opts.force) await pushNow();
        else if (!pushTimer) schedulePush();
      } else setState("synced");
      return afterPush();
    }
    const data = res.data ? cleanCloudDoc(res.data) : null;
    if (!data) return "same";
    if (await adoptOwn(res.rev, res.updatedAt ?? 0, data)) {
      if (syncState() === "pending") {
        if (opts.force) await pushNow();
        else if (!pushTimer) schedulePush();
      }
      return afterPush();
    }
    if (!m || !m.dirty || !hasData(local)) {
      // サーバーの方が進んでいなければ、手元を正として上書きする（enterChoice の takeLocal）
      if ((opts.apply || (opts.boot && !started)) && serverAhead(local, data)) {
        await applyDoc(data, res.rev);
        return "updated";
      }
      await enterChoice("remote", { rev: res.rev, updatedAt: res.updatedAt ?? 0, data });
      return "remote";
    }
    await enterChoice("conflict", { rev: res.rev, updatedAt: res.updatedAt ?? 0, data });
    return "conflict";
  } catch (e) {
    await handleError(e, false);
    const s = syncState();
    return s === "expired" ? "expired" : s === "conflict" ? "conflict" : "offline";
  }
}

function afterPush(): CheckResult {
  const s = syncState();
  return s === "conflict" ? "conflict" : s === "expired" ? "expired" : "same";
}

/** 食い違い・ほかの端末で進んだ保存の、サーバー側の中身 */
export const remoteDoc = (): Conflict | null => (state === "conflict" || state === "remote" ? conflict : null);

/** 食い違いを選ぶ画面に出す物: 両方の中身と、勧める方（新しい方） */
export interface SyncChoice {
  /** conflict: 両方で進んだ / remote: サーバーだけが進んだ */
  kind: "conflict" | "remote";
  server: Conflict;
  local: CloudDoc;
  pick: SyncPick;
}

export async function syncChoice(): Promise<SyncChoice | null> {
  const c = remoteDoc();
  if (!c) return null;
  const kind = state === "conflict" ? "conflict" : "remote";
  const local = await localDoc();
  const m = await readMeta();
  return { kind, server: c, local, pick: pickNewer({ kind, local, localChangedAt: m?.changedAt, server: c.data, serverUpdatedAt: c.updatedAt }) };
}

/** この端末の保存一式（食い違いの画面に出す） */
export const localSnapshot = () => localDoc();
/** この端末のゲスト（印なし）の保存一式 */
export const guestSnapshot = () => localDoc("");

/**
 * 食い違いを解く。server: サーバーの物を手元に入れる（この後すぐ読み込み直すこと）、local: この端末の物でサーバーを上書きする
 */
export async function resolveConflict(use: "server" | "local") {
  const c = conflict;
  conflict = null;
  if (!c) return;
  if (use === "server") await applyDoc(c.data, c.rev);
  else {
    // 送った物の進み具合は分からなくなるので消す（次はすぐ送る）
    await withMeta(async () => {
      const m: SyncMeta = (await readMeta()) ?? { rev: c.rev, dirty: true, syncedAt: 0 };
      await writeMeta({ ...m, rev: c.rev, dirty: true, syncedAt: Date.now(), sent: undefined, inflight: undefined });
    });
    lastPushAt = 0;
    retryAt = 0;
    setState("pending");
    await pushNow();
  }
}

// ---- ログイン・ログアウト ----

/** 起動の時（ゲームが保存を読む前）: 覚えているログインを読み、サーバーのセーブを手元に入れる */
export async function initAccount(): Promise<void> {
  if (typeof window !== "undefined") {
    window.addEventListener("online", () => {
      pushFails = 0;
      retryAt = 0;
      lastPushAt = 0;
      void readMeta().then((m) => {
        if (isLoggedIn() && m?.dirty && state !== "conflict" && state !== "remote") schedulePush(true);
      });
    });
    document.addEventListener("visibilitychange", () => {
      if (!isLoggedIn()) return;
      if (document.visibilityState === "hidden") {
        // 裏に回る時は、ゲームが最後の保存を書いてから送る（main.ts の onSaved）。先にここで送ると、最後の数秒が載らない
        // 古い中身を送ってから、もう一度送ることになる。ゲームが保存しなかった時（遊ぶ画面を読む前など）だけ、少し待ってここで送る
        const at = seq;
        setTimeout(() => {
          if (document.visibilityState !== "hidden" || pushing || seq !== at) return;
          void readMeta().then((m) => {
            if (m?.dirty) void pushNow({ leaving: true });
          });
        }, 300);
      } else void checkRemote();
    });
  }
  auth = parse<AuthStore>(await platform.storage.load(AUTH_KEY), { token: null, account: null });
  if (!auth.account) return;
  scope = scopeOf(auth.account);
  if (!auth.token) {
    setState("expired");
    return;
  }
  setState((await readMeta())?.dirty ? "pending" : "synced");
  try {
    const r = await api.me(auth.token);
    auth.account = r.account;
    await saveAuth();
    await checkRemote({ force: true, boot: true });
  } catch (e) {
    // 通信できない時はログインしたまま手元で遊ぶ
    await handleError(e, false);
  }
}

/** ゲストの保存（このアカウントへ移せる物）がこの端末にあるか */
/** ログインしたアカウントの保存が、この端末にあるか（無ければ、今のゲームをそのまま続けてよい） */
export async function accountHasLocal(): Promise<boolean> {
  return hasData(await localDoc());
}
export async function guestHasData(): Promise<boolean> {
  return hasData(await localDoc(""));
}

export interface SignInResult {
  check: CheckResult;
  /**
   * ゲストの保存がある（移すか聞く）。アカウントの保存が無い時に加え、アカウントの保存と中身が違う時も聞く
   * （2026-12-04: ゲストで遊んだ後にログインすると、空のアカウントの保存で読み込み直して初めからになった。ユーザーの報告）
   */
  canTakeGuest: boolean;
  /** アカウントの保存もある（移すとアカウントの保存を上書きする） */
  accountToo: boolean;
}

/** ログイン・登録が通った後 */
export async function signIn(res: AuthResponse): Promise<SignInResult> {
  auth = { token: res.token, account: res.account, lastLoginId: res.account.loginId };
  await saveAuth();
  conflict = null;
  scope = scopeOf(res.account);
  setState((await readMeta())?.dirty ? "pending" : "synced");
  const check = await checkRemote({ force: true, apply: true });
  const mine = await localDoc();
  const guest = await localDoc("");
  const accountToo = hasData(mine);
  const canTakeGuest = check !== "conflict" && hasData(guest) && (!accountToo || docHash(guest) !== docHash(mine));
  return { check, canTakeGuest, accountToo };
}

/** ゲストの保存をこのアカウントへ移す（同じ記録が二つにならないよう、ゲストの方は消す。アカウントの保存があれば上書きする） */
export async function takeGuestData() {
  for (const w of CLOUD_WORLDS) {
    const v = await platform.storage.load(SAVE_KEYS[w]);
    if (v === null) continue;
    await platform.storage.save(SAVE_KEYS[w] + scope, v);
    await platform.storage.remove(SAVE_KEYS[w]);
  }
  await noteLocalWrite();
  await pushNow();
}

/** ログアウト。送っていない変更があれば先に送る（送れなければ false。データはこの端末に残る） */
export async function signOut(): Promise<boolean> {
  let sent = true;
  if (isLoggedIn() && (await readMeta())?.dirty && state !== "conflict" && state !== "remote") {
    await pushNow();
    sent = !(await readMeta())?.dirty;
  }
  if (auth.token) await api.logout(auth.token).catch(() => undefined);
  auth = { token: null, account: null, lastLoginId: auth.account?.loginId ?? auth.lastLoginId };
  await saveAuth();
  conflict = null;
  scope = "";
  setState("off");
  return sent;
}

/** ログインが要る呼び出し。期限切れ（401）ならログインしていない状態にする */
async function authed<T>(f: (t: string) => Promise<T>): Promise<T> {
  try {
    return await f(token());
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) await expire();
    throw e;
  }
}

export async function changePassword(current: string, next: string) {
  const res = await authed((t) => api.changePassword(t, auth.account?.loginId ?? "", current, next));
  auth.token = res.token;
  await saveAuth();
}

/** アカウントの削除: サーバーのデータと、この端末に残したアカウントの保存を消す */
export async function deleteAccount(password: string) {
  await authed((t) => api.deleteAccount(t, auth.account?.loginId ?? "", password));
  for (const w of CLOUD_WORLDS) await platform.storage.remove(SAVE_KEYS[w] + scope);
  await platform.storage.remove(SYNC_KEY + scope);
  auth = { token: null, account: null };
  await saveAuth();
  conflict = null;
  scope = "";
  setState("off");
}
