// 島でほかの人と走る: 影の記録を送る・読む・再生の時刻を決める（島でほかの人と走る草案 3 章）。
// - 走っている間（島・眺めていない）、0.5 秒ごとに位置を溜め、3 分ごとにまとめて送る。送るのはログインしている人だけ（R4）
// - ほかの人を表示する時だけ、1 分ごとに読む（ゲストも読める）
// - 再生: 今から 4 分半前の位置を見せる（送る 3 分・読む 1 分の遅れより長く取ると、続けて送っている人は途切れずに走る）。
//   その時刻の記録が無い人（しばらく前に走った人）は、最後の記録を繰り返して見せる

import { api } from "./api.ts";
import { authToken } from "./account.ts";
import { platform } from "../platform/index.ts";
import { decodeTrack, encodeTrack, type RiderTrack, TRACK_STEP, TrackRecorder, trackEnd, trackPoseAt, type TrackPose } from "../shared/rider-track.ts";

/** 送る間隔 (ms)【初期値】 */
const PUT_MS = 180_000;
/** 読む間隔 (ms)【初期値】 */
const GET_MS = 60_000;
/** 再生の遅れ (ms)【初期値】 */
export const GHOST_LAG_MS = 270_000;
/** 1 人あたり持っておく記録の数 */
const KEEP = 3;
const RID_KEY = "rider-rid";

export type TrackHead = Pick<RiderTrack, "mode" | "vehicle" | "outfit" | "company">;

export interface Ghost {
  rid: string;
  track: RiderTrack;
  pose: TrackPose;
  /** 見せている位置が何分前か */
  agoMin: number;
}

export class RiderLink {
  private rec = new TrackRecorder();
  private nextSample = 0;
  private lastPut = 0;
  private lastGet = -Infinity;
  private putting = false;
  private getting = false;
  private head: TrackHead | null = null;
  private myRid: string | null = null;
  /** rid → 記録（始めの時刻の順） */
  private tracks = new Map<string, RiderTrack[]>();
  /** 再生の遅れ (ms)。確かめの時だけ短くする */
  lag = GHOST_LAG_MS;
  /** 確かめ用: 送った・読んだ数と最後の失敗 */
  readonly stats = { put: 0, got: 0, riders: 0, error: "" };

  constructor(
    private gen: number,
    /** ほかの人を表示するか（設定） */
    public show = true,
  ) {
    void platform.storage.load(RID_KEY).then((v) => {
      if (v && !this.myRid) this.myRid = v;
    });
  }

  /**
   * 毎フレーム。riding は島で走っている（一時停止・ホーム・眺めるの間は false）。
   * head は送る記録の頭（装い・業者など）
   */
  tick(now: number, pose: { x: number; y: number; z: number } | null, speed: number, riding: boolean, head: TrackHead) {
    this.head = head;
    if (riding && pose && now >= this.nextSample) {
      this.nextSample = now + TRACK_STEP * 1000;
      this.rec.push(now, { x: pose.x, y: pose.y, z: pose.z, v: Math.max(0, speed) });
    }
    if (!riding) this.nextSample = 0;
    if (this.rec.size && this.rec.age(now) >= PUT_MS && !this.putting) void this.flush(now);
    if (this.show && riding && now - this.lastGet >= GET_MS && !this.getting) void this.fetch(now);
  }

  /** 溜めた分を送る（ログインしていなければ捨てる） */
  async flush(now = Date.now()) {
    const got = this.rec.take();
    const token = authToken();
    if (!got || !token || !this.head || now - this.lastPut < 100_000) return;
    this.putting = true;
    try {
      const wire = encodeTrack({ v: 1, world: "island", gen: this.gen, ...this.head, start: got.start, segs: got.segs });
      const r = await api.putTrack(token, wire);
      this.lastPut = now;
      this.stats.put++;
      if (r.rid !== this.myRid) {
        this.myRid = r.rid;
        void platform.storage.save(RID_KEY, r.rid);
      }
      this.tracks.delete(r.rid);
    } catch (e) {
      this.stats.error = String((e as Error).message ?? e);
    } finally {
      this.putting = false;
    }
  }

  async fetch(now = Date.now()) {
    this.lastGet = now;
    this.getting = true;
    try {
      const r = await api.getRiders(this.gen);
      this.stats.got++;
      for (const x of r.riders) {
        if (x.rid === this.myRid) continue;
        const t = decodeTrack(x.track);
        if (!t || t.gen !== this.gen) continue;
        const list = this.tracks.get(x.rid) ?? [];
        if (!list.some((o) => o.start === t.start)) {
          list.push(t);
          list.sort((a, b) => a.start - b.start);
          while (list.length > KEEP) list.shift();
          this.tracks.set(x.rid, list);
        }
      }
      this.stats.riders = this.tracks.size;
    } catch (e) {
      this.stats.error = String((e as Error).message ?? e);
    } finally {
      this.getting = false;
    }
  }

  /** 今見せる影（位置が決まる人だけ） */
  ghosts(now: number): Ghost[] {
    if (!this.show) return [];
    // 端末どうしの時計のずれは測らない（応答は拠点で 30 秒持つので、サーバーの時刻ではずれを測れない。4 分半の遅れの中に収める）
    const at = now - this.lag;
    const out: Ghost[] = [];
    for (const [rid, list] of this.tracks) {
      if (rid === this.myRid) continue;
      // 続けて送っている人: 4 分半前の位置
      let pose: TrackPose | null = null;
      let track: RiderTrack | null = null;
      let when = at;
      for (const t of list) {
        pose = trackPoseAt(t, at);
        if (pose) {
          track = t;
          break;
        }
      }
      // しばらく前に走った人: 最後の記録を繰り返す
      if (!pose) {
        const last = list[list.length - 1];
        const span = trackEnd(last) - last.start;
        if (span < 5000 || trackEnd(last) > at) continue;
        // 人ごとに繰り返しの始めをずらす（同じ道を走った人どうしが重ならないように）
        let h = 0;
        for (let i = 0; i < rid.length; i++) h = (h * 31 + rid.charCodeAt(i)) | 0;
        when = last.start + ((((now + (h & 0xffff) * 997) % span) + span) % span);
        pose = trackPoseAt(last, when);
        track = last;
        // 区間の切れ目は見せない
        if (!pose) continue;
      }
      out.push({ rid, track: track!, pose, agoMin: Math.max(1, Math.round((now - when) / 60_000)) });
    }
    return out;
  }

  /** 確かめ用 */
  info() {
    return { ...this.stats, myRid: this.myRid, buffered: this.rec.size, tracks: [...this.tracks].map(([rid, l]) => ({ rid, n: l.length, mode: l[l.length - 1].mode })) };
  }
}
