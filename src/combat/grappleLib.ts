/**
 * The grapple library: paired choreographies for GrappleSystem (grapple.ts). Each grapple has a body description per role (built per stance
 * mirror m and throw direction D, so one description serves orthodox and southpaw bots and both directions), a victim placement curve, an
 * attacker root-motion curve, hand holds (IK-pinned to anchors on the partner's body) and damage events.
 *
 * Authoring conventions: placement rows are [t, dist, lat, dyaw] in units of (attacker radius + victim radius) in the attacker's START frame
 * for D = +1 (toward the attacker's left); lat and dyaw flip with D. Pose channels follow pose.ts (yaw/roll channels are multiplied by `m * D`
 * wherever the motion is toward the throw side). All segments use the spline ease so velocity is continuous through every key.
 */
import { E } from '../anim/curves';
import { REC, S as seg } from '../anim/moveLib';
import type { SegDef } from '../anim/moves';
import type { SparsePose } from '../anim/pose';
import { addGrapple } from './grapple';

const PI = Math.PI;

/** a run of segments from (duration, pose) pairs, all on the spline ease */
const run = (keys: Array<[number, SparsePose]>): SegDef[] => keys.map(([d, p]) => seg(REC, d, E.spline, p));

/** both hands tied up on the partner (open hands, elbows flared); the IK target comes from the grapple holds, the pose only carries the elbow plane */
const TIE: SparsePose = { ax0: 0.46, ay0: 0.24, az0: 0.8, aim0: 1, aex0: 0.9, aey0: 0.2, hand0: 1, ax1: 0.46, ay1: 0.24, az1: 0.76, aim1: 1, aex1: 0.9, aey1: 0.2, hand1: 1 };
/** hands on the partner's forearms (the bot being held fights the hold) */
const BRACE: SparsePose = { ax0: 0.4, ay0: 0.1, az0: 0.6, aim0: 1, aex0: 0.8, aey0: -0.2, hand0: 1, ax1: 0.4, ay1: 0.1, az1: 0.6, aim1: 1, aex1: 0.8, aey1: -0.2, hand1: 1 };
/** arms flung out / dropped (no hold) */
const FLAIL: SparsePose = { ax0: 0.7, ay0: 0.25, az0: 0.3, aex0: 0.9, aey0: 0.1, hand0: 1, ax1: 0.7, ay1: 0.25, az1: 0.3, aex1: 0.9, aey1: 0.1, hand1: 1, aim0: 0, aim1: 0 };
/** arms hanging in front of a bent-over body (a throw in progress) */
const HANG: SparsePose = { ax0: 0.3, ay0: -0.2, az0: 0.3, aex0: 0.5, aey0: -1, hand0: 1, ax1: 0.3, ay1: -0.2, az1: 0.3, aex1: 0.5, aey1: -1, hand1: 1, aim0: 0, aim1: 0 };
const NOARMS: SparsePose = { aim0: 0, aim1: 0 };

const LEG = 0.94;
/** feet of a free (airborne / lying) body in root space for a pelvis height pY (leg lengths) and pitch th; `bend` pulls the feet up (knees drawn) */
const legsFor = (pY: number, th: number, bend = 0.1, spread = 0.2): SparsePose => {
  const l = LEG * (1 - bend);
  return {
    fw0: 1, fw1: 1,
    fx0: spread, fx1: spread,
    fy0: pY - l * Math.cos(th), fy1: pY - l * Math.cos(th) + 0.04,
    fz0: -l * Math.sin(th), fz1: -l * Math.sin(th) - 0.06,
    fp0: 0.3, fp1: 0.3, fk0: 0.3, fk1: 0.3,
  };
};
/** an airborne / lying victim pose */
const air = (pY: number, th: number, o: SparsePose = {}, bend = 0.1): SparsePose => ({ free: 1, look: 0.2, pY, pPitch: th, ...legsFor(pY, th, bend), ...o });

// ==================================================================================================
// PLUM CLINCH + KNEES (both hands behind the head, pull it down, two knees to the core, throw it off)
// ==================================================================================================

addGrapple({
  id: 'plumKnee', name: 'KNEES!', dur: 1.75, sym: true, end: 'stagger',
  atk: () => ({
    segs: run([
      [0.22, { ...TIE, pDrop: 0.2, sPitch: 0.4, pZ: 0.05, nPitch: 0.22 }],
      [0.26, { ...TIE, pDrop: 0.22, sPitch: 0.5, pZ: -0.04, pPitch: -0.04, nPitch: 0.3 }],
      // knee 1: rear leg, the thigh comes up under the victim's ribs, the chest drops over it
      [0.17, { ...TIE, pDrop: 0.2, sPitch: 0.62, pZ: 0.09, nPitch: 0.32, fw1: 1, fx1: 0.14, fy1: 0.5, fz1: 0.4, fp1: 0.7, fk1: 0.25 }],
      [0.18, { ...TIE, pDrop: 0.22, sPitch: 0.5, pZ: 0.0, fw1: 1, fx1: 0.2, fy1: 0.2, fz1: 0.12, fp1: 0.3, fk1: 0.2 }],
      [0.1, { ...TIE, pDrop: 0.22, sPitch: 0.48, pZ: -0.02 }],
      // knee 2: lead leg
      [0.17, { ...TIE, pDrop: 0.2, sPitch: 0.64, pZ: 0.1, nPitch: 0.34, fw0: 1, fx0: 0.14, fy0: 0.52, fz0: 0.42, fp0: 0.7, fk0: 0.25 }],
      [0.17, { ...TIE, pDrop: 0.22, sPitch: 0.5, pZ: 0.0, fw0: 1, fx0: 0.2, fy0: 0.2, fz0: 0.12, fp0: 0.3, fk0: 0.2 }],
      // shove-off: both arms punch out
      [0.18, { ax0: 0.42, ay0: 0.2, az0: 0.95, aim0: 1, aex0: 0.8, aey0: 0.1, hand0: 1, ax1: 0.42, ay1: 0.2, az1: 0.93, aim1: 1, aex1: 0.8, aey1: 0.1, hand1: 1, pDrop: 0.15, sPitch: 0.3, pZ: 0.12 }],
      [0.35, {}],
    ]),
    cues: [{ t: 0.5, type: 'servo', arg: 0.8 }, { t: 0.68, type: 'stomp', arg: 0.8 }, { t: 1.1, type: 'stomp', arg: 0.9 }, { t: 1.4, type: 'whoosh', arg: 1 }],
  }),
  vic: () => ({
    segs: run([
      [0.22, { ...BRACE, pDrop: 0.1, sPitch: 0.25, nPitch: 0.2 }],
      [0.26, { ...BRACE, pDrop: 0.26, sPitch: 0.8, cPitch: 0.15, nPitch: 0.5, pZ: -0.05 }],
      [0.17, { ...BRACE, pDrop: 0.36, sPitch: 1.05, cPitch: 0.25, nPitch: 0.5, pZ: -0.08, fk0: 0.2 }],
      [0.18, { ...BRACE, pDrop: 0.28, sPitch: 0.85, cPitch: 0.15, nPitch: 0.5, pZ: -0.05 }],
      [0.1, { ...BRACE, pDrop: 0.28, sPitch: 0.85, cPitch: 0.15, nPitch: 0.5 }],
      [0.17, { ...BRACE, pDrop: 0.4, sPitch: 1.12, cPitch: 0.28, nPitch: 0.5, pZ: -0.1 }],
      [0.17, { ...BRACE, pDrop: 0.3, sPitch: 0.9, cPitch: 0.15, nPitch: 0.5, pZ: -0.05 }],
      [0.18, { ...FLAIL, pDrop: 0.2, sPitch: -0.05, cPitch: -0.1, nPitch: -0.1, pZ: -0.12 }],
      [0.35, {}],
    ]),
  }),
  place: [[0, NaN, 0, 0], [0.22, 1.0, 0, 0], [0.48, 0.88, 0, 0], [1.14, 0.84, 0, 0], [1.4, 0.92, 0, 0], [1.75, 1.35, 0, 0]],
  atkHolds: [{ hand: 0, a: 'neck', t0: 0, t1: 1.32 }, { hand: 1, a: 'neck', t0: 0, t1: 1.32 }],
  vicHolds: [{ hand: 0, a: 'elbow', t0: 0.05, t1: 1.0 }, { hand: 1, a: 'elbow', t0: 0.05, t1: 1.0 }],
  events: [
    { t: 0.66, kind: 'hit', part: 'chest', dmg: 14, force: 0.55, id: 'knee' },
    { t: 1.12, kind: 'hit', part: 'core', dmg: 6, force: 0.6, id: 'knee' },
  ],
});

// ==================================================================================================
// HIP THROW (the attacker spins in under the victim, bends and flips it over its hip onto its back)
// ==================================================================================================

addGrapple({
  id: 'hipThrow', name: 'HIP THROW!', dur: 2.2, end: 'down',
  atk: ({ m, D }) => {
    const k = m * D;
    return {
      segs: run([
        [0.22, { ...TIE, pDrop: 0.2, sPitch: 0.35, pZ: 0.04 }],
        // step in and spin: the hands keep the victim's arm and belt
        [0.3, { ...HANG, pDrop: 0.34, sPitch: 0.25, pZ: 0.08, pYaw: -0.3 * k, sYaw: -0.2 * k }],
        // load: hips under the victim, knees bent
        [0.22, { ...HANG, pDrop: 0.42, sPitch: 0.15, pZ: 0.12, pYaw: 0, sYaw: 0, pRoll: 0.06 * k }],
        // throw: legs drive up, the back bows forward and down
        [0.3, { ...HANG, pDrop: 0.22, sPitch: 0.82, cPitch: 0.26, pPitch: 0.26, pZ: 0.18, nPitch: 0.4 }],
        [0.28, { ...HANG, pDrop: 0.34, sPitch: 0.86, cPitch: 0.26, pPitch: 0.3, pZ: 0.16, nPitch: 0.4 }],
        [0.4, { ...NOARMS, ax0: 0.3, ay0: 0.0, az0: 0.3, aex0: 0.5, aey0: -1, ax1: 0.3, ay1: 0.0, az1: 0.3, aex1: 0.5, aey1: -1, pDrop: 0.15, sPitch: 0.4, pPitch: 0.1, pZ: 0.05 }],
        [0.5, {}],
      ]),
      cues: [{ t: 0.3, type: 'servo', arg: 0.9 }, { t: 0.6, type: 'whoosh', arg: 1.2 }],
    };
  },
  vic: ({ m, D }) => {
    const k = m * D;
    void k;
    return {
      segs: run([
        // grabbed: hauled forward, off balance
        [0.22, { ...BRACE, pDrop: 0.12, sPitch: 0.3, nPitch: 0.15 }],
        [0.3, { ...BRACE, pDrop: 0.08, sPitch: 0.5, pPitch: 0.2, pZ: 0.05, nPitch: 0.3 }],
        // lifted off the floor onto the attacker's back, tipped forward
        [0.22, air(0.9, 0.9, { ...FLAIL, sPitch: 0.2, nPitch: 0.1, pZ: 0 })],
        // the arc: inverted over the hip, legs flying
        [0.3, air(1.45, 3.0, { ...FLAIL, sPitch: 0.0, nPitch: 0.1 }, 0.25)],
        // landing flat on the back
        [0.28, air(-0.04, 4.62, { ...FLAIL, ax0: 0.9, ay0: -0.4, az0: 0, ax1: 0.5, ay1: -0.3, az1: 0.1, sPitch: 0, nPitch: -0.3, pZ: -0.45, sYaw: 0.2 }, 0.1)],
        [0.95, air(-0.1, 4.7, { ax0: 0.95, ay0: -0.4, az0: 0, aex0: 0.4, aey0: -0.6, ax1: 0.12, ay1: -0.38, az1: 0.24, aex1: 0.8, aey1: -0.3, hand0: 1, hand1: 5, pZ: -0.45, sYaw: 0.28, sRoll: -0.1, pRoll: 0.16, nPitch: -0.18, nRoll: 0.35, nYaw: 0.4, aim0: 0, aim1: 0 }, 0.1)],
      ]),
      cues: [{ t: 1.1, type: 'stomp', arg: 2 }],
    };
  },
  place: [[0, NaN, 0, 0], [0.22, 0.9, 0, 0], [0.4, 0.64, 0.08, 0], [0.74, 0.3, 0.26, 0], [1.04, -0.05, 0.38, 0], [1.32, -0.8, 0.34, 0], [1.8, -1.14, 0.68, 0], [2.2, -1.56, 0.96, 0]],
  // after the slam the thrower steps clear of the body; place compensates so the victim stays where he landed
  root: [[0, 0, 0, 0], [0.2, 0.02, 0, PI * 0.08], [0.48, 0.08, 0, PI * 0.6], [0.76, 0.14, 0, PI], [1.32, 0.14, 0, PI], [1.8, 0.48, -0.34, PI * 0.6], [2.2, 0.9, -0.62, PI * 0.5]],
  atkHolds: [{ hand: 0, a: 'elbow', t0: 0, t1: 0.34 }, { hand: 1, a: 'waist', t0: 0, t1: 0.34 }],
  vicHolds: [{ hand: 0, a: 'shoulder', t0: 0.05, t1: 0.26 }, { hand: 1, a: 'shoulder', t0: 0.05, t1: 0.26 }],
  events: [{ t: 1.3, kind: 'slam', dmg: 34, force: 1.0, part: 'chest' }],
});

// ==================================================================================================
// PICK-UP SLAM (body lock, lift the victim flat across the arms, drive it into the floor)
// ==================================================================================================

addGrapple({
  id: 'slam', name: 'BODY SLAM!', dur: 2.14, sym: true, end: 'down',
  atk: () => ({
    segs: run([
      [0.24, { ...TIE, pDrop: 0.34, sPitch: 0.42, pZ: 0.1, nPitch: 0.3 }],
      // squat under it and grip the belt
      [0.28, { ...TIE, pDrop: 0.56, sPitch: 0.6, pZ: 0.06, nPitch: 0.3 }],
      // lift: legs straighten, the chest comes up and the arms go overhead
      [0.4, { ...TIE, ax0: 0.32, ay0: 0.7, az0: 0.3, ax1: 0.32, ay1: 0.7, az1: 0.3, aex0: 0.6, aex1: 0.6, pDrop: 0.2, pZ: 0.04, sPitch: -0.16, cPitch: -0.2, nPitch: -0.2 }],
      // hold it high: arms locked overhead, hips driven through
      [0.22, { ...TIE, ax0: 0.3, ay0: 0.9, az0: 0.22, ax1: 0.3, ay1: 0.9, az1: 0.22, aex0: 0.5, aex1: 0.5, pDrop: 0.16, sPitch: -0.34, cPitch: -0.36, pZ: -0.02, pPitch: -0.08, nPitch: -0.3 }],
      // slam: fold forward, drive the arms down
      [0.22, { ...TIE, pDrop: 0.3, sPitch: 0.78, cPitch: 0.3, pZ: 0.16, nPitch: 0.4 }],
      [0.18, { ...TIE, pDrop: 0.4, sPitch: 0.72, cPitch: 0.26, pZ: 0.14, nPitch: 0.35 }],
      // straighten up off the body and step back (no standing frozen over it)
      [0.4, { ...NOARMS, ax0: 0.3, ay0: 0.0, az0: 0.3, aex0: 0.5, aey0: -1, ax1: 0.3, ay1: 0.0, az1: 0.3, aex1: 0.5, aey1: -1, pDrop: 0.15, sPitch: 0.3 }],
      [0.2, {}],
    ]),
    cues: [{ t: 0.55, type: 'servo', arg: 1 }, { t: 1.1, type: 'servo', arg: 0.8 }, { t: 1.5, type: 'whoosh', arg: 1.3 }],
  }),
  vic: () => ({
    segs: run([
      [0.24, { ...BRACE, pDrop: 0.1, sPitch: 0.2, nPitch: 0.1 }],
      [0.28, { ...BRACE, pDrop: 0.05, sPitch: 0.3, pZ: 0.06, nPitch: 0.2 }],
      // lifted and laid back across the arms
      [0.4, air(1.12, -0.9, { ...FLAIL, sPitch: -0.1, nPitch: -0.3, pZ: 0 }, 0.55)],
      [0.22, air(1.7, -1.5, { ...FLAIL, ax0: 0.9, ay0: -0.1, az0: 0.1, ax1: 0.8, ay1: -0.1, az1: 0.1, sPitch: 0, nPitch: -0.4, pZ: -0.3 }, 0.6)],
      // slammed down on the back
      [0.22, air(0.35, -1.55, { ax0: 0.95, ay0: -0.2, az0: 0, aex0: 0.5, aey0: -0.5, hand0: 1, ax1: 0.6, ay1: -0.2, az1: 0.1, hand1: 1, sPitch: 0.0, nPitch: -0.45, pZ: -0.45, aim0: 0, aim1: 0 }, 0.1)],
      [0.3, air(-0.08, -1.5, { ax0: 0.95, ay0: -0.4, az0: 0, aex0: 0.4, aey0: -0.6, ax1: 0.12, ay1: -0.38, az1: 0.24, aex1: 0.8, aey1: -0.3, hand0: 1, hand1: 5, pZ: -0.45, sYaw: 0.28, sRoll: -0.1, pRoll: 0.16, nPitch: -0.18, nRoll: 0.35, nYaw: 0.4, aim0: 0, aim1: 0 }, 0.1)],
      [0.48, air(-0.1, -1.5, { ax0: 0.95, ay0: -0.4, az0: 0, aex0: 0.4, aey0: -0.6, ax1: 0.12, ay1: -0.38, az1: 0.24, aex1: 0.8, aey1: -0.3, hand0: 1, hand1: 5, pZ: -0.45, sYaw: 0.28, sRoll: -0.1, pRoll: 0.16, nPitch: -0.18, nRoll: 0.35, nYaw: 0.4, aim0: 0, aim1: 0 }, 0.1)],
    ]),
    cues: [{ t: 1.38, type: 'stomp', arg: 2.4 }],
  }),
  place: [[0, NaN, 0, 0], [0.24, 0.78, 0, 0], [0.52, 0.64, 0, 0], [0.92, 0.48, 0, PI * 0.5], [1.14, 0.5, 0, PI * 0.5], [1.38, 1.3, 0, PI * 0.42], [1.6, 1.3, 0, PI * 0.42], [2.14, 1.6, 0, PI * 0.42]],
  // the attacker follows the body down with a drive step, then steps back off it (place compensates so the body stays put)
  root: [[0, 0, 0, 0], [1.1, 0, 0, 0], [1.4, 0.24, 0, 0], [1.6, 0.24, 0, 0], [2.14, -0.06, 0, 0]],
  atkHolds: [{ hand: 0, a: 'waist', t0: 0.1, t1: 1.1 }, { hand: 1, a: 'waist', t0: 0.1, t1: 1.1 }],
  vicHolds: [{ hand: 0, a: 'shoulder', t0: 0.12, t1: 0.5 }, { hand: 1, a: 'shoulder', t0: 0.12, t1: 0.5 }],
  events: [{ t: 1.38, kind: 'slam', dmg: 48, force: 1.15, part: 'chest' }],
});
