// 端末の機能の窓口（モック仕様 3.3、概要仕様 9.5 の 5）。保存・画面の常時点灯・振動・外部リンク・Bluetooth の機器。
// ほかの所から localStorage・navigator.wakeLock・navigator.vibrate・navigator.bluetooth を直接呼ばない。モックではウェブ用の実装だけを持つ。
// iOS アプリではこのファイルの中身をネイティブの実装に差し替える。

import { type BluetoothPort, webBluetooth } from "./bluetooth.ts";

export interface KeyValueStore {
  load(key: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * ほかのアプリの音楽（App Store の草案 3.4）。流れている間は BGM を消し、環境音と効果音だけ重ねる。
 * ウェブではほかのアプリの音を知る手段が無いので、いつも false。iOS アプリでは包装の側が知らせる:
 * AVAudioSession の secondaryAudioShouldBeSilencedHint と silenceSecondaryAudioHintNotification を見て、変わった時と前面に戻った時に
 * window へ CustomEvent("owc:other-audio", { detail: { playing } }) を送る（草案 7.9）
 */
export interface OtherAudioPort {
  readonly playing: boolean;
  onChange(fn: (playing: boolean) => void): void;
}

export const OTHER_AUDIO_EVENT = "owc:other-audio";

function otherAudio(): OtherAudioPort {
  let playing = false;
  const fns: ((p: boolean) => void)[] = [];
  globalThis.addEventListener?.(OTHER_AUDIO_EVENT, (e) => {
    const p = !!(e as CustomEvent<{ playing?: unknown }>).detail?.playing;
    if (p === playing) return;
    playing = p;
    for (const fn of fns) fn(p);
  });
  return {
    get playing() {
      return playing;
    },
    onChange(fn) {
      fns.push(fn);
    },
  };
}

export interface Platform {
  storage: KeyValueStore;
  /** 画面を消灯させない（on）／戻す（off）。使えない環境では何もしない */
  keepAwake(on: boolean): void;
  /** いま常時点灯が効いているか（確認用） */
  readonly awake: boolean;
  vibrate(ms: number): void;
  openExternal(url: string): void;
  /** トレーナー・心拍計（トレーナー連携の草案 2.3） */
  bluetooth: BluetoothPort;
  /** ファイルを端末に保存する（ウェブはダウンロード。iOS は共有の画面を後で。トレーナー連携の草案 6.2） */
  saveFile(name: string, bytes: Uint8Array, type: string): Promise<void>;
  /** ほかのアプリの音楽が流れているか（App Store の草案 3.4） */
  otherAudio: OtherAudioPort;
  /**
   * 音を鳴らし始める前に呼ぶ。ほかのアプリの音楽を止めずに重ねる設定にする（概要仕様 9.5 の 7）。
   * ウェブは Audio Session API（navigator.audioSession、Safari 17 から）があれば "ambient" にする。iOS アプリは包装の側で AVAudioSession を .ambient にする
   */
  prepareAudio(): void;
  /** API（/api/*）の接続先。ウェブ版は同じオリジン（""）。iOS アプリでは公開サイトを指す（概要仕様 9.5 の 6、ビルドの時の VITE_API_BASE） */
  apiBase: string;
}

const PREFIX = "owc:";

/** ブラウザの保存領域。使えない（プライベートブラウズ・容量超過など）時は記憶だけに残す */
function webStorage(): KeyValueStore {
  const memory = new Map<string, string>();
  const ls = (): Storage | null => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  };
  return {
    async load(key) {
      try {
        const v = ls()?.getItem(PREFIX + key);
        if (v !== null && v !== undefined) return v;
      } catch {
        /* 読めなければ記憶から */
      }
      return memory.get(key) ?? null;
    },
    async save(key, value) {
      memory.set(key, value);
      try {
        ls()?.setItem(PREFIX + key, value);
      } catch {
        /* 書けなければ記憶だけ */
      }
    },
    async remove(key) {
      memory.delete(key);
      try {
        ls()?.removeItem(PREFIX + key);
      } catch {
        /* なし */
      }
    },
  };
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
  addEventListener(type: "release", fn: () => void): void;
}

function webPlatform(): Platform {
  let want = false;
  let sentinel: WakeLockSentinelLike | null = null;
  const nav = globalThis.navigator as (Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } }) | undefined;
  const acquire = async () => {
    if (!want || sentinel || !nav?.wakeLock || document.visibilityState !== "visible") return;
    try {
      const s = await nav.wakeLock.request("screen");
      sentinel = s;
      s.addEventListener("release", () => {
        if (sentinel === s) sentinel = null;
      });
    } catch {
      /* 使えない・許されない時は何もしない */
    }
  };
  // タブが隠れると常時点灯は外れるので、戻った時に取り直す
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => void acquire());
  return {
    storage: webStorage(),
    keepAwake(on) {
      want = on;
      if (on) void acquire();
      else if (sentinel) {
        const s = sentinel;
        sentinel = null;
        void s.release().catch(() => undefined);
      }
    },
    get awake() {
      return sentinel !== null;
    },
    vibrate(ms) {
      try {
        nav?.vibrate?.(ms);
      } catch {
        /* 振動なし */
      }
    },
    openExternal(url) {
      globalThis.open?.(url, "_blank", "noopener");
    },
    bluetooth: webBluetooth(),
    otherAudio: otherAudio(),
    prepareAudio() {
      const s = (nav as (Navigator & { audioSession?: { type: string } }) | undefined)?.audioSession;
      try {
        if (s && s.type !== "ambient") s.type = "ambient";
      } catch {
        /* 使えない時は何もしない */
      }
    },
    // アプリ（Capacitor）は VITE_API_BASE に公開サイトの URL を入れてビルドする（島でほかの人と走る草案 R5）
    apiBase: (import.meta.env?.VITE_API_BASE as string | undefined) ?? "",
    async saveFile(name, bytes, type) {
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      // ダウンロードが始まるまで待ってから消す
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    },
  };
}

/**
 * iOS アプリ（Capacitor）の差し替え（App Store の草案 1 章・3.6）:
 * - 保存: WebView の保存（localStorage）に加え、ネイティブの保存（@capacitor/preferences = UserDefaults）にも書く。
 *   iOS が WebView のデータを消した時は、ネイティブの側から読む（概要仕様 9.3）
 * - 振動: WebView に navigator.vibrate が無いので、Taptic Engine（@capacitor/haptics）
 * ほかはウェブのまま。ウェブ版では Capacitor のプラグインを読まない
 */
/** ネイティブの保存の呼び出しが返らない時に、起動を止めないための待ちの上限 (ms) */
const NATIVE_WAIT_MS = 3000;
const within = <T>(p: Promise<T>, fallback: T): Promise<T> => Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), NATIVE_WAIT_MS))]);

function nativePlatform(web: Platform): Platform {
  const prefs = import("@capacitor/preferences").then((m) => m.Preferences);
  const haptics = import("@capacitor/haptics");
  // 2026-12-04: 「今すぐ送る」が遅い（ユーザーの報告）。保存と送る間に、この保存の読み書きが十回ほど続き、
  // ネイティブの呼び出しを 1 回ずつ待っていた。ネイティブの側は控えなので、書くのは待たずに頼むだけにし（頼んだ順に届く）、
  // ネイティブにも無いと分かった鍵は、書くまで聞き直さない。
  const absent = new Set<string>();
  const behind = (f: (p: Awaited<typeof prefs>) => Promise<unknown>) => {
    void within(prefs.then(f), undefined).catch(() => {
      /* ネイティブに書けなくても遊びは止めない */
    });
  };
  const storage: KeyValueStore = {
    async load(key) {
      const v = await web.storage.load(key);
      if (v !== null || absent.has(key)) return v;
      try {
        const n = await within(
          prefs.then((p) => p.get({ key: PREFIX + key })).then((r) => r.value ?? null),
          undefined,
        );
        if (n === null) absent.add(key);
        return n ?? null;
      } catch {
        return null;
      }
    },
    async save(key, value) {
      await web.storage.save(key, value);
      absent.delete(key);
      behind((p) => p.set({ key: PREFIX + key, value }));
    },
    async remove(key) {
      await web.storage.remove(key);
      absent.add(key);
      behind((p) => p.remove({ key: PREFIX + key }));
    },
  };
  return {
    storage,
    keepAwake: (on) => web.keepAwake(on),
    get awake() {
      return web.awake;
    },
    vibrate(ms) {
      void haptics.then((h) => h.Haptics.impact({ style: ms >= 40 ? h.ImpactStyle.Heavy : ms >= 20 ? h.ImpactStyle.Medium : h.ImpactStyle.Light })).catch(() => undefined);
    },
    openExternal: (url) => web.openExternal(url),
    bluetooth: web.bluetooth,
    saveFile: (name, bytes, type) => web.saveFile(name, bytes, type),
    otherAudio: web.otherAudio,
    prepareAudio: () => web.prepareAudio(),
    apiBase: web.apiBase,
  };
}

/** Capacitor の殻の中か（ネイティブのブリッジがある） */
export const isNativeApp = (): boolean => !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();

export const platform: Platform = isNativeApp() ? nativePlatform(webPlatform()) : webPlatform();
