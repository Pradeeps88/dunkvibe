// Poses a garment GLB on the tracked body. The garment keeps its real size (metres, from the GLB) and is placed on
// the body rather than stretched to it: the collar sits at the base of the neck, sleeves pivot at the shopper's own
// shoulders and point at their elbows, the lower torso follows the hips (with a spring, so the hem lags and sways).
// A size that is too small for the body is pushed out by the fit morphs instead of being scaled up.
//
// Scene space is the screen (the same as lib/tryon/rig): x right, y up in display pixels, z towards the viewer.
import * as THREE from 'three';
import { LM, Sway, Tracked } from '@/lib/tryon/rig';
import type { CutInfo } from './registry';

export type Capsule = { a: THREE.Vector3; b: THREE.Vector3; r: number; on: boolean; mask: boolean };
export type Pose = {
  /** world matrices for hips, chest, upperarm_L, upperarm_R, as deltas from the bind pose */
  deltas: [THREE.Matrix4, THREE.Matrix4, THREE.Matrix4, THREE.Matrix4];
  occluders: Record<'forearmL' | 'forearmR' | 'upperL' | 'upperR' | 'handL' | 'handR' | 'neck' | 'yoke' | 'head', Capsule>;
  /** 0 arms by the sides … 1 arms at the sleeve's rest angle or above: more folds under the arm when low */
  armDrop: number;
};

const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const mid = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().add(b).multiplyScalar(0.5);
const T = (p: THREE.Vector3) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
const S = (k: number) => new THREE.Matrix4().makeScale(k, k, k);

export class GarmentRig {
  private sway = new Sway();
  private prevArm: { L?: THREE.Vector3; R?: THREE.Vector3 } = {};
  reset() { this.sway.reset(); this.prevArm = {}; }

  /** `pxPerMetre`: display pixels per true metre (tracker scale over the height calibration). */
  solve(t: Tracked, cut: CutInfo, pxPerMetre: number, dt: number): Pose {
    const b = cut.rig.bind, P = t.p, SL = P[LM.shL], SR = P[LM.shR], HL = P[LM.hipL], HR = P[LM.hipR];
    const sM = mid(SL, SR), hM = mid(HL, HR), g = pxPerMetre;
    // chest frame: x across the shoulders, y up the spine, z out of the chest
    const X = SL.clone().sub(SR).normalize(), up = sM.clone().sub(hM);
    const Y = up.clone().addScaledVector(X, -X.dot(up)).normalize(), Z = X.clone().cross(Y).normalize();
    const R = new THREE.Matrix4().makeBasis(X, Y, Z);
    const mSL = V(b.shoulderL), mSR = V(b.shoulderR), mo = mid(mSL, mSR), mh = mid(V(b.hipL), V(b.hipR));
    const chest = T(sM).multiply(R).multiply(S(g)).multiply(T(mo.clone().negate()));
    // lower torso: hangs from the chest (no stretching to the body's length), turns and leans with the hips
    const Xh0 = HL.clone().sub(HR).normalize(), Xh = Xh0.addScaledVector(Y, -Xh0.dot(Y)).normalize(), Zh = Xh.clone().cross(Y).normalize();
    const Rh = new THREE.Matrix4().makeBasis(Xh, Y, Zh), Rrel = Rh.clone().multiply(R.clone().transpose());
    const pivot = mh.clone().applyMatrix4(chest);
    const off = this.sway.step(hM, dt, t.shoulderPx * 0.05);
    const hips = T(pivot.clone().add(off)).multiply(Rrel).multiply(T(pivot.clone().negate())).multiply(chest);
    // sleeves: rest direction carried onto the body, turned to point at the tracked elbow, pivoting at the shoulder
    const R3 = new THREE.Matrix3().setFromMatrix4(R);
    const seen = (i: number) => t.vis[i] > 0.4;
    let armDrop = 0;
    const arm = (S0: THREE.Vector3, mS: THREE.Vector3, rest: number[], E: THREE.Vector3, ok: boolean, key: 'L' | 'R') => {
      const a0 = V(rest).applyMatrix3(R3).normalize();
      let d1 = ok ? E.clone().sub(S0).normalize() : this.prevArm[key] ?? a0;
      if (d1.dot(Y) > 0.85) d1 = d1.clone().addScaledVector(Y, -0.3).normalize(); // never into the shoulder line
      this.prevArm[key] = d1;
      const drop = Math.max(0, Math.min(1, (a0.dot(Y) - d1.dot(Y)) / 0.6)); armDrop += drop / 2;
      const q = new THREE.Quaternion().setFromUnitVectors(a0, d1);
      // the sleeve's axis runs a little under the shoulder-to-elbow line, which is fine at its rest angle but puts
      // it inside the arm once the arm hangs down: carry it out to centre the tube on the arm (~3 cm at the side)
      const side = key === 'L' ? 1 : -1, outward = X.clone().multiplyScalar(side).addScaledVector(d1, -side * X.dot(d1)).normalize();
      const shift = outward.multiplyScalar(0.03 * g * drop);
      return T(S0.clone().add(shift)).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(R).multiply(S(g)).multiply(T(mS.clone().negate()));
    };
    const armL = arm(SL, mSL, b.armDirL, P[LM.elL], seen(LM.elL), 'L');
    const armR = arm(SR, mSR, b.armDirR, P[LM.elR], seen(LM.elR), 'R');

    // what hides the cloth: forearms and hands (shaped by the person mask), upper arms crossing the chest, neck, head
    const w = t.shoulderPx, front = (p: THREE.Vector3) => p.clone().sub(sM).dot(Z) > w * 0.2;
    const ears = seen(LM.earL) && seen(LM.earR) ? mid(P[LM.earL], P[LM.earR]) : sM.clone().addScaledVector(Y, w * 0.62);
    const cap = (a: THREE.Vector3, bb: THREE.Vector3, r: number, on: boolean, mask = true): Capsule => ({ a, b: bb, r, on, mask });
    const hand = (wr: number, ix: number) => cap(P[wr], seen(ix) ? P[wr].clone().lerp(P[ix], 1.3) : P[wr], w * 0.13, seen(wr));
    return {
      deltas: [hips, chest, armL, armR], armDrop,
      occluders: {
        forearmL: cap(P[LM.elL], P[LM.wrL], w * 0.12, seen(LM.elL) && seen(LM.wrL)),
        forearmR: cap(P[LM.elR], P[LM.wrR], w * 0.12, seen(LM.elR) && seen(LM.wrR)),
        upperL: cap(SL.clone().lerp(P[LM.elL], 0.35), P[LM.elL], w * 0.13, seen(LM.elL) && front(P[LM.elL])),
        upperR: cap(SR.clone().lerp(P[LM.elR], 0.35), P[LM.elR], w * 0.13, seen(LM.elR) && front(P[LM.elR])),
        handL: hand(LM.wrL, LM.idxL), handR: hand(LM.wrR, LM.idxR),
        neck: cap(sM.clone().addScaledVector(Y, w * 0.1), ears, w * 0.16, t.facing === 'front'),
        // base of the neck and top of the back: fill the collar so its inside back isn't seen through the front
        yoke: cap(sM.clone().addScaledVector(X, -w * 0.22).addScaledVector(Y, w * 0.17).addScaledVector(Z, -w * 0.1), sM.clone().addScaledVector(X, w * 0.22).addScaledVector(Y, w * 0.17).addScaledVector(Z, -w * 0.1), w * 0.13, t.facing === 'front', false),
        head: cap(ears, ears.clone().addScaledVector(Y, w * 0.25), w * 0.3, true),
      },
    };
  }
}
