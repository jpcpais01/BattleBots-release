export type Slot = 'head' | 'chest' | 'core' | 'arms' | 'fists' | 'legs';
export const SLOTS: readonly Slot[] = ['head', 'chest', 'core', 'arms', 'fists', 'legs'];
export type Side = 'L' | 'R' | 'C';

export type MakerId = 'kodiak' | 'zephyr' | 'talon' | 'volta' | 'aegis' | 'scrapyard';
export const MAKER_IDS: readonly MakerId[] = ['kodiak', 'zephyr', 'talon', 'volta', 'aegis', 'scrapyard'];

/** Colors are sRGB hex. Emissive colors are scaled to HDR by the shader (bloom picks them up). */
export interface Livery {
  primary: number;
  secondary: number;
  /** bare metal tint (edge wear, exposed mechanics) */
  metal: number;
  /** dark frame / rubber */
  dark: number;
  emissive: number;
  emissive2: number;
  glass: number;
  /** paint roughness / metalness */
  paintRough: number;
  paintMetal: number;
  secRough: number;
  secMetal: number;
  /** 0..1 how rusty/dirty the livery is (scrapyard) */
  rust: number;
  /** emissive HDR multiplier */
  glow: number;
  /** procedural detail frequency multiplier (1 = bot scale; <1 = coarser, for architecture) */
  detailScale?: number;
  /** scale of the global fresnel rim glow (1 = bots; the arena architecture uses a trace so the venue stays dark) */
  rim?: number;
  /** colour blocking: fraction (0..1) of paint panels swapped to `blockColor` (default: the secondary) */
  block?: number;
  blockColor?: number;
}

export interface Manufacturer {
  id: MakerId;
  name: string;
  fullName: string;
  tagline: string;
  focus: string;
  designLanguage: string;
  livery: Livery;
  /** UI accent (hex) */
  accent: number;
  setBonus: { label: string; desc: string };
}

// ----- per-slot dimensions (metres). Everything in the rig is derived from these ----------

export interface HeadDims {
  /** skull height above the neck pivot */
  height: number;
  width: number;
  depth: number;
  /** neck length between chest top and skull base */
  neck: number;
}

export interface ChestDims {
  width: number;
  height: number;
  depth: number;
  /** half-distance between the shoulder joints (x) and their height above the chest bottom */
  shoulderX: number;
  shoulderY: number;
  /** neck pivot height above chest bottom (usually = height) */
  neckY: number;
}

export interface CoreDims {
  /** pelvis joint -> spine joint (waist length) */
  height: number;
  pelvisW: number;
  pelvisH: number;
  pelvisD: number;
  /** half-distance between hip joints and how far below the pelvis joint they sit */
  hipX: number;
  hipDrop: number;
}

export interface ArmDims {
  upper: number;
  fore: number;
  /** nominal radius of the upper arm / forearm */
  rU: number;
  rF: number;
}

export interface FistDims {
  palmLen: number;
  palmW: number;
  palmT: number;
  /** base finger length (segment 0 + 1); thumb is shorter */
  finger: number;
  fingerR: number;
}

export interface LegDims {
  thigh: number;
  shin: number;
  /** ankle height above the sole */
  footH: number;
  footLen: number;
  footW: number;
  rT: number;
  rS: number;
}

export interface DimsBySlot {
  head: HeadDims;
  chest: ChestDims;
  core: CoreDims;
  arms: ArmDims;
  fists: FistDims;
  legs: LegDims;
}

export interface PartStatsBySlot {
  head: { accuracy: number; reaction: number };
  chest: { energyCap: number };
  core: { stability: number; energyRegen: number; turnSpeed: number };
  arms: { punchSpeed: number; reach: number };
  fists: { power: number; special: string };
  legs: { moveSpeed: number; dodge: number; loadCapacity: number; kickPower: number; special: string };
}

export interface PartDef<S extends Slot = Slot> {
  id: string;
  maker: MakerId;
  slot: S;
  name: string;
  tier: 1 | 2 | 3;
  price: number;
  /** kg (per side for paired slots) */
  mass: number;
  /** part hit points (per side for paired slots) */
  hp: number;
  /** flat damage reduction, 0..1 */
  armor: number;
  stats: PartStatsBySlot[S];
  dims: DimsBySlot[S];
  geoSeed: number;
  /** exotic parts need a matching partner part from the same maker */
  requires?: { slot: Slot; maker: MakerId };
  blurb: string;
}

/** A bot build: one part id per slot (paired slots are symmetric). */
export type BotBuild = Record<Slot, string>;
