import { getPart } from '../bots/data/parts';
import type { MakerId, PartDef } from '../bots/data/types';
import type { IconName } from './icons';

/**
 * Player-facing descriptions of the special attacks that fists and legs carry (garage cards, tale of the tape, results).
 * The fist special NAME comes from the part data (`stats.special`); a leg special name is read from `stats.special` too when the
 * gameplay data provides one, otherwise the maker default below is shown. One short line each: what it does, in plain words.
 */
export interface SpecialInfo {
  name: string;
  desc: string;
  icon: IconName;
}

const FIST: Record<string, Omit<SpecialInfo, 'name'>> = {
  Haymaker: { icon: 'swing', desc: 'Huge overhead swing. Slow wind-up, big damage.' },
  'Piston Punch': { icon: 'piston', desc: 'A hydraulic ram fires on impact: huge knockback.' },
  'Jet Fist': { icon: 'jet', desc: 'Wrist thrusters dash you forward into a punch.' },
  Buzzsaw: { icon: 'saw', desc: 'Spinning blades: several hits and bleed damage.' },
  'Tesla Knuckle': { icon: 'bolt', desc: 'Electric arc: stuns, extra damage to the head.' },
  'Bulwark Parry': { icon: 'shield', desc: 'A perfect parry, then a counter for double damage.' },
};

const LEG: Record<MakerId, SpecialInfo> = {
  kodiak: { name: 'Seismic Stomp', icon: 'quake', desc: 'A ground-shaking stomp that rattles nearby bots.' },
  zephyr: { name: 'Rocket Knee', icon: 'rocket', desc: 'A thruster-powered flying knee to the head.' },
  talon: { name: 'Flame Kick', icon: 'flame', desc: 'A burning roundhouse that leaves a damage burn.' },
  volta: { name: 'Arc Sweep', icon: 'bolt', desc: 'An electrified low sweep that drops the target.' },
  aegis: { name: 'Shield Bash', icon: 'shield', desc: 'A braced shove that knocks bots off balance.' },
  scrapyard: { name: 'Pogo Stomp', icon: 'quake', desc: 'A bouncy stomp. Messy, but it works.' },
};

/** the special of a fist or leg part (null for the other slots) */
export function specialOf(p: PartDef): SpecialInfo | null {
  const own = (p.stats as unknown as { special?: string }).special;
  if (p.slot === 'fists') {
    const name = own ?? 'Special';
    const f = FIST[name] ?? { icon: 'special' as IconName, desc: 'A signature move that costs energy.' };
    return { name, ...f };
  }
  if (p.slot === 'legs') {
    const d = LEG[p.maker];
    return own ? { ...d, name: own } : d;
  }
  return null;
}

export const specialOfId = (id: string): SpecialInfo | null => specialOf(getPart(id));

/** one-line "what is this part for", shown on garage cards under the name */
export function partRole(p: PartDef): string {
  const s = p.stats as unknown as Record<string, number>;
  switch (p.slot) {
    case 'head': return `Accuracy ${s.accuracy} · Reaction ${s.reaction} ms`;
    case 'chest': return `Energy ${s.energyCap} · HP ${p.hp} · Armor ${Math.round(p.armor * 100)}%`;
    case 'core': return `Stability ${s.stability} · Regen ${s.energyRegen}/s · Turn ${s.turnSpeed}`;
    case 'arms': return `Punch speed ${s.punchSpeed}x · Reach ${s.reach}x`;
    case 'fists': return `Power ${s.power} · HP ${p.hp}`;
    default: return `Speed ${s.moveSpeed} · Dodge ${Math.round(s.dodge * 100)}% · Load ${s.loadCapacity} kg`;
  }
}
