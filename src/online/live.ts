// アプリ内更新の端末の側（アプリ内更新の草案 1.1・3 章）: 設定とお知らせを取って重ね、公開中の版を見比べる。
// - 設定: 起動時と、裏から戻った時（10 分に 1 回まで）に GET /api/config。取れない時は最後に取れた物（保存）、無ければ既定の値。
// - 版: 本番ビルドの時だけ /version.json を見て、今の一式より新しければ知らせる。ウェブ版は読み込み直せば新しくなる。
//   アプリでは、ここを一式の切り替え（草案 1.3）につなぐ。

import { platform } from "../platform/index.ts";
import { activeNotices, type BuildInfo, buildTooOld, DEFAULT_LIVE_CONFIG, type LiveConfig, type LiveNotice, newerBuild, parseBuildInfo, parseLiveConfig } from "../shared/live-config.ts";
import { api } from "./api.ts";

const CONFIG_KEY = "live-config";
const DISMISSED_KEY = "live-dismissed";
const RECHECK_MS = 10 * 60 * 1000;
const FIRST_WAIT_MS = 20_000;

export const BUILD: BuildInfo = typeof __BUILD__ === "undefined" ? { id: "dev", time: 0 } : __BUILD__;

export class LiveUpdate {
  config: LiveConfig = DEFAULT_LIVE_CONFIG;
  private dismissed = new Set<string>();
  private lastCheck = -Infinity;
  private newer: BuildInfo | null = null;
  /** お知らせ・設定が変わった */
  onChange: () => void = () => {};
  /** 新しい版が出ている（tooOld: 設定の下限より古い） */
  onNewBuild: (tooOld: boolean) => void = () => {};
  /** 設定を取る時に乗せる、遊んだ端末の見出し（src/shared/visit.ts）。無ければ乗せない */
  visit: (() => Promise<string | null>) | null = null;
  /** 最初に設定を取るのを、これ（ゲストの段が分かる時。世界の読み込み）まで待つ。長くても FIRST_WAIT_MS。保存した設定はすぐ使う */
  firstCheckAfter: Promise<unknown> | null = null;

  async start() {
    try {
      this.config = parseLiveConfig(JSON.parse((await platform.storage.load(CONFIG_KEY)) ?? "null"));
      const d = JSON.parse((await platform.storage.load(DISMISSED_KEY)) ?? "[]");
      if (Array.isArray(d)) this.dismissed = new Set(d.filter((x): x is string => typeof x === "string").slice(-50));
    } catch {
      /* 壊れた保存は使わない */
    }
    this.onChange();
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && performance.now() - this.lastCheck > RECHECK_MS) void this.check();
      });
    if (this.firstCheckAfter) await Promise.race([this.firstCheckAfter.catch(() => {}), new Promise((r) => setTimeout(r, FIRST_WAIT_MS))]);
    await this.check();
  }

  async check() {
    this.lastCheck = performance.now();
    await Promise.all([this.fetchConfig(), this.fetchBuild()]);
    const old = buildTooOld(this.config, BUILD.time);
    if (this.newer || old) this.onNewBuild(old);
  }

  private async fetchConfig() {
    try {
      const visit = this.visit ? await this.visit().catch(() => null) : null;
      const raw = await api.getConfig(visit);
      this.config = parseLiveConfig(raw);
      await platform.storage.save(CONFIG_KEY, JSON.stringify(this.config));
      this.onChange();
    } catch {
      /* 通信できない・API の無いサーバー: 最後の設定のまま */
    }
  }

  private async fetchBuild() {
    if (BUILD.id === "dev") return;
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: "no-store" });
      if (!res.ok) return;
      const pub = parseBuildInfo(await res.json());
      if (newerBuild(BUILD, pub)) this.newer = pub;
    } catch {
      /* 通信できない時は何もしない */
    }
  }

  notices(now = Date.now()): LiveNotice[] {
    return activeNotices(this.config, now, this.dismissed);
  }

  dismiss(id: string) {
    this.dismissed.add(id);
    void platform.storage.save(DISMISSED_KEY, JSON.stringify([...this.dismissed].slice(-50)));
    this.onChange();
  }

  /** 新しい一式を読み込む。ウェブ版は頁を読み込み直す（アプリでは一式の切り替えに替える） */
  reload() {
    location.reload();
  }
}
