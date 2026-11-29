// 島でほかの人と走る: 影の記録（草案 3 章）。詰めて戻す、検査で弾く、溜める、再生する。
import { describe, expect, it } from "vitest";
import { decodeTrack, encodeTrack, packSeg, type RiderTrack, TRACK_STEP, TrackRecorder, trackEnd, trackPoseAt, unpackSeg } from "../src/shared/rider-track.ts";
import { DEFAULT_OUTFIT } from "../src/shared/outfit.ts";

const T0 = 1_800_000_000_000;

/** x 方向へ v m/s で n 点 */
function straight(n: number, v: number, x0 = 100, z = -200) {
  return Array.from({ length: n }, (_, i) => ({ x: x0 + v * TRACK_STEP * i, y: 12.3, z, v }));
}

function track(over: Partial<RiderTrack> = {}): RiderTrack {
  return { v: 1, world: "island", gen: 7, mode: "cycling", vehicle: "bike", outfit: DEFAULT_OUTFIT, company: null, start: T0, segs: [{ t: 0, points: straight(20, 8) }], ...over };
}

describe("影の記録", () => {
  it("詰めて戻すと 10cm 刻みで同じ", () => {
    const pts = [
      { x: -1234.56, y: 45.67, z: 2345.6, v: 7.3 },
      { x: -1230.1, y: 45.2, z: 2349.95, v: 8 },
      { x: -1226, y: 44.9, z: 2353.1, v: 9.9 },
    ];
    const back = unpackSeg(packSeg(pts))!;
    expect(back).toHaveLength(3);
    back.forEach((p, i) => {
      for (const k of ["x", "y", "z"] as const) expect(Math.abs(p[k] - pts[i][k])).toBeLessThanOrEqual(0.051);
      expect(Math.abs(p.v - pts[i].v)).toBeLessThanOrEqual(0.11);
    });
  });

  it("送る形を通して読み戻せる", () => {
    const t = track({ mode: "delivery", company: { name: "はまなす便", color: "#3c78d8" } });
    const back = decodeTrack(JSON.parse(JSON.stringify(encodeTrack(t))))!;
    expect(back.company).toEqual({ name: "はまなす便", color: "#3c78d8" });
    expect(back.segs[0].points).toHaveLength(20);
    expect(trackEnd(back)).toBe(T0 + 19 * TRACK_STEP * 1000);
  });

  it("決まった候補に無い業者の名前・速すぎる・島の外・形の違う物は弾く", () => {
    const why: string[] = [];
    const bad = (t: RiderTrack | Record<string, unknown>) => decodeTrack(JSON.parse(JSON.stringify("segs" in t && Array.isArray(t.segs) && t.segs[0] && "points" in t.segs[0] ? encodeTrack(t as RiderTrack) : t)), (w) => why.push(w));
    expect(bad(track({ company: { name: "好きな名前", color: "#3c78d8" } }))).toBeNull();
    expect(bad(track({ company: { name: "はまなす便", color: "#123456" } }))).toBeNull();
    // 自転車で 40m/s
    expect(bad(track({ segs: [{ t: 0, points: straight(10, 40) }] }))).toBeNull();
    // 点の間で大きく飛ぶ（速さの欄は小さくても）
    const jump = straight(10, 5);
    jump[5] = { ...jump[5], x: jump[5].x + 200 };
    expect(bad(track({ segs: [{ t: 0, points: jump }] }))).toBeNull();
    expect(bad(track({ segs: [{ t: 0, points: straight(5, 5, 7000) }] }))).toBeNull();
    expect(bad({ v: 1, world: "hokkaido" })).toBeNull();
    expect(why).toEqual(["company", "company", "speed", "speed", "out of island", "world"]);
    // 車は 33m/s まで
    expect(decodeTrack(encodeTrack(track({ vehicle: "car", segs: [{ t: 0, points: straight(10, 30) }] })))).not.toBeNull();
  });

  it("溜める: 間が空く・大きく飛ぶと区間を切る。1 点だけの区間は除く", () => {
    const r = new TrackRecorder();
    for (let i = 0; i < 10; i++) r.push(T0 + i * 500, { x: i * 4, y: 0, z: 0, v: 8 });
    // 一時停止で 5 秒空く
    for (let i = 0; i < 4; i++) r.push(T0 + 10_000 + i * 500, { x: 40 + i * 4, y: 0, z: 0, v: 8 });
    // ワープ
    r.push(T0 + 12_000, { x: 2000, y: 0, z: 0, v: 0 });
    const got = r.take()!;
    expect(got.start).toBe(T0);
    expect(got.segs.map((s) => [s.t, s.points.length])).toEqual([
      [0, 10],
      [10, 4],
    ]);
    expect(r.take()).toBeNull();
  });

  it("再生: 点の間を補間し、区間の外は無い", () => {
    const t = track({ segs: [{ t: 2, points: straight(5, 10) }] });
    expect(trackPoseAt(t, T0 + 1000)).toBeNull();
    const p = trackPoseAt(t, T0 + 2250)!;
    expect(p.x).toBeCloseTo(102.5, 5);
    expect(p.dx).toBeCloseTo(1, 5);
    expect(trackPoseAt(t, T0 + 2000 + 4 * TRACK_STEP * 1000)).not.toBeNull();
    expect(trackPoseAt(t, T0 + 2000 + 4 * TRACK_STEP * 1000 + 100)).toBeNull();
  });
});
