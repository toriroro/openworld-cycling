// 乗り物ごとの稼ぎ（配達の草案 36 章 D8a・D8d）: 配達アプリの注文を受けて走って届け、走った時間あたりの稼ぎを測る。
// RIDE（既定 bag）:
//   first   … はじめから（地区は大通だけ）。地区を開けられる時に何も持っていなければ、配達アプリの帯を押して寄る所へ行く
//   career  … first に加えて、買えるようになったらリアキャリア・中古の軽自動車を買い、開業できるようになったら開業する（段に届いた時刻を記録。36.12）
//   bag     … 自転車・背負い鞄（地区は全部開いている）
//   carrier … 自転車・リアキャリア（同上）
//   used    … 開業の前の個人の中古の軽自動車（同上）
//   kei|van … 業者の車に自分で乗る（同上）
//   truck   … 業者の 2 トンに自分で乗る（同上）
// 受け方: 報酬を道のり（受け取りまで＋届け先まで＋300m）で割った値の大きい順。持っていれば「同じ方面」の札の付いた注文だけ（持てる数まで）。
// 2 件以上持っている時は、いちばん近い行き先へ向かう（配達アプリの「向かう」）。
// 自転車は体力が 25% を切って何も持っていなければ、いちばん近い自販機・食べ物の店へ行って自動で頼む。車は燃料が切れたら救援を呼ぶ。
// 自転車はペース「ふつう」、車は 50km/h の段。時計は 6 倍（時間は世界の中の秒）。
// WORLD=island で、はまなす島（島の草案）。開発サーバーが動いている前提（MAP_BASE、既定 5180）。node scripts/earn-check.mjs。MINUTES（世界の中の分、既定 60）。結果は artifacts/earn/<RIDE>.json。

import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.MAP_BASE || "http://localhost:5180";
const RIDE = process.env.RIDE || "bag";
const MINUTES = Number(process.env.MINUTES || 60);
// TRAIL=1: 5 秒（世界）ごとに位置・道路・行き先・経路を記録し、配達の範囲から 300m 以上出たら止める（町の外へ出る件の調べ。36.13）
const TRAIL = process.env.TRAIL === "1";
const out = process.env.OUT || "artifacts/earn";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
// 開発サーバーの自動の読み込み直しをつながない（同じフォルダのほかの作業の書き換えで状態が戻らないように）
await page.routeWebSocket(/.*/, () => {});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const g = (fn, arg) => page.evaluate(fn, arg);
const result = { ride: RIDE, minutes: MINUTES, errors };
const save = () => writeFileSync(`${out}/${RIDE}.json`, JSON.stringify(result, null, 2));

await page.goto(`${base}/?world=${process.env.WORLD || "hokkaido"}&fresh=1&unlock=all&notitle=1&time=11&weather=clear`);
await page.waitForFunction(() => window.__dev?.state().ready && window.__dev.state().settled && window.__dev.game.deliveryArea && window.__dev.game.ride?.road && window.__dev.game.market, null, { timeout: 240000, polling: 250 });
await page.waitForTimeout(1500);

const company = RIDE === "kei" || RIDE === "van" || RIDE === "truck";
const car = company || RIDE === "used";
if (RIDE !== "first" && RIDE !== "career")
  await g(() => {
    const gm = window.__dev.game;
    // 地区は全部開いて、はじめの 3 件の近い注文も済んだ頃
    // 札幌の 6 地区と、島の 6 地区（島では札幌の名前は効かない）
    for (const a of ["odori", "eki", "hokudai", "susukino", "east", "west", "center", "arcade", "port", "hill", "forest", "cape"]) gm.areas.add(a);
    gm.delivered = 40;
    gm.onTime = 40;
  });
if (company) {
  await g(() => {
    const gm = window.__dev.game;
    gm.wallet = 2_000_000;
    gm.openCompany();
  });
  await page.waitForTimeout(300);
  await page.locator(".company-open .btn").first().click();
  await page.waitForTimeout(300);
  await g((k) => {
    const gm = window.__dev.game;
    gm.market.own().fleet = { [k]: 1 };
    gm.companyPanel.close();
    gm.chooseDrive(k);
  }, RIDE);
} else if (RIDE === "carrier") await g(() => (window.__dev.game.gear = "carrier"));
else if (RIDE === "used")
  await g(() => {
    const gm = window.__dev.game;
    gm.wallet = 400_000;
    gm.buyUsedCar();
    gm.ridePersonal(true);
  });
// URBAN=0: 都心の混雑と注文（アプリの奪い合いの草案 21 章）を切って測る（比べるため）。車の量・自転車の受け渡し・注文の間隔が前の形になる（歩く人の見た目は残る）
if (process.env.URBAN === "0")
  await g(() => {
    const gm = window.__dev.game;
    gm.traffic.urban = null;
    gm.view.world.urban = undefined;
  });
await g((car) => {
  const gm = window.__dev.game;
  gm.deliveryGuide = "route";
  gm.timeScale = 6;
  gm.appOn = true;
  gm.setPace(car ? 3 : 2);
}, car);

const st = () =>
  g(() => {
    const gm = window.__dev.game;
    const k = gm.driving;
    return { driving: gm.driving, own: !!gm.market.own(), wallet: gm.wallet, gear: gm.gear, ownCar: gm.ownCar, t: gm.ride.time, money: gm.money, delivered: gm.delivered, onTime: gm.onTime, energy: gm.stamina.energyShare, legs: gm.stamina.legsShare, odo: gm.ride.odometer, fuel: k ? gm.carNow(k).fuel : null, carry: gm.carry(), holding: gm.deliveries.length, areas: gm.areas.size, resting: !!gm.restGoal || !!gm.restAction };
  });
const s0 = await st();
result.start = s0;
const accepted = [];
const trail = [];
let trailAt = -1e9;
const events = [];
let lastDelivered = s0.delivered;
let lastProgressT = s0.t;
let lastAreas = s0.areas;
const wall0 = Date.now();
while (Date.now() - wall0 < Math.max(40, (MINUTES / 6) * 1.4) * 60_000) {
  const s = await st();
  if (s.t - s0.t >= MINUTES * 60) break;
  if (TRAIL && s.t - trailAt >= 5) {
    trailAt = s.t;
    const r = await g(() => {
      const gm = window.__dev.game;
      const ride = gm.ride;
      const p = ride.pose();
      const a = gm.deliveryArea;
      const out = p.x < a.x0 - 300 || p.x > a.x1 + 300 || p.z < a.z0 - 300 || p.z > a.z1 + 300;
      const plan = ride.plan;
      return {
        t: Math.round(ride.time),
        x: Math.round(p.x),
        z: Math.round(p.z),
        dir: `${Math.round(p.dx * 100) / 100},${Math.round(p.dz * 100) / 100}`,
        road: ride.pos.road,
        name: ride.road?.name ?? "",
        cls: ride.road?.cls,
        v: Math.round(ride.speed * 3.6),
        goal: ride.goal ? [Math.round(ride.goal.x), Math.round(ride.goal.z)] : null,
        reached: ride.goalReached,
        plan: plan ? { n: plan.steps.length, goal: plan.goal.road, first: plan.steps[0] ? `${plan.steps[0].junction}>${plan.steps[0].arm.road}` : null } : null,
        up: ride.upcoming ? { j: ride.upcoming.junction.id, sel: ride.upcoming.selected, n: ride.upcoming.choices.length, byPlan: ride.upcoming.byPlan } : null,
        turn: !!ride.turn,
        held: gm.deliveries.map((d) => `${d.order.no}:${d.phase}:${d.target.name}`).join("|"),
        out,
      };
    });
    trail.push(r);
    if (r.out) {
      result.out = r;
      await page.screenshot({ path: `${out}/${RIDE}-out.png` });
      break;
    }
  }
  if (s.delivered !== lastDelivered) {
    lastDelivered = s.delivered;
    lastProgressT = s.t;
    events.push({ at: Math.round(s.t - s0.t), what: `届けた ${s.delivered - s0.delivered} 件目`, money: s.money });
  }
  if (s.areas !== lastAreas) {
    lastAreas = s.areas;
    lastProgressT = s.t;
    events.push({ at: Math.round(s.t - s0.t), what: `地区 ${s.areas}`, money: s.money });
  }
  if (s.t - lastProgressT > 25 * 60) {
    result.stuck = { state: s, goal: await g(() => window.__dev.game.ride.goal) };
    await page.screenshot({ path: `${out}/${RIDE}-stuck.png` });
    break;
  }
  // 結果の画面・止まった画面は閉じて走り続ける（人なら押す）。店の中の画面（島の起点の前の自転車店など）は「配達に戻る」で出る
  await g(() => {
    const back = [...document.querySelectorAll("button, .btn")].find((b) => b.textContent?.trim() === "配達に戻る" && b.offsetParent);
    if (back) back.click();
    const gm = window.__dev.game;
    if (gm.deliveryPanel.isOpen && gm.deliveries.length === 0) gm.deliveryPanel.hide();
    if (gm.stop) gm.depart();
  });
  if (!s.holding && !s.resting) {
    // 地区を開けられるなら寄る（はじめから）
    const went = (RIDE === "first" || RIDE === "career") && (await g(() => {
      const tip = document.querySelector(".phone-tip.tappable:not(.hidden)");
      if (!tip || window.__dev.game.ride.goal) return false;
      tip.click();
      return true;
    }));
    if (went) events.push({ at: Math.round(s.t - s0.t), what: "地区の寄る所へ" });
    // 自転車の体力が少なければ、近い自販機・店へ
    if (!went && !s.driving && s.energy < 0.25) {
      const r = await g(() => {
        const gm = window.__dev.game;
        const p = gm.ride.pose();
        const list = gm.restsForMap().filter((x) => x.kind === "vending" || x.kind === "gyudon" || x.kind === "teishoku");
        list.sort((a, b) => Math.hypot(a.roadX - p.x, a.roadZ - p.z) - Math.hypot(b.roadX - p.x, b.roadZ - p.z));
        if (!list[0]) return null;
        gm.goToRest(list[0]);
        return `${list[0].kind} ${Math.round(Math.hypot(list[0].roadX - p.x, list[0].roadZ - p.z))}m`;
      });
      if (r) events.push({ at: Math.round(s.t - s0.t), what: `食べる・飲む（${r}）`, energy: Math.round(s.energy * 100) });
    }
  }
  // 持てる数まで受ける: 道のりあたりの報酬の大きい順。持っていれば同じ方面の物だけ
  // 自転車の体力が 25% を切ったら、新しい注文は受けずに持っている物を届けてから食べに行く
  const hungry = !s.driving && s.energy < 0.25;
  if (s.holding < s.carry && !s.resting && !hungry && !(await g((ride) => !!window.__dev.game.ride.goal && !window.__dev.game.deliveries.length && (ride === "first" || ride === "career"), RIDE))) {
    const no = await g(() => {
      const gm = window.__dev.game;
      const p = gm.ride.pose();
      const rows = [...document.querySelectorAll(".phone-item")];
      let items = gm.feed.items.map((i) => i.order).filter((o) => !gm.deliveries.some((d) => d.order.no === o.no));
      if (gm.deliveries.length) items = items.filter((o) => gm.deliveries.some((d) => Math.hypot(o.pickup.x - (d.phase === "pickup" ? d.order.pickup.x : d.order.dropoff.x), o.pickup.z - (d.phase === "pickup" ? d.order.pickup.z : d.order.dropoff.z)) <= 500 || Math.hypot(o.dropoff.x - d.order.dropoff.x, o.dropoff.z - d.order.dropoff.z) <= 600));
      // 報酬を、受け取りまでと届け先までの道のり（受け渡しの手間を 300m 分）で割った値の大きい順
      const score = (o) => o.reward / (Math.hypot(o.pickup.x - p.x, o.pickup.z - p.z) + o.distance + 300);
      items.sort((a, b) => score(b) - score(a));
      for (const o of items) {
        const n = gm.deliveries.length;
        gm.acceptFromPhone(o.no);
        if (gm.deliveries.length > n) return { no: o.no, reward: o.reward, kind: o.kind, km: Math.round(Math.hypot(o.pickup.x - o.dropoff.x, o.pickup.z - o.dropoff.z) / 100) / 10, second: n > 0, rows: rows.length };
      }
      return null;
    });
    if (no) accepted.push({ at: Math.round(s.t - s0.t), ...no });
  }
  // 2 件以上持っていれば、いちばん近い行き先へ向かう（配達アプリの「向かう」と同じ。人なら回る順を選ぶ）
  if (s.holding > 1)
    await g(() => {
      const gm = window.__dev.game;
      const p = gm.ride.pose();
      const d = [...gm.deliveries].sort((a, b) => Math.hypot(a.target.x - p.x, a.target.z - p.z) - Math.hypot(b.target.x - p.x, b.target.z - p.z))[0];
      const dist = (x) => Math.hypot(x.target.x - p.x, x.target.z - p.z);
      // 行ったり来たりしないよう、今の行き先より 200m 以上近い時だけ切り替える
      if (d && d !== gm.deliveries[0] && dist(d) + 200 < dist(gm.deliveries[0])) gm.phone.onFocus(d.order.no);
    });
  // 段を進める（career）: 買える物を買い、開業できれば開業する。リアキャリアは何も持っていない時だけ（装備の画面から）。
  // 中古の軽自動車を買う・開業は、注文を持っていてもする（ゲームでも持ったままできる。前は何も持っていない時だけにしていて、
  // 車で 2 件持ち続けると開業しなかった。配達の草案 37 章）
  // 中古の軽自動車に乗り換えるのは、注文を持っていてもする（止まってから。持っている数が車で持てる数以下なら乗れる）
  if (RIDE === "career" && s.ownCar && !s.driving && !s.own && !s.resting) {
    const ok = await g(() => {
      const gm = window.__dev.game;
      gm.setPace(0);
      if (gm.ride.speed > 0.4) return false;
      const why = gm.ridePersonal(true);
      gm.setPace(why ? 2 : 3);
      return !why;
    });
    if (ok) events.push({ at: Math.round(s.t - s0.t), what: "中古の軽自動車に乗る", money: s.wallet });
  }
  if (RIDE === "career" && !s.resting) {
    const step = await g(async (holding) => {
      const gm = window.__dev.game;
      const D = await import("/src/shared/delivery.ts");
      const C = await import("/src/shared/car-care.ts");
      const E = await import("/src/shared/economy.ts");
      if (!holding && !gm.market.own() && gm.gear === "bag" && gm.wallet >= D.CARRIER_COST) {
        gm.deliveryPanel.onBuyGear();
        gm.deliveryPanel.hide();
        return "リアキャリア";
      }
      if (!gm.market.own() && !gm.ownCar && gm.gear === "carrier" && gm.wallet >= C.USED_KEI.price) {
        gm.buyUsedCar();
        return "中古の軽自動車を買う";
      }
      if (!gm.market.own() && gm.ownCar && gm.wallet >= E.OPEN_MONEY && gm.delivered >= E.OPEN_DELIVERED) return "open";
      return null;
    }, s.holding);
    if (step === "open") {
      await g(() => window.__dev.game.openCompany());
      await page.waitForTimeout(300);
      const btn = page.locator(".company-open .btn").first();
      if (await btn.isEnabled().catch(() => false)) {
        await btn.click();
        await page.waitForTimeout(300);
        events.push({ at: Math.round(s.t - s0.t), what: "開業", money: s.wallet });
      }
      await g(() => window.__dev.game.companyPanel.close());
    } else if (step) events.push({ at: Math.round(s.t - s0.t), what: step, money: s.wallet });
  }
  if (car || s.driving) await g(() => document.querySelector(".rest-card .rest-item")?.textContent?.includes("呼んで") && document.querySelector(".rest-card .rest-item").click());
  await page.waitForTimeout(400);
}
const s1 = await st();
const hours = (s1.t - s0.t) / 3600;
const fuelUsed = car ? Math.max(0, s0.fuel - s1.fuel) : 0;
result.end = s1;
result.accepted = accepted;
result.events = events;
if (TRAIL) result.trail = trail;
result.summary = {
  hours: Math.round(hours * 100) / 100,
  delivered: s1.delivered - s0.delivered,
  late: s1.delivered - s0.delivered - (s1.onTime - s0.onTime),
  second: accepted.filter((a) => a.second).length,
  earned: s1.money - s0.money,
  perHour: Math.round((s1.money - s0.money) / Math.max(1e-6, hours)),
  km: Math.round((s1.odo - s0.odo) / 100) / 10,
  fuelYen: Math.round(fuelUsed * 170),
  perHourAfterFuel: Math.round((s1.money - s0.money - fuelUsed * 170) / Math.max(1e-6, hours)),
  energyEnd: car ? null : Math.round(s1.energy * 100),
  areas: s1.areas,
  wallMin: Math.round((Date.now() - wall0) / 600) / 100,
};
console.log(JSON.stringify(result.summary));
save();
await browser.close();
