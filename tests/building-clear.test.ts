// 建物を道から空ける（町の見た目の草案 4 章）: 走る道は歩道の分（RIDE_CLEAR）、走らない道は 0.5m。入っている側の辺を下げ、縮めきれなければ置かない。
import { describe, expect, it } from "vitest";
import { clearOfRoads, RIDE_CLEAR, SegIndex, type Seg } from "../scripts/hokkaido/buildings.ts";

// 東西に走る道（z = 0、半幅 5m）
const ride: Seg = { ax: -200, az: 0, bx: 200, bz: 0, hw: 5, ride: true };
const street: Seg = { ax: -200, az: 0, bx: 200, bz: 0, hw: 2, ride: false };

describe("建物を道から空ける", () => {
  it("走る道の歩道の幅に入った建物は、道の側の辺だけを下げる", () => {
    // 奥行き 12m（z 6〜18）。道の端（z 5）から 1m しか空いていない
    const r = clearOfRoads(new SegIndex([ride]), { cx: 0, cz: 12, w: 10, d: 12, angle: 0 })!;
    expect(r).not.toBeNull();
    const front = r.cz - r.d / 2;
    expect(front).toBeGreaterThanOrEqual(5 + RIDE_CLEAR - 1e-6);
    // 裏（z 18）は動かない。幅も変わらない
    expect(r.cz + r.d / 2).toBeCloseTo(18, 5);
    expect(r.w).toBeCloseTo(10, 5);
  });

  it("空いている建物はそのまま", () => {
    const r = clearOfRoads(new SegIndex([ride]), { cx: 0, cz: 20, w: 10, d: 12, angle: 0 })!;
    expect(r.cut).toBe(0);
    expect(r.cz).toBe(20);
  });

  it("走らない道は 0.5m だけ空ける", () => {
    const r = clearOfRoads(new SegIndex([street]), { cx: 0, cz: 7, w: 10, d: 8, angle: 0 })!;
    expect(r.cz - r.d / 2).toBeGreaterThanOrEqual(2.5 - 1e-6);
    expect(r.cz - r.d / 2).toBeLessThan(3.2);
  });

  it("斜めに置かれた建物も、道に近い角の側から下げる", () => {
    const r = clearOfRoads(new SegIndex([ride]), { cx: 0, cz: 14, w: 12, d: 12, angle: Math.PI / 8 })!;
    expect(r).not.toBeNull();
    // 縮めた後の 4 隅がどれも空ける幅の外
    const ca = Math.cos(Math.PI / 8), sa = Math.sin(Math.PI / 8);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const z = r.cz + (u * r.w) / 2 * sa + (v * r.d) / 2 * ca;
      expect(z).toBeGreaterThanOrEqual(5 + RIDE_CLEAR - 0.6);
    }
  });

  it("交差点の角の隅切りの縁からも歩道の分を空け、建物の向きを決める道には使わない", () => {
    // 角の縁（斜めの短い線）。建物の角がそこから 1m
    const corner: Seg = { ax: 0, az: 10, bx: 10, bz: 0, hw: 0, ride: true, corner: true };
    const idx = new SegIndex([corner]);
    const r = clearOfRoads(idx, { cx: 10, cz: 10, w: 8, d: 8, angle: 0 })!;
    expect(r).not.toBeNull();
    // 縁に一番近い角（左下）が、縁から RIDE_CLEAR 以上
    const x = r.cx - r.w / 2, z = r.cz - r.d / 2;
    expect((x + z - 10) / Math.SQRT2).toBeGreaterThanOrEqual(RIDE_CLEAR - 0.3);
    expect(idx.nearest(5, 5, 40)).toBeNull();
  });

  it("道をまたぐ・縮めきれない建物は置かない", () => {
    expect(clearOfRoads(new SegIndex([ride]), { cx: 0, cz: 0, w: 10, d: 30, angle: 0 })).toBeNull();
    // 奥行き 5m（z 6〜11）: 空けると 2.7m で、下限 3m を下回る
    expect(clearOfRoads(new SegIndex([ride]), { cx: 0, cz: 8.5, w: 10, d: 5, angle: 0 })).toBeNull();
  });
});
