// The AR try-on's garment: the selected tee, built for the selected size around a figure with the shopper's
// measurements, dressed in that colour's own shop photos, and rigged so a live body pose can drive it.
//
// The tee is a real 3D mesh (body3d's tee for that size, refined to smooth cloth), not a picture. Each vertex is tied
// to four bones: upper torso, lower torso, left and right upper arm. Sleeves follow the arms; the hem follows the hips;
// the chest follows the shoulders. Everything is in the figure's own space: centimetres, feet on the floor, facing +z,
// the wearer's left on +x.
import { anchorAt, BodyData, dressBody, fitControls, normals, refine, Sex, shapeBody } from '@/lib/body3d';
import { ghostUV, GhostRef, sideCover, TeeRef } from '@/lib/ghost';
import type { Size } from '@/lib/fit';

export type BodyDims = { height: number; chest: number; waist: number; hip: number; sex: Sex };
export const BONE = { chest: 0, hip: 1, armL: 2, armR: 3 } as const;

type V3 = [number, number, number];
/** Where the figure's joints sit in garment space: the rig maps these onto the tracked body. */
export type Bind = { shoulderL: V3; shoulderR: V3; hipL: V3; hipR: V3; armDirL: V3; armDirR: V3; height: number };

export type Patch = { positions: Float32Array; uv: Float32Array; skinIndex: Uint16Array; skinWeight: Float32Array; index: Uint16Array | Uint32Array };
export type TeeRig = {
  positions: Float32Array; normals: Float32Array; uv: Float32Array; skinIndex: Uint16Array; skinWeight: Float32Array;
  front: Uint16Array | Uint32Array; back: Uint16Array | Uint32Array; all: Uint16Array | Uint32Array; outward: boolean;
  side: { index: Uint16Array | Uint32Array; uv: Float32Array; alpha: Float32Array };
  print: Patch | null; // the brand print, as its own small piece of the tee's surface with its own picture coordinates
  bind: Bind; notes: ReturnType<typeof dressBody>['notes'];
};

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Keeps only the vertices the faces use, renumbered. */
function compact(n: number, faces: Uint16Array | Uint32Array, ...attrs: [Float32Array | Uint8Array, number][]) {
  const map = new Int32Array(n).fill(-1); let m = 0;
  for (const i of faces) if (map[i] < 0) map[i] = m++;
  const out = attrs.map(([a, k]) => { const o = new (a.constructor as new (len: number) => Float32Array | Uint8Array)(m * k); for (let i = 0; i < n; i++) if (map[i] >= 0) for (let c = 0; c < k; c++) o[map[i] * k + c] = a[i * k + c]; return o; });
  const I = m > 65535 ? Uint32Array : Uint16Array, f = new I(faces.length); faces.forEach((v, k) => { f[k] = map[v]; });
  return { faces: f, attrs: out, count: m };
}

/**
 * Builds the rigged tee. `levels`: rounds of smoothing (2 on desktops, 1 on phones keeps it light for mobile GPUs).
 * `shop`: the colour's photo reference (tees.json); `ghost`: the shared outfit reference ghostUV needs.
 */
export function buildTee(d: BodyData, dims: BodyDims, size: Size, shop: TeeRef, ghost: GhostRef, levels = 2): TeeRig {
  const { sex } = dims;
  const { controls, scale } = fitControls(d, sex, dims);
  const body = shapeBody(d, sex, controls, scale), n0 = body.length / 3;
  const td = dressBody(d, body, 'tee', size, dims, true, true);
  // arm weights ride along the smoothing as a fourth "coordinate"
  const arm = d.get('arm') as Uint8Array, aw = new Float32Array(n0 * 3);
  for (let i = 0; i < n0; i++) aw[i * 3] = arm[i] / 255;
  let p = td.positions, w = aw, f: Uint16Array | Uint32Array = td.faces, lab = d.get('tee.group') as Uint8Array;
  for (let k = 0; k < levels; k++) { const a = refine(p, f, lab), b = refine(w, f, lab); p = a.positions; w = b.positions; f = a.faces; lab = a.labels; }
  const c = compact(p.length / 3, f, [p, 3], [w, 3], [lab, 1]);
  const P = c.attrs[0] as Float32Array, W = c.attrs[1] as Float32Array, L = c.attrs[2] as Uint8Array, F = c.faces, n = c.count;

  // joints on this figure
  const at = (a: Parameters<typeof anchorAt>[3]) => anchorAt(d, sex, body, a, scale);
  const sL = at('shoulderL'), sR = at('shoulderR'), hL = at('hipL'), hR = at('hipR');
  let H = 0; for (let i = 0; i < n0; i++) H = Math.max(H, body[i * 3 + 1]);
  // upper-arm direction at rest: from the shoulder to the middle of the arm 12-30 cm down it
  const armDir = (s: V3, left: boolean): V3 => {
    let x = 0, y = 0, z = 0, m = 0;
    for (let i = 0; i < n0; i++) {
      if (arm[i] < 250 || (body[i * 3] > 0) !== left) continue;
      const dx = body[i * 3] - s[0], dy = body[i * 3 + 1] - s[1], dz = body[i * 3 + 2] - s[2], r = Math.hypot(dx, dy, dz);
      if (r > 12 && r < 30) { x += dx; y += dy; z += dz; m++; }
    }
    const l = Math.hypot(x, y, z) || 1; return m ? [x / l, y / l, z / l] : [left ? 0.4 : -0.4, -0.92, 0];
  };
  const bind: Bind = { shoulderL: sL, shoulderR: sR, hipL: hL, hipR: hR, armDirL: armDir(sL, true), armDirR: armDir(sR, false), height: H };

  // skin weights: sleeves and shoulder caps to the arms; the rest split between chest and hips by height
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  const yLow = (hL[1] + hR[1]) / 2 + H * 0.02, yHigh = (sL[1] + sR[1]) / 2 - H * 0.13;
  for (let i = 0; i < n; i++) {
    const a = Math.min(1, Math.max(0, W[i * 3])), t = smooth(yLow, yHigh, P[i * 3 + 1]), left = P[i * 3] > 0;
    skinIndex.set([BONE.chest, BONE.hip, BONE.armL, BONE.armR], i * 4);
    skinWeight.set([(1 - a) * t, (1 - a) * (1 - t), left ? a : 0, left ? 0 : a], i * 4);
  }

  const N = normals(P, F);
  const r = ghostUV(ghost, P, F, L, 'tee', shop);
  const sc = sideCover(P, F, N, [17, 20], (i) => L[i] === 1);

  // the print: where the photo has it, sized as on the photo, as its own patch with clean picture coordinates
  let print: Patch | null = null;
  const pc = shop.print, ps = shop.printSize;
  if (pc && ps) {
    const u0 = (pc[0] - shop.x0) / shop.w, v0 = 1 - (pc[1] - shop.y0) / shop.h;
    let best = -1, bd = Infinity;
    for (let k = 0; k < r.front.length; k++) { const i = r.front[k], dd = (r.uv[i * 2] - u0) ** 2 + (r.uv[i * 2 + 1] - v0) ** 2; if (dd < bd) { bd = dd; best = i; } }
    if (best >= 0) {
      const cx = P[best * 3], cy = P[best * 3 + 1], cz = P[best * 3 + 2];
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < n; i++) if (L[i] === 1 && Math.abs(P[i * 3 + 1] - cy) < 1.5) { lo = Math.min(lo, P[i * 3]); hi = Math.max(hi, P[i * 3]); }
      const row = shop.rows.reduce((a, q) => (Math.abs(q[0] - pc[1]) < Math.abs(a[0] - pc[1]) ? q : a)), torsoPx = row[1] ? row[1][1] - row[1][0] : shop.w * 0.6;
      const pw = (ps[0] / torsoPx) * (hi - lo) * 1.12, ph = pw * (400 / 928); // the artwork's own proportions
      const yaw = Math.atan2(N[best * 3], N[best * 3 + 2]), nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw);
      const keep: number[] = [], uv = new Float32Array(n * 2), ok = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const dx = P[i * 3] - cx, dy = P[i * 3 + 1] - cy, dz = P[i * 3 + 2] - cz;
        const u = (dx * tx + dz * tz) / pw + 0.5, v = dy / ph + 0.5, depth = dx * nx + dz * nz;
        uv[i * 2] = u; uv[i * 2 + 1] = v;
        ok[i] = u > -0.08 && u < 1.08 && v > -0.08 && v < 1.08 && Math.abs(depth) < 4 && N[i * 3] * nx + N[i * 3 + 2] * nz > 0.2 ? 1 : 0;
      }
      for (let k = 0; k < r.front.length; k += 3) { const a = r.front[k], b = r.front[k + 1], e = r.front[k + 2]; if (ok[a] && ok[b] && ok[e]) keep.push(a, b, e); }
      if (keep.length) {
        const pk = compact(n, Uint32Array.from(keep), [P, 3], [uv, 2], [skinWeight, 4]);
        const si = new Uint16Array(pk.count * 4); for (let i = 0; i < pk.count; i++) si.set([0, 1, 2, 3], i * 4);
        print = { positions: pk.attrs[0] as Float32Array, uv: pk.attrs[1] as Float32Array, skinWeight: pk.attrs[2] as Float32Array, skinIndex: si, index: pk.faces };
      }
    }
  }
  return { positions: P, normals: N, uv: r.uv, skinIndex, skinWeight, front: r.front, back: r.back, all: F, outward: r.outward, side: { index: sc.faces, uv: sc.uv, alpha: sc.alpha }, print, bind, notes: td.notes };
}
