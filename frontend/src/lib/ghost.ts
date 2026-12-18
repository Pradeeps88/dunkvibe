// Ghost mannequin: the clothes stand on an invisible body, dressed in real cloth from a studio photo of the outfit
// (folds, wash, seams and stitching). The photo is laid onto the 3D tee and jeans part by part (torso, sleeves, seat,
// each leg), row by row, so it follows the garment whatever the shopper's size. The front takes the photo; the back
// takes a copy without the fly, label and logo.

type Span = [number, number] | null;
export type GhostRef = {
  w: number; h: number; x0: number; teeTop: number; jeansTop: number; jeansOff: number;
  tee: { top: number; arm: number; sleeveTop: number; sleeveHem: number; hem: number };
  jeans: { top: number; crotch: number; hem: number };
  denim: [number, number, number];
  rows: { tee: [number, Span, Span, Span][]; jeans: [number, Span, Span, Span][] };
};

/** A shop photo of one tee colour: where it sits in its own picture, its rows, and where the print is. */
export type TeeRef = {
  x0: number; y0: number; w: number; h: number;
  tee: { top: number; arm: number; sleeveTop: number; sleeveHem: number; hem: number };
  print: [number, number] | null; printSize?: [number, number] | null; inside: [number, number, number];
  rows: [number, Span, Span, Span][];
};

/** A shop photo of one jeans style: where it sits in its own picture, its rows (whole span and each leg). */
export type JeansRef = {
  x0: number; y0: number; w: number; h: number;
  jeans: { top: number; crotch: number; hem: number };
  denim: [number, number, number]; inside: [number, number, number];
  rows: [number, Span, Span, Span][];
};

let jeansRefs: Promise<Record<string, JeansRef>> | null = null;
export function loadJeans(): Promise<Record<string, JeansRef>> {
  if (!jeansRefs) jeansRefs = fetch('/fit3d/jeans.json').then((r) => { if (!r.ok) throw new Error('jeans'); return r.json(); }).catch((e) => { jeansRefs = null; throw e; });
  return jeansRefs;
}

let tees: Promise<Record<string, TeeRef>> | null = null;
export function loadTees(): Promise<Record<string, TeeRef>> {
  if (!tees) tees = fetch('/fit3d/tees.json').then((r) => { if (!r.ok) throw new Error('tees'); return r.json(); }).catch((e) => { tees = null; throw e; });
  return tees;
}

let ref: Promise<GhostRef> | null = null;
export function loadGhost(): Promise<GhostRef> {
  if (!ref) ref = fetch('/fit3d/ghost.json').then((r) => { if (!r.ok) throw new Error('ghost'); return r.json(); }).catch((e) => { ref = null; throw e; });
  return ref;
}

/** Piecewise-linear map through matching knots (mesh heights falling, photo rows rising). */
const through = (y: number, mesh: number[], photo: number[]) => {
  for (let k = 0; k < mesh.length - 1; k++) if (y >= mesh[k + 1] || k === mesh.length - 2) {
    const t = (mesh[k] - y) / ((mesh[k] - mesh[k + 1]) || 1);
    return photo[k] + Math.max(k ? 0 : -0.15, Math.min(k === mesh.length - 2 ? 1.05 : 1, t)) * (photo[k + 1] - photo[k]);
  }
  return photo[0];
};

/** Nearest photo row of a table at or around y. */
function rowAt<T extends [number, ...unknown[]]>(rows: T[], y: number): T {
  let lo = 0, hi = rows.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m][0] < y) lo = m + 1; else hi = m; }
  return rows[lo];
}

/** Width of the cloth by height: min and max x in 2 cm bins, gaps filled and smoothed so the photo doesn't jitter. */
function spans(p: Float32Array, idx: number[], abs = false) {
  const B = 2; let y0 = Infinity, y1 = -Infinity;
  for (const i of idx) { y0 = Math.min(y0, p[i * 3 + 1]); y1 = Math.max(y1, p[i * 3 + 1]); }
  const nb = Math.max(1, Math.ceil((y1 - y0) / B) + 1), lo = new Float32Array(nb).fill(Infinity), hi = new Float32Array(nb).fill(-Infinity);
  for (const i of idx) { const b = Math.min(nb - 1, Math.floor((p[i * 3 + 1] - y0) / B)), x = abs ? Math.abs(p[i * 3]) : p[i * 3]; lo[b] = Math.min(lo[b], x); hi[b] = Math.max(hi[b], x); }
  for (let b = 0; b < nb; b++) if (!isFinite(lo[b])) { let k = 1; while (k < nb && !isFinite(lo[b - k] ?? NaN) && !isFinite(lo[b + k] ?? NaN)) k++; const s = isFinite(lo[b - k] ?? NaN) ? b - k : b + k; lo[b] = lo[s]; hi[b] = hi[s]; }
  const sm = (a: Float32Array) => a.map((_, b) => { let t = 0, c = 0; for (let k = -2; k <= 2; k++) if (b + k >= 0 && b + k < nb) { t += a[b + k]; c++; } return t / c; });
  // widen to the neighbours' extremes first, so smoothing never pulls the edge inside the cloth (that would pin the
  // sides to the photo's last column, which shows as streaks)
  const ext = (a: Float32Array, f: (x: number, y: number) => number) => a.map((v, b) => { for (let k = -2; k <= 2; k++) if (b + k >= 0 && b + k < nb) v = f(v, a[b + k]); return v; });
  const L = sm(ext(lo, Math.min)), R = sm(ext(hi, Math.max));
  return (y: number): [number, number] => {
    const f = Math.max(0, Math.min(nb - 1.001, (y - y0) / B - 0.5)), b = Math.floor(f), t = f - b, b2 = Math.min(nb - 1, b + 1);
    return [L[b] * (1 - t) + L[b2] * t, R[b] * (1 - t) + R[b2] * t];
  };
}

/** Across the cloth, 0..1. The photo is flat, the cloth is round: spread it by angle round the body, so the sides take
 *  their share of the photo instead of its last column stretched thin. */
const frac = (x: number, s: [number, number]) => {
  const t = Math.max(-1, Math.min(1, (2 * (x - s[0])) / ((s[1] - s[0]) || 1) - 1));
  return 0.5 + 0.5 * (0.4 * t + 0.6 * (Math.asin(t) * 2) / Math.PI);
};

/**
 * UVs into the ghost atlas for a dressed garment, and its faces split into those seen from the front (photo) and the
 * back (the cleaned copy). `outward` says which way the faces wind, so the inside can be drawn darker.
 */
export function ghostUV(g: GhostRef, p: Float32Array, faces: Uint16Array | Uint32Array, group: Uint8Array, kind: 'tee' | 'jeans', shop?: TeeRef, jshop?: JeansRef) {
  const n = p.length / 3, uv = new Float32Array(n * 2), used = new Uint8Array(n);
  for (const i of faces) used[i] = 1;
  const all: number[] = []; for (let i = 0; i < n; i++) if (used[i]) all.push(i);
  // the tee from its own shop photo when there is one, else from the outfit photo's atlas
  const T = kind === 'tee' && shop ? { tee: shop.tee, rows: shop.rows } : { tee: g.tee, rows: g.rows.tee };
  const set = (i: number, px: number, py: number) => {
    if (kind === 'tee' && shop) { uv[i * 2] = (px - shop.x0) / shop.w; uv[i * 2 + 1] = 1 - (py - shop.y0) / shop.h; return; }
    if (kind === 'jeans' && jshop) { uv[i * 2] = (px - jshop.x0) / jshop.w; uv[i * 2 + 1] = 1 - (py - jshop.y0) / jshop.h; return; }
    uv[i * 2] = (px - g.x0) / g.w;
    uv[i * 2 + 1] = 1 - (kind === 'tee' ? py - g.teeTop : py - g.jeansTop + g.jeansOff) / g.h;
  };
  const yOf = (i: number) => p[i * 3 + 1];
  if (kind === 'tee') {
    const torso = all.filter((i) => group[i] === 1), sleeves = [2, 3].map((k) => all.filter((i) => group[i] === k));
    const top = Math.max(...torso.map(yOf)), hem = Math.min(...torso.map(yOf));
    const sHem = sleeves.filter((s) => s.length).map((s) => Math.min(...s.map(yOf)));
    const armY = sHem.length ? sHem.reduce((a, b) => a + b) / sHem.length : top - (top - hem) * 0.56;
    const ts = spans(p, torso);
    for (const i of torso) {
      const py = through(yOf(i), [top, armY, hem], [T.tee.top, T.tee.sleeveHem, T.tee.hem]);
      // keep clear of the photo's armhole: its seam and drag folds would read as curves across the chest
      const t = rowAt(T.rows, py)[1]!, m = py < T.tee.sleeveHem + 40 ? 0.08 : 0.03;
      set(i, t[0] + (m + (1 - 2 * m) * frac(p[i * 3], ts(yOf(i)))) * (t[1] - t[0]), py);
    }
    for (const s of sleeves) {
      if (!s.length) continue;
      const right = s.reduce((a, i) => a + p[i * 3], 0) > 0, sTop = Math.max(...s.map(yOf)), sBot = Math.min(...s.map(yOf)), ss = spans(p, s, true);
      for (const i of s) {
        const py = through(yOf(i), [sTop, sBot], [T.tee.sleeveTop, T.tee.sleeveHem]);
        const r = rowAt(T.rows, Math.min(py, T.tee.sleeveHem - 6)), seg = (right ? r[3] : r[2]) ?? r[1]!, f = frac(Math.abs(p[i * 3]), ss(yOf(i)));
        set(i, right ? seg[0] + f * (seg[1] - seg[0]) : seg[1] - f * (seg[1] - seg[0]), py);
      }
    }
  } else {
    const top = Math.max(...all.map(yOf)), hem = Math.min(...all.map(yOf));
    // the crotch: the highest height below which no cloth crosses the middle
    let mid = 0; for (const i of all) mid += p[i * 3]; mid /= all.length;
    const crosses = new Set<number>(); for (const i of all) if (Math.abs(p[i * 3] - mid) < 1) crosses.add(Math.round(yOf(i)));
    let crotch = Math.round(hem); while (crotch < top && !crosses.has(crotch)) crotch++;
    const J = jshop ? { jeans: jshop.jeans, rows: jshop.rows } : { jeans: g.jeans, rows: g.rows.jeans };
    const whole = spans(p, all), legs = [all.filter((i) => p[i * 3] < mid), all.filter((i) => p[i * 3] >= mid)].map((s) => spans(p, s));
    for (const i of all) {
      const y = yOf(i), py = through(y, [top, crotch, hem], [J.jeans.top, J.jeans.crotch, J.jeans.hem]), r = rowAt(J.rows, py);
      const right = p[i * 3] >= mid;
      if (y >= crotch || !r[2]) {
        const s = r[1]!, w = whole(y);
        if (y >= crotch) { set(i, s[0] + frac(p[i * 3], w) * (s[1] - s[0]), py); continue; }
        const c = (s[0] + s[1]) / 2, f = frac(p[i * 3], legs[right ? 1 : 0](y)); // photo not split yet: half each
        set(i, right ? c + f * (s[1] - c) : s[0] + f * (c - s[0]), py); continue;
      }
      const s = (right ? r[3] : r[2])!;
      set(i, s[0] + frac(p[i * 3], legs[right ? 1 : 0](y)) * (s[1] - s[0]), py);
    }
  }
  // which way the faces wind: outward if most normals point away from the middle
  let mx = 0, mz = 0; for (const i of all) { mx += p[i * 3]; mz += p[i * 3 + 2]; } mx /= all.length; mz /= all.length;
  let out = 0; const fn: [number, number][] = [];
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
    const cx = (p[a] + p[b] + p[c]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    out += Math.sign(nx * (cx - mx) + nz * (cz - mz)); fn.push([nx, nz]);
  }
  const outward = out >= 0, front: number[] = [], back: number[] = [];
  fn.forEach(([, nz], k) => ((outward ? nz : -nz) >= 0 ? front : back).push(faces[k * 3], faces[k * 3 + 1], faces[k * 3 + 2]));
  const I = p.length / 3 > 65535 ? Uint32Array : Uint16Array;
  return { uv, front: I.from(front), back: I.from(back), outward };
}

/**
 * Sides: the photo's edge has nothing to give side-on, so a strip of the same cloth fades in over it as the
 * cloth turns away (by the smooth normals, so there is no hard line). Returns the faces it covers, UVs and opacity.
 */
export function sideCover(p: Float32Array, faces: Uint16Array | Uint32Array, vn: Float32Array, tile = [12.5, 65], only?: (i: number) => boolean) {
  const n = p.length / 3, uv = new Float32Array(n * 2), alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = p[i * 3 + 2] / tile[0]; uv[i * 2 + 1] = p[i * 3 + 1] / tile[1];
    const x = Math.abs(vn[i * 3]) / (Math.hypot(vn[i * 3], vn[i * 3 + 2]) || 1), t = Math.max(0, Math.min(1, (x - 0.72) / 0.22));
    alpha[i] = only && !only(i) ? 0 : t * t * (3 - 2 * t);
  }
  const keep: number[] = [];
  for (let f = 0; f < faces.length; f += 3) if (alpha[faces[f]] + alpha[faces[f + 1]] + alpha[faces[f + 2]] > 0) keep.push(faces[f], faces[f + 1], faces[f + 2]);
  return { uv, alpha, faces: (n > 65535 ? Uint32Array : Uint16Array).from(keep) };
}
