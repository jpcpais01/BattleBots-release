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
  crowdTint: number;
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
    wall: 0x262930, steel: 0x2a2e35, led: 0xffb460, led2: 0xffe3bd, accent: 0xff9a2e,
    floorA: 0x2a2c31, floorB: 0x383b42, backTop: 0x04050a, backHorizon: 0x0d1118, fog: 0x070a10, fogDensity: 0.011,
    key: 0xf4f6ff, keyIntensity: 1, rimA: 0x78b6ff, rimB: 0xffa04a, spot: 0xeef3ff,
    screenA: 0xffb04a, screenB: 0xdfe8f5, logo: 'bolt', crowdTint: 0x14161a, rust: 0.05,
    grade: grade({ bloom: 1.08, vignette: 1.2, contrast: 1.13 }),
  },
  /** Tokyo: magenta / cyan neon accents on glossy black */
  neon: {
    id: 'neon', name: 'Neon Circuit',
    wall: 0x15182a, steel: 0x14151f, led: 0xff2d9a, led2: 0x20e6ff, accent: 0x20e6ff,
    floorA: 0x16171d, floorB: 0x21232d, backTop: 0x04040b, backHorizon: 0x120a1f, fog: 0x07060e, fogDensity: 0.012,
    key: 0xf1f1ff, keyIntensity: 1, rimA: 0xff2d9a, rimB: 0x20e6ff, spot: 0xe8e8ff,
    screenA: 0xff2d9a, screenB: 0x20e6ff, logo: 'ring', crowdTint: 0x15101f, rust: 0.0,
    grade: grade({ shadowTint: [0.99, 0.98, 1.06], saturation: 1.1, contrast: 1.12, bloom: 1.1 }),
  },
  /** Dubai: warm-white and gold accents on dark stone */
  sandstorm: {
    id: 'sandstorm', name: 'Sandstorm Grand Prix',
    wall: 0x34302a, steel: 0x2d2b28, led: 0xffc24a, led2: 0xffffff, accent: 0xffc24a,
    floorA: 0x29292b, floorB: 0x38383b, backTop: 0x05050a, backHorizon: 0x14110d, fog: 0x0b0a09, fogDensity: 0.013,
    key: 0xfff8ee, keyIntensity: 1, rimA: 0xffb55a, rimB: 0x6ab8ff, spot: 0xfff4de,
    screenA: 0xffc24a, screenB: 0xf3ede2, logo: 'star', crowdTint: 0x1d1913, rust: 0.04,
    grade: grade({ highTint: [1.03, 1.0, 0.97], bloom: 1.0 }),
  },
  /** Reykjavik: icy blue / white accents */
  ice: {
    id: 'ice', name: 'Glacier Crown',
    wall: 0x28323f, steel: 0x1d2530, led: 0x6fd6ff, led2: 0xffffff, accent: 0x7fe0ff,
    floorA: 0x171d25, floorB: 0x252e38, backTop: 0x04060c, backHorizon: 0x0c1722, fog: 0x070b11, fogDensity: 0.012,
    key: 0xf0f6ff, keyIntensity: 1, rimA: 0x6fd6ff, rimB: 0xb47cff, spot: 0xe4f1ff,
    screenA: 0x6fd6ff, screenB: 0xffffff, logo: 'ring', crowdTint: 0x131b27, rust: 0.0,
    grade: grade({ shadowTint: [0.96, 1.0, 1.07], bloom: 1.05 }),
  },
};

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
