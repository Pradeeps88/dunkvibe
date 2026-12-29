// Live tracking for the fitting room: MediaPipe Pose Landmarker (on this device, from the bundled /vision files)
// with its person-segmentation mask switched on. The landmarks pose the garment; the mask shapes the arm and hand
// stand-ins, so cloth is hidden only where the shopper's own arm actually is. No frame leaves the device.
import type { Landmark, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { aiSupported, unsupported } from '@/lib/bodyscan';
import { loadVision } from '@/lib/vision';

export const SIDE = 256; // tracker input: each frame is letterboxed into this square
let engine: Promise<{ pose: PoseLandmarker; delegate: 'GPU' | 'CPU' }> | null = null;

export function loadTracker(): Promise<{ pose: PoseLandmarker; delegate: 'GPU' | 'CPU' }> {
  engine ??= (async () => {
    if (!aiSupported()) throw unsupported();
    const { FilesetResolver, PoseLandmarker } = await loadVision();
    const files = await FilesetResolver.forVisionTasks('/vision');
    const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/vision/pose_landmarker_lite.task', delegate },
      runningMode: 'VIDEO', numPoses: 1, outputSegmentationMasks: true,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { return { pose: await make('GPU'), delegate: 'GPU' as const }; } catch { return { pose: await make('CPU'), delegate: 'CPU' as const }; }
  })().catch((e) => { engine = null; throw e; });
  return engine;
}

export type Frame = {
  points: NormalizedLandmark[]; world: Landmark[];
  /** person mask, SIDE x SIDE, 0-255, in the letterboxed square */
  mask: Uint8Array | null;
  /** where the source sits inside the square (for mapping the mask back) */
  box: { ox: number; oy: number; w: number; h: number };
  confidence: number;
};

let square: HTMLCanvasElement | null = null, last = 0;
const maskBuf = new Uint8Array(SIDE * SIDE);

export function track(pose: PoseLandmarker, src: HTMLVideoElement, sw: number, sh: number): Frame | null {
  if (!sw || !sh) return null;
  if (!square) { square = document.createElement('canvas'); square.width = square.height = SIDE; }
  const k = SIDE / Math.max(sw, sh), w = sw * k, h = sh * k, ox = (SIDE - w) / 2, oy = (SIDE - h) / 2;
  const g = square.getContext('2d', { willReadFrequently: false })!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(src, ox, oy, w, h);
  const t = Math.max(last + 1, performance.now()); last = t;
  const r = pose.detectForVideo(square, t);
  try {
    if (!r.landmarks.length) return null;
    const points = r.landmarks[0].map((p) => ({ ...p, x: (p.x * SIDE - ox) / w, y: (p.y * SIDE - oy) / h }));
    let mask: Uint8Array | null = null;
    const m = r.segmentationMasks?.[0];
    if (m && m.width === SIDE && m.height === SIDE) {
      const f = m.getAsFloat32Array();
      for (let i = 0; i < f.length; i++) maskBuf[i] = f[i] * 255;
      mask = maskBuf;
    }
    const core = [11, 12, 23, 24].map((i) => points[i]?.visibility ?? 0);
    return { points, world: r.worldLandmarks[0], mask, box: { ox, oy, w, h }, confidence: core.reduce((a, b) => a + b, 0) / core.length };
  } finally { r.close(); }
}
