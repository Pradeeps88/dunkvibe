// Finds a person in a camera frame or photo and reads body widths from their outline. Everything runs in the browser:
// no frame is uploaded or stored.
import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';

export type View = 'front' | 'side' | 'turn';
/** Sizes as a share of the person's height, so the height they typed turns them into cm. W = width from the front, D = depth from the side. */
export type Front = { waistW: number; hipW: number; shoulder?: number; leg?: number };
export type Side = { chestD: number; waistD: number; hipD: number };
/** One frame of the turning scan: how far the person is turned from facing the camera (0 = front or back, 90 = side-on,
 * in degrees) and their width at chest, waist and hip, where no arm was in the way. */
export type Turn = { phi: number; away?: boolean; chest?: number; waist?: number; hip?: number; shoulder?: number; leg?: number };
/** Proportions for the 3D figure, as shares of height: distance between the shoulder joints, height of the hip joints. */
export type Build = { shoulder?: number; leg?: number };
export type Reading = { ok: boolean; hint: string; sizes?: Front | Side | Turn; points?: NormalizedLandmark[] };

/**
 * The on-device AI needs WebAssembly with SIMD: Chrome and Edge 91+, Firefox 89+, Safari and iOS 16.4+, Samsung
 * Internet 16+. Older browsers get a clear message (and can still type their height and weight) instead of a failure.
 */
export function aiSupported(): boolean {
  try {
    return typeof WebAssembly === 'object' && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch { return false; }
}
export const unsupported = () => Object.assign(new Error('This browser cannot run the on-device AI'), { name: 'UnsupportedError' });

let engine: Promise<PoseLandmarker> | null = null;
export function loadEngine(): Promise<PoseLandmarker> {
  engine ??= (async () => {
    if (!aiSupported()) throw unsupported();
    const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('/vision');
    return PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/vision/pose_landmarker_lite.task', delegate: 'CPU' },
      runningMode: 'IMAGE', numPoses: 2, outputSegmentationMasks: true,
    });
  })().catch((e) => { engine = null; throw e; });
  return engine;
}

// Every frame is fitted into this fixed square to find the person. The engine places body points correctly only on square
// input, and it aborts on some other widths. Edges are then refined on the full-resolution frame.
const SIDE = 640;
let canvas: HTMLCanvasElement | null = null, sharp: HTMLCanvasElement | null = null;
type Frame = { src: CanvasImageSource; sw: number; sh: number; k: number; ox: number; oy: number };

/** tilt: how far the camera points up (+) or down (-) in radians, from the phone's motion sensor. 0 when unknown. */
export function read(pose: PoseLandmarker, src: HTMLVideoElement | HTMLImageElement, view: View, tilt = 0): Reading {
  const sw = 'videoWidth' in src ? src.videoWidth : src.naturalWidth, sh = 'videoHeight' in src ? src.videoHeight : src.naturalHeight;
  if (!sw || !sh) return { ok: false, hint: 'Starting the camera…' };
  if (!canvas) { canvas = document.createElement('canvas'); canvas.width = canvas.height = SIDE; }
  const k = SIDE / Math.max(sw, sh), w = sw * k, h = sh * k, g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(src, (SIDE - w) / 2, (SIDE - h) / 2, w, h);
  const r = pose.detect(canvas);
  try {
    if (!r.landmarks.length) return { ok: false, hint: 'Step back until your whole body is in the frame' };
    if (r.landmarks.length > 1) return { ok: false, hint: 'Only one person in the frame, please' };
    const points = r.landmarks[0], bad = pose_problem(points, view, (SIDE - h) / 2 / SIDE, h / SIDE);
    if (bad) return { ok: false, hint: bad, points };
    const m = r.segmentationMasks![0];
    // How far the body is turned, from the engine's 3D estimate of the shoulders and hips (front and back look alike here).
    const q = r.worldLandmarks[0], dx = (q[11].x - q[12].x + q[23].x - q[24].x) / 2, dz = (q[11].z - q[12].z + q[23].z - q[24].z) / 2;
    const phi = (Math.atan2(Math.abs(dz), Math.abs(dx)) * 180) / Math.PI;
    // Facing away: the nose is behind the shoulders, or the face can't be seen.
    const away = q[0].z > (q[11].z + q[12].z) / 2 || (points[0].visibility ?? 1) < 0.5;

    const sizes = measure(m.getAsFloat32Array(), points, view, tilt, { src, sw, sh, k, ox: (SIDE - w) / 2, oy: (SIDE - h) / 2 }, phi);
    if (typeof sizes === 'object' && 'phi' in sizes) sizes.away = away;
    return typeof sizes === 'string' ? { ok: false, hint: sizes, points } : { ok: true, hint: 'Perfect, hold still', sizes, points };
  } finally { r.close(); }
}

const NOSE = 0, EAR = [7, 8], SHOULDER = [11, 12], ELBOW = [13, 14], WRIST = [15, 16], HIP = [23, 24], KNEE = [25, 26], ANKLE = [27, 28], FOOT = [29, 30, 31, 32], HAND = [19, 20];
const mid = (p: NormalizedLandmark[], [a, b]: number[], ax: 'x' | 'y') => (p[a][ax] + p[b][ax]) / 2;

function pose_problem(p: NormalizedLandmark[], view: View, photoTop: number, photoHeight: number): string | null {
  const seen = (i: number) => (p[i].visibility ?? 1) > 0.5;
  const either = (a: number[]) => a.some(seen);
  if (!either(SHOULDER) || !either(HIP)) return 'Step back until your whole body is in the frame';
  const inPhoto = (y: number) => (y - photoTop) / photoHeight;
  const feet = inPhoto(Math.max(...FOOT.map((i) => p[i].y))), head = inPhoto(p[NOSE].y);
  if (!either(ANKLE) || feet > 0.985) return 'Your feet are cut off. Step back or tilt the phone down';
  if (head < 0.06) return 'Your head is cut off. Step back or tilt the phone up';
  if (feet - head < 0.33) return 'Come a little closer';
  const sy = mid(p, SHOULDER, 'y'), hy = mid(p, HIP, 'y'), ky = mid(p, KNEE, 'y'), torso = hy - sy;
  if (torso <= 0 || ky - hy < torso * 0.45) return 'Stand up straight';
  if (Math.abs(mid(p, SHOULDER, 'x') - mid(p, HIP, 'x')) > torso * 0.3) return 'Stand up straight, phone upright';
  if (view === 'turn') {
    // Arms straight out in front at shoulder height keep them clear of the chest, waist and hips from every angle.
    const level = ELBOW.every((e, i) => Math.abs(p[e].y - p[SHOULDER[i]].y) < torso * 0.4);
    return level ? null : 'Hold both arms straight out in front of you';
  }
  const turn = Math.abs(p[11].x - p[12].x) / torso; // shoulder width against torso length: wide = facing, narrow = side-on
  if (view === 'side') {
    if (turn > 0.42) return 'Turn to your side, arms straight out in front';
    // Hanging arms hide the waist and back, so both must point forward at about shoulder height.
    const forward = ELBOW.every((e, i) => Math.abs(p[e].x - p[SHOULDER[i]].x) > torso * 0.28 && Math.abs(p[e].y - p[SHOULDER[i]].y) < torso * 0.4);
    return forward ? null : 'Hold both arms straight out in front of you';
  }
  if (turn < 0.5) return 'Face the camera';
  const out = (i: number) => Math.abs(p[WRIST[i]].x - p[HIP[i]].x);
  if (out(0) < torso * 0.22 || out(1) < torso * 0.22) return 'Move your arms away from your body';
  if (Math.max(p[ELBOW[0]].y, p[ELBOW[1]].y) < sy) return 'Lower your arms';
  return null;
}

const ARMS = 'Move your arms a little further from your body', PLAIN = 'Stand against a plain background with good light';
const LENS = 0.8;       // focal length as a share of the frame's long side; typical for phone and laptop video
const HAIR = 0.008;     // hair adds roughly this share of height above the head
const TOES = { front: 0.09, side: 0.075 }; // how far the lowest visible part of the feet is in front of the body, as a share of height

/**
 * Measures the outline. The typed height is the ruler, corrected for perspective: feet are nearer the camera than the
 * body and so look lower, and a leaning phone stretches one end of the picture. Returns a hint if it can't be trusted.
 */
function measure(mask: Float32Array, p: NormalizedLandmark[], view: View, tilt: number, f: Frame, phi = 0): Front | Side | Turn | string {
  const N = SIDE, at = (x: number, y: number) => mask[y * N + x], on = (x: number, y: number) => at(x, y) > 0.5;
  const sy = mid(p, SHOULDER, 'y') * N, hy = mid(p, HIP, 'y') * N, torso = hy - sy;
  const rowMax = (y: number) => { let m = 0, n = 0; for (let x = 0; x < N; x++) { const v = at(x, y); if (v > 0.5) n++; if (v > m) m = v; } return n > 3 ? Math.max(m, 0.51) : Math.min(m, 0.5); };
  const end = (y: number, step: 1 | -1) => { // last row with the person in it, to a fraction of a pixel
    while (y + step >= 0 && y + step < N && rowMax(y + step) > 0.5) y += step;
    const inside = rowMax(y), next = y + step >= 0 && y + step < N ? rowMax(y + step) : 0;
    return y + 0.5 + step * Math.min(1, (inside - 0.5) / Math.max(inside - next, 1e-3));
  };
  const top = end(Math.round(Math.min(p[EAR[0]].y, p[EAR[1]].y, p[NOSE].y) * N), -1), bottom = end(Math.round(Math.max(p[ANKLE[0]].y, p[ANKLE[1]].y) * N), 1);
  if (bottom - top < torso * 2.6 || bottom - top > torso * 5) return PLAIN;

  // Camera model, in units of the person's height. slope(y) is how steeply the line of sight through row y rises.
  const focal = LENS * N, slope = (y: number) => Math.tan(tilt + Math.atan((N / 2 - y) / focal));
  const a = (phi * Math.PI) / 180, sTop = slope(top), sBottom = slope(bottom);
  const ahead = view === 'turn' ? TOES.front * Math.cos(a) + TOES.side * Math.sin(a) : TOES[view];
  const far = (1 + HAIR - ahead * sBottom) / (sTop - sBottom), eye = -(far - ahead) * sBottom; // distance to the body, height of the camera
  if (!(far > 0.6 && far < 6)) return PLAIN;
  const rowAt = (height: number) => N / 2 - focal * Math.tan(Math.atan((height - eye) / far) - tilt);
  const perPixel = (y: number) => far * (Math.cos(tilt) + slope(y) * Math.sin(tilt)) / focal;
  const heightAt = (y: number) => eye + far * slope(y);
  // Proportions from the joints, for the 3D figure: shoulder joints apart, hip joints above the floor.
  const shoulder = Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y) * N * perPixel(sy), leg = heightAt(hy);

  const axis = (y: number) => { const t = (y - sy) / torso; return (mid(p, SHOULDER, 'x') * (1 - t) + mid(p, HIP, 'x') * t) * N; };
  /** The unbroken stretch around the body's centre line, with edges to a fraction of a pixel. */
  const run = (y: number): [number, number] | null => {
    const c = Math.round(axis(y)); if (c < 1 || c >= N - 1 || y < 0 || y >= N) return null;
    let s = -1; for (let d = 0; d < torso * 0.15 && s < 0; d++) { if (on(c - d, y)) s = c - d; else if (on(c + d, y)) s = c + d; }
    if (s < 0) return null;
    let a = s, b = s;
    while (a > 0 && on(a - 1, y)) a--;
    while (b < N - 1 && on(b + 1, y)) b++;
    const edge = (x: number, o: number) => (o < 0 || o >= N ? 0.5 : (at(x, y) - 0.5) / Math.max(at(x, y) - at(o, y), 1e-3));
    return [a + 0.5 - edge(a, a - 1), b + 0.5 + edge(b, b + 1)];
  };
  /** Average size over a thin band of the body between two heights. */
  const size = (low: number, high: number) => {
    const rows: { y: number; a: number; b: number }[] = [];
    for (let y = Math.round(rowAt(high)); y <= rowAt(low); y++) { const r = run(y); if (r) rows.push({ y, a: r[0], b: r[1] }); }
    if (rows.length < 2) return 0;
    const [da, db] = refine(rows, f, (bottom - top) * 0.012);
    return median(rows.map((r) => (r.b + db - r.a - da) * perPixel(r.y)));
  };
  const widest = (low: number, high: number) => { let m = 0; for (let h = low; h < high; h += 0.01) m = Math.max(m, size(h, h + 0.015)); return m; };

  // Heights where a tailor measures, as a share of stature (averages from the ANSUR II body survey).
  if (view === 'turn') {
    // The arms are held out in front at shoulder height, clear of the waist and hips from every angle. Near the chest an
    // arm can still graze the outline, so chest is skipped in those frames.
    // An arm is in the way when any part of it, allowing for its thickness, crosses an edge of the outline near this height.
    const armNear = (h: number) => {
      const y = Math.round(rowAt(h)), body = run(y); if (!body) return true;
      const m = 0.035 / perPixel(y);
      return [0, 1].some((i) => {
        const arm = [SHOULDER[i], ELBOW[i], WRIST[i], HAND[i]].map((j) => [p[j].x * N, p[j].y * N]);
        for (let n = 1; n < arm.length; n++) {
          const [u, v] = [arm[n - 1], arm[n]];
          if (y < Math.min(u[1], v[1]) - m || y > Math.max(u[1], v[1]) + m) continue;
          const lo = Math.min(u[0], v[0]) - m, hi = Math.max(u[0], v[0]) + m;
          if ((body[0] > lo && body[0] < hi) || (body[1] > lo && body[1] < hi)) return true;
        }
        return false;
      });
    };
    const clear = (lo: number, hi: number) => ![lo, (lo + hi) / 2, hi].some(armNear);
    const t: Turn = { phi, leg };
    if (phi < 15) t.shoulder = shoulder;
    if (clear(0.7, 0.74)) t.chest = widest(0.7, 0.74) || undefined;
    t.waist = size(0.592, 0.612) || undefined;
    t.hip = widest(0.49, 0.53) || undefined;
    return t.chest || t.waist || t.hip ? t : ARMS;
  }
  if (view === 'side') {
    const s = { chestD: widest(0.7, 0.74), waistD: size(0.592, 0.612), hipD: widest(0.49, 0.53) };
    return s.chestD && s.waistD && s.hipD ? s : PLAIN;
  }
  // An arm or hand touching the body would be measured as body, so each arm must be clear of it.
  for (const h of [0.5, 0.53, 0.56, 0.6, 0.64]) {
    const y = Math.round(rowAt(h)), body = run(y); if (!body) return PLAIN;
    for (const i of [0, 1]) {
      const arm = [SHOULDER[i], ELBOW[i], WRIST[i], HAND[i]].map((j) => [p[j].x * N, p[j].y * N]);
      const j = arm.findIndex((q, n) => n > 0 && q[1] >= y); if (j < 0) continue; // the hand ends above this row
      const [a, b] = [arm[j - 1], arm[j]], x = a[0] + ((b[0] - a[0]) * (y - a[1])) / Math.max(b[1] - a[1], 1);
      if (x > body[0] - 2 && x < body[1] + 2) return ARMS;
    }
  }
  const s = { waistW: size(0.592, 0.612), hipW: widest(0.49, 0.53), shoulder, leg };
  return !s.waistW || !s.hipW ? PLAIN : s.hipW > s.waistW * 1.7 ? ARMS : s;
}

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

/** The engine's outline is soft. This looks for the real edge next to it on the full-resolution frame, and returns how far to move each side. */
function refine(rows: { y: number; a: number; b: number }[], f: Frame, reach: number): [number, number] {
  const z = 1 / f.k; if (z < 1.2) return [0, 0];
  const x0 = Math.max(0, Math.floor((Math.min(...rows.map((r) => r.a)) - reach * 2 - f.ox) * z)), x1 = Math.min(f.sw, Math.ceil((Math.max(...rows.map((r) => r.b)) + reach * 2 - f.ox) * z));
  const y0 = Math.max(0, Math.floor((rows[0].y - f.oy) * z)), y1 = Math.min(f.sh, Math.ceil((rows[rows.length - 1].y + 1 - f.oy) * z));
  const w = x1 - x0, h = y1 - y0; if (w < 8 || h < 1) return [0, 0];
  sharp ??= document.createElement('canvas'); if (sharp.width < w) sharp.width = w; if (sharp.height < h) sharp.height = h;
  const g = sharp.getContext('2d', { willReadFrequently: true })!; g.drawImage(f.src, x0, y0, w, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, R = Math.round(reach * z), B = Math.max(2, Math.round(z));
  const shift = (side: 'a' | 'b') => {
    const found: number[] = [];
    for (const r of rows) {
      const y = Math.min(h - 1, Math.max(0, Math.round((r.y + 0.5 - f.oy) * z - y0))), c = (r[side] - f.ox) * z - x0;
      let best = 0, where = 0;
      for (let o = -R; o <= R; o++) {
        const x = Math.round(c) + o; if (x - B < 0 || x + B >= w) continue;
        let diff = 0; for (let ch = 0; ch < 3; ch++) { let l = 0, q = 0; for (let n = 0; n < B; n++) { l += d[(y * w + x - 1 - n) * 4 + ch]; q += d[(y * w + x + n) * 4 + ch]; } diff += Math.abs(l - q) / B; }
        const score = diff * (1 - 0.5 * Math.abs(o / R)); // prefer edges near the outline
        if (score > best) { best = score; where = x - c; }
      }
      if (best > 45) found.push(where / z); // a clear edge, not noise or a soft shadow
    }
    if (found.length < rows.length * 0.6) return 0;
    const m = median(found), spread = median(found.map((v) => Math.abs(v - m)));
    return spread < reach * 0.35 ? m : 0;
  };
  return [shift('a'), shift('b')];
}

/** Middle value of every frame, and how much the frames disagreed (0.01 = 1%). */
export function settle<T extends Front | Side>(all: T[]): { sizes: T; spread: number } {
  const out = {} as Record<string, number>; let spread = 0;
  for (const k of Object.keys(all[0])) { const v = all.map((a) => (a as Record<string, number>)[k]); out[k] = median(v); spread = Math.max(spread, median(v.map((x) => Math.abs(x - out[k]))) / out[k]); }
  return { sizes: out as T, spread };
}

/**
 * Girth from the turning scan. Around any convex outline, the girth equals pi times its average width over every
 * direction (Cauchy's formula), which is what a tape bridging the body measures. Widths are binned by angle, a smooth
 * curve is fitted through the bins (filling angles an arm hid), and its average is taken. Shares of height, or undefined
 * when the turn didn't cover enough angles for that level.
 */
export function turnGirths(all: Turn[]): { chest?: number; waist?: number; hip?: number } {
  const out: Record<string, number | undefined> = {};
  const row = (phi: number, terms: number) => [1, Math.cos((2 * phi * Math.PI) / 180), Math.cos((4 * phi * Math.PI) / 180)].slice(0, terms);
  for (const k of ['chest', 'waist', 'hip'] as const) {
    // With their back to the camera, arms held forward point away and look lower, so chest is read facing the camera.
    const pts = all.filter((t) => t[k] && !(k === 'chest' && t.away)).map((t) => ({ phi: t.phi, w: t[k]!, bin: Math.min(5, Math.floor(t.phi / 15)) }));
    const per = [0, 1, 2, 3, 4, 5].map((b) => pts.filter((q) => q.bin === b));
    const bins = per.filter((v) => v.length >= 2).length;
    if (bins < 3 || !(per[0].length + per[1].length) || !(per[4].length + per[5].length)) { out[k] = undefined; continue; }
    const terms = bins >= 5 ? 3 : 2;
    // Every angle counts equally, however many frames it got. An arm only ever adds width, so readings well above the
    // fitted curve are dropped and the curve fitted again.
    let keep = pts.map(() => true), c: number[] | null = null;
    for (let it = 0; it < 4; it++) {
      const use = pts.filter((_, i) => keep[i]);
      const wt = use.map((q) => 1 / Math.sqrt(use.filter((o) => o.bin === q.bin).length));
      c = solve(use.map((q, i) => row(q.phi, terms).map((x) => x * wt[i])), use.map((q, i) => q.w * wt[i]));
      if (!c) break;
      const res = pts.map((q) => (q.w - dotRow(row(q.phi, terms), c!)) / c![0]);
      const spread = Math.max(median(res.filter((_, i) => keep[i]).map(Math.abs)) * 1.5, 0.01);
      keep = res.map((r) => r < 2.5 * spread);
    }
    if (!c) { out[k] = undefined; continue; }
    // The average width can't lie outside the widths actually seen.
    const mids = per.filter((v) => v.length >= 2).map((v) => median(v.map((q) => q.w)));
    out[k] = Math.PI * Math.min(Math.max(c[0], Math.min(...mids)), Math.max(...mids));
  }
  return out;
}
const dotRow = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

/** Least squares for a handful of unknowns (normal equations). */
function solve(A: number[][], y: number[]): number[] | null {
  const n = A[0].length, M = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => A.reduce((s, r) => s + r[i] * r[j], 0)), A.reduce((s, r, k) => s + r[i] * y[k], 0)]);
  for (let i = 0; i < n; i++) {
    let best = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[best][i])) best = r;
    [M[i], M[best]] = [M[best], M[i]]; if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/** Everything a full turn tells us: front widths and side depths from the frames that face or side-on, and girths. */
export function fromTurn(all: Turn[]): { front: Partial<Front>; side: Partial<Side>; girth: ReturnType<typeof turnGirths>; build: Trusted } {
  const pick = (k: 'chest' | 'waist' | 'hip' | 'shoulder' | 'leg', ok: (t: Turn) => boolean) => { const v = all.filter((t) => t[k] && ok(t)).map((t) => t[k]!); return v.length >= 2 ? median(v) : undefined; };
  const facing = (t: Turn) => t.phi < 12 && !t.away, side = (t: Turn) => t.phi > 78;
  return {
    front: { waistW: pick('waist', facing), hipW: pick('hip', facing) },
    side: { chestD: pick('chest', side), waistD: pick('waist', side), hipD: pick('hip', side) },
    girth: turnGirths(all),
    build: trusted({ shoulder: pick('shoulder', facing), leg: pick('leg', () => true) }, 'turn'),
  };
}

/**
 * Joint readings corrected to the figure's joints, with how far to trust them (0 = use a typical figure, 1 = use as is).
 * Tested on 84 synthetic bodies of known shape: with arms held forward the shoulder points sit closer together, and the
 * engine places hip joints a little low. The turn's readings are noisier than a still photo's, so they count for less.
 */
export type Trusted = Build & { trust: number };
const CAL = { turn: { shoulder: 0.0454, leg: 0.0091, trust: 0.45 }, front: { shoulder: 0.0076, leg: 0.0116, trust: 0.75 } };
export function trusted(b: Build, view: 'turn' | 'front'): Trusted {
  const c = CAL[view];
  return { shoulder: b.shoulder && b.shoulder + c.shoulder, leg: b.leg && b.leg + c.leg, trust: c.trust };
}

/** How much of the turn has been seen: 0 to 1, from six bands of angle, each needing a few clear frames. */
export function turnCover(all: Turn[]): number {
  let n = 0;
  for (let b = 0; b < 6; b++) if (all.filter((t) => t.waist && t.phi >= b * 15 && t.phi < (b + 1) * 15 + (b === 5 ? 1 : 0)).length >= 3) n++;
  const faced = all.some((t) => !t.away && t.phi < 12), back = all.some((t) => t.away);
  return (n + (faced ? 1 : 0) + (back ? 1 : 0)) / 8;
}

/**
 * Which way the person faces, in degrees: 0 facing the camera, 90 turned to their left, 180 back to the camera.
 * For the 3D try-on's "turn with me" view. Null when no single person is in view.
 */
export function bodyYaw(pose: PoseLandmarker, src: HTMLVideoElement | HTMLImageElement): { yaw: number; raw: number; away: boolean } | null {
  const sw = 'videoWidth' in src ? src.videoWidth : src.naturalWidth, sh = 'videoHeight' in src ? src.videoHeight : src.naturalHeight;
  if (!sw || !sh) return null;
  if (!canvas) { canvas = document.createElement('canvas'); canvas.width = canvas.height = SIDE; }
  const k = SIDE / Math.max(sw, sh), w = sw * k, h = sh * k, g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(src, (SIDE - w) / 2, (SIDE - h) / 2, w, h);
  const r = pose.detect(canvas);
  try {
    if (r.worldLandmarks.length !== 1) return null;
    const q = r.worldLandmarks[0], p = r.landmarks[0];
    const dx = (q[11].x - q[12].x + q[23].x - q[24].x) / 2, dz = (q[11].z - q[12].z + q[23].z - q[24].z) / 2;
    const raw = (Math.atan2(dz, dx) * 180) / Math.PI;
    const away = q[0].z > (q[11].z + q[12].z) / 2 || (p[0].visibility ?? 1) < 0.5;
    return { yaw: (raw + 360) % 360, raw, away };
  } finally { r.close(); }
}

/**
 * For the photoreal try-on's pictures, taken in a last relaxed turn: which way the person faces (raw degrees, compared
 * with where they started), whether their arms hang naturally, and a box round them in the frame's own pixels.
 */
export function poseShot(pose: PoseLandmarker, src: HTMLVideoElement) {
  const sw = src.videoWidth, sh = src.videoHeight;
  if (!sw || !sh) return null;
  if (!canvas) { canvas = document.createElement('canvas'); canvas.width = canvas.height = SIDE; }
  const k = SIDE / Math.max(sw, sh), w = sw * k, h = sh * k, ox = (SIDE - w) / 2, oy = (SIDE - h) / 2, g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(src, ox, oy, w, h);
  const r = pose.detect(canvas);
  try {
    if (r.worldLandmarks.length !== 1) return null;
    const q = r.worldLandmarks[0], p = r.landmarks[0];
    const dx = (q[11].x - q[12].x + q[23].x - q[24].x) / 2, dz = (q[11].z - q[12].z + q[23].z - q[24].z) / 2;
    const raw = (Math.atan2(dz, dx) * 180) / Math.PI, away = q[0].z > (q[11].z + q[12].z) / 2 || (p[0].visibility ?? 1) < 0.5;
    const sy = mid(p, SHOULDER, 'y'), hy = mid(p, HIP, 'y'), torso = hy - sy;
    const armsDown = torso > 0 && WRIST.every((i) => p[i].y > sy + torso * 0.6) && ELBOW.every((i) => p[i].y > sy + torso * 0.15);
    const px = (v: NormalizedLandmark) => [(v.x * SIDE - ox) / k, (v.y * SIDE - oy) / k];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const v of p) { const [x, y] = px(v); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const tall = y1 - y0; y0 -= tall * 0.12; y1 += tall * 0.05; const cx = (x0 + x1) / 2, half = Math.max((x1 - x0) / 2 + tall * 0.08, tall * 0.34);
    const box = [Math.max(0, cx - half), Math.max(0, y0), Math.min(sw, cx + half), Math.min(sh, y1)];
    const whole = y0 >= -tall * 0.02 && y1 <= sh * 1.01 && FOOT.some((i) => (p[i].visibility ?? 1) > 0.5);
    return { raw, away, armsDown, box, whole };
  } finally { r.close(); }
}
