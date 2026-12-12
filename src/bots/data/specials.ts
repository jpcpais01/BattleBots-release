import type { MakerId, Slot } from './types';

/**
 * Part specials (DESIGN 4.3, owner round 3): every fist part and every leg part carries ONE unique special move, so the parts really matter.
 * This table is the catalog side (names, texts, energy, cooldown, what it does, when the AI wants it); the authored motion lives in
 * `anim/moveLibSpecials.ts` (`move`), the gameplay effects in `combat/specials.ts` and the visuals in `fx/specialFx.ts`.
 */
export type SpecialId =
  | 'piston' | 'jet' | 'saw' | 'tesla' | 'bash' | 'wreck'
  | 'quake' | 'knee' | 'blade' | 'sweep' | 'ram' | 'flame';

/** what the special does to the opponent (UI chips, commentary, AI situational logic) */
export type SpecialEffect = 'knockback' | 'stagger' | 'knockdown' | 'stun' | 'burn' | 'bleed' | 'shockwave' | 'trip' | 'multihit' | 'counter' | 'gapclose' | 'wallslam' | 'chain';

export interface SpecialDef {
  id: SpecialId;
  slot: Extract<Slot, 'fists' | 'legs'>;
  maker: MakerId;
  /** catalog / garage name */
  name: string;
  /** broadcast callout (HUD) */
  callout: string;
  /** one line for the part card */
  desc: string;
  /** move id in the move library (mirrored fist moves exist as `<id>~`) */
  move: string;
  /** energy cost and cooldown (s) */
  energy: number;
  cooldown: number;
  /** centre-to-centre distance window (m) in which the AI throws it */
  range: [number, number];
  effects: SpecialEffect[];
  /** a reaction (not thrown by the plan): Aegis parry */
  reactive?: boolean;
  /** `legs` specials need both legs; `fists` specials can be thrown by either arm */
}

const D = (d: SpecialDef): SpecialDef => d;

export const SPECIALS: Record<SpecialId, SpecialDef> = {
  piston: D({
    id: 'piston', slot: 'fists', maker: 'kodiak', name: 'Piston Punch', callout: 'PISTON PUNCH!', move: 'sp_piston', energy: 50, cooldown: 9.5, range: [0.9, 2.25],
    desc: 'A hydraulic ram fires out of the fist on impact. Huge knockback, breaks the guard and the stance; a bot flung into the ropes takes a wall slam.', effects: ['knockback', 'stagger', 'knockdown'],
  }),
  jet: D({
    id: 'jet', slot: 'fists', maker: 'zephyr', name: 'Jet Fist', callout: 'JET FIST!', move: 'sp_jet', energy: 40, cooldown: 7.5, range: [2.0, 4.4],
    desc: 'Wrist thrusters ignite: the bot rockets three metres forward and punches through the end of the dash, already on its target when it lands.', effects: ['gapclose', 'knockback'],
  }),
  saw: D({
    id: 'saw', slot: 'fists', maker: 'talon', name: 'Buzzsaw Knuckles', callout: 'BUZZSAW!', move: 'sp_saw', energy: 50, cooldown: 9.0, range: [0.9, 2.1],
    desc: 'Spinning knuckle blades chew through plating and guards: a short burst of bites that leaves the part bleeding, then the target tears free. Risky at close range.', effects: ['multihit', 'bleed'],
  }),
  tesla: D({
    id: 'tesla', slot: 'fists', maker: 'volta', name: 'Tesla Punch', callout: 'TESLA PUNCH!', move: 'sp_tesla', energy: 50, cooldown: 9.0, range: [0.9, 2.3],
    desc: 'A lightning arc leaps from the knuckles and jumps across the body, guard or not: stuns for over a second, drains the foe cells into its own, extra damage to the head.', effects: ['stun'],
  }),
  bash: D({
    id: 'bash', slot: 'fists', maker: 'aegis', name: 'Shield Bash', callout: 'SHIELD BASH!', move: 'parry', energy: 30, cooldown: 4, range: [0.8, 1.9],
    desc: 'A perfect-parry stance. A strike that lands on it is turned aside and answered with a shield bash for double damage.', effects: ['counter', 'stagger'], reactive: true,
  }),
  wreck: D({
    id: 'wreck', slot: 'fists', maker: 'scrapyard', name: 'Wrecking Haymaker', callout: 'WRECKING HAYMAKER!', move: 'sp_wreck', energy: 45, cooldown: 10.0, range: [0.9, 2.35],
    desc: 'The chain pays out and a scrap wrecking ball comes over the top. Slow, wild and enormously heavy: it crushes the arms that try to block it.', effects: ['knockdown', 'chain'],
  }),
  quake: D({
    id: 'quake', slot: 'legs', maker: 'kodiak', name: 'Earthquake Stomp', callout: 'EARTHQUAKE!', move: 'sp_quake', energy: 55, cooldown: 15.0, range: [0, 2.7],
    desc: 'A piledriver stomp sends a shockwave through the floor: staggers everything standing nearby.', effects: ['shockwave', 'stagger', 'knockdown'],
  }),
  knee: D({
    id: 'knee', slot: 'legs', maker: 'zephyr', name: 'Rocket Knee', callout: 'ROCKET KNEE!', move: 'sp_knee', energy: 45, cooldown: 9.0, range: [1.7, 4.2],
    desc: 'A knee booster launches the bot into a flying knee to the head: devastating against a bot that steps in.', effects: ['gapclose', 'stun', 'knockback'],
  }),
  blade: D({
    id: 'blade', slot: 'legs', maker: 'talon', name: 'Blade Kick', callout: 'BLADE KICK!', move: 'sp_blade', energy: 40, cooldown: 8.0, range: [0.9, 1.95],
    desc: 'A spinning kick with a razor heel blade: a deep gash that keeps bleeding for seconds.', effects: ['bleed'],
  }),
  sweep: D({
    id: 'sweep', slot: 'legs', maker: 'volta', name: 'Arc Sweep', callout: 'ARC SWEEP!', move: 'sp_sweep', energy: 45, cooldown: 12.0, range: [0.9, 2.1],
    desc: 'A low electrified sweep that goes under a guard, drains energy and takes the legs of a bot that is already off balance.', effects: ['trip', 'knockdown', 'stun'],
  }),
  ram: D({
    id: 'ram', slot: 'legs', maker: 'aegis', name: 'Ram Charge', callout: 'RAM CHARGE!', move: 'sp_ram', energy: 50, cooldown: 11.0, range: [1.9, 4.6],
    desc: 'The leg pistons drive a full-body shoulder charge that carries the target into the barrier.', effects: ['gapclose', 'wallslam', 'knockback'],
  }),
  flame: D({
    id: 'flame', slot: 'legs', maker: 'scrapyard', name: 'Exhaust Flame Kick', callout: 'FLAME KICK!', move: 'sp_flame', energy: 40, cooldown: 9.0, range: [0.8, 2.3],
    desc: 'The leg exhaust ignites into a flamethrower kick that sets the target on fire, even through a guard, and drives it back.', effects: ['burn'],
  }),
};

export const SPECIAL_IDS = Object.keys(SPECIALS) as SpecialId[];

const BY_MAKER_SLOT = new Map<string, SpecialDef>();
for (const s of Object.values(SPECIALS)) BY_MAKER_SLOT.set(`${s.maker}_${s.slot}`, s);

/** the special carried by a fist / leg part (by part id, `kodiak_fists`) */
export function specialOfPart(partId: string): SpecialDef | null {
  return BY_MAKER_SLOT.get(partId) ?? null;
}

/** special by move id (`sp_piston`, `sp_piston~`) */
export function specialOfMove(moveId: string): SpecialDef | null {
  if (moveId === 'parry' || moveId === 'parry~' || moveId === 'parryCounter' || moveId === 'parryCounter~') return SPECIALS.bash;
  if (!moveId.startsWith('sp_')) return null;
  return SPECIALS[moveId.slice(3).replace(/~$/, '') as SpecialId] ?? null;
}
