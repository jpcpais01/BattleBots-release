import type { Livery } from '../../bots/data/types';
import type { GradeConfig } from '../../render/post';

/**
 * Arena theme = a handful of colours + a logo style. Every cup/arena variant (DESIGN §8.1) is just one of
 * these records; geometry, textures and shaders are shared.
 */
export interface ArenaTheme {
  id: string;
  name: string;
  /** padded wall paint, structure steel */
  wall: number;
  steel: number;
  /** LED strips: primary chase colour and secondary */
  led: number;
  led2: number;
  /** painted logo / lines on the floor */
  accent: number;
  /** concrete tint range */
  floorA: number;
  floorB: number;
  /** backdrop gradient */
  backTop: number;
  backHorizon: number;
  fog: number;
  fogDensity: number;
  key: number;
  keyIntensity: number;
  rimA: number;
  rimB: number;
  /** spotlight cones / floor pools */
  spot: number;
  /** screen palette */
  screenA: number;
  screenB: number;
  logo: 'ring' | 'bolt' | 'star';
  /** media-barrier / apron trim glow (distinct from the LED chase colours) */
  trim: number;
  /** colour used for ambient spill (floor reflections, haze, bot rim, light cones); defaults to `led` when a theme's LED colour would flood the venue */
  wash?: number;
  crowdTint: number;
  /** vinyl pad material of the ring wall / apron / barrier: tint blended over the wall colour, roughness offset (gloss < 0 < matte), metalness */
  pad?: { tint: number; mix: number; rough: number; metal: number };
  /** polycarbonate panel look: `haze` = how much frosted / dusty film sits on the glass, `tint` its colour */
  glass?: { haze: number; tint: number };
  /** extra rust/dirt on the structure material */
  rust: number;
  grade: GradeConfig;
}

/**
 * Round 2 grade: neutral-to-cool. Themes no longer tint the frame; they colour accents only (LEDs, screens, barrier, rim lights).
 * The base look is a dark venue with a hard, clean key on the ring (see ArenaScene's light rig), so the grade stays out of the way.
 */
const grade = (over: Partial<GradeConfig> = {}): GradeConfig => ({
  shadowTint: [0.97, 1.0, 1.05], highTint: [1.01, 1.0, 0.985], saturation: 1.06, contrast: 1.1, exposure: 1.0, lift: 0.3, grain: 0.22, ...over,
});

export const THEMES: Record<string, ArenaTheme> = {
  /** Detroit: charcoal steel, amber LED accents */
  rustbelt: {
    id: 'rustbelt', name: 'Rust Belt Open',
    trim: 0xffc21a,
    wall: 0x262930, steel: 0x2a2e35, led: 0xffb460, led2: 0xffe3bd, accent: 0xff9a2e,
    floorA: 0x2a2c31, floorB: 0x383b42, backTop: 0x04050a, backHorizon: 0x0d1118, fog: 0x070a10, fogDensity: 0.011,
    key: 0xf4f6ff, keyIntensity: 1, rimA: 0x78b6ff, rimB: 0xffa04a, spot: 0xeef3ff,
    screenA: 0xffb04a, screenB: 0xdfe8f5, logo: 'bolt', crowdTint: 0x14161a, rust: 0.05,
    grade: grade({ bloom: 1.08, vignette: 1.2, contrast: 1.13 }),
  },
  /** Tokyo: magenta / cyan neon on glossy black: hot saturation, deep purple air, a dimmer key so the neon rules */
  neon: {
    id: 'neon', name: 'Neon Circuit',
    trim: 0xb04dff,
    wall: 0x15182a, steel: 0x14151f, led: 0xff2d9a, led2: 0x20e6ff, accent: 0x20e6ff,
    floorA: 0x101118, floorB: 0x1b1d2a, backTop: 0x03030a, backHorizon: 0x1d0a33, fog: 0x0a0516, fogDensity: 0.013,
    key: 0xe9e6ff, keyIntensity: 0.88, rimA: 0xff2d9a, rimB: 0x20e6ff, spot: 0xe0dcff,
    screenA: 0xff2d9a, screenB: 0x20e6ff, logo: 'ring', crowdTint: 0x1b1030, rust: 0.0,
    grade: grade({ shadowTint: [0.99, 0.92, 1.14], highTint: [1.03, 0.98, 1.02], saturation: 1.22, contrast: 1.17, bloom: 1.3, vignette: 1.3 }),
  },
  /** Dubai: warm gold light through dusty air, sand-stone floor, bronze steel, a thick sand haze that lifts the blacks to warm brown */
  sandstorm: {
    id: 'sandstorm', name: 'Sandstorm Grand Prix',
    trim: 0x2fd0c4,
    wall: 0x5d4a33, steel: 0x4b3b29, led: 0xffc24a, led2: 0xfff1d6, accent: 0xffc24a,
    floorA: 0x3d3328, floorB: 0x5a4b38, backTop: 0x2a1608, backHorizon: 0x7a4818, fog: 0x4d3620, fogDensity: 0.018,
    key: 0xffe2b0, keyIntensity: 1.06, rimA: 0xffa23a, rimB: 0x4fb4c9, spot: 0xffe2b4,
    screenA: 0xffc24a, screenB: 0xfff1d6, logo: 'star', crowdTint: 0x4a3520, rust: 0.0,
    pad: { tint: 0xb48a52, mix: 0.55, rough: 0.32, metal: 0.0 }, glass: { haze: 0.6, tint: 0xffd9a0 },
    grade: grade({ shadowTint: [1.16, 0.98, 0.76], highTint: [1.1, 1.0, 0.82], saturation: 1.12, contrast: 1.1, bloom: 1.14, vignette: 1.25, lift: 1.1 }),
  },
  /** Reykjavik: cold steel-blue light, frosty haze, deep blue shadows */
  ice: {
    id: 'ice', name: 'Glacier Crown',
    trim: 0xcfeeff,
    wall: 0x233044, steel: 0x1a2330, led: 0x6fd6ff, led2: 0xeaf6ff, accent: 0x7fe0ff,
    floorA: 0x0d141c, floorB: 0x182330, backTop: 0x030610, backHorizon: 0x0f2a40, fog: 0x08121c, fogDensity: 0.016,
    key: 0xe3f0ff, keyIntensity: 0.92, rimA: 0x6fd6ff, rimB: 0xb47cff, spot: 0xdcecff,
    screenA: 0x6fd6ff, screenB: 0xeaf6ff, logo: 'ring', crowdTint: 0x10202f, rust: 0.0,
    pad: { tint: 0x7fb4d8, mix: 0.5, rough: -0.2, metal: 0.0 }, glass: { haze: 1.0, tint: 0xcfeeff },
    grade: grade({ shadowTint: [0.89, 1.0, 1.13], highTint: [0.97, 1.0, 1.05], saturation: 1.14, contrast: 1.18, bloom: 1.22, vignette: 1.3 }),
  },
  /** Rotterdam: harbour night, teal steel with shipping-orange accents */
  canal: {
    id: 'canal', name: 'Iron Canal Classic',
    trim: 0xff6a1f,
    wall: 0x1c2a30, steel: 0x1f2b30, led: 0x45d6ee, led2: 0xff8a3c, accent: 0xff8a3c,
    floorA: 0x141c20, floorB: 0x222d33, backTop: 0x03070b, backHorizon: 0x0e2430, fog: 0x07121a, fogDensity: 0.014,
    key: 0xf0f8ff, keyIntensity: 0.98, rimA: 0x45d6ee, rimB: 0xff8a3c, spot: 0xe6f4ff,
    screenA: 0x45d6ee, screenB: 0xffa45a, logo: 'bolt', crowdTint: 0x10222b, rust: 0.04,
    grade: grade({ shadowTint: [0.9, 1.02, 1.07], highTint: [1.06, 1.0, 0.92], saturation: 1.14, contrast: 1.17, bloom: 1.14, vignette: 1.28 }),
  },
  /** Rio: carnival greens and yellows, saturated and loud */
  carnival: {
    id: 'carnival', name: 'Carnival of Steel',
    trim: 0xff3da0, wash: 0xff9a5a,
    wall: 0x12261a, steel: 0x18241c, led: 0x2ee86a, led2: 0xffd23a, accent: 0xffd23a,
    floorA: 0x111a15, floorB: 0x1d2a22, backTop: 0x03080a, backHorizon: 0x0c2c18, fog: 0x07140c, fogDensity: 0.013,
    key: 0xfff6e2, keyIntensity: 0.95, rimA: 0xff4fa8, rimB: 0xffd23a, spot: 0xfff2dc,
    screenA: 0x2ee86a, screenB: 0xffd23a, logo: 'star', crowdTint: 0x22182a, rust: 0.0,
    grade: grade({ shadowTint: [0.92, 1.04, 0.98], highTint: [1.05, 1.02, 0.92], saturation: 1.12, contrast: 1.16, bloom: 1.2, vignette: 1.28 }),
  },
  /** Lunar Dome: violet-black, nebula horizon, cold white key */
  orbital: {
    id: 'orbital', name: 'Orbital Championship',
    trim: 0x5ad8ff,
    wall: 0x1a1730, steel: 0x17152a, led: 0xb77bff, led2: 0x7ad8ff, accent: 0xb77bff,
    floorA: 0x0b0c18, floorB: 0x171a2e, backTop: 0x010208, backHorizon: 0x1a0c3a, fog: 0x05040e, fogDensity: 0.012,
    key: 0xe8ecff, keyIntensity: 0.9, rimA: 0xb77bff, rimB: 0x7ad8ff, spot: 0xe0e4ff,
    screenA: 0xb77bff, screenB: 0x7ad8ff, logo: 'ring', crowdTint: 0x14102a, rust: 0.0,
    pad: { tint: 0x2a2c40, mix: 0.6, rough: -0.1, metal: 0.4 }, glass: { haze: 0.35, tint: 0x9ec4ff },
    grade: grade({ shadowTint: [0.96, 0.93, 1.16], highTint: [1.0, 0.98, 1.04], saturation: 1.18, contrast: 1.2, bloom: 1.32, vignette: 1.36 }),
  },
};

/** ambient spill colour of a theme */
export const washOf = (t: ArenaTheme): number => t.wash ?? t.led;

export const THEME_IDS = Object.keys(THEMES);

export function themeFor(id: string | undefined): ArenaTheme {
  return THEMES[id ?? ''] ?? THEMES.rustbelt;
}

/** Livery for the arena architecture, rendered with the shared hard-surface bot shader. */
export function arenaLivery(t: ArenaTheme): Livery {
  return {
    primary: t.wall, secondary: t.steel, metal: 0x6c7078, dark: 0x0a0b0e,
    emissive: t.led, emissive2: t.led2, glass: 0x10141c,
    paintRough: 0.62, paintMetal: 0.1, secRough: 0.55, secMetal: 0.5, rust: t.rust, glow: 2.6, detailScale: 0.42, rim: 0.12,
  };
}
