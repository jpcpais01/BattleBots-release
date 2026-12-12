import { buildFromMaker } from '../bots/data/parts';
import type { BotBuild, MakerId, Slot } from '../bots/data/types';
import type { StyleId } from '../combat/styles';

export interface Opponent {
  id: string;
  name: string;
  /** one-line title shown on the VS card */
  title: string;
  /** personality blurb (VS screen / bracket) */
  quirk: string;
  /** short style tags */
  style: string[];
  /** fighting style of the AI (src/combat/styles) */
  styleId: StyleId;
  /** AI difficulty 1..5 (src/combat/tuning DIFFICULTY) */
  difficulty: 1 | 2 | 3 | 4 | 5;
  build: BotBuild;
  boss?: boolean;
}

export interface Cup {
  id: string;
  index: number;
  name: string;
  city: string;
  country: string;
  /** degrees; null for the orbital cup (floats beside the globe) */
  lat: number | null;
  lon: number | null;
  /** arena theme id (src/scenes/arena/themes.ts) */
  theme: string;
  accent: number;
  blurb: string;
  /** base credits for the first fight; later fights pay a bit more */
  base: number;
  /** part id awarded for completing the cup */
  prize: string;
  fights: Opponent[];
}

/** a full maker build with some slots swapped */
function mix(base: MakerId, over: Partial<Record<Slot, MakerId>>): BotBuild {
  const b = buildFromMaker(base);
  for (const k of Object.keys(over) as Slot[]) b[k] = `${over[k]}_${k}`;
  return b;
}

type D = 1 | 2 | 3 | 4 | 5;
const STYLE_OF: Record<string, StyleId> = {
  tin_lizzie: 'brawler',
  grandma_gearbox: 'counter',
  rustbucket_randy: 'brawler',
  kilowatt_kid: 'aggressor',
  pixel_punk: 'outboxer',
  neon_ronin: 'counter',
  dyke_breaker: 'brawler',
  windmill_wally: 'aggressor',
  tulip_terror: 'counter',
  captain_canal: 'balanced',
  samba_sparks: 'outboxer',
  captain_confetti: 'aggressor',
  mama_macaw: 'counter',
  el_fuego: 'brawler',
  dune_drifter: 'outboxer',
  mirage: 'counter',
  oasis_ogre: 'brawler',
  golden_goliath: 'aggressor',
  frostbite_freddie: 'limb',
  geyser_girl: 'balanced',
  aurora_queen: 'outboxer',
  zero_g_zed: 'aggressor',
  moonwalker_mo: 'outboxer',
  apollo_anvil: 'brawler',
  crater_crusher: 'limb',
  omega_prime: 'balanced',
};
const opp = (id: string, name: string, title: string, quirk: string, style: string[], difficulty: D, build: BotBuild, boss = false): Opponent => ({
  id, name, title, quirk, style, styleId: STYLE_OF[id] ?? 'balanced', difficulty, build, boss,
});

export const CUPS: Cup[] = [
  {
    id: 'rustbelt', index: 0, name: 'RUST BELT OPEN', city: 'Detroit', country: 'USA', lat: 42.33, lon: -83.05, theme: 'rustbelt', accent: 0xe0782a,
    blurb: 'Where every champion started: a leaky warehouse and a lot of folding chairs.', base: 300, prize: 'kodiak_head',
    fights: [
      opp('tin_lizzie', 'TIN LIZZIE', 'The Wobbly Classic', 'Cheerful, rickety, throws every punch from her ankles.', ['WILD', 'SLOW'], 1, mix('scrapyard', { head: 'aegis', legs: 'zephyr' })),
      opp('grandma_gearbox', 'GRANDMA GEARBOX', 'Sweet. Terrifying.', 'Brings cookies. Hits like a pension audit.', ['PATIENT', 'COUNTERS'], 1, mix('scrapyard', { fists: 'kodiak', arms: 'kodiak', chest: 'volta' })),
      opp('rustbucket_randy', 'RUSTBUCKET RANDY', 'Local Legend', 'Has never lost at the Rust Belt. Has never fought anyone good.', ['BRAWLER', 'TOUGH'], 2, mix('scrapyard', { head: 'kodiak', chest: 'kodiak', legs: 'kodiak' }), true),
    ],
  },
  {
    id: 'neon', index: 1, name: 'NEON CIRCUIT', city: 'Tokyo', country: 'Japan', lat: 35.68, lon: 139.69, theme: 'neon', accent: 0xff3df0,
    blurb: 'Rain, noodles and a thousand glowing screens. Blink and you are on the stretcher.', base: 450, prize: 'zephyr_legs',
    fights: [
      opp('kilowatt_kid', 'KILOWATT KID', 'Shock Value', 'Overcharges everything. Occasionally himself.', ['SPECIALS', 'FAST'], 2, mix('scrapyard', { head: 'volta', core: 'volta', fists: 'volta', arms: 'volta' })),
      opp('pixel_punk', 'PIXEL PUNK', 'Lag Is a Lifestyle', 'Teleport-dodges. Insists it is skill.', ['DODGER', 'FAST'], 2, mix('zephyr', { chest: 'scrapyard', core: 'scrapyard', head: 'scrapyard' })),
      opp('neon_ronin', 'NEON RONIN', 'Masterless, Not Ruthless', 'Polite bow, then a very impolite hook.', ['COUNTERS', 'PRECISE'], 3, mix('talon', { legs: 'zephyr', core: 'zephyr', chest: 'zephyr' }), true),
    ],
  },
  {
    id: 'canal', index: 2, name: 'IRON CANAL CLASSIC', city: 'Rotterdam', country: 'Netherlands', lat: 51.92, lon: 4.48, theme: 'canal', accent: 0x58a6ff,
    blurb: 'Dockside heavyweights. The crowd rides bicycles and heckles in three languages.', base: 600, prize: 'talon_arms',
    fights: [
      opp('dyke_breaker', 'DYKE BREAKER', 'Holds Back the Sea', 'Never moves backwards. Has never needed to.', ['TANK', 'SLOW'], 2, mix('kodiak', { head: 'scrapyard', core: 'scrapyard', fists: 'scrapyard' })),
      opp('windmill_wally', 'WINDMILL WALLY', 'Spins to Win', 'All elbows, all the time. Cannot be reasoned with.', ['COMBOS', 'WILD'], 3, mix('zephyr', { fists: 'scrapyard', chest: 'scrapyard' })),
      opp('tulip_terror', 'TULIP TERROR', 'Petal to the Metal', 'Pretty paint job. Prettier uppercut.', ['BLOCKER', 'COUNTERS'], 3, mix('aegis', { head: 'scrapyard', fists: 'scrapyard' })),
      opp('captain_canal', 'CAPTAIN CANAL', 'Harbour Master', 'Runs a tight ship and an even tighter guard.', ['BLOCKER', 'HEAVY'], 3, mix('aegis', { chest: 'kodiak', legs: 'kodiak', core: 'kodiak' }), true),
    ],
  },
  {
    id: 'carnival', index: 3, name: 'CARNIVAL OF STEEL', city: 'Rio de Janeiro', country: 'Brazil', lat: -22.9, lon: -43.17, theme: 'carnival', accent: 0x2ee86a,
    blurb: 'Confetti cannons, samba drums, and bots that dance before they destroy you.', base: 800, prize: 'volta_core',
    fights: [
      opp('samba_sparks', 'SAMBA SPARKS', 'Rhythm and Voltage', 'Fights on the beat. Loses the beat. Gets angry.', ['FAST', 'SPECIALS'], 3, mix('zephyr', { arms: 'volta', fists: 'volta', core: 'volta' })),
      opp('captain_confetti', 'CAPTAIN CONFETTI', 'Party Crasher', 'Every hit makes a little pop. Every pop hurts.', ['AGGRESSIVE', 'COMBOS'], 4, mix('talon', { head: 'volta', chest: 'aegis' })),
      opp('mama_macaw', 'MAMA MACAW', 'Squawk Softly', 'Loud, colourful, and absolutely protective of her chest.', ['BLOCKER', 'SPECIALS'], 4, mix('volta', { legs: 'zephyr', arms: 'zephyr', fists: 'aegis' })),
      opp('el_fuego', 'EL FUEGO GRANDE', 'The Main Event', 'Arrives by cannon. Leaves by stretcher. Mostly yours.', ['AGGRESSIVE', 'HEAVY'], 4, mix('talon', { chest: 'kodiak', legs: 'kodiak', head: 'kodiak' }), true),
    ],
  },
  {
    id: 'sandstorm', index: 4, name: 'SANDSTORM GRAND PRIX', city: 'Dubai', country: 'UAE', lat: 25.2, lon: 55.27, theme: 'sandstorm', accent: 0xffc23a,
    blurb: 'A golden arena under a tower of lights. Gold-plated everything, including the grudges.', base: 1100, prize: 'kodiak_chest',
    fights: [
      opp('dune_drifter', 'DUNE DRIFTER', 'Sand in the Joints', 'Slides in, slides out, leaves grit in your actuators.', ['DODGER', 'FAST'], 3, mix('zephyr', { head: 'talon', arms: 'talon', fists: 'talon' })),
      opp('mirage', 'MIRAGE', 'Now You See Me', 'Was never actually there. Still hit you.', ['DODGER', 'COUNTERS'], 4, mix('zephyr', { core: 'aegis', arms: 'aegis' })),
      opp('oasis_ogre', 'OASIS OGRE', 'Drinks Your Coolant', 'Big, slow, and thirsty for your energy bar.', ['TANK', 'HEAVY'], 4, mix('kodiak', { head: 'aegis', fists: 'aegis' })),
      opp('golden_goliath', 'GOLDEN GOLIATH', 'Solid Gold Menace', 'Plated in something expensive. Punches in something worse.', ['TANK', 'AGGRESSIVE'], 4, mix('kodiak', { head: 'talon', arms: 'aegis', fists: 'aegis', legs: 'aegis' }), true),
    ],
  },
  {
    id: 'glacier', index: 5, name: 'GLACIER CROWN', city: 'Reykjavik', country: 'Iceland', lat: 64.15, lon: -21.94, theme: 'ice', accent: 0x8fe8ff,
    blurb: 'Cold arena, colder opponents. Your servos may freeze. Your pride definitely will.', base: 1450, prize: 'aegis_fists',
    fights: [
      opp('frostbite_freddie', 'FROSTBITE FREDDIE', 'Chills Out Loud', 'Methodical and unbothered. Never breaks a sweat, because he is frozen.', ['BLOCKER', 'PATIENT'], 4, mix('aegis', { head: 'kodiak', core: 'kodiak', fists: 'talon', arms: 'talon' })),
      opp('geyser_girl', 'GEYSER GIRL', 'Pressure Builds', 'Quiet for a minute. Then everything at once.', ['SPECIALS', 'BURST'], 4, mix('volta', { arms: 'zephyr', legs: 'zephyr' })),
      opp('permafrost_pete', 'PERMAFROST PETE', 'Slow Burn', 'Hasn\'t moved since the Ice Age. Still wins on points.', ['TANK', 'COUNTERS'], 5, mix('kodiak', { chest: 'aegis', core: 'aegis', head: 'aegis', fists: 'kodiak' })),
      opp('aurora_queen', 'AURORA QUEEN', 'Northern Lights Out', 'Elegant. Dazzling. Absolutely lethal.', ['FAST', 'SPECIALS', 'PRECISE'], 5, mix('volta', { head: 'zephyr', legs: 'zephyr', arms: 'zephyr', fists: 'volta' }), true),
    ],
  },
  {
    id: 'orbital', index: 6, name: 'ORBITAL CHAMPIONSHIP', city: 'Lunar Dome', country: 'Low gravity', lat: null, lon: null, theme: 'orbital', accent: 0xb77bff,
    blurb: 'The final cup, 384,000 km from the nearest stretcher. Win it and you are the champion of everything.', base: 1900, prize: 'volta_chest',
    fights: [
      opp('zero_g_zed', 'ZERO-G ZED', 'Floats Like a Brick', 'Fights as if gravity were optional. It is not.', ['AGGRESSIVE', 'FAST'], 4, mix('talon', { legs: 'zephyr', head: 'zephyr', core: 'zephyr' })),
      opp('moonwalker_mo', 'MOONWALKER MO', 'Smooth Operator', 'Slides backwards while hitting you. Technically legal.', ['DODGER', 'COMBOS'], 5, mix('zephyr', { head: 'talon', arms: 'talon', fists: 'talon', chest: 'talon' })),
      opp('apollo_anvil', 'APOLLO ANVIL', 'One Small Punch', 'One giant problem.', ['TANK', 'HEAVY'], 5, mix('kodiak', { head: 'talon', arms: 'aegis', fists: 'aegis', legs: 'aegis' })),
      opp('crater_crusher', 'CRATER CRUSHER', 'Makes Holes', 'Most of them in other robots.', ['BLOCKER', 'COUNTERS'], 5, mix('aegis', { chest: 'kodiak', arms: 'kodiak', fists: 'kodiak', legs: 'kodiak' })),
      opp('omega_prime', 'OMEGA PRIME', 'The Final Machine', 'Built from the best parts of every maker. Has opinions about yours.', ['EVERYTHING'], 5, { head: 'talon_head', chest: 'kodiak_chest', core: 'volta_core', arms: 'talon_arms', fists: 'talon_fists', legs: 'aegis_legs' }, true),
    ],
  },
];

export const CUP_BY_ID: Record<string, Cup> = Object.fromEntries(CUPS.map((c) => [c.id, c]));
