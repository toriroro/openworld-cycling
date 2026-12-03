import { describe, expect, it } from "vitest";
import { ClockSync, checkLook, decodeMotion, encodeMotion, type Motion, needSend, newBucket, parseClientMsg, type PathPoint, predict, takeToken, thinPath, TOGETHER, type ServerMsg } from "../src/shared/together.ts";
import { DEFAULT_OUTFIT } from "../src/shared/outfit.ts";
import { RoomCore, type Seat, type Sock } from "../worker/together-room.ts";

const line = (n: number, step = 5, x0 = 0): PathPoint[] => Array.from({ length: n }, (_, i) => ({ x: x0 + i * step, y: 10, z: 0 }));
const look = { outfit: DEFAULT_OUTFIT, vehicle: "bike" as const, mode: "delivery" as const, company: null };

describe("動きの予測", () => {
  it("線の上を速さ × 経った秒だけ進む", () => {
    const m: Motion = { at: 1000, v: 10, path: line(20) };
    const p = predict(m, 3000);
    expect(p.x).toBeCloseTo(20);
    expect(p.dx).toBeCloseTo(1);
    expect(p.end).toBe(false);
  });
  it("線の終わりで止まる", () => {
    const p = predict({ at: 0, v: 10, path: line(3) }, 60_000);
    expect(p.x).toBeCloseTo(10);
    expect(p.end).toBe(true);
    expect(p.v).toBe(0);
  });
  it("詰めて戻すと 10cm 刻みで同じ", () => {
    const m: Motion = { at: 123456, v: 8.34, path: [{ x: 100.04, y: 3.2, z: -50.06 }, { x: 104.9, y: 3.3, z: -48.1 }] };
    const back = decodeMotion(encodeMotion(m));
    expect(back.v).toBeCloseTo(8.3);
    expect(back.path[1].x).toBeCloseTo(104.9);
    expect(back.path[1].z).toBeCloseTo(-48.1);
  });
  it("間引くと最初と最後が残る", () => {
    const fine = line(41, 0.5);
    const t = thinPath(fine, 5);
    expect(t[0]).toEqual(fine[0]);
    expect(t[t.length - 1]).toEqual(fine[40]);
    expect(t.length).toBeLessThan(8);
  });
});

describe("送り直すか", () => {
  const m: Motion = { at: 0, v: 10, path: line(25) };
  it("予測どおりに走っている間は送らない", () => {
    expect(needSend(m, 0, 2000, 20, 0, 10, line(20, 5, 20))).toBeNull();
  });
  it("8 秒で送る", () => {
    expect(needSend(m, 0, 8000, 80, 0, 10, line(20, 5, 80))).toBe("beat");
  });
  it("止まった・遅れた", () => {
    expect(needSend(m, 0, 2000, 17, 0, 9, line(20, 5, 17))).toBe("drift");
    expect(needSend(m, 0, 600, 6, 0, 6, line(20, 5, 6))).toBe("speed");
  });
  it("曲がる方を変えた", () => {
    const turn: PathPoint[] = [{ x: 20, y: 10, z: 0 }, { x: 25, y: 10, z: 0 }, { x: 25, y: 10, z: 40 }];
    expect(needSend(m, 0, 2000, 20, 0, 10, turn)).toBe("path");
  });
  it("0.25 秒より短い間は送らない", () => {
    expect(needSend(m, 0, 100, 50, 0, 0, line(2))).toBeNull();
  });
});

describe("時刻合わせ", () => {
  it("往復の短い時の差を使う", () => {
    const c = new ClockSync();
    c.add(0, 400, 10_300); // 往復 400ms
    c.add(1000, 1060, 11_030); // 往復 60ms → 差 10_000
    expect(c.offset).toBeCloseTo(10_000);
    c.add(2000, 2500, 12_900); // 長い往復は使わない
    expect(c.offset).toBeCloseTo(10_000);
  });
});

describe("受ける通信の形", () => {
  it("見た目: 自由な名前は受けない", () => {
    expect(checkLook(look)).not.toBeNull();
    expect(checkLook({ ...look, company: { name: "好きな名前", color: "#ff0000" } })).toBeNull();
  });
  it("動き: 速すぎる・時刻のずれ・点が遠いのは捨てる", () => {
    const ok = encodeMotion({ at: 5000, v: 10, path: line(5) });
    expect(parseClientMsg(JSON.stringify({ t: "go", m: ok }), "bike", 5000)).not.toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: "go", m: { ...ok, v: 40 } }), "bike", 5000)).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: "go", m: ok }), "bike", 5000 + TOGETHER.skewMs + 1)).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: "go", m: { ...ok, p: [0, 0, 0, 900, 0, 0] } }), "bike", 5000)).toBeNull();
    expect(parseClientMsg("{", "bike", 0)).toBeNull();
  });
  it("受ける数を抑える", () => {
    const b = newBucket(0);
    let n = 0;
    for (let i = 0; i < 100; i++) if (takeToken(b, 0)) n++;
    expect(n).toBe(TOGETHER.rateBurst);
    expect(takeToken(b, 1000)).toBe(true);
  });
});

class FakeSock implements Sock {
  got: ServerMsg[] = [];
  closedWith: string | null = null;
  private s: Seat | null = null;
  send(t: string) {
    this.got.push(JSON.parse(t));
  }
  close(_c: number, r: string) {
    this.closedWith = r;
  }
  seat() {
    return this.s ? structuredClone(this.s) : null;
  }
  setSeat(s: Seat) {
    this.s = structuredClone(s);
  }
}

describe("部屋", () => {
  const setup = () => {
    const socks: FakeSock[] = [];
    const room = new RoomCore(() => socks.filter((s) => !s.closedWith));
    const join = (uid: number, now = 0) => {
      const s = new FakeSock();
      socks.push(s);
      room.open(s, uid, 100 + uid, now);
      room.message(s, JSON.stringify({ t: "hello", v: 1, look }), now);
      return s;
    };
    return { room, join };
  };

  it("入ると今いる人が届き、ほかの人に知らせる", () => {
    const { join } = setup();
    const a = join(1);
    const b = join(2);
    expect(b.got[0]).toMatchObject({ t: "welcome", peers: [{ reg: 101 }] });
    expect(a.got.at(-1)).toMatchObject({ t: "join", peer: { reg: 102 } });
  });

  it("動きを配る。自分には返さない", () => {
    const { room, join } = setup();
    const a = join(1);
    const b = join(2);
    const m = encodeMotion({ at: 1000, v: 5, path: line(5) });
    room.message(a, JSON.stringify({ t: "go", m }), 1000);
    expect(b.got.at(-1)).toMatchObject({ t: "go", m });
    expect(a.got.some((x) => x.t === "go")).toBe(false);
    // 後から入った人には最後の動きが届く
    const c = join(3, 1500);
    expect(c.got[0]).toMatchObject({ t: "welcome" });
    expect((c.got[0] as Extract<ServerMsg, { t: "welcome" }>).peers.find((p) => p.reg === 101)?.m).toEqual(m);
  });

  it("古い版は切る。同じ人の 2 つ目の接続で前を切る", () => {
    const { room, join } = setup();
    const a = join(1);
    const s = new FakeSock();
    room.open(s, 9, 9, 0);
    room.message(s, JSON.stringify({ t: "hello", v: 99, look }), 0);
    expect(s.closedWith).toBe("old");
    join(1);
    expect(a.closedWith).toBe("elsewhere");
  });

  it("出たら知らせる", () => {
    const { room, join } = setup();
    const a = join(1);
    const b = join(2);
    room.closed(a);
    expect(b.got.at(-1)).toEqual({ t: "leave", id: a.seat()!.id });
  });
});
