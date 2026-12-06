// 入口。起動画面から走るゲームを始める。
// 世界: 舞台は、はまなす島だけ（App Store の草案 6.1）。開発のビルドでは ?world=hokkaido|generated|island で選べる（北海道の草案 2.1、島の草案）。
// ホームで読み込んでいない遊び方を選んだ時は、覚えて読み込み直し、?start=（continue など）でホームを通さずに始める。
// 開発・検証用: ?mode=m2（M2 の道路に沿って進むカメラ）、?notitle=1（起動画面を出さない）、?fresh=1（保存を使わない）、?x=&z=（場所を指定）、?time=&weather=（時刻・天候を決める）。
// 計測の表示: ?perf=1（フレーム時間・三角形・描画命令。スマホの実機で読むため）。
// 計測・検証用の窓口 window.__dev は、開発サーバー・?dev=1・自動操作のブラウザ（navigator.webdriver）の時だけ置く。

import "./ui/game.css";
import { startM2 } from "./dev/m2-camera.ts";
import { startPerfOverlay } from "./ui/perf-overlay.ts";
import { Game } from "./game.ts";
import * as account from "./online/account.ts";
import { AccountPanel, when } from "./ui/account-panel.ts";
import { isNativeApp, platform } from "./platform/index.ts";
import { groundProbe, rayCheck } from "./render/raycheck.ts";
import { WorldView } from "./render/world-view.ts";
import { parseQuality } from "./render/quality.ts";
import { WORLD_SEED } from "./shared/world/constants.ts";
import type { WeatherKind } from "./shared/world/weather.ts";
import { RoadClient } from "./workers/road-client.ts";
import { generatedWorld, hokkaidoWorld, islandWorld, PLAY_KEY, type PlayMode, type WorldChoice } from "./world-choice.ts";
import { TITLE_CHOICES, type TitleChoice } from "./ui/title.ts";
import { LiveUpdate } from "./online/live.ts";
import { deviceId } from "./online/visit.ts";
import { formatVisit } from "./shared/visit.ts";
import { LicensePanel } from "./ui/license-panel.ts";
import { Opening } from "./ui/opening.ts";
import { initLang } from "./ui/lang.ts";
import { installPanelDrag } from "./ui/panel-drag.ts";
import { L, lang, missingEn, tr } from "./shared/i18n.ts";

/** アプリの版（package.json の version と合わせる） */
const APP_VERSION = "1.0.0";

const q = new URLSearchParams(location.search);
const devTools = import.meta.env.DEV || q.get("dev") === "1" || navigator.webdriver;
// ホームから遊び方を選び直した後に始める物（一度だけ使い、URL からは外す）
const startChoice = TITLE_CHOICES.find((c) => c === q.get("start")) ?? null;
if (startChoice) {
  const u = new URL(location.href);
  u.searchParams.delete("start");
  history.replaceState(null, "", u.toString());
}
// 言語（英語の名前の草案 7 章）: 画面を作る前に決める
await initLang(q);
// 横画面だけで遊ぶ（2026-12-01 ユーザーの決定。アプリは Info.plist で横に固定する）。ウェブ版は向きを固定できないので、
// 指で触る端末を縦に持った時は、横にするよう知らせる幕で覆う（CSS の .rotate-hint。机の上のブラウザの細い窓では出さない）。
// 自動操作のブラウザ（検証のスクリプト）と ?portrait=1 では出さない
if (!navigator.webdriver && q.get("portrait") !== "1") {
  const hint = document.createElement("div");
  hint.className = "rotate-hint";
  hint.setAttribute("role", "alert");
  const icon = document.createElement("div");
  icon.className = "rotate-hint-icon";
  const text = document.createElement("div");
  text.className = "rotate-hint-text";
  text.textContent = tr("端末を横にする");
  const sub = document.createElement("div");
  sub.className = "rotate-hint-sub";
  sub.textContent = tr("横画面で遊ぶ");
  hint.append(icon, text, sub);
  document.body.appendChild(hint);
}
// オープニング（題の画面）: ホームを出す起動の時だけ、読み込みの前から出す。遊び方を選び直した後（?start=）は出さない
const opening =
  (q.get("title") === "1" || !navigator.webdriver) && q.get("notitle") !== "1" && !q.has("x") && !q.has("z") && q.get("fresh") !== "1" && !startChoice && q.get("mode") !== "m2"
    ? new Opening(APP_VERSION)
    : null;
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const seed = num("seed", WORLD_SEED);

// 遊び方（配達の草案 28 章）: ?play=delivery|cycling（省くと最後に選んだ物、初めては配達）。配達は北海道の世界で遊ぶ
const qp = q.get("play");
const storedPlay = await platform.storage.load(PLAY_KEY);
let playMode: PlayMode = qp === "delivery" || qp === "cycling" ? qp : storedPlay === "cycling" ? "cycling" : "delivery";

async function chooseWorld(): Promise<WorldChoice> {
  // 舞台は、はまなす島（1.0。島の草案、App Store の草案 6.1）。札幌・生成の世界は開発のビルドの ?world= だけ（覚えない）
  const qw = devTools ? q.get("world") : null;
  const id = qw === "hokkaido" || qw === "generated" ? qw : "island";
  if (id === "island") {
    try {
      return await islandWorld(seed);
    } catch (e) {
      console.error("島を読めない（npx tsx scripts/hokkaido/build.ts island）", e);
    }
  }
  if (id === "hokkaido") {
    try {
      return await hokkaidoWorld(seed);
    } catch (e) {
      // 変換データが無い（scripts/hokkaido/build.ts を実行していない）時は生成の世界で始める
      console.error("北海道の世界を読めない", e);
    }
  }
  return generatedWorld(seed);
}

/** 遊び方を選び直す: 覚えて読み込み直し、読み込んだらホームを通さずに c で始める（?world= は残す。開発用） */
async function switchPlay(m: PlayMode, c: TitleChoice) {
  await platform.storage.save(PLAY_KEY, m);
  const u = new URL(location.href);
  u.searchParams.delete("play");
  u.searchParams.set("start", c);
  location.href = u.toString();
}

opening?.setStage("島のデータ");
const world = await chooseWorld();
opening?.setStage("町の型と模様");
if (!world.delivery) playMode = "cycling";
const startX = num("x", world.origin.x);
const startZ = num("z", world.origin.z);

const canvas = document.getElementById("view") as HTMLCanvasElement;
const roads = new RoadClient(seed, 10000, world);
const view = new WorldView(canvas, seed, roads, world);
{
  const qv = parseQuality(q.get("quality"));
  if (qv) view.setQuality(qv);
}
view.env.setHour(num("time", 14.5));
const skyWeather = q.get("weather");

function resize() {
  const r = canvas.getBoundingClientRect();
  view.resize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
}
new ResizeObserver(resize).observe(canvas);
resize();

if (q.get("mode") === "m2" && devTools) {
  startM2(view, roads, q, startX, startZ);
} else {
  document.getElementById("hud")!.hidden = true;
  // 保存データがあれば続きから（?x= ?z= で場所を指定した時と ?fresh=1 の時は使わない。検証用）
  const resume = !q.has("x") && !q.has("z") && q.get("fresh") !== "1";
  // 自動操作のブラウザ（検証スクリプト）と場所を指定した時は起動画面を出さない
  // ?title=1 は自動操作のブラウザでも起動画面を出す（確認用）
  const title = (q.get("title") === "1" || !navigator.webdriver) && q.get("notitle") !== "1" && resume;
  // アカウント（配達の草案 23.3、D6a）: ゲームが保存を読む前に、サーバーの保存を手元に入れる。
  // 遅い時は 8 秒で先へ進む（その後に届いた新しい保存は手元に入れず、「ほかの端末で進んだ保存がある」と出す）
  opening?.setStage("アカウント");
  await Promise.race([account.initAccount().catch((e) => console.error("account", e)), new Promise((r) => setTimeout(r, 8000))]);
  account.markStarted();
  const guestSaveKey = world.saveKey;
  world.saveKey += account.scopeSuffix();
  opening?.setStage("保存");
  // メニュー系の画面を見出しの帯で動かせるように（2026-12-04 のユーザーの指定）
  installPanelDrag();
  const game = new Game(view, roads, { x: startX, z: startZ }, { resume, title, dev: !!devTools, mode: playMode, start: startChoice ?? undefined });
  const accountPanel = new AccountPanel();
  accountPanel.onSaveNow = () => game.save();
  accountPanel.onReload = (save) => {
    if (!save) game.blockSave = true;
    // 読み込み直す間（アプリでは数秒かかる）に止まって見えないよう、幕を出す（2026-12-03 のユーザーの指摘）
    const cover = document.createElement("div");
    cover.className = "reload-cover";
    cover.textContent = L("アカウントの保存で読み込み直している…", "Reloading with your account's save…");
    document.body.appendChild(cover);
    // ログインしてサーバーの保存を読む時は、ホームを通さずに続きから（2026-12-03 のユーザーの指定）
    if (account.isLoggedIn()) {
      const u = new URL(location.href);
      u.searchParams.set("start", "continue");
      location.href = u.toString();
    } else location.reload();
  };
  // ゲストの保存を移した・アカウントの保存がまだ無い: 保存先をアカウントの物に替えて、そのまま続ける
  accountPanel.onKeep = () => {
    world.saveKey = guestSaveKey + account.scopeSuffix();
    void game.save();
    accountLabel();
  };
  // 走っている間は 10 秒ごとに保存する。送るのは 60 秒に 1 回まで（account.ts）。裏に回る時はすぐ送る
  game.onSaved = async () => {
    await account.noteLocalWrite();
    if (document.visibilityState === "hidden") void account.pushNow({ leaving: true });
  };
  // ホームのアカウントの行: 同期できている時は「いつまでの保存を同期したか」を出す（2026-12-05 のユーザーの指定。前は「送る前」などの状態の名前）。
  // まだ送っていない分があっても、出すのは最後に同期した時刻。つながらない・食い違いなどは状態の名前のまま
  let labelSeq = 0;
  const accountLabel = async () => {
    const no = ++labelSeq;
    const a = account.currentAccount() ?? account.expiredAccount();
    if (!a) {
      game.title.setAccount("ゲスト（ログインしていない）");
      return;
    }
    const s = account.syncState();
    let text = L(account.SYNC_LABELS[s], tr(account.SYNC_LABELS[s]));
    if (s === "synced" || s === "pending") {
      const at = await account.lastSyncedAt();
      if (no !== labelSeq) return;
      text = at ? L(`${when(at)} まで同期済み`, `Synced up to ${when(at)}`) : L("まだ同期していない", "Not synced yet");
    }
    game.title.setAccount(L(`${a.loginId}・${text}`, `${a.loginId} · ${text}`));
  };
  accountLabel();
  account.onSyncState((s) => {
    accountLabel();
    // ほかの端末で進んだ・食い違った時は、アカウントの画面を出す
    if ((s === "remote" || s === "conflict") && !accountPanel.isOpen) accountPanel.open();
  });
  game.title.onAccount = () => accountPanel.open();
  game.settingsPanel.addButton("アカウント", () => accountPanel.open());
  if (account.syncState() === "remote" || account.syncState() === "conflict") accountPanel.open();
  game.title.onMode = (m, c) => void switchPlay(m, c);
  // 設定とお知らせ、新しい版（アプリ内更新の草案 1.1・3 章）。帯はホームにだけ出す（走っている途中で読み込み直させない）
  const live = new LiveUpdate();
  let newBuild: { required: boolean } | null = null;
  const showLive = () =>
    game.title.setLive(
      live.notices().map((n) => ({ id: n.id, text: lang() === "en" && n.en ? n.en : n.ja })),
      newBuild && { ...newBuild, reload: () => live.reload() },
      (id) => live.dismiss(id),
    );
  live.onChange = showLive;
  live.onNewBuild = (required) => {
    newBuild = { required };
    showLive();
  };
  // 遊んだ端末を 1 日 1 行だけ数える（ゲストも。src/shared/visit.ts、2026-12-06 のユーザーの指定）。段は保存を読んでから送る
  let saveRead = false;
  live.firstCheckAfter = game.ready.then(() => (saveRead = true));
  live.visit = async () => {
    const island = view.world.id === "island" && saveRead;
    return formatVisit({ device: await deviceId(), platform: isNativeApp() ? "ios" : "web", account: account.isLoggedIn(), stage: island ? game.unlockStage : null, delivered: island ? game.delivered : null });
  };
  void live.start();
  // ライセンス・サポート・プライバシー（App Store の草案 4.3・5 章）。頁は worker/site.ts がそのまま渡す
  const licenses = new LicensePanel();
  game.settingsPanel.addButton("ライセンス", () => licenses.open());
  const site = platform.apiBase || location.origin;
  // 英語の時は英語の頁（/legal/en/。英語の名前の草案 7.6）
  const legal = `${site}/legal/${lang() === "en" ? "en/" : ""}`;
  game.settingsPanel.addButton("サポート", () => platform.openExternal(`${legal}support`));
  game.settingsPanel.addButton("問い合わせ", () => platform.openExternal(`${legal}contact?v=${APP_VERSION}`));
  game.settingsPanel.addButton("プライバシー", () => platform.openExternal(`${legal}privacy`));
  if (opening) {
    // 触れたらホームの曲（App Store の草案 6.6）。曲のファイルが無い時だけ、前の短い主題を鳴らす
    opening.onStart = () =>
      void game.sound
        .start()
        .then(() => game.sound.homeMusicReady())
        .then((ok) => {
          if (!ok) game.sound.play("theme");
        });
    void game.ready.then(
      () => opening.setReady(),
      () => opening.setReady(),
    );
  }
  if (q.get("perf") === "1") startPerfOverlay(view, game);
  // 検証用: ?time= と ?weather=clear|cloudy|fog で時刻・天候を決める（保存しない）
  if (q.has("time") || skyWeather) {
    const w = skyWeather === "clear" || skyWeather === "cloudy" || skyWeather === "fog" || skyWeather === "rain" || skyWeather === "snow" ? skyWeather : undefined;
    game.setForcedSky({ hour: q.has("time") ? num("time", 14.5) : undefined, weather: w });
  }
  // 計測・検証用の窓口（scripts/m3-*.mjs から使う）
  const dev = {
    view,
    roads,
    game,
    /** 英語で出した時に表に無かった文言（英語の名前の草案 7 章） */
    missingEn,
    state() {
      const r = game.ride;
      return {
        ready: !!r,
        settled: view.settled(),
        pos: r ? { ...r.pos } : null,
        speed: r?.speed ?? 0,
        odometer: r?.odometer ?? 0,
        upcoming: r?.upcoming ? { distance: r.upcoming.distance, choices: r.upcoming.choices.length } : null,
        stats: view.stats(),
      };
    },
    teleport(x: number, z: number) {
      game.teleport(x, z);
    },
    setPaused(p: boolean) {
      game.paused = p;
    },
    /** 描いている地形の高さ（[x, z] の並び → 高さ。当たらなければ null） */
    groundAt(points: [number, number][]) {
      return groundProbe(view, points);
    },
    rayCheck(radius = 600) {
      const a = game.ride ? game.ride.pose() : { x: startX, z: startZ };
      return rayCheck(view, a.x, a.z, radius);
    },
    /** 行き先を指定する（地図からの指定は M4） */
    setGoal(x: number, z: number) {
      return game.ride?.setGoal(x, z) ?? false;
    },
    rideInfo() {
      const r = game.ride;
      if (!r || !r.road) return null;
      const p = r.pose();
      return { x: p.x, y: p.y, z: p.z, goalReached: r.goalReached, planSteps: r.plan?.steps.length ?? null, odometer: r.odometer, climb: r.climb, time: r.time, speed: r.speed, landscape: view.heights.landscape(p.x, p.z) };
    },
    watchInfo() {
      return {
        watching: game.watching,
        camera: game.camera,
        cameraLog: game.watchCameraLog.slice(),
        hudFaded: game.hud.root.classList.contains("faded"),
        awake: platform.awake,
      };
    },
    soundInfo() {
      return game.sound.stats();
    },
    stopInfo() {
      return { stop: game.stop ? (game.stop.cafe?.poi.id ?? `landmark:${game.stop.landmark?.id}`) : null, stamps: game.stamps.map((st) => ({ ...st })) };
    },
    depart() {
      game.depart();
    },
    /** 名所の一覧（今いる所からの直線距離つき）と、名所を行き先にする（名所の草案） */
    landmarks() {
      const p = game.ride?.road ? game.ride.pose() : { x: 0, z: 0 };
      return (view.landmarks?.list ?? []).map((lm) => ({ id: lm.id, name: lm.name, x: lm.x, z: lm.z, d: Math.hypot(lm.x - p.x, lm.z - p.z) }));
    },
    goToLandmark(id: string) {
      const lm = view.landmarks?.list.find((l) => l.id === id);
      return lm ? game.goToLandmark(lm) : false;
    },
    cafes(range = 20000) {
      const p = game.ride?.road ? game.ride.pose() : { x: 0, z: 0 };
      return view.towns.cafesNear(p.x, p.z, range).map((c) => ({ id: c.poi.id, name: c.poi.name, x: c.roadX, z: c.roadZ, road: c.poi.road, s: c.poi.s, d: Math.hypot(c.roadX - p.x, c.roadZ - p.z) }));
    },
    snapshot() {
      return game.snapshot();
    },
    async save() {
      await game.save();
      return game.lastSaved;
    },
    /** 時刻・天候を決める（null で世界のものに戻す） */
    setSky(f: { hour?: number; weather?: WeatherKind } | null) {
      game.setForcedSky(f);
    },
    /** 世界の時計をずらす (ms) */
    setClockOffset(ms: number) {
      game.clockOffset = ms;
    },
    trafficInfo() {
      const t = game.traffic;
      return {
        level: t.level,
        count: t.vehicles.length,
        stats: { ...t.stats },
        view: { ...view.trafficView.stats },
        vehicles: t.vehicles.map((v) => ({ id: v.id, type: v.type, road: v.pos.road, s: v.pos.s, x: v.x, z: v.z, speed: v.speed, passing: !!v.passing, turn: !!v.turn })),
      };
    },
    skyInfo() {
      const e = view.env;
      return { hour: e.hour, weather: game.weatherNow, cloud: e.cloud, mist: e.mist, fogNear: e.fog.near, fogFar: e.fog.far, sun: e.sun.intensity, hemi: e.hemi.intensity };
    },
    /** 仮想のトレーナー・心拍計をつなぐ（トレーナー連携の草案 2.3） */
    async virtualTrainer(role: "trainer" | "heart" = "trainer") {
      await game.attachVirtual(role);
      return game.trainer.info(role);
    },
    /** 仮想の機器の出力を変える・切る */
    setVirtualWatts(w: number) {
      const d = game.virtualDevices.trainer;
      if (d) d.watts = w;
    },
    dropVirtual(role: "trainer" | "heart" = "trainer") {
      game.virtualDevices[role]?.drop();
    },
    trainerInfo() {
      const l = game.trainer;
      const d = game.virtualDevices.trainer;
      const r = game.ride;
      return {
        trainer: l.info("trainer"),
        heart: l.info("heart"),
        onTrainer: !!r && r.power === l.power,
        watts: l.power.watts,
        average: l.power.average,
        signal: l.power.signal,
        cadence: l.cadenceRpm,
        heartRate: l.heartRate,
        lastSent: l.lastSent,
        sentLog: l.sentLog.slice(),
        received: d ? d.received.map((p) => ({ ...p })) : [],
        mass: r?.bike.mass ?? null,
        rideGrade: r?.grade ?? null,
        awake: platform.awake,
      };
    },
    /** 走行の記録（トレーナー連携の草案 6章） */
    recordInfo() {
      const r = game.recorder;
      return { world: r.world, samples: r.length, seconds: r.timerSeconds, distance: r.totalDistance, ascent: r.ascent, full: r.full, lastExport: game.lastExport };
    },
    async saveRecord() {
      game.recorder.dirty = true;
      await game.saveRecord();
    },
    /** 冒険（冒険の草案）: 始める、状態、ファイルを読ませる（中身は base64）、取り込む */
    startAdventure() {
      game.startNew("adventure");
    },
    adventureInfo() {
      const a = game.adventure;
      const r = game.ride;
      return a ? { mode: a.mode, balance: a.balance, spent: a.spent, imports: a.imports.length, blocked: r?.blocked ?? false, speed: r?.speed ?? 0, watching: game.watching, pending: game.pendingImports.length } : null;
    },
    async readImports(files: { name: string; base64: string }[]) {
      await game.readImportFiles(files.map((f) => ({ name: f.name, arrayBuffer: async () => Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0)).buffer })));
      return game.pendingImports.map((p) => ({ sport: p.sport, distance: p.distance, start: p.start }));
    },
    confirmImports() {
      return game.confirmImports();
    },
    /** 旅（冒険の草案 4.2）: 状態、閉じていたことにする（進めた時刻を戻して保存する）、冒険の残りを決める */
    journeyInfo() {
      const a = game.adventure;
      const l = a?.lastJourney;
      return {
        journey: a?.journey ?? null,
        catchingUp: !!game.catchup,
        catchupDistance: game.catchup?.log.distance ?? null,
        lastCatchupMs: game.lastCatchupMs,
        balance: a?.balance ?? null,
        stamps: game.stamps.length,
        last: l ? { seconds: l.seconds, distance: l.distance, explored: l.explored, towns: l.towns, cafes: l.cafes.map((c) => c.name), landmarks: l.landmarks, maxElevation: l.maxElevation, points: l.path.length, exhausted: l.exhausted } : null,
      };
    },
    async rewindJourney(hours: number) {
      const j = game.adventure?.journey;
      if (j) j.lastSimulated -= hours * 3600;
      await game.save();
      return j;
    },
    setAdventureBalance(m: number) {
      if (game.adventure) game.adventure.balance = m;
    },
    setTimeScale(k: number) {
      game.timeScale = k;
    },
    /** 島でほかの人と走る（影）: 送る・読むの状態と、描いている影 */
    ridersInfo() {
      return { link: game.riderLink?.info() ?? null, drawn: game.remoteRiders?.drawn ?? [] };
    },
    async flushTrack() {
      await game.riderLink?.flush();
      return game.riderLink?.info() ?? null;
    },
    async fetchRiders() {
      await game.riderLink?.fetch();
      return game.riderLink?.info() ?? null;
    },
    frames(reset = false) {
      const out = game.frameDt.slice();
      if (reset) game.frameDt.length = 0;
      return out;
    },
  };
  if (devTools) (window as unknown as { __dev: typeof dev }).__dev = dev;
}
