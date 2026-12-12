import type { MakerId } from '../bots/data/types';
import type { PartTarget } from '../anim/moves';

/**
 * Fighting styles (DESIGN 7.1): the player picks one for their bot on the VS screen, every cup opponent has its own. A style is a
 * personality for the Brain: how close it likes to fight, how often it starts exchanges, what it throws, how it answers incoming
 * strikes, whether it clinches or showboats. The numbers are weights, not scripts: the director still decides who starts what.
 */
export type StyleId = 'balanced' | 'aggressor' | 'counter' | 'outboxer' | 'brawler' | 'limb';

export const STRIKE_IDS = ['jab', 'cross', 'hook', 'uppercut', 'frontKick', 'roundhouse', 'lowKick'] as const;
export type StrikeId = (typeof STRIKE_IDS)[number];

export type DefenseId = 'block' | 'slip' | 'duck' | 'deflect' | 'back' | 'side' | 'cover' | 'eat';

export interface FightStyle {
  id: StyleId;
  name: string;
  blurb: string;
  /** neutral gap beyond the punch reach (m); negative = fights inside */
  range: number;
  /** amplitude (m) and frequency (Hz) of the in-and-out bounce at range */
  bounceAmp: number;
  bounceHz: number;
  /** 0..1.5: how often it starts exchanges */
  aggression: number;
  /** strikes per exchange [min, max] when it starts one */
  exchange: [number, number];
  /** relative weights of the strike types */
  strike: Record<StrikeId, number>;
  /** relative weights of the answers to an incoming strike */
  defense: Record<DefenseId, number>;
  /** probability of countering after a successful defense (before skill) */
  counter: number;
  /** probability that a defender trades instead of defending a slower strike */
  trade: number;
  /** probability of looking for a clinch when tired / hurt / smothered */
  clinch: number;
  /** how readily it turns a clinch into a throw / knees (and goes looking for a grab when the moment is quiet) */
  grapple: number;
  /** 0..1.5: orbit amount in neutral */
  circle: number;
  /** probability of showboating after a good exchange */
  taunt: number;
  /** keeps walking down a retreating opponent */
  pressure: number;
  /** special-move appetite */
  special: number;
  /** preference of the target part */
  target: Partial<Record<PartTarget, number>>;
  /** hold the guard up while the opponent is in range */
  guardUp: number;
}

const S = (j: number, c: number, h: number, u: number, f: number, r: number, l: number): Record<StrikeId, number> => ({
  jab: j, cross: c, hook: h, uppercut: u, frontKick: f, roundhouse: r, lowKick: l,
});
const D = (block: number, slip: number, duck: number, deflect: number, back: number, side: number, cover: number, eat: number): Record<DefenseId, number> => ({
  block, slip, duck, deflect, back, side, cover, eat,
});

export const STYLES: Record<StyleId, FightStyle> = {
  balanced: {
    id: 'balanced', name: 'BALANCED', blurb: 'Reads the fight. Jabs, blocks, counters, and goes for it when the opening is there.',
    range: 0.42, bounceAmp: 0.22, bounceHz: 0.55, aggression: 0.8, exchange: [2, 4], strike: S(1.0, 0.9, 0.85, 0.55, 0.45, 0.45, 0.4),
    defense: D(1.0, 0.8, 0.7, 0.55, 0.45, 0.4, 0.2, 0.25), counter: 0.5, trade: 0.1, clinch: 0.15, grapple: 0.3, circle: 0.9, taunt: 0.1, pressure: 0.5, special: 0.8,
    target: { head: 1, chest: 0.9, core: 0.6, legs: 0.5, arms: 0.3 }, guardUp: 0.3,
  },
  aggressor: {
    id: 'aggressor', name: 'AGGRESSOR', blurb: 'Walks you down. Long combinations, constant pressure, little regard for defense.',
    range: 0.1, bounceAmp: 0.14, bounceHz: 0.8, aggression: 1.35, exchange: [3, 5], strike: S(0.95, 1.0, 1.1, 0.75, 0.3, 0.45, 0.35),
    defense: D(0.75, 0.45, 0.45, 0.3, 0.2, 0.25, 0.25, 0.9), counter: 0.3, trade: 0.45, clinch: 0.05, grapple: 0.3, circle: 0.55, taunt: 0.12, pressure: 1.3, special: 1.0,
    target: { head: 1, chest: 1, core: 0.7, legs: 0.2, arms: 0.2 }, guardUp: 0.1,
  },
  counter: {
    id: 'counter', name: 'COUNTER-PUNCHER', blurb: 'Patient. Lets you commit, slips and parries, then punishes the recovery.',
    range: 0.62, bounceAmp: 0.3, bounceHz: 0.6, aggression: 0.42, exchange: [1, 3], strike: S(1.0, 1.1, 0.8, 0.8, 0.35, 0.4, 0.3),
    defense: D(0.7, 1.25, 1.0, 1.1, 0.65, 0.65, 0.2, 0.1), counter: 0.88, trade: 0.05, clinch: 0.1, grapple: 0.18, circle: 1.2, taunt: 0.16, pressure: 0.2, special: 0.7,
    target: { head: 1, chest: 0.8, core: 0.5, legs: 0.3, arms: 0.4 }, guardUp: 0.35,
  },
  outboxer: {
    id: 'outboxer', name: 'OUT-BOXER', blurb: 'Stays long. Jabs, kicks and footwork; never stands in the pocket.',
    range: 0.95, bounceAmp: 0.34, bounceHz: 0.75, aggression: 0.72, exchange: [1, 3], strike: S(1.5, 0.8, 0.35, 0.2, 1.2, 0.9, 0.7),
    defense: D(0.5, 0.7, 0.4, 0.4, 1.3, 1.1, 0.1, 0.15), counter: 0.55, trade: 0.05, clinch: 0.04, grapple: 0.08, circle: 1.5, taunt: 0.08, pressure: 0.1, special: 0.6,
    target: { head: 1, chest: 0.7, core: 0.5, legs: 0.7, arms: 0.3 }, guardUp: 0.15,
  },
  brawler: {
    id: 'brawler', name: 'BRAWLER', blurb: 'Heavy hands, close range, takes one to give one. Hooks, uppercuts and the big special.',
    range: -0.06, bounceAmp: 0.1, bounceHz: 0.5, aggression: 1.1, exchange: [2, 4], strike: S(0.55, 0.9, 1.5, 1.2, 0.2, 0.55, 0.2),
    defense: D(0.85, 0.3, 0.5, 0.2, 0.15, 0.2, 0.55, 0.8), counter: 0.45, trade: 0.6, clinch: 0.3, grapple: 0.65, circle: 0.45, taunt: 0.14, pressure: 1.0, special: 1.5,
    target: { head: 0.9, chest: 1, core: 0.9, legs: 0.15, arms: 0.1 }, guardUp: 0.2,
  },
  limb: {
    id: 'limb', name: 'LIMB HUNTER', blurb: 'Goes for the arms and legs. Takes you apart one part at a time.',
    range: 0.5, bounceAmp: 0.24, bounceHz: 0.65, aggression: 0.85, exchange: [2, 4], strike: S(0.9, 0.8, 0.7, 0.35, 0.8, 0.9, 1.35),
    defense: D(0.9, 0.7, 0.6, 0.5, 0.55, 0.55, 0.25, 0.2), counter: 0.55, trade: 0.15, clinch: 0.12, grapple: 0.2, circle: 1.0, taunt: 0.08, pressure: 0.6, special: 0.9,
    target: { head: 0.35, chest: 0.4, core: 0.4, legs: 1.2, arms: 1.1 }, guardUp: 0.25,
  },
};

export const STYLE_IDS = Object.keys(STYLES) as StyleId[];

export function isStyleId(s: unknown): s is StyleId {
  return typeof s === 'string' && s in STYLES;
}

/** a sensible style for a maker, used when nothing else says what a bot fights like (loose bots, old saves) */
export const MAKER_STYLE: Record<MakerId, StyleId> = {
  kodiak: 'brawler',
  zephyr: 'outboxer',
  talon: 'aggressor',
  volta: 'counter',
  aegis: 'counter',
  scrapyard: 'limb',
};
