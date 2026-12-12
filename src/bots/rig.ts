/**
 * Joint hierarchy (DESIGN §6.1). Segment lengths and joint offsets come from the part dimensions,
 * so tall/short/wide bots all pose correctly.
 *
 *   root -> pelvis -> spine -> chest -> neck -> head
 *   chest -> clavicle.L/R -> upperArm -> forearm -> hand(bone 0) -> fingers (thumb/index/middle/ring x 2)
 *   pelvis -> thigh.L/R -> shin -> foot -> toe
 *
 * Bots face +Z. Left side = +X, right side = -X.
 */
import { Bone, Euler, Group, Object3D, Quaternion, type Vector3 } from 'three';
import type { ArmDims, ChestDims, CoreDims, FistDims, HeadDims, LegDims } from './data/types';
import type { BuildParts } from './data/stats';
import { DIGITS } from './geo/parts/common';

export interface RigDims {
  legLen: number;
  thigh: number;
  shin: number;
  footH: number;
  footLen: number;
  upper: number;
  fore: number;
  hipX: number;
  hipDrop: number;
  shoulderX: number;
  shoulderY: number;
  coreH: number;
  chestH: number;
  neckY: number;
  headNeck: number;
  headH: number;
  palmLen: number;
  fingerLen: number;
  /** pelvis joint height when standing straight */
  pelvisY: number;
  height: number;
}

export function computeRigDims(p: BuildParts): RigDims {
  const l = p.legs.dims as LegDims, c = p.core.dims as CoreDims, ch = p.chest.dims as ChestDims;
  const h = p.head.dims as HeadDims, a = p.arms.dims as ArmDims, f = p.fists.dims as FistDims;
  const legLen = l.thigh + l.shin + l.footH;
  const pelvisY = legLen + c.hipDrop;
  return {
    legLen, thigh: l.thigh, shin: l.shin, footH: l.footH, footLen: l.footLen,
    upper: a.upper, fore: a.fore,
    hipX: c.hipX, hipDrop: c.hipDrop,
    shoulderX: ch.shoulderX, shoulderY: ch.shoulderY,
    coreH: c.height, chestH: ch.height, neckY: ch.neckY, headNeck: h.neck, headH: h.height,
    palmLen: f.palmLen, fingerLen: f.finger,
    pelvisY,
    height: pelvisY + c.height + ch.height + h.neck + h.height,
  };
}

export type SideKey = 'L' | 'R';

export interface Joints {
  root: Group;
  pelvis: Object3D;
  spine: Object3D;
  chest: Object3D;
  neck: Object3D;
  head: Object3D;
  clav: Record<SideKey, Object3D>;
  upperArm: Record<SideKey, Object3D>;
  forearm: Record<SideKey, Object3D>;
  /** hand joint == palm bone (skeleton bone 0) */
  hand: Record<SideKey, Bone>;
  /** fingers[side][digit 0..3 = thumb,index,middle,ring][segment 0..1] */
  fingers: Record<SideKey, Bone[][]>;
  thigh: Record<SideKey, Object3D>;
  shin: Record<SideKey, Object3D>;
  foot: Record<SideKey, Object3D>;
  toe: Record<SideKey, Object3D>;
}

function j<T extends Object3D>(name: string, parent: Object3D, x = 0, y = 0, z = 0, obj?: T): T {
  const o = (obj ?? new Object3D()) as T;
  o.name = name;
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}

/** Create the joint hierarchy in the bind (T-ish, arms down, legs straight) pose. */
export function createJoints(d: RigDims): Joints {
  const root = new Group();
  root.name = 'bot';
  const pelvis = j('pelvis', root, 0, d.pelvisY, 0);
  const spine = j('spine', pelvis, 0, d.coreH, 0);
  const chest = j('chest', spine);
  const neck = j('neck', chest, 0, d.neckY, 0);
  const head = j('head', neck, 0, d.headNeck, 0);
  const sx = (s: SideKey): number => (s === 'L' ? 1 : -1);
  const mk = <T>(f: (s: SideKey) => T): Record<SideKey, T> => ({ L: f('L'), R: f('R') });
  const clav = mk((s) => j(`clavicle.${s}`, chest, sx(s) * d.shoulderX * 0.5, d.shoulderY, 0));
  const upperArm = mk((s) => j(`upperArm.${s}`, clav[s], sx(s) * d.shoulderX * 0.5, 0, 0));
  const forearm = mk((s) => j(`forearm.${s}`, upperArm[s], 0, -d.upper, 0));
  const hand = mk((s) => j(`hand.${s}`, forearm[s], 0, -d.fore, 0, new Bone()));
  const fingers = mk(() => [] as Bone[][]);
  const thigh = mk((s) => j(`thigh.${s}`, pelvis, sx(s) * d.hipX, -d.hipDrop, 0));
  const shin = mk((s) => j(`shin.${s}`, thigh[s], 0, -d.thigh, 0));
  const foot = mk((s) => j(`foot.${s}`, shin[s], 0, -d.shin, 0));
  const toe = mk((s) => j(`toe.${s}`, foot[s], 0, -d.footH * 0.5, d.footLen * 0.62));
  return { root, pelvis, spine, chest, neck, head, clav, upperArm, forearm, hand, fingers, thigh, shin, foot, toe };
}

// ---------------------------------------------------------------------------------------------
// Hurtboxes (capsules in joint-local space; stored now, used by combat in M2)
// ---------------------------------------------------------------------------------------------

export interface Hurtbox {
  id: string;
  /** body part used for damage routing: slot + side */
  slot: 'head' | 'chest' | 'core' | 'arms' | 'fists' | 'legs';
  side: 'L' | 'R' | 'C';
  joint: Object3D;
  /** capsule endpoints in joint-local space */
  a: [number, number, number];
  b: [number, number, number];
  radius: number;
}

export function createHurtboxes(p: BuildParts, d: RigDims, jt: Joints): Hurtbox[] {
  const out: Hurtbox[] = [];
  const h = p.head.dims as HeadDims, ch = p.chest.dims as ChestDims, co = p.core.dims as CoreDims;
  const ar = p.arms.dims as ArmDims, fi = p.fists.dims as FistDims, le = p.legs.dims as LegDims;
  out.push({ id: 'head', slot: 'head', side: 'C', joint: jt.head, a: [0, h.height * 0.3, 0], b: [0, h.height * 0.72, 0], radius: Math.max(h.width, h.depth) * 0.5 });
  out.push({ id: 'chest', slot: 'chest', side: 'C', joint: jt.chest, a: [0, ch.height * 0.2, 0], b: [0, ch.height * 0.82, 0], radius: Math.max(ch.depth * 0.5, ch.width * 0.33) });
  out.push({ id: 'core', slot: 'core', side: 'C', joint: jt.pelvis, a: [0, -co.pelvisH * 0.25, 0], b: [0, co.height, 0], radius: Math.max(co.pelvisD * 0.5, co.pelvisW * 0.34) });
  for (const s of ['L', 'R'] as SideKey[]) {
    out.push({ id: `upperArm.${s}`, slot: 'arms', side: s, joint: jt.upperArm[s], a: [0, -0.04, 0], b: [0, -ar.upper + 0.04, 0], radius: ar.rU * 1.25 });
    out.push({ id: `forearm.${s}`, slot: 'arms', side: s, joint: jt.forearm[s], a: [0, -0.04, 0], b: [0, -ar.fore + 0.04, 0], radius: ar.rF * 1.25 });
    out.push({ id: `hand.${s}`, slot: 'fists', side: s, joint: jt.hand[s], a: [0, -fi.palmLen * 0.4, 0], b: [0, -fi.palmLen - fi.finger * 0.45, 0], radius: fi.palmW * 0.6 });
    out.push({ id: `thigh.${s}`, slot: 'legs', side: s, joint: jt.thigh[s], a: [0, -0.05, 0], b: [0, -le.thigh + 0.05, 0], radius: le.rT * 1.15 });
    out.push({ id: `shin.${s}`, slot: 'legs', side: s, joint: jt.shin[s], a: [0, -0.05, 0], b: [0, -le.shin + 0.05, 0], radius: le.rS * 1.15 });
    out.push({ id: `foot.${s}`, slot: 'legs', side: s, joint: jt.foot[s], a: [0, -le.footH * 0.5, -le.footLen * 0.1], b: [0, -le.footH * 0.5, le.footLen * 0.5], radius: le.footW * 0.5 });
  }
  void d;
  return out;
}

// ---------------------------------------------------------------------------------------------
// Hand poses
// ---------------------------------------------------------------------------------------------

export type HandPoseName = 'fist' | 'open' | 'point' | 'thumbsUp' | 'peace' | 'relaxed';

/** curl radians per digit per segment [thumb, index, middle, ring] and thumb swing/spread */
interface HandPoseDef {
  curl: Array<[number, number]>;
  thumbSwing: number;
  spread: number;
  /** explicit index / middle splay (rad, opposite signs = a V): the peace sign has to read as a clear V from across the ring */
  vee?: [number, number];
}

const HAND_POSES: Record<HandPoseName, HandPoseDef> = {
  fist: { curl: [[0.95, 0.9], [1.5, 1.7], [1.55, 1.7], [1.5, 1.65]], thumbSwing: 0.55, spread: 0 },
  open: { curl: [[0.05, 0.05], [0.06, 0.05], [0.06, 0.05], [0.08, 0.06]], thumbSwing: -0.35, spread: 0.12 },
  relaxed: { curl: [[0.35, 0.3], [0.6, 0.6], [0.65, 0.65], [0.7, 0.7]], thumbSwing: 0.1, spread: 0.04 },
  point: { curl: [[0.9, 0.9], [0.0, 0.04], [1.55, 1.7], [1.5, 1.65]], thumbSwing: 0.5, spread: 0 },
  thumbsUp: { curl: [[0.0, 0.0], [1.5, 1.7], [1.55, 1.7], [1.5, 1.65]], thumbSwing: -0.55, spread: 0 },
  peace: { curl: [[0.95, 0.9], [0.0, 0.03], [0.0, 0.03], [1.5, 1.65]], thumbSwing: 0.55, spread: 0.2, vee: [0.42, -0.42] },
};

/**
 * Pose one hand's finger joints. `blend` (0..1) lerps from the current pose toward the named pose
 * (1 = snap). Finger rotation about Z curls toward the palm; mirrored on the right hand.
 */
export function poseHand(fingers: Bone[][], side: SideKey, pose: HandPoseName, blend = 1): void {
  const def = HAND_POSES[pose];
  const sgn = side === 'L' ? -1 : 1;
  for (let k = 0; k < DIGITS.length; k++) {
    const [c0, c1] = def.curl[k];
    const b0 = fingers[k][0], b1 = fingers[k][1];
    const spreadX = def.vee && (k === 1 || k === 2) ? def.vee[k - 1] : k === 0 ? 0 : (k === 1 ? 1 : k === 2 ? 0.2 : -0.9) * def.spread;
    const t0 = c0 * sgn;
    const t1 = c1 * sgn;
    if (blend >= 1) {
      b0.rotation.set(spreadX, 0, t0);
      b1.rotation.set(0, 0, t1);
      if (k === 0) b0.rotation.set(-0.35 - def.thumbSwing * 0.0, def.thumbSwing * 0.0 * sgn, t0);
    } else {
      b0.rotation.z += (t0 - b0.rotation.z) * blend;
      b1.rotation.z += (t1 - b1.rotation.z) * blend;
      b0.rotation.x += (spreadX - b0.rotation.x) * blend;
    }
    if (k === 0) {
      // thumb: tilt forward/out, swing across fingers on a fist
      const tx = -0.4 + def.thumbSwing * 0.1;
      b0.rotation.x += ((tx) - b0.rotation.x) * (blend >= 1 ? 1 : blend);
      b0.rotation.y += (def.thumbSwing * 0.55 * sgn * -1 - b0.rotation.y) * (blend >= 1 ? 1 : blend);
    }
  }
}

const _e = new Euler();
const _q = new Quaternion();
void _e;
void _q;

export type { Vector3 };
