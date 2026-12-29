// Turns tracked body points into the garment's bone transforms, frame by frame.
//
// Scene space is the screen: x right and y up in display pixels, z towards the viewer in the same pixels. The body's
// depth comes from the tracker's metric 3D points, scaled to pixels, so the tee turns with the person (front, side,
// back) and sleeves swing with the arms in 3D. Jitter is removed with One Euro filters; the hem lags a touch behind
// the hips on a spring, so the cloth sways instead of moving rigidly.
import * as THREE from 'three';
import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { Bind } from './garment';

export const LM = { nose: 0, eyeL: 2, eyeR: 5, earL: 7, earR: 8, mouthL: 9, mouthR: 10, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, idxL: 19, idxR: 20, hipL: 23, hipR: 24, knL: 25, knR: 26, anL: 27, anR: 28 } as const;
const PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];

/** One Euro filter: smooth when still, responsive when moving. */
class OneEuro {
  private x = NaN; private dx = 0;
  constructor(private minCut = 1.4, private beta = 0.012, private dCut = 1) {}
  private static a(cut: number, dt: number) { const r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  reset() { this.x = NaN; this.dx = 0; }
  filter(v: number, dt: number) {
    if (Number.isNaN(this.x) || dt <= 0) { this.x = v; return v; }
    const d = (v - this.x) / dt; this.dx += OneEuro.a(this.dCut, dt) * (d - this.dx);
    this.x += OneEuro.a(this.minCut + this.beta * Math.abs(this.dx), dt) * (v - this.x); return this.x;
  }
}

export type Mode = 'front' | 'side' | 'back';
export type Tracked = { p: THREE.Vector3[]; vis: number[]; facing: 'front' | 'back'; shoulderPx: number; hint: string; legs: boolean };

/** Maps a point in the source frame (0-1) to display pixels: set by the scene from the cover crop. */
export type ToScreen = (x: number, y: number) => [number, number];

export class BodyTracker {
  private f: OneEuro[] = Array.from({ length: 33 * 3 }, () => new OneEuro());
  private t = 0; private s = 0; private facing: 'front' | 'back' = 'front'; private vote = 0;
  reset() { this.f.forEach((x) => x.reset()); this.t = 0; this.s = 0; this.vote = 0; }
  /** Display pixels per tracker metre (0 until someone is tracked). */
  get scale() { return this.s; }

  /**
   * `still`: a photo, so no smoothing over time. Which way the person faces is found from the picture every frame
   * (the face is seen, or not), so turning round shows the garment's back; `mode` only biases an unclear frame.
   */
  update(points: NormalizedLandmark[], world: Landmark[], toScreen: ToScreen, mode: Mode, now: number, still = false): Tracked | null {
    const vis = points.map((p) => p.visibility ?? 1);
    const ok = (i: number) => vis[i] > 0.5;
    if (!ok(LM.shL) || !ok(LM.shR)) return null;
    const scr = points.map((p) => toScreen(p.x, p.y));
    // pixels per metre, from lengths seen on screen against the same lengths in metres (side-on views shrink both)
    const seg = (a: number, b: number) => [Math.hypot(scr[a][0] - scr[b][0], scr[a][1] - scr[b][1]), Math.hypot(world[a].x - world[b].x, world[a].y - world[b].y)];
    const parts = [seg(LM.shL, LM.shR)]; if (ok(LM.hipL) && ok(LM.hipR)) parts.push(seg(LM.hipL, LM.hipR), seg(LM.shL, LM.hipL), seg(LM.shR, LM.hipR));
    const px = parts.reduce((a, q) => a + q[0], 0), m = parts.reduce((a, q) => a + q[1], 0);
    if (m > 0.08) this.s = this.s && !still ? this.s * 0.85 + (px / m) * 0.15 : px / m;
    if (!this.s) return null;
    const raw = scr.map(([x, y], i) => new THREE.Vector3(x, -y, -world[i].z * this.s));
    // which way they face: the tracker labels points as if facing the camera, so a back view comes in mirrored.
    const X = raw[LM.shL].clone().sub(raw[LM.shR]), Y = new THREE.Vector3(0, 1, 0), z = X.clone().cross(Y).normalize().z;
    // the face: nose, eyes and mouth together. Clearly seen = facing the camera; clearly not = back to it.
    // And the nose in depth: ahead of the shoulders when facing the camera, behind them with the back turned.
    const face = (vis[LM.nose] + Math.max(vis[LM.eyeL], vis[LM.eyeR]) + (vis[LM.mouthL] + vis[LM.mouthR]) / 2) / 3;
    const ahead = (world[LM.shL].z + world[LM.shR].z) / 2 - world[LM.nose].z; // metres towards the camera
    // the tracker often reports the face as "visible" even from behind, so the depth cue carries more weight
    const score = (face - 0.6) * 1.0 + Math.max(-1, Math.min(1, ahead / 0.06)) * 1.5;
    // a photo the shopper has marked as front or back is taken at their word
    const lean = still && mode === 'back' ? -1 : still && mode === 'front' ? 1 : score > 1 ? 2 : score < -1 ? -2 : score > 0.4 ? 1 : score < -0.4 ? -1 : 0;
    this.vote = still ? lean * 4 : Math.max(-4, Math.min(4, this.vote + lean)); // a few frames in a row before it flips
    let want = this.facing;
    if (this.vote >= 3 || (still && lean > 0)) want = 'front'; else if (this.vote <= -3 || (still && lean < 0)) want = 'back';
    const swap = (want === 'front') !== (z > 0) && Math.abs(z) > 0.05;
    if (want !== this.facing) { this.facing = want; this.f.forEach((x) => x.reset()); }
    if (swap) for (const [a, b] of PAIRS) { [raw[a], raw[b]] = [raw[b], raw[a]]; [vis[a], vis[b]] = [vis[b], vis[a]]; }
    const dt = still ? 0 : this.t ? Math.min(0.2, (now - this.t) / 1000) : 0; this.t = now;
    const p = raw.map((v, i) => new THREE.Vector3(this.f[i * 3].filter(v.x, dt), this.f[i * 3 + 1].filter(v.y, dt), this.f[i * 3 + 2].filter(v.z, dt)));
    const shoulderPx = p[LM.shL].distanceTo(p[LM.shR]);
    // only the upper body in view (phone held close): place the hips from the shoulders
    if (!ok(LM.hipL) || !ok(LM.hipR)) {
      const down = new THREE.Vector3(0, -shoulderPx * 1.25, 0), c = p[LM.shL].clone().add(p[LM.shR]).multiplyScalar(0.5);
      const half = p[LM.shL].clone().sub(p[LM.shR]).multiplyScalar(0.42);
      p[LM.hipL] = c.clone().add(down).add(half); p[LM.hipR] = c.clone().add(down).sub(half);
    }
    const legs = ok(LM.hipL) && ok(LM.hipR) && vis[LM.knL] > 0.5 && vis[LM.knR] > 0.5;
    if (legs && (vis[LM.anL] < 0.4 || vis[LM.anR] < 0.4)) { // ankles out of frame: carry the shins straight on from the thighs
      for (const [h, k, a] of [[LM.hipL, LM.knL, LM.anL], [LM.hipR, LM.knR, LM.anR]]) if (vis[a] < 0.4) p[a] = p[k].clone().add(p[k].clone().sub(p[h]).multiplyScalar(0.95));
    }
    const hint = !ok(LM.hipL) || !ok(LM.hipR) ? 'Step back a little so your hips are in view' : '';
    return { p, vis, facing: this.facing, shoulderPx, hint, legs };
  }
}

export type Capsule = { a: THREE.Vector3; b: THREE.Vector3; r: number; on: boolean };
export type Solved = { bones: THREE.Matrix4[]; legs: boolean; occluders: { forearmL: Capsule; forearmR: Capsule; upperL: Capsule; upperR: Capsule; neck: Capsule; yoke: Capsule; head: Capsule; handL: Capsule; handR: Capsule } };

const v = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const mid = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().add(b).multiplyScalar(0.5);

/** Hem sway: a slightly under-damped spring on the lower torso's position. */
export class Sway {
  private pos: THREE.Vector3 | null = null; private vel = new THREE.Vector3();
  reset() { this.pos = null; this.vel.set(0, 0, 0); }
  step(target: THREE.Vector3, dt: number, limit: number) {
    if (!this.pos || dt <= 0) { this.pos = target.clone(); return new THREE.Vector3(); }
    const k = 140, c = 2 * Math.sqrt(k) * 0.55, steps = Math.ceil(dt / 0.008), h = dt / steps;
    for (let i = 0; i < steps; i++) { const acc = target.clone().sub(this.pos).multiplyScalar(k).sub(this.vel.clone().multiplyScalar(c)); this.vel.addScaledVector(acc, h); this.pos.addScaledVector(this.vel, h); }
    const off = this.pos.clone().sub(target); if (off.length() > limit) off.setLength(limit); return off;
  }
}

/** Bone transforms (chest, hips, left arm, right arm) taking the garment from its bind pose onto the tracked body. */
export function solve(t: Tracked, bind: Bind, sway: Sway, dt: number, prevArm: { L?: THREE.Vector3; R?: THREE.Vector3 }): Solved {
  const P = t.p, SL = P[LM.shL], SR = P[LM.shR], HL = P[LM.hipL], HR = P[LM.hipR];
  const sM = mid(SL, SR), hM = mid(HL, HR);
  const X = SL.clone().sub(SR).normalize(), up = sM.clone().sub(hM);
  const Y = up.clone().addScaledVector(X, -X.dot(up)).normalize(), Z = X.clone().cross(Y).normalize();
  const R = new THREE.Matrix4().makeBasis(X, Y, Z);
  const mSL = v(bind.shoulderL), mSR = v(bind.shoulderR), mHL = v(bind.hipL), mHR = v(bind.hipR), mo = mid(mSL, mSR), mh = mid(mHL, mHR);
  const sx = SL.distanceTo(SR) / mSL.distanceTo(mSR), sy = sM.distanceTo(hM) / mo.distanceTo(mh), sz = sx;
  const T = (p: THREE.Vector3) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
  const S = (a: number, b: number, c: number) => new THREE.Matrix4().makeScale(a, b, c);
  // tracked shoulder points sit at the joints, a little below the top of the shoulder: lift the collar to the neck
  const chest = T(sM.clone().addScaledVector(Y, SL.distanceTo(SR) * 0.045)).multiply(R).multiply(S(sx, sy, sz)).multiply(T(mo.clone().negate()));
  // lower torso: turns with the hips; the hem keeps most of its own width
  const Xh0 = HL.clone().sub(HR).normalize(), Xh = Xh0.addScaledVector(Y, -Xh0.dot(Y)).normalize(), Zh = Xh.clone().cross(Y).normalize();
  const sxh = 0.6 * sx + 0.4 * (HL.distanceTo(HR) / mHL.distanceTo(mHR));
  const off = sway.step(hM, dt, t.shoulderPx * 0.05);
  const hip = T(hM.clone().add(off)).multiply(new THREE.Matrix4().makeBasis(Xh, Y, Zh)).multiply(S(sxh, sy, sxh)).multiply(T(mh.clone().negate()));
  // arms: the rest direction carried onto the body, then turned to point at the tracked elbow
  const RS = new THREE.Matrix3().setFromMatrix4(R.clone().multiply(S(sx, sy, sz))), su = 0.6 * sx + 0.4 * sy;
  const armBone = (S0: THREE.Vector3, mS: THREE.Vector3, dirRest: number[], E: THREE.Vector3, seen: boolean, key: 'L' | 'R') => {
    const a0 = v(dirRest).applyMatrix3(RS).normalize();
    let d1 = seen ? E.clone().sub(S0).normalize() : prevArm[key] ?? a0;
    // never point up into the body's own shoulder line beyond what a sleeve can do
    if (d1.dot(Y) > 0.85) d1 = d1.clone().addScaledVector(Y, -0.3).normalize();
    prevArm[key] = d1;
    const q = new THREE.Quaternion().setFromUnitVectors(a0, d1);
    return T(S0).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(R).multiply(S(su, su, su)).multiply(T(mS.clone().negate()));
  };
  const seen = (i: number) => t.vis[i] > 0.4;
  const armL = armBone(SL, mSL, bind.armDirL, P[LM.elL], seen(LM.elL), 'L');
  const armR = armBone(SR, mSR, bind.armDirR, P[LM.elR], seen(LM.elR), 'R');
  // legs: each bone turns with the hips, then swings from its joint to the tracked knee or ankle; it stretches along
  // its length to the tracked length and keeps the hips' width scale across
  const Rh = new THREE.Matrix4().makeBasis(Xh, Y, Zh), Rh3 = new THREE.Matrix3().setFromMatrix4(Rh);
  const legBone = (A: THREE.Vector3, B: THREE.Vector3, mA: number[], mB: number[]) => {
    const ma = v(mA), am = v(mB).sub(ma), lm = am.length() || 1; am.divideScalar(lm);
    const lt = A.distanceTo(B), sl = lt / lm, sw = Math.max(sxh, 0.92 * sx); // never narrower than the body that wears them
    const Sax = new THREE.Matrix4().set( // sw across, sl along the bone
      sw + (sl - sw) * am.x * am.x, (sl - sw) * am.x * am.y, (sl - sw) * am.x * am.z, 0,
      (sl - sw) * am.y * am.x, sw + (sl - sw) * am.y * am.y, (sl - sw) * am.y * am.z, 0,
      (sl - sw) * am.z * am.x, (sl - sw) * am.z * am.y, sw + (sl - sw) * am.z * am.z, 0, 0, 0, 0, 1);
    const a0 = am.clone().applyMatrix3(Rh3).normalize(), a1 = lt > 1e-3 ? B.clone().sub(A).normalize() : a0;
    const q = new THREE.Quaternion().setFromUnitVectors(a0, a1);
    return T(A).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(Rh).multiply(Sax).multiply(T(ma.clone().negate()));
  };
  const thighL = legBone(HL, P[LM.knL], bind.hipL, bind.kneeL), thighR = legBone(HR, P[LM.knR], bind.hipR, bind.kneeR);
  const shinL = legBone(P[LM.knL], P[LM.anL], bind.kneeL, bind.ankleL), shinR = legBone(P[LM.knR], P[LM.anR], bind.kneeR, bind.ankleR);

  // what hides the cloth: forearms and hands in front of it, upper arms crossing the chest, the neck and head
  const w = t.shoulderPx, front = (p: THREE.Vector3) => p.clone().sub(sM).dot(Z) > w * 0.22;
  const ears = seen(LM.earL) && seen(LM.earR) ? mid(P[LM.earL], P[LM.earR]) : sM.clone().addScaledVector(Y, w * 0.62);
  const cap = (a: THREE.Vector3, b: THREE.Vector3, r: number, on = true): Capsule => ({ a, b, r, on });
  const hand = (wr: number, ix: number) => cap(P[wr], seen(ix) ? mid(P[wr], P[ix]) : P[wr], w * 0.09, seen(wr));
  return {
    bones: [chest, hip, armL, armR, thighL, thighR, shinL, shinR], legs: t.legs,
    occluders: {
      forearmL: cap(P[LM.elL], P[LM.wrL], w * 0.085, seen(LM.elL) && seen(LM.wrL)),
      forearmR: cap(P[LM.elR], P[LM.wrR], w * 0.085, seen(LM.elR) && seen(LM.wrR)),
      upperL: cap(SL.clone().lerp(P[LM.elL], 0.35), P[LM.elL], w * 0.12, seen(LM.elL) && front(P[LM.elL])),
      upperR: cap(SR.clone().lerp(P[LM.elR], 0.35), P[LM.elR], w * 0.12, seen(LM.elR) && front(P[LM.elR])),
      neck: cap(sM.clone().addScaledVector(Y, w * 0.1), ears, w * 0.16, t.facing === 'front'),
      // the base of the neck and the top of the back (trapezius): on a person they fill the collar, so the inside of
      // the back neckband is never seen through the front opening
      yoke: cap(sM.clone().addScaledVector(X, -w * 0.22).addScaledVector(Y, w * 0.19).addScaledVector(Z, -w * 0.09), sM.clone().addScaledVector(X, w * 0.22).addScaledVector(Y, w * 0.19).addScaledVector(Z, -w * 0.09), w * 0.13, t.facing === 'front'),
      head: cap(ears, ears.clone().addScaledVector(Y, w * 0.25), w * 0.3, true),
      handL: hand(LM.wrL, LM.idxL), handR: hand(LM.wrR, LM.idxR),
    },
  };
}
