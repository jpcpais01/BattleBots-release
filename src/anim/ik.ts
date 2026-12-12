import { Matrix4, Quaternion, Vector3 } from 'three';

/**
 * Analytic two-bone IK in the parent space of the root joint.
 * Limbs hang along -Y in joint-local space; the hinge (knee/elbow) bends the lower bone about the
 * limb-plane normal. Allocation-free after module load.
 */
const _dirT = new Vector3();
const _perp = new Vector3();
const _n = new Vector3();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _m = new Matrix4();
const _q = new Quaternion();
const SOFT_R0 = 0.6;
const clampN = (x: number): number => (x < -1 ? -1 : x > 1 ? 1 : x);

export interface TwoBoneResult {
  /** unit vector root->mid joint */
  dir1: Vector3;
  /** unit vector mid joint->end */
  dir2: Vector3;
  /** hinge flexion angle (0 = straight) */
  flex: number;
  /** limb-plane normal (rotation axis from dir1 to dir2), parent space */
  normal: Vector3;
  /** true when the target was out of reach and got clamped */
  clamped: boolean;
  /** unit vector (perpendicular to the root->target line) the mid joint was pushed toward: the elbow/knee plane direction */
  perp: Vector3;
}

export function makeTwoBoneResult(): TwoBoneResult {
  return { dir1: new Vector3(), dir2: new Vector3(), flex: 0, normal: new Vector3(), clamped: false, perp: new Vector3() };
}

/**
 * @param root joint position, target wanted end position (same space), l1/l2 bone lengths
 * @param pole direction the mid joint (knee/elbow) should point towards
 */
export function solveTwoBone(root: Vector3, target: Vector3, l1: number, l2: number, pole: Vector3, out: TwoBoneResult, soft = 0): TwoBoneResult {
  _dirT.subVectors(target, root);
  const rawD = _dirT.length() || 1e-6;
  _dirT.multiplyScalar(1 / rawD);
  // never reach the locked-out singularity: flexion there changes ~sqrt(distance), which turns a gentle retraction into a 40+ deg/frame elbow/knee snap.
  // The folded end is just as touchy (the root->target direction swings wildly when the hand sits on the shoulder), so a hinge never folds past ~145 deg either.
  const maxD = (l1 + l2) * 0.982;
  const minD = Math.max(Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.34);
  // soft saturation near full reach: a target past the reach still moves the limb a little, so a fist driven beyond its range does not freeze
  // dead straight and then jerk back on the first frame of the retraction (the arm keeps easing out and starts back at once)
  let dd = rawD;
  if (soft > 0) {
    const k0 = maxD * 0.72;
    if (rawD > k0) {
      const span = maxD - k0;
      dd = rawD + (k0 + span * Math.tanh((rawD - k0) / span) - rawD) * soft;
    }
  }
  let d = Math.min(maxD, Math.max(minD, dd));
  out.clamped = rawD > maxD;
  // soft lock-out: over the last stretch of the reach the hinge angle is made linear in reach (instead of ~sqrt), so a hand / foot that
  // travels at constant speed straightens the elbow / knee at constant angular speed (a servo, not a snap)
  const r0 = SOFT_R0 * maxD;
  if (soft > 0 && d > r0) {
    const c2 = 2 * l1 * l2;
    const f0 = Math.acos(clampN((r0 * r0 - l1 * l1 - l2 * l2) / c2));
    const f1 = Math.acos(clampN((maxD * maxD - l1 * l1 - l2 * l2) / c2));
    const f = f0 + (f1 - f0) * ((d - r0) / (maxD - r0));
    d += (Math.sqrt(Math.max(1e-6, l1 * l1 + l2 * l2 + c2 * Math.cos(f))) - d) * soft;
  }
  const cosA = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const A = Math.acos(cosA);
  const cosK = Math.min(1, Math.max(-1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)));
  out.flex = Math.PI - Math.acos(cosK);
  _perp.copy(pole).addScaledVector(_dirT, -pole.dot(_dirT));
  if (_perp.lengthSq() < 1e-8) _perp.set(0, 0, 1).addScaledVector(_dirT, -_dirT.z);
  _perp.normalize();
  out.perp.copy(_perp);
  out.dir1.copy(_dirT).multiplyScalar(Math.cos(A)).addScaledVector(_perp, Math.sin(A));
  // mid joint position, then direction to the (clamped) end point
  _n.copy(root).addScaledVector(out.dir1, l1);
  _x.copy(root).addScaledVector(_dirT, d).sub(_n);
  out.dir2.copy(_x).normalize();
  out.normal.crossVectors(_perp, _dirT).normalize();
  return out;
}

/**
 * Convert an IK solution into local joint rotations.
 * The upper bone frame has Y = -dir1 (limb axis) and Z as close to `forward` as possible; the lower
 * bone is the hinge rotation about the plane normal expressed in the upper bone frame.
 */
export function applyLimbRotations(res: TwoBoneResult, forward: Vector3, upperOut: Quaternion, lowerOut: Quaternion): void {
  _y.copy(res.dir1).negate();
  _z.copy(forward).addScaledVector(_y, -forward.dot(_y));
  if (_z.lengthSq() < 1e-8) _z.set(1, 0, 0).addScaledVector(_y, -_y.x);
  _z.normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  upperOut.setFromRotationMatrix(_m);
  _q.copy(upperOut).invert();
  _n.copy(res.normal).applyQuaternion(_q);
  lowerOut.setFromAxisAngle(_n, res.flex);
}

/**
 * Pole-driven limb orientation (no dependence on a "forward" hint, so it never degenerates when a limb
 * points straight along the reference axis). hingeSign: -1 for arms (elbow folds toward +Z in the rest frame),
 * +1 for legs (knee folds toward -Z for the shin). The mid joint ends up on the pole side of the root-target line.
 */
export function applyLimbPole(res: TwoBoneResult, hingeSign: 1 | -1, upperOut: Quaternion, lowerOut: Quaternion): void {
  _y.copy(res.dir1).negate();
  _x.copy(res.normal).multiplyScalar(hingeSign);
  _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z);
  upperOut.setFromRotationMatrix(_m);
  lowerOut.set(Math.sin((hingeSign * res.flex) / 2), 0, 0, Math.cos((hingeSign * res.flex) / 2));
}

const _tq = new Vector3();
const _tp = new Vector3();
const _tc = new Vector3();

/**
 * Keeps the elbow plane continuous: the mid joint's direction (rotation about the root->target axis) may not turn more than
 * `maxTwist` rad since last step. Where the authored pole becomes (anti)parallel to the arm the solution flips by up to 180
 * degrees in a single frame; this turns that flip into a quick but bounded swing. Modifies `pole` in place.
 */
export function limitPoleTwist(root: Vector3, target: Vector3, pole: Vector3, prevPerp: Vector3, maxTwist: number): void {
  _dirT.subVectors(target, root);
  const dl = _dirT.length();
  if (dl < 1e-6) return;
  _dirT.multiplyScalar(1 / dl);
  _tq.copy(prevPerp).addScaledVector(_dirT, -prevPerp.dot(_dirT));
  const ql = _tq.length();
  if (ql < 1e-4) return;
  _tq.multiplyScalar(1 / ql);
  _tp.copy(pole).addScaledVector(_dirT, -pole.dot(_dirT));
  const pl = _tp.length();
  if (pl < 1e-5) {
    pole.copy(_tq);
    return;
  }
  _tp.multiplyScalar(1 / pl);
  _tc.crossVectors(_tq, _tp);
  const phi = Math.atan2(_dirT.dot(_tc), _tq.dot(_tp));
  if (Math.abs(phi) <= maxTwist) return;
  const m = phi > 0 ? maxTwist : -maxTwist;
  _tc.crossVectors(_dirT, _tq);
  pole.copy(_tq).multiplyScalar(Math.cos(m)).addScaledVector(_tc, Math.sin(m));
}
