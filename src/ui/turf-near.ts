// 寄った地図の縄張り（2026-12-04 のユーザーの指定）: 丁目を持ち主の色で薄く塗り、縄張りの境に持ち主の色の線を引く。
// 線は世界座標の線分で持ち、地図の側で画面上の太さを一定にして描く（寄っても太くならず、道・店の印を隠さない）。
import type { ArenaRaster } from "../shared/economy.ts";

export interface NearTurfEdges {
  color: string;
  mine: boolean;
  /** 線分の並び: x0, z0, x1, z1, 内向きの向き nx, nz（持ち主の側へ） */
  seg: Float32Array;
}

export interface NearTurf {
  image: HTMLCanvasElement;
  edges: NearTurfEdges[];
}

/** 薄い塗りの濃さ (0〜255)。自分の商圏は少し濃く */
const FILL_MINE = 78;
const FILL_OTHER = 52;

/**
 * owner は丁目ごとの持ち主の業者の番号（−1 は持ち主なし）、colors は業者の色（#rrggbb）、me は自分の業者の番号（無ければ −1）
 */
export function buildNearTurf(r: ArenaRaster, owner: ArrayLike<number>, colors: string[], me: number, canvas?: HTMLCanvasElement): NearTurf {
  const cv = canvas ?? document.createElement("canvas");
  cv.width = r.nx;
  cv.height = r.nz;
  const ctx = cv.getContext("2d")!;
  const data = ctx.createImageData(r.nx, r.nz);
  const rgb = colors.map((c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  const own = new Int32Array(r.nx * r.nz);
  for (let i = 0; i < own.length; i++) own[i] = r.idx[i] >= 0 ? (owner[r.idx[i]] ?? -1) : -1;
  for (let i = 0; i < own.length; i++) {
    const o = own[i];
    if (o < 0) continue;
    const [cr, cg, cb] = rgb[o];
    data.data.set([cr, cg, cb, o === me ? FILL_MINE : FILL_OTHER], i * 4);
  }
  ctx.putImageData(data, 0, 0);

  // 境の線分（同じ持ち主の続く辺は 1 本につなぐ）
  const segs: number[][] = colors.map(() => []);
  const at = (x: number, z: number) => (x < 0 || z < 0 || x >= r.nx || z >= r.nz ? -1 : own[z * r.nx + x]);
  const c = r.cell;
  // 上下の辺（横の線）
  for (const dz of [-1, 1]) {
    for (let z = 0; z < r.nz; z++) {
      const wz = r.z0 + (dz < 0 ? z : z + 1) * c;
      let run = -1;
      let start = 0;
      for (let x = 0; x <= r.nx; x++) {
        const o = x < r.nx ? at(x, z) : -1;
        const edge = o >= 0 && at(x, z + dz) !== o ? o : -1;
        if (edge !== run) {
          if (run >= 0) segs[run].push(r.x0 + start * c, wz, r.x0 + x * c, wz, 0, -dz);
          run = edge;
          start = x;
        }
      }
    }
  }
  // 左右の辺（縦の線）
  for (const dx of [-1, 1]) {
    for (let x = 0; x < r.nx; x++) {
      const wx = r.x0 + (dx < 0 ? x : x + 1) * c;
      let run = -1;
      let start = 0;
      for (let z = 0; z <= r.nz; z++) {
        const o = z < r.nz ? at(x, z) : -1;
        const edge = o >= 0 && at(x + dx, z) !== o ? o : -1;
        if (edge !== run) {
          if (run >= 0) segs[run].push(wx, r.z0 + start * c, wx, r.z0 + z * c, -dx, 0);
          run = edge;
          start = z;
        }
      }
    }
  }
  const edges: NearTurfEdges[] = [];
  segs.forEach((s, o) => {
    if (s.length) edges.push({ color: colors[o], mine: o === me, seg: new Float32Array(s) });
  });
  // 自分の線を最後に（ほかの業者の線の上に）
  edges.sort((a, b) => Number(a.mine) - Number(b.mine));
  return { image: cv, edges };
}
