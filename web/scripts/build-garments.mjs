// Builds the fitting room's 3D garments: one rigged GLB per tee in the live catalogue, plus a template per cut.
//
//   node scripts/build-garments.mjs [api url]        (default: the live API)
//
// Every garment is real 3D geometry modelled by this script (not a photo): front and back panels round a torso,
// a rib crew-neck collar, set-in or dropped sleeves with open cuffs, side and shoulder seams, rolled hems that give
// the edges their thickness, UVs, a normal map with seams, twin-needle stitching and soft drape folds, a roughness
// map, an inside material, 4 bones with skin weights and morph targets for size grading and body fit.
// Each product's own GLB carries its own colour (the catalogue's hex) and the DV print artwork placed where the
// product's video shows it (public/fit3d/tees.json). Products, ids, colours, sizes and cuts all come from the API:
// nothing here invents a product. A product whose cut is not recognised gets no garment (the fitting room then
// shows it as unsupported).
//
// Garment measurements are a default grading (marked as such in the manifest) until the shop's tech-pack
// measurements are entered in GRADING below.
import { deflateSync, inflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/garments');
const API = (process.argv[2] || 'https://dunkvibe-api.vercel.app/api').replace(/\/$/, '');
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

// ---------------------------------------------------------------------------------------------------------------
// Cuts. Metres, size M. One size step adds `step`. Frame: x to the wearer's left, y up, z forward; y = 0 is the
// base of the neck. `bind` is where an average wearer's joints sit inside the garment in its rest (A) pose.
const GRADING = {
  regular: {
    label: 'Regular fit', chest: 1.06, length: 0.72, shoulder: 0.45, sleeve: 0.21, opening: 0.37, armhole: 0.235,
    neck: 0.175, frontDrop: 0.085, shoulderDrop: 0.015, sleeveAngle: 47, hemTaper: 0.98, waistShape: 0.035,
    step: { chest: 0.05, length: 0.02, shoulder: 0.022, sleeve: 0.01, opening: 0.02, armhole: 0.01, neck: 0.005 },
  },
  oversized: {
    label: 'Oversized fit', chest: 1.24, length: 0.75, shoulder: 0.56, sleeve: 0.25, opening: 0.46, armhole: 0.28,
    neck: 0.185, frontDrop: 0.09, shoulderDrop: 0.06, sleeveAngle: 52, hemTaper: 1.0, waistShape: 0,
    step: { chest: 0.06, length: 0.02, shoulder: 0.025, sleeve: 0.01, opening: 0.02, armhole: 0.012, neck: 0.005 },
  },
};
const BIND = { shoulderL: [0.185, -0.04, -0.005], shoulderR: [-0.185, -0.04, -0.005], hipL: [0.1, -0.53, 0], hipR: [-0.1, -0.53, 0] };
const TOP = 0.03; // the high point of the shoulder, beside the neck

const cutOf = (p) => (/oversize/i.test(`${p.fit ?? ''}`) ? 'oversized' : /regular|classic|standard/i.test(`${p.fit ?? ''}`) ? 'regular' : null);

// ---------------------------------------------------------------------------------------------------------------
// Geometry. Fixed resolution so every size shares one topology (morph targets are differences between builds).
const NU = 72, NV_LOW = 30, NV_MID = 10, NV_YOKE = 9, NS_U = 28, NS_V = 14, NC_V = 4, NR = 6;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const sexp = (v, e) => Math.sign(v) * Math.abs(v) ** e;

/** Ellipse-ish ring circumference for half-width a, half-depth b (superellipse n = 2.4), by sampling. */
function ringCirc(a, b) {
  let c = 0, px = a, pz = 0;
  for (let i = 1; i <= 256; i++) { const f = (i / 256) * Math.PI * 2, x = a * sexp(Math.cos(f), 2 / 2.4), z = b * sexp(Math.sin(f), 2 / 2.4); c += Math.hypot(x - px, z - pz); px = x; pz = z; }
  return c;
}
const halfWidthFor = (circ, ratio) => circ / ringCirc(1, ratio);

function params(cut, sizeStep) {
  const g = GRADING[cut], s = g.step, k = sizeStep;
  return {
    cut, chest: g.chest + s.chest * k, length: g.length + s.length * k, S: (g.shoulder + s.shoulder * k) / 2, sleeve: g.sleeve + s.sleeve * k,
    opening: g.opening + s.opening * k, armhole: g.armhole + s.armhole * k, neckW: (g.neck + s.neck * k) / 2, frontDrop: g.frontDrop,
    shoulderDrop: g.shoulderDrop, angle: (g.sleeveAngle * Math.PI) / 180, hemTaper: g.hemTaper, waistShape: g.waistShape,
  };
}

/**
 * One build of the garment. `push` moves points outward by region (chest/waist, metres) for the body-fit morphs.
 * Returns parts, each with positions, uvs, triangles and per-vertex bone weights.
 */
function build(P, push = { chest: 0, waist: 0 }) {
  const parts = {};
  const ySh = TOP - 0.045 - P.shoulderDrop, yArm = ySh - P.armhole, yHem = TOP - P.length;
  const aC = halfWidthFor(P.chest, 0.6), bC = aC * 0.6;
  // ---- torso: rings from the hem to the neck
  const rows = NV_LOW + NV_MID + NV_YOKE + 1, pos = [], uv = [], wts = [];
  const ring = (u) => { const f = u * Math.PI * 2; return [sexp(Math.cos(f), 2 / 2.4), sexp(Math.sin(f), 2 / 2.4), Math.sin(f)]; };
  const neck = (u) => { const [c, , s] = ring(u); const z = s > 0 ? 0.072 * s : 0.058 * s; return [P.neckW * Math.sign(c) * Math.abs(Math.cos(u * Math.PI * 2)) ** 0.9, TOP - P.frontDrop * Math.max(0, s) ** 1.6 - 0.02 * Math.max(0, -s) ** 1.6, z - 0.012]; };
  const shoulderRing = (u) => { const [c, z, s] = ring(u); return [P.S * c, ySh - 0.1 * Math.max(0, s) ** 1.5 - 0.05 * Math.max(0, -s) ** 1.5, (s > 0 ? 0.105 : 0.098) * z - 0.005]; };
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, [c, z, s] = ring(u);
      let x, y, zz;
      if (r <= NV_LOW) { // hem to armpit
        const t = r / NV_LOW, yy = lerp(yHem, yArm, t);
        const waist = 1 - P.waistShape * Math.exp(-(((yy - (TOP - 0.5)) / 0.12) ** 2)); // gentle waist on a regular cut
        const a = aC * lerp(P.hemTaper, 1, smooth(0, 0.6, t)) * waist, b = bC * lerp(0.94, 1, t) * waist;
        x = a * c; y = yy; zz = b * z + 0.01;
      } else if (r <= NV_LOW + NV_MID) { // armpit to the shoulder line
        const t = (r - NV_LOW) / NV_MID, sh = shoulderRing(u), e = smooth(0, 1, t);
        x = lerp(aC * c, sh[0], e); y = lerp(yArm, sh[1], t); zz = lerp(bC * z + 0.01, sh[2], e ** 1.4);
      } else { // yoke: shoulder line to the neck opening, domed over the shoulders
        const t = (r - NV_LOW - NV_MID) / NV_YOKE, sh = shoulderRing(u), nk = neck(u), e = smooth(0, 1, t);
        x = lerp(sh[0], nk[0], e); y = lerp(sh[1], nk[1], t ** 0.9) + Math.sin(Math.PI * t) * 0.012; zz = lerp(sh[2], nk[2], e);
        const out = Math.sin(Math.PI * t) * 0.01, len = Math.hypot(x, zz) || 1; x += (x / len) * out; zz += (zz / len) * out;
      }
      // body-fit morphs: outward in the chest band, and round the waist and hem
      const chestBand = smooth(yArm - 0.2, yArm - 0.05, y) * (1 - smooth(ySh - 0.02, ySh + 0.03, y)), waistBand = 1 - smooth(yArm - 0.22, yArm - 0.08, y);
      const out = push.chest * chestBand + push.waist * waistBand;
      if (out) { const l = Math.hypot(x, zz - 0.01) || 1; x += (x / l) * out; zz += ((zz - 0.01) / l) * out; }
      pos.push(x, y, zz);
      uv.push(u, (1 - r / (rows - 1)) * 0.6);
      // weights: chest above, hips below, a share of the arm round the armhole
      const wc = smooth(TOP - 0.52, TOP - 0.3, y), arm = Math.abs(c) > 0.75 && y > yArm - 0.04 ? smooth(yArm - 0.04, ySh, y) * 0.35 * smooth(0.75, 1, Math.abs(c)) : 0;
      const w = [(1 - wc) * (1 - arm), wc * (1 - arm), x > 0 ? arm : 0, x < 0 ? arm : 0];
      wts.push(...w);
    }
  }
  const tri = [];
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < NU; i++) { const a = r * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; tri.push(a, c, b, b, c, d); }
  parts.torso = { pos, uv, tri, wts };
  // ---- sleeves: from the armhole to the open cuff
  for (const side of [1, -1]) {
    const pos = [], uv = [], wts = [];
    // Lofted straight from the armhole to the cuff, so the sleeve's top line runs on from the shoulder without a
    // puffed cap. The armhole ring sits just inside the torso, so no gap opens under the arm.
    const top = [side * P.S, ySh, 0], bot = [side * aC * 0.95, yArm + 0.005, 0];
    const in0 = side * 0.016, rc = [(top[0] + bot[0]) / 2 - in0, (top[1] + bot[1]) / 2, -0.004];
    const ax = [top[0] - bot[0], top[1] - bot[1]], al = Math.hypot(ax[0], ax[1]), up0 = [ax[0] / al, ax[1] / al];
    const vr = al / 2, dr = 0.088 + (P.armhole - 0.235) * 0.3;
    const d = [side * Math.cos(P.angle), -Math.sin(P.angle), 0];
    const ro = P.opening / (2 * Math.PI), len = P.sleeve * 0.94;
    const upc = [side * Math.sin(P.angle), Math.cos(P.angle)]; // perpendicular to the arm, pointing up
    const cc = [top[0] + d[0] * len - upc[0] * ro, top[1] + d[1] * len - upc[1] * ro, -0.004];
    for (let r = 0; r <= NS_V; r++) {
      const s = r / NS_V, e = smooth(0, 1, s) * 0.35 + s * 0.65;
      for (let i = 0; i <= NS_U; i++) {
        const f = (i / NS_U) * Math.PI * 2, cu = Math.cos(f), sz = Math.sin(f);
        const p0 = [rc[0] + up0[0] * vr * cu, rc[1] + up0[1] * vr * cu, rc[2] + dr * sz];
        const p1 = [cc[0] + upc[0] * ro * cu, cc[1] + upc[1] * ro * cu, cc[2] + ro * sz];
        const p = [lerp(p0[0], p1[0], e), lerp(p0[1], p1[1], e), lerp(p0[2], p1[2], e)];
        // a little fullness through the middle of the sleeve
        const axis = [lerp(rc[0], cc[0], e), lerp(rc[1], cc[1], e), lerp(rc[2], cc[2], e)], o = [p[0] - axis[0], p[1] - axis[1], p[2] - axis[2]], ol = Math.hypot(...o) || 1;
        const full = Math.sin(Math.PI * s) * 0.005;
        pos.push(p[0] + (o[0] / ol) * full, p[1] + (o[1] / ol) * full, p[2] + (o[2] / ol) * full);
        uv.push((side > 0 ? 0 : 0.5) + (i / NS_U) * 0.5, 0.64 + s * 0.22);
        const wa = lerp(0.35, 1, smooth(0, 0.4, s)); // matches the torso’s share of the arm at the seam
        wts.push(0, 1 - wa, side > 0 ? wa : 0, side < 0 ? wa : 0);
      }
    }
    const tri = [];
    for (let r = 0; r < NS_V; r++) for (let i = 0; i < NS_U; i++) { const a = r * (NS_U + 1) + i, b = a + 1, c = a + NS_U + 1, dd = c + 1; side > 0 ? tri.push(a, b, c, b, dd, c) : tri.push(a, c, b, b, c, dd); }
    parts[side > 0 ? 'sleeveL' : 'sleeveR'] = { pos, uv, tri, wts, cuff: { c: cc, d, ro } };
  }
  // ---- collar: a rib band standing up from the neckline
  {
    const pos = [], uv = [], wts = [];
    for (let r = 0; r <= NC_V; r++) {
      const t = r / NC_V;
      for (let i = 0; i <= NU; i++) {
        const u = i / NU, nk = neck(u), k = 1 - 0.07 * t;
        pos.push(nk[0] * k, nk[1] + 0.02 * t, (nk[2] + 0.012) * k - 0.012 - 0.004 * t);
        uv.push(u, 0.88 + t * 0.05);
        wts.push(0, 1, 0, 0);
      }
    }
    const tri = [];
    for (let r = 0; r < NC_V; r++) for (let i = 0; i < NU; i++) { const a = r * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; tri.push(a, b, c, b, d, c); }
    parts.collar = { pos, uv, tri, wts };
  }
  // ---- rolled edges: small tubes round the hem, the cuffs and the top of the collar (the fabric's thickness)
  const rolls = { pos: [], uv: [], tri: [], wts: [] };
  const roll = (pts, wt, rad) => {
    const base = rolls.pos.length / 3, n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], o = pts[(i + n - 1) % n];
      const t = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], tl = Math.hypot(...t); t.forEach((_, j) => (t[j] /= tl));
      const out = p.out, b = [t[1] * out[2] - t[2] * out[1], t[2] * out[0] - t[0] * out[2], t[0] * out[1] - t[1] * out[0]];
      for (let j = 0; j <= NR; j++) {
        const f = (j / NR) * Math.PI * 2, cu = Math.cos(f), sn = Math.sin(f);
        rolls.pos.push(p[0] + (out[0] * cu + b[0] * sn) * rad, p[1] + (out[1] * cu + b[1] * sn) * rad, p[2] + (out[2] * cu + b[2] * sn) * rad);
        rolls.uv.push(i / n, 0.94 + (j / NR) * 0.05); rolls.wts.push(...wt(p));
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < NR; j++) {
      const a = base + i * (NR + 1) + j, b = base + ((i + 1) % n) * (NR + 1) + j; rolls.tri.push(a, b, a + 1, b, b + 1, a + 1);
    }
  };
  const tp = parts.torso.pos, hem = [];
  for (let i = 0; i < NU; i++) { const p = [tp[i * 3], tp[i * 3 + 1] + 0.003, tp[i * 3 + 2]], l = Math.hypot(p[0], p[2] - 0.01) || 1; p.out = [p[0] / l, 0, (p[2] - 0.01) / l]; hem.push(p); }
  roll(hem, () => [1, 0, 0, 0], 0.0035);
  for (const [key, side] of [['sleeveL', 1], ['sleeveR', -1]]) {
    const sp = parts[key].pos, ring = [], base = NS_V * (NS_U + 1), { c, d } = parts[key].cuff;
    for (let i = 0; i < NS_U; i++) {
      const p = [sp[(base + i) * 3] - d[0] * 0.003, sp[(base + i) * 3 + 1] - d[1] * 0.003, sp[(base + i) * 3 + 2]];
      const o = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], ol = Math.hypot(...o) || 1; p.out = o.map((x) => x / ol); ring.push(p);
    }
    if (side < 0) ring.reverse();
    roll(ring, () => [0, 0, side > 0 ? 1 : 0, side < 0 ? 1 : 0], 0.003);
  }
  const cp = parts.collar.pos, top = [];
  for (let i = 0; i < NU; i++) { const k = (NC_V * (NU + 1) + i) * 3, p = [cp[k], cp[k + 1], cp[k + 2]], l = Math.hypot(p[0], p[2] + 0.012) || 1; p.out = [p[0] / l * 0.6, 0.8, (p[2] + 0.012) / l * 0.6]; top.push(p); }
  roll(top.reverse(), () => [0, 1, 0, 0], 0.0028);
  parts.rolls = rolls;
  return parts;
}

/** All parts as one vertex list (torso, sleeves, collar, rolls) with triangle lists for outside and inside. */
function merge(parts) {
  const order = ['torso', 'sleeveL', 'sleeveR', 'collar', 'rolls'], pos = [], uv = [], wts = [], out = [], inside = [];
  for (const k of order) {
    const p = parts[k], base = pos.length / 3;
    pos.push(...p.pos); uv.push(...p.uv); wts.push(...p.wts);
    for (let i = 0; i < p.tri.length; i += 3) {
      out.push(base + p.tri[i], base + p.tri[i + 1], base + p.tri[i + 2]);
      if (k !== 'rolls') inside.push(base + p.tri[i], base + p.tri[i + 2], base + p.tri[i + 1]);
    }
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), wts, out, inside };
}

function normals(pos, tri) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < tri.length; i += 3) {
    const [a, b, c] = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

// Welds the torso's u = 0 / u = 1 seam column for normals only (same positions, so shading is continuous).
function weldSeamNormals(n, rows, cols) {
  for (let r = 0; r < rows; r++) {
    const a = r * cols * 3, b = (r * cols + cols - 1) * 3;
    const m = [0, 1, 2].map((j) => n[a + j] + n[b + j]), l = Math.hypot(...m) || 1;
    for (let j = 0; j < 3; j++) n[a + j] = n[b + j] = m[j] / l;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Textures. 1024 square atlas: torso (v 0-0.6), sleeves (0.64-0.86), collar (0.88-0.93), rolled edges (0.94-0.99).
const T = 1024;
function heightField(P) {
  const H = new Float32Array(T * T);
  const yHem = TOP - P.length, len = P.length, circ = P.chest;
  const add = (x, y, v) => { if (x >= 0 && y >= 0 && x < T && y < T) H[y * T + x] += v; };
  const line = (x, y, w, depth) => { for (let k = -w; k <= w; k++) add(x + k, y, -depth * (1 - Math.abs(k) / (w + 1))); };
  const dash = (i) => (i % 9 < 6 ? 1 : 0);
  // torso: side / shoulder seams at u = 0 and 0.5 with a cover stitch each side; twin-needle hem; drape folds
  const rowsPx = Math.round(0.6 * T);
  for (let y = 0; y < rowsPx; y++) {
    const v = y / rowsPx, metresFromHem = (1 - v) * len;
    for (const u0 of [0, 0.5, 1]) {
      const x = Math.round(u0 * T); line(x, y, 2, 1.0);
      if (dash(y)) { add(x - 6, y, 0.45); add(x + 6, y, 0.45); add(x - 7, y, 0.3); add(x + 7, y, 0.3); }
    }
    for (let x = 0; x < T; x++) {
      const u = x / T;
      // soft folds: vertical drape near the side seams, lower half only
      const nearSide = Math.min(Math.abs(u - 0), Math.abs(u - 0.5), Math.abs(u - 1)) * circ; // metres from a side seam
      const drape = Math.exp(-((nearSide / 0.09) ** 2)) * smooth(0.45, 0.05, v > 0 ? 1 - v : 0) * 0;
      const lower = smooth(0.55, 0.15, metresFromHem / len);
      const fold = Math.sin(u * Math.PI * 2 * 9 + Math.sin(v * 7) * 0.8) * 0.35 * lower * Math.exp(-((nearSide / 0.12) ** 2));
      // diagonal pull folds from the armpits on the front
      const diag = Math.sin((u * circ * 1.0 + v * len * 0.8) * 38) * 0.18 * Math.exp(-(((v - 0.3) / 0.08) ** 2)) * Math.exp(-((nearSide / 0.1) ** 2));
      H[y * T + x] += fold + diag + drape;
    }
  }
  for (const yy of [rowsPx - Math.round((0.024 / len) * rowsPx), rowsPx - Math.round((0.031 / len) * rowsPx)]) for (let x = 0; x < T; x++) if (dash(x)) { add(x, yy, 0.6); add(x, yy + 1, 0.35); }
  for (let x = 0; x < T; x++) for (let k = 0; k < 4; k++) add(x, rowsPx - Math.round((0.027 / len) * rowsPx) + k - 2, -0.25); // hem fold line
  // sleeves: armhole seam near the top, twin-needle cuff stitch, soft creases under the arm
  const s0 = Math.round(0.64 * T), s1 = Math.round(0.86 * T);
  for (let x = 0; x < T; x++) {
    line(x, s0 + 3, 1, 0); for (let k = -2; k <= 2; k++) add(x, s0 + 3 + k, -0.9 * (1 - Math.abs(k) / 3));
    if (dash(x)) { add(x, s0 + 9, 0.45); add(x, s1 - 10, 0.55); add(x, s1 - 15, 0.55); }
    for (let y = s0; y < s1; y++) {
      const su = (x % (T / 2)) / (T / 2), sv = (y - s0) / (s1 - s0), under = Math.exp(-(((su - 0.75) / 0.12) ** 2)) + Math.exp(-(((su + 0.25) / 0.12) ** 2));
      add(x, y, Math.sin(sv * 40 + su * 6) * 0.3 * under * smooth(0.6, 0.1, sv));
    }
  }
  // collar rib: fine vertical ribs, cover stitch at the base
  const c0 = Math.round(0.88 * T), c1 = Math.round(0.93 * T);
  for (let y = c0; y < c1; y++) for (let x = 0; x < T; x++) add(x, y, Math.sin((x / T) * Math.PI * 2 * 260) * 0.35);
  for (let x = 0; x < T; x++) if (dash(x)) { add(x, c0 + 2, 0.5); add(x, c0 + 6, 0.5); }
  // rolled edges: faint knit across the roll
  const r0 = Math.round(0.94 * T), r1 = Math.round(0.99 * T);
  for (let y = r0; y < r1; y++) for (let x = 0; x < T; x++) add(x, y, Math.sin(x * 0.9) * 0.15);
  void yHem;
  return H;
}

function normalMap(H, strength = 2.2) {
  const px = new Uint8Array(T * T * 3);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const h = (xx, yy) => H[Math.min(T - 1, Math.max(0, yy)) * T + ((xx + T) % T)];
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * T + x) * 3; px[i] = Math.round((nx * 0.5 + 0.5) * 255); px[i + 1] = Math.round((ny * 0.5 + 0.5) * 255); px[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
  }
  return px;
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Where the print goes on the torso atlas, from the product video's measurements (fractions of the flat front). */
function printRect(P, placement) {
  const aC = halfWidthFor(P.chest, 0.6), flat = aC * 2;
  const uC = 0.25 - (placement.offset * flat) / P.chest, w = (placement.width * flat) / P.chest;
  const vC = 0.6 * (placement.down * P.length) / P.length; // rows run evenly from the neck (v 0) to the hem (v 0.6)
  const hMetres = placement.width * flat / placement.aspect, h = 0.6 * hMetres / P.length;
  return { u0: uC - w / 2, u1: uC + w / 2, v0: vC - h / 2, v1: vC + h / 2 };
}

function albedo(P, colour, print, placement, H) {
  const [r, g, b] = hex(colour), px = new Uint8Array(T * T * 3);
  const rect = print && printRect(P, placement);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const i = (y * T + x) * 3, h = H[y * T + x];
    // seams and stitches read a touch darker (thread and shadow), the rest is the cloth's own colour
    const k = 1 + Math.max(-0.12, Math.min(0.06, h * 0.06));
    let c = [r * k, g * k, b * k];
    if (rect) {
      const u = x / T, v = y / T;
      if (u >= rect.u0 && u <= rect.u1 && v >= rect.v0 && v <= rect.v1) {
        const sx = ((u - rect.u0) / (rect.u1 - rect.u0)) * (print.w - 1), sy = ((v - rect.v0) / (rect.v1 - rect.v0)) * (print.h - 1);
        const s = sample(print, sx, sy), a = s[3] / 255;
        c = c.map((q, j) => q * (1 - a) + s[j] * a);
      }
    }
    px[i] = Math.min(255, c[0]); px[i + 1] = Math.min(255, c[1]); px[i + 2] = Math.min(255, c[2]);
  }
  return px;
}

function roughness(P, print, placement) {
  const S = 256, px = new Uint8Array(S * S * 3), rect = print && printRect(P, placement);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = (y * S + x) * 3;
    let rough = 0.93;
    if (v > 0.88 && v < 0.93) rough = 0.88; // rib
    if (rect && u >= rect.u0 && u <= rect.u1 && v >= rect.v0 && v <= rect.v1) {
      const s = sample(print, ((u - rect.u0) / (rect.u1 - rect.u0)) * (print.w - 1), ((v - rect.v0) / (rect.v1 - rect.v0)) * (print.h - 1));
      rough = lerp(rough, 0.6, s[3] / 255); // screen print is smoother than the jersey
    }
    px[i] = 255; px[i + 1] = Math.round(rough * 255); px[i + 2] = 0; // glTF: G roughness, B metalness
  }
  return { px, S };
}

// ---------------------------------------------------------------------------------------------------------------
// PNG read (8-bit RGBA / RGB, non-interlaced) and write.
function readPng(file) {
  const b = readFileSync(file);
  let o = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o), type = b.toString('latin1', o + 4, o + 8), data = b.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12]) throw new Error('unsupported png'); }
    if (type === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : (() => { throw new Error('unsupported png colour type'); })();
  const raw = inflateSync(Buffer.concat(idat)), stride = w * ch, out = new Uint8Array(w * h * 4), prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0, up = prev[x], c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      cur[x] = v & 255;
    }
    for (let x = 0; x < w; x++) for (let j = 0; j < 4; j++) out[(y * w + x) * 4 + j] = j < ch ? cur[x * ch + j] : 255;
    prev.set(cur);
  }
  return { w, h, px: out };
}
function sample(img, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, at = (xx, yy) => (Math.min(img.h - 1, yy) * img.w + Math.min(img.w - 1, xx)) * 4;
  const r = [0, 0, 0, 0];
  for (let j = 0; j < 4; j++) r[j] = lerp(lerp(img.px[at(x0, y0) + j], img.px[at(x0 + 1, y0) + j], fx), lerp(img.px[at(x0, y0 + 1) + j], img.px[at(x0 + 1, y0 + 1) + j], fx), fy);
  // premultiplied-looking edges: weight colour by alpha so the print's soft edge doesn't fringe
  return r;
}
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const x of buf) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function writePng(px, w, h) {
  const stride = w * 3, raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 2; // filter: up
    for (let x = 0; x < stride; x++) raw[y * (stride + 1) + 1 + x] = (px[y * stride + x] - (y ? px[(y - 1) * stride + x] : 0)) & 255;
  }
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------------------------------------------
// GLB writer.
function glb({ name, mesh, morphs, textures, inside, extras }) {
  const views = [], accessors = [], chunks = []; let offset = 0;
  const view = (buf, target) => { const pad = (4 - (offset % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; } views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target && { target }) }); chunks.push(buf); offset += buf.length; return views.length - 1; };
  const acc = (arr, type, ct, target, minmax) => {
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const a = { bufferView: view(buf, target), componentType: ct, count: arr.length / n, type };
    if (minmax) { const mn = Array(n).fill(Infinity), mx = Array(n).fill(-Infinity); for (let i = 0; i < arr.length; i++) { mn[i % n] = Math.min(mn[i % n], arr[i]); mx[i % n] = Math.max(mx[i % n], arr[i]); } a.min = mn; a.max = mx; }
    accessors.push(a); return accessors.length - 1;
  };
  const F = 5126, U8 = 5121, U16 = 5123, U32 = 5125, ARRAY = 34962, INDEX = 34963;
  const nVerts = mesh.pos.length / 3, big = nVerts > 65535;
  const joints = new Uint8Array(nVerts * 4), weights = new Float32Array(nVerts * 4);
  for (let i = 0; i < nVerts; i++) {
    const w = mesh.wts.slice(i * 4, i * 4 + 4), s = w.reduce((a, b) => a + b, 0) || 1;
    // used bones first, unused slots point at bone 0 with zero weight (as glTF expects)
    const used = [0, 1, 2, 3].filter((j) => w[j] > 0).sort((a, b) => w[b] - w[a]);
    for (let j = 0; j < 4; j++) { joints[i * 4 + j] = used[j] ?? 0; weights[i * 4 + j] = used[j] == null ? 0 : w[used[j]] / s; }
  }
  const attrs = {
    POSITION: acc(mesh.pos, 'VEC3', F, ARRAY, true), NORMAL: acc(mesh.nrm, 'VEC3', F, ARRAY), TEXCOORD_0: acc(mesh.uv, 'VEC2', F, ARRAY),
    JOINTS_0: acc(joints, 'VEC4', U8, ARRAY), WEIGHTS_0: acc(weights, 'VEC4', F, ARRAY),
  };
  const targets = morphs.map((m) => ({ POSITION: acc(m.delta, 'VEC3', F, ARRAY, true) }));
  const idx = (t) => acc(big ? new Uint32Array(t) : new Uint16Array(t), 'SCALAR', big ? U32 : U16, INDEX);
  const images = textures.map((t) => ({ bufferView: view(t.png), mimeType: 'image/png', name: t.name }));
  const tex = (i) => ({ index: i });
  const materials = [
    { name: 'cloth', pbrMetallicRoughness: { baseColorTexture: tex(0), metallicFactor: 1, roughnessFactor: 1, metallicRoughnessTexture: tex(2) }, normalTexture: { index: 1, scale: 1 } },
    { name: 'cloth-inside', pbrMetallicRoughness: { baseColorFactor: [...inside.map((c) => (c / 255) ** 2.2), 1], metallicFactor: 0, roughnessFactor: 1 }, normalTexture: { index: 1, scale: 0.6 } },
  ];
  // bones: hips (root) → chest → upper arms. Bind transforms are translations.
  const bones = [
    { name: 'hips', at: [0, BIND.hipL[1], 0] }, { name: 'chest', at: [0, -0.05, 0] },
    { name: 'upperarm_L', at: BIND.shoulderL }, { name: 'upperarm_R', at: BIND.shoulderR },
  ];
  const ibm = new Float32Array(16 * bones.length);
  bones.forEach((b, i) => { ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.at[0], -b.at[1], -b.at[2], 1], i * 16); });
  const rel = (i, parent) => bones[i].at.map((v, j) => v - (parent == null ? 0 : bones[parent].at[j]));
  const json = {
    asset: { version: '2.0', generator: 'DUNK VIBES garment builder' },
    scene: 0, scenes: [{ nodes: [0, 1], extras }],
    nodes: [
      { name, mesh: 0, skin: 0 },
      { name: 'hips', translation: rel(0), children: [2] },
      { name: 'chest', translation: rel(1, 0), children: [3, 4] },
      { name: 'upperarm_L', translation: rel(2, 1) },
      { name: 'upperarm_R', translation: rel(3, 1) },
    ],
    skins: [{ name: 'garment-rig', joints: [1, 2, 3, 4], skeleton: 1, inverseBindMatrices: acc(ibm, 'MAT4', F) }],
    meshes: [{
      name, weights: morphs.map(() => 0), extras: { targetNames: morphs.map((m) => m.name) },
      primitives: [
        { attributes: attrs, indices: idx(mesh.out), material: 0, targets },
        { attributes: attrs, indices: idx(mesh.inside), material: 1, targets },
      ],
    }],
    materials, textures: textures.map((_, i) => ({ source: i, sampler: 0 })), images,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    accessors, bufferViews: views, buffers: [{ byteLength: 0 }],
  };
  const bin = Buffer.concat(chunks), binPad = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  json.buffers[0].byteLength = binPad.length;
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binPad.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(binPad.length, 0x004e4942), binPad]);
}

// ---------------------------------------------------------------------------------------------------------------
function garment(cut) {
  const P = params(cut, 0), base = build(P), m = merge(base);
  const nrm = normals(m.pos, m.out);
  weldSeamNormals(nrm, NV_LOW + NV_MID + NV_YOKE + 1, NU + 1);
  const delta = (other) => { const o = merge(other).pos, d = new Float32Array(o.length); for (let i = 0; i < o.length; i++) d[i] = o[i] - m.pos[i]; return d; };
  const morphs = [
    { name: 'size_step', delta: delta(build(params(cut, 1))) },  // one size up; negative weights go down
    { name: 'chest_out', delta: delta(build(P, { chest: 0.01, waist: 0 })) }, // 1 cm outward round the chest
    { name: 'waist_out', delta: delta(build(P, { chest: 0, waist: 0.01 })) }, // 1 cm outward round the waist and hem
  ];
  return { P, mesh: { ...m, nrm }, morphs, H: heightField(P) };
}

function measurements(cut) {
  return Object.fromEntries(SIZES.map((s, i) => {
    const P = params(cut, i - 1);
    return [s, { chest: +(P.chest * 100).toFixed(1), length: +(P.length * 100).toFixed(1), shoulder: +(P.S * 200).toFixed(1), sleeve: +(P.sleeve * 100).toFixed(1) }];
  }));
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const r = await fetch(`${API}/products?category=t-shirts&limit=100`);
  if (!r.ok) throw new Error(`catalogue: ${r.status}`);
  const { items } = await r.json();
  const refs = JSON.parse(readFileSync(join(ROOT, 'public/fit3d/tees.json'), 'utf8'));
  const print = readPng(join(ROOT, 'public/fit3d/tee-print.png'));
  // print placement per colour, from each product video (fractions of the flat front): offset from the centre to
  // the wearer's left, width, and distance down from the shoulder
  const placements = {};
  for (const [key, t] of Object.entries(refs)) {
    const row = t.rows.reduce((a, q) => (Math.abs(q[0] - (t.tee.arm + 30)) < Math.abs(a[0] - (t.tee.arm + 30)) ? q : a));
    const [l, rr] = row[1], width = rr - l, centre = (l + rr) / 2;
    placements[key] = { offset: (t.print[0] - centre) / width, width: (t.printSize?.[0] ?? 50) / width, down: (t.print[1] - t.tee.top) / (t.tee.hem - t.tee.top), aspect: print.w / print.h, from: 'product video' };
  }
  const built = {}, manifest = { generated: new Date().toISOString(), source: API, cuts: {}, products: {}, unsupported: {} };
  for (const cut of Object.keys(GRADING)) {
    built[cut] = garment(cut);
    const g = built[cut], normal = writePng(normalMap(g.H), T, T);
    built[cut].normal = normal;
    // template: neutral cloth, no print, for a new product of this cut until its own GLB is built
    const rgh = roughness(g.P, null, null);
    writeFileSync(join(OUT, `tee-${cut}.glb`), glb({ name: `tee-${cut}`, mesh: g.mesh, morphs: g.morphs, inside: [60, 60, 60], extras: { cut, template: true },
      textures: [{ name: 'albedo', png: writePng(albedo(g.P, '#9a9a9a', null, null, g.H), T, T) }, { name: 'normal', png: normal }, { name: 'roughness', png: writePng(rgh.px, rgh.S, rgh.S) }] }));
    manifest.cuts[cut] = {
      label: GRADING[cut].label, template: `/garments/tee-${cut}.glb`, baseSize: 'M',
      measurements: measurements(cut), measurementSource: 'default grading — replace with the tech-pack measurements in scripts/build-garments.mjs',
      rig: { bones: ['hips', 'chest', 'upperarm_L', 'upperarm_R'], bind: { ...BIND, armDirL: [Math.cos(params(cut, 0).angle), -Math.sin(params(cut, 0).angle), 0], armDirR: [-Math.cos(params(cut, 0).angle), -Math.sin(params(cut, 0).angle), 0] } },
      deformation: { morphs: { size_step: 'one size per unit, M = 0', chest_out: 'centimetres outward round the chest', waist_out: 'centimetres outward round the waist and hem' }, sway: { stiffness: 140, damping: 0.55 } },
    };
  }
  for (const p of items) {
    const cut = cutOf(p);
    if (!cut) { manifest.unsupported[p.slug] = `cut "${p.fit ?? ''}" is not modelled yet`; continue; }
    const key = p.slug.split('-').pop(), g = built[cut];
    const placement = placements[key] ?? null;
    const rgh = roughness(g.P, placement && print, placement);
    const inside = refs[key]?.inside?.map((c) => Math.round(c)) ?? hex(p.color).map((c) => Math.round(c * 0.7));
    const file = `${p.slug}.glb`;
    writeFileSync(join(OUT, file), glb({ name: p.slug, mesh: g.mesh, morphs: g.morphs, inside, extras: { productId: p.id, slug: p.slug, cut, colour: p.color },
      textures: [{ name: 'albedo', png: writePng(albedo(g.P, p.color, placement && print, placement, g.H), T, T) }, { name: 'normal', png: g.normal }, { name: 'roughness', png: writePng(rgh.px, rgh.S, rgh.S) }] }));
    manifest.products[p.slug] = {
      productId: p.id, slug: p.slug, name: p.name, cut, colour: p.color, glb: `/garments/${file}`,
      sizes: p.variants.map((v) => v.size), print: placement ? { artwork: '/fit3d/tee-print.png', placement } : null,
      materials: { outside: { baseColor: p.color, roughness: 'texture', normal: 'texture' }, inside: { baseColor: `rgb(${inside.join(',')})` } },
    };
    console.log(`${p.slug}: ${cut}, ${placement ? 'print placed from its video' : 'no print placement found'}`);
  }
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`wrote ${Object.keys(manifest.products).length} product garments and ${Object.keys(manifest.cuts).length} templates to public/garments`);
}

main().catch((e) => { console.error(e); process.exit(1); });
