// The 3D figure for the try-on: a mannequin shaped to the shopper's height and measurements, and garments built around
// it for a chosen size. Body data is made by scripts/build-body3d.py from the MakeHuman base mesh (CC0).
import type { Trusted } from './bodyscan';
import { JEANS_CHART, Size, TEE_CHART } from './fit';

type ArrayInfo = { offset: number; type: string; scale?: number; count: number };
type Manifest = {
  vertices: number;
  arrays: Record<string, ArrayInfo>;
  fits: Record<'male' | 'female', { controls: string[]; coef: number[][] }>;
  spots: { teeLogo: number; jeansLogo: number };
  heights: { chest: number[]; waist: number; hip: number[]; crotch: number; knee: number; ankle: number };
  anchors: Record<Sex, Record<Anchor, { v: number[]; o: number[] }>>;
};
export type Anchor = 'eyeL' | 'eyeR' | 'nose' | 'chin' | 'top' | 'shoulderL' | 'shoulderR' | 'hipL' | 'hipR';
export type BodyData = { m: Manifest; get: (name: string) => Float32Array | Uint16Array | Uint8Array };
export type Sex = 'male' | 'female';

let loading: Promise<BodyData> | null = null;
export function loadBody(): Promise<BodyData> {
  loading ??= (async () => {
    const [m, buf] = await Promise.all([fetch('/fit3d/body.json').then((r) => r.json()), fetch('/fit3d/body.bin').then((r) => r.arrayBuffer())]);
    const get = (name: string) => {
      const a = (m as Manifest).arrays[name];
      if (a.type === 'uint16') return new Uint16Array(buf, a.offset, a.count);
      if (a.type === 'uint8') return new Uint8Array(buf, a.offset, a.count);
      const raw = a.type === 'i16' ? new Int16Array(buf, a.offset, a.count) : new Int8Array(buf, a.offset, a.count);
      const out = new Float32Array(a.count); for (let i = 0; i < a.count; i++) out[i] = raw[i] * a.scale!;
      return out;
    };
    return { m, get };
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

// ---- shaping the figure -------------------------------------------------------------------------------------------
export type Controls = number[]; // weight (-1 thin .. 1 heavy), muscle, bust, waist, hips, belly
const LIMITS: [number, number][] = [[-1.4, 2], [0, 1.2], [-1.6, 1.8], [-1.6, 1.8], [-1.6, 1.8], [0, 1.5]];

function predict(coef: number[][], c: Controls) {
  const f = [1, ...c]; for (let i = 0; i < 6; i++) for (let j = i; j < 6; j++) f.push(c[i] * c[j]);
  return coef.map((row) => row.reduce((s, x, k) => s + x * f[k], 0)); // height, chest, waist, hip
}

/** Shape controls that give this height's chest, waist and hip, and the overall scale to reach the height. */
export function fitControls(d: BodyData, sex: Sex, t: { height: number; chest: number; waist: number; hip: number }) {
  const coef = d.m.fits[sex].coef;
  const cost = (c: Controls) => {
    const [h, ch, wa, hi] = predict(coef, c), s = t.height / h;
    return ((s * ch - t.chest) / t.chest) ** 2 + ((s * wa - t.waist) / t.waist) ** 2 + ((s * hi - t.hip) / t.hip) ** 2 + 0.0004 * c.reduce((a, x) => a + x * x, 0);
  };
  let c: Controls = [0, 0.3, 0, 0, 0, 0], best = cost(c), step = 0.5;
  // Pattern search: small and dependable for six controls.
  while (step > 0.004) {
    let moved = false;
    for (let i = 0; i < 6; i++) for (const dir of [1, -1]) {
      const n = [...c]; n[i] = Math.min(LIMITS[i][1], Math.max(LIMITS[i][0], n[i] + dir * step));
      const v = cost(n); if (v < best) { best = v; c = n; moved = true; }
    }
    if (!moved) step /= 2;
  }
  const [h] = predict(coef, c);
  return { controls: c, scale: t.height / h };
}

/** Vertex positions in cm, feet on the floor, figure centred. */
export function shapeBody(d: BodyData, sex: Sex, c: Controls, scale: number): Float32Array {
  const p = Float32Array.from(d.get(`${sex}.base`) as Float32Array);
  const add = (name: string, k: number) => { if (!k) return; const v = d.get(`${sex}.${name}`) as Float32Array; for (let i = 0; i < p.length; i++) p[i] += v[i] * k; };
  add(c[0] > 0 ? 'weightUp' : 'weightDown', Math.abs(c[0])); add('muscle', c[1]); add('bust', c[2]); add('waist', c[3]); add('hips', c[4]); add('belly', c[5]);
  let minY = Infinity, cx = 0, cz = 0; const n = p.length / 3;
  for (let i = 0; i < n; i++) { minY = Math.min(minY, p[i * 3 + 1]); cx += p[i * 3]; cz += p[i * 3 + 2]; }
  cx /= n; cz /= n;
  for (let i = 0; i < n; i++) { p[i * 3] = (p[i * 3] - cx) * scale; p[i * 3 + 1] = (p[i * 3 + 1] - minY) * scale; p[i * 3 + 2] = (p[i * 3 + 2] - cz) * scale; }
  return p;
}

/** A landmark on the shaped figure: the mean of the surface points it was tied to, plus its offset (scaled with the body). */
export function anchorAt(d: BodyData, sex: Sex, p: Float32Array, name: Anchor, scale = 1): [number, number, number] {
  const a = d.m.anchors[sex][name], o = [0, 0, 0];
  for (const i of a.v) for (let k = 0; k < 3; k++) o[k] += p[i * 3 + k] / a.v.length;
  return [o[0] + a.o[0] * scale, o[1] + a.o[1] * scale, o[2] + a.o[2] * scale];
}

// Typical shoulder-joint width and hip-joint height, as shares of height, across the figures the scan was tested on.
const TYPICAL: Record<Sex, { shoulder: number; leg: number }> = { male: { shoulder: 0.2144, leg: 0.5344 }, female: { shoulder: 0.1937, leg: 0.5125 } };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Gives the figure the shopper's shoulder width and leg length, as far as the scan's readings can be trusted: each is
 * pulled towards typical by how reliable it proved, and kept within 2.5% of height of typical. Height stays exact.
 */
export function applyBuild(d: BodyData, sex: Sex, p: Float32Array, scale: number, b?: Trusted) {
  if (!b) return p;
  const n = p.length / 3, arm = d.get('arm') as Uint8Array;
  let H = 0; for (let i = 0; i < n; i++) H = Math.max(H, p[i * 3 + 1]);
  const goal = (v: number | undefined, mu: number) => v == null ? null : mu + Math.max(-0.025, Math.min(0.025, b.trust * (v - mu)));
  const t = TYPICAL[sex];
  // Legs: stretch below the hip joints and shrink above, or the reverse, with a smooth change through the hips.
  const leg = goal(b.leg, t.leg);
  if (leg != null) {
    const hl = anchorAt(d, sex, p, 'hipL', scale)[1], hr = anchorAt(d, sex, p, 'hipR', scale)[1], yh = (hl + hr) / 2;
    const s1 = (leg * H) / yh, s2 = (H - leg * H) / (H - yh), step = 0.5, N = Math.ceil(H / step) + 2, cum = new Float32Array(N + 1);
    for (let k = 0; k < N; k++) cum[k + 1] = cum[k] + step * (s1 + (s2 - s1) * smooth(yh - 5, yh + 5, (k + 0.5) * step));
    const fix = H / (cum[Math.floor(H / step)] + (cum[Math.floor(H / step) + 1] - cum[Math.floor(H / step)]) * ((H / step) % 1));
    for (let i = 0; i < n; i++) { const f = p[i * 3 + 1] / step, k = Math.min(N - 1, Math.max(0, Math.floor(f))); p[i * 3 + 1] = (cum[k] + (cum[k + 1] - cum[k]) * (f - k)) * fix; }
  }
  // Shoulders: the arms move out or in as a whole; the upper chest and shoulder caps widen or narrow with them.
  const sh = goal(b.shoulder, t.shoulder);
  if (sh != null) {
    const L = anchorAt(d, sex, p, 'shoulderL', scale), R = anchorAt(d, sex, p, 'shoulderR', scale);
    const half = Math.abs(L[0] - R[0]) / 2, dx = (sh * H) / 2 - half, ys = (L[1] + R[1]) / 2;
    for (let i = 0; i < n; i++) {
      const y = p[i * 3 + 1], x = p[i * 3], a = arm[i] / 255;
      const ramp = smooth(H * 0.62, ys - 2, y) * (1 - smooth(ys + 2, ys + H * 0.05, y));
      p[i * 3] = x + Math.sign(x) * dx * a + (1 - a) * x * (dx / half) * ramp;
    }
  }
  return p;
}

// ---- garments ------------------------------------------------------------------------------------------------------
export type GarmentKind = 'tee' | 'straight' | 'baggy';
/** Garment girths for each size (cm). Body ranges come from the size chart; the ease on top is the cut's. */
export function garmentGirths(kind: GarmentKind, size: Size) {
  if (kind === 'tee') return { chest: TEE_CHART[size].chest[1] + 10 };
  const j = JEANS_CHART[size];
  return { waist: j.waist[1] + 2, hip: j.hip[1] + (kind === 'baggy' ? 14 : 5) };
}

export type FitNote = { part: string; ease: number; feel: 'tight' | 'close' | 'just right' | 'relaxed' | 'loose' };
const feelOf = (ease: number, [close, right, relaxed, loose]: number[]): FitNote['feel'] =>
  ease < close ? 'tight' : ease < right ? 'close' : ease < relaxed ? 'just right' : ease < loose ? 'relaxed' : 'loose';

/**
 * Builds the garment around the body: each covered vertex is pushed outwards from the centre line of its part.
 * A tee skims down from the chest; straight jeans fall straight from the knee; baggy jeans fall wide from the
 * thigh. Returns positions for every vertex (only the garment's faces use them) and a 0-1 tightness per vertex.
 */
/**
 * `boxy`: the tee's own cut, falling straight from the chest with roomy sleeves. `loose`: shown as on the product
 * photos, standing well off the body, wider than deep, with dropped shoulders and wide sleeves.
 */
export function dressBody(d: BodyData, body: Float32Array, kind: GarmentKind, size: Size, girth: { chest: number; waist: number; hip: number }, boxy = false, loose = false) {
  const tee = kind === 'tee', group = d.get(tee ? 'tee.group' : 'jeans.group') as Uint8Array;
  const n = body.length / 3, out = Float32Array.from(body), tight = new Float32Array(n);
  let H = 0; for (let i = 0; i < n; i++) H = Math.max(H, body[i * 3 + 1]);
  const g = garmentGirths(kind, size), hts = d.m.heights;
  // Lowest edge of the garment on this figure (the scan's leg length moves it), for its hem and how the tee hangs.
  let hemY = Infinity; for (let i = 0; i < n; i++) if (tee ? group[i] === 1 : group[i]) hemY = Math.min(hemY, body[i * 3 + 1]);
  const notes: FitNote[] = [];
  const line = new Float32Array(n * 3); // tee: the cloth's own line round its centre (centre x, centre z, radius)
  let ease: Record<number, number>;
  if (tee) {
    const e = g.chest! - girth.chest; notes.push({ part: 'Chest', ease: e, feel: feelOf(e, [2, 6, 14, 22]) });
    ease = { 1: Math.max(0.25, e / (2 * Math.PI)), 2: boxy ? 1.6 : 0.7, 3: boxy ? 1.6 : 0.7 };
  } else {
    const ew = g.waist! - girth.waist, eh = g.hip! - girth.hip;
    notes.push({ part: 'Waist', ease: ew, feel: feelOf(ew, [0, 2, 5, 8]) }, { part: 'Hips', ease: eh, feel: feelOf(eh, [1, 4, kind === 'baggy' ? 22 : 10, kind === 'baggy' ? 30 : 16]) });
    const seat = Math.max(0.25, eh / (2 * Math.PI));
    ease = { 4: seat, 5: kind === 'baggy' ? 3.5 : 0.9, 6: kind === 'baggy' ? 3.5 : 0.9 };
    if (ew < 0) notes[0].feel = 'tight';
  }
  // Slices along the body: centre and outer radius by direction, per part, smoothed so the cloth doesn't follow every bump.
  const SL = 2, AZ = 32, parts = tee ? [1] : [4, 5, 6];
  const smax = (x: number, y: number, k = 1.2) => (x + y + Math.sqrt((x - y) ** 2 + k * k)) / 2; // a max without a crease
  for (const part of parts) {
    const idx: number[] = []; for (let i = 0; i < n; i++) if (group[i] === part) idx.push(i);
    if (!idx.length) continue;
    const S = Math.floor(H / SL) + 2, fy = (y: number) => y / SL;
    const cx = new Float32Array(S), cz = new Float32Array(S), cn = new Float32Array(S);
    for (const i of idx) { const s = Math.min(S - 1, Math.floor(fy(body[i * 3 + 1]))); cx[s] += body[i * 3]; cz[s] += body[i * 3 + 2]; cn[s]++; }
    let first = -1, last = -1;
    for (let s = 0; s < S; s++) if (cn[s]) { cx[s] /= cn[s]; cz[s] /= cn[s]; if (first < 0) first = s; last = s; }
    for (let s = 0; s < S; s++) if (!cn[s]) { const t = s < first ? first : s > last ? last : s - 1; cx[s] = cx[t]; cz[s] = cz[t]; }
    // centre line smoothed along the body
    const sm = (a: Float32Array) => { const o = Float32Array.from(a); for (let s = 1; s < S - 1; s++) o[s] = (a[s - 1] + 2 * a[s] + a[s + 1]) / 4; return o; };
    const CX = sm(sm(cx)), CZ = sm(sm(cz));
    const centre = (y: number) => { const f = Math.min(S - 1.001, Math.max(0, fy(y) - 0.5)), s = Math.floor(f), t = f - s; return [CX[s] * (1 - t) + CX[s + 1] * t, CZ[s] * (1 - t) + CZ[s + 1] * t]; };
    const polar = (i: number) => { const [x0, z0] = centre(body[i * 3 + 1]), dx = body[i * 3] - x0, dz = body[i * 3 + 2] - z0; return { x0, z0, r: Math.hypot(dx, dz) || 0.001, a: ((Math.atan2(dz, dx) + Math.PI) / (2 * Math.PI)) * AZ }; };
    const R = new Float32Array(S * AZ);
    for (const i of idx) { const q = polar(i), s = Math.min(S - 1, Math.floor(fy(body[i * 3 + 1]))), k = Math.floor(q.a) % AZ; R[s * AZ + k] = Math.max(R[s * AZ + k], q.r); }
    // fill gaps and smooth round and along
    for (let s = 0; s < S; s++) for (let k = 0; k < AZ; k++) if (!R[s * AZ + k]) R[s * AZ + k] = Math.max(R[s * AZ + (k + 1) % AZ], R[s * AZ + (k + AZ - 1) % AZ]);
    for (let pass = 0; pass < 3; pass++) {
      const o = Float32Array.from(R);
      for (let s = 0; s < S; s++) for (let k = 0; k < AZ; k++) {
        const at = (ss: number, kk: number) => o[Math.min(S - 1, Math.max(0, ss)) * AZ + ((kk + AZ) % AZ)] || o[s * AZ + k];
        R[s * AZ + k] = Math.max(o[s * AZ + k] * 0.85, (2 * at(s, k) + at(s, k - 1) + at(s, k + 1) + at(s - 1, k) + at(s + 1, k)) / 6);
      }
    }
    // A blurred copy (averages, not maxima): the cloth's own line, which passes over small bumps such as the bust points.
    const A = Float32Array.from(R);
    for (let pass = 0; pass < 12; pass++) {
      const o = Float32Array.from(A);
      for (let s = 0; s < S; s++) for (let k = 0; k < AZ; k++) {
        const at = (ss: number, kk: number) => o[Math.min(S - 1, Math.max(0, ss)) * AZ + ((kk + AZ) % AZ)];
        A[s * AZ + k] = (2 * at(s, k) + at(s, k - 1) + at(s, k + 1) + at(s - 1, k) + at(s + 1, k)) / 6;
      }
    }
    const e = ease[part];
    // Drape: below a level the cloth keeps the widest radius above it instead of following the body in.
    const from = part === 1 ? Math.floor(fy(H * hts.chest[1])) : part === 4 ? -1 : Math.floor(fy(H * (kind === 'baggy' ? hts.crotch - 0.03 : hts.knee)));
    const keep = part === 1 ? (boxy ? 0.99 : 0.975) : kind === 'baggy' ? 0.92 : 0.97;
    const fall = new Float32Array(S * AZ);
    let wide = 0;
    if (kind === 'baggy' && part >= 5) for (let s = Math.floor(fy(H * (hts.crotch - 0.08))); s <= from; s++) for (let k = 0; k < AZ; k++) wide = Math.max(wide, R[s * AZ + k]);
    // Loose cloth rests on the body's outer envelope: the furthest points (chest, shoulder blades) spread wide and then
    // smoothed, so it passes over them like fabric over a frame, with nothing of the shape underneath showing.
    const Env = Float32Array.from(R);
    if (loose && part === 1) {
      for (let pass = 0; pass < 2; pass++) { // mostly up and down (a bump's top and bottom), barely round
        const o = Float32Array.from(Env);
        for (let s = 0; s < S; s++) for (let k = 0; k < AZ; k++) {
          let m = 0; for (let ds = -2; ds <= 2; ds++) for (let dk = -pass; dk <= pass; dk++) m = Math.max(m, o[Math.min(S - 1, Math.max(0, s + ds)) * AZ + ((k + dk + AZ) % AZ)]);
          Env[s * AZ + k] = m;
        }
      }
      for (let pass = 0; pass < 8; pass++) {
        const o = Float32Array.from(Env);
        for (let s = 0; s < S; s++) for (let k = 0; k < AZ; k++) {
          const at = (ss: number, kk: number) => o[Math.min(S - 1, Math.max(0, ss)) * AZ + ((kk + AZ) % AZ)];
          Env[s * AZ + k] = (2 * at(s, k) + at(s, k - 1) + at(s, k + 1) + at(s - 1, k) + at(s + 1, k)) / 6;
        }
      }
    }
    const fallA = new Float32Array(S * AZ);
    for (let k = 0; k < AZ; k++) {
      let top = 0, topA = 0;
      for (let s = Math.min(S - 1, from); s >= 0; s--) {
        top = Math.max(top, R[s * AZ + k]); fall[s * AZ + k] = Math.max(top, wide * 0.9) * keep;
        topA = Math.max(topA, Env[s * AZ + k]); fallA[s * AZ + k] = topA;
      }
    }
    const look = (arr: Float32Array, y: number, a: number) => { // bilinear in height and direction
      const f = Math.min(S - 1.001, Math.max(0, fy(y) - 0.5)), s = Math.floor(f), t = f - s, k = Math.floor(a) % AZ, u = a - Math.floor(a), k2 = (k + 1) % AZ;
      return (arr[s * AZ + k] * (1 - u) + arr[s * AZ + k2] * u) * (1 - t) + (arr[(s + 1) * AZ + k] * (1 - u) + arr[(s + 1) * AZ + k2] * u) * t;
    };
    for (const i of idx) {
      const q = polar(i), y = body[i * 3 + 1];
      let target = q.r + e;
      // A tee follows the blurred line, so it passes over small bumps rather than outlining them, and only
      // partly hangs from the chest: it skims the waist, then falls straight over the seat so it never shows the crotch.
      if (part === 1) { target = smax(q.r + 0.1, look(A, y, q.a) + e, 0.6); line.set([q.x0, q.z0, look(A, y, q.a) + e], i * 3); }
      if (from >= 0 && fy(y) <= from + 1) {
        const hang = look(fall, y, q.a) + e, w = part === 1 && !boxy ? 0.35 + 0.65 * (1 - Math.min(1, Math.max(0, (y - hemY - H * 0.045) / (H * 0.07)))) : 1;
        target = smax(target, target + (hang - target) * w);
      }
      if (loose && part === 1) {
        // Loose: the cloth is laid on the blurred line only (never the body's own bumps, so no chest shows through),
        // falls straight from the chest down, and stands off more at the sides than front and back (a tee lies flat),
        // less up at the neck.
        // near the neck the collar follows the neck itself, so the neckline stays a crew neck
        const nk = Math.min(1, Math.max(0, (H * 0.835 - y) / (H * 0.05)));
        let base = look(A, y, q.a) * (1 - nk) + look(Env, y, q.a) * nk + e;
        if (fy(y) <= from + 1) base = Math.max(base, look(fallA, y, q.a) + e);
        const side = Math.abs(body[i * 3] - q.x0) / q.r, up = Math.min(1, Math.max(0, (H * 0.855 - y) / (H * 0.08)));
        target = Math.max(base + 1.1 * up * (0.5 + 0.7 * side * side), q.r + 0.4); // a regular fit: clear of the body, not baggy
        line.set([q.x0, q.z0, target], i * 3);
      }
      const k = target / q.r;
      out[i * 3] = q.x0 + (body[i * 3] - q.x0) * k; out[i * 3 + 2] = q.z0 + (body[i * 3 + 2] - q.z0) * k;
    }
  }
  // sleeves (tee): an even layer over the upper arm, along the surface normal
  if (tee) {
    const faces = d.get('faces') as Uint16Array, nrm = normals(body, faces);
    // the tee's own sleeve stands off the arm and opens towards its end, as a cut sleeve does
    const top: Record<number, number> = { 2: -Infinity, 3: -Infinity };
    for (let i = 0; i < n; i++) if (group[i] === 2 || group[i] === 3) top[group[i]] = Math.max(top[group[i]], body[i * 3 + 1]);
    for (let i = 0; i < n; i++) if (group[i] === 2 || group[i] === 3) {
      const t = Math.min(1, Math.max(0, (top[group[i]] - body[i * 3 + 1]) / (H * 0.13))), e = loose ? 1.3 + 1.7 * t : boxy ? 1.1 + 2.6 * t * t : ease[2];
      for (let k = 0; k < 3; k++) out[i * 3 + k] = body[i * 3 + k] + nrm[i * 3 + k] * e;
    }
  }
  // Smooth the offset from the body over the garment surface, so the cloth reads as one soft layer.
  {
    const gf = d.get(tee ? 'tee.faces' : 'jeans.faces') as Uint16Array, nb: number[][] = [];
    for (let t = 0; t < gf.length; t += 3) for (let a = 0; a < 3; a++) { const i = gf[t + a], j = gf[t + ((a + 1) % 3)]; (nb[i] ??= []).push(j); (nb[j] ??= []).push(i); }
    let disp = new Float32Array(out.length); for (let i = 0; i < out.length; i++) disp[i] = out[i] - body[i];
    for (let it = 0; it < 10; it++) {
      const nd = Float32Array.from(disp);
      nb.forEach((list, i) => { if (!list) return; for (let k = 0; k < 3; k++) { let sum = 0; for (const j of list) sum += disp[j * 3 + k]; nd[i * 3 + k] = 0.5 * disp[i * 3 + k] + 0.5 * (sum / list.length); } });
      // never let smoothing pull cloth inside the body
      nb.forEach((list, i) => { if (!list) return; const before = Math.hypot(disp[i * 3], disp[i * 3 + 2]), after = Math.hypot(nd[i * 3], nd[i * 3 + 2]); if (after < 0.25 && before >= 0.25) { const f = 0.25 / (after || 1); nd[i * 3] *= f; nd[i * 3 + 2] *= f; } });
      disp = nd;
    }
    nb.forEach((list, i) => { if (list) for (let k = 0; k < 3; k++) out[i * 3 + k] = body[i * 3 + k] + disp[i * 3 + k]; });
  }
  // Smoothing the offset brings back the body's small bumps; the tee is held out to its own line again afterwards.
  if (tee) for (let i = 0; i < n; i++) if (group[i] === 1 && line[i * 3 + 2]) {
    const [x0, z0, r0] = [line[i * 3], line[i * 3 + 1], line[i * 3 + 2]], dx = out[i * 3] - x0, dz = out[i * 3 + 2] - z0, r = Math.hypot(dx, dz) || 1e-3;
    const k = (loose ? r0 : smax(r, r0, 0.6)) / r; // loose: exactly on its own smooth line out[i * 3] = x0 + dx * k; out[i * 3 + 2] = z0 + dz * k;
  }
  // Straight hems: the last row of a tee and the ankles of jeans are cut level rather than following the mesh's steps.
  // The tee's open edge itself is set on the line too, or its zigzag shows the inside.
  if (tee) {
    const gf = d.get('tee.faces') as Uint16Array, edges = new Map<number, number>();
    for (let t = 0; t < gf.length; t += 3) for (let a = 0; a < 3; a++) { const i = gf[t + a], j = gf[t + ((a + 1) % 3)], key = Math.min(i, j) * n + Math.max(i, j); edges.set(key, (edges.get(key) ?? 0) + 1); }
    edges.forEach((c, key) => {
      if (c !== 1) return;
      for (const i of [Math.floor(key / n), key % n]) if (group[i] === 1 && out[i * 3 + 1] < hemY + H * 0.06) out[i * 3 + 1] = hemY + H * 0.015;
    });
    // the neckline: smoothed along its own edge, so it reads as a clean rib rather than a zigzag
    const ring = new Map<number, number[]>();
    edges.forEach((c, key) => {
      if (c !== 1) return;
      const i = Math.floor(key / n), j = key % n;
      if (group[i] !== 1 || group[j] !== 1 || out[i * 3 + 1] < hemY + H * 0.08 || out[j * 3 + 1] < hemY + H * 0.08) return; // the neckline only: sleeve ends stay open
      (ring.get(i) ?? ring.set(i, []).get(i)!).push(j); (ring.get(j) ?? ring.set(j, []).get(j)!).push(i);
    });
    for (let it = 0; it < 8; it++) {
      const next = new Map<number, number[]>();
      ring.forEach((nb, i) => next.set(i, [0, 1, 2].map((k) => 0.5 * out[i * 3 + k] + 0.5 * nb.reduce((t, j) => t + out[j * 3 + k], 0) / nb.length)));
      next.forEach((p, i) => out.set(p, i * 3));
    }
  }
  for (let i = 0; i < n; i++) {
    if (tee && group[i] === 1 && out[i * 3 + 1] < hemY + H * 0.015) out[i * 3 + 1] = hemY + H * 0.015;
    if (!tee && group[i] && out[i * 3 + 1] < hemY + H * 0.015) out[i * 3 + 1] = hemY + H * 0.015;
  }
  // which fit note each vertex shows on the fit map: jeans waistband rows use the waist note, the rest the hip note
  const note = new Uint8Array(n);
  if (!tee) for (let i = 0; i < n; i++) if (group[i] && body[i * 3 + 1] < H * 0.55) note[i] = 1;
  return { positions: out, faces: d.get(tee ? 'tee.faces' : 'jeans.faces') as Uint16Array, notes, note };
}

export function normals(p: Float32Array, f: Uint16Array | Uint32Array) {
  const n = new Float32Array(p.length);
  for (let t = 0; t < f.length; t += 3) {
    const a = f[t] * 3, b = f[t + 1] * 3, c = f[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += x; n[i + 1] += y; n[i + 2] += z; }
  }
  // outward: the base mesh may wind either way, so check against the centre
  let dot = 0; for (let i = 0; i < p.length; i += 3) dot += n[i] * p[i] + n[i + 2] * p[i + 2];
  const sign = dot < 0 ? -1 : 1;
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] *= sign / l; n[i + 1] *= sign / l; n[i + 2] *= sign / l; }
  return n;
}

/**
 * One round of Loop subdivision for a dressed garment: four smooth triangles for each one, so the cloth's outline and
 * shading are curved rather than faceted, with open edges (neckline, sleeve ends, hem) kept as clean curves.
 * Per-vertex labels (garment part) are carried over to the new points. Positions are indexed as before, then new points.
 */
export function refine(p: Float32Array, faces: Uint16Array | Uint32Array, labels: Uint8Array) {
  const n0 = p.length / 3, edgeOf = new Map<number, number>(), opp = new Map<number, number[]>(), nb = new Map<number, Set<number>>();
  const key = (a: number, b: number) => Math.min(a, b) * n0 + Math.max(a, b);
  for (let f = 0; f < faces.length; f += 3) for (let k = 0; k < 3; k++) {
    const a = faces[f + k], b = faces[f + ((k + 1) % 3)], c = faces[f + ((k + 2) % 3)], e = key(a, b);
    (opp.get(e) ?? opp.set(e, []).get(e)!).push(c);
    (nb.get(a) ?? nb.set(a, new Set()).get(a)!).add(b); (nb.get(b) ?? nb.set(b, new Set()).get(b)!).add(a);
  }
  const extra: number[] = [], lab: number[] = [];
  opp.forEach((o, e) => {
    const a = Math.floor(e / n0), b = e % n0, at = n0 + extra.length / 3;
    for (let k = 0; k < 3; k++) extra.push(o.length === 2 ? 0.375 * (p[a * 3 + k] + p[b * 3 + k]) + 0.125 * (p[o[0] * 3 + k] + p[o[1] * 3 + k]) : 0.5 * (p[a * 3 + k] + p[b * 3 + k]));
    lab.push(labels[a] === labels[b] ? labels[a] : Math.min(labels[a] || 99, labels[b] || 99) % 99);
    edgeOf.set(e, at);
  });
  const out = new Float32Array(p.length + extra.length); out.set(p); out.set(extra, p.length);
  // move the original points: boundary ones along their edge only, inner ones towards their ring
  nb.forEach((ring, v) => {
    const bnd = [...ring].filter((u) => opp.get(key(u, v))!.length === 1);
    if (bnd.length === 2) { for (let k = 0; k < 3; k++) out[v * 3 + k] = 0.75 * p[v * 3 + k] + 0.125 * (p[bnd[0] * 3 + k] + p[bnd[1] * 3 + k]); return; }
    if (bnd.length) return;
    const m = ring.size, beta = m > 3 ? 3 / (8 * m) : 3 / 16;
    for (let k = 0; k < 3; k++) { let s = 0; ring.forEach((u) => { s += p[u * 3 + k]; }); out[v * 3 + k] = (1 - m * beta) * p[v * 3 + k] + beta * s; }
  });
  const idx = new (out.length / 3 > 65535 ? Uint32Array : Uint16Array)(faces.length * 4);
  for (let f = 0, o = 0; f < faces.length; f += 3) {
    const [a, b, c] = [faces[f], faces[f + 1], faces[f + 2]], ab = edgeOf.get(key(a, b))!, bc = edgeOf.get(key(b, c))!, ca = edgeOf.get(key(c, a))!;
    idx.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], o); o += 12;
  }
  const L = new Uint8Array(out.length / 3); L.set(labels); L.set(lab, n0);
  return { positions: out, faces: idx, labels: L };
}
