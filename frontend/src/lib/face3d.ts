// The shopper's face on the 3D figure. A short selfie video (straight ahead, then each side) gives 468 points on the face
// in 3D and three pictures of it; the points are averaged into one face shape, each triangle takes its picture from the
// view that saw it best, and the result is fitted to the figure's head. Everything runs and stays on this device.
import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { anchorAt, BodyData, normals, Sex } from './body3d';
import { aiSupported, unsupported } from './bodyscan';

let engine: Promise<FaceLandmarker> | null = null;
export function loadFaceEngine(): Promise<FaceLandmarker> {
  engine ??= (async () => {
    if (!aiSupported()) throw unsupported();
    const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('/vision');
    return FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/vision/face_landmarker.task', delegate: 'CPU' },
      runningMode: 'VIDEO', numFaces: 2,
    });
  })().catch((e) => { engine = null; throw e; });
  return engine;
}

let tris: Promise<number[]> | null = null;
export const loadFaceTris = () => (tris ??= fetch('/fit3d/face.json').then((r) => r.json()).then((j) => j.tris as number[]).catch((e) => { tris = null; throw e; }));

/** The outline of the face, in order round it. */
export const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const EYE_A = [33, 133], EYE_B = [263, 362], CHIN = 152, FOREHEAD = 10, CHEEK_A = 234, CHEEK_B = 454;
const N = 468;

/** One captured frame: points in pixels (x right, y down, z towards the back of the head), and the picture. */
export type Shot = { pts: Float32Array; img: HTMLCanvasElement; yaw: number };

/** Pixel coordinates of a frame's points. The engine scales depth like width. */
export function toPixels(lm: NormalizedLandmark[], w: number, h: number) {
  const p = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { p[i * 3] = lm[i].x * w; p[i * 3 + 1] = lm[i].y * h; p[i * 3 + 2] = lm[i].z * w; }
  return p;
}
/** Which way the head is turned, in degrees (0 = straight at the camera), how level it is, and how big it is in the frame. */
export function headPose(p: Float32Array) {
  const dx = p[CHEEK_B * 3] - p[CHEEK_A * 3], dz = p[CHEEK_B * 3 + 2] - p[CHEEK_A * 3 + 2];
  const ea = mean(p, EYE_A), eb = mean(p, EYE_B);
  return { yaw: (Math.atan2(dz, dx) * 180) / Math.PI, roll: (Math.atan2(eb[1] - ea[1], eb[0] - ea[0]) * 180) / Math.PI, eyes: Math.hypot(eb[0] - ea[0], eb[1] - ea[1]) };
}
const mean = (p: Float32Array, idx: number[]) => { const o = [0, 0, 0]; for (const i of idx) for (let k = 0; k < 3; k++) o[k] += p[i * 3 + k] / idx.length; return o; };

// ---- small 3D maths ------------------------------------------------------------------------------------------------
type M3 = number[]; // row-major 3x3
const mul = (a: M3, v: number[]) => [a[0] * v[0] + a[1] * v[1] + a[2] * v[2], a[3] * v[0] + a[4] * v[1] + a[5] * v[2], a[6] * v[0] + a[7] * v[1] + a[8] * v[2]];
/** Best rotation, scale and shift taking points a onto points b (Horn's method with quaternions). */
function align(a: Float32Array, b: Float32Array) {
  const ca = [0, 0, 0], cb = [0, 0, 0];
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { ca[k] += a[i * 3 + k] / N; cb[k] += b[i * 3 + k] / N; }
  const S = new Array(9).fill(0); let na = 0, nb = 0;
  for (let i = 0; i < N; i++) {
    const x = [a[i * 3] - ca[0], a[i * 3 + 1] - ca[1], a[i * 3 + 2] - ca[2]], y = [b[i * 3] - cb[0], b[i * 3 + 1] - cb[1], b[i * 3 + 2] - cb[2]];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r * 3 + c] += x[r] * y[c];
    na += x[0] ** 2 + x[1] ** 2 + x[2] ** 2; nb += y[0] ** 2 + y[1] ** 2 + y[2] ** 2;
  }
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S;
  const K = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  // largest eigenvector by power iteration on a shifted matrix
  let q = [1, 0, 0, 0]; const shift = Math.sqrt(na * nb) + 1;
  for (let it = 0; it < 60; it++) { const n = K.map((row, r) => row.reduce((s, v, c) => s + v * q[c], 0) + shift * q[r]); const l = Math.hypot(...n); q = n.map((v) => v / l); }
  const [w, x, y, z] = q;
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
  const s = Math.sqrt(nb / na);
  return { R, s, ca, cb };
}

// ---- turning a capture into a saved face ---------------------------------------------------------------------------
/** A face ready to put on the figure: shape (eye distance 1, x to the viewer's right, y up, z out of the face), each
 * triangle corner's place in the picture, the picture, and skin and hair colours. */
export type SavedFace = { v: 1; at: number; pts: number[]; uv: number[]; atlas: string; skin: [number, number, number]; hair: [number, number, number] | null };

const CROP = 512;
/**
 * front: the straight-on shot. sides: the best shot to each side. all: every steady shot, for the shape.
 * The shape is the average of all shots once each is turned to face forward; pictures come from the three key shots.
 */
export async function buildFace(front: Shot, sides: Shot[], all: Shot[]): Promise<SavedFace> {
  const T = await loadFaceTris();
  const ref = front.pts;
  // Average shape: each shot rotated and scaled onto the front one.
  const sum = new Float64Array(N * 3); let count = 0;
  for (const s of [front, ...all]) {
    const { R, s: k, ca, cb } = align(s.pts, ref);
    for (let i = 0; i < N; i++) { const v = mul(R, [s.pts[i * 3] - ca[0], s.pts[i * 3 + 1] - ca[1], s.pts[i * 3 + 2] - ca[2]]); for (let c = 0; c < 3; c++) sum[i * 3 + c] += v[c] * k + cb[c]; }
    count++;
  }
  // To face coordinates: eyes 1 apart, centred between them, y up, z out of the face.
  const avg = Float32Array.from(sum, (v) => v / count), ea = mean(avg, EYE_A), eb = mean(avg, EYE_B), e = Math.hypot(eb[0] - ea[0], eb[1] - ea[1], eb[2] - ea[2]);
  const c = [(ea[0] + eb[0]) / 2, (ea[1] + eb[1]) / 2, (ea[2] + eb[2]) / 2];
  const pts: number[] = [];
  for (let i = 0; i < N; i++) pts.push(+((avg[i * 3] - c[0]) / e).toFixed(4), +(-(avg[i * 3 + 1] - c[1]) / e).toFixed(4), +(-(avg[i * 3 + 2] - c[2]) / e).toFixed(4));

  // The three pictures, cropped round the face, side by side.
  const views = [front, ...sides].slice(0, 3);
  const atlas = document.createElement('canvas'); atlas.width = CROP * 3; atlas.height = CROP;
  const g = atlas.getContext('2d', { willReadFrequently: true })!;
  const crops = views.map((s, k) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < N; i++) { x0 = Math.min(x0, s.pts[i * 3]); x1 = Math.max(x1, s.pts[i * 3]); y0 = Math.min(y0, s.pts[i * 3 + 1]); y1 = Math.max(y1, s.pts[i * 3 + 1]); }
    const size = Math.max(x1 - x0, y1 - y0) * 1.5, cx = (x0 + x1) / 2 - size / 2, cy = (y0 + y1) / 2 - size / 2 - size * 0.08;
    g.drawImage(s.img, cx, cy, size, size, k * CROP, 0, CROP, CROP);
    return { cx, cy, size };
  });
  const uvOf = (k: number, i: number) => { const s = views[k], cr = crops[k]; return [(k + (s.pts[i * 3] - cr.cx) / cr.size) / 3, 1 - (s.pts[i * 3 + 1] - cr.cy) / cr.size]; };
  const px = (k: number, i: number) => { const [u, v] = uvOf(k, i); return [Math.round(u * CROP * 3), Math.round((1 - v) * CROP)]; };
  const sample = (k: number, idx: number[], lift = 0) => {
    const got: number[][] = [];
    for (const i of idx) {
      const [x, y] = px(k, i), d = g.getImageData(Math.max(0, x - 5), Math.max(0, y - 5 - lift), 11, 11).data;
      for (let j = 0; j < d.length; j += 4) got.push([d[j], d[j + 1], d[j + 2]]);
    }
    return [0, 1, 2].map((ch) => { const v = got.map((q) => q[ch]).sort((a, b) => a - b); return v[v.length >> 1]; }) as [number, number, number];
  };
  // Side pictures are evened to the front one's colour, from cheek points both can see, so no seam shows.
  const CHEEKS = [50, 280, 205, 425, 118, 347];
  const base = sample(0, CHEEKS);
  for (let k = 1; k < views.length; k++) {
    const seen = sample(k, CHEEKS), gain = base.map((b, ch) => Math.min(1.4, Math.max(0.7, b / Math.max(seen[ch], 1))));
    const im = g.getImageData(k * CROP, 0, CROP, CROP);
    for (let j = 0; j < im.data.length; j += 4) for (let ch = 0; ch < 3; ch++) im.data[j + ch] = Math.min(255, im.data[j + ch] * gain[ch]);
    g.putImageData(im, k * CROP, 0);
  }
  // Each triangle uses the picture that saw it most squarely (the front one unless a side one is clearly better).
  const facing = views.map((s, k) => { if (!k) return [0, 0, 1]; const { R } = align(s.pts, ref); const v = mul(R, [0, 0, -1]); return [v[0], -v[1], -v[2]]; });
  const uv: number[] = [];
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, cc] = [T[t], T[t + 1], T[t + 2]].map((i) => [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
    let nrm = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...nrm) || 1; nrm = nrm.map((x) => x / l);
    if (nrm[2] < 0) nrm = nrm.map((x) => -x);
    let best = 0, score = nrm[2] + 0.15;
    for (let k = 1; k < views.length; k++) { const sc = nrm[0] * facing[k][0] + nrm[1] * facing[k][1] + nrm[2] * facing[k][2]; if (sc > score) { score = sc; best = k; } }
    for (const i of [T[t], T[t + 1], T[t + 2]]) uv.push(...uvOf(best, i).map((x) => +x.toFixed(4)));
  }
  // Skin from the cheeks and forehead; hair from just above the forehead, unless it looks like skin (short or no hair).
  const skin = sample(0, [...CHEEKS, 151]);
  const faceH = Math.hypot(front.pts[FOREHEAD * 3] - front.pts[CHIN * 3], front.pts[FOREHEAD * 3 + 1] - front.pts[CHIN * 3 + 1]);
  const hairAt = sample(0, [FOREHEAD, 67, 297], Math.round((faceH * 0.14 * CROP) / crops[0].size));
  const hair = Math.hypot(hairAt[0] - skin[0], hairAt[1] - skin[1], hairAt[2] - skin[2]) > 55 ? hairAt : null;
  return { v: 1, at: Date.now(), pts, uv, atlas: atlas.toDataURL('image/jpeg', 0.86), skin, hair };
}

// Kept on this device only, for as long as the measurements.
const KEY = 'dv_face', KEEP = 30 * 864e5;
export function loadFace(): SavedFace | null {
  try { const f = JSON.parse(localStorage.getItem(KEY) || 'null'); return f?.v === 1 && Date.now() - f.at < KEEP && f.pts?.length === N * 3 ? f : null; } catch { return null; }
}
export function saveFace(f: SavedFace) { try { localStorage.setItem(KEY, JSON.stringify(f)); return true; } catch { return false; } }
export function clearFace() { try { localStorage.removeItem(KEY); } catch { /* storage off */ } }

// ---- putting it on the figure ----------------------------------------------------------------------------------------
/**
 * Fits the face to the figure's head: scaled to the head by eye spacing and eye-to-chin length, set in front of the eyes,
 * and bent at its outline onto the head's surface (the inside keeps the shopper's own relief). The head is moved back
 * wherever it would poke through. Changes body in place; returns the face mesh (one picture place per corner) and the
 * hair, as faces of the body mesh lifted off the scalp.
 */
export function fitFace(d: BodyData, sex: Sex, body: Float32Array, scale: number, f: SavedFace, T: number[]) {
  const n = body.length / 3, head = d.get('head') as Uint8Array, faces = d.get('faces') as Uint16Array;
  const at = (a: Parameters<typeof anchorAt>[3]) => anchorAt(d, sex, body, a, scale);
  const [eL, eR, chin, nose, top] = [at('eyeL'), at('eyeR'), at('chin'), at('nose'), at('top')];
  const eyeM = [(eL[0] + eR[0]) / 2, (eL[1] + eR[1]) / 2, (eL[2] + eR[2]) / 2], eyeGap = Math.abs(eL[0] - eR[0]);
  const P = f.pts, fChin = P[CHIN * 3 + 1];
  const k = (eyeGap + (eyeM[1] - chin[1]) / -fChin) / 2; // face units to cm
  const pos = new Float32Array(N * 3);
  let noseZ = -Infinity; for (let i = 0; i < N; i++) noseZ = Math.max(noseZ, P[i * 3 + 2]);
  for (let i = 0; i < N; i++) { pos[i * 3] = eyeM[0] + P[i * 3] * k; pos[i * 3 + 1] = eyeM[1] + P[i * 3 + 1] * k; pos[i * 3 + 2] = nose[2] + (P[i * 3 + 2] - noseZ) * k; }

  // The head's front surface as a depth map.
  const cell = 0.25, minX = eyeM[0] - 12, minY = chin[1] - 4, W = Math.ceil(24 / cell), Hh = Math.ceil((top[1] - minY + 2) / cell);
  const raster = (p: Float32Array, idx: ArrayLike<number>, use: (i: number) => boolean) => {
    const z = new Float32Array(W * Hh).fill(-Infinity);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (!use(a) || !use(b) || !use(c)) continue;
      const A = [(p[a * 3] - minX) / cell, (p[a * 3 + 1] - minY) / cell, p[a * 3 + 2]], B = [(p[b * 3] - minX) / cell, (p[b * 3 + 1] - minY) / cell, p[b * 3 + 2]], C = [(p[c * 3] - minX) / cell, (p[c * 3 + 1] - minY) / cell, p[c * 3 + 2]];
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(Hh - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      const den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(den) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const l1 = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / den, l2 = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / den, l3 = 1 - l1 - l2;
        if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
        const zz = l1 * A[2] + l2 * B[2] + l3 * C[2]; if (zz > z[y * W + x]) z[y * W + x] = zz;
      }
    }
    return (x: number, y: number) => { const gx = Math.round((x - minX) / cell), gy = Math.round((y - minY) / cell); return gx < 0 || gy < 0 || gx >= W || gy >= Hh ? -Infinity : z[gy * W + gx]; };
  };
  const headZ = raster(body, faces, (i) => head[i] > 128);
  // Outline onto the head; the inside follows smoothly (each point takes the average shift of its neighbours).
  const nb: Set<number>[] = Array.from({ length: N }, () => new Set());
  for (let t = 0; t < T.length; t += 3) for (let a = 0; a < 3; a++) { nb[T[t + a]].add(T[t + (a + 1) % 3]); nb[T[t + (a + 1) % 3]].add(T[t + a]); }
  const edge = new Set(OVAL), shift = new Float32Array(N);
  for (const i of OVAL) { const z = headZ(pos[i * 3], pos[i * 3 + 1]); shift[i] = Number.isFinite(z) ? z + 0.05 - pos[i * 3 + 2] : 0; }
  for (let it = 0; it < 150; it++) for (let i = 0; i < N; i++) if (!edge.has(i)) { let s = 0; nb[i].forEach((j) => { s += shift[j]; }); shift[i] = s / nb[i].size; }
  for (let i = 0; i < N; i++) pos[i * 3 + 2] += shift[i];

  // Push the head behind the face wherever it would show through.
  const faceZ = raster(pos, T, () => true);
  for (let i = 0; i < n; i++) if (head[i] > 60) { const z = faceZ(body[i * 3], body[i * 3 + 1]); if (Number.isFinite(z) && body[i * 3 + 2] > z - 0.35) body[i * 3 + 2] = z - 0.35; }

  // Face mesh: one corner per triangle point, so each can take its picture place; the outline fades into the skin.
  const fp = new Float32Array(T.length * 3), uv = Float32Array.from(f.uv), alpha = new Float32Array(T.length);
  const ring1 = new Set<number>(); OVAL.forEach((i) => nb[i].forEach((j) => { if (!edge.has(j)) ring1.add(j); }));
  T.forEach((i, j) => { fp.set([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], j * 3); alpha[j] = edge.has(i) ? 0 : ring1.has(i) ? 0.6 : 1; });

  // Hair: the scalp above a hairline that runs from the top of the forehead, over the ears, to the nape.
  const hair = f.hair ? scalpHair(d, body, eyeM, top, chin, pos[FOREHEAD * 3 + 1] - 0.3) : null;
  return { positions: fp, points: pos, uv, alpha, hair };
}

/**
 * Short hair: the scalp above a hairline (brow at the front, over the ears, down to the nape), lifted off the head,
 * fuller on top. Returns the lifted copy of the body's points and the faces that make up the hair.
 */
export function scalpHair(d: BodyData, body: Float32Array, eyeM: number[], top: number[], chin: number[], brow: number, volume = 1) {
  const n = body.length / 3, head = d.get('head') as Uint8Array, faces = d.get('faces') as Uint16Array;
  let cx = 0, cz = 0, m = 0; for (let i = 0; i < n; i++) if (head[i] > 128 && Math.abs(body[i * 3 + 1] - eyeM[1]) < 3) { cx += body[i * 3]; cz += body[i * 3 + 2]; m++; }
  cx /= m || 1; cz /= m || 1;
  const ear = eyeM[1] + 1.6, nape = Math.max(chin[1] + 0.5, eyeM[1] - 5.5); // a short men's cut: clear of the ears, tapered at the nape
  const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const line = (th: number) => { const a = Math.abs(th); return a < 0.7 ? brow : a < 1.5 ? brow + (ear - brow) * sm(0.7, 1.5, a) : ear + (nape - ear) * sm(1.5, 2.4, a); };
  // every scalp point gets a weight that rises from 0 just below the hairline, so the hair's edge tucks into the skin
  // as a smooth line instead of stepping triangle by triangle
  const wt = new Float32Array(n), nrm = normals(body, faces), out = Float32Array.from(body);
  for (let i = 0; i < n; i++) if (head[i] > 128) {
    const th = Math.atan2(body[i * 3] - cx, body[i * 3 + 2] - cz), l = line(th);
    wt[i] = sm(l - 0.6, l + 1.4, body[i * 3 + 1]);
    const lift = -0.08 + wt[i] * (0.3 + (0.3 + 1.0 * sm(eyeM[1], top[1], body[i * 3 + 1])) * volume);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = body[i * 3 + c] + nrm[i * 3 + c] * lift;
  }
  const hf: number[] = []; for (let t = 0; t < faces.length; t += 3) if (wt[faces[t]] + wt[faces[t + 1]] + wt[faces[t + 2]] > 0) hf.push(faces[t], faces[t + 1], faces[t + 2]);
  return { positions: out, faces: Uint16Array.from(hf), centre: [cx, cz] as [number, number] };
}
