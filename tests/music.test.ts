import { describe, expect, it } from "vitest";
import { musicTrack, TRACKS, weatherTone, type MusicState, type TrackId } from "../src/audio/music.ts";

const st = (scene: MusicState["scene"], big = false): MusicState => ({ scene, urgent: false, night: false, dim: false, big });

describe("BGM の曲の選び方（App Store の草案 7.10）", () => {
  it("自転車の配達: 待つ → 町、受け取りへ・届け先へ → 急ぎ", () => {
    expect(musicTrack(st("wait"), "machi")).toBe("machi");
    expect(musicTrack(st("pickup"), "machi")).toBe("isogi");
    expect(musicTrack(st("carry"), "isogi")).toBe("isogi");
    expect(musicTrack(st("wait"), "isogi")).toBe("machi");
  });
  it("車・中堅以上: 配達の場面はどれも大通り", () => {
    for (const s of ["wait", "pickup", "carry"] as const) expect(musicTrack(st(s, true), "machi")).toBe("oodoori");
  });
  it("ホーム・サイクリングは町（big は効かない）", () => {
    expect(musicTrack(st("home", true), "oodoori")).toBe("machi");
    expect(musicTrack(st("cycling", true), "isogi")).toBe("machi");
  });
  it("quiet は今の曲のまま", () => {
    for (const t of ["machi", "isogi", "oodoori"] as TrackId[]) expect(musicTrack(st("quiet"), t)).toBe(t);
  });
});

describe("曲の譜面", () => {
  for (const [id, d] of Object.entries(TRACKS)) {
    it(`${id}: 小節の数がそろい、位置は 16 分の中`, () => {
      expect(d.melody.length).toBe(d.chords.length);
      for (const row of d.melody) {
        expect(row.length).toBe(8);
        expect(row[0]).not.toBe(-2);
      }
      for (const steps of [d.bass.steps, d.bass.up, d.hat.steps, d.kick.steps, d.kick.odd, d.snare.steps, d.snare.fill, d.stab.steps]) for (const s of steps) expect(s >= 0 && s < 16).toBe(true);
      for (const s of d.bass.up) expect(d.bass.steps).toContain(s);
      for (const m of Object.values(d.mix)) for (const v of Object.values(m)) expect(v >= 0 && v <= 1).toBe(true);
    });
  }
  it("届け先へは受け取りへより層が多い・大きい（急ぎ・大通り）", () => {
    for (const id of ["isogi", "oodoori"] as const) {
      const sum = (m: Record<string, number | undefined>) => Object.values(m).reduce<number>((a, b) => a + (b ?? 0), 0);
      const mx = TRACKS[id].mix;
      expect(Object.keys(mx.carry).length).toBeGreaterThan(Object.keys(mx.pickup).length);
      expect(sum(mx.carry)).toBeGreaterThan(sum(mx.pickup));
    }
  });
  it("急ぎは町より速い", () => {
    expect(TRACKS.isogi.bpm).toBeGreaterThan(TRACKS.machi.bpm);
  });
});

describe("雨・雪の音色", () => {
  const base = { night: false, dim: false };
  it("晴れは今までどおり", () => {
    expect(weatherTone(base)).toEqual({ cut: 7000, pad: 1, hat: 1, kick: 1, softLead: false });
    expect(weatherTone({ night: true, dim: false }).cut).toBe(1900);
  });
  it("雨は高い音を少し削り刻みを弱める。雪はもっとこもらせ、拍も弱め、旋律を丸く", () => {
    const r = weatherTone({ ...base, dim: true, rain: 1 });
    const sn = weatherTone({ ...base, dim: true, snow: 1 });
    expect(r.cut).toBe(2600);
    expect(sn.cut).toBe(1600);
    expect(r.hat).toBeLessThan(1);
    expect(sn.hat).toBeLessThan(r.hat);
    expect(sn.kick).toBeLessThan(1);
    expect(r.kick).toBe(1);
    expect(sn.pad).toBeGreaterThan(r.pad);
    expect(sn.softLead).toBe(true);
    expect(r.softLead).toBe(false);
  });
  it("降る量に合わせて少しずつ変わる。夜の削りより弱めない", () => {
    expect(weatherTone({ ...base, dim: true, rain: 0.3 }).cut).toBe(2900);
    expect(weatherTone({ ...base, dim: true, rain: 0.8 }).cut).toBe(2600);
    expect(weatherTone({ ...base, dim: true, snow: 0.7 }).cut).toBe(1600);
    expect(weatherTone({ night: true, dim: true, rain: 0.8 }).cut).toBe(1900);
    expect(weatherTone({ night: true, dim: true, snow: 0.8 }).cut).toBe(1600);
  });
});
