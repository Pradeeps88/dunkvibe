// The live try-on's outfit: the selected tee (and, if chosen, jeans), each built for its size around a figure with the
// shopper's measurements, dressed in frames of the product's own video, and rigged so a tracked body can move it.
//
// The garments are real 3D meshes (body3d's garments for that size, refined to smooth cloth), not pictures. Every
// vertex is tied to bones: upper torso, lower torso, each upper arm, each thigh and each shin. Sleeves follow the arms,
// the hem and seat follow the hips, the legs bend at the knees. Everything is in the figure's own space: centimetres,
// feet on the floor, facing +z, the wearer's left on +x.
import { anchorAt, BodyData, dressBody, fitControls, normals, refine, Sex, shapeBody } from '@/lib/body3d';
import { JeansSet, sideCover, TeeRef } from '@/lib/ghost';
import type { Size } from '@/lib/fit';
import { photoUV, splitFaces } from './photomap';

export type BodyDims = { height: number; chest: number; waist: number; hip: number; sex: Sex };
export const BONE = { chest: 0, hip: 1, armL: 2, armR: 3, thighL: 4, thighR: 5, shinL: 6, shinR: 7 } as const;
export const BONES = 8;

type V3 = [number, number, number];
type Idx = Uint16Array | Uint32Array;
/** Where the figure's joints sit in garment space: the rig maps these onto the tracked body. */
export type Bind = {
  shoulderL: V3; shoulderR: V3; hipL: V3; hipR: V3; kneeL: V3; kneeR: V3; ankleL: V3; ankleR: V3;
  armDirL: V3; armDirR: V3; height: number;
};

export type Patch = { positions: Float32Array; uv: Float32Array; skinIndex: Uint16Array; skinWeight: Float32Array; index: Idx };
export type Part = {
  kind: 'tee' | 'jeans';
  positions: Float32Array; normals: Float32Array; skinIndex: Uint16Array; skinWeight: Float32Array;
  uvFront: Float32Array; uvBack: Float32Array; // the back view is its own picture (mirrored), so it has its own coordinates
  front: Idx; back: Idx; all: Idx; outward: boolean;
  side: { index: Idx; uv: Float32Array; alpha: Float32Array };
  print: Patch | null;
};
export type Outfit = { tee: Part; jeans: Part | null; bind: Bind; notes: ReturnType<typeof dressBody>['notes'] };
export type JeansPick = { kind: 'straight' | 'baggy'; size: Size; set: JeansSet };

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Keeps only the vertices the faces use, renumbered. */
function compact(n: number, faces: Idx, ...attrs: [Float32Array | Uint8Array, number][]) {
  const map = new Int32Array(n).fill(-1); let m = 0;
  for (const i of faces) if (map[i] < 0) map[i] = m++;
  const out = attrs.map(([a, k]) => { const o = new (a.constructor as new (len: number) => Float32Array | Uint8Array)(m * k); for (let i = 0; i < n; i++) if (map[i] >= 0) for (let c = 0; c < k; c++) o[map[i] * k + c] = a[i * k + c]; return o; });
  const I = m > 65535 ? Uint32Array : Uint16Array, f = new I(faces.length); faces.forEach((v, k) => { f[k] = map[v]; });
  return { faces: f, attrs: out, count: m };
}

/** Smooths a garment (Loop subdivision) and carries a per-vertex value along with it. */
function smoothCloth(p: Float32Array, f: Idx, lab: Uint8Array, extra: Float32Array, levels: number) {
  let P = p, W = extra, F = f, L = lab;
  for (let k = 0; k < levels; k++) { const a = refine(P, F, L), b = refine(W, F, L); P = a.positions; W = b.positions; F = a.faces; L = a.labels; }
  const c = compact(P.length / 3, F, [P, 3], [W, 3], [L, 1]);
  return { P: c.attrs[0] as Float32Array, W: c.attrs[1] as Float32Array, L: c.attrs[2] as unknown as Uint8Array, F: c.faces, n: c.count };
}

/**
 * Builds the outfit. `levels`: rounds of smoothing (2 on computers, 1 on phones keeps it light for mobile GPUs).
 * `tee`: the colour's picture reference (tees.json). `jeans`: the style, size and its front and back pictures.
 */
export function buildOutfit(d: BodyData, dims: BodyDims, teeSize: Size, tee: TeeRef, jeans: JeansPick | null, levels = 2): Outfit {
  const { sex } = dims;
  const { controls, scale } = fitControls(d, sex, dims);
  const body = shapeBody(d, sex, controls, scale), n0 = body.length / 3;
  let H = 0; for (let i = 0; i < n0; i++) H = Math.max(H, body[i * 3 + 1]);
  const arm = d.get('arm') as Uint8Array;

  // joints on this figure
  const at = (a: Parameters<typeof anchorAt>[3]) => anchorAt(d, sex, body, a, scale);
  const sL = at('shoulderL'), sR = at('shoulderR'), hL = at('hipL'), hR = at('hipR');
  const legCentre = (left: boolean, y: number): V3 => { // middle of the leg at a height
    let x = 0, z = 0, m = 0;
    for (let i = 0; i < n0; i++) if (!arm[i] && (body[i * 3] > 0) === left && Math.abs(body[i * 3 + 1] - y) < 1.5 && Math.abs(body[i * 3]) < Math.abs(hL[0]) * 2.4) { x += body[i * 3]; z += body[i * 3 + 2]; m++; }
    return m ? [x / m, y, z / m] : [left ? hL[0] : hR[0], y, 0];
  };
  const kneeY = H * d.m.heights.knee, ankleY = H * d.m.heights.ankle;
  const armDir = (s: V3, left: boolean): V3 => { // upper-arm direction at rest: towards the arm 12-30 cm down it
    let x = 0, y = 0, z = 0, m = 0;
    for (let i = 0; i < n0; i++) {
      if (arm[i] < 250 || (body[i * 3] > 0) !== left) continue;
      const dx = body[i * 3] - s[0], dy = body[i * 3 + 1] - s[1], dz = body[i * 3 + 2] - s[2], r = Math.hypot(dx, dy, dz);
      if (r > 12 && r < 30) { x += dx; y += dy; z += dz; m++; }
    }
    const l = Math.hypot(x, y, z) || 1; return m ? [x / l, y / l, z / l] : [left ? 0.4 : -0.4, -0.92, 0];
  };
  const bind: Bind = {
    shoulderL: sL, shoulderR: sR, hipL: hL, hipR: hR,
    kneeL: legCentre(true, kneeY), kneeR: legCentre(false, kneeY), ankleL: legCentre(true, ankleY), ankleR: legCentre(false, ankleY),
    armDirL: armDir(sL, true), armDirR: armDir(sR, false), height: H,
  };

  // ---- the tee: a regular fit, falling straight from the chest, as the tee is cut
  const td = dressBody(d, body, 'tee', teeSize, dims, true, false);
  const aw = new Float32Array(n0 * 3); for (let i = 0; i < n0; i++) aw[i * 3] = arm[i] / 255;
  const t = smoothCloth(td.positions, td.faces, d.get('tee.group') as Uint8Array, aw, levels);
  const yLow = (hL[1] + hR[1]) / 2 + H * 0.02, yHigh = (sL[1] + sR[1]) / 2 - H * 0.13;
  const teePart = part('tee', t.P, t.F, t.L, t.n, (i, out) => {
    const a = Math.min(1, Math.max(0, t.W[i * 3])), k = smooth(yLow, yHigh, t.P[i * 3 + 1]), left = t.P[i * 3] > 0;
    out[BONE.chest] = (1 - a) * k; out[BONE.hip] = (1 - a) * (1 - k); out[left ? BONE.armL : BONE.armR] = a;
  }, tee, tee, tee);
  let teeHem = Infinity; for (let i = 0; i < t.n; i++) if (t.L[i] === 1) teeHem = Math.min(teeHem, t.P[i * 3 + 1]);

  // ---- the jeans: under the tee (whatever the tee covers is left out, so the waistband never pokes through)
  let jeansPart: Part | null = null;
  if (jeans) {
    const jd = dressBody(d, body, jeans.kind, jeans.size, dims);
    const keep: number[] = [], jf = jd.faces;
    for (let f = 0; f < jf.length; f += 3) if (Math.max(jd.positions[jf[f] * 3 + 1], jd.positions[jf[f + 1] * 3 + 1], jd.positions[jf[f + 2] * 3 + 1]) < teeHem + 3) keep.push(jf[f], jf[f + 1], jf[f + 2]);
    const j = smoothCloth(jd.positions, Uint16Array.from(keep), d.get('jeans.group') as Uint8Array, new Float32Array(n0 * 3), Math.max(1, levels - 1));
    const crotchY = H * d.m.heights.crotch;
    jeansPart = part('jeans', j.P, j.F, j.L, j.n, (i, out) => {
      const y = j.P[i * 3 + 1], left = j.P[i * 3] > 0;
      const leg = smooth(crotchY + 4, crotchY - 8, y), shin = smooth(kneeY + 6, kneeY - 6, y); // 0 above the crotch, 1 below
      out[BONE.hip] = 1 - leg; out[left ? BONE.thighL : BONE.thighR] = leg * (1 - shin); out[left ? BONE.shinL : BONE.shinR] = leg * shin;
    }, null, jeans.set.front, jeans.set.back);
  }
  return { tee: teePart, jeans: jeansPart, bind, notes: td.notes };
}

/** One garment: skin weights, picture coordinates for front and back, the side strip and (for the tee) the print. */
function part(kind: 'tee' | 'jeans', P: Float32Array, F: Idx, L: Uint8Array, n: number, weigh: (i: number, out: Float32Array) => void, shop: TeeRef | null, front: TeeRef | JeansSet['front'], back: TeeRef | JeansSet['back']): Part {
  // up to four bones per vertex, strongest first
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4), w = new Float32Array(8);
  for (let i = 0; i < n; i++) {
    w.fill(0); weigh(i, w);
    const order = [0, 1, 2, 3, 4, 5, 6, 7].sort((a, b) => w[b] - w[a]).slice(0, 4), sum = order.reduce((s, k) => s + w[k], 0) || 1;
    order.forEach((k, j) => { skinIndex[i * 4 + j] = k; skinWeight[i * 4 + j] = w[k] / sum; });
  }
  const N = normals(P, F), sp = splitFaces(P, F);
  const uvFront = photoUV(P, F, L, kind, front, false);
  // the tee's back picture is the front frame's cloth (the video never shows the back), so it lines up unmirrored
  const uvBack = kind === 'tee' ? uvFront : photoUV(P, F, L, kind, back, true);
  const sc = kind === 'jeans' ? sideCover(P, F, N) : sideCover(P, F, N, [17, 20], (i) => L[i] === 1);
  return { kind, positions: P, normals: N, skinIndex, skinWeight, uvFront, uvBack, front: sp.front, back: sp.back, all: F, outward: sp.outward, side: { index: sc.faces, uv: sc.uv, alpha: sc.alpha }, print: shop ? printPatch(P, N, L, n, sp.front, uvFront, skinIndex, skinWeight, shop) : null };
}

/** The brand print: where the video frame has it and at its size there, as its own patch with clean coordinates. */
function printPatch(P: Float32Array, N: Float32Array, L: Uint8Array, n: number, front: Idx, uv: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, shop: TeeRef): Patch | null {
  const pc = shop.print, ps = shop.printSize;
  if (!pc || !ps) return null;
  const u0 = (pc[0] - shop.x0) / shop.w, v0 = 1 - (pc[1] - shop.y0) / shop.h;
  let best = -1, bd = Infinity;
  for (let k = 0; k < front.length; k++) { const i = front[k], dd = (uv[i * 2] - u0) ** 2 + (uv[i * 2 + 1] - v0) ** 2; if (dd < bd) { bd = dd; best = i; } }
  if (best < 0) return null;
  const cx = P[best * 3], cy = P[best * 3 + 1], cz = P[best * 3 + 2];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) if (L[i] === 1 && Math.abs(P[i * 3 + 1] - cy) < 1.5) { lo = Math.min(lo, P[i * 3]); hi = Math.max(hi, P[i * 3]); }
  const row = shop.rows.reduce((a, q) => (Math.abs(q[0] - pc[1]) < Math.abs(a[0] - pc[1]) ? q : a)), torsoPx = row[1] ? row[1][1] - row[1][0] : shop.w * 0.6;
  const pw = (ps[0] / torsoPx) * (hi - lo) * 1.12, ph = pw * (400 / 928); // the artwork's own proportions
  const yaw = Math.atan2(N[best * 3], N[best * 3 + 2]), nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw);
  const puv = new Float32Array(n * 2), ok = new Uint8Array(n), keep: number[] = [];
  for (let i = 0; i < n; i++) {
    const dx = P[i * 3] - cx, dy = P[i * 3 + 1] - cy, dz = P[i * 3 + 2] - cz;
    const u = (dx * tx + dz * tz) / pw + 0.5, v = dy / ph + 0.5;
    puv[i * 2] = u; puv[i * 2 + 1] = v;
    ok[i] = u > -0.08 && u < 1.08 && v > -0.08 && v < 1.08 && Math.abs(dx * nx + dz * nz) < 4 && N[i * 3] * nx + N[i * 3 + 2] * nz > 0.2 ? 1 : 0;
  }
  for (let k = 0; k < front.length; k += 3) { const a = front[k], b = front[k + 1], e = front[k + 2]; if (ok[a] && ok[b] && ok[e]) keep.push(a, b, e); }
  if (!keep.length) return null;
  const pk = compact(n, Uint32Array.from(keep), [P, 3], [puv, 2], [skinWeight, 4], [new Float32Array(skinIndex), 4]);
  return { positions: pk.attrs[0] as Float32Array, uv: pk.attrs[1] as Float32Array, skinWeight: pk.attrs[2] as Float32Array, skinIndex: Uint16Array.from(pk.attrs[3] as Float32Array), index: pk.faces };
}
