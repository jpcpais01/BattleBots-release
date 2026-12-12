import { getPart } from './parts';
import type { ArmDims, BotBuild, ChestDims, CoreDims, FistDims, HeadDims, LegDims, MakerId, PartDef, Slot } from './types';
import { MAKER_IDS, SLOTS } from './types';

export interface DerivedStats {
  /** kg, sum of all parts (paired slots counted twice) */
  mass: number;
  /** m, standing height from the dims */
  height: number;
  /** per-part max HP (paired parts per side) */
  maxHP: { head: number; chest: number; core: number; armL: number; armR: number; fistL: number; fistR: number; legL: number; legR: number };
  totalHP: number;
  /** flat damage reduction 0..0.6 */
  armor: number;
  power: number;
  /** walk speed m/s */
  speed: number;
  /** attack speed multiplier */
  attackSpeed: number;
  reach: number;
  stability: number;
  energyMax: number;
  energyRegen: number;
  critChance: number;
  /** dodge i-frame seconds */
  dodge: number;
  dodgeRecovery: number;
  kickPower: number;
  turnSpeed: number;
  reaction: number;
  blockChip: number;
  loadCapacity: number;
  massAboveLegs: number;
  overloaded: boolean;
  setBonuses: Array<{ maker: MakerId; count: number; full: boolean; label: string }>;
  warnings: string[];
}

export interface BuildParts {
  head: PartDef<'head'>;
  chest: PartDef<'chest'>;
  core: PartDef<'core'>;
  arms: PartDef<'arms'>;
  fists: PartDef<'fists'>;
  legs: PartDef<'legs'>;
}

export function resolveBuild(build: BotBuild): BuildParts {
  return {
    head: getPart<'head'>(build.head),
    chest: getPart<'chest'>(build.chest),
    core: getPart<'core'>(build.core),
    arms: getPart<'arms'>(build.arms),
    fists: getPart<'fists'>(build.fists),
    legs: getPart<'legs'>(build.legs),
  };
}

/** Standing height (m): feet sole to top of head. */
export function buildHeight(p: BuildParts): number {
  const l = p.legs.dims as LegDims, c = p.core.dims as CoreDims, ch = p.chest.dims as ChestDims, h = p.head.dims as HeadDims;
  return l.thigh + l.shin + l.footH + c.hipDrop + c.height + ch.height + h.neck + h.height;
}

/** Single source of truth for all derived fight stats (garage UI + combat). */
export function deriveStats(build: BotBuild): DerivedStats {
  const p = resolveBuild(build);
  const warnings: string[] = [];
  const mass = p.head.mass + p.chest.mass + p.core.mass + 2 * (p.arms.mass + p.fists.mass + p.legs.mass);
  const massAboveLegs = mass - 2 * p.legs.mass;
  const loadCapacity = p.legs.stats.loadCapacity;
  const overloaded = massAboveLegs > loadCapacity;
  if (overloaded) warnings.push(`Overloaded: legs carry ${loadCapacity} kg, build above legs is ${Math.round(massAboveLegs)} kg (-25% move speed)`);
  for (const s of SLOTS) {
    const req = getPart(build[s]).requires;
    if (req && getPart(build[req.slot]).maker !== req.maker) warnings.push(`${getPart(build[s]).name} requires a ${req.maker.toUpperCase()} ${req.slot}`);
  }

  // set bonuses: 3+ parts = half bonus, 6/6 = full
  const counts = new Map<MakerId, number>();
  for (const s of SLOTS) counts.set(getPart(build[s]).maker, (counts.get(getPart(build[s]).maker) ?? 0) + 1);
  const setBonuses: DerivedStats['setBonuses'] = [];
  const k = (m: MakerId): number => {
    const c = counts.get(m) ?? 0;
    if (c >= 6) return 1;
    if (c >= 3) return 0.5;
    return 0;
  };
  for (const m of MAKER_IDS) {
    const c = counts.get(m) ?? 0;
    if (c >= 3 && m !== 'scrapyard') setBonuses.push({ maker: m, count: c, full: c >= 6, label: m });
  }

  let armor = p.chest.armor * 0.45 + p.head.armor * 0.1 + p.core.armor * 0.15 + p.arms.armor * 0.1 + p.legs.armor * 0.2;
  armor *= 1 + 0.1 * k('kodiak');
  armor = Math.min(0.6, armor);
  const massDrag = Math.max(0, (mass - 450) / 1800);
  let speed = p.legs.stats.moveSpeed * (1 - massDrag) * (1 + 0.08 * k('zephyr'));
  if (overloaded) speed *= 0.75;
  const stability = (p.core.stats.stability + mass * 0.03) * (1 + 0.15 * k('kodiak'));
  const armDims = p.arms.dims as ArmDims, fistDims = p.fists.dims as FistDims;
  const maxHP = {
    head: p.head.hp, chest: p.chest.hp, core: p.core.hp,
    armL: p.arms.hp, armR: p.arms.hp, fistL: p.fists.hp, fistR: p.fists.hp, legL: p.legs.hp, legR: p.legs.hp,
  };
  const totalHP = p.head.hp + p.chest.hp + p.core.hp + 2 * (p.arms.hp + p.fists.hp + p.legs.hp);
  return {
    mass,
    height: buildHeight(p),
    maxHP,
    totalHP,
    armor,
    // heavier fists hit harder (and, below, slower); heavier legs kick harder
    power: p.fists.stats.power * (1 + (mass - 400) / 1500) * (0.9 + 0.006 * p.fists.mass),
    speed,
    attackSpeed: p.arms.stats.punchSpeed * (1 - massDrag * 0.4) * (1.03 - 0.0045 * p.fists.mass),
    reach: p.arms.stats.reach * (armDims.upper + armDims.fore + fistDims.palmLen) ,
    stability,
    energyMax: p.chest.stats.energyCap,
    energyRegen: p.core.stats.energyRegen * (1 + 0.2 * k('volta')),
    critChance: Math.min(0.5, p.head.stats.accuracy / 100 + 0.1 * k('talon')),
    dodge: p.legs.stats.dodge,
    dodgeRecovery: 1 - 0.15 * k('zephyr'),
    kickPower: p.legs.stats.kickPower * (0.82 + 0.004 * p.legs.mass),
    turnSpeed: p.core.stats.turnSpeed,
    reaction: p.head.stats.reaction,
    blockChip: 1 - 0.3 * k('aegis'),
    loadCapacity,
    massAboveLegs,
    overloaded,
    setBonuses,
    warnings,
  };
}

export type { Slot };
