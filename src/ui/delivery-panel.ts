// 配達の画面（配達の草案 13・15・16 章）。注文の表示、走っている間の行き先と残り時間、届けた結果、注文の知らせ。
// 文言は操作・状態・事実情報だけ。

import { type DeliveryOrder, type DeliveryResult, ORDER_KIND_LABELS, ORDER_SOURCE_LABELS } from "../shared/delivery.ts";
import { countUp } from "./count-up.ts";
import { type GearBikeState, gearBikeSvg, type GearCarState, gearCarSvg } from "./gear-bike.ts";
import { L, lang, nm, tr, yen } from "../shared/i18n.ts";

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", parent?: HTMLElement) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = tr(text);
  parent?.appendChild(e);
  return e;
};

/** 碁盤の丁目の略（南1東2・大通東1）を英語にする（S1 E2・Odori E1）。ほかは名前の表で引く */
function shortEn(s: string): string {
  const g = /^(北|南)(\d+)(東|西)(\d+)$/.exec(s);
  if (g) return `${g[1] === "北" ? "N" : "S"}${g[2]} ${g[3] === "東" ? "E" : "W"}${g[4]}`;
  const o = /^大通(東|西)(\d+)$/.exec(s);
  if (o) return `Odori ${o[1] === "東" ? "E" : "W"}${o[2]}`;
  return nm(s);
}

/** 受け取り・届け先の名前を画面に出す形にする（「酒店（南1東2）」→「Liquor Store (S1 E2)」）。名前そのものは識別子なので変えない */
export function placeName(ja: string): string {
  if (lang() === "ja") return ja;
  const m = /^(.+?)（(.*)）$/.exec(ja);
  if (m) return m[2] ? `${tr(m[1])} (${shortEn(m[2])})` : tr(m[1]);
  return nm(ja);
}

export function fmtDuration(s: number): string {
  const neg = s < 0;
  const t = Math.round(Math.abs(s));
  return `${neg ? "−" : ""}${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

const km = (m: number) => `${(m / 1000).toFixed(1)} km`;

/** 注文と結果の表示（左下。立ち寄りの表示と同じ形） */
export class DeliveryPanel {
  readonly root: HTMLElement;
  private title: HTMLElement;
  private rows: HTMLElement;
  private buttons: HTMLElement;
  onAccept: () => void = () => {};
  onOther: () => void = () => {};
  onClose: () => void = () => {};
  onMove: () => void = () => {};
  /** 受けている注文の i 件目をやめる・そちらへ向かう（リアキャリアで 2 件持てる。配達の草案 22.6 の 49） */
  onCancel: (i: number) => void = () => {};
  onFocus: (i: number) => void = () => {};
  /** 近くの自転車店へ向かう（リアキャリアは自転車店で買う。2026-12-03） */
  onGoShop: () => void = () => {};
  /** 個人の中古の軽自動車を買う・乗る・降りる（配達の草案 36.8 の 74） */
  onBuyCar: () => void = () => {};
  onRideCar: (on: boolean) => void = () => {};
  /** 車の装備から、いちばん近い燃料店へ */
  onGoCarShop: () => void = () => {};

  constructor() {
    this.root = h("div", "stop-panel delivery-panel hidden");
    document.body.appendChild(this.root);
    this.title = h("div", "stop-name", "", this.root);
    this.rows = h("dl", "stop-rows", "", this.root);
    this.buttons = h("div", "delivery-buttons", "", this.root);
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  private button(label: string, onClick: () => void, primary = false, disabled = false) {
    const b = h("button", `btn${primary ? " delivery-primary" : ""}`, label, this.buttons);
    b.type = "button";
    b.disabled = disabled;
    b.addEventListener("click", onClick);
  }

  private fill(title: string, rows: [string, string][]) {
    this.title.textContent = tr(title);
    this.title.classList.remove("late");
    this.root.classList.remove("result", "gear");
    this.root.querySelector(".gear-bike")?.remove();
    this.rows.replaceChildren();
    for (const [k, v] of rows) {
      h("dt", "", k, this.rows);
      h("dd", "", v, this.rows);
    }
    this.buttons.replaceChildren();
    this.root.classList.remove("hidden");
  }

  showOrder(o: DeliveryOrder, money: number) {
    this.fill("注文", [
      ["内容", ORDER_KIND_LABELS[o.kind]],
      ["受け取り", placeName(o.pickup.name)],
      ["届け先", placeName(o.dropoff.name)],
      ["受け取りまで", L(`直線 ${km(o.approach)}`, `${km(o.approach)} away`)],
      ["受け取りから届け先", L(`直線 ${km(o.distance)}`, `${km(o.distance)} away`)],
      ["期限", fmtDuration(o.limit)],
      ["報酬", L(`${o.reward} 円`, yen(o.reward))],
      ["所持金", L(`${money} 円`, yen(money))],
    ]);
    this.button("受ける", () => this.onAccept(), true);
    this.button("ほかの注文", () => this.onOther());
    this.button("閉じる", () => this.onClose());
  }

  /** 受けている注文（メニューから開いた時）。先頭が向かっている注文。room ならもう 1 件受けられる */
  showActive(list: { o: DeliveryOrder; picked: boolean; remaining: number }[], room: boolean) {
    const rows: [string, string][] = [];
    list.forEach(({ o, picked, remaining }, i) => {
      const head = list.length > 1 ? L(`${i + 1} 件目${i === 0 ? "（向かっている）" : ""} `, `#${i + 1}${i === 0 ? " (heading)" : ""} `) : "";
      rows.push(
        [`${head}${tr("受け取り")}`, `${placeName(o.pickup.name)}${picked ? L("（済み）", " (done)") : ""}`],
        [`${head}${tr("届け先")}`, placeName(o.dropoff.name)],
        [`${head}${L("残り", "Left")}`, L(`${fmtDuration(remaining)}  報酬 ${o.reward} 円`, `${fmtDuration(remaining)}  Reward ${yen(o.reward)}`)],
      );
    });
    this.fill("配達中", rows);
    this.button("閉じる", () => this.onClose(), true);
    for (let i = 1; i < list.length; i++) this.button(L(`${i + 1} 件目へ向かう`, `Go to #${i + 1}`), () => this.onFocus(i));
    if (room) this.button("配達アプリを開く", () => this.onOther());
    list.forEach((_, i) => this.button(list.length > 1 ? L(`${i + 1} 件目をやめる`, `Cancel #${i + 1}`) : "注文をやめる", () => this.onCancel(i)));
  }

  /**
   * 自転車の装備（22.6 の 49。2026-12-03 に作り直した: 自転車の絵で部位ごとの具合を見せる）。
   * リアキャリアは自転車店で買う（ここでは買わない）。shop は「近くの自転車店へ」を出すか。
   * car: 開業の前の個人の中古の軽自動車（経営している時は null。業者の車は経営の画面で乗る）。
   * has は持っているか、driving は乗っているか、note は乗り換えられない理由など
   */
  showGear(g: { gear: string; carry: number; money: number; bike: GearBikeState; shop: boolean; car: { has: boolean; driving: boolean; price: number; carry: number; note: string } | null }) {
    const car = g.car;
    this.fill("装備", [
      ["今の装備", g.gear],
      ["同時に持てる注文", L(`${g.carry} 件`, `${g.carry}`)],
      ["大きめの小包", g.bike.carrier ? "運べる" : "運べない"],
      ...(car ? ([["中古の軽自動車", car.has ? (car.driving ? "乗っている" : "持っている") : L(`${car.price.toLocaleString("ja-JP")} 円・同時に ${car.carry} 件・車の注文`, `${yen(car.price)}, ${car.carry} at once, car orders`)]] as [string, string][]) : []),
      ...(car?.note ? ([["", car.note]] as [string, string][]) : []),
      ["所持金", L(`${g.money} 円`, yen(g.money))],
    ]);
    this.root.classList.add("gear");
    const pic = h("div", "gear-bike");
    pic.innerHTML = gearBikeSvg(g.bike);
    this.rows.before(pic);
    if (g.shop) this.button("近くの自転車店へ", () => this.onGoShop(), !g.bike.carrier);
    if (car && !car.has) this.button(L(`中古の軽自動車を買う ${car.price.toLocaleString("ja-JP")} 円`, `Buy used kei car ${yen(car.price)}`), () => this.onBuyCar(), g.bike.carrier, g.money < car.price);
    if (car?.has) this.button(car.driving ? "自転車に戻る" : "軽自動車に乗る", () => this.onRideCar(!car.driving), true);
    this.button("閉じる", () => this.onClose(), !this.buttons.querySelector(".delivery-primary"));
  }

  /**
   * 車に乗っている時の装備（2026-12-04 ユーザーの指定「車に乗り始めても装備が自転車のまま」）: 車の絵で燃料・オイル・ブレーキ・
   * タイヤの空気を見せる。shop は「近くの燃料店へ」を出すか、note は自転車に戻れない理由など
   */
  showCarGear(g: { name: string; car: GearCarState; carry: number; rangeKm: number; winter: boolean; shelf: boolean; money: number; shop: boolean; note: string }) {
    this.fill("装備", [
      ["今の乗り物", g.name],
      ["同時に持てる注文", L(`${g.carry} 件${g.shelf ? "（棚あり）" : ""}`, `${g.carry}${g.shelf ? " (shelf)" : ""}`)],
      ["燃料で走れる", L(`あと約 ${Math.round(g.rangeKm)} km`, `About ${Math.round(g.rangeKm)} km left`)],
      ["冬タイヤ", g.winter ? "付いている" : "無し"],
      ...(g.note ? ([["", g.note]] as [string, string][]) : []),
      ["所持金", L(`${g.money} 円`, yen(g.money))],
    ]);
    this.root.classList.add("gear");
    const pic = h("div", "gear-bike");
    pic.innerHTML = gearCarSvg(g.car);
    this.rows.before(pic);
    if (g.shop) this.button("近くの燃料店へ", () => this.onGoCarShop(), g.car.fuel < 0.25 || Math.min(g.car.tire, g.car.oil, g.car.brake) < 0.3);
    this.button("自転車に戻る", () => this.onRideCar(false));
    this.button("閉じる", () => this.onClose(), !this.buttons.querySelector(".delivery-primary"));
  }

  /** 配達を受けられる範囲の外にいる */
  showOutside(area: string) {
    this.fill("注文", [["受けられる範囲", area]]);
    this.button("範囲へ移る", () => this.onMove(), true);
    this.button("閉じる", () => this.onClose());
  }

  /**
   * 届けた結果（2026-12-02 見やすく並べ直した）: 上にお金（報酬・所持金）を大きく、その下に短い数字を 2 組ずつ横に、
   * 長い文（内容・届け先・受け取った店など）は 1 行を広く使う。低い横画面でも上が切れないよう、高さは画面に収める（game.css）
   */
  showResult(r: DeliveryResult, money: number, count: number, onTime: number, extra: [string, string][] = []) {
    this.fill("届けた", [
      ["報酬", yen(0)],
      ["所持金", yen(money - r.reward)],
      ["かかった時間", fmtDuration(r.elapsed)],
      ["期限", `${fmtDuration(r.order.limit)}${r.late ? L("（遅れ）", " (late)") : r.bonus > 0 ? L(`（早く届けた +${r.bonus.toLocaleString("ja-JP")} 円）`, ` (early +¥${r.bonus.toLocaleString("en-US")})`) : ""}`],
      ["走った距離", km(r.ridden)],
      ["届けた数", L(`${count} 件（期限内 ${onTime} 件）`, `${count} (${onTime} on time)`)],
      ["内容", L(`${ORDER_KIND_LABELS[r.order.kind]}（${ORDER_SOURCE_LABELS[r.order.source]}）`, `${tr(ORDER_KIND_LABELS[r.order.kind])} (${tr(ORDER_SOURCE_LABELS[r.order.source])})`)],
      ["届け先", placeName(r.order.dropoff.name)],
      ...extra,
    ]);
    this.root.classList.add("result");
    this.title.classList.toggle("late", r.late);
    h("span", "result-badge", r.late ? "遅れ" : r.bonus > 0 ? "早着" : "期限内", this.title);
    const dts = [...this.rows.querySelectorAll("dt")];
    dts.forEach((dt, i) => {
      const dd = dt.nextElementSibling as HTMLElement;
      if (i < 2) dd.classList.add("result-money");
      else if (i >= 6) dd.classList.add("wide");
    });
    this.button("配達アプリを開く", () => this.onOther(), true);
    this.button("閉じる", () => this.onClose());
    this.countMoney(r.reward, money);
  }

  /**
   * お金の数が増えていく見せ方（App Store の草案 3.3.2）: 報酬を 0 から数え、続けて所持金を前の額から数え上げ、
   * 横に「+報酬」を出す。数えている間も、ボタンはすぐ押せる
   */
  private countMoney(reward: number, money: number) {
    const dd = (k: string) => [...this.rows.querySelectorAll("dt")].find((d) => d.textContent === tr(k))?.nextElementSibling as HTMLElement | undefined;
    const rew = dd("報酬");
    const wal = dd("所持金");
    if (!rew || !wal) return;
    rew.classList.add("money-gain");
    const value = h("span", "money-value", yen(money - reward));
    wal.replaceChildren(value);
    void countUp(rew, 0, reward, yen, 200).then(() => {
      if (!wal.isConnected || reward <= 0) return countUp(value, money - reward, money, yen);
      h("span", "money-plus", `+${reward.toLocaleString("ja-JP")}`, wal);
      return countUp(value, money - reward, money, yen);
    });
  }

  hide() {
    this.root.classList.add("hidden");
  }
}

/** 走っている間の表示（左上、メニューの下）: いまの行き先の住所と残り時間、現在地の住所 */
export class DeliveryStrip {
  readonly root: HTMLElement;
  private target: HTMLElement;
  private time: HTMLElement;
  private note: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = h("div", "delivery-strip hidden", "", parent);
    this.target = h("div", "delivery-target", "", this.root);
    this.time = h("div", "delivery-time", "", this.root);
    this.note = h("div", "delivery-note", "", this.root);
  }

  update(st: { phase: "pickup" | "dropoff"; name: string; remaining: number; note: string; more?: number } | null) {
    this.root.classList.toggle("hidden", !st);
    if (!st) return;
    const t = `${tr(st.phase === "pickup" ? "受け取り" : "届け先")} ${placeName(st.name)}${st.more ? L(`（ほか ${st.more} 件）`, ` (+${st.more} more)`) : ""}`;
    if (this.target.textContent !== t) this.target.textContent = t;
    this.time.textContent = L(`残り ${fmtDuration(st.remaining)}`, `${fmtDuration(st.remaining)} left`);
    this.time.classList.toggle("late", st.remaining < 0);
    const note = tr(st.note);
    if (this.note.textContent !== note) this.note.textContent = note;
  }
}

/**
 * 注文の知らせ（右上、U ターンの下）: 注文の要点と、受けるまでの残り秒（配達の草案 14.3）。
 * 配達アプリ・常連の店の知らせは時間で消え、道端の頼み事・家からの発送は離れるまで出しておく（秒は出さない）
 */
export class OfferCard {
  readonly root: HTMLElement;
  private body: HTMLElement;
  private title: HTMLElement;
  private timer: HTMLElement;
  private ok!: HTMLButtonElement;
  onAccept: () => void = () => {};
  onSkip: () => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = h("div", "offer-card hidden", "", parent);
    const head = h("div", "offer-head", "", this.root);
    this.title = h("span", "offer-title", "配達アプリ", head);
    this.timer = h("span", "offer-timer", "", head);
    this.body = h("dl", "stop-rows offer-rows", "", this.root);
    const btns = h("div", "delivery-buttons", "", this.root);
    const ok = (this.ok = h("button", "btn delivery-primary", "受ける", btns));
    ok.type = "button";
    ok.addEventListener("click", () => this.onAccept());
    const no = h("button", "btn", "見送る", btns);
    no.type = "button";
    no.addEventListener("click", () => this.onSkip());
  }

  get isOpen() {
    return !this.root.classList.contains("hidden");
  }

  show(o: DeliveryOrder, fromHere: number, block: string | null = null) {
    this.body.replaceChildren();
    this.ok.disabled = !!block;
    this.title.textContent = tr(ORDER_SOURCE_LABELS[o.source]);
    this.timer.textContent = "";
    for (const [k, v] of [
      ["内容", ORDER_KIND_LABELS[o.kind]],
      ["受け取り", o.pickedAtStart ? "その場で" : L(`${o.pickup.name}  直線 ${km(fromHere)}`, `${placeName(o.pickup.name)}  ${km(fromHere)}`)],
      ["届け先", L(`${o.dropoff.name}  直線 ${km(o.distance)}`, `${placeName(o.dropoff.name)}  ${km(o.distance)}`)],
      ["期限", fmtDuration(o.limit)],
      ["報酬", L(`${o.reward} 円`, yen(o.reward))],
      ...(o.big ? [["大きさ", "大きめ"]] : []),
      ...(o.car ? [["運ぶ物", "車だけ"]] : []),
      ...(block ? [["受けられない", block]] : []),
    ]) {
      h("dt", "", k, this.body);
      h("dd", "", v, this.body);
    }
    this.root.classList.remove("hidden");
  }

  setTimer(s: number) {
    const t = L(`${Math.max(0, Math.ceil(s))} 秒`, `${Math.max(0, Math.ceil(s))}s`);
    if (this.timer.textContent !== t) this.timer.textContent = t;
  }

  hide() {
    this.root.classList.add("hidden");
  }
}
