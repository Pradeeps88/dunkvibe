// Finds a person in a camera frame or photo and reads body widths from their outline. Everything runs in the browser:
// no frame is uploaded or stored.
import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';

export type View = 'front' | 'side';
/** Widths as a share of the person's height, so the height they typed turns them into cm. */
export type Widths = { chest: number; waist: number; hip: number };
export type Reading = { ok: boolean; hint: string; widths?: Widths; points?: NormalizedLandmark[] };

let engine: Promise<PoseLandmarker> | null = null;
export function loadEngine(): Promise<PoseLandmarker> {
  engine ??= (async () => {
    const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('/vision');
    return PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/vision/pose_landmarker_lite.task', delegate: 'CPU' },
      runningMode: 'IMAGE', numPoses: 2, outputSegmentationMasks: true,
    });
  })().catch((e) => { engine = null; throw e; });
  return engine;
}

// Every frame is fitted into this fixed square: enough detail for the outline, light enough for phones. The engine places
// body points correctly only on square input, and it aborts on some other widths.
const SIDE = 640;
let canvas: HTMLCanvasElement | null = null;
export function read(pose: PoseLandmarker, src: HTMLVideoElement | HTMLImageElement, view: View): Reading {
  const sw = 'videoWidth' in src ? src.videoWidth : src.naturalWidth, sh = 'videoHeight' in src ? src.videoHeight : src.naturalHeight;
  if (!sw || !sh) return { ok: false, hint: 'Starting the camera…' };
  if (!canvas) { canvas = document.createElement('canvas'); canvas.width = canvas.height = SIDE; }
  const k = SIDE / Math.max(sw, sh), w = sw * k, h = sh * k, g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(src, (SIDE - w) / 2, (SIDE - h) / 2, w, h);
  const photoTop = (SIDE - h) / 2 / SIDE, photoHeight = h / SIDE;
  const r = pose.detect(canvas);
  try {
    if (!r.landmarks.length) return { ok: false, hint: 'Step back until your whole body is in the frame' };
    if (r.landmarks.length > 1) return { ok: false, hint: 'Only one person in the frame, please' };
    const points = r.landmarks[0], bad = pose_problem(points, view, photoTop, photoHeight);
    if (bad) return { ok: false, hint: bad, points };
    const m = r.segmentationMasks![0], widths = outline(m.getAsFloat32Array(), m.width, m.height, points, view);
    return typeof widths === 'string' ? { ok: false, hint: widths, points } : { ok: true, hint: 'Perfect, hold still', widths, points };
  } finally { r.close(); }
}

const NOSE = 0, EAR = [7, 8], SHOULDER = [11, 12], ELBOW = [13, 14], WRIST = [15, 16], HIP = [23, 24], KNEE = [25, 26], ANKLE = [27, 28], FOOT = [29, 30, 31, 32];
const mid = (p: NormalizedLandmark[], [a, b]: number[], ax: 'x' | 'y') => (p[a][ax] + p[b][ax]) / 2;

function pose_problem(p: NormalizedLandmark[], view: View, photoTop: number, photoHeight: number): string | null {
  const seen = (i: number) => (p[i].visibility ?? 1) > 0.5;
  const either = (a: number[]) => a.some(seen);
  if (!either(SHOULDER) || !either(HIP)) return 'Step back until your whole body is in the frame';
  const inPhoto = (y: number) => (y - photoTop) / photoHeight;
  const feet = inPhoto(Math.max(...FOOT.map((i) => p[i].y))), head = inPhoto(p[NOSE].y);
  if (!either(ANKLE) || feet > 0.985) return 'Your feet are cut off. Step back or tilt the phone down';
  if (head < 0.06) return 'Your head is cut off. Step back or tilt the phone up';
  if (feet - head < 0.45) return 'Come a little closer';
  const sy = mid(p, SHOULDER, 'y'), hy = mid(p, HIP, 'y'), ky = mid(p, KNEE, 'y'), torso = hy - sy;
  if (torso <= 0 || ky - hy < torso * 0.45) return 'Stand up straight';
  if (Math.abs(mid(p, SHOULDER, 'x') - mid(p, HIP, 'x')) > torso * 0.3) return 'Stand up straight, phone upright';
  const turn = Math.abs(p[11].x - p[12].x) / torso; // shoulder width against torso length: wide = facing, narrow = side-on
  if (view === 'side') return turn > 0.42 ? 'Turn to your side, arms relaxed' : null;
  if (turn < 0.5) return 'Face the camera';
  const out = (i: number) => Math.abs(p[WRIST[i]].x - p[HIP[i]].x);
  if (out(0) < torso * 0.22 || out(1) < torso * 0.22) return 'Move your arms away from your body';
  if (Math.max(p[ELBOW[0]].y, p[ELBOW[1]].y) < sy) return 'Lower your arms';
  return null;
}

const ARMS = 'Move your arms a little further from your body', PLAIN = 'Stand against a plain background with good light';

/** Reads the outline: total height, then the body's width at chest, waist and hip. Returns a hint if it can't be trusted. */
function outline(mask: Float32Array, w: number, h: number, p: NormalizedLandmark[], view: View): Widths | string {
  const on = (x: number, y: number) => mask[y * w + x] > 0.5;
  const sy = mid(p, SHOULDER, 'y') * h, hy = mid(p, HIP, 'y') * h, torso = hy - sy;
  const axis = (y: number) => { const t = (y - sy) / torso; return (mid(p, SHOULDER, 'x') * (1 - t) + mid(p, HIP, 'x') * t) * w; };
  const rowHas = (y: number) => { let n = 0; for (let x = 0; x < w; x++) if (on(x, y)) n++; return n > w * 0.01; };
  let top = -1, bottom = -1;
  const earY = Math.min(p[EAR[0]].y, p[EAR[1]].y, p[NOSE].y) * h;
  for (let y = Math.round(earY); y >= 0 && rowHas(y); y--) top = y;
  for (let y = Math.round(Math.max(p[ANKLE[0]].y, p[ANKLE[1]].y) * h); y < h && rowHas(y); y++) bottom = y;
  if (top < 0 || bottom < 0 || bottom - top < torso * 2.6 || bottom - top > torso * 5) return PLAIN;
  const tall = bottom - top + 1;

  // Width of the unbroken stretch around the body's centre line.
  const run = (y: number): [number, number] | null => {
    const c = Math.round(axis(y)); if (c < 0 || c >= w || y < 0 || y >= h) return null;
    let start = -1; for (let d = 0; d < torso * 0.15 && start < 0; d++) { if (on(c - d, y)) start = c - d; else if (on(c + d, y)) start = c + d; }
    if (start < 0) return null;
    let a = start, b = start;
    while (a > 0 && on(a - 1, y)) a--;
    while (b < w - 1 && on(b + 1, y)) b++;
    return [a, b];
  };
  const width = (y: number) => { const r = run(y); return r ? r[1] - r[0] + 1 : 0; };
  const band = (from: number, to: number) => {
    const v: number[] = []; for (let y = Math.round(sy + torso * from); y <= sy + torso * to; y++) { const n = width(y); if (n) v.push(n); }
    return v.sort((x, y) => x - y);
  };
  const at = (v: number[], q: number) => v[Math.min(v.length - 1, Math.floor(v.length * q))] ?? 0;
  const waist = at(band(0.62, 0.74), 0.5), hip = at(band(0.9, 1.12), 0.85);   // trouser waist; widest point around the hip joint
  let chest = at(band(0.24, 0.36), 0.5);                                      // just under the armpits
  if (view === 'front') {
    // Arms that touch the body would be measured as body, so there must be daylight between them at the waist. The chest
    // is read on the first rows below the point where the arms separate.
    const arms = (y: number) => { const body = run(y); if (!body) return false; let l = 0, r = 0; for (let x = 0; x < w; x++) if (on(x, y)) { if (x < body[0]) l++; else if (x > body[1]) r++; } return l > 1 && r > 1; };
    let split = -1;
    for (let y = Math.round(sy + torso * 0.15); y < sy + torso * 0.62 && split < 0; y++) if ([0, 1, 2, 3].every((d) => arms(y + d))) split = y;
    if (split < 0) return ARMS;
    const clear: number[] = []; // only rows with daylight on both sides
    for (let y = Math.max(split, Math.round(sy + torso * 0.24)); y < sy + torso * 0.62; y++) if (arms(y)) clear.push(width(y));
    chest = at(clear.slice(0, Math.max(4, Math.round(torso * 0.14))).sort((x, y) => x - y), 0.5);
    if (hip > chest * 1.45 || waist > chest * 1.35) return ARMS; // a hand resting on the hip
  }
  if (!chest || !waist || !hip) return PLAIN;
  return { chest: chest / tall, waist: waist / tall, hip: hip / tall };
}

export function middle(all: Widths[]): Widths {
  const m = (k: keyof Widths) => { const v = all.map((a) => a[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  return { chest: m('chest'), waist: m('waist'), hip: m('hip') };
}
