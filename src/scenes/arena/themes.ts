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

const grade = (over: Partial<GradeConfig> = {}): GradeConfig => ({
  shadowTint: [0.94, 0.98, 1.1], highTint: [1.06, 1.0, 0.94], saturation: 1.12, contrast: 1.08, exposure: 1.0, lift: 0.4, ...over,
});

export const THEMES: Record<string, ArenaTheme> = {
  /** Detroit: warm amber LEDs, rusty steel, hot orange haze */
  rustbelt: {
    id: 'rustbelt', name: 'Rust Belt Open',
    wall: 0xa8561f, steel: 0x30343b, led: 0xff9d2e, led2: 0xff4a1c, accent: 0xff8a1f,
    floorA: 0x2b2a2a, floorB: 0x3a3836, backTop: 0x07080d, backHorizon: 0x3a1c10, fog: 0x1a1210, fogDensity: 0.016,
    key: 0xffe0bd, keyIntensity: 3.4, rimA: 0x6fb2ff, rimB: 0xff6a2a, spot: 0xffd29a,
    screenA: 0xff8a1f, screenB: 0xffd36b, logo: 'bolt', crowdTint: 0x1c1816, rust: 0.3,
    grade: grade({ shadowTint: [0.9, 0.99, 1.12], highTint: [1.1, 1.0, 0.88], saturation: 1.18, contrast: 1.12, bloom: 1.1, vignette: 1.1 }),
  },
  /** Tokyo: magenta / cyan neon on glossy black */
  neon: {
    id: 'neon', name: 'Neon Circuit',
    wall: 0x1c1f33, steel: 0x14151f, led: 0xff2d9a, led2: 0x20e6ff, accent: 0x20e6ff,
    floorA: 0x15161c, floorB: 0x20222c, backTop: 0x05040c, backHorizon: 0x2a0f3c, fog: 0x0d0a18, fogDensity: 0.015,
    key: 0xe8e4ff, keyIntensity: 3.0, rimA: 0xff2d9a, rimB: 0x20e6ff, spot: 0xb07cff,
    screenA: 0xff2d9a, screenB: 0x20e6ff, logo: 'ring', crowdTint: 0x1a1030, rust: 0.0,
    grade: grade({ shadowTint: [1.06, 0.92, 1.16], highTint: [1.0, 1.02, 1.12], saturation: 1.28, contrast: 1.16, bloom: 1.3, vignette: 1.15 }),
  },
  /** Dubai: sand-gold, warm white lights, dusty haze */
  sandstorm: {
    id: 'sandstorm', name: 'Sandstorm Grand Prix',
    wall: 0x9c7a46, steel: 0x3a3226, led: 0xffc24a, led2: 0xffffff, accent: 0xffc24a,
    floorA: 0x2a2620, floorB: 0x3a342b, backTop: 0x0d0b08, backHorizon: 0x5a3c1c, fog: 0x30261a, fogDensity: 0.02,
    key: 0xfff0d2, keyIntensity: 3.6, rimA: 0xffa24a, rimB: 0x5ab4ff, spot: 0xffe2a6,
    screenA: 0xffc24a, screenB: 0xff7a2a, logo: 'star', crowdTint: 0x2b2114, rust: 0.2,
    grade: grade({ shadowTint: [1.0, 0.96, 1.06], highTint: [1.12, 1.03, 0.86], saturation: 1.1, contrast: 1.1, bloom: 1.05 }),
  },
  /** Reykjavik: icy blue / white, cold haze */
  ice: {
    id: 'ice', name: 'Glacier Crown',
    wall: 0x7d98b0, steel: 0x1d2530, led: 0x6fd6ff, led2: 0xffffff, accent: 0x7fe0ff,
    floorA: 0x161c24, floorB: 0x222c36, backTop: 0x06090f, backHorizon: 0x1c3550, fog: 0x0f1822, fogDensity: 0.014,
    key: 0xe6f1ff, keyIntensity: 3.2, rimA: 0x6fd6ff, rimB: 0xb47cff, spot: 0xcfeaff,
    screenA: 0x6fd6ff, screenB: 0xffffff, logo: 'ring', crowdTint: 0x142030, rust: 0.0,
    grade: grade({ shadowTint: [0.88, 0.98, 1.18], highTint: [0.98, 1.02, 1.08], saturation: 1.05, contrast: 1.1, bloom: 1.15 }),
  },
};

export const THEME_IDS = Object.keys(THEMES);

export function themeFor(id: string | undefined): ArenaTheme {
  return THEMES[id ?? ''] ?? THEMES.rustbelt;
}

/** Livery for the arena architecture, rendered with the shared hard-surface bot shader. */
export function arenaLivery(t: ArenaTheme): Livery {
  return {
    primary: t.wall, secondary: t.steel, metal: 0x8d9097, dark: 0x0c0d10,
    emissive: t.led, emissive2: t.led2, glass: 0x10141c,
    paintRough: 0.62, paintMetal: 0.1, secRough: 0.55, secMetal: 0.5, rust: t.rust, glow: 3.0, detailScale: 0.42,
  };
}
