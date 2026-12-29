// Live body tracking for the AR try-on: MediaPipe Pose Landmarker in video mode, run entirely in the browser from
// the files bundled in /vision (nothing is fetched from another server, no frame leaves the device).
import type { NormalizedLandmark, Landmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { aiSupported, unsupported } from '@/lib/bodyscan';
import { loadVision } from '../vision';

let live: Promise<PoseLandmarker> | null = null;

/** Video-mode tracker. Tries the GPU first (fast on most phones and laptops) and falls back to the CPU. */
export function loadLiveEngine(): Promise<PoseLandmarker> {
  live ??= (async () => {
    if (!aiSupported()) throw unsupported();
    const { FilesetResolver, PoseLandmarker } = await loadVision();
    const files = await FilesetResolver.forVisionTasks('/vision');
    const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/vision/pose_landmarker_lite.task', delegate },
      runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })().catch((e) => { live = null; throw e; });
  return live;
}

// The tracker places points correctly on square input: each frame is letterboxed into this square first.
const SIDE = 384;
let square: HTMLCanvasElement | null = null;
let last = 0;
export type Detection = { points: NormalizedLandmark[]; world: Landmark[] } | null;

/** One frame: body points in the source's own 0-1 coordinates, and in metres round the hips. */
export function detect(pose: PoseLandmarker, src: HTMLVideoElement | HTMLImageElement, sw: number, sh: number): Detection {
  if (!sw || !sh) return null;
  if (!square) { square = document.createElement('canvas'); square.width = square.height = SIDE; }
  const k = SIDE / Math.max(sw, sh), w = sw * k, h = sh * k, ox = (SIDE - w) / 2, oy = (SIDE - h) / 2;
  const g = square.getContext('2d')!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(src, ox, oy, w, h);
  const t = Math.max(last + 1, performance.now()); last = t; // video mode needs rising timestamps
  const r = pose.detectForVideo(square, t);
  try {
    if (!r.landmarks.length) return null;
    const points = r.landmarks[0].map((p) => ({ ...p, x: (p.x * SIDE - ox) / w, y: (p.y * SIDE - oy) / h }));
    return { points, world: r.worldLandmarks[0] };
  } finally { r.close(); }
}

/** WebGL is needed to draw the garment. */
export function webglAvailable(): boolean {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export type CameraProblem = 'insecure' | 'nocamera' | 'denied' | 'busy' | 'unknown';
/** Why the camera couldn't start, in a form the fitting room can explain. */
export function cameraProblem(e: unknown): CameraProblem {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'Insecure') return 'insecure';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'nocamera';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy';
  return 'unknown';
}

/** Opens a camera: 'user' is the front (selfie) camera, 'environment' the back one. */
export async function openCamera(facing: 'user' | 'environment'): Promise<MediaStream> {
  if (typeof window !== 'undefined' && !window.isSecureContext) throw Object.assign(new Error('insecure'), { name: 'Insecure' });
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'NotFoundError' });
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } });
  } catch (e) {
    // some devices reject the size hints: try again with any camera on that side
    if ((e as { name?: string })?.name === 'OverconstrainedError') return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing } });
    throw e;
  }
}
