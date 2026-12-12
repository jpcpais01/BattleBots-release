/**
 * Move library part 3: the choreography moves of the spectator fights (DESIGN 7.1b): slips and ducks that make strikes whiff,
 * the hand-slap deflect, the corner cover-up, the clinch (reach, hold, shove), feints and extra taunts.
 */
import { E } from './curves';
import { _add as add, ACT, ANT, REC, S as seg } from './moveLib';
import type { MoveDef, SegDef } from './moves';
import type { SparsePose } from './pose';

const STRAIGHT = ['jab', 'cross', 'uppercut', 'piston', 'tesla', 'jet', 'buzzsaw', 'parryCounter', 'shoulder0', 'shoulder1'];
const SWINGS = ['hook', 'roundhouse', 'haymaker', 'jab', 'cross', 'buzzsaw'];

/** a counter is allowed out of the back half of every evasive move */
const COUNTER_CANCEL = (from: number, to: number): MoveDef['cancel'] => ({
  from, to, chain: { jab: 'jab', heavy: 'hook', kick: 'frontKick', dodge: 'dodge', block: 'block' }, heavyFwd: 'uppercut', also: ['cross', 'lowKick', 'roundhouse'],
});

// ---- slips: the head slides off the punch line while the feet stay planted --------------------------------------------------
for (const dir of [1, -1] as const) {
  const hands = { ay0: 0.28, az0: 0.38, ay1: 0.28, az1: 0.32 };
  add({
    id: dir === 1 ? 'slipL' : 'slipR', kind: 'dodge', blendIn: 0.035,
    segs: [
      seg(ANT, 0.05, E.out2, { pDrop: 0.12, sRoll: 0.12 * dir, pX: -0.04 * dir, ...hands }),
      seg(ACT, 0.13, E.sinIO, { pDrop: 0.27, sRoll: -0.72 * dir, pRoll: 0.12 * dir, pX: 0.13 * dir, sPitch: 0.3, nRoll: 0.4 * dir, sYaw: -0.46, cYaw: -0.12, nPitch: 0.12, pYaw: -0.18, ...hands }),
      seg(ACT, 0.08, E.lin, { pDrop: 0.27, sRoll: -0.72 * dir, pRoll: 0.12 * dir, pX: 0.13 * dir, sPitch: 0.3, nRoll: 0.4 * dir, sYaw: -0.46, cYaw: -0.12, nPitch: 0.12, pYaw: -0.18, ...hands }),
      seg(REC, 0.2, E.sinIO),
    ],
    iframes: [0.03, 0.2], evades: STRAIGHT, moveMul: 0.25,
    cues: [{ t: 0.02, type: 'whoosh', arg: 0.35 }],
    cancel: COUNTER_CANCEL(0.2, 0.42),
  });
}

// ---- duck / bob: deep knee bend under a swinging strike ---------------------------------------------------------------------
add({
  // down with the knees and the hips sitting back (the head drops under the punch without diving into the other bot's belly)
  id: 'duck', kind: 'dodge', blendIn: 0.04,
  segs: [
    seg(ANT, 0.055, E.out2, { pDrop: 0.2, sPitch: 0.26, ay0: 0.32, az0: 0.32, ay1: 0.34, az1: 0.28 }),
    seg(ACT, 0.13, E.sinIO, { pDrop: 0.5, sPitch: 0.44, cPitch: 0.1, nPitch: 0.2, pZ: -0.13, sYaw: -0.18, pYaw: -0.1, ay0: 0.4, az0: 0.3, aex0: 0.5, ay1: 0.42, az1: 0.26, aex1: 0.4 }),
    seg(ACT, 0.12, E.lin, { pDrop: 0.5, sPitch: 0.44, cPitch: 0.1, nPitch: 0.2, pZ: -0.13, sYaw: -0.18, pYaw: -0.1, ay0: 0.4, az0: 0.3, aex0: 0.5, ay1: 0.42, az1: 0.26, aex1: 0.4 }),
    seg(REC, 0.22, E.sinIO),
  ],
  iframes: [0.04, 0.3], evades: SWINGS, moveMul: 0.25,
  cues: [{ t: 0.02, type: 'whoosh', arg: 0.3 }],
  cancel: COUNTER_CANCEL(0.3, 0.5),
});

// ---- deflect: the lead hand slaps the incoming arm aside and the body pushes off it ----------------------------------------
add({
  id: 'deflect', kind: 'defense', blendIn: 0.035,
  segs: [
    seg(ANT, 0.045, E.out2, { ax0: 0.16, ay0: 0.26, az0: 0.52, aex0: 0.4, aey0: -1, awp0: -0.3, ay1: 0.22, az1: 0.3, pDrop: 0.1, sPitch: 0.16, nPitch: 0.14 }),
    seg(ACT, 0.13, E.snap, { ax0: 0.9, ay0: 0.22, az0: 0.62, aex0: 0.7, aey0: -0.6, awr0: -0.7, ay1: 0.3, az1: 0.34, pDrop: 0.16, pYaw: 0.34, sYaw: 0.22, cYaw: 0.1, sRoll: -0.1, sPitch: 0.2, nPitch: 0.14, pZ: 0.05 }),
    seg(REC, 0.22, E.sinIO),
  ],
  parry: [0.03, 0.19], moveMul: 0.2,
  cues: [{ t: 0.04, type: 'whoosh', arg: 0.4 }],
  cancel: COUNTER_CANCEL(0.17, 0.46),
});

// ---- cover-up: forearms up over the face, elbows tucked, hunched: soaks hits with a fraction of the chip ------------------
add({
  id: 'cover', kind: 'defense', holdAfter: 0, blendIn: 0.06,
  segs: [
    seg(ANT, 0.09, E.out2, {
      ax0: 0.1, ay0: 0.52, az0: 0.3, aex0: 0.15, aey0: -1, awp0: -0.8, awr0: 0.3,
      ax1: 0.06, ay1: 0.54, az1: 0.26, aex1: 0.1, aey1: -1, awp1: -0.8, awr1: -0.3,
      pDrop: 0.32, sPitch: 0.44, nPitch: 0.34, cPitch: 0.12, sYaw: -0.14, pYaw: -0.16, pZ: -0.03,
    }),
    seg(REC, 0.12, E.io2),
  ],
  guard: [0.04, 99], blockMul: 0.42, moveMul: 0.35,
  cancel: { from: 0.05, to: 99, chain: { jab: 'jab', heavy: 'hook', kick: 'roundhouse', dodge: 'dodge', block: 'block' }, heavyFwd: 'uppercut', also: ['cross', 'lowKick', 'clinchIn'] },
});

// ---- clinch: reach, hold (looping), shove-off ----------------------------------------------------------------------------------
// Both hands are IK-aimed at the partner (Fighter.twoHandAim): one on the neck side, one on the shoulder top, elbows flared; the poses below
// only carry the body: knees bent, hips back, chest and head pressed in. Fighter 1 plays the mirrored loop, so one drives while the other braces.
add({
  id: 'clinchIn', kind: 'strike', arm: 0, blendIn: 0.05,
  segs: [
    seg(ANT, 0.12, E.swing, { ax0: 0.5, ay0: 0.2, az0: 0.4, ax1: 0.5, ay1: 0.22, az1: 0.36, aex0: 0.9, aex1: 0.9, aey0: 0.2, aey1: 0.2, pDrop: 0.15, sPitch: 0.2, pYaw: -0.25, sYaw: -0.12, pZ: -0.04 }),
    seg(ACT, 0.17, E.ext, { ax0: 0.46, ay0: 0.24, az0: 0.86, aim0: 1, ax1: 0.46, ay1: 0.24, az1: 0.8, aim1: 1, aex0: 0.9, aex1: 0.9, aey0: 0.2, aey1: 0.2, hand0: 1, hand1: 1, pDrop: 0.18, sPitch: 0.36, pYaw: 0.0, sYaw: -0.05, pZ: 0.06, nPitch: 0.16 }),
    seg(ACT, 0.05, E.out2, { ax0: 0.46, ay0: 0.24, az0: 0.88, aim0: 1, ax1: 0.46, ay1: 0.24, az1: 0.82, aim1: 1, aex0: 0.9, aex1: 0.9, aey0: 0.2, aey1: 0.2, hand0: 1, hand1: 1, pDrop: 0.18, sPitch: 0.38, pZ: 0.08, nPitch: 0.16 }),
    seg(REC, 0.14, E.spline, { ax0: 0.46, ay0: 0.22, az0: 0.8, aim0: 1, ax1: 0.46, ay1: 0.22, az1: 0.76, aim1: 1, aex0: 0.9, aex1: 0.9, aey0: 0.2, aey1: 0.2, hand0: 1, hand1: 1, pDrop: 0.16, sPitch: 0.34, nPitch: 0.2 }),
    seg(REC, 0.16, E.spline),
  ],
  hit: { src: 'fist0', dmg: 0, force: 0.15, kb: 0, poise: 0, stun: 0, height: 'mid', aim: ['chest'], grab: true, radius: 2.0 },
  root: [{ t0: 0.1, t1: 0.3, z: 0.4, ease: E.out2 }],
  cues: [{ t: 0.0, type: 'servo', arg: 0.7 }],
});

/**
 * One beat of the tie-up struggle. d = 0 braced (hips low and back, chest up) .. 1 driving in (chest into the partner, hips under);
 * tw = shoulder pummel twist; hs = head side (+1 toward the lead side, -1 the rear side). Both bots press their heads past each other on
 * the same own-side, so the heads sit cheek to cheek instead of meeting; the hands are aimed by Fighter.clinchAim (collar tie, underhook,
 * plum or body lock), so the pose only carries the body.
 */
const holdPose = (d: number, tw: number, hs: number): SparsePose => ({
  ax0: 0.46, ay0: 0.24, az0: 0.8, aim0: 1, aex0: 0.9, aey0: 0.1, ax1: 0.46, ay1: 0.24, az1: 0.76, aim1: 1, aex1: 0.9, aey1: 0.1,
  hand0: 1, hand1: 1,
  pDrop: 0.17 + 0.06 * d, pZ: -0.15 + 0.07 * d, pPitch: 0.04, pX: -0.03 * hs, sPitch: 0.18 + 0.14 * d, cPitch: 0.04 + 0.05 * d,
  sYaw: 0.18 * tw - 0.08 * hs, cYaw: 0.1 * tw, pYaw: -0.08 * tw, sRoll: 0.1 * hs + 0.04 * tw, cRoll: 0.06 * hs, pRoll: -0.04 * hs,
  nPitch: 0.22 + 0.1 * d, nRoll: 0.2 * hs, nYaw: -0.45 * hs, look: 0,
});
const holdSegs = (order: [number, number][], hs: number): SegDef[] => order.map(([d, tw]) => seg(REC, 0.3, E.sinIO, holdPose(d, tw, hs)));
for (const [sfx, hs] of [['', 1], ['R', -1]] as const) {
  // fighter 0 drives while fighter 1 braces (World.updateClinch rocks the pair on the same 1.2 s beat)
  add({
    id: 'clinchHold' + sfx, kind: 'misc', loop: true, seamless: true, blendIn: 0.16,
    segs: holdSegs([[0.2, 0.6], [1, 0], [0.1, -0.6], [0.9, 0]], hs),
    cues: [{ t: 0.3, type: 'servo', arg: 0.3 }],
  });
  add({
    id: 'clinchHoldB' + sfx, kind: 'misc', loop: true, seamless: true, blendIn: 0.16,
    segs: holdSegs([[1, 0], [0.1, -0.6], [0.9, 0], [0.2, 0.6]], hs),
    cues: [{ t: 0.3, type: 'servo', arg: 0.3 }],
  });
}

// the break-away: bracing hands pull in, then both palms drive into the chest plate and the whole body follows through
add({
  id: 'shove', kind: 'strike', blendIn: 0.04,
  segs: [
    seg(ANT, 0.1, E.swing, { ax0: 0.46, ay0: 0.12, az0: 0.46, ax1: 0.46, ay1: 0.14, az1: 0.42, aex0: 0.9, aex1: 0.9, aey0: 0.1, aey1: 0.1, pDrop: 0.22, sPitch: 0.12, nPitch: 0.1, pZ: -0.12, sYaw: 0.1 }),
    seg(ACT, 0.12, E.ext, { ax0: 0.46, ay0: 0.22, az0: 0.95, aim0: 1, ax1: 0.46, ay1: 0.24, az1: 0.92, aim1: 1, aex0: 0.8, aex1: 0.8, aey0: 0.1, aey1: 0.1, hand0: 1, hand1: 1, pDrop: 0.14, sPitch: 0.34, pZ: 0.1, nPitch: 0.15 }),
    seg(ACT, 0.04, E.out2, { ax0: 0.46, ay0: 0.22, az0: 0.97, aim0: 1, ax1: 0.46, ay1: 0.24, az1: 0.94, aim1: 1, aex0: 0.8, aex1: 0.8, aey0: 0.1, aey1: 0.1, hand0: 1, hand1: 1, pDrop: 0.14, sPitch: 0.36, pZ: 0.13, nPitch: 0.15 }),
    seg(REC, 0.16, E.spline, { ax0: 0.4, ay0: 0.18, az0: 0.6, ax1: 0.4, ay1: 0.2, az1: 0.56, pDrop: 0.1, sPitch: 0.22 }),
    seg(REC, 0.16, E.spline),
  ],
  hit: { src: 'fist0', dmg: 3, force: 0.55, kb: 4.4, poise: 80, stun: 0.3, height: 'mid', aim: ['chest'], push: true, radius: 2.1 },
  root: [{ t0: 0.1, t1: 0.3, z: 0.26, ease: E.out2 }, { t0: 0.34, t1: 0.52, z: -0.12, ease: E.io2 }],
  cues: [{ t: 0.0, type: 'servo', arg: 0.9 }, { t: 0.1, type: 'whoosh', arg: 0.9 }],
});

// ---- feint: the first half of a jab (it reads as a strike to the opponent, but never hits) ----------------------------------
add({
  id: 'feintJab', kind: 'misc', feint: true, arm: 0, blendIn: 0.04,
  segs: [
    seg(ANT, 0.08, E.swing, { ax0: 0.26, ay0: 0.05, az0: 0.34, pDrop: 0.1, pYaw: -0.27, sYaw: -0.24, sPitch: 0.14, pZ: -0.02 }),
    seg(ACT, 0.09, E.ext, { ax0: 0.2, ay0: 0.08, az0: 0.72, aex0: 0.15, pDrop: 0.08, pYaw: -0.12, sYaw: -0.14, sPitch: 0.18, pZ: 0.05, awr0: 0.9, ay1: 0.19, az1: 0.27 }),
    seg(REC, 0.1, E.spline, { ax0: 0.22, ay0: 0.09, az0: 0.5, pDrop: 0.07, sPitch: 0.15 }),
    seg(REC, 0.12, E.spline),
  ],
  root: [{ t0: 0.05, t1: 0.2, z: 0.12, ease: E.out2 }, { t0: 0.22, t1: 0.36, z: -0.08, ease: E.io2 }],
  cancel: { from: 0.16, to: 0.36, chain: { jab: 'jab', heavy: 'hook', kick: 'frontKick', dodge: 'dodge', block: 'block' }, heavyFwd: 'uppercut', also: ['cross', 'lowKick'] },
  cues: [{ t: 0.0, type: 'servo', arg: 0.4 }],
});

// ---- extra taunts / reactions ---------------------------------------------------------------------------------------------------
add({
  id: 'tauntChest', kind: 'taunt', blendIn: 0.1, turnMul: 0.5,
  segs: [
    seg(REC, 0.16, E.out2, { ax0: 0.12, ay0: -0.05, az0: 0.34, aex0: 0.9, aey0: -0.2, ax1: 0.12, ay1: -0.05, az1: 0.34, aex1: 0.9, aey1: -0.2, sPitch: -0.04, cPitch: -0.14, nPitch: -0.2, pDrop: 0.02 }),
    seg(REC, 0.1, E.in2, { ax0: 0.05, ay0: -0.12, az0: 0.3, aex0: 0.9, aey0: -0.2, ax1: 0.12, ay1: -0.05, az1: 0.34, aex1: 0.9, aey1: -0.2, sPitch: -0.02, cPitch: -0.1, nPitch: -0.2, pDrop: 0.04 }),
    seg(REC, 0.14, E.out2, { ax0: 0.12, ay0: -0.05, az0: 0.34, aex0: 0.9, aey0: -0.2, ax1: 0.12, ay1: -0.05, az1: 0.34, aex1: 0.9, aey1: -0.2, sPitch: -0.04, cPitch: -0.14, nPitch: -0.2 }),
    seg(REC, 0.1, E.in2, { ax1: 0.05, ay1: -0.12, az1: 0.3, aex0: 0.9, aey0: -0.2, ax0: 0.12, ay0: -0.05, az0: 0.34, aex1: 0.9, aey1: -0.2, sPitch: -0.02, cPitch: -0.1, nPitch: -0.2, pDrop: 0.04 }),
    seg(REC, 0.2, E.io2),
  ],
  cues: [{ t: 0.24, type: 'stomp', arg: 0.4 }, { t: 0.48, type: 'stomp', arg: 0.4 }],
});

add({
  id: 'tauntShake', kind: 'taunt', blendIn: 0.1, turnMul: 0.5,
  segs: [
    seg(REC, 0.18, E.out2, { ax0: 0.5, ay0: -0.12, az0: 0.2, aex0: 0.9, aey0: -0.6, ax1: 0.5, ay1: -0.12, az1: 0.2, aex1: 0.9, aey1: -0.6, hand0: 1, hand1: 1, nYaw: 0.5, nRoll: 0.1, sPitch: 0.0, look: 0.4, pDrop: 0.02 }),
    seg(REC, 0.2, E.io2, { ax0: 0.5, ay0: -0.12, az0: 0.2, aex0: 0.9, aey0: -0.6, ax1: 0.5, ay1: -0.12, az1: 0.2, aex1: 0.9, aey1: -0.6, hand0: 1, hand1: 1, nYaw: -0.5, nRoll: -0.1, sPitch: 0.0, look: 0.4, pDrop: 0.02 }),
    seg(REC, 0.2, E.io2, { ax0: 0.5, ay0: -0.12, az0: 0.2, aex0: 0.9, aey0: -0.6, ax1: 0.5, ay1: -0.12, az1: 0.2, aex1: 0.9, aey1: -0.6, hand0: 1, hand1: 1, nYaw: 0.5, nRoll: 0.1, sPitch: 0.0, look: 0.4, pDrop: 0.02 }),
    seg(REC, 0.2, E.io2, { ax0: 0.5, ay0: -0.12, az0: 0.2, aex0: 0.9, aey0: -0.6, ax1: 0.5, ay1: -0.12, az1: 0.2, aex1: 0.9, aey1: -0.6, hand0: 1, hand1: 1, nYaw: -0.5, nRoll: -0.1, sPitch: 0.0, look: 0.4, pDrop: 0.02 }),
    seg(REC, 0.25, E.io2),
  ],
});

add({
  id: 'shakeOff', kind: 'taunt', blendIn: 0.08, turnMul: 0.6,
  segs: [
    seg(REC, 0.14, E.out2, { sRoll: 0.18, cYaw: 0.25, nYaw: -0.3, nRoll: 0.2, pDrop: 0.08, ax0: 0.4, ay0: 0.05, az0: 0.3, aex0: 0.8, ax1: 0.38, ay1: 0.08, az1: 0.26, aex1: 0.8, look: 0.5 }),
    seg(REC, 0.16, E.io2, { sRoll: -0.18, cYaw: -0.25, nYaw: 0.3, nRoll: -0.2, pDrop: 0.06, ax0: 0.4, ay0: 0.05, az0: 0.3, aex0: 0.8, ax1: 0.38, ay1: 0.08, az1: 0.26, aex1: 0.8, look: 0.5 }),
    seg(REC, 0.16, E.io2, { sRoll: 0.12, cYaw: 0.18, nYaw: -0.2, nRoll: 0.14, pDrop: 0.04, look: 0.6 }),
    seg(REC, 0.22, E.io2),
  ],
  cues: [{ t: 0.05, type: 'servo', arg: 0.5 }],
});

add({
  id: 'tauntPoint', kind: 'taunt', blendIn: 0.1, turnMul: 0.5,
  segs: [
    seg(REC, 0.2, E.out2, { ax0: 0.12, ay0: 0.2, az0: 0.95, aex0: 0.3, aey0: -1, hand0: 2, awr0: 0.2, nPitch: -0.12, sYaw: 0.05, pDrop: 0.02 }),
    seg(REC, 0.24, E.io2, { ax0: 0.12, ay0: 0.26, az0: 0.95, aex0: 0.3, aey0: -1, hand0: 2, awr0: 0.2, nPitch: -0.12, sYaw: 0.05, pDrop: 0.02 }),
    seg(REC, 0.2, E.io2, { ax0: 0.12, ay0: 0.2, az0: 0.95, aex0: 0.3, aey0: -1, hand0: 2, awr0: 0.2, nPitch: -0.12, sYaw: 0.05, pDrop: 0.02 }),
    seg(REC, 0.26, E.io2),
  ],
});
