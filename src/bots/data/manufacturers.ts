import type { MakerId, Manufacturer } from './types';

export const MANUFACTURERS: Record<MakerId, Manufacturer> = {
  kodiak: {
    id: 'kodiak',
    name: 'KODIAK',
    fullName: 'KODIAK Heavy Industries',
    tagline: 'If it moves, it can be made thicker.',
    focus: 'Armor, raw power, mass',
    designLanguage: 'Slab armor, thick chamfers, exposed hydraulics, hazard stripes, rivets',
    accent: 0xffb81c,
    livery: {
      primary: 0xf0ad00, secondary: 0x2f343b, metal: 0xb9bdc4, dark: 0x14161a,
      emissive: 0xff9d1c, emissive2: 0xff5a1f, glass: 0x1a1308,
      paintRough: 0.46, paintMetal: 0.12, secRough: 0.52, secMetal: 0.55, rust: 0.08, glow: 3.2,
    },
    setBonus: { label: 'Reinforced', desc: '+10% armor, +stagger resist' },
  },
  zephyr: {
    id: 'zephyr',
    name: 'ZEPHYR',
    fullName: 'ZEPHYR Motion',
    tagline: 'Hit nothing. Be everywhere.',
    focus: 'Speed, dodge, combos',
    designLanguage: 'Slim, aerodynamic, swept fins, thin limbs, carbon fiber',
    accent: 0x2ee8ff,
    livery: {
      primary: 0xe7ecf2, secondary: 0x14171c, metal: 0xd2d9e0, dark: 0x0d1013,
      emissive: 0x19e3ff, emissive2: 0x6bffe9, glass: 0x0a1218,
      paintRough: 0.26, paintMetal: 0.08, secRough: 0.34, secMetal: 0.25, rust: 0, glow: 3.6,
    },
    setBonus: { label: 'Airflow', desc: '+8% speed, faster dodge recovery' },
  },
  talon: {
    id: 'talon',
    name: 'TALON',
    fullName: 'TALON Combat Systems',
    tagline: 'Built to finish arguments.',
    focus: 'Offense, crits, aggression',
    designLanguage: 'Angular, blade-like plates, forward-raked, mean visor',
    accent: 0xff2b3a,
    livery: {
      primary: 0xb90f1e, secondary: 0x0f0f12, metal: 0xaab0b8, dark: 0x09090b,
      emissive: 0xff2a2a, emissive2: 0xff8a1a, glass: 0x140507,
      paintRough: 0.3, paintMetal: 0.5, secRough: 0.38, secMetal: 0.4, rust: 0, glow: 3.4,
    },
    setBonus: { label: 'Predator', desc: '+10% crit chance' },
  },
  volta: {
    id: 'volta',
    name: 'VOLTA',
    fullName: 'VOLTA Electrodynamics',
    tagline: 'Charge it. Spend it. Repeat.',
    focus: 'Energy, specials',
    designLanguage: 'Rounded capsules, glowing coils, transparent energy cells',
    accent: 0xa55cff,
    livery: {
      primary: 0x3f1f86, secondary: 0x141c44, metal: 0xa3adc9, dark: 0x0b0a1b,
      emissive: 0xa855ff, emissive2: 0x17f0d4, glass: 0x4a2c9c,
      paintRough: 0.2, paintMetal: 0.55, secRough: 0.3, secMetal: 0.45, rust: 0, glow: 3.8,
    },
    setBonus: { label: 'Overcharge', desc: '+20% energy regen' },
  },
  aegis: {
    id: 'aegis',
    name: 'AEGIS',
    fullName: 'AEGIS Defense',
    tagline: 'The best offense is not being there.',
    focus: 'Balance, blocking, counters',
    designLanguage: 'Clean military, layered plates, shield geometry, panel lines',
    accent: 0xff7d14,
    livery: {
      primary: 0x68714f, secondary: 0xb39d70, metal: 0xa2a493, dark: 0x1a1c16,
      emissive: 0xff7a14, emissive2: 0xffc24a, glass: 0x10130c,
      paintRough: 0.66, paintMetal: 0.08, secRough: 0.7, secMetal: 0.06, rust: 0.04, glow: 3.0,
    },
    setBonus: { label: 'Bulwark', desc: 'Block chip damage -30%' },
  },
  scrapyard: {
    id: 'scrapyard',
    name: 'SCRAPYARD',
    fullName: 'Scrapyard Surplus',
    tagline: 'Technically a robot.',
    focus: 'Starter set',
    designLanguage: 'Bolted-together, mismatched, rusted',
    accent: 0xc77b3a,
    livery: {
      primary: 0x4a7d84, secondary: 0xb25a24, metal: 0x93938c, dark: 0x1b1916,
      emissive: 0xffb04a, emissive2: 0xff6a2a, glass: 0x1a1a14,
      paintRough: 0.72, paintMetal: 0.12, secRough: 0.78, secMetal: 0.2, rust: 0.75, glow: 2.6,
    },
    setBonus: { label: 'Held together', desc: 'No bonus (but it builds character)' },
  },
};

/** Scrapyard parts are mismatched: each geoSeed picks a different paint. */
export const SCRAP_PAINTS: Array<{ primary: number; secondary: number }> = [
  { primary: 0x4a7d84, secondary: 0xb25a24 },
  { primary: 0xc9a227, secondary: 0x6a3f2a },
  { primary: 0x9b3b2a, secondary: 0x3d5a44 },
  { primary: 0x3e5f93, secondary: 0xc9b27a },
  { primary: 0x6e7a45, secondary: 0xa0522d },
];
