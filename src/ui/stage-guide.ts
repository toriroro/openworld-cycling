// 段が開いた時の説明（2026-12-02 のユーザーの指定「カットインだけでなく、何ができるようになったか・地図での見方・町でどんな印の人が出るかを、
// マスコットに説明させて画面に出したい」。開放の草案 7 章）。
// 段の知らせ（カットイン）の後に、説明役が数枚に分けて話す。各枚に、町・小地図・地図で見える印の見本と、画面のどこを見るか（光らせる）を付ける。
// メニューの「遊び方」から、開いた段の説明をもう一度見られる。

import { guideFaceImg, type GuideFace } from "./guide-mascot.ts";
import { L, yen } from "../shared/i18n.ts";
import { AD, DIRECT_MAX } from "../shared/economy.ts";
import { JOB_OFFICES } from "../shared/staff.ts";

/** 印の見本（小地図・地図・町で描いている物と同じ形と色。src/ui/minimap.ts・world-map.ts・src/render/pedestrians.ts） */
export type GuideMark = "errand" | "flag" | "vending" | "food" | "bike" | "car" | "garage" | "jobs" | "depot" | "locked" | "turf" | "courier" | "plant" | "news" | "police";

export interface GuidePage {
  face: GuideFace;
  /** 説明役の言葉（人の言葉。1〜2 行） */
  text: string;
  /** 印の見本と名前 */
  marks?: { mark: GuideMark; label: string }[];
  /** 画面で光らせる所（メニューの釦・小地図など。無ければ光らせない） */
  target?: () => HTMLElement | null;
}

export interface StageGuideDef {
  stage: number;
  title: string;
  pages: GuidePage[];
}

/** 説明に入れる数（ゲームの定数から渡す） */
export interface GuideNumbers {
  areaBonus: number;
  dailyBonus: number;
  carrierCost: number;
  /** 初めの中古の軽（整備工場で譲ってもらう）の値段 */
  usedKei: number;
  openMoney: number;
  openDelivered: number;
  /** パトカーの反則金 (円) */
  policeFine: number;
}

/** 初めて車を運転した時の説明（段の番号の代わり。段の数より大きい番号。2026-12-03 のユーザーの指定） */
export const CAR_GUIDE = 90;
/** 正社員・求人・面接の説明（開業して少し経った時。雇用の草案 12 章。2026-12-06 のユーザーの指定） */
export const STAFF_GUIDE = 91;

/** 画面の所を引く道具（game.ts から渡す） */
export interface GuideTargets {
  menu: (label: string) => HTMLElement | null;
  minimap: () => HTMLElement | null;
  phoneTip: () => HTMLElement | null;
}

/**
 * 段ごとの説明（段の番号は src/shared/unlock.ts の STAGE。所属（4）は問いかけの札が説明を兼ねる）。
 * 開業（6）は段の知らせ（カットイン）を出さず、開業した時に経営の画面を閉じてから出す（アルバイトを雇う。雇用の草案 12 章）
 */
export function stageGuides(n: GuideNumbers, t: GuideTargets): StageGuideDef[] {
  return [
    {
      stage: 1,
      title: L("町の頼み事・店", "Requests and shops"),
      pages: [
        { face: "happy", text: L("配達に慣れてきたね！ これからは、町の人の頼み事を受けたり、お店に寄ったりできるよ。", "You're getting the hang of it. Town requests and shops are open now.") },
        {
          face: "point",
          text: L("頭の上にオレンジのひし形が浮かんでいる人や、オレンジの旗が立っている家は、頼み事がある合図。そばで止まれば引き受けられるよ。", "People with an orange diamond overhead and houses with an orange flag have requests. Stop nearby to take one."),
          marks: [
            { mark: "errand", label: L("頼み事の人", "Request") },
            { mark: "flag", label: L("旗の家", "Flagged house") },
          ],
        },
        {
          face: "explain",
          text: L("お店は小地図と地図に色つきの丸で出ているよ。店の前で止まれば、何が買えるか見られるんだ。", "On the minimap and map, shops are colored dots. Stop in front of one to see its menu."),
          marks: [
            { mark: "vending", label: L("自販機", "Vending") },
            { mark: "food", label: L("食べる店", "Food") },
            { mark: "bike", label: L("自転車店", "Bike shop") },
            { mark: "car", label: L("燃料店", "Fuel") },
            { mark: "garage", label: L("整備工場・中古車", "Garage, used cars") },
          ],
          target: t.minimap,
        },
        {
          face: "point",
          text: L(`ご飯を食べれば体力が戻るよ。自転車店なら修理もしてくれるし、リアキャリア（${yen(n.carrierCost)}）も売ってるよ。`, `Eating restores energy. The bike shop does repairs and sells the rear rack (${yen(n.carrierCost)}).`),
          marks: [{ mark: "bike", label: L("自転車店", "Bike shop") }],
          target: t.minimap,
        },
      ],
    },
    {
      stage: 2,
      title: L("配達圏を広げる", "Wider delivery area"),
      pages: [
        { face: "happy", text: L("届けた数が増えるたびに、島の地区が 1 つずつ開いていくよ。", "Island areas open one by one as you make deliveries.") },
        {
          face: "explain",
          text: L("地図で暗くなっている所は、まだ開いていない地区。開くまでは入れないんだ。", "Areas shaded dark on the map aren't open yet. You can't ride into them until they open."),
          marks: [{ mark: "locked", label: L("開いていない地区", "Closed area") }],
          target: () => t.menu("地図"),
        },
        {
          face: "point",
          text: L(`次の地区が開くまであと何件届ければいいかは、配達アプリの一覧のいちばん上に出ているよ。新しい地区では、決まった名所か喫茶店に寄ると${yen(n.areaBonus)}の手当がもらえるんだ。`, `Open the delivery app to see, at the top of the list, how many more deliveries open the next area. Visit the new area's stop for a ${yen(n.areaBonus)} bonus.`),
          target: t.phoneTip,
        },
        {
          face: "point",
          text: L(`毎日の「今日の目当て」も始まるよ。1 日 3 つ出て、1 つこなすごとに${yen(n.dailyBonus)}の手当。中身はマイページで見てね。`, `Today's goals start too: ${yen(n.dailyBonus)} for each one done. See them in My Page.`),
          target: () => t.menu("マイページ"),
        },
      ],
    },
    {
      stage: 3,
      title: L("商圏", "Market areas"),
      pages: [
        { face: "surprise", text: L("この島の配達業者は、丁目ごとに「どこがいちばん届けたか」を競っているんだ。", "The island's carriers compete block by block on deliveries.") },
        {
          face: "explain",
          text: L("配達員の荷物の色で、どこの業者か分かるよ。業者の順位はメニューの「順位」で見てね。", "A courier's bag shows their carrier's color. See carrier rankings under Rankings in the menu."),
          marks: [{ mark: "courier", label: L("配達員の荷物", "Courier bag") }],
          target: () => t.menu("順位"),
        },
        {
          face: "point",
          text: L("地図の絞り込みで「縄張り」を選ぶと、どの丁目をどの業者が押さえているか、色分けで見られるよ。", "Pick Territory in the map filter to color each block by the carrier that holds it."),
          marks: [{ mark: "turf", label: L("縄張り", "Territory") }],
          target: () => t.menu("地図"),
        },
        {
          face: "explain",
          text: L("順位や縄張りが動くと速報が出るよ。ラジオのニュースの局でも、景気の話をしているんだ。", "Rank and territory changes show up as bulletins. The news station covers them too."),
          marks: [{ mark: "news", label: L("速報", "Bulletin") }],
        },
      ],
    },
    {
      stage: 5,
      title: L("運送業", "Carrier business"),
      pages: [
        { face: "happy", text: L("いよいよ、自分の配達業者を立ち上げられるよ！", "You can now start your own carrier.") },
        {
          face: "point",
          text: L(`所持金 ${yen(n.openMoney)}・届けた件数 ${n.openDelivered} 件で開業できるよ。あとどれくらいかは、メニューの「経営」で見てね。`, `Open with ${yen(n.openMoney)} and ${n.openDelivered} deliveries. Business in the menu shows your progress.`),
          target: () => t.menu("経営"),
        },
        {
          face: "explain",
          // 初めの軽は整備工場で譲ってもらう（自転車・車を店で買う草案 S2。2026-12-04）
          text: L(`整備工場で、乗らなくなった軽自動車を譲ってもらえるよ！ 島の配達の補助金が出るから、${yen(n.usedKei)}で手に入るんだ。`, `A garage will hand down an old kei car! The island's delivery subsidy brings it to ${yen(n.usedKei)}.`),
          marks: [{ mark: "garage", label: L("整備工場・中古車", "Garage, used cars") }],
          target: t.minimap,
        },
        {
          face: "point",
          text: L("これまでの歩みと実績はマイページで見られるよ。次の段へ進む条件も、そこに出ているんだ。", "Your career path and achievements are in My Page, with the next step's conditions."),
          target: () => t.menu("マイページ"),
        },
      ],
    },
    {
      stage: 6,
      title: L("開業・アルバイトを雇う", "Opening, hiring part-timers"),
      pages: [
        { face: "happy", text: L("開業おめでとう！ これからは配達員を雇って、うちのアプリの注文を運んでもらえるよ。", "Congrats on opening! Now you can hire couriers to carry your app's orders.") },
        {
          face: "point",
          text: L("アルバイトの応募は毎日、メニューの「経営」→「配達員」に届くよ。速さと日給を見比べて「雇う」を押してね。", "Under Business > Couriers, part-time applicants from the app line up every day. Check speed and wage, then tap Hire."),
          target: () => t.menu("経営"),
        },
        {
          face: "explain",
          text: L("アルバイトには毎日、日給を払うんだ。「あふれ」（運びきれなかった注文）が出ていたら人手不足、注文より配達員が余っていたら雇いすぎだよ。", "Part-timers cost a daily wage. Overflow means you're short-handed; idle capacity means too many."),
        },
        {
          face: "point",
          text: L("応募の札の「雇うと利益」は、その人を雇ったら今日いくら得するかの見込み。プラスの人から雇おう。", "Each applicant's “Profit if hired” is today's estimate with them. Start with the positive ones."),
          target: () => t.menu("経営"),
        },
        {
          face: "explain",
          text: L(`自分のチームに入れられるのは ${DIRECT_MAX} 人まで。もっと増やしたくなったら、正社員にチームを任せるんだ。その時にまた教えるね。`, `Your own team holds up to ${DIRECT_MAX} people. To grow beyond that, full-time staff run teams of part-timers. I'll explain when you get there.`),
        },
      ],
    },
    {
      stage: 7,
      title: L("業態", "Business lines"),
      pages: [
        { face: "happy", text: L("島の中の運送と、遠くへ運ぶ長距離の便を始められるよ。", "Island freight and long-haul runs are open now.") },
        {
          face: "explain",
          text: L("地図の紫の四角（角が丸いもの）が工場や倉庫。お店の仕入れの荷物は、ここで受け取るんだ。", "Purple rounded squares on the map are factories and warehouses, where shop supplies are picked up."),
          marks: [{ mark: "plant", label: L("工場・倉庫", "Factory / warehouse") }],
          target: () => t.menu("地図"),
        },
        {
          face: "point",
          text: L("どちらも「経営」の「運輸」「便」のタブから始めてね。", "Start them from the Transport and Freight tabs on the Business screen."),
          target: () => t.menu("経営"),
        },
      ],
    },
    {
      stage: CAR_GUIDE,
      title: L("車の運転", "Driving"),
      pages: [
        { face: "happy", text: L("車は速いし、注文もたくさん積めるよ。ただ受け渡しの時は、車線に車を止めて、歩いて渡しに行くんだ。", "Cars are fast and carry more. But for each handoff you park in your lane and walk over.") },
        {
          face: "explain",
          text: L(`パトカーのいる区画とその前後で信号無視をすると、その場で反則金 ${yen(n.policeFine)} を取られるよ。`, `Run a red at a junction on a patrol car's block and you pay ${yen(n.policeFine)} on the spot.`),
          marks: [{ mark: "police", label: L("パトカー", "Patrol car") }],
        },
        {
          face: "point",
          text: L("小地図の赤い☆がパトカー。自動で走っている間はふだん信号で止まらないけど、パトカーが近いと赤で止まるよ。", "Red stars on the minimap are patrol cars. Autopilot usually ignores lights, but stops at reds while one is near."),
          marks: [{ mark: "police", label: L("パトカー", "Patrol car") }],
          target: t.minimap,
        },
        { face: "explain", text: L("運転していても、体力は少しずつ減るんだ。「休む」を押せば、自販機やご飯の店に寄れるよ。", "Driving still wears you out a little. Use Rest to stop for drinks or a meal.") },
      ],
    },
    {
      stage: STAFF_GUIDE,
      title: L("正社員・求人・面接", "Full-time staff, job ads, interviews"),
      pages: [
        { face: "happy", text: L(`人が増えてきたね！ 正社員を雇えば、アルバイトのチームを任せられるよ。そうすれば、自分のチームの ${DIRECT_MAX} 人より多く雇えるんだ。`, `Your crew is growing! Full-time staff each run a team of part-timers, so you can hire beyond your own team of ${DIRECT_MAX}.`) },
        {
          face: "explain",
          text: L("正社員は日給が高いぶん、自分でもよく運ぶよ。チームに入れられるアルバイトの人数が「受け持ち」、チームの配達件数を増やすのが「段取り」、チームが配達して回る場所を決めるのが「土地読み」だよ。", "Full-timers cost more but deliver well. Team size is how many part-timers they can take, planning raises the team's output, and area sense decides where the team works."),
        },
        {
          face: "point",
          text: L(`島に ${JOB_OFFICES} か所ある職業安定所で求人を出すと、応募が増えるよ。アルバイトは速い人が、正社員は能力の高めの人が来やすくなるんだ。求人は ${AD.days} 日でアルバイト ${yen(AD.partPrice)}、正社員 ${yen(AD.fullPrice)}。`, `Post an ad at one of the island's ${JOB_OFFICES} job centers for more applicants: faster part-timers, more capable full-timers. ${AD.days} days for ${yen(AD.partPrice)} (part-time) or ${yen(AD.fullPrice)} (full-time).`),
          marks: [{ mark: "jobs", label: L("職業安定所", "Job center") }],
          target: t.minimap,
        },
        {
          face: "point",
          text: L("正社員の応募は「経営」→「配達員」の「正社員の応募」に届くよ。履歴書を読んで、気になる人は「面接に呼ぶ」。面接できる場所は、地図に緑の「面」で出るんだ。", "Full-time applicants appear under Business > Couriers > Full-time. Read the résumé and tap Call to interview. Places to interview show as a green “I” on the map."),
          target: () => t.menu("経営"),
        },
        {
          face: "explain",
          text: L("面接は、自分の営業所か事務所の近くで止まればできるよ。本当の力は採用するまで分からないから、履歴書はよく読んでね。ちょっと盛って書く人もいるんだ。", "Interviews happen when you stop near your depot or office. True ability shows only after hiring, so read carefully. Some people exaggerate."),
          marks: [{ mark: "depot", label: L("自分の営業所", "Your depot") }],
        },
      ],
    },
  ];
}

/** 印の見本の SVG（22×22） */
function markSvg(m: GuideMark): string {
  const s = (body: string) => `<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true">${body}</svg>`;
  switch (m) {
    case "errand":
      return s(`<path d="M11 2 L17 11 L11 20 L5 11 Z" fill="#ff8a1f" stroke="#3a1a00" stroke-width="1.4"/>`);
    case "flag":
      return s(`<path d="M6 20 V3" stroke="#4a3a2a" stroke-width="1.8"/><path d="M6.8 3.5 H17 L14.5 7.5 L17 11.5 H6.8 Z" fill="#ff8a1f"/>`);
    case "vending":
      return s(`<circle cx="11" cy="11" r="3.4" fill="#4cc3ff"/>`);
    case "food":
      return s(`<circle cx="11" cy="11" r="6" fill="#e2771e" stroke="#fff" stroke-width="2"/>`);
    case "bike":
      return s(`<circle cx="11" cy="11" r="6" fill="#2a9d5a" stroke="#fff" stroke-width="2"/>`);
    case "car":
      return s(`<circle cx="11" cy="11" r="6" fill="#5c6670" stroke="#fff" stroke-width="2"/>`);
    case "garage":
      return s(`<circle cx="11" cy="11" r="6" fill="#8a4fc2" stroke="#fff" stroke-width="2"/>`);
    case "jobs":
      return s(`<circle cx="11" cy="11" r="7" fill="#d63a7a" stroke="#fff" stroke-width="2"/><text x="11" y="14.6" font-size="9" font-weight="700" text-anchor="middle" fill="#fff">職</text>`);
    case "depot":
      return s(`<rect x="3" y="3" width="16" height="16" rx="3" fill="#3f7fd6" stroke="#fff" stroke-width="2"/><path d="M7 15 V9 L11 6.5 L15 9 V15 Z" fill="#fff"/>`);
    case "locked":
      return s(`<rect x="1" y="1" width="20" height="20" rx="3" fill="#8fae7a"/><path d="M1 1 H21 V21 H9 L1 13 Z" fill="#1d2420" opacity="0.72"/>`);
    case "turf":
      return s(`<rect x="1" y="1" width="9.5" height="9.5" fill="#d9534f"/><rect x="11.5" y="1" width="9.5" height="9.5" fill="#3f7fd6"/><rect x="1" y="11.5" width="9.5" height="9.5" fill="#3f7fd6"/><rect x="11.5" y="11.5" width="9.5" height="9.5" fill="#e0a526"/>`);
    case "courier":
      return s(`<circle cx="9" cy="5" r="2.6" fill="#2b3442"/><path d="M6 9 H12 V16 H6 Z" fill="#2b3442"/><rect x="11" y="6.5" width="8" height="8" rx="1.2" fill="#3f7fd6" stroke="#18304f" stroke-width="1"/><circle cx="6" cy="18.5" r="2.6" fill="none" stroke="#2b3442" stroke-width="1.4"/><circle cx="16" cy="18.5" r="2.6" fill="none" stroke="#2b3442" stroke-width="1.4"/>`);
    case "plant":
      return s(`<rect x="2.5" y="4" width="17" height="14" rx="4" fill="#7b5bd6" stroke="#fff" stroke-width="1.4"/><path d="M6 14 V10 L9 8 V10 L12 8 V10 L15 8 V14 Z" fill="#fff"/>`);
    case "police":
      return s(`<path d="M11 1.5 L13.4 7.9 L20.2 8.2 L14.9 12.4 L16.7 19 L11 15.2 L5.3 19 L7.1 12.4 L1.8 8.2 L8.6 7.9 Z" fill="#ff2a2a" stroke="#fff" stroke-width="1.3"/>`);
    case "news":
      return s(`<rect x="1.5" y="5" width="19" height="12" rx="3" fill="#1f2a24"/><path d="M5 11 H17" stroke="#ffd84a" stroke-width="2.4" stroke-linecap="round"/>`);
  }
}

export class StageGuide {
  private root: HTMLElement | null = null;
  private ring: HTMLElement | null = null;
  private defs: StageGuideDef[] = [];
  private cur = 0;
  private page = 0;
  private onClose: (() => void) | null = null;

  constructor(private readonly parent: HTMLElement) {}

  get isOpen() {
    return this.root !== null;
  }

  /** 出す。defs の start 番目の段から。複数の段を渡すと、上に段を選ぶ札を並べる（メニューの「遊び方」） */
  show(defs: StageGuideDef[], start = 0, onClose?: () => void) {
    this.hide();
    if (!defs.length) return;
    this.defs = defs;
    this.cur = Math.max(0, Math.min(defs.length - 1, start));
    this.page = 0;
    this.onClose = onClose ?? null;
    const root = document.createElement("div");
    root.className = "stage-guide";
    root.setAttribute("role", "dialog");
    this.root = root;
    const ring = document.createElement("div");
    ring.className = "coach-ring hidden";
    this.ring = ring;
    this.parent.append(ring, root);
    this.render();
  }

  hide() {
    const was = this.root !== null;
    this.root?.remove();
    this.ring?.remove();
    this.root = null;
    this.ring = null;
    if (was) {
      const f = this.onClose;
      this.onClose = null;
      f?.();
    }
  }

  /** 毎フレーム: 光らせる所に輪を合わせる */
  tick() {
    const ring = this.ring;
    if (!ring || !this.root) return;
    const el = this.defs[this.cur]?.pages[this.page]?.target?.() ?? null;
    const r = el && !el.closest(".hidden") ? el.getBoundingClientRect() : null;
    const show = !!r && r.width > 0 && r.height > 0;
    ring.classList.toggle("hidden", !show);
    if (!show) return;
    const pad = 4;
    Object.assign(ring.style, { left: `${r!.left - pad}px`, top: `${r!.top - pad}px`, width: `${r!.width + pad * 2}px`, height: `${r!.height + pad * 2}px` });
  }

  private render() {
    const root = this.root!;
    root.textContent = "";
    const def = this.defs[this.cur];
    const pg = def.pages[this.page];
    // 段を選ぶ札（遊び方から開いた時）
    if (this.defs.length > 1) {
      const tabs = document.createElement("div");
      tabs.className = "stage-guide-tabs";
      this.defs.forEach((d, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `btn stage-guide-tab${i === this.cur ? " on" : ""}`;
        b.textContent = d.title;
        b.addEventListener("click", () => {
          this.cur = i;
          this.page = 0;
          this.render();
        });
        tabs.append(b);
      });
      root.append(tabs);
    } else {
      const head = document.createElement("div");
      head.className = "stage-guide-title";
      head.textContent = L(`新しくできること: ${def.title}`, `Now open: ${def.title}`);
      root.append(head);
    }
    const body = document.createElement("div");
    body.className = "stage-guide-body";
    const face = document.createElement("span");
    face.className = "coach-face";
    face.dataset.face = pg.face;
    face.append(guideFaceImg(pg.face));
    const col = document.createElement("div");
    col.className = "stage-guide-col";
    const text = document.createElement("div");
    text.className = "coach-text";
    text.textContent = pg.text;
    col.append(text);
    if (pg.marks?.length) {
      const marks = document.createElement("div");
      marks.className = "stage-guide-marks";
      for (const m of pg.marks) {
        const item = document.createElement("span");
        item.className = "stage-guide-mark";
        item.dataset.mark = m.mark;
        item.innerHTML = markSvg(m.mark);
        const label = document.createElement("span");
        label.textContent = m.label;
        item.append(label);
        marks.append(item);
      }
      col.append(marks);
    }
    body.append(face, col);
    root.append(body);
    const foot = document.createElement("div");
    foot.className = "stage-guide-foot";
    const count = document.createElement("span");
    count.className = "stage-guide-count";
    count.textContent = `${this.page + 1} / ${def.pages.length}`;
    foot.append(count);
    if (this.page > 0) {
      const back = document.createElement("button");
      back.type = "button";
      back.className = "btn stage-guide-back";
      back.textContent = L("戻る", "Back");
      back.addEventListener("click", () => {
        this.page--;
        this.render();
      });
      foot.append(back);
    }
    const last = this.page >= def.pages.length - 1;
    const next = document.createElement("button");
    next.type = "button";
    next.className = "btn coach-ok stage-guide-next";
    next.textContent = last ? L("分かった", "Got it") : L("次へ", "Next");
    next.addEventListener("click", () => {
      if (last) this.hide();
      else {
        this.page++;
        this.render();
      }
    });
    foot.append(next);
    root.append(foot);
    this.tick();
  }
}
