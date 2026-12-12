/**
 * Move library part 5: the part specials (round 3: every fist and every leg part carries a unique special, see `bots/data/specials.ts`).
 *
 * Fist specials are the authored arcs of part 2 (wind-up, peak, swing, contact, follow-through) re-tuned and re-cued as `sp_*` moves, with their
 * mirrored `~` versions for a bot that lost an arm. Leg specials are new: a stomp, a flying knee, a spinning blade kick, a low sweep, a shoulder
 * charge and a flame kick. Everything is multi-key monotone-cubic arcs (`E.spline`), nothing turns faster than 40 deg per 60 Hz step
 * (`tools/motionprobe.mjs --raw 1`). FX cues are named `sp:<id>:<stage>` and routed by `combat/specials.ts` (gameplay) and `fx/specialFx.ts` (visuals);
 * continuous effects (charge glow, flames, saw discs) poll the runner, the cues only mark moments (start, fire, land).
 */
import { SPECIALS, type SpecialId } from '../bots/data/specials';
import { E } from './curves';
import { MOVES, registerMove } from './moveLib';
import { mirrorMove } from './moveLib4';
import type { CueDef, HitDef, MoveDef, Phase, SegDef } from './moves';
import type { SparsePose } from './pose';

const sp = (ph: Phase, dur: number, pose: SparsePose = {}): SegDef => ({ ph, dur, ease: E.spline, pose });
const ANT: Phase = 0, ACT: Phase = 1, REC: Phase = 2;

/** a fist special: the authored arc of an existing move with new gameplay numbers and FX cues, plus the mirrored version */
function fistSpecial(base: string, id: string, hit: Partial<HitDef>, cues: CueDef[], extra: Partial<MoveDef> = {}): void {
  const b = MOVES[base]?.def;
  if (!b) throw new Error(`moveLibSpecials: missing base move ${base}`);
  const spec = SPECIALS[id.slice(3) as SpecialId];
  const def: MoveDef = { ...b, energy: spec.energy, cooldown: spec.cooldown, ...extra, id, hit: { ...b.hit!, ...hit }, cues: [{ t: 0.001, type: 'fx', name: `sp:${id.slice(3)}:start` }, ...cues] };
  registerMove(def);
  registerMove(mirrorMove(def));
}

// ---- fists ----------------------------------------------------------------------------------------------------------------------------------

// Piston Punch (KODIAK): twist the body back and down, drive the hips through; the hydraulic ram fires out of the fist on contact.
fistSpecial('piston', 'sp_piston',
  { dmg: 58, force: 1.5, kb: 12.5, poise: 85, stun: 0.55, knock: 1.0, radius: 1.6, slam: true, special: 'piston' },
  [{ t: 0.04, type: 'fx', name: 'sp:piston:charge' }, { t: 0.14, type: 'servo', arg: 1 }, { t: 0.4, type: 'whoosh', arg: 1.6 }, { t: 0.43, type: 'fx', name: 'sp:piston:fire' }]);

// Jet Fist (ZEPHYR): crouch, the wrist thrusters ignite, the bot skims three metres forward with the legs trailing and punches at the end.
fistSpecial('jet', 'sp_jet',
  { dmg: 46, force: 1.15, kb: 7.5, poise: 40, stun: 0.42, knock: 0.7, special: 'jet' },
  [{ t: 0.05, type: 'fx', name: 'sp:jet:charge' }, { t: 0.26, type: 'whoosh', arg: 1.9 }, { t: 0.26, type: 'fx', name: 'sp:jet:fire' }]);

// Buzzsaw Knuckles (TALON): a stuttering drive of the spinning blades into the target; every tick chews, the part keeps bleeding.
fistSpecial('buzzsaw', 'sp_saw',
  { dmg: 11, force: 0.45, kb: 1.6, dot: 9, special: 'saw' },
  [{ t: 0.1, type: 'fx', name: 'sp:saw:charge' }, { t: 0.26, type: 'whoosh', arg: 1.0 }, { t: 0.27, type: 'fx', name: 'sp:saw:fire' }]);

// Tesla Punch (VOLTA): both fists charge at the chest, the rear arm is hauled back and fires the arc.
fistSpecial('tesla', 'sp_tesla',
  { dmg: 38, force: 1.0, kb: 3.4, zap: 1.3, headBonus: 1.8, special: 'tesla' },
  [{ t: 0.02, type: 'fx', name: 'sp:tesla:charge' }, { t: 0.5, type: 'whoosh', arg: 1.3 }, { t: 0.51, type: 'fx', name: 'sp:tesla:fire' }]);

// Wrecking Haymaker (SCRAPYARD): gather, haul the fist up over the shoulder with the chain paying out, bring the wrecking ball over the top.
fistSpecial('haymaker', 'sp_wreck',
  { dmg: 70, force: 1.4, kb: 8.5, poise: 62, stun: 0.65, knock: 0.95, radius: 1.8, special: 'wreck' },
  [{ t: 0.1, type: 'fx', name: 'sp:wreck:charge' }, { t: 0.32, type: 'servo', arg: 1 }, { t: 0.46, type: 'whoosh', arg: 1.8 }, { t: 0.5, type: 'fx', name: 'sp:wreck:fire' }]);

// ---- legs -----------------------------------------------------------------------------------------------------------------------------------

const legCues = (id: string, fire: number, ...extra: CueDef[]): CueDef[] => [
  { t: 0.001, type: 'fx', name: `sp:${id}:start` },
  { t: 0.02, type: 'servo', arg: 1 },
  ...extra,
  { t: fire, type: 'fx', name: `sp:${id}:fire` },
];

/** raised arms / guard shapes reused by the leg specials */
const GUARD_UP: SparsePose = { ax0: 0.2, ay0: 0.3, az0: 0.3, aex0: 0.5, ax1: 0.18, ay1: 0.3, az1: 0.26, aex1: 0.5 };

// Earthquake Stomp (KODIAK): the lead knee hauls up, the body leans back on the planted leg, the piledriver foot slams the floor and the whole frame
// drops with it. The shockwave is gameplay (specials.ts, cue `sp:quake:fire`).
registerMove({
  id: 'sp_quake', kind: 'special', leg: 0, blendIn: 0.06, energy: 55, moveMul: 0.1,
  segs: [
    sp(ANT, 0.22, { fw0: 1, fx0: 0.18, fy0: 0.5, fz0: 0.26, fp0: 0.3, fk0: 0.3, pDrop: 0.1, sPitch: 0.0, pYaw: -0.12, ay0: 0.32, az0: 0.3, ax0: 0.22, ay1: 0.3, az1: 0.28, nPitch: 0.06, fv1: 1 }),
    sp(ANT, 0.2, { fw0: 1, fx0: 0.16, fy0: 0.78, fz0: 0.3, fp0: 0.45, fk0: 0.3, pDrop: 0.03, sPitch: -0.12, pYaw: -0.08, ax0: 0.3, ay0: 0.62, az0: 0.14, ay1: 0.62, az1: 0.12, ax1: 0.26, aex0: 0.7, aex1: 0.7, nPitch: -0.04, fv1: 1 }),
    sp(ACT, 0.1, { fw0: 1, fx0: 0.14, fy0: 0.18, fz0: 0.46, fp0: 0.05, fk0: 0.25, pDrop: 0.2, sPitch: 0.2, pYaw: -0.1, ax0: 0.5, ay0: 0.1, az0: 0.3, ax1: 0.46, ay1: 0.08, az1: 0.26, aex0: 0.9, aex1: 0.9, nPitch: 0.14, fv1: 1 }),
    sp(ACT, 0.07, { fw0: 1, fx0: 0.13, fy0: -0.01, fz0: 0.52, fp0: -0.02, fk0: 0.25, pDrop: 0.34, sPitch: 0.36, pYaw: -0.1, ax0: 0.56, ay0: -0.06, az0: 0.26, ax1: 0.52, ay1: -0.08, az1: 0.22, aex0: 0.9, aex1: 0.9, nPitch: 0.2, pZ: 0.06, fv1: 1 }),
    sp(REC, 0.14, { fw0: 1, fx0: 0.14, fy0: 0.0, fz0: 0.5, fp0: 0, fk0: 0.25, pDrop: 0.36, sPitch: 0.3, ax0: 0.5, ay0: 0.0, az0: 0.3, ax1: 0.46, ay1: 0.0, az1: 0.26, aex0: 0.9, aex1: 0.9, nPitch: 0.16, fv1: 1 }),
    sp(REC, 0.3, { pDrop: 0.16, sPitch: 0.2 }),
    sp(REC, 0.26),
  ],
  root: [{ t0: 0.2, t1: 0.5, z: 0.1, ease: E.io2 }],
  cues: legCues('quake', 0.585, { t: 0.46, type: 'whoosh', arg: 1.2 }, { t: 0.585, type: 'stomp', arg: 2 }),
});

// Rocket Knee (ZEPHYR): a coil, the knee booster ignites and the whole bot leaves the floor; the rear knee leads into the head, the lead leg trails.
// The strike source is moved onto the knee for the move (specials.ts swaps the foot socket onto the shin joint).
const KNEE_AIR = (k: number): SparsePose => ({
  free: 1, pY: 1.0 + 0.2 * k, fw0: 1, fw1: 1,
  fx0: 0.2, fy0: 0.1 + 0.2 * k, fz0: -0.2 - 0.25 * k, fp0: 0.5 * k, fk0: 0.1,
  fx1: 0.14, fy1: 0.25 + 0.4 * k, fz1: 0.2 + 0.5 * k, fp1: 0.5 * k, fk1: 0.06,
});
registerMove({
  id: 'sp_knee', kind: 'special', leg: 1, blendIn: 0.05, energy: 45, lunge: 2.7, moveMul: 0, noTurn: false,
  segs: [
    sp(ANT, 0.14, { pDrop: 0.2, sPitch: 0.16, pYaw: -0.2, ...GUARD_UP, nPitch: 0.04, fv1: 1 }),
    sp(ANT, 0.14, { pDrop: 0.34, sPitch: 0.26, pYaw: -0.3, ...GUARD_UP, nPitch: 0.1, hl0: 0.2, hl1: 0.5, fv1: 1 }),
    sp(ACT, 0.1, { ...KNEE_AIR(0.45), pPitch: 0.05, sPitch: 0.3, pYaw: -0.12, ax0: 0.12, ay0: 0.26, az0: 0.34, ax1: 0.12, ay1: 0.24, az1: 0.34, aex0: 0.6, aex1: 0.6, nPitch: 0.12 }),
    sp(ACT, 0.12, { ...KNEE_AIR(1), pY: 1.24, pPitch: 0.16, sPitch: 0.26, pYaw: -0.05, ax0: 0.12, ay0: 0.28, az0: 0.36, ax1: 0.12, ay1: 0.26, az1: 0.36, aex0: 0.6, aex1: 0.6, nPitch: 0.14 }),
    sp(ACT, 0.07, { ...KNEE_AIR(1), pY: 1.24, pPitch: 0.2, sPitch: 0.24, pYaw: 0.0, ax0: 0.12, ay0: 0.28, az0: 0.36, ax1: 0.12, ay1: 0.26, az1: 0.36, aex0: 0.6, aex1: 0.6, nPitch: 0.14 }),
    sp(REC, 0.16, { ...KNEE_AIR(0.4), pY: 1.06, pPitch: 0.1, sPitch: 0.2, pYaw: -0.1, ax0: 0.2, ay0: 0.2, az0: 0.34, ax1: 0.18, ay1: 0.2, az1: 0.3 }),
    sp(REC, 0.16, { free: 1, pY: 0.9, pDrop: 0.3, fw0: 1, fw1: 1, fx0: 0.2, fy0: 0.0, fz0: 0.16, fx1: 0.2, fy1: 0.0, fz1: -0.1, sPitch: 0.2, ...GUARD_UP }),
    sp(REC, 0.3),
  ],
  hit: { src: 'foot1', dmg: 50, force: 1.2, kb: 7.5, poise: 52, stun: 0.5, height: 'high', aim: ['head', 'chest'], knock: 0.65, radius: 2.4, special: 'knee' },
  root: [{ t0: 0.2, t1: 0.52, z: 2.7, ease: E.sinIO }],
  cues: legCues('knee', 0.28, { t: 0.2, type: 'fx', name: 'sp:knee:boost' }, { t: 0.25, type: 'whoosh', arg: 1.9 }, { t: 0.62, type: 'stomp', arg: 1 }),
});

// Blade Kick (TALON): the body winds away, spins on the planted foot and the heel blade comes round in a rising arc.
registerMove({
  id: 'sp_blade', kind: 'special', leg: 1, blendIn: 0.05, energy: 40, moveMul: 0.1,
  segs: [
    sp(ANT, 0.16, { fw1: 1, fx1: 0.26, fy1: 0.4, fz1: 0.05, fp1: 0.2, pDrop: 0.14, pYaw: -0.7, sYaw: -0.28, sRoll: 0.1, fv0: 1, ax0: 0.3, ay0: 0.22, az0: 0.3, ax1: 0.3, ay1: 0.14, az1: 0.24, pX: 0.06 }),
    sp(ANT, 0.14, { fw1: 1, fx1: 0.3, fy1: 0.5, fz1: -0.15, fp1: 0.25, pDrop: 0.18, pYaw: -1.25, sYaw: -0.36, sRoll: 0.16, fv0: 1, ax0: 0.44, ay0: 0.26, az0: 0.2, ax1: 0.44, ay1: 0.14, az1: 0.16, pX: 0.1, nYaw: 0.3 }),
    sp(ACT, 0.1, { fw1: 1, fx1: 0.2, fy1: 0.7, fz1: 0.55, faim1: 0.7, fp1: 0.05, pDrop: 0.14, pYaw: -0.1, sYaw: -0.14, sRoll: -0.12, fv0: 1, ax0: 0.5, ay0: 0.3, az0: 0.3, ax1: 0.55, ay1: 0.2, az1: 0.2, pX: 0.12 }),
    sp(ACT, 0.09, { fw1: 1, fx1: 0.1, fy1: 0.74, fz1: 0.86, faim1: 1, fp1: 0.1, pDrop: 0.1, pYaw: 0.9, sYaw: -0.08, sRoll: -0.22, fv0: 1, ax0: 0.5, ay0: 0.3, az0: 0.3, ax1: 0.55, ay1: 0.2, az1: 0.2, pX: 0.12 }),
    sp(ACT, 0.05, { fw1: 1, fx1: 0.08, fy1: 0.74, fz1: 0.9, faim1: 1, fp1: 0.1, pDrop: 0.1, pYaw: 1.05, sYaw: -0.06, sRoll: -0.24, fv0: 1, ax0: 0.5, ay0: 0.3, az0: 0.3, ax1: 0.55, ay1: 0.2, az1: 0.2, pX: 0.12 }),
    sp(REC, 0.22, { fw1: 1, fx1: 0.2, fy1: 0.3, fz1: 0.3, fp1: 0.2, pYaw: 0.5, sYaw: -0.16, pDrop: 0.12, fv0: 1 }),
    sp(REC, 0.3, { pYaw: 0.0 }),
  ],
  hit: { src: 'foot1', dmg: 46, force: 1.15, kb: 4.2, poise: 44, stun: 0.42, height: 'mid', aim: ['head', 'chest'], knock: 0.4, radius: 1.8, dot: 11, special: 'blade' },
  root: [{ t0: 0.2, t1: 0.5, z: 0.5, ease: E.out2 }],
  cues: legCues('blade', 0.4, { t: 0.14, type: 'fx', name: 'sp:blade:charge' }, { t: 0.32, type: 'whoosh', arg: 1.7 }),
});

// Arc Sweep (VOLTA): drop into a crouch, spin on a support hand and sweep the electrified lead leg low across the target's feet.
registerMove({
  id: 'sp_sweep', kind: 'special', leg: 0, blendIn: 0.05, energy: 45, moveMul: 0.1,
  segs: [
    sp(ANT, 0.14, { pDrop: 0.2, pYaw: -0.4, sYaw: -0.2, sPitch: 0.2, ax0: 0.3, ay0: 0.1, az0: 0.34, ax1: 0.2, ay1: 0.05, az1: 0.3, fv1: 1 }),
    sp(ANT, 0.14, { fw0: 1, fx0: 0.4, fy0: 0.05, fz0: 0.08, fp0: 0.05, pDrop: 0.46, pYaw: -0.75, sYaw: -0.3, sPitch: 0.34, ax0: 0.4, ay0: -0.3, az0: 0.3, ax1: 0.36, ay1: -0.56, az1: 0.26, aex1: 0.5, fv1: 1, nPitch: 0.12 }),
    sp(ACT, 0.11, { fw0: 1, fx0: 0.5, fy0: 0.03, fz0: 0.7, faim0: 0.8, fp0: 0.0, pDrop: 0.5, pYaw: -0.1, sYaw: -0.2, sPitch: 0.36, ax0: 0.46, ay0: -0.4, az0: 0.3, ax1: 0.4, ay1: -0.6, az1: 0.3, aex1: 0.5, fv1: 1, nPitch: 0.14 }),
    sp(ACT, 0.11, { fw0: 1, fx0: 0.16, fy0: 0.03, fz0: 0.86, faim0: 1, fp0: 0.0, pDrop: 0.5, pYaw: 0.75, sYaw: -0.12, sPitch: 0.34, ax0: 0.46, ay0: -0.4, az0: 0.3, ax1: 0.4, ay1: -0.6, az1: 0.3, aex1: 0.5, fv1: 1, nPitch: 0.14 }),
    sp(ACT, 0.05, { fw0: 1, fx0: 0.0, fy0: 0.03, fz0: 0.86, faim0: 1, fp0: 0.0, pDrop: 0.48, pYaw: 0.9, sYaw: -0.1, sPitch: 0.34, ax0: 0.46, ay0: -0.4, az0: 0.3, ax1: 0.4, ay1: -0.6, az1: 0.3, aex1: 0.5, fv1: 1, nPitch: 0.14 }),
    sp(REC, 0.24, { fw0: 1, fx0: 0.2, fy0: 0.04, fz0: 0.3, pDrop: 0.3, pYaw: 0.4, sYaw: -0.16, sPitch: 0.26, fv1: 1 }),
    sp(REC, 0.3, { pDrop: 0.12 }),
  ],
  hit: { src: 'foot0', dmg: 32, force: 1.0, kb: 3.4, poise: 70, stun: 0.4, height: 'low', aim: ['legs'], knock: 1.0, radius: 1.9, special: 'sweep' },
  root: [{ t0: 0.2, t1: 0.46, z: 0.55, ease: E.out2 }],
  cues: legCues('sweep', 0.4, { t: 0.14, type: 'fx', name: 'sp:sweep:charge' }, { t: 0.3, type: 'whoosh', arg: 1.4 }),
});

// Ram Charge (AEGIS): hunch behind the crossed forearms, then the leg pistons drive a full-body shoulder charge; the legs churn in strides.
const RAM_A: SparsePose = { fw0: 1, fw1: 1, fx0: 0.14, fy0: 0.14, fz0: 0.5, fp0: 0.2, fx1: 0.14, fy1: 0.0, fz1: -0.5, fp1: 0.5, fk0: 0.2, fk1: 0.2 };
const RAM_B: SparsePose = { fw0: 1, fw1: 1, fx0: 0.14, fy0: 0.0, fz0: -0.45, fp0: 0.5, fx1: 0.14, fy1: 0.16, fz1: 0.5, fp1: 0.2, fk0: 0.2, fk1: 0.2 };
const RAM_BODY: SparsePose = { pDrop: 0.36, sPitch: 0.62, cPitch: 0.1, pYaw: -0.5, sYaw: -0.3, nPitch: 0.3, ax0: 0.1, ay0: 0.12, az0: 0.34, aex0: 0.8, aey0: 0.1, ax1: 0.1, ay1: 0.1, az1: 0.3, aex1: 0.8, aey1: 0.1 };
registerMove({
  id: 'sp_ram', kind: 'special', leg: 0, blendIn: 0.06, energy: 50, lunge: 3.4, moveMul: 0,
  segs: [
    sp(ANT, 0.18, { pDrop: 0.2, sPitch: 0.3, pYaw: -0.35, sYaw: -0.2, ax0: 0.1, ay0: 0.12, az0: 0.36, aex0: 0.8, ax1: 0.1, ay1: 0.1, az1: 0.32, aex1: 0.8, nPitch: 0.16 }),
    sp(ANT, 0.2, { pDrop: 0.42, sPitch: 0.5, pYaw: -0.6, sYaw: -0.34, ax0: 0.1, ay0: 0.12, az0: 0.36, aex0: 0.8, ax1: 0.1, ay1: 0.1, az1: 0.32, aex1: 0.8, nPitch: 0.24, pZ: -0.06, hl0: 0.1, hl1: 0.5 }),
    sp(ACT, 0.1, { ...RAM_A, ...RAM_BODY, pZ: 0.06 }),
    sp(ACT, 0.12, { ...RAM_B, ...RAM_BODY, pZ: 0.12 }),
    sp(ACT, 0.12, { ...RAM_A, ...RAM_BODY, pZ: 0.16 }),
    sp(ACT, 0.12, { ...RAM_B, ...RAM_BODY, pZ: 0.2 }),
    sp(ACT, 0.1, { ...RAM_A, ...RAM_BODY, pZ: 0.22 }),
    sp(REC, 0.2, { fw0: 1, fw1: 1, fx0: 0.18, fy0: 0.0, fz0: 0.2, fx1: 0.18, fy1: 0.0, fz1: -0.2, pDrop: 0.3, sPitch: 0.4, pYaw: -0.3, nPitch: 0.2, ax0: 0.2, ay0: 0.1, az0: 0.34, ax1: 0.2, ay1: 0.1, az1: 0.3 }),
    sp(REC, 0.3),
  ],
  hit: { src: 'shoulder0', dmg: 44, force: 1.3, kb: 9.5, poise: 75, stun: 0.5, height: 'mid', aim: ['chest', 'core'], knock: 0.5, radius: 2.4, special: 'ram' },
  root: [{ t0: 0.34, t1: 0.9, z: 3.4, ease: E.sinIO }],
  cues: legCues('ram', 0.4, { t: 0.2, type: 'fx', name: 'sp:ram:charge' }, { t: 0.34, type: 'whoosh', arg: 1.6 }, { t: 0.5, type: 'stomp', arg: 1.2 }, { t: 0.66, type: 'stomp', arg: 1.2 }, { t: 0.82, type: 'stomp', arg: 1.2 }),
});

// Exhaust Flame Kick (SCRAPYARD): the rear leg chambers, the exhaust ignites and a long flamethrower kick holds the cone on the target.
registerMove({
  id: 'sp_flame', kind: 'special', leg: 1, blendIn: 0.05, energy: 40, moveMul: 0.1,
  segs: [
    sp(ANT, 0.18, { fw1: 1, fx1: 0.22, fy1: 0.38, fz1: 0.18, fp1: 0.3, pX: 0.08, sPitch: 0.0, pDrop: 0.1, pYaw: -0.3, ay0: 0.2, az0: 0.38, ay1: 0.12, az1: 0.2 }),
    sp(ANT, 0.12, { fw1: 1, fx1: 0.16, fy1: 0.5, fz1: 0.3, fp1: 0.2, pX: 0.1, sPitch: -0.06, pDrop: 0.08, pYaw: -0.2, ay0: 0.22, az0: 0.4, ay1: 0.12, az1: 0.2 }),
    sp(ACT, 0.12, { fw1: 1, fx1: 0.12, fy1: 0.56, fz1: 0.9, faim1: 1, fp1: -0.3, pX: 0.1, sPitch: -0.12, pDrop: 0.06, pYaw: -0.04, sYaw: -0.1, ay0: 0.22, az0: 0.4, pZ: 0.06 }),
    sp(ACT, 0.3, { fw1: 1, fx1: 0.12, fy1: 0.58, fz1: 0.96, faim1: 1, fp1: -0.35, pX: 0.1, sPitch: -0.14, pDrop: 0.05, pYaw: -0.02, sYaw: -0.1, ay0: 0.22, az0: 0.4, pZ: 0.1 }),
    sp(REC, 0.2, { fw1: 1, fx1: 0.2, fy1: 0.36, fz1: 0.25, fp1: 0.3, pX: 0.08, pYaw: -0.25 }),
    sp(REC, 0.22, { fw1: 0, pX: 0.03 }),
  ],
  hit: { src: 'foot1', dmg: 34, force: 0.95, kb: 4.4, poise: 34, stun: 0.34, height: 'mid', aim: ['chest', 'core'], knock: 0.3, radius: 1.7, special: 'flame' },
  root: [{ t0: 0.18, t1: 0.5, z: 0.45, ease: E.out2 }, { t0: 0.62, t1: 0.9, z: -0.18, ease: E.io2 }],
  cues: legCues('flame', 0.3, { t: 0.3, type: 'whoosh', arg: 1.2 }, { t: 0.5, type: 'fx', name: 'sp:flame:cone' }),
});
