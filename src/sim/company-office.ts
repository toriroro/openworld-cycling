// 経営している会社の事務所を、規模に合わせて町の建物へ移す（町並みの草案 5 章）。決め方は shared/company-office.ts。
// 経済の場が進んだ時・世界の日が替わった時・建物の頁が読めた時だけ決め直す。決めた事務所は Company.office に入れ、経済の保存と一緒に残る。

import { type CompanyOffice, settleOffice } from "../shared/company-office.ts";
import { salesOrder } from "../shared/news.ts";
import type { HokkaidoBuildings } from "../shared/world/hokkaido.ts";
import type { OfficeLook } from "../render/company-office.ts";
import type { Market } from "./market.ts";

export type OfficeView = OfficeLook & { office: CompanyOffice };

export class OfficeKeeper {
  private key = "";
  private out: OfficeView | null = null;

  /** 今の事務所と看板の中身（経営していなければ null） */
  update(m: Market | null, data: HokkaidoBuildings | null, today: number): OfficeView | null {
    const own = m?.own() ?? null;
    if (!m || !own || !data) {
      this.key = "";
      return (this.out = null);
    }
    const key = `${m.version}|${today}|${own.id}|${own.staff}|${own.depots[0] ?? ""}|${data.count}|${own.name}|${own.color}`;
    if (key === this.key) return this.out;
    this.key = key;
    // 島一番: 売上 1 週の順位が 1 位
    const order = salesOrder(m.now);
    const top = order.length > 0 && m.now.entities[order[0]].id === own.id;
    const i = m.arena.index.get(own.depots[0] ?? "");
    const hq = i === undefined ? null : m.arena.chomes[i];
    const next = hq ? settleOffice(own.office ?? null, own.staff, top, today, hq, data.data, data.lots) : (own.office ?? null);
    if (next) own.office = next;
    this.out = next ? { stage: next.stage, name: own.name, color: own.color, office: next } : null;
    return this.out;
  }
}
