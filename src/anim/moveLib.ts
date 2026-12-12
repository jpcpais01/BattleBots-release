/**
 * The move library (data). Pose values are normalized (see pose.ts): arm targets in units of arm length
 * relative to the shoulder, legs in units of leg length, angles in radians (orthodox convention).
 * Arm/leg index 0 = lead, 1 = rear. Every segment's pose is "guard + these channels", so channels a
 * segment omits relax back to guard by the end of that segment.
 */
import { E } from './curves';
import { compileMove, type CompiledMove, type MoveDef, type Phase, type SegDef } from './moves';
import type { SparsePose } from './pose';

const seg = (ph: Phase, dur: number, ease: number, pose: SparsePose = {}): SegDef => ({ ph, dur, ease, pose });
const ANT: Phase = 0, ACT: Phase = 1, REC: Phase = 2;

export const MOVES: Record<string, CompiledMove> = {};
const add = (d: MoveDef): MoveDef => {
  MOVES[d.id] = compileMove(d);
  return d;
};

/** shared whoosh / servo cues for a strike */
const strikeCues = (act: number, heavy = false): MoveDef['cues'] => [
  { t: 0.0, type: 'servo', arg: heavy ? 1 : 0.5 },
  { t: act - 0.01, type: 'whoosh', arg: heavy ? 1 : 0.5 },
];

// ==================================================================================================
// STRIKES
// ==================================================================================================

// All strikes follow the same shape so they read as weighty: coil (anticipation) -> travel (velocity-limited, hit window opens)
// -> follow-through (hit window stays open, the body keeps pushing) -> retract -> settle. The travel segments use the bounded
// `ext` curve and are long enough that no joint turns more than ~35 deg per 60 Hz step (see tools/jointprobe.mjs).

add({
  id: 'jab', kind: 'strike', input: 'jab', arm: 0, blendIn: 0.04,
  segs: [
    seg(ANT, 0.085, E.swing, { ax0: 0.26, ay0: 0.05, az0: 0.34, pDrop: 0.09, pYaw: -0.27, sYaw: -0.24, sPitch: 0.14, pZ: -0.02, aey0: -1, awr0: 0.2 }),
    seg(ACT, 0.125, E.ext, { hl1: 0.3, hl0: 0.12, ax0: 0.17, ay0: 0.07, az0: 0.97, aex0: 0.15, aim0: 1, pDrop: 0.07, pYaw: -0.08, sYaw: -0.1, sPitch: 0.2, pZ: 0.07, awr0: 1.35, ay1: 0.19, az1: 0.27, nPitch: 0.14 }),
    seg(ACT, 0.04, E.out2, { hl1: 0.3, hl0: 0.12, ax0: 0.17, ay0: 0.07, az0: 1.0, aex0: 0.15, aim0: 1, pDrop: 0.07, pYaw: -0.05, sYaw: -0.07, sPitch: 0.22, pZ: 0.1, awr0: 1.4, ay1: 0.19, az1: 0.27, nPitch: 0.14 }),
    seg(REC, 0.12, E.spline, { ax0: 0.22, ay0: 0.09, az0: 0.62, pDrop: 0.06, pYaw: -0.15, sYaw: -0.15, sPitch: 0.16, pZ: 0.04, awr0: 0.9 }),
    seg(REC, 0.15, E.spline),
  ],
  hit: { src: 'fist0', dmg: 15, force: 0.35, kb: 1.4, poise: 7, stun: 0.17, height: 'high', aim: ['head', 'chest'] },
  root: [{ t0: 0.05, t1: 0.26, z: 0.24, ease: E.out2 }, { t0: 0.27, t1: 0.48, z: -0.06, ease: E.io2 }],
  cancel: { from: 0.22, to: 0.48, chain: { jab: 'cross', heavy: 'hook', kick: 'frontKick', dodge: 'dodge', block: 'block' }, heavyFwd: 'uppercut', also: ['jab', 'lowKick', 'roundhouse', 'clinchIn'] },
  cues: strikeCues(0.1),
});

add({
  id: 'cross', kind: 'strike', input: 'jab', arm: 1, blendIn: 0.04,
  segs: [
    seg(ANT, 0.12, E.swing, { hl1: 0.15, pYaw: -0.52, sYaw: -0.2, pDrop: 0.11, pZ: -0.05, sPitch: 0.14, ax1: 0.14, ay1: 0.12, az1: 0.2, fv1: 1, ay0: 0.15, az0: 0.4, awr1: 0.3 }),
    seg(ACT, 0.13, E.ext, { hl1: 0.75, pYaw: 0.38, sYaw: -0.12, pDrop: 0.08, pZ: 0.13, sPitch: 0.22, ax1: 0.12, ay1: 0.1, az1: 0.97, aim1: 1, fv1: 1, awr1: 1.35, ay0: 0.17, az0: 0.36, nPitch: 0.14 }),
    seg(ACT, 0.045, E.out2, { hl1: 0.85, pYaw: 0.44, sYaw: -0.1, pDrop: 0.08, pZ: 0.17, sPitch: 0.24, ax1: 0.12, ay1: 0.1, az1: 1.0, aim1: 1, fv1: 1, awr1: 1.4, ay0: 0.17, az0: 0.36, nPitch: 0.14 }),
    seg(REC, 0.13, E.spline, { hl1: 0.3, pYaw: 0.15, sYaw: -0.2, pZ: 0.07, pDrop: 0.07, sPitch: 0.18, ax1: 0.16, ay1: 0.13, az1: 0.6, fv1: 1, awr1: 0.8 }),
    seg(REC, 0.18, E.spline),
  ],
  hit: { src: 'fist1', dmg: 26, force: 0.6, kb: 2.4, poise: 13, stun: 0.22, height: 'high', aim: ['head', 'chest'] },
  root: [{ t0: 0.1, t1: 0.29, z: 0.3, ease: E.out2 }, { t0: 0.31, t1: 0.53, z: -0.08, ease: E.io2 }],
  cancel: { from: 0.26, to: 0.53, chain: { jab: 'jab', heavy: 'hook', kick: 'roundhouse', dodge: 'dodge', block: 'block' }, heavyFwd: 'uppercut', also: ['lowKick', 'frontKick', 'clinchIn'] },
  cues: strikeCues(0.12),
});

add({
  id: 'hook', kind: 'strike', input: 'heavy', arm: 0, blendIn: 0.05,
  segs: [
    seg(ANT, 0.21, E.sinIO, { hl1: 0.25, ax0: 0.62, ay0: 0.08, az0: 0.26, aex0: 1, aey0: 0.12, awr0: 0.6, pYaw: -0.55, sYaw: -0.32, pDrop: 0.14, pZ: -0.05, sPitch: 0.1, sRoll: 0.1, ay1: 0.2, az1: 0.28, nPitch: 0.1 }),
    seg(ACT, 0.155, E.ext, { hl0: 0.45, hl1: 0.4, ax0: -0.14, ay0: 0.14, az0: 0.66, aex0: 0.9, aey0: 0.22, aim0: 0.55, awr0: 1.1, pYaw: 0.12, sYaw: -0.12, pDrop: 0.1, pZ: 0.12, sPitch: 0.2, sRoll: -0.12, nPitch: 0.14 }),
    seg(ACT, 0.05, E.out2, { hl0: 0.5, hl1: 0.45, ax0: -0.2, ay0: 0.14, az0: 0.66, aex0: 0.9, aey0: 0.22, aim0: 1, awr0: 1.15, pYaw: 0.2, sYaw: -0.06, pDrop: 0.1, pZ: 0.16, sPitch: 0.22, sRoll: -0.14, nPitch: 0.14 }),
    seg(REC, 0.12, E.spline, { ax0: 0.1, ay0: 0.18, az0: 0.6, aex0: 0.3, aey0: 0.2, pYaw: 0.02, sYaw: -0.2, pDrop: 0.09, sPitch: 0.16 }),
    seg(REC, 0.26, E.spline),
  ],
  hit: { src: 'fist0', dmg: 38, force: 0.9, kb: 3.6, poise: 26, stun: 0.32, height: 'high', aim: ['head', 'chest'], knock: 0.25 },
  root: [{ t0: 0.19, t1: 0.41, z: 0.32, ease: E.out2 }, { t0: 0.46, t1: 0.78, z: -0.1, ease: E.io2 }],
  cancel: { from: 0.47, to: 0.78, chain: { jab: 'cross', heavy: 'uppercut', kick: 'lowKick', dodge: 'dodge', block: 'block' }, also: ['jab', 'roundhouse'], onHit: true },
  cues: strikeCues(0.21, true),
});

add({
  id: 'uppercut', kind: 'strike', input: 'heavy', arm: 1, blendIn: 0.05,
  segs: [
    seg(ANT, 0.25, E.sinIO, { hl1: 0.1, pDrop: 0.17, pYaw: -0.42, sYaw: -0.22, sPitch: 0.06, pZ: -0.03, ax1: 0.2, ay1: -0.3, az1: 0.32, aey1: -1, aex1: 0.1, awr1: 0.4, ay0: 0.2, az0: 0.34, sRoll: -0.1, nPitch: 0.15 }),
    seg(ACT, 0.155, E.ext, { hl1: 0.7, pDrop: -0.02, pYaw: 0.3, sYaw: -0.1, sPitch: 0.04, pZ: 0.1, ax1: 0.12, ay1: 0.5, az1: 0.78, aim1: 1, aey1: -0.3, awr1: -0.2, awp1: -0.3, sRoll: 0.08, fv1: 1, nPitch: 0.1 }),
    seg(ACT, 0.05, E.out2, { hl1: 0.8, pDrop: -0.04, pYaw: 0.36, sYaw: -0.06, sPitch: 0.02, pZ: 0.13, ax1: 0.12, ay1: 0.55, az1: 0.8, aim1: 1, aey1: -0.3, awr1: -0.2, awp1: -0.3, sRoll: 0.1, fv1: 1, nPitch: 0.1 }),
    seg(REC, 0.12, E.spline, { pDrop: 0.05, pYaw: 0.1, sYaw: -0.16, sPitch: 0.1, ax1: 0.14, ay1: 0.4, az1: 0.5 }),
    seg(REC, 0.24, E.spline),
  ],
  hit: { src: 'fist1', dmg: 42, force: 1.0, kb: 3.2, poise: 30, stun: 0.36, height: 'high', aim: ['head', 'chest'], knock: 0.35, headBonus: 1.25 },
  root: [{ t0: 0.23, t1: 0.45, z: 0.24, ease: E.out2 }, { t0: 0.5, t1: 0.82, z: -0.08, ease: E.io2 }],
  cancel: { from: 0.53, to: 0.82, chain: { jab: 'jab', heavy: 'hook', kick: 'roundhouse', dodge: 'dodge', block: 'block' }, also: ['cross', 'lowKick'], onHit: true },
  cues: strikeCues(0.25, true),
});

add({
  id: 'frontKick', kind: 'strike', input: 'kick', leg: 1, blendIn: 0.05,
  segs: [
    seg(ANT, 0.17, E.swing, { fw1: 1, fx1: 0.2, fy1: 0.36, fz1: 0.22, fp1: 0.3, pX: 0.08, sPitch: 0.0, pDrop: 0.06, pYaw: -0.3, ay0: 0.2, az0: 0.38, ay1: 0.12, az1: 0.2 }),
    seg(ACT, 0.17, E.ext, { hl0: 0.3, fw1: 1, fx1: 0.12, fy1: 0.52, fz1: 0.9, faim1: 1, fp1: -0.3, pX: 0.1, sPitch: -0.12, pDrop: 0.05, pYaw: -0.05, sYaw: -0.1, ay0: 0.22, az0: 0.4, pZ: 0.05 }),
    seg(ACT, 0.05, E.out2, { hl0: 0.35, fw1: 1, fx1: 0.12, fy1: 0.54, fz1: 0.95, faim1: 1, fp1: -0.35, pX: 0.1, sPitch: -0.14, pDrop: 0.05, pYaw: -0.02, sYaw: -0.1, ay0: 0.22, az0: 0.4, pZ: 0.08 }),
    seg(REC, 0.2, E.spline, { fw1: 1, fx1: 0.2, fy1: 0.36, fz1: 0.25, fp1: 0.3, pX: 0.08, sPitch: 0.0, pYaw: -0.25 }),
    seg(REC, 0.2, E.spline, { fw1: 0, pX: 0.03 }),
  ],
  hit: { src: 'foot1', dmg: 28, force: 0.75, kb: 5.2, poise: 22, stun: 0.3, height: 'mid', aim: ['chest', 'core'], knock: 0.2, radius: 1.5 },
  root: [{ t0: 0.1, t1: 0.38, z: 0.45, ease: E.out2 }, { t0: 0.42, t1: 0.8, z: -0.18, ease: E.io2 }],
  cancel: { from: 0.44, to: 0.8, chain: { jab: 'jab', heavy: 'hook', dodge: 'dodge', block: 'block' }, also: ['cross', 'uppercut'], onHit: true },
  cues: strikeCues(0.17, true),
});

add({
  id: 'roundhouse', kind: 'strike', input: 'kick', leg: 1, blendIn: 0.05,
  segs: [
    seg(ANT, 0.26, E.sinIO, { hl0: 0.25, fw1: 1, fx1: 0.3, fy1: 0.4, fz1: -0.05, fp1: 0.2, pX: 0.09, pYaw: -0.8, sYaw: -0.18, sRoll: 0.14, pDrop: 0.1, fv0: 1, ax0: 0.3, ay0: 0.22, az0: 0.3, ax1: 0.3, ay1: 0.1, az1: 0.25 }),
    seg(ACT, 0.2, E.ext, { hl0: 0.7, fw1: 1, fx1: 0.1, fy1: 0.72, fz1: 0.8, faim1: 1, fp1: 0.1, pX: 0.12, pYaw: 0.75, sYaw: -0.12, sRoll: -0.22, pDrop: 0.06, fv0: 1, ax0: 0.4, ay0: 0.2, az0: 0.32, ax1: 0.55, ay1: 0.2, az1: 0.2, sPitch: -0.04 }),
    seg(ACT, 0.06, E.out2, { hl0: 0.8, fw1: 1, fx1: 0.08, fy1: 0.74, fz1: 0.82, faim1: 1, fp1: 0.1, pX: 0.12, pYaw: 0.9, sYaw: -0.1, sRoll: -0.24, pDrop: 0.06, fv0: 1, ax0: 0.4, ay0: 0.2, az0: 0.32, ax1: 0.55, ay1: 0.2, az1: 0.2, sPitch: -0.04 }),
    seg(REC, 0.36, E.spline, { fw1: 1, fx1: 0.2, fy1: 0.22, fz1: 0.1, fp1: 0.2, pX: 0.08, pYaw: 0.2, sYaw: -0.2, fv0: 1 }),
    seg(REC, 0.3, E.spline, { fw1: 0, pX: 0.02 }),
  ],
  hit: { src: 'foot1', dmg: 38, force: 0.9, kb: 3.6, poise: 28, stun: 0.34, height: 'mid', aim: ['head', 'chest'], knock: 0.3, radius: 1.7 },
  root: [{ t0: 0.22, t1: 0.54, z: 0.55, ease: E.out2 }],
  cancel: { from: 0.58, to: 0.9, chain: { jab: 'jab', dodge: 'dodge', block: 'block' }, also: ['cross'], onHit: true },
  cues: strikeCues(0.26, true),
});

add({
  id: 'lowKick', kind: 'strike', input: 'kick', leg: 0, blendIn: 0.05,
  segs: [
    seg(ANT, 0.12, E.swing, { fw0: 1, fx0: 0.22, fy0: 0.12, fz0: 0.2, fp0: 0.1, pX: -0.07, pYaw: -0.4, sYaw: -0.22, pDrop: 0.1, sRoll: -0.12, ax1: 0.12, ay1: 0.2 }),
    seg(ACT, 0.13, E.ext, { hl1: 0.3, fw0: 1, fx0: 0.05, fy0: 0.16, fz0: 0.86, faim0: 1, fp0: 0.2, pX: -0.1, pYaw: -0.05, sYaw: -0.12, pDrop: 0.12, sRoll: -0.2, sPitch: 0.2 }),
    seg(ACT, 0.04, E.out2, { hl1: 0.35, fw0: 1, fx0: 0.05, fy0: 0.16, fz0: 0.9, faim0: 1, fp0: 0.2, pX: -0.1, pYaw: 0.0, sYaw: -0.1, pDrop: 0.12, sRoll: -0.2, sPitch: 0.22 }),
    seg(REC, 0.14, E.spline, { fw0: 1, fx0: 0.2, fy0: 0.1, fz0: 0.3, pX: -0.05, pDrop: 0.1 }),
    seg(REC, 0.14, E.spline, { fw0: 0 }),
  ],
  hit: { src: 'foot0', dmg: 17, force: 0.45, kb: 1.0, poise: 12, stun: 0.2, height: 'low', aim: ['legs'], knock: 0.1, radius: 1.6 },
  root: [{ t0: 0.08, t1: 0.28, z: 0.38, ease: E.out2 }, { t0: 0.36, t1: 0.56, z: -0.1, ease: E.io2 }],
  cancel: { from: 0.3, to: 0.56, chain: { jab: 'jab', heavy: 'hook', kick: 'roundhouse', dodge: 'dodge', block: 'block' }, also: ['cross', 'lowKick', 'frontKick'] },
  cues: strikeCues(0.12),
});

// shoulder check: replaces any strike whose arm is gone (src = the shoulder on that side). A real lunge: the whole body drives forward.
for (const i of [0, 1] as const) {
  add({
    id: `shoulder${i}`, kind: 'strike', input: 'jab', blendIn: 0.05,
    segs: [
      seg(ANT, 0.16, E.swing, { pDrop: 0.14, pYaw: i === 0 ? -0.55 : -0.2, sYaw: i === 0 ? -0.3 : 0.1, sPitch: 0.06, pZ: -0.06, sRoll: 0.0 }),
      seg(ACT, 0.2, E.ext, { pDrop: 0.1, pYaw: i === 0 ? 0.1 : 0.5, sYaw: i === 0 ? 0.25 : 0.0, sPitch: 0.3, pZ: 0.16, sRoll: 0.0, cYaw: i === 0 ? 0.2 : -0.3 }),
      seg(ACT, 0.06, E.out2, { pDrop: 0.1, pYaw: i === 0 ? 0.16 : 0.58, sYaw: i === 0 ? 0.3 : 0.06, sPitch: 0.34, pZ: 0.2, sRoll: 0.0, cYaw: i === 0 ? 0.24 : -0.34 }),
      seg(REC, 0.12, E.spline, { pDrop: 0.08, sPitch: 0.2 }),
      seg(REC, 0.2, E.spline),
    ],
    hit: { src: i === 0 ? 'shoulder0' : 'shoulder1', dmg: 20, force: 0.7, kb: 3.8, poise: 22, stun: 0.3, height: 'mid', aim: ['chest', 'core'], radius: 2.1 },
    root: [{ t0: 0.12, t1: 0.4, z: 0.95, ease: E.out2 }, { t0: 0.46, t1: 0.7, z: -0.14, ease: E.io2 }],
    cancel: { from: 0.44, to: 0.7, chain: { dodge: 'dodge', block: 'block' } },
    cues: strikeCues(0.16, true),
  });
}

// ==================================================================================================
// DEFENCE
// ==================================================================================================

add({
  id: 'block', kind: 'defense', input: 'block', holdAfter: 0, blendIn: 0.05,
  segs: [
    seg(ANT, 0.07, E.out2, {
      ax0: 0.2, ay0: 0.3, az0: 0.3, aex0: 0.45, aey0: -1, awp0: -0.5, awr0: 0.2,
      ax1: 0.12, ay1: 0.3, az1: 0.26, aex1: 0.35, aey1: -1, awp1: -0.5, awr1: -0.2,
      pDrop: 0.12, sYaw: -0.07, pYaw: -0.12, sPitch: 0.2, nPitch: 0.22, cPitch: 0.04,
    }),
    seg(REC, 0.1, E.io2),
  ],
  guard: [0.03, 99],
  moveMul: 0.45,
  cancel: { from: 0.05, to: 99, chain: { jab: 'jab', heavy: 'hook', kick: 'roundhouse', special: 'special', dodge: 'dodge' }, heavyFwd: 'uppercut' },
});

const dodgeSeg = (a: SparsePose, b: SparsePose): SegDef[] => [seg(ANT, 0.05, E.out2, a), seg(ACT, 0.17, E.io2, b), seg(REC, 0.14, E.io2)];

add({
  id: 'dodgeBack', kind: 'dodge', input: 'dodge', blendIn: 0.04,
  segs: dodgeSeg(
    { pDrop: 0.1, sPitch: 0.0, ay0: 0.2, az0: 0.34, ay1: 0.2, az1: 0.28 },
    { pDrop: 0.14, sPitch: -0.4, pPitch: -0.06, pZ: -0.12, nPitch: -0.14, ay0: 0.3, az0: 0.34, ay1: 0.3, az1: 0.28, sRoll: 0.0 },
  ),
  // two quick steps back (a push off the lead foot), not a 1.25 m teleport: the feet keep stepping under the body
  root: [{ t0: 0.02, t1: 0.3, z: -0.8, ease: E.io2 }],
  iframes: [0.03, 0.27],
  cues: [{ t: 0.03, type: 'whoosh', arg: 0.7 }, { t: 0.2, type: 'stomp', arg: 0.5 }],
  cancel: { from: 0.28, to: 0.36, chain: { jab: 'jab', heavy: 'hook', kick: 'frontKick', block: 'block' } },
});

for (const dir of [1, -1] as const) {
  add({
    id: dir === 1 ? 'dodgeL' : 'dodgeR', kind: 'dodge', input: 'dodge', blendIn: 0.04,
    segs: dodgeSeg(
      { pDrop: 0.12, sRoll: 0.1 * dir, pX: -0.04 * dir, ay0: 0.2, az0: 0.36 },
      { pDrop: 0.18, sRoll: -0.42 * dir, pRoll: 0.14 * dir, pX: 0.17 * dir, sPitch: 0.24, nRoll: 0.3 * dir, ay0: 0.24, az0: 0.38, ay1: 0.24, az1: 0.3 },
    ),
    root: [{ t0: 0.02, t1: 0.3, x: 0.85 * dir, ease: E.io2 }],
    iframes: [0.03, 0.27],
    cues: [{ t: 0.03, type: 'whoosh', arg: 0.6 }, { t: 0.2, type: 'stomp', arg: 0.4 }],
    cancel: { from: 0.28, to: 0.36, chain: { jab: 'jab', heavy: 'hook', kick: 'frontKick', block: 'block' } },
  });
}

add({
  id: 'dodgeSlip', kind: 'dodge', input: 'dodge', blendIn: 0.04,
  segs: [
    seg(ANT, 0.05, E.out2, { pDrop: 0.15 }),
    seg(ACT, 0.16, E.io2, { pDrop: 0.42, sPitch: 0.42, sRoll: -0.5, pRoll: -0.16, pX: 0.16, nPitch: 0.12, pYaw: -0.5, sYaw: -0.2, ay0: 0.24, az0: 0.34, ay1: 0.24, az1: 0.28 }),
    seg(REC, 0.16, E.io2),
  ],
  root: [{ t0: 0.03, t1: 0.2, z: 0.2, ease: E.out2 }],
  iframes: [0.03, 0.22],
  cues: [{ t: 0.03, type: 'whoosh', arg: 0.4 }],
  cancel: { from: 0.2, to: 0.37, chain: { jab: 'cross', heavy: 'uppercut', kick: 'frontKick', block: 'block' } },
});

// ==================================================================================================

/** register extra moves from other modules (specials, victory poses) */
export function registerMove(d: MoveDef): CompiledMove {
  const c = compileMove(d);
  MOVES[d.id] = c;
  return c;
}
export { add as _add, seg as S, ANT, ACT, REC };
export type { MoveDef };
