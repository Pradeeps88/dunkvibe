// Lays a picture of a garment (a frame of its product video) onto the 3D garment, part by part and row by row, so the
// picture follows the garment at any size: torso and sleeves for a tee, seat and each leg for jeans. A view from the
// back is mirrored (the wearer's left is on the picture's left), so it lines up with the back of the 3D garment.
import type { JeansRef, TeeRef } from '@/lib/ghost';

type Idx = Uint16Array | Uint32Array;

/** Piecewise-linear map through matching knots (mesh heights falling, picture rows rising). */
const through = (y: number, mesh: number[], pic: number[]) => {
  for (let k = 0; k < mesh.length - 1; k++) if (y >= mesh[k + 1] || k === mesh.length - 2) {
    const t = (mesh[k] - y) / ((mesh[k] - mesh[k + 1]) || 1);
    return pic[k] + Math.max(k ? 0 : -0.15, Math.min(k === mesh.length - 2 ? 1.05 : 1, t)) * (pic[k + 1] - pic[k]);
  }
  return pic[0];
};

function rowAt<T extends [number, ...unknown[]]>(rows: T[], y: number): T {
  let lo = 0, hi = rows.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m][0] < y) lo = m + 1; else hi = m; }
  return rows[lo];
}

/** Width of the cloth by height (2 cm bins, gaps filled, widened to the neighbours' extremes, then smoothed). */
function spans(X: (i: number) => number, p: Float32Array, idx: number[]) {
  const B = 2; let y0 = Infinity, y1 = -Infinity;
  for (const i of idx) { y0 = Math.min(y0, p[i * 3 + 1]); y1 = Math.max(y1, p[i * 3 + 1]); }
  const nb = Math.max(1, Math.ceil((y1 - y0) / B) + 1), lo = new Float32Array(nb).fill(Infinity), hi = new Float32Array(nb).fill(-Infinity);
  for (const i of idx) { const b = Math.min(nb - 1, Math.floor((p[i * 3 + 1] - y0) / B)), x = X(i); lo[b] = Math.min(lo[b], x); hi[b] = Math.max(hi[b], x); }
  for (let b = 0; b < nb; b++) if (!isFinite(lo[b])) { let k = 1; while (k < nb && !isFinite(lo[b - k] ?? NaN) && !isFinite(lo[b + k] ?? NaN)) k++; const s = isFinite(lo[b - k] ?? NaN) ? b - k : b + k; lo[b] = lo[s]; hi[b] = hi[s]; }
  const sm = (a: Float32Array) => a.map((_, b) => { let t = 0, c = 0; for (let k = -2; k <= 2; k++) if (b + k >= 0 && b + k < nb) { t += a[b + k]; c++; } return t / c; });
  const ext = (a: Float32Array, f: (x: number, y: number) => number) => a.map((v, b) => { for (let k = -2; k <= 2; k++) if (b + k >= 0 && b + k < nb) v = f(v, a[b + k]); return v; });
  const L = sm(ext(lo, Math.min)), R = sm(ext(hi, Math.max));
  return (y: number): [number, number] => {
    const f = Math.max(0, Math.min(nb - 1.001, (y - y0) / B - 0.5)), b = Math.floor(f), t = f - b, b2 = Math.min(nb - 1, b + 1);
    return [L[b] * (1 - t) + L[b2] * t, R[b] * (1 - t) + R[b2] * t];
  };
}

/** Across the cloth, 0..1, spread by angle round the body so the sides take their share of the picture. */
const frac = (x: number, s: [number, number]) => {
  const t = Math.max(-1, Math.min(1, (2 * (x - s[0])) / ((s[1] - s[0]) || 1) - 1));
  return 0.5 + 0.5 * (0.4 * t + 0.6 * (Math.asin(t) * 2) / Math.PI);
};

/** Picture coordinates for every vertex the faces use. `mirror`: the picture is a view from behind. */
export function photoUV(p: Float32Array, faces: Idx, group: Uint8Array, kind: 'tee' | 'jeans', ref: TeeRef | JeansRef, mirror = false) {
  const n = p.length / 3, uv = new Float32Array(n * 2), used = new Uint8Array(n);
  for (const i of faces) used[i] = 1;
  const all: number[] = []; for (let i = 0; i < n; i++) if (used[i]) all.push(i);
  const X = (i: number) => (mirror ? -p[i * 3] : p[i * 3]), yOf = (i: number) => p[i * 3 + 1];
  const set = (i: number, px: number, py: number) => { uv[i * 2] = (px - ref.x0) / ref.w; uv[i * 2 + 1] = 1 - (py - ref.y0) / ref.h; };
  if (kind === 'tee') {
    const T = ref as TeeRef;
    const torso = all.filter((i) => group[i] === 1), sleeves = [2, 3].map((k) => all.filter((i) => group[i] === k));
    const top = Math.max(...torso.map(yOf)), hem = Math.min(...torso.map(yOf));
    const sHem = sleeves.filter((s) => s.length).map((s) => Math.min(...s.map(yOf)));
    const armY = sHem.length ? sHem.reduce((a, b) => a + b) / sHem.length : top - (top - hem) * 0.56;
    const ts = spans(X, p, torso);
    for (const i of torso) {
      const py = through(yOf(i), [top, armY, hem], [T.tee.top, T.tee.sleeveHem, T.tee.hem]);
      const t = rowAt(T.rows, py)[1]!, m = py < T.tee.sleeveHem + 40 ? 0.08 : 0.03; // clear of the armhole's seam
      set(i, t[0] + (m + (1 - 2 * m) * frac(X(i), ts(yOf(i)))) * (t[1] - t[0]), py);
    }
    for (const s of sleeves) {
      if (!s.length) continue;
      const right = s.reduce((a, i) => a + X(i), 0) > 0, sTop = Math.max(...s.map(yOf)), sBot = Math.min(...s.map(yOf));
      const ss = spans((i) => Math.abs(p[i * 3]), p, s);
      for (const i of s) {
        // from a little below the shoulder point, where the sleeve in the picture has width of its own
        const py = through(yOf(i), [sTop, sBot], [T.tee.sleeveTop + (T.tee.arm - T.tee.sleeveTop) * 0.3, T.tee.sleeveHem]);
        const r = rowAt(T.rows, Math.min(py, T.tee.sleeveHem - 6)), seg = (right ? r[3] : r[2]) ?? r[1]!, f = frac(Math.abs(p[i * 3]), ss(yOf(i)));
        set(i, right ? seg[0] + f * (seg[1] - seg[0]) : seg[1] - f * (seg[1] - seg[0]), py);
      }
    }
  } else {
    const J = ref as JeansRef;
    const top = Math.max(...all.map(yOf)), hem = Math.min(...all.map(yOf));
    let mid = 0; for (const i of all) mid += X(i); mid /= all.length;
    const crosses = new Set<number>(); for (const i of all) if (Math.abs(X(i) - mid) < 1) crosses.add(Math.round(yOf(i)));
    let crotch = Math.round(hem); while (crotch < top && !crosses.has(crotch)) crotch++;
    const whole = spans(X, p, all), legs = [all.filter((i) => X(i) < mid), all.filter((i) => X(i) >= mid)].map((s) => spans(X, p, s));
    for (const i of all) {
      const y = yOf(i), py = through(y, [top, crotch, hem], [J.jeans.top, J.jeans.crotch, J.jeans.hem]), r = rowAt(J.rows, py), right = X(i) >= mid;
      if (y >= crotch || !r[2]) {
        const s = r[1]!, w = whole(y);
        if (y >= crotch) { set(i, s[0] + frac(X(i), w) * (s[1] - s[0]), py); continue; }
        const c = (s[0] + s[1]) / 2, f = frac(X(i), legs[right ? 1 : 0](y));
        set(i, right ? c + f * (s[1] - c) : s[0] + f * (c - s[0]), py); continue;
      }
      const s = (right ? r[3] : r[2])!;
      set(i, s[0] + frac(X(i), legs[right ? 1 : 0](y)) * (s[1] - s[0]), py);
    }
  }
  return uv;
}

/** Splits faces into those facing forward and backward, and says which way the mesh winds (for its inside). */
export function splitFaces(p: Float32Array, faces: Idx) {
  const used = new Uint8Array(p.length / 3); for (const i of faces) used[i] = 1;
  let mx = 0, mz = 0, m = 0; for (let i = 0; i < used.length; i++) if (used[i]) { mx += p[i * 3]; mz += p[i * 3 + 2]; m++; } mx /= m || 1; mz /= m || 1;
  let out = 0; const nzs: number[] = [];
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
    const cx = (p[a] + p[b] + p[c]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    out += Math.sign(nx * (cx - mx) + nz * (cz - mz)); nzs.push(nz);
  }
  const outward = out >= 0, front: number[] = [], back: number[] = [];
  nzs.forEach((nz, k) => ((outward ? nz : -nz) >= 0 ? front : back).push(faces[k * 3], faces[k * 3 + 1], faces[k * 3 + 2]));
  const I = p.length / 3 > 65535 ? Uint32Array : Uint16Array;
  return { front: I.from(front), back: I.from(back), outward };
}
