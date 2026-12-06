// ライセンスの画面（App Store の草案 4.3: アプリ内に「ライセンス」の画面（全文）を置く）。設定の画面から開く。
// ホームの BGM（外部の曲「Train」MATSU・OpenTracks）の出典と、音源の取り出しを禁じる一文（OpenTracks のゲームへの組み込みの条件）も出す。
// 中身: 使っているライブラリ（three.js、MIT）の全文と、素材の出所（public/assets/LICENSES.txt。CC0 の素材の記録）。
// Capacitor とプラグインを足した時は、ここに全文を足す。
// ラジオの話し手の声（VOICEVOX）のクレジットは、声の目録（public/radio/voice/manifest.json）から出す（声の草案 9 章）。
// 英語の声のクレジットは英語の目録（public/radio/voice-en/manifest.json）から。

import threeLicense from "../../node_modules/three/LICENSE?raw";
import { L, tr } from "../shared/i18n.ts";
import { res } from "../res.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

export class LicensePanel {
  readonly root: HTMLElement;
  private assets: HTMLElement;
  private voices: HTMLElement;
  private loaded = false;

  constructor() {
    this.root = h("div", "stamp-book license-panel hidden");
    document.body.appendChild(this.root);
    const head = h("div", "stamp-head", "", this.root);
    h("div", "stamp-title", "ライセンス", head);
    const close = h("button", "btn", "閉じる", head);
    close.type = "button";
    close.addEventListener("click", () => this.close());
    const body = h("div", "license-body", "", this.root);
    h("h3", "license-name", "three.js", body);
    h("pre", "license-text", threeLicense.trim(), body);
    h("h3", "license-name", "素材", body);
    this.assets = h("pre", "license-text", "読み込み中", body);
    // ホームの BGM（外部の曲。出典は assets-source/audio/README.md。App Store の草案 6.6）
    const mh = h("h3", "license-name", "", body);
    mh.textContent = L("ホームの BGM", "Home screen music");
    h("pre", "license-text", "", body).textContent = L(
      "「Train」 作曲: MATSU\nOpenTracks（https://opentracks.com/）のフリー BGM\nアプリに入っている音楽・音声のファイルを取り出して、このゲームとは別の用途に使うこと（配布・販売を含む）を禁止します。",
      '"Train" composed by MATSU\nFree BGM from OpenTracks (https://opentracks.com/)\nExtracting the music or audio files contained in the app and using them for any purpose other than this game (including redistribution or sale) is prohibited.',
    );
    const vh = h("h3", "license-name", "", body);
    vh.textContent = L("ラジオの声", "Radio voices");
    this.voices = h("pre", "license-text", "読み込み中", body);
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  open() {
    this.root.classList.remove("hidden");
    if (this.loaded) return;
    this.loaded = true;
    fetch(res("assets/LICENSES.txt"))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => (this.assets.textContent = t.trim()))
      .catch(() => {
        this.loaded = false;
        this.assets.textContent = tr("読み込めなかった");
      });
    // 日本語の声と英語の声（2026-12-06。Kokoro-82M）の両方を出す。ライセンスの一覧なので、どちらの言語の時も両方
    const credits = (folder: string): Promise<string[]> =>
      fetch(res(`radio/${folder}/manifest.json`))
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((m: { credits?: string[] }) => m.credits ?? []);
    Promise.all([credits("voice"), credits("voice-en").catch(() => [])])
      .then(([ja, en]) => (this.voices.textContent = [...ja, ...en].join("\n")))
      .catch(() => (this.voices.textContent = tr("読み込めなかった")));
  }

  close() {
    this.root.classList.add("hidden");
  }
}
