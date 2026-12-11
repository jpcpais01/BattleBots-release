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

/** falls: dir 1 = onto the back, -1 = onto the face. */
function fall(id: string, dir: 1 | -1, lie: number, getup: boolean, ko: boolean): MoveDef {
  const fz0 = dir === 1 ? 0.52 : -0.4;
  const pitch = dir === 1 ? -1.42 : 1.38;
  const pz = dir === 1 ? -0.45 : 0.4;
  const armsLie: SparsePose = dir === 1
    ? { ax0: 0.55, ay0: -0.45, az0: -0.15, aex0: 0.4, aey0: -0.6, ax1: 0.5, ay1: -0.5, az1: -0.2, aex1: 0.4, aey1: -0.6, hand0: 1, hand1: 1 }
    : { ax0: 0.5, ay0: -0.2, az0: 0.7, aex0: 0.5, aey0: 0.0, ax1: 0.55, ay1: -0.2, az1: 0.6, aex1: 0.5, aey1: 0.0, hand0: 1, hand1: 1 };
  const base: SparsePose = {
    free: 1, look: 0, pPitch: pitch, pY: 0.06, pZ: pz, pYaw: 0, sYaw: 0, sPitch: 0, pDrop: 0, nPitch: dir === 1 ? -0.1 : -0.35,
    fw0: 1, fw1: 1, fx0: 0.2, fx1: 0.2, fy0: 0.1, fy1: 0.08, fz0, fz1: fz0 - 0.05, fp0: 0.3, fp1: 0.3, fk0: 0.2, fk1: 0.2,
    ...armsLie,
  };
  const segs: SegDef[] = [
    seg(REC, 0.12, E.out2, {
      pPitch: dir === 1 ? -0.32 : 0.3, pDrop: 0.1, sPitch: dir === 1 ? -0.1 : 0.1, nPitch: dir === 1 ? -0.4 : 0.1, look: 0.4,
      ax0: 0.55, ay0: 0.05, az0: 0.05, aex0: 0.9, ax1: 0.55, ay1: 0.05, az1: 0.05, aex1: 0.9,
    }),
    seg(REC, 0.44, E.in2, { ...base, pY: 0.12 }),
    seg(REC, 0.16, E.back, { ...base, pPitch: pitch + (dir === 1 ? 0.07 : -0.07), pY: 0.07 }),
    seg(REC, lie, E.io2, { ...base, nPitch: base.nPitch + 0.05 }),
  ];
  if (getup) {
    segs.push(seg(REC, 0.4, E.io2, {
      free: 1, look: 0.3, pPitch: dir === 1 ? -0.62 : 0.9, pY: 0.4, pZ: dir === 1 ? -0.3 : 0.25, nPitch: 0.1,
      fw0: 1, fw1: 1, fx0: 0.25, fx1: 0.25, fy0: 0.0, fy1: 0.0, fz0: 0.2, fz1: 0.12, fp0: 0, fp1: 0,
      ax0: 0.25, ay0: -0.7, az0: 0.3, ax1: 0.3, ay1: -0.7, az1: 0.2, hand0: 1, hand1: 1,
    }));
    segs.push(seg(REC, 0.42, E.io2));
  }
  return {
    id, kind: 'react', blendIn: 0.05, freeBody: true,
    segs,
    root: [{ t0: 0, t1: 0.5, z: dir === 1 ? -0.6 : 0.3, ease: E.out2 }],
    iframes: ko ? [0, 99] : [0.12, 99],
    holdAfter: ko ? 3 : undefined,
    cues: [{ t: 0.5, type: 'stomp', arg: 2 }],
  };
}
add(fall('knockBack', 1, 1.1, true, false));
add(fall('knockFront', -1, 1.1, true, false));
add(fall('koBack', 1, 1.0, false, true));
add(fall('koFront', -1, 1.0, false, true));

// ==================================================================================================
// SPECIALS (DESIGN 4.3)
// ==================================================================================================

add({
  id: 'haymaker', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 45, cooldown: 7,
  segs: [
    seg(ANT, 0.2, E.io2, { ax1: 0.3, ay1: 0.3, az1: 0.0, pYaw: -0.45, sYaw: -0.2, pDrop: 0.1, sPitch: 0.0 }),
    seg(ANT, 0.26, E.io2, { ax1: 0.42, ay1: 0.9, az1: -0.2, aex1: 0.6, aey1: 0.7, pYaw: -0.75, sYaw: -0.34, pDrop: 0.22, sPitch: -0.14, sRoll: 0.18, awr1: 0.4, ay0: 0.25, az0: 0.34, nPitch: 0.12, fv1: 1 }),
    seg(ACT, 0.14, E.punch, { ax1: 0.1, ay1: 0.1, az1: 1.0, aex1: 0.3, aey1: -0.2, aim1: 1, pYaw: 0.55, sYaw: -0.1, pDrop: 0.26, pZ: 0.2, sPitch: 0.42, sRoll: -0.1, awr1: 1.2, fv1: 1, nPitch: 0.15 }),
    seg(REC, 0.3, E.out2, { ax1: 0.12, ay1: -0.15, az1: 0.7, pYaw: 0.3, sYaw: -0.15, pDrop: 0.25, sPitch: 0.4, pZ: 0.15, fv1: 1 }),
    seg(REC, 0.4, E.io2),
  ],
  hit: { src: 'fist1', dmg: 64, force: 1.35, kb: 6.4, poise: 48, stun: 0.6, height: 'high', aim: ['head', 'chest'], knock: 0.9, special: 'haymaker', radius: 1.2 },
  root: [{ t0: 0.38, t1: 0.62, z: 0.55, ease: E.out2 }],
  cues: [{ t: 0, type: 'servo', arg: 1 }, { t: 0.5, type: 'whoosh', arg: 1.6 }],
});

add({
  id: 'piston', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 50, cooldown: 7,
  segs: [
    seg(ANT, 0.3, E.io2, { ax1: 0.16, ay1: 0.14, az1: 0.05, pYaw: -0.62, sYaw: -0.24, pDrop: 0.2, pZ: -0.07, sPitch: 0.15, fv1: 1, ay0: 0.2, az0: 0.38 }),
    seg(ACT, 0.1, E.punch, { ax1: 0.12, ay1: 0.12, az1: 1.06, aim1: 1, pYaw: 0.45, sYaw: -0.12, pDrop: 0.14, pZ: 0.18, sPitch: 0.3, fv1: 1, awr1: 1.3, nPitch: 0.15 }),
    seg(REC, 0.28, E.out2, { ax1: 0.14, ay1: 0.12, az1: 0.8, pYaw: 0.35, pDrop: 0.12, sPitch: 0.26, pZ: 0.1, fv1: 1 }),
    seg(REC, 0.34, E.io2),
  ],
  hit: { src: 'fist1', dmg: 54, force: 1.45, kb: 9.5, poise: 60, stun: 0.5, height: 'high', aim: ['chest', 'head'], knock: 1.0, special: 'piston', radius: 1.25, slam: true },
  root: [{ t0: 0.28, t1: 0.42, z: 0.35, ease: E.out2 }],
  cues: [{ t: 0.04, type: 'fx', name: 'charge', arg: 1 }, { t: 0.3, type: 'fx', name: 'piston' }, { t: 0.29, type: 'whoosh', arg: 1.5 }],
});

add({
  id: 'jet', kind: 'special', input: 'special', arm: 0, blendIn: 0.05, energy: 40, cooldown: 6,
  segs: [
    seg(ANT, 0.2, E.io2, { pDrop: 0.32, sPitch: 0.3, pYaw: -0.3, sYaw: -0.2, ax0: 0.2, ay0: -0.1, az0: 0.2, ax1: 0.2, ay1: 0.1, az1: 0.15, nPitch: 0.1 }),
    seg(ACT, 0.22, E.punch, { pDrop: 0.2, sPitch: 0.5, pPitch: 0.1, pYaw: -0.08, sYaw: -0.1, ax0: 0.12, ay0: 0.08, az0: 1.02, aim0: 1, awr0: 1.3, ax1: 0.3, ay1: -0.1, az1: 0.05, aex1: 0.9, pZ: 0.12 }),
    seg(REC, 0.2, E.out2, { pDrop: 0.15, sPitch: 0.3, ax0: 0.2, ay0: 0.1, az0: 0.6 }),
    seg(REC, 0.3, E.io2),
  ],
  hit: { src: 'fist0', dmg: 44, force: 1.1, kb: 5.5, poise: 36, stun: 0.4, height: 'high', aim: ['head', 'chest'], knock: 0.6, special: 'jet', radius: 1.15 },
  root: [{ t0: 0.2, t1: 0.44, z: 3.0, ease: E.out3 }],
  cues: [{ t: 0.05, type: 'fx', name: 'charge' }, { t: 0.2, type: 'fx', name: 'thrust' }, { t: 0.2, type: 'whoosh', arg: 1.8 }],
});

add({
  id: 'buzzsaw', kind: 'special', input: 'special', arm: 0, blendIn: 0.05, energy: 50, cooldown: 7,
  segs: [
    seg(ANT, 0.22, E.io2, { pDrop: 0.2, pYaw: -0.4, sYaw: -0.2, ax0: 0.3, ay0: 0.1, az0: 0.3, sPitch: 0.2 }),
    seg(ACT, 0.1, E.punch, { ax0: 0.17, ay0: 0.08, az0: 0.98, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.1, pYaw: -0.1, sYaw: -0.1 }),
    seg(ACT, 0.1, E.lin, { ax0: 0.17, ay0: 0.1, az0: 1.0, aim0: 1, awr0: 1.5, pDrop: 0.16, sPitch: 0.3, pZ: 0.12, pYaw: -0.1, sYaw: -0.1 }),
    seg(ACT, 0.1, E.lin, { ax0: 0.17, ay0: 0.06, az0: 0.98, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.14, pYaw: -0.1, sYaw: -0.1 }),
    seg(ACT, 0.1, E.lin, { ax0: 0.17, ay0: 0.1, az0: 1.0, aim0: 1, awr0: 1.5, pDrop: 0.16, sPitch: 0.3, pZ: 0.16, pYaw: -0.1, sYaw: -0.1 }),
    seg(ACT, 0.1, E.lin, { ax0: 0.17, ay0: 0.08, az0: 0.98, aim0: 1, awr0: 0.2, pDrop: 0.16, sPitch: 0.3, pZ: 0.18, pYaw: -0.1, sYaw: -0.1 }),
    seg(REC, 0.22, E.out2, { ax0: 0.2, ay0: 0.1, az0: 0.6, pDrop: 0.14, sPitch: 0.25 }),
    seg(REC, 0.3, E.io2),
  ],
  hit: { src: 'fist0', dmg: 10, force: 0.4, kb: 1.8, poise: 8, stun: 0.14, height: 'high', aim: ['head', 'chest'], multi: 0.1, dot: 7, special: 'buzzsaw', radius: 1.15 },
  root: [{ t0: 0.2, t1: 0.7, z: 1.1, ease: E.io2 }],
  cues: [{ t: 0.1, type: 'fx', name: 'saw', arg: 1 }, { t: 0.22, type: 'whoosh', arg: 1.0 }],
});

add({
  id: 'tesla', kind: 'special', input: 'special', arm: 1, blendIn: 0.06, energy: 50, cooldown: 7,
  segs: [
    seg(ANT, 0.2, E.io2, { ax0: 0.2, ay0: 0.22, az0: 0.2, ax1: 0.2, ay1: 0.22, az1: 0.2, aex0: 0.6, aex1: 0.6, pDrop: 0.14, sPitch: 0.04, nPitch: 0.15 }),
    seg(ANT, 0.2, E.io2, { ax1: 0.14, ay1: 0.14, az1: 0.05, pYaw: -0.6, sYaw: -0.22, pDrop: 0.18, pZ: -0.05, sPitch: 0.14, fv1: 1, ay0: 0.2, az0: 0.38 }),
    seg(ACT, 0.1, E.punch, { ax1: 0.12, ay1: 0.12, az1: 1.04, aim1: 1, pYaw: 0.42, sYaw: -0.12, pDrop: 0.12, pZ: 0.16, sPitch: 0.28, fv1: 1, awr1: 1.3, nPitch: 0.15 }),
    seg(REC, 0.26, E.out2, { ax1: 0.14, ay1: 0.12, az1: 0.7, pYaw: 0.25, pDrop: 0.1, sPitch: 0.2, fv1: 1 }),
    seg(REC, 0.3, E.io2),
  ],
  hit: { src: 'fist1', dmg: 36, force: 0.95, kb: 3.0, poise: 30, stun: 0.3, height: 'high', aim: ['head', 'chest'], zap: 1.2, headBonus: 1.7, special: 'tesla', radius: 1.2 },
  root: [{ t0: 0.34, t1: 0.5, z: 0.3, ease: E.out2 }],
  cues: [{ t: 0.02, type: 'fx', name: 'charge', arg: 2 }, { t: 0.4, type: 'fx', name: 'arc' }, { t: 0.4, type: 'whoosh', arg: 1.3 }],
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
    seg(ACT, 0.08, E.punch, { pYaw: 0.4, sYaw: -0.1, pDrop: 0.08, pZ: 0.16, sPitch: 0.24, ax1: 0.12, ay1: 0.1, az1: 1.02, aim1: 1, fv1: 1, awr1: 1.3 }),
    seg(REC, 0.1, E.out2, { pYaw: 0.15, sYaw: -0.2, ax1: 0.16, az1: 0.6, fv1: 1 }),
    seg(REC, 0.22, E.io2),
  ],
  hit: { src: 'fist1', dmg: 50, force: 1.1, kb: 4.2, poise: 40, stun: 0.5, height: 'high', aim: ['head', 'chest'], knock: 0.5, radius: 1.25, special: 'counter' },
  root: [{ t0: 0.03, t1: 0.16, z: 0.35, ease: E.out2 }],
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

// loser's pose on the stretcher: lying on the back, arms relaxed (the stretcher scene raises a hand)
add({
  id: 'lying', kind: 'misc', loop: true, freeBody: true, blendIn: 0.0,
  segs: [
    seg(REC, 0.4, E.lin, {
      free: 1, look: 0, pPitch: -1.5708, pY: 0.05, pZ: 0, nPitch: -0.2, pDrop: 0, sPitch: 0, sYaw: 0, pYaw: 0,
      fw0: 1, fw1: 1, fx0: 0.14, fx1: 0.14, fy0: 0.05, fy1: 0.05, fz0: 0.9, fz1: 0.88, fp0: 0.5, fp1: 0.5,
      ax0: 0.3, ay0: -0.95, az0: -0.05, ax1: 0.3, ay1: -0.95, az1: -0.05, aex0: 0.2, aex1: 0.2, hand0: 5, hand1: 5,
    }),
  ],
});

// ---- stretcher gags: lying on the back, one hand pops up (peace / thumbs-up / wave / finger-guns) -------------------------
const LYING: SparsePose = {
  free: 1, look: 0, pPitch: -1.5708, pY: 0.05, pZ: 0, nPitch: -0.2, pDrop: 0, sPitch: 0, sYaw: 0, pYaw: 0,
  fw0: 1, fw1: 1, fx0: 0.14, fx1: 0.14, fy0: 0.05, fy1: 0.05, fz0: 0.9, fz1: 0.88, fp0: 0.5, fp1: 0.5,
  ax0: 0.3, ay0: -0.95, az0: -0.05, ax1: 0.3, ay1: -0.95, az1: -0.05, aex0: 0.2, aex1: 0.2, hand0: 5, hand1: 5,
};
for (const i of [0, 1] as const) {
  const up = (az: number, aex: number, hand: number, extra: SparsePose = {}): SparsePose => ({
    ...LYING, [`ax${i}`]: 0.3, [`ay${i}`]: 0.12, [`az${i}`]: az, [`aex${i}`]: aex, [`aey${i}`]: -0.3, [`hand${i}`]: hand, [`awp${i}`]: -0.2, ...extra,
  });
  const raise = (hand: number): SegDef => seg(REC, 0.45, E.back, up(0.95, 0.35, hand));
  add({ id: `lyingPeace${i}`, kind: 'misc', loop: true, freeBody: true, blendIn: 0.25, segs: [raise(4), seg(REC, 0.6, E.io2, up(0.97, 0.45, 4)), seg(REC, 0.6, E.io2, up(0.95, 0.3, 4))] });
  add({ id: `lyingThumb${i}`, kind: 'misc', loop: true, freeBody: true, blendIn: 0.25, segs: [raise(3), seg(REC, 0.5, E.io2, up(0.97, 0.4, 3)), seg(REC, 0.5, E.io2, up(0.94, 0.3, 3))] });
  add({
    id: `lyingWave${i}`, kind: 'misc', loop: true, freeBody: true, blendIn: 0.25,
    segs: [raise(1), seg(REC, 0.22, E.io2, up(0.9, 0.9, 1, { [`awr${i}`]: 0.5 })), seg(REC, 0.22, E.io2, up(0.9, 0.2, 1, { [`awr${i}`]: -0.5 })), seg(REC, 0.22, E.io2, up(0.9, 0.9, 1, { [`awr${i}`]: 0.5 })), seg(REC, 0.22, E.io2, up(0.9, 0.2, 1, { [`awr${i}`]: -0.5 }))],
  });
  add({
    id: `lyingGuns${i}`, kind: 'misc', loop: true, freeBody: true, blendIn: 0.25,
    segs: [raise(2), seg(REC, 0.55, E.io2, up(0.97, 0.45, 2)), seg(REC, 0.06, E.snap, up(1.0, 0.45, 2, { [`awp${i}`]: -0.7 })), seg(REC, 0.4, E.io2, up(0.97, 0.45, 2)), seg(REC, 0.5, E.io2, up(0.97, 0.45, 2))],
  });
}

export {};
