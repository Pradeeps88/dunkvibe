// Body-to-garment fitting. Works in metres: the garment is modelled at real size, the body's size comes from the
// tracker (or, when the shopper has done the calibrated fit scan, from that), and the two are compared region by
// region. The result drives the garment's morph targets (size grading, and pushing the cloth out where the body
// would otherwise poke through) and a plain-language fit readout.
//
// Limits, stated so nothing over-claims: MediaPipe's 3D points are in metres but their scale comes from a learned
// average body, so without a known height every length is an estimate. Circumferences are never seen by a single
// camera; without a fit scan they are estimated from shoulder and hip width. The readout says which it is.
import type { Landmark } from '@mediapipe/tasks-vision';
import { LM } from '@/lib/tryon/rig';
import type { FitProfile } from '@/lib/fit';
import type { CutInfo, Measure } from './registry';

export type BodyEstimate = { chest: number; waist: number; shoulder: number; torso: number; calibrated: boolean; source: 'scan' | 'profile' | 'camera' }; // cm
export type Region = { label: string; ease: number; word: string };
export type FitReport = { chest: Region; waist: Region; length: { word: string; cm: number }; source: BodyEstimate['source']; calibrated: boolean };

const d3 = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Smooths noisy per-frame body measures (median of the last few seconds). */
export class BodyMeter {
  private shoulder: number[] = []; private hip: number[] = []; private torso: number[] = []; private height: number[] = [];
  reset() { this.shoulder = []; this.hip = []; this.torso = []; this.height = []; }
  add(world: Landmark[], vis: number[]) {
    const ok = (i: number) => (vis[i] ?? 0) > 0.6, keep = (a: number[], v: number) => { a.push(v); if (a.length > 90) a.shift(); };
    if (ok(LM.shL) && ok(LM.shR)) keep(this.shoulder, d3(world[LM.shL], world[LM.shR]));
    if (ok(LM.hipL) && ok(LM.hipR)) {
      keep(this.hip, d3(world[LM.hipL], world[LM.hipR]));
      if (ok(LM.shL) && ok(LM.shR)) keep(this.torso, (d3(world[LM.shL], world[LM.hipL]) + d3(world[LM.shR], world[LM.hipR])) / 2);
    }
    if (ok(LM.nose) && ok(LM.anL) && ok(LM.anR)) keep(this.height, (world[LM.anL].y + world[LM.anR].y) / 2 - world[LM.nose].y);
  }
  private static med(a: number[]) { if (a.length < 8) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }
  /** Factor from tracker metres to true metres: from the shopper's own height when we know it and see them whole. */
  calibration(fit: FitProfile | null): number {
    const h = BodyMeter.med(this.height);
    if (!fit?.height || !h) return 1;
    // nose to ankle is about 0.875 of standing height
    return Math.min(1.25, Math.max(0.8, (fit.height / 100) * 0.875 / h));
  }
  estimate(fit: FitProfile | null): BodyEstimate | null {
    const sh = BodyMeter.med(this.shoulder), hip = BodyMeter.med(this.hip), torso = BodyMeter.med(this.torso);
    if (!sh) return null;
    const k = this.calibration(fit), calibrated = k !== 1;
    const shoulder = sh * k * 100, torsoCm = (torso || sh * 1.3) * k * 100;
    if (fit) return { chest: fit.chest, waist: fit.waist, shoulder, torso: torsoCm, calibrated: fit.source !== 'typed', source: fit.source === 'typed' ? 'profile' : 'scan' };
    // shoulder joint span to chest girth, hip joint span to waist girth: population ratios, an estimate only
    return { chest: shoulder * 2.55, waist: (hip ? hip * k * 100 : shoulder * 0.72) * 3.15, shoulder, torso: torsoCm, calibrated, source: 'camera' };
  }
}

const word = (ease: number) => (ease < 2 ? 'Tight' : ease < 8 ? 'Close' : ease < 16 ? 'Regular' : ease < 28 ? 'Relaxed' : 'Very roomy');

export function fitReport(m: Measure, b: BodyEstimate): FitReport {
  const waistGarment = m.chest * 0.97;
  const hemBelowHip = m.length - (b.torso + 4); // garment length from the shoulder top vs shoulder-to-hip
  return {
    chest: { label: 'Chest', ease: Math.round(m.chest - b.chest), word: word(m.chest - b.chest) },
    waist: { label: 'Waist', ease: Math.round(waistGarment - b.waist), word: word(waistGarment - b.waist) },
    length: { cm: Math.round(hemBelowHip), word: hemBelowHip < -2 ? 'Above the hip' : hemBelowHip < 8 ? 'At the hip' : hemBelowHip < 18 ? 'Below the hip' : 'Long' },
    source: b.source, calibrated: b.calibrated,
  };
}

export type Morphs = { size_step: number; chest_out: number; waist_out: number };

/**
 * Morph weights for a size on a body: the size grade, then the cloth pushed out (in cm, radially) wherever the
 * body plus a minimum of 3 cm movement ease is bigger than the garment, so it drapes over rather than through.
 */
export function morphsFor(cut: CutInfo, size: string, b: BodyEstimate | null): Morphs {
  const sizes = Object.keys(cut.measurements), i = Math.max(0, sizes.indexOf(size)), base = Math.max(0, sizes.indexOf(cut.baseSize));
  const m = cut.measurements[size] ?? cut.measurements[cut.baseSize];
  const push = (body: number, garment: number) => Math.min(9, Math.max(0, (body + 3 - garment) / (2 * Math.PI)));
  return { size_step: i - base, chest_out: b ? push(b.chest, m.chest) : 0, waist_out: b ? push(b.waist, m.chest * 0.97) : 0 };
}
