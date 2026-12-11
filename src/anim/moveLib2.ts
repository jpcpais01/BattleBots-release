/**
 * Move library part 2: reactions (flinch, stagger, knockdown, get-up, KO), the six fist specials (DESIGN 4.3),
 * taunts and the maker-specific victory poses / stretcher poses.
 */
import { E } from './curves';
import { _add as add, ACT, ANT, MOVES, REC, S as seg, registerMove } from './moveLib';
import type { MoveDef, SegDef } from './moves';
import type { SparsePose } from './pose';

void MOVES;
void registerMove;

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
    seg(REC, 0.07, E.out2, { pDrop: 0.11, sPitch: 0.27, nPitch: 0.24, ay0: 0.2, az0: 0.3, ay1: 0.22, az1: 0.26, aex0: 0.55, aex1: 0.5, sYaw: -0.3 }),
    seg(REC, 0.2, E.io2),
  ],
});

add({
  id: 'stagger', kind: 'react', blendIn: 0.05, noTurn: false, turnMul: 0.3,
  segs: [
    seg(REC, 0.14, E.out2, { ax0: 0.5, ay0: -0.05, az0: 0.25, aex0: 0.9, ax1: 0.55, ay1: 0, az1: 0.12, aex1: 0.9, pDrop: 0.14, sPitch: -0.14, nPitch: -0.12, pYaw: -0.1, sYaw: -0.1, sRoll: 0.15, look: 0.8 }),
    seg(REC, 0.34, E.io2, { ax0: 0.42, ay0: -0.2, az0: 0.1, aex0: 0.9, ax1: 0.48, ay1: -0.15, az1: 0.06, aex1: 0.9, pDrop: 0.1, sPitch: 0.02, sRoll: -0.12, pYaw: -0.3, nPitch: 0.15, look: 0.9 }),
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
  free: 1, look: 0, pPitch: -1.5, pY: -0.1, pZ: -0.45, pYaw: 0, pRoll: 0, sYaw: 0, sPitch: 0, pDrop: 0, nPitch: -0.12, nRoll: 0.22,
  fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.3, fy0: 0.08, fy1: 0.07, fz0: 0.84, fz1: 0.66, fp0: -0.1, fp1: -0.25, fk0: 0.2, fk1: 0.55,
  ax0: 0.55, ay0: -0.5, az0: -0.15, aex0: 0.4, aey0: -0.6, ax1: 0.5, ay1: -0.5, az1: -0.2, aex1: 0.4, aey1: -0.6, hand0: 5, hand1: 5,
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
      // 0 recoil: the chest takes the hit, knees give
      seg(REC, 0.12, E.out2, { free: 1, pPitch: -0.34, pDrop: 0.1, sPitch: -0.1, nPitch: -0.4, look: 0.4, fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.24, fy0: 0.0, fy1: 0.0, fz0: 0.1, fz1: -0.12, fp0: 0, fp1: 0, ax0: 0.55, ay0: 0.05, az0: 0.05, aex0: 0.9, ax1: 0.55, ay1: 0.05, az1: 0.05, aex1: 0.9 }),
      // 1 topple: tips over the heels, legs kick up and forward, arms fling out
      seg(REC, 0.3, E.in2, { free: 1, look: 0.3, pPitch: -0.95, pY: 0.42, pZ: -0.3, nPitch: -0.3, sPitch: -0.05, fw0: 1, fw1: 1, fx0: 0.22, fx1: 0.26, fy0: 0.42, fy1: 0.3, fz0: 0.5, fz1: 0.36, fp0: 0.2, fp1: 0.2, fk0: 0.2, fk1: 0.2, ax0: 0.75, ay0: 0.25, az0: -0.1, aex0: 0.9, ax1: 0.7, ay1: 0.2, az1: -0.1, aex1: 0.9, hand0: 1, hand1: 1 }),
      // 2 land: back plate slams the floor, legs follow down
      seg(REC, 0.2, E.out2, { ...base, pPitch: -1.56, pY: -0.06, nPitch: -0.45 }),
      // 3 rebound settle
      seg(REC, 0.16, E.back1, { ...base, pPitch: -1.47, pY: -0.04 }),
      seg(REC, lie, E.sinIO, { ...base, nPitch: base.nPitch! - 0.04 }),
    ]
    : [
      seg(REC, 0.12, E.out2, { free: 1, pPitch: 0.3, pDrop: 0.1, sPitch: 0.1, nPitch: 0.1, look: 0.4, fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.24, fy0: 0.0, fy1: 0.0, fz0: 0.1, fz1: -0.1, fp0: 0, fp1: 0, ax0: 0.55, ay0: 0.05, az0: 0.05, aex0: 0.9, ax1: 0.55, ay1: 0.05, az1: 0.05, aex1: 0.9 }),
      seg(REC, 0.3, E.in2, { free: 1, look: 0.3, pPitch: 0.9, pY: 0.45, pZ: 0.25, nPitch: -0.2, fw0: 1, fw1: 1, fx0: 0.22, fx1: 0.24, fy0: 0.3, fy1: 0.25, fz0: -0.4, fz1: -0.45, fp0: 0.5, fp1: 0.5, ax0: 0.45, ay0: 0.0, az0: 0.5, aex0: 0.6, aex1: 0.6, ax1: 0.5, ay1: 0.0, az1: 0.4, hand0: 1, hand1: 1 }),
      seg(REC, 0.2, E.out2, { ...base, pPitch: 1.4, pY: 0.1 }),
      seg(REC, 0.16, E.back1, { ...base, pPitch: 1.34, pY: 0.07 }),
      seg(REC, lie, E.sinIO, { ...base, nPitch: base.nPitch! + 0.05 }),
    ];
  if (getup) {
    if (dir === 1) {
      // supine get-up: tuck the knees and brace the hands, sit up, plant hands and feet in a crouch, stand
      segs.push(seg(REC, 0.3, E.sinIO, { ...base, fz0: 0.46, fy0: 0.2, fz1: 0.34, fy1: 0.18, fx0: 0.24, fx1: 0.3, fp0: 0.25, fp1: 0.25, fk0: 0.3, fk1: 0.5, ax0: 0.5, ay0: -0.9, az0: -0.2, ax1: 0.5, ay1: -0.9, az1: -0.2, pPitch: -1.45, nPitch: 0.15, nRoll: 0 }));
      segs.push(seg(REC, 0.32, E.sinIO, { free: 1, look: 0.2, pPitch: -0.5, pY: 0.04, pZ: -0.3, sPitch: 0.15, nPitch: 0.2, fw0: 1, fw1: 1, fx0: 0.26, fx1: 0.3, fy0: 0.1, fy1: 0.08, fz0: 0.4, fz1: 0.3, fp0: 0.2, fp1: 0.2, fk0: 0.3, fk1: 0.5, ax0: 0.45, ay0: -0.9, az0: -0.25, ax1: 0.45, ay1: -0.9, az1: -0.25, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1 }));
      segs.push(seg(REC, 0.32, E.sinIO, { free: 1, look: 0.4, pPitch: 0.45, pY: 0.22, pZ: -0.05, sPitch: 0.3, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.27, fx1: 0.27, fy0: 0.0, fy1: 0.0, fz0: 0.2, fz1: 0.0, fp0: 0, fp1: 0, fk0: 0.3, fk1: 0.3, ax0: 0.3, ay0: -0.85, az0: 0.5, ax1: 0.32, ay1: -0.85, az1: 0.45, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1 }));
      segs.push(seg(REC, 0.3, E.sinIO, { free: 1, look: 0.8, pPitch: 0.12, pY: 0.7, pZ: 0.0, sPitch: 0.15, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.2, fy0: 0.0, fy1: 0.0, fz0: 0.16, fz1: -0.12, fp0: 0, fp1: 0, fk0: 0.15, fk1: 0.15, ax0: 0.3, ay0: 0.05, az0: 0.4, ax1: 0.16, ay1: 0.12, az1: 0.3, hand0: 0, hand1: 0 }));
      segs.push(seg(REC, 0.26, E.sinIO));
    } else {
      // prone get-up: hands under the shoulders, push up, drag the knees under, stand
      segs.push(seg(REC, 0.3, E.sinIO, { ...base, pPitch: 1.3, ax0: 0.45, ay0: -0.8, az0: 0.3, ax1: 0.45, ay1: -0.8, az1: 0.25, aex0: 0.4, aex1: 0.4, fz0: -0.5, fz1: -0.55, nPitch: 0.1 }));
      segs.push(seg(REC, 0.32, E.sinIO, { free: 1, look: 0.2, pPitch: 1.0, pY: 0.28, pZ: 0.25, sPitch: 0.1, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.22, fx1: 0.22, fy0: 0.0, fy1: 0.0, fz0: -0.35, fz1: -0.4, fp0: 0.6, fp1: 0.6, ax0: 0.42, ay0: -0.9, az0: 0.3, ax1: 0.42, ay1: -0.9, az1: 0.25, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1 }));
      segs.push(seg(REC, 0.32, E.sinIO, { free: 1, look: 0.4, pPitch: 0.6, pY: 0.3, pZ: 0.1, sPitch: 0.2, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.27, fx1: 0.27, fy0: 0.0, fy1: 0.0, fz0: 0.1, fz1: -0.05, fp0: 0, fp1: 0, ax0: 0.3, ay0: -0.8, az0: 0.45, ax1: 0.32, ay1: -0.8, az1: 0.4, aex0: 0.3, aex1: 0.3, hand0: 1, hand1: 1 }));
      segs.push(seg(REC, 0.3, E.sinIO, { free: 1, look: 0.8, pPitch: 0.12, pY: 0.7, pZ: 0.0, sPitch: 0.15, nPitch: 0.1, fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.2, fy0: 0.0, fy1: 0.0, fz0: 0.16, fz1: -0.12, fp0: 0, fp1: 0, fk0: 0.15, fk1: 0.15, ax0: 0.3, ay0: 0.05, az0: 0.4, ax1: 0.16, ay1: 0.12, az1: 0.3, hand0: 0, hand1: 0 }));
      segs.push(seg(REC, 0.26, E.sinIO));
    }
  }
  const landT = 0.12 + 0.3 + 0.2;
  return {
    id, kind: 'react', blendIn: 0.08, freeBody: true,
    segs,
    // the body slides away from the attacker while it topples, then stays put
    root: [{ t0: 0, t1: 0.52, z: away * (dir === 1 ? 0.55 : 0.35), ease: E.out2 }],
    iframes: ko ? [0, 99] : [0.12, 99],
    holdAfter: ko ? 4 : undefined,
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

add({
  id: 'haymaker', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 45, cooldown: 7,
  segs: [
    seg(ANT, 0.22, E.sinIO, { ax1: 0.34, ay1: 0.5, az1: 0.08, aex1: 0.5, aey1: -0.3, pYaw: -0.45, sYaw: -0.2, pDrop: 0.1, sPitch: 0.0 }),
    seg(ANT, 0.3, E.sinIO, { ax1: 0.42, ay1: 0.9, az1: -0.2, aex1: 0.6, aey1: 0.7, pYaw: -0.75, sYaw: -0.34, pDrop: 0.22, sPitch: -0.14, sRoll: 0.18, awr1: 0.4, ay0: 0.25, az0: 0.34, nPitch: 0.12, fv1: 1 }),
    seg(ACT, 0.2, E.ext, { ax1: 0.1, ay1: 0.1, az1: 0.97, aex1: 0.3, aey1: -0.2, aim1: 1, pYaw: 0.55, sYaw: -0.1, pDrop: 0.26, pZ: 0.2, sPitch: 0.42, sRoll: -0.1, awr1: 1.2, fv1: 1, nPitch: 0.15 }),
    seg(ACT, 0.06, E.out2, { ax1: 0.1, ay1: 0.08, az1: 1.0, aex1: 0.3, aey1: -0.2, aim1: 1, pYaw: 0.66, sYaw: -0.06, pDrop: 0.28, pZ: 0.26, sPitch: 0.46, sRoll: -0.12, awr1: 1.25, fv1: 1, nPitch: 0.15 }),
    seg(REC, 0.3, E.sinIO, { ax1: 0.12, ay1: -0.15, az1: 0.7, pYaw: 0.3, sYaw: -0.15, pDrop: 0.25, sPitch: 0.4, pZ: 0.15, fv1: 1 }),
    seg(REC, 0.4, E.sinIO),
  ],
  hit: { src: 'fist1', dmg: 64, force: 1.35, kb: 6.4, poise: 48, stun: 0.6, height: 'high', aim: ['head', 'chest'], knock: 0.9, special: 'haymaker', radius: 1.5 },
  root: [{ t0: 0.4, t1: 0.74, z: 0.7, ease: E.out2 }],
  cues: [{ t: 0, type: 'servo', arg: 1 }, { t: 0.5, type: 'whoosh', arg: 1.6 }],
});

add({
  id: 'piston', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 50, cooldown: 7,
  segs: [
    seg(ANT, 0.32, E.sinIO, { ax1: 0.16, ay1: 0.14, az1: 0.05, pYaw: -0.62, sYaw: -0.24, pDrop: 0.2, pZ: -0.07, sPitch: 0.15, fv1: 1, ay0: 0.2, az0: 0.38 }),
    seg(ACT, 0.14, E.ext, { ax1: 0.12, ay1: 0.12, az1: 1.03, aim1: 1, pYaw: 0.45, sYaw: -0.12, pDrop: 0.14, pZ: 0.18, sPitch: 0.3, fv1: 1, awr1: 1.3, nPitch: 0.15 }),
    seg(ACT, 0.05, E.out2, { ax1: 0.12, ay1: 0.12, az1: 1.06, aim1: 1, pYaw: 0.52, sYaw: -0.1, pDrop: 0.14, pZ: 0.24, sPitch: 0.32, fv1: 1, awr1: 1.35, nPitch: 0.15 }),
    seg(REC, 0.28, E.out2, { ax1: 0.14, ay1: 0.12, az1: 0.8, pYaw: 0.35, pDrop: 0.12, sPitch: 0.26, pZ: 0.1, fv1: 1 }),
    seg(REC, 0.34, E.io2),
  ],
  hit: { src: 'fist1', dmg: 54, force: 1.45, kb: 9.5, poise: 60, stun: 0.5, height: 'high', aim: ['chest', 'head'], knock: 1.0, special: 'piston', radius: 1.5, slam: true },
  root: [{ t0: 0.26, t1: 0.5, z: 0.6, ease: E.out2 }],
  cues: [{ t: 0.04, type: 'fx', name: 'charge', arg: 1 }, { t: 0.32, type: 'fx', name: 'piston' }, { t: 0.3, type: 'whoosh', arg: 1.5 }],
});

// Jet Fist: wrist thrusters carry the whole body forward ~3 m; the legs trail behind off the floor (pose-owned feet) so nothing skates.
const JETLEGS: SparsePose = { fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.22, fy0: 0.35, fy1: 0.28, fz0: -0.3, fz1: -0.5, fp0: 0.7, fp1: 0.8, fk0: 0.1, fk1: 0.1 };
add({
  id: 'jet', kind: 'special', input: 'special', arm: 0, blendIn: 0.05, energy: 40, cooldown: 6,
  segs: [
    seg(ANT, 0.22, E.sinIO, { pDrop: 0.32, sPitch: 0.3, pYaw: -0.3, sYaw: -0.2, ax0: 0.2, ay0: -0.1, az0: 0.2, ax1: 0.2, ay1: 0.1, az1: 0.15, nPitch: 0.1 }),
    seg(ACT, 0.3, E.ext, { ...JETLEGS, pDrop: 0.2, sPitch: 0.5, pPitch: 0.1, pYaw: -0.08, sYaw: -0.1, ax0: 0.12, ay0: 0.08, az0: 0.98, aim0: 1, awr0: 1.3, ax1: 0.3, ay1: -0.1, az1: 0.05, aex1: 0.9, pZ: 0.12 }),
    seg(ACT, 0.06, E.out2, { ...JETLEGS, pDrop: 0.2, sPitch: 0.5, pPitch: 0.1, pYaw: -0.05, sYaw: -0.08, ax0: 0.12, ay0: 0.08, az0: 1.0, aim0: 1, awr0: 1.35, ax1: 0.3, ay1: -0.1, az1: 0.05, aex1: 0.9, pZ: 0.14 }),
    seg(REC, 0.28, E.sinIO, { fw0: 0.6, fw1: 0.6, fx0: 0.2, fx1: 0.22, fy0: 0.1, fy1: 0.08, fz0: 0.1, fz1: -0.2, pDrop: 0.15, sPitch: 0.3, ax0: 0.2, ay0: 0.1, az0: 0.6 }),
    seg(REC, 0.3, E.sinIO),
  ],
  hit: { src: 'fist0', dmg: 44, force: 1.1, kb: 5.5, poise: 36, stun: 0.4, height: 'high', aim: ['head', 'chest'], knock: 0.6, special: 'jet', radius: 1.3 },
  root: [{ t0: 0.2, t1: 0.56, z: 3.0, ease: E.sinIO }],
  cues: [{ t: 0.05, type: 'fx', name: 'charge' }, { t: 0.22, type: 'fx', name: 'thrust' }, { t: 0.22, type: 'whoosh', arg: 1.8 }],
});

add({
  id: 'buzzsaw', kind: 'special', input: 'special', arm: 0, blendIn: 0.05, energy: 50, cooldown: 7,
  segs: [
    seg(ANT, 0.24, E.sinIO, { pDrop: 0.2, pYaw: -0.4, sYaw: -0.2, ax0: 0.3, ay0: 0.1, az0: 0.3, sPitch: 0.2 }),
    seg(ACT, 0.14, E.ext, { ax0: 0.17, ay0: 0.08, az0: 0.96, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.1, pYaw: -0.1, sYaw: -0.1 }),
    seg(ACT, 0.11, E.sinIO, { ax0: 0.17, ay0: 0.1, az0: 1.0, aim0: 1, awr0: 1.5, pDrop: 0.16, sPitch: 0.3, pZ: 0.12, pYaw: -0.1, sYaw: -0.1 }),
    seg(ACT, 0.11, E.sinIO, { ax0: 0.17, ay0: 0.06, az0: 0.98, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.14, pYaw: -0.1, sYaw: -0.1 }),
    seg(ACT, 0.11, E.sinIO, { ax0: 0.17, ay0: 0.1, az0: 1.0, aim0: 1, awr0: 1.5, pDrop: 0.16, sPitch: 0.3, pZ: 0.16, pYaw: -0.1, sYaw: -0.1 }),
    seg(ACT, 0.11, E.sinIO, { ax0: 0.17, ay0: 0.08, az0: 0.98, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.18, pYaw: -0.1, sYaw: -0.1 }),
    seg(REC, 0.26, E.sinIO, { ax0: 0.2, ay0: 0.1, az0: 0.6, pDrop: 0.14, sPitch: 0.25 }),
    seg(REC, 0.3, E.sinIO),
  ],
  hit: { src: 'fist0', dmg: 10, force: 0.4, kb: 1.8, poise: 8, stun: 0.14, height: 'high', aim: ['head', 'chest'], multi: 0.11, dot: 7, special: 'buzzsaw', radius: 1.3 },
  root: [{ t0: 0.24, t1: 0.8, z: 1.1, ease: E.io2 }],
  cues: [{ t: 0.1, type: 'fx', name: 'saw', arg: 1 }, { t: 0.26, type: 'whoosh', arg: 1.0 }],
});

add({
  id: 'tesla', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 50, cooldown: 7,
  segs: [
    seg(ANT, 0.2, E.sinIO, { ax0: 0.2, ay0: 0.22, az0: 0.2, ax1: 0.2, ay1: 0.22, az1: 0.2, aex0: 0.6, aex1: 0.6, pDrop: 0.14, sPitch: 0.04, nPitch: 0.15 }),
    seg(ANT, 0.22, E.sinIO, { ax1: 0.14, ay1: 0.14, az1: 0.05, pYaw: -0.6, sYaw: -0.22, pDrop: 0.18, pZ: -0.05, sPitch: 0.14, fv1: 1, ay0: 0.2, az0: 0.38 }),
    seg(ACT, 0.14, E.ext, { ax1: 0.12, ay1: 0.12, az1: 1.0, aim1: 1, pYaw: 0.42, sYaw: -0.12, pDrop: 0.12, pZ: 0.16, sPitch: 0.28, fv1: 1, awr1: 1.3, nPitch: 0.15 }),
    seg(ACT, 0.05, E.out2, { ax1: 0.12, ay1: 0.12, az1: 1.04, aim1: 1, pYaw: 0.48, sYaw: -0.1, pDrop: 0.12, pZ: 0.2, sPitch: 0.3, fv1: 1, awr1: 1.35, nPitch: 0.15 }),
    seg(REC, 0.26, E.out2, { ax1: 0.14, ay1: 0.12, az1: 0.7, pYaw: 0.25, pDrop: 0.1, sPitch: 0.2, fv1: 1 }),
    seg(REC, 0.3, E.io2),
  ],
  hit: { src: 'fist1', dmg: 36, force: 0.95, kb: 3.0, poise: 30, stun: 0.3, height: 'high', aim: ['head', 'chest'], zap: 1.2, headBonus: 1.7, special: 'tesla', radius: 1.5 },
  root: [{ t0: 0.34, t1: 0.58, z: 0.5, ease: E.out2 }],
  cues: [{ t: 0.02, type: 'fx', name: 'charge', arg: 2 }, { t: 0.46, type: 'fx', name: 'arc' }, { t: 0.46, type: 'whoosh', arg: 1.3 }],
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
  nRoll: 0.1, nPitch: -0.1,
  fx0: 0.13, fx1: 0.13, fy0: 0.07, fy1: 0.07, fz0: 0.84, fz1: 0.82, fp0: -0.1, fp1: -0.1, fk0: 0.05, fk1: 0.05,
  ax0: 0.1, ay0: -0.3, az0: 0.22, aex0: 0.9, aey0: -0.4, awp0: 0.1, hand0: 5,
  ax1: 0.06, ay1: -0.34, az1: 0.27, aex1: 0.9, aey1: -0.4, awp1: 0.1, hand1: 5,
};
add({ id: 'lying', kind: 'misc', loop: true, seamless: true, freeBody: true, blendIn: 0.0, segs: [seg(REC, 0.4, E.lin, LYING)] });

// ---- stretcher gags: lying on the back, one hand pops up (peace / thumbs-up / wave / finger-guns) -------------------------
for (const i of [0, 1] as const) {
  const up = (az: number, aex: number, hand: number, extra: SparsePose = {}): SparsePose => ({
    ...LYING, [`ax${i}`]: 0.3, [`ay${i}`]: 0.12, [`az${i}`]: az, [`aex${i}`]: aex, [`aey${i}`]: -1, [`hand${i}`]: hand, [`awp${i}`]: -0.1, [`awr${i}`]: 3.1, ...extra,
  });
  const raise = (hand: number): SegDef => seg(REC, 0.45, E.back, up(0.6, 0.5, hand));
  add({ id: `lyingPeace${i}`, kind: 'misc', loop: true, seamless: true, freeBody: true, blendIn: 0.25, segs: [raise(4), seg(REC, 0.6, E.io2, up(0.62, 0.5, 4)), seg(REC, 0.6, E.io2, up(0.6, 0.46, 4))] });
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
