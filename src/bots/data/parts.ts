import type { BotBuild, DimsBySlot, MakerId, PartDef, PartStatsBySlot, Slot } from './types';
import { SLOTS } from './types';

/** compact constructor to keep the 36-part catalog readable */
function part<S extends Slot>(
  maker: MakerId,
  slot: S,
  name: string,
  tier: 1 | 2 | 3,
  price: number,
  mass: number,
  hp: number,
  armor: number,
  stats: PartStatsBySlot[S],
  dims: DimsBySlot[S],
  blurb: string,
  requires?: PartDef['requires'],
): PartDef<S> {
  return {
    id: `${maker}_${slot}`,
    maker, slot, name, tier, price, mass, hp, armor, stats, dims, requires, blurb,
    geoSeed: (maker.charCodeAt(0) * 131 + slot.charCodeAt(0) * 17 + slot.length * 7) >>> 0,
  };
}

const KODIAK: PartDef[] = [
  part('kodiak', 'head', 'KD-1 Bulwark Helm', 2, 1400, 22, 185, 0.17, { accuracy: 4, reaction: 260 }, { height: 0.34, width: 0.4, depth: 0.38, neck: 0.06 }, 'A slab of helmet with a slit for seeing. Mostly for being punched.'),
  part('kodiak', 'chest', 'KD-2 Goliath Plate', 3, 5200, 255, 690, 0.25, { energyCap: 90 }, { width: 1.0, height: 0.8, depth: 0.64, shoulderX: 0.6, shoulderY: 0.64, neckY: 0.8 }, 'Two tonnes of attitude, mostly steel.'),
  part('kodiak', 'core', 'KD-3 Anvil Gyro', 2, 2100, 105, 330, 0.12, { stability: 85, energyRegen: 5, turnSpeed: 110 }, { height: 0.26, pelvisW: 0.64, pelvisH: 0.28, pelvisD: 0.48, hipX: 0.27, hipDrop: 0.12 }, 'Heavy gyro. Hard to push over, harder to turn.'),
  part('kodiak', 'arms', 'KD-4 Hydra Pistons', 2, 2600, 62, 285, 0.14, { punchSpeed: 0.8, reach: 0.95 }, { upper: 0.46, fore: 0.48, rU: 0.105, rF: 0.12 }, 'Exposed hydraulics. Loud on purpose.'),
  part('kodiak', 'fists', 'KD-5 Piston Fist', 3, 3400, 34, 235, 0.16, { power: 72, special: 'Piston Punch' }, { palmLen: 0.24, palmW: 0.22, palmT: 0.17, finger: 0.17, fingerR: 0.036 }, 'A hydraulic ram that fires on impact.'),
  part('kodiak', 'legs', 'KD-6 Pillar Legs', 2, 3000, 110, 380, 0.18, { moveSpeed: 2.1, dodge: 0.22, loadCapacity: 700, kickPower: 80, special: 'Earthquake Stomp' }, { thigh: 0.5, shin: 0.46, footH: 0.1, footLen: 0.46, footW: 0.26, rT: 0.13, rS: 0.11 }, 'Load-rated for anything you can bolt on.'),
];

const ZEPHYR: PartDef[] = [
  part('zephyr', 'head', 'ZM-1 Vector Crest', 2, 1500, 9, 170, 0.05, { accuracy: 9, reaction: 150 }, { height: 0.3, width: 0.24, depth: 0.32, neck: 0.09 }, 'Swept visor, faster eyes.'),
  part('zephyr', 'chest', 'ZM-2 Slipstream Shell', 2, 2400, 80, 580, 0.13, { energyCap: 100 }, { width: 0.64, height: 0.56, depth: 0.38, shoulderX: 0.38, shoulderY: 0.46, neckY: 0.56 }, 'Carbon shell with swept shoulder fins.'),
  part('zephyr', 'core', 'ZM-3 Gyro Wasp', 2, 1800, 38, 340, 0, { stability: 40, energyRegen: 7, turnSpeed: 220 }, { height: 0.3, pelvisW: 0.34, pelvisH: 0.2, pelvisD: 0.28, hipX: 0.16, hipDrop: 0.08 }, 'Turns on a coin. Falls over on a coin too.'),
  part('zephyr', 'arms', 'ZM-4 Whip Actuators', 2, 2000, 18, 285, 0.06, { punchSpeed: 1.35, reach: 1.1 }, { upper: 0.52, fore: 0.52, rU: 0.05, rF: 0.055 }, 'Long, fast, fragile.'),
  part('zephyr', 'fists', 'ZM-5 Jet Fist', 3, 3200, 10, 230, 0.05, { power: 82, special: 'Jet Fist' }, { palmLen: 0.15, palmW: 0.12, palmT: 0.09, finger: 0.14, fingerR: 0.02 }, 'Wrist thrusters. Go-fast punches.'),
  part('zephyr', 'legs', 'ZM-6 Gazelle Struts', 3, 3000, 40, 395, 0.07, { moveSpeed: 3.4, dodge: 0.38, loadCapacity: 340, kickPower: 60, special: 'Rocket Knee' }, { thigh: 0.64, shin: 0.58, footH: 0.1, footLen: 0.4, footW: 0.13, rT: 0.07, rS: 0.055 }, 'Springy, tall and gone.'),
];

const TALON: PartDef[] = [
  part('talon', 'head', 'TC-1 Reaper Visor', 2, 1700, 12, 135, 0.08, { accuracy: 7, reaction: 175 }, { height: 0.32, width: 0.3, depth: 0.36, neck: 0.07 }, 'One mean red slit.'),
  part('talon', 'chest', 'TC-2 Razorback', 2, 2900, 120, 470, 0.14, { energyCap: 95 }, { width: 0.76, height: 0.62, depth: 0.44, shoulderX: 0.46, shoulderY: 0.52, neckY: 0.62 }, 'Forward-raked blade plates.'),
  part('talon', 'core', 'TC-3 Hunter Frame', 2, 1900, 55, 250, 0.06, { stability: 55, energyRegen: 6, turnSpeed: 190 }, { height: 0.26, pelvisW: 0.44, pelvisH: 0.22, pelvisD: 0.32, hipX: 0.19, hipDrop: 0.09 }, 'Angular belt, always leaning in.'),
  part('talon', 'arms', 'TC-4 Cleaver Arms', 2, 2300, 30, 210, 0.08, { punchSpeed: 1.2, reach: 1 }, { upper: 0.5, fore: 0.5, rU: 0.075, rF: 0.08 }, 'Bladed elbows for close arguments.'),
  part('talon', 'fists', 'TC-5 Buzzsaw Claws', 3, 3600, 18, 170, 0.08, { power: 70, special: 'Buzzsaw Knuckles' }, { palmLen: 0.18, palmW: 0.15, palmT: 0.11, finger: 0.17, fingerR: 0.024 }, 'Spinning knuckle blades.', { slot: 'arms', maker: 'talon' }),
  part('talon', 'legs', 'TC-6 Stalker Legs', 2, 2600, 60, 300, 0.1, { moveSpeed: 2.8, dodge: 0.3, loadCapacity: 430, kickPower: 90, special: 'Blade Kick' }, { thigh: 0.56, shin: 0.54, footH: 0.1, footLen: 0.44, footW: 0.15, rT: 0.09, rS: 0.07 }, 'Spiked heels, hard kicks.'),
];

const VOLTA: PartDef[] = [
  part('volta', 'head', 'VE-1 Halo Dome', 2, 1800, 14, 185, 0.06, { accuracy: 8, reaction: 190 }, { height: 0.36, width: 0.34, depth: 0.34, neck: 0.06 }, 'A glowing sensor orb under a halo ring.'),
  part('volta', 'chest', 'VE-2 Reactor Drum', 3, 3600, 140, 590, 0.1, { energyCap: 140 }, { width: 0.74, height: 0.66, depth: 0.52, shoulderX: 0.46, shoulderY: 0.54, neckY: 0.66 }, 'Transparent energy cells you can watch charge.'),
  part('volta', 'core', 'VE-3 Capacitor Core', 3, 3000, 60, 355, 0.06, { stability: 50, energyRegen: 11, turnSpeed: 170 }, { height: 0.28, pelvisW: 0.44, pelvisH: 0.26, pelvisD: 0.38, hipX: 0.2, hipDrop: 0.1 }, 'Bank of capacitors in a rounded belt.'),
  part('volta', 'arms', 'VE-4 Coil Arms', 2, 2400, 28, 255, 0.06, { punchSpeed: 1.1, reach: 1 }, { upper: 0.46, fore: 0.48, rU: 0.08, rF: 0.085 }, 'Glowing induction coils wrapped around capsule limbs.'),
  part('volta', 'fists', 'VE-5 Tesla Knuckles', 3, 4200, 20, 215, 0.06, { power: 88, special: 'Tesla Punch' }, { palmLen: 0.18, palmW: 0.15, palmT: 0.13, finger: 0.15, fingerR: 0.026 }, 'Arc electrodes on every knuckle.', { slot: 'core', maker: 'volta' }),
  part('volta', 'legs', 'VE-6 Arc Stilts', 2, 2500, 52, 340, 0.07, { moveSpeed: 2.6, dodge: 0.28, loadCapacity: 420, kickPower: 65, special: 'Arc Sweep' }, { thigh: 0.54, shin: 0.54, footH: 0.1, footLen: 0.4, footW: 0.17, rT: 0.085, rS: 0.07 }, 'Capsule legs with energy cells in the shins.'),
];

const AEGIS: PartDef[] = [
  part('aegis', 'head', 'AD-1 Sentinel Helm', 2, 1500, 18, 160, 0.1, { accuracy: 6, reaction: 200 }, { height: 0.32, width: 0.32, depth: 0.34, neck: 0.05 }, 'Layered plates around a flat orange visor.'),
  part('aegis', 'chest', 'AD-2 Bastion Plate', 3, 4600, 190, 525, 0.22, { energyCap: 100 }, { width: 0.84, height: 0.7, depth: 0.52, shoulderX: 0.5, shoulderY: 0.56, neckY: 0.7 }, 'Kite-shield chest plate. Military neat.'),
  part('aegis', 'core', 'AD-4 Keystone Core', 2, 2000, 80, 280, 0.09, { stability: 75, energyRegen: 6, turnSpeed: 140 }, { height: 0.26, pelvisW: 0.52, pelvisH: 0.26, pelvisD: 0.38, hipX: 0.22, hipDrop: 0.1 }, 'Plate skirt, stout and steady.'),
  part('aegis', 'arms', 'AD-3 Vambraces', 2, 2500, 46, 255, 0.13, { punchSpeed: 0.95, reach: 0.98 }, { upper: 0.47, fore: 0.47, rU: 0.09, rF: 0.105 }, 'Layered vambraces with a shield-edge forearm.'),
  part('aegis', 'fists', 'AD-5 Bulwark Gauntlets', 3, 3300, 26, 200, 0.14, { power: 65, special: 'Shield Bash' }, { palmLen: 0.2, palmW: 0.17, palmT: 0.13, finger: 0.15, fingerR: 0.03 }, 'A tiny shield for every knuckle.'),
  part('aegis', 'legs', 'AD-6 Phalanx Legs', 2, 2800, 88, 305, 0.12, { moveSpeed: 2.4, dodge: 0.24, loadCapacity: 560, kickPower: 70, special: 'Ram Charge' }, { thigh: 0.52, shin: 0.5, footH: 0.1, footLen: 0.42, footW: 0.2, rT: 0.105, rS: 0.09 }, 'Plated and planted.'),
];

const SCRAPYARD: PartDef[] = [
  part('scrapyard', 'head', 'SY-1 Bucket Head', 1, 400, 12, 280, 0.03, { accuracy: 8, reaction: 185 }, { height: 0.27, width: 0.28, depth: 0.28, neck: 0.04 }, 'It was a bucket. It saw things.'),
  part('scrapyard', 'chest', 'SY-2 Boiler Torso', 1, 800, 110, 835, 0.13, { energyCap: 90 }, { width: 0.66, height: 0.52, depth: 0.46, shoulderX: 0.4, shoulderY: 0.42, neckY: 0.52 }, 'A boiler with ambitions.'),
  part('scrapyard', 'core', 'SY-3 Junk Gyro', 1, 500, 50, 395, 0.04, { stability: 45, energyRegen: 5, turnSpeed: 160 }, { height: 0.18, pelvisW: 0.38, pelvisH: 0.2, pelvisD: 0.3, hipX: 0.17, hipDrop: 0.08 }, 'Held together by hope and welding.'),
  part('scrapyard', 'arms', 'SY-4 Pipe Arms', 1, 600, 26, 275, 0.06, { punchSpeed: 1.0, reach: 0.95 }, { upper: 0.4, fore: 0.42, rU: 0.065, rF: 0.075 }, 'Plumbing, repurposed.'),
  part('scrapyard', 'fists', 'SY-5 Clamp Fists', 1, 500, 14, 240, 0.04, { power: 86, special: 'Wrecking Haymaker' }, { palmLen: 0.17, palmW: 0.15, palmT: 0.12, finger: 0.14, fingerR: 0.028 }, 'Sheet-metal knuckles. Swings wide.'),
  part('scrapyard', 'legs', 'SY-6 Pogo Legs', 1, 700, 46, 375, 0.06, { moveSpeed: 2.4, dodge: 0.26, loadCapacity: 380, kickPower: 60, special: 'Exhaust Flame Kick' }, { thigh: 0.38, shin: 0.4, footH: 0.1, footLen: 0.34, footW: 0.17, rT: 0.075, rS: 0.065 }, 'Bouncy by accident.'),
];

export const PARTS: PartDef[] = [...KODIAK, ...ZEPHYR, ...TALON, ...VOLTA, ...AEGIS, ...SCRAPYARD];

const BY_ID = new Map<string, PartDef>(PARTS.map((p) => [p.id, p]));

export function getPart<S extends Slot = Slot>(id: string): PartDef<S> {
  const p = BY_ID.get(id);
  if (!p) throw new Error(`Unknown part id "${id}"`);
  return p as PartDef<S>;
}

export function partsOf(maker: MakerId): PartDef[] {
  return PARTS.filter((p) => p.maker === maker);
}

export function partsForSlot(slot: Slot): PartDef[] {
  return PARTS.filter((p) => p.slot === slot);
}

/** A full 6/6 build from one maker. */
export function buildFromMaker(maker: MakerId): BotBuild {
  const b = {} as BotBuild;
  for (const s of SLOTS) b[s] = `${maker}_${s}`;
  return b;
}

/**
 * Parse a build spec: a maker id ("kodiak"), "maker+slot:maker,..." overrides, or JSON
 * `{"head":"kodiak_head","chest":"zephyr","fists":"talon_fists"}` (a bare maker id is expanded).
 */
export function parseBuild(spec: string | null | undefined, fallback: MakerId = 'scrapyard'): BotBuild {
  if (!spec) return buildFromMaker(fallback);
  const s = spec.trim();
  const out = buildFromMaker(fallback);
  const apply = (slot: string, v: string): void => {
    if (!(SLOTS as readonly string[]).includes(slot)) return;
    out[slot as Slot] = BY_ID.has(v) ? v : `${v}_${slot}`;
  };
  if (s.startsWith('{')) {
    try {
      const o = JSON.parse(s) as Record<string, string>;
      for (const k of Object.keys(o)) apply(k, o[k]);
    } catch {
      /* fall through to fallback */
    }
  } else if (s.includes(':')) {
    for (const kv of s.split(',')) {
      const [k, v] = kv.split(':');
      if (k && v) apply(k.trim(), v.trim());
    }
  } else if (BY_ID.has(`${s}_head`)) {
    return buildFromMaker(s as MakerId);
  }
  for (const slot of SLOTS) if (!BY_ID.has(out[slot])) out[slot] = `${fallback}_${slot}`;
  return out;
}
