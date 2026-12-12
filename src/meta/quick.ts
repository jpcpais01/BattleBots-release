import { PARTS, getPart } from '../bots/data/parts';
import { SLOTS, type BotBuild } from '../bots/data/types';
import { STYLE_IDS, type StyleId } from '../combat/styles';
import { MANUFACTURERS } from '../bots/data/manufacturers';
import type { Cup, Opponent } from './cups';

/** id of the synthetic cup a Quick Battle runs in (no progress is stored for it) */
export const QUICK_CUP_ID = 'quick';

const ADJ = ['RUSTY', 'ATOMIC', 'SALTY', 'TURBO', 'MIDNIGHT', 'CRIMSON', 'IRON', 'LUCKY', 'GRIM', 'NEON', 'CRANKY', 'WILD', 'SILENT', 'RABID', 'ROYAL', 'PROUD', 'SOLAR', 'DIRTY', 'TINY', 'COLOSSAL'];
const NOUN = ['BADGER', 'HAMMER', 'COMET', 'GADGET', 'VIPER', 'PISTON', 'BANDIT', 'TITAN', 'WIDOW', 'ROCKET', 'GOBLIN', 'ANVIL', 'MAMMOTH', 'SPARKY', 'BISHOP', 'KRAKEN', 'DOZER', 'FALCON', 'NOODLE', 'WRECKER'];
const THEMES = ['rustbelt', 'neon', 'sandstorm', 'ice'];

const pick = <T>(a: readonly T[], r: () => number): T => a[Math.floor(r() * a.length) % a.length];

/** a mean part tier of the build (1..3) */
function meanTier(build: BotBuild): number {
  let t = 0;
  for (const s of SLOTS) t += getPart(build[s]).tier;
  return t / SLOTS.length;
}

/** AI difficulty (1..5) that suits a build: tier 1 parts -> 1, tier 2 -> 3, tier 3 -> 5, with a little variety */
export function matchingDifficulty(build: BotBuild, r: () => number = Math.random): 1 | 2 | 3 | 4 | 5 {
  const base = 1 + (meanTier(build) - 1) * 2;
  const jitter = r() < 0.25 ? (r() < 0.5 ? -1 : 1) : 0;
  return Math.max(1, Math.min(5, Math.round(base + jitter))) as 1 | 2 | 3 | 4 | 5;
}

/** a random 1v1 opponent: random part per slot (any maker), random name and style, difficulty matched to the player's build */
export function randomOpponent(player: BotBuild, r: () => number = Math.random): Opponent {
  const build = {} as BotBuild;
  for (const s of SLOTS) build[s] = pick(PARTS.filter((p) => p.slot === s), r).id;
  const name = `${pick(ADJ, r)} ${pick(NOUN, r)}`;
  const makers = new Map<string, number>();
  for (const s of SLOTS) makers.set(getPart(build[s]).maker, (makers.get(getPart(build[s]).maker) ?? 0) + 1);
  const [lead] = [...makers.entries()].sort((a, b) => b[1] - a[1]);
  const mk = MANUFACTURERS[lead[0] as keyof typeof MANUFACTURERS];
  const styleId: StyleId = pick(STYLE_IDS, r);
  return {
    id: `quick_${Math.floor(r() * 1e9)}`,
    name,
    title: 'Random challenger',
    quirk: `Bolted together from whatever was lying around. ${mk.name} at heart.`,
    style: [],
    styleId,
    difficulty: matchingDifficulty(player, r),
    build,
  };
}

/** the synthetic cup that carries a Quick Battle through the normal fight / results flow */
export function quickCup(opp: Opponent, theme = pick(THEMES, Math.random)): Cup {
  return {
    id: QUICK_CUP_ID, index: -1, name: 'QUICK BATTLE', city: 'Exhibition', country: '', lat: null, lon: null,
    theme, accent: 0xffb020, blurb: 'A one-off exhibition bout.', base: 60 + 40 * opp.difficulty, prize: '', fights: [opp],
  };
}
