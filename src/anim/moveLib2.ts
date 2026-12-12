/**
 * Move library part 2: reactions (flinch, stagger, knockdown, get-up, KO), the six fist specials (DESIGN 4.3),
 * taunts and the maker-specific victory poses / stretcher poses.
 */
import { E } from './curves';
import { _add as add, ACT, ANT, MOVES, REC, S as seg, registerMove } from './moveLib';
import type { MoveDef, Phase, SegDef } from './moves';
import type { SparsePose } from './pose';

void MOVES;
void registerMove;

const sp = (ph: Phase, dur: number, pose: SparsePose = {}): SegDef => seg(ph, dur, E.spline, pose);

const cues = (act: number, heavy = true): MoveDef['cues'] => [
  { t: 0, type: 'servo', arg: heavy ? 1 : 0.5 },
  { t: act - 0.01, type: 'whoosh', arg: heavy ? 1.2 : 0.6 },
];

// ==================================================================================================
// REACTIONS
// ==================================================================================================

add({
  id: 'flinch', kind: 'react', blendIn: 0.04,
  segs: [
    seg(REC, 0.09, E.out2, { pDrop: 0.11, sPitch: 0.27, nPitch: 0.24, ax0: 0.4, ay0: 0.2, az0: 0.34, ax1: 0.34, ay1: 0.22, az1: 0.3, aex0: 0.55, aex1: 0.5, sYaw: -0.3 }),
    seg(REC, 0.22, E.io2),
  ],
});

// Heavy-hit reactions (force >= 0.85 or a crit): the torso whips around against the planted hips, the knees buckle, the arms flare and the
// body gives a step back. A = twist one way, B = the other (chosen from which of the attacker's hands landed).
for (const [id, sg] of [['hitHeavyA', 1], ['hitHeavyB', -1]] as const) {
  // the guard is knocked loose, not thrown open: both hands drop and open off the face, then the arm on the outside of the twist swings out
  // and trails with the torso while the other stays half up across the body (asymmetric, like a real fighter rocked by a shot), then both
  // climb back to the guard. Hands stay >= 0.4 arm lengths from the shoulders so the elbows never fold shut.
  const o0 = sg > 0 ? 0 : 1;
  const arm = (i: number, x: number, y: number, z: number, ex = 0.8, ey = -0.6): SparsePose => ({ [`ax${i}`]: x, [`ay${i}`]: y, [`az${i}`]: z, [`aex${i}`]: ex, [`aey${i}`]: ey });
  const loose = { ...arm(0, 0.4, 0.0, 0.42), ...arm(1, 0.34, -0.02, 0.4) };
  const swing = { ...arm(o0, 0.52, -0.26, 0.2, 0.8, -0.6), ...arm(1 - o0, 0.24, 0.04, 0.42, 0.6, -0.7) };
  const back = { ...arm(o0, 0.5, -0.12, 0.26), ...arm(1 - o0, 0.32, 0.02, 0.38) };
  add({
    id, kind: 'react', blendIn: 0.05, turnMul: 0.35,
    segs: [
      sp(REC, 0.1, { ...loose, pDrop: 0.2, pYaw: -0.22 + 0.3 * sg, sYaw: -0.2 + 0.5 * sg, cYaw: 0.2 * sg, sPitch: -0.12, sRoll: 0.1 * sg, nPitch: -0.2, look: 0.6 }),
      sp(REC, 0.14, { ...swing, pDrop: 0.25, pYaw: -0.22 + 0.42 * sg, sYaw: -0.2 + 0.55 * sg, cYaw: 0.2 * sg, sPitch: 0.12, sRoll: -0.16 * sg, nPitch: 0.1, nYaw: -0.25 * sg, look: 0.45 }),
      sp(REC, 0.15, { ...back, pDrop: 0.17, pYaw: -0.22 + 0.2 * sg, sYaw: -0.2 + 0.32 * sg, cYaw: 0.12 * sg, sPitch: 0.18, sRoll: 0.06 * sg, nPitch: 0.12, look: 0.7 }),
      sp(REC, 0.18, { pDrop: 0.1, sYaw: -0.22, sPitch: 0.14 }),
      sp(REC, 0.14),
    ],
    root: [{ t0: 0.02, t1: 0.36, z: -0.26, ease: E.out2 }],
  });
}

add({
  // rocked: one glove stays up by the face, the other hangs loose and low (never both arms flung out like a puppet)
  id: 'stagger', kind: 'react', blendIn: 0.05, noTurn: false, turnMul: 0.3,
  segs: [
    seg(REC, 0.16, E.out2, { ax0: 0.4, ay0: 0.1, az0: 0.36, aex0: 0.7, ax1: 0.52, ay1: -0.24, az1: 0.18, aex1: 0.8, pDrop: 0.14, sPitch: -0.14, nPitch: -0.12, pYaw: -0.1, sYaw: -0.1, sRoll: 0.15, look: 0.8 }),
    seg(REC, 0.34, E.io2, { ax0: 0.36, ay0: 0.02, az0: 0.34, aex0: 0.7, ax1: 0.44, ay1: -0.2, az1: 0.22, aex1: 0.8, pDrop: 0.1, sPitch: 0.02, sRoll: -0.12, pYaw: -0.3, nPitch: 0.15, look: 0.9 }),
    seg(REC, 0.34, E.io2),
  ],
  root: [{ t0: 0, t1: 0.5, z: -0.45, ease: E.out2 }],
  iframes: [0, 0],
});

/**
 * Lying poses (shared by the falls, the get-ups, the KO hold and the stretcher hand-over). The body is "free" (pose-owned pelvis and
 * feet). SUPINE: torso flat on its back plate, pelvis on the floor, one leg slumped straight and the other knee drawn up, arms
 * dropped, head lolled. PRONE: face down, arms folded under the chest, knees splayed.
 */
const SUPINE: SparsePose = {
  // a body that was knocked flat, not laid out: pelvis rolled a little, one leg flopped out straight, the other knee drawn up, one arm flung
  // wide and the other across the chest plate, shoulders twisted, head lolled away
  free: 1, look: 0, pPitch: -1.5, pY: -0.1, pZ: -0.45, pYaw: 0, pRoll: 0.16, sYaw: 0.28, sPitch: 0, sRoll: -0.1, pDrop: 0, nPitch: -0.18, nRoll: 0.35, nYaw: 0.4,
  fw0: 1, fw1: 1, fx0: 0.42, fx1: 0.3, fy0: 0.08, fy1: 0.1, fz0: 0.8, fz1: 0.3, fp0: -0.25, fp1: 0.1, fk0: 0.3, fk1: 0.75,
  ax0: 0.95, ay0: -0.4, az0: 0.0, aex0: 0.4, aey0: -0.6, ax1: 0.12, ay1: -0.38, az1: 0.24, aex1: 0.8, aey1: -0.3, hand0: 1, hand1: 5,
};
const PRONE: SparsePose = {
  free: 1, look: 0, pPitch: 1.38, pY: 0.06, pZ: 0.4, pYaw: 0, pRoll: 0, sYaw: 0, sPitch: 0, pDrop: 0, nPitch: -0.35,
  fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.2, fy0: 0.08, fy1: 0.06, fz0: -0.62, fz1: -0.65, fp0: 0.3, fp1: 0.3, fk0: 0.2, fk1: 0.2,
  ax0: 0.5, ay0: -0.2, az0: 0.7, aex0: 0.5, aey0: 0.0, ax1: 0.55, ay1: -0.2, az1: 0.6, aex1: 0.5, aey1: 0.0, hand0: 1, hand1: 1,
};

/** falls: dir 1 = onto the back, -1 = onto the face. The body always travels AWAY from the attacker. */
function fall(id: string, dir: 1 | -1, lie: number, getup: boolean, ko: boolean): MoveDef {
  const base = dir === 1 ? SUPINE : PRONE;
  const away = dir === 1 ? -1 : 1; // travel in the victim's frame (the victim faces the attacker in a back fall)
  const segs: SegDef[] = dir === 1
    ? [
      // 0 buckle: the chest takes the hit and snaps back, the knees fold under it and the hips drop toward the heels (a body giving way,
      //   not a plank tipping over its ankles); one foot stumbles back, the arms come up and out for balance
      sp(REC, 0.2, { free: 1, look: 0.35, pPitch: -0.32, pY: 0.48, pZ: -0.16, pDrop: 0.2, sPitch: -0.16, nPitch: -0.45, fw0: 1, fw1: 1, fx0: 0.24, fx1: 0.28, fy0: 0.0, fy1: 0.03, fz0: 0.16, fz1: -0.16, fp0: 0, fp1: 0.1, fk0: 0.5, fk1: 0.45, ax0: 0.62, ay0: 0.18, az0: 0.3, aex0: 0.9, ax1: 0.6, ay1: 0.12, az1: 0.26, aex1: 0.9, hand0: 1, hand1: 1 }),
      // 1 sit: the seat hits the floor first with the knees still bent and the feet sliding out in front, torso falling back
      sp(REC, 0.22, { free: 1, look: 0.25, pPitch: -0.82, pY: 0.08, pZ: -0.22, sPitch: -0.1, nPitch: -0.2, fw0: 1, fw1: 1, fx0: 0.26, fx1: 0.3, fy0: 0.03, fy1: 0.08, fz0: 0.3, fz1: 0.16, fp0: -0.1, fp1: 0.1, fk0: 0.45, fk1: 0.6, ax0: 0.7, ay0: -0.2, az0: 0.0, aex0: 0.9, ax1: 0.62, ay1: -0.28, az1: -0.05, aex1: 0.9, hand0: 1, hand1: 1 }),
      // 2 land: the back plate slaps down and the legs swing up a little with the momentum
      // (the arms only open to their rest pose in the rebound: swinging the second arm across the chest while the torso flips made the elbow plane snap)
      sp(REC, 0.2, { ...base, pPitch: -1.56, pY: -0.06, nPitch: -0.45, fy0: 0.2, fy1: 0.26, fz1: 0.36, ax0: 0.85, ay0: -0.1, az0: 0.0, ax1: 0.5, ay1: -0.05, az1: 0.05, aex1: 0.9, aey1: -0.2 }),
      // 3 rebound settle: the legs drop back, the head bounces
      sp(REC, 0.16, { ...base, pPitch: -1.47, pY: -0.04 }),
      sp(REC, lie, { ...base, nPitch: base.nPitch! - 0.04 }),
    ]
    : [
      // 0 buckle forward: the knees go first (dropping toward the floor), the hips fold, the hands start reaching out to catch the fall
      sp(REC, 0.2, { free: 1, look: 0.4, pPitch: 0.42, pY: 0.5, pZ: 0.06, sPitch: 0.22, nPitch: 0.2, fw0: 1, fw1: 1, fx0: 0.22, fx1: 0.26, fy0: 0.0, fy1: 0.04, fz0: -0.06, fz1: -0.3, fp0: 0.2, fp1: 0.4, fk0: 0.2, fk1: 0.2, ax0: 0.4, ay0: -0.1, az0: 0.55, aex0: 0.6, ax1: 0.42, ay1: -0.12, az1: 0.5, aex1: 0.6, hand0: 1, hand1: 1 }),
      // 1 knees: the knees hit the floor, the torso pitches on over them, the hands reach for the floor
      sp(REC, 0.22, { free: 1, look: 0.25, pPitch: 0.95, pY: 0.32, pZ: 0.2, sPitch: 0.2, nPitch: -0.1, fw0: 1, fw1: 1, fx0: 0.22, fx1: 0.24, fy0: 0.05, fy1: 0.05, fz0: -0.45, fz1: -0.5, fp0: 0.6, fp1: 0.6, fk0: 0.2, fk1: 0.2, ax0: 0.42, ay0: -0.5, az0: 0.6, aex0: 0.5, ax1: 0.45, ay1: -0.5, az1: 0.55, aex1: 0.5, hand0: 1, hand1: 1 }),
      sp(REC, 0.2, { ...base, pPitch: 1.4, pY: 0.1 }),
      sp(REC, 0.16, { ...base, pPitch: 1.34, pY: 0.07 }),
      sp(REC, lie, { ...base, nPitch: base.nPitch! + 0.05 }),
    ];
  if (getup) {
    if (dir === 1) {
      // supine get-up: draw both knees in (feet flat beside the hips), brace the hands, sit up over the feet, rock the hips up over the heels
      // into a squat with the hands on the floor, then stand. The centre of mass stays over the feet from the sit onward.
      const feet = (z: number, y: number): SparsePose => ({ fw0: 1, fw1: 1, fx0: 0.27, fx1: 0.31, fy0: y, fy1: y, fz0: z, fz1: z - 0.04, fp0: 0.1, fp1: 0.1, fk0: 0.4, fk1: 0.5 });
      segs.push(sp(REC, 0.3, { ...base, ...feet(0.28, 0.1), pPitch: -1.46, pY: -0.04, ax0: 0.5, ay0: -0.8, az0: -0.1, aex0: 0.5, aey0: 0.1, ax1: 0.5, ay1: -0.8, az1: -0.1, aex1: 0.5, aey1: 0.1, nPitch: 0.12, nRoll: 0, nYaw: 0, sYaw: 0, sRoll: 0, pRoll: 0, hand0: 1, hand1: 1 }));
      // sit up by rolling onto one elbow first (an asymmetric, effortful rise, not a sit-up hinge): one hand plants behind, the other reaches
      segs.push(sp(REC, 0.24, { ...base, ...feet(0.26, 0.06), pPitch: -1.22, pY: 0.0, pRoll: 0.2, sYaw: 0.3, sRoll: 0.12, nPitch: 0.3, nYaw: -0.2, nRoll: 0, ax0: 0.5, ay0: -0.85, az0: -0.04, aex0: 0.45, aey0: 0.06, ax1: 0.46, ay1: -0.7, az1: 0.08, aex1: 0.45, aey1: 0.06, hand0: 1, hand1: 1 }));
      segs.push(sp(REC, 0.3, { free: 1, look: 0.2, ...feet(0.22, 0.0), pPitch: -0.8, pY: 0.03, pZ: -0.34, pRoll: 0.1, sYaw: 0.16, sPitch: 0.12, nPitch: 0.2, ax0: 0.48, ay0: -0.9, az0: -0.02, ax1: 0.48, ay1: -0.9, az1: -0.02, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1 }));
      segs.push(sp(REC, 0.26, { free: 1, look: 0.35, ...feet(0.12, 0.0), pPitch: -0.2, pY: 0.1, pZ: -0.16, sPitch: 0.22, nPitch: 0.12, ax0: 0.4, ay0: -0.88, az0: 0.25, ax1: 0.42, ay1: -0.88, az1: 0.2, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1 }));
      segs.push(sp(REC, 0.26, { free: 1, look: 0.5, ...feet(0.14, 0.0), fx0: 0.27, fx1: 0.27, pPitch: 0.42, pY: 0.36, pZ: -0.02, sPitch: 0.28, nPitch: 0.1, ax0: 0.32, ay0: -0.86, az0: 0.5, ax1: 0.34, ay1: -0.86, az1: 0.45, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1, fk0: 0.25, fk1: 0.25 }));
      // kneel: the lead foot steps out in front, the rear knee stays down on its toes, one hand pushes off the lead thigh (the legs fold
      // under the body instead of the whole frame hinging up around locked knees)
      segs.push(sp(REC, 0.3, { free: 1, look: 0.7, pPitch: 0.24, pY: 0.42, pZ: 0.02, sPitch: 0.22, nPitch: 0.06, fw0: 1, fw1: 1, fx0: 0.26, fx1: 0.24, fy0: 0.0, fy1: 0.0, fz0: 0.3, fz1: -0.36, fp0: 0, fp1: 0.9, fk0: 0.2, fk1: 0.2, ax0: 0.3, ay0: -0.45, az0: 0.42, aex0: 0.3, ax1: 0.3, ay1: -0.12, az1: 0.35, aex1: 0.5, hand0: 1, hand1: 0 }));
      segs.push(sp(REC, 0.34, { free: 1, look: 0.8, pPitch: 0.14, pY: 0.7, pZ: 0.0, sPitch: 0.15, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.2, fy0: 0.0, fy1: 0.0, fz0: 0.16, fz1: -0.12, fp0: 0, fp1: 0, fk0: 0.15, fk1: 0.15, ax0: 0.3, ay0: 0.05, az0: 0.4, ax1: 0.16, ay1: 0.12, az1: 0.3, hand0: 0, hand1: 0 }));
      segs.push(sp(REC, 0.26));
    } else {
      // prone get-up: hands under the shoulders, push up, drag the knees under, stand
      segs.push(sp(REC, 0.3, { ...base, pPitch: 1.3, ax0: 0.45, ay0: -0.8, az0: 0.3, ax1: 0.45, ay1: -0.8, az1: 0.25, aex0: 0.4, aex1: 0.4, fz0: -0.5, fz1: -0.55, nPitch: 0.1 }));
      segs.push(sp(REC, 0.32, { free: 1, look: 0.2, pPitch: 1.0, pY: 0.28, pZ: 0.25, sPitch: 0.1, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.22, fx1: 0.22, fy0: 0.0, fy1: 0.0, fz0: -0.35, fz1: -0.4, fp0: 0.6, fp1: 0.6, ax0: 0.42, ay0: -0.9, az0: 0.3, ax1: 0.42, ay1: -0.9, az1: 0.25, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1 }));
      segs.push(sp(REC, 0.32, { free: 1, look: 0.4, pPitch: 0.6, pY: 0.3, pZ: 0.1, sPitch: 0.2, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.27, fx1: 0.27, fy0: 0.0, fy1: 0.0, fz0: 0.1, fz1: -0.05, fp0: 0, fp1: 0, ax0: 0.3, ay0: -0.8, az0: 0.45, ax1: 0.32, ay1: -0.8, az1: 0.4, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1 }));
      // kneel, as in the supine get-up: lead foot out in front, rear knee down, a hand pushing off the lead thigh
      segs.push(sp(REC, 0.28, { free: 1, look: 0.7, pPitch: 0.26, pY: 0.42, pZ: 0.02, sPitch: 0.22, nPitch: 0.06, fw0: 1, fw1: 1, fx0: 0.26, fx1: 0.24, fy0: 0.0, fy1: 0.0, fz0: 0.3, fz1: -0.36, fp0: 0, fp1: 0.9, fk0: 0.2, fk1: 0.2, ax0: 0.3, ay0: -0.45, az0: 0.42, aex0: 0.3, ax1: 0.3, ay1: -0.12, az1: 0.35, aex1: 0.5, hand0: 1, hand1: 0 }));
      segs.push(sp(REC, 0.34, { free: 1, look: 0.8, pPitch: 0.12, pY: 0.7, pZ: 0.0, sPitch: 0.15, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.2, fy0: 0.0, fy1: 0.0, fz0: 0.16, fz1: -0.12, fp0: 0, fp1: 0, fk0: 0.15, fk1: 0.15, ax0: 0.3, ay0: 0.05, az0: 0.4, ax1: 0.16, ay1: 0.12, az1: 0.3, hand0: 0, hand1: 0 }));
      segs.push(sp(REC, 0.26));
    }
  }
  const landT = 0.2 + 0.22 + 0.2;
  return {
    id, kind: 'react', blendIn: 0.11, freeBody: true,
    segs,
    // the body is driven back by the blow while it buckles (the feet stumble), then the seat / knees land and it stops: no gliding plank
    root: [{ t0: 0, t1: 0.3, z: away * (dir === 1 ? 0.3 : 0.18), ease: E.out2 }, { t0: 0.3, t1: 0.56, z: away * (dir === 1 ? 0.12 : 0.1), ease: E.io2 }],
    iframes: ko ? [0, 99] : [0.12, 99],
    holdAfter: 4,
    cues: [{ t: landT, type: 'stomp', arg: 2 }],
  };
}
add(fall('knockBack', 1, 0.8, true, false));
add(fall('knockFront', -1, 0.8, true, false));
add(fall('koBack', 1, 1.0, false, true));
add(fall('koFront', -1, 1.0, false, true));

// ==================================================================================================
// SPECIALS (DESIGN 4.3)
// ==================================================================================================

// Specials are authored as multi-key arcs (wind-up -> peak -> swing through an intermediate key -> contact -> follow-through ->
// recovery) on monotone cubic splines (E.spline): velocity is continuous through every key, so no joint is asked to jump and the
// animator's rate limiter never has to step in (tools/jointprobe.mjs RAW=1 reports <= 40 deg/frame for every special).
// Haymaker (Scrapyard, rear arm): gather, haul the fist up and back over the shoulder, throw it over the top in an arc, smash.
add({
  id: 'haymaker', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 45, cooldown: 7,
  segs: [
    sp(ANT, 0.16, { ax1: 0.32, ay1: 0.3, az1: 0.12, aex1: 1.0, aey1: -0.1, pYaw: -0.4, sYaw: -0.18, pDrop: 0.14, sPitch: 0.02, ay0: 0.2, az0: 0.38, fv1: 1 }),
    sp(ANT, 0.18, { ax1: 0.4, ay1: 0.68, az1: -0.02, aex1: 1.1, aey1: 0.0, pYaw: -0.68, sYaw: -0.3, pDrop: 0.2, sPitch: -0.05, sRoll: 0.14, awr1: 0.4, ay0: 0.25, az0: 0.34, nPitch: 0.1, fv1: 1 }),
    sp(ANT, 0.14, { ax1: 0.44, ay1: 0.86, az1: -0.2, aex1: 1.1, aey1: 0.1, pYaw: -0.8, sYaw: -0.36, pDrop: 0.24, sPitch: -0.15, sRoll: 0.2, awr1: 0.5, ay0: 0.25, az0: 0.34, nPitch: 0.12, fv1: 1 }),
    sp(ACT, 0.1, { ax1: 0.3, ay1: 0.7, az1: 0.32, aex1: 1.0, aey1: 0.0, pYaw: -0.25, sYaw: -0.26, pDrop: 0.25, pZ: 0.08, sPitch: 0.08, sRoll: 0.05, awr1: 0.8, ay0: 0.22, az0: 0.36, nPitch: 0.14, fv1: 1 }),
    sp(ACT, 0.09, { ax1: 0.16, ay1: 0.34, az1: 0.78, aex1: 0.7, aey1: -0.2, aim1: 0.6, pYaw: 0.3, sYaw: -0.16, pDrop: 0.27, pZ: 0.16, sPitch: 0.32, sRoll: -0.05, awr1: 1.1, nPitch: 0.15, fv1: 1 }),
    sp(ACT, 0.07, { ax1: 0.1, ay1: 0.1, az1: 0.97, aex1: 0.3, aey1: -0.2, aim1: 1, pYaw: 0.56, sYaw: -0.08, pDrop: 0.28, pZ: 0.24, sPitch: 0.44, sRoll: -0.1, awr1: 1.25, nPitch: 0.15, fv1: 1 }),
    sp(REC, 0.22, { ax1: 0.12, ay1: -0.12, az1: 0.78, aex1: 0.3, aey1: -0.4, pYaw: 0.36, sYaw: -0.12, pDrop: 0.26, sPitch: 0.38, pZ: 0.18, fv1: 1 }),
    sp(REC, 0.34, { ax1: 0.14, ay1: 0.08, az1: 0.45, pYaw: 0.1, sYaw: -0.15, pDrop: 0.12, sPitch: 0.2, pZ: 0.05, fv1: 1 }),
    sp(REC, 0.3),
  ],
  hit: { src: 'fist1', dmg: 64, force: 1.35, kb: 6.4, poise: 48, stun: 0.6, height: 'high', aim: ['head', 'chest'], knock: 0.9, special: 'haymaker', radius: 1.5 },
  root: [{ t0: 0.4, t1: 0.74, z: 0.7, ease: E.sinIO }],
  cues: [{ t: 0, type: 'servo', arg: 1 }, { t: 0.5, type: 'whoosh', arg: 1.6 }],
});

// Piston Punch (Kodiak, rear arm): twist the whole body back and down, drive the hips through, the hydraulic ram fires on contact.
add({
  id: 'piston', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 50, cooldown: 7,
  segs: [
    sp(ANT, 0.14, { ax1: 0.16, ay1: 0.14, az1: 0.12, pYaw: -0.34, sYaw: -0.14, pDrop: 0.12, sPitch: 0.1, fv1: 1, ay0: 0.2, az0: 0.38 }),
    sp(ANT, 0.2, { ax1: 0.16, ay1: 0.14, az1: 0.05, pYaw: -0.62, sYaw: -0.24, pDrop: 0.2, pZ: -0.07, sPitch: 0.15, fv1: 1, ay0: 0.2, az0: 0.38 }),
    sp(ACT, 0.09, { ax1: 0.13, ay1: 0.13, az1: 0.56, aim1: 0.5, pYaw: -0.02, sYaw: -0.1, pDrop: 0.18, pZ: 0.07, sPitch: 0.24, fv1: 1, awr1: 0.8, ay0: 0.2, az0: 0.38 }),
    sp(ACT, 0.08, { ax1: 0.12, ay1: 0.12, az1: 1.03, aim1: 1, pYaw: 0.45, sYaw: -0.12, pDrop: 0.14, pZ: 0.18, sPitch: 0.3, fv1: 1, awr1: 1.3, nPitch: 0.15 }),
    sp(ACT, 0.06, { ax1: 0.12, ay1: 0.12, az1: 1.06, aim1: 1, pYaw: 0.52, sYaw: -0.1, pDrop: 0.14, pZ: 0.24, sPitch: 0.32, fv1: 1, awr1: 1.35, nPitch: 0.15 }),
    sp(REC, 0.26, { ax1: 0.14, ay1: 0.12, az1: 0.8, pYaw: 0.35, pDrop: 0.12, sPitch: 0.26, pZ: 0.1, fv1: 1 }),
    sp(REC, 0.34),
  ],
  hit: { src: 'fist1', dmg: 54, force: 1.45, kb: 9.5, poise: 60, stun: 0.5, height: 'high', aim: ['chest', 'head'], knock: 1.0, special: 'piston', radius: 1.5, slam: true },
  root: [{ t0: 0.3, t1: 0.56, z: 0.6, ease: E.sinIO }],
  cues: [{ t: 0.04, type: 'fx', name: 'charge', arg: 1 }, { t: 0.43, type: 'fx', name: 'piston' }, { t: 0.4, type: 'whoosh', arg: 1.5 }],
});

// Jet Fist (Zephyr, lead arm): crouch, wrist thrusters ignite, the whole body skims ~3 m forward with the legs trailing off the floor, punch at the end.
const jetLegs = (k: number): SparsePose => ({ fw0: k, fw1: k, fx0: 0.2, fx1: 0.22, fy0: 0.35 * k, fy1: 0.28 * k, fz0: -0.3 * k, fz1: -0.5 * k, fp0: 0.7 * k, fp1: 0.8 * k, fk0: 0.1, fk1: 0.1 });
add({
  id: 'jet', kind: 'special', input: 'special', arm: 0, lunge: 3.0, blendIn: 0.05, energy: 40, cooldown: 6,
  segs: [
    sp(ANT, 0.12, { pDrop: 0.2, sPitch: 0.2, pYaw: -0.2, sYaw: -0.12, ax0: 0.2, ay0: -0.05, az0: 0.2, ax1: 0.2, ay1: 0.1, az1: 0.15, nPitch: 0.05 }),
    sp(ANT, 0.14, { pDrop: 0.32, sPitch: 0.3, pYaw: -0.3, sYaw: -0.2, ax0: 0.2, ay0: -0.1, az0: 0.2, ax1: 0.2, ay1: 0.1, az1: 0.15, nPitch: 0.1 }),
    sp(ACT, 0.1, { ...jetLegs(0.55), pDrop: 0.26, sPitch: 0.4, pPitch: 0.06, pYaw: -0.16, sYaw: -0.12, ax0: 0.15, ay0: 0.0, az0: 0.6, aim0: 0.6, awr0: 0.8, ax1: 0.28, ay1: -0.05, az1: 0.08, aex1: 0.9, pZ: 0.06 }),
    sp(ACT, 0.14, { ...jetLegs(1), pDrop: 0.2, sPitch: 0.5, pPitch: 0.1, pYaw: -0.08, sYaw: -0.1, ax0: 0.12, ay0: 0.08, az0: 0.98, aim0: 1, awr0: 1.3, ax1: 0.3, ay1: -0.1, az1: 0.05, aex1: 0.9, pZ: 0.12 }),
    sp(ACT, 0.06, { ...jetLegs(1), pDrop: 0.2, sPitch: 0.5, pPitch: 0.1, pYaw: -0.05, sYaw: -0.08, ax0: 0.12, ay0: 0.08, az0: 1.0, aim0: 1, awr0: 1.35, ax1: 0.3, ay1: -0.1, az1: 0.05, aex1: 0.9, pZ: 0.14 }),
    sp(REC, 0.16, { ...jetLegs(0.7), pDrop: 0.18, sPitch: 0.36, ax0: 0.18, ay0: 0.1, az0: 0.74, pZ: 0.08 }),
    sp(REC, 0.2, { fw0: 0.3, fw1: 0.3, fx0: 0.2, fx1: 0.22, fy0: 0.06, fy1: 0.05, fz0: 0.1, fz1: -0.15, pDrop: 0.15, sPitch: 0.24, ax0: 0.2, ay0: 0.1, az0: 0.5 }),
    sp(REC, 0.3),
  ],
  hit: { src: 'fist0', dmg: 44, force: 1.1, kb: 5.5, poise: 36, stun: 0.4, height: 'high', aim: ['head', 'chest'], knock: 0.6, special: 'jet', radius: 1.3 },
  root: [{ t0: 0.26, t1: 0.58, z: 3.0, ease: E.sinIO }],
  cues: [{ t: 0.05, type: 'fx', name: 'charge' }, { t: 0.26, type: 'fx', name: 'thrust' }, { t: 0.26, type: 'whoosh', arg: 1.8 }],
});

// Buzzsaw (Talon, lead arm): coil, then a stuttering drive of the spinning knuckles into the target.
add({
  id: 'buzzsaw', kind: 'special', input: 'special', arm: 0, blendIn: 0.05, energy: 50, cooldown: 7,
  segs: [
    sp(ANT, 0.12, { pDrop: 0.12, pYaw: -0.22, sYaw: -0.12, ax0: 0.28, ay0: 0.08, az0: 0.3, sPitch: 0.12 }),
    sp(ANT, 0.14, { pDrop: 0.2, pYaw: -0.4, sYaw: -0.2, ax0: 0.3, ay0: 0.1, az0: 0.3, sPitch: 0.2 }),
    sp(ACT, 0.14, { ax0: 0.17, ay0: 0.08, az0: 0.96, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.1, pYaw: -0.1, sYaw: -0.1 }),
    sp(ACT, 0.11, { ax0: 0.17, ay0: 0.1, az0: 1.0, aim0: 1, awr0: 1.5, pDrop: 0.16, sPitch: 0.3, pZ: 0.12, pYaw: -0.1, sYaw: -0.1 }),
    sp(ACT, 0.11, { ax0: 0.17, ay0: 0.06, az0: 0.98, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.14, pYaw: -0.1, sYaw: -0.1 }),
    sp(ACT, 0.11, { ax0: 0.17, ay0: 0.1, az0: 1.0, aim0: 1, awr0: 1.5, pDrop: 0.16, sPitch: 0.3, pZ: 0.16, pYaw: -0.1, sYaw: -0.1 }),
    sp(ACT, 0.11, { ax0: 0.17, ay0: 0.08, az0: 0.98, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.18, pYaw: -0.1, sYaw: -0.1 }),
    sp(REC, 0.26, { ax0: 0.2, ay0: 0.1, az0: 0.6, pDrop: 0.14, sPitch: 0.25 }),
    sp(REC, 0.3),
  ],
  hit: { src: 'fist0', dmg: 10, force: 0.4, kb: 1.8, poise: 8, stun: 0.14, height: 'high', aim: ['head', 'chest'], multi: 0.11, dot: 7, special: 'buzzsaw', radius: 1.3 },
  root: [{ t0: 0.26, t1: 0.82, z: 1.1, ease: E.io2 }],
  cues: [{ t: 0.1, type: 'fx', name: 'saw', arg: 1 }, { t: 0.26, type: 'whoosh', arg: 1.0 }],
});

// Tesla Knuckle (Volta, rear arm): both fists charge up at the chest, the rear arm is hauled back and fires an arc into the target.
add({
  id: 'tesla', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 50, cooldown: 7,
  segs: [
    sp(ANT, 0.2, { ax0: 0.2, ay0: 0.22, az0: 0.2, ax1: 0.2, ay1: 0.22, az1: 0.2, aex0: 0.6, aex1: 0.6, pDrop: 0.14, sPitch: 0.04, nPitch: 0.15 }),
    sp(ANT, 0.22, { ax1: 0.14, ay1: 0.14, az1: 0.05, pYaw: -0.6, sYaw: -0.22, pDrop: 0.18, pZ: -0.05, sPitch: 0.14, fv1: 1, ay0: 0.2, az0: 0.38 }),
    sp(ACT, 0.09, { ax1: 0.13, ay1: 0.13, az1: 0.55, aim1: 0.5, pYaw: -0.02, sYaw: -0.1, pDrop: 0.15, pZ: 0.06, sPitch: 0.22, fv1: 1, awr1: 0.8, ay0: 0.2, az0: 0.38 }),
    sp(ACT, 0.08, { ax1: 0.12, ay1: 0.12, az1: 1.0, aim1: 1, pYaw: 0.42, sYaw: -0.12, pDrop: 0.12, pZ: 0.16, sPitch: 0.28, fv1: 1, awr1: 1.3, nPitch: 0.15 }),
    sp(ACT, 0.06, { ax1: 0.12, ay1: 0.12, az1: 1.04, aim1: 1, pYaw: 0.48, sYaw: -0.1, pDrop: 0.12, pZ: 0.2, sPitch: 0.3, fv1: 1, awr1: 1.35, nPitch: 0.15 }),
    sp(REC, 0.26, { ax1: 0.14, ay1: 0.12, az1: 0.7, pYaw: 0.25, pDrop: 0.1, sPitch: 0.2, fv1: 1 }),
    sp(REC, 0.3),
  ],
  hit: { src: 'fist1', dmg: 36, force: 0.95, kb: 3.0, poise: 30, stun: 0.3, height: 'high', aim: ['head', 'chest'], zap: 1.2, headBonus: 1.7, special: 'tesla', radius: 1.5 },
  root: [{ t0: 0.4, t1: 0.62, z: 0.5, ease: E.sinIO }],
  cues: [{ t: 0.02, type: 'fx', name: 'charge', arg: 2 }, { t: 0.51, type: 'fx', name: 'arc' }, { t: 0.5, type: 'whoosh', arg: 1.3 }],
});

add({
  id: 'parry', kind: 'defense', input: 'special', arm: 1, blendIn: 0.05, energy: 30, cooldown: 4,
  segs: [
    seg(ANT, 0.07, E.out2, { ax1: 0.2, ay1: 0.34, az1: 0.45, aex1: 0.4, aey1: -1, awp1: -0.5, awr1: 0, ax0: 0.2, ay0: 0.3, az0: 0.3, pDrop: 0.1, sYaw: -0.05, pYaw: -0.1, sPitch: 0.14, nPitch: 0.18 }),
    seg(ACT, 0.36, E.lin, { ax1: 0.2, ay1: 0.36, az1: 0.5, aex1: 0.4, aey1: -1, awp1: -0.5, ax0: 0.2, ay0: 0.3, az0: 0.3, pDrop: 0.1, sYaw: -0.05, pYaw: -0.1, sPitch: 0.14, nPitch: 0.18 }),
    seg(REC, 0.3, E.io2),
  ],
  parry: [0.04, 0.43],
  moveMul: 0,
  cues: [{ t: 0.03, type: 'fx', name: 'shield' }],
});

add({
  id: 'parryCounter', kind: 'strike', input: 'special', arm: 1, blendIn: 0.03,
  segs: [
    seg(ANT, 0.05, E.io2, { pYaw: -0.4, sYaw: -0.18, pDrop: 0.1, ax1: 0.14, ay1: 0.12, az1: 0.2, fv1: 1 }),
    seg(ACT, 0.12, E.ext, { pYaw: 0.4, sYaw: -0.1, pDrop: 0.08, pZ: 0.16, sPitch: 0.24, ax1: 0.12, ay1: 0.1, az1: 1.0, aim1: 1, fv1: 1, awr1: 1.3 }),
    seg(REC, 0.1, E.out2, { pYaw: 0.15, sYaw: -0.2, ax1: 0.16, az1: 0.6, fv1: 1 }),
    seg(REC, 0.22, E.io2),
  ],
  hit: { src: 'fist1', dmg: 50, force: 1.1, kb: 4.2, poise: 40, stun: 0.5, height: 'high', aim: ['head', 'chest'], knock: 0.5, radius: 1.25, special: 'counter' },
  root: [{ t0: 0.03, t1: 0.2, z: 0.4, ease: E.out2 }],
  cues: cues(0.05),
});

// ==================================================================================================
// TAUNTS
// ==================================================================================================

const flex = (a: number): SparsePose => ({
  ax0: 0.52, ay0: 0.34 + a, az0: 0.06, aex0: 0.9, aey0: 0.4, ax1: 0.52, ay1: 0.34 + a, az1: 0.06, aex1: 0.9, aey1: 0.4,
  sPitch: -0.04, cPitch: -0.12, nPitch: -0.2, pDrop: 0.0, sYaw: 0.1, pYaw: 0, look: 0.7,
});
add({
  id: 'tauntFlex', kind: 'taunt', blendIn: 0.1, noTurn: false, turnMul: 0.5,
  segs: [
    seg(REC, 0.25, E.out2, flex(0)),
    seg(REC, 0.18, E.io2, flex(-0.08)),
    seg(REC, 0.18, E.io2, flex(0.04)),
    seg(REC, 0.18, E.io2, flex(-0.08)),
    seg(REC, 0.18, E.io2, flex(0.04)),
    seg(REC, 0.3, E.io2),
  ],
  cues: [{ t: 0.1, type: 'servo', arg: 1 }],
});
add({
  id: 'tauntBeckon', kind: 'taunt', blendIn: 0.1, turnMul: 0.5,
  segs: [
    seg(REC, 0.2, E.out2, { ax0: 0.3, ay0: -0.05, az0: 0.7, aex0: 0.3, aey0: -1, hand0: 1, awp0: 0.1, awr0: -1.2, sYaw: 0.05, pDrop: 0.03 }),
    seg(REC, 0.16, E.io2, { ax0: 0.3, ay0: -0.05, az0: 0.7, aex0: 0.3, aey0: -1, hand0: 1, awp0: 0.7, awr0: -1.2, sYaw: 0.05, pDrop: 0.03 }),
    seg(REC, 0.16, E.io2, { ax0: 0.3, ay0: -0.05, az0: 0.7, aex0: 0.3, aey0: -1, hand0: 1, awp0: -0.1, awr0: -1.2, sYaw: 0.05, pDrop: 0.03 }),
    seg(REC, 0.16, E.io2, { ax0: 0.3, ay0: -0.05, az0: 0.7, aex0: 0.3, aey0: -1, hand0: 1, awp0: 0.7, awr0: -1.2, sYaw: 0.05, pDrop: 0.03 }),
    seg(REC, 0.3, E.io2),
  ],
});
add({
  id: 'tauntWag', kind: 'taunt', blendIn: 0.1, turnMul: 0.5,
  segs: [
    seg(REC, 0.2, E.out2, { ax1: 0.22, ay1: 0.3, az1: 0.6, aex1: 0.4, aey1: -1, hand1: 2, awr1: 0.3, nPitch: -0.1 }),
    seg(REC, 0.14, E.io2, { ax1: 0.1, ay1: 0.3, az1: 0.6, aex1: 0.4, aey1: -1, hand1: 2, awr1: 0.3, nPitch: -0.1, nYaw: 0.15 }),
    seg(REC, 0.14, E.io2, { ax1: 0.34, ay1: 0.3, az1: 0.6, aex1: 0.4, aey1: -1, hand1: 2, awr1: 0.3, nPitch: -0.1, nYaw: -0.15 }),
    seg(REC, 0.14, E.io2, { ax1: 0.1, ay1: 0.3, az1: 0.6, aex1: 0.4, aey1: -1, hand1: 2, awr1: 0.3, nPitch: -0.1, nYaw: 0.15 }),
    seg(REC, 0.14, E.io2, { ax1: 0.34, ay1: 0.3, az1: 0.6, aex1: 0.4, aey1: -1, hand1: 2, awr1: 0.3, nPitch: -0.1, nYaw: -0.15 }),
    seg(REC, 0.3, E.io2),
  ],
});

// ==================================================================================================
// VICTORY POSES (looping) - maker specific
// ==================================================================================================

const stand: SparsePose = { pDrop: -0.04, pYaw: 0, sYaw: 0, sPitch: -0.04, nPitch: -0.12, look: 0.5 };

add({
  id: 'winKodiak', kind: 'victory', loop: true, blendIn: 0.15,
  segs: [
    seg(REC, 0.3, E.out2, { ...stand, ax0: 0.45, ay0: 0.25, az0: 0.25, aex0: 0.9, ax1: 0.45, ay1: 0.25, az1: 0.25, aex1: 0.9, cPitch: -0.2, nPitch: -0.3 }),
    seg(REC, 0.14, E.in2, { ...stand, ax0: 0.12, ay0: -0.18, az0: 0.34, ax1: 0.15, ay1: -0.15, az1: 0.3, cPitch: -0.2, pDrop: 0.04, nPitch: -0.2 }),
    seg(REC, 0.22, E.out2, { ...stand, ax0: 0.5, ay0: 0.28, az0: 0.2, aex0: 0.9, ax1: 0.45, ay1: 0.25, az1: 0.25, aex1: 0.9, cPitch: -0.22, nPitch: -0.35 }),
    seg(REC, 0.14, E.in2, { ...stand, ax0: 0.15, ay0: -0.15, az0: 0.3, ax1: 0.12, ay1: -0.18, az1: 0.34, cPitch: -0.2, pDrop: 0.04, nPitch: -0.2 }),
    seg(REC, 0.22, E.out2, { ...stand, ax0: 0.45, ay0: 0.25, az0: 0.25, aex0: 0.9, ax1: 0.5, ay1: 0.28, az1: 0.2, aex1: 0.9, cPitch: -0.22, nPitch: -0.35 }),
  ],
  cues: [{ t: 0.44, type: 'stomp', arg: 0.6 }, { t: 0.94, type: 'stomp', arg: 0.6 }],
});

add({
  id: 'winZephyr', kind: 'victory', loop: true, blendIn: 0.1,
  segs: [
    seg(REC, 0.2, E.out2, { pDrop: 0.3, sPitch: 0.2, ax0: 0.3, ay0: -0.2, az0: 0.1, ax1: 0.3, ay1: -0.2, az1: 0.1 }),
    seg(REC, 0.3, E.out2, { free: 1, look: 0.2, pY: 1.25, pYaw: 3.1, sYaw: 0.0, fw0: 1, fw1: 1, fx0: 0.15, fx1: 0.15, fy0: 0.5, fy1: 0.35, fz0: -0.1, fz1: -0.25, ax0: 0.8, ay0: 0.1, az0: 0.0, ax1: 0.8, ay1: 0.1, az1: 0.0, sPitch: -0.1, nPitch: -0.15 }),
    seg(REC, 0.3, E.in2, { free: 1, look: 0.2, pY: 0.9, pYaw: 6.2, sYaw: 0.0, fw0: 1, fw1: 1, fx0: 0.15, fx1: 0.15, fy0: 0.1, fy1: 0.05, fz0: 0.0, fz1: -0.1, ax0: 0.6, ay0: 0.5, az0: 0.0, ax1: 0.6, ay1: 0.5, az1: 0.0 }),
    seg(REC, 0.16, E.back, { pDrop: 0.28, pYaw: 6.283, ax0: 0.4, ay0: 0.7, az0: 0.1, ax1: 0.4, ay1: 0.7, az1: 0.1 }),
    seg(REC, 1.0, E.io2, { ...stand, pYaw: 6.283, ax0: 0.42, ay0: 0.75, az0: 0.12, ax1: 0.42, ay1: 0.75, az1: 0.12, hand0: 4, hand1: 4, nPitch: -0.2 }),
    seg(REC, 0.3, E.io2, { ...stand, pYaw: 6.283, ax0: 0.42, ay0: 0.75, az0: 0.12, ax1: 0.42, ay1: 0.75, az1: 0.12, hand0: 4, hand1: 4, nPitch: -0.2 }),
  ],
});

add({
  id: 'winTalon', kind: 'victory', loop: true, blendIn: 0.15,
  segs: [
    seg(REC, 0.3, E.out2, { ...stand, ax0: 0.2, ay0: 0.05, az0: 0.62, aex0: 0.3, aey0: -1, hand0: 1, awr0: -1.2, ax1: 0.1, ay1: 0.0, az1: 0.12, aex1: 0.4, hand1: 1, sYaw: 0.1 }),
    seg(REC, 0.3, E.io2, { ...stand, ax0: 0.2, ay0: 0.05, az0: 0.62, aex0: 0.3, aey0: -1, hand0: 1, awr0: -1.2, ax1: 0.18, ay1: 0.08, az1: 0.7, aex1: 0.4, hand1: 1, sYaw: 0.1 }),
    seg(REC, 0.2, E.io2, { ...stand, ax0: 0.2, ay0: 0.05, az0: 0.62, aex0: 0.3, aey0: -1, hand0: 1, awr0: -1.2, ax1: 0.1, ay1: 0.0, az1: 0.12, aex1: 0.4, hand1: 1, sYaw: 0.1 }),
    seg(REC, 0.3, E.io2, { ...stand, ax0: 0.2, ay0: 0.05, az0: 0.62, aex0: 0.3, aey0: -1, hand0: 1, awr0: -1.2, ax1: 0.18, ay1: 0.08, az1: 0.7, aex1: 0.4, hand1: 1, sYaw: 0.1 }),
    seg(REC, 0.4, E.out2, { ...stand, ax0: 0.25, ay0: 0.1, az0: 0.3, ax1: 0.2, ay1: 0.35, az1: 0.7, aex1: 0.4, aey1: -0.4, hand1: 2, nPitch: -0.05, sYaw: 0.15, pYaw: 0.1 }),
    seg(REC, 0.6, E.io2, { ...stand, ax0: 0.25, ay0: 0.1, az0: 0.3, ax1: 0.2, ay1: 0.35, az1: 0.7, aex1: 0.4, aey1: -0.4, hand1: 2, nPitch: -0.05, sYaw: 0.15, pYaw: 0.1 }),
  ],
});

add({
  id: 'winVolta', kind: 'victory', loop: true, blendIn: 0.15,
  segs: [
    seg(REC, 0.3, E.out2, { ...stand, ax0: 0.3, ay0: 0.9, az0: 0.12, aex0: 0.7, aey0: -0.2, ax1: 0.3, ay1: 0.9, az1: 0.12, aex1: 0.7, aey1: -0.2, nPitch: -0.3, pDrop: 0.06 }),
    seg(REC, 0.1, E.io2, { ...stand, ax0: 0.33, ay0: 0.95, az0: 0.1, aex0: 0.7, aey0: -0.2, ax1: 0.27, ay1: 0.88, az1: 0.14, aex1: 0.7, aey1: -0.2, nPitch: -0.3, pDrop: 0.08 }),
    seg(REC, 0.1, E.io2, { ...stand, ax0: 0.27, ay0: 0.88, az0: 0.14, aex0: 0.7, aey0: -0.2, ax1: 0.33, ay1: 0.95, az1: 0.1, aex1: 0.7, aey1: -0.2, nPitch: -0.3, pDrop: 0.06 }),
    seg(REC, 0.1, E.io2, { ...stand, ax0: 0.33, ay0: 0.95, az0: 0.1, aex0: 0.7, aey0: -0.2, ax1: 0.27, ay1: 0.88, az1: 0.14, aex1: 0.7, aey1: -0.2, nPitch: -0.3, pDrop: 0.08 }),
    seg(REC, 0.1, E.io2, { ...stand, ax0: 0.27, ay0: 0.88, az0: 0.14, aex0: 0.7, aey0: -0.2, ax1: 0.33, ay1: 0.95, az1: 0.1, aex1: 0.7, aey1: -0.2, nPitch: -0.3, pDrop: 0.06 }),
    seg(REC, 0.5, E.io2, { ...stand, ax0: 0.3, ay0: 0.9, az0: 0.12, aex0: 0.7, aey0: -0.2, ax1: 0.3, ay1: 0.9, az1: 0.12, aex1: 0.7, aey1: -0.2, nPitch: -0.3, pDrop: 0.06 }),
  ],
  cues: [{ t: 0.3, type: 'fx', name: 'arc' }, { t: 0.7, type: 'fx', name: 'arc' }],
});

add({
  id: 'winAegis', kind: 'victory', loop: true, blendIn: 0.15,
  segs: [
    seg(REC, 0.35, E.out2, { ...stand, pDrop: -0.06, ax1: 0.1, ay1: 0.58, az1: 0.34, aex1: 0.7, aey1: -0.2, hand1: 1, awr1: 0.5, ax0: 0.12, ay0: -0.9, az0: 0.0, aex0: 0.2, aey0: -1, hand0: 1, nPitch: -0.05 }),
    seg(REC, 1.3, E.io2, { ...stand, pDrop: -0.06, ax1: 0.1, ay1: 0.58, az1: 0.34, aex1: 0.7, aey1: -0.2, hand1: 1, awr1: 0.5, ax0: 0.12, ay0: -0.9, az0: 0.0, aex0: 0.2, aey0: -1, hand0: 1, nPitch: -0.05 }),
    seg(REC, 0.3, E.io2, { ...stand, pDrop: -0.06, ax1: 0.12, ay1: -0.9, az1: 0.0, aex1: 0.2, aey1: -1, ax0: 0.12, ay0: -0.9, az0: 0.0, aex0: 0.2, aey0: -1, hand0: 1, hand1: 1 }),
    seg(REC, 0.9, E.io2, { ...stand, pDrop: -0.06, ax1: 0.12, ay1: -0.9, az1: 0.0, aex1: 0.2, aey1: -1, ax0: 0.12, ay0: -0.9, az0: 0.0, aex0: 0.2, aey0: -1, hand0: 1, hand1: 1 }),
  ],
});

add({
  id: 'winScrap', kind: 'victory', loop: true, blendIn: 0.15,
  segs: [
    seg(REC, 0.2, E.in2, { pDrop: 0.22, ax0: 0.3, ay0: 0.2, az0: 0.1, sPitch: 0.1 }),
    seg(REC, 0.22, E.out2, { ...stand, pDrop: -0.1, ax0: 0.32, ay0: 0.95, az0: 0.1, aex0: 0.5, aey0: -0.2, ax1: 0.3, ay1: 0.2, az1: 0.2, nPitch: -0.3 }),
    seg(REC, 0.2, E.in2, { pDrop: 0.2, ax0: 0.32, ay0: 0.7, az0: 0.1, sPitch: 0.1 }),
    seg(REC, 0.22, E.out2, { ...stand, pDrop: -0.1, ax0: 0.32, ay0: 0.95, az0: 0.1, aex0: 0.5, aey0: -0.2, ax1: 0.3, ay1: 0.2, az1: 0.2, nPitch: -0.3 }),
    seg(REC, 0.5, E.io2, { ...stand, ax0: 0.32, ay0: 0.9, az0: 0.1, aex0: 0.5, aey0: -0.2 }),
  ],
});

// loser's pose on the stretcher: tidy, laid out on its back like a patient (legs together, hands folded on the chest plate);
// the stretcher scene then raises one hand
const LYING: SparsePose = {
  ...SUPINE,
  pRoll: 0, sYaw: 0, sRoll: 0, nYaw: 0,
  nRoll: 0.1, nPitch: -0.1,
  fx0: 0.13, fx1: 0.13, fy0: 0.07, fy1: 0.07, fz0: 0.84, fz1: 0.82, fp0: -0.1, fp1: -0.1, fk0: 0.05, fk1: 0.05,
  ax0: 0.1, ay0: -0.3, az0: 0.22, aex0: 0.9, aey0: -0.4, awp0: 0.1, hand0: 5,
  ax1: 0.06, ay1: -0.34, az1: 0.27, aex1: 0.9, aey1: -0.4, awp1: 0.1, hand1: 5,
};
add({ id: 'lying', kind: 'misc', loop: true, seamless: true, freeBody: true, blendIn: 0.0, segs: [seg(REC, 0.4, E.lin, LYING)] });

// ---- stretcher gags: lying on the back, one hand pops up (peace / thumbs-up / wave / finger-guns) -------------------------
for (const i of [0, 1] as const) {
  const up = (az: number, aex: number, hand: number, extra: SparsePose = {}): SparsePose => ({
    ...LYING, [`ax${i}`]: 0.4, [`ay${i}`]: -0.18, [`az${i}`]: az, [`aex${i}`]: aex, [`aey${i}`]: -1, [`hand${i}`]: hand, [`awp${i}`]: -0.1, [`awr${i}`]: 3.1, ...extra,
  });
  const raise = (hand: number): SegDef => seg(REC, 0.45, E.back, up(hand === 4 ? 0.75 : 0.6, 0.5, hand));
  add({ id: `lyingPeace${i}`, kind: 'misc', loop: true, seamless: true, freeBody: true, blendIn: 0.25, segs: [raise(4), seg(REC, 0.6, E.io2, up(0.77, 0.5, 4)), seg(REC, 0.6, E.io2, up(0.75, 0.46, 4))] });
  add({ id: `lyingThumb${i}`, kind: 'misc', loop: true, seamless: true, freeBody: true, blendIn: 0.25, segs: [raise(3), seg(REC, 0.5, E.io2, up(0.97, 0.4, 3)), seg(REC, 0.5, E.io2, up(0.94, 0.3, 3))] });
  add({
    id: `lyingWave${i}`, kind: 'misc', loop: true, seamless: true, freeBody: true, blendIn: 0.25,
    segs: [raise(1), seg(REC, 0.22, E.io2, up(0.9, 0.9, 1, { [`awr${i}`]: 0.5 })), seg(REC, 0.22, E.io2, up(0.9, 0.2, 1, { [`awr${i}`]: -0.5 })), seg(REC, 0.22, E.io2, up(0.9, 0.9, 1, { [`awr${i}`]: 0.5 })), seg(REC, 0.22, E.io2, up(0.9, 0.2, 1, { [`awr${i}`]: -0.5 }))],
  });
  add({
    id: `lyingGuns${i}`, kind: 'misc', loop: true, seamless: true, freeBody: true, blendIn: 0.25,
    segs: [raise(2), seg(REC, 0.55, E.io2, up(0.97, 0.45, 2)), seg(REC, 0.06, E.snap, up(1.0, 0.45, 2, { [`awp${i}`]: -0.7 })), seg(REC, 0.4, E.io2, up(0.97, 0.45, 2)), seg(REC, 0.5, E.io2, up(0.97, 0.45, 2))],
  });
}

export {};
