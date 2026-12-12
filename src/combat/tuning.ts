/** Combat tunables in one typed table (DESIGN 3: all tunables in typed constant tables). */
export const TUNE = {
  /** global damage multiplier on top of move damage x fighter power */
  dmgScale: 1.35,
  /** heads are protected by the helmet: more HP, less damage */
  headHpMul: 2.3,
  headDmgMul: 0.6,
  /** the reactor housing is the biggest target on the bot: more HP keeps REACTOR OVERLOAD from being the default ending */
  chestHpMul: 1.85,
  /** the belly (core) collapses a bit sooner than its size suggests, so CORE COLLAPSE shows up in the ending mix */
  coreHpMul: 0.75,
  /** legs are slimmer than the torso: kicks to the shins hurt more (makes leg KOs reachable) */
  legDmgMul: 1.6,
  /** neck bolts hold: scales the detach chance of the head */
  headDetachMul: 0.3,
  /** qualifying hits (part >= 70% damaged, forceful) a part must take before a detach roll is allowed */
  headQualHits: 2,
  limbQualHits: 2,
  /** limbs come off more readily than the head, so arms / legs KOs can happen */
  limbDetachMul: 0.75,
  /** inner apothem of the ring walls (m) */
  ringApothem: 4.9,
  /** 3 rounds of 60 s with a 5 s corner break (DESIGN 7.1c) */
  rounds: 3,
  roundSeconds: 60,
  breakSeconds: 5,
  /** referee count: seconds per number, and the fastest / slowest count a bot gets up on */
  countStep: 0.56,
  inputBuffer: 0.15,
  /** crit damage multiplier */
  critMul: 1.3,
  /** a counter (hit on a bot that is mid-wind-up) */
  counterMul: 1.12,
  /** one clean blow takes at most (base + perForce * force) of the hit part's max HP (a rocked bot is easier to finish: x rockedMul) and at most totalCap of the whole bot */
  hitCapBase: 0.08,
  hitCapForce: 0.2,
  hitCapRocked: 1.35,
  hitCapTotal: 0.07,
  /** the guard of a plain block holds: block energy drain per hit is capped at this share of the max energy (guard breakers excepted) */
  blockDrainCap: 0.12,
  /** block: fraction of damage that gets through to the forearms */
  blockChip: 0.1,
  /** block: energy drained per point of absorbed damage */
  blockEnergy: 0.55,
  /** stagger when poise breaks; poise regen per second after `poiseDelay` of not being hit */
  poiseRegen: 14,
  poiseDelay: 1.4,
  /** detach: hit force needed and chance cap */
  detachForce: 0.45,
  detachChance: 0.3,
  /** a part already at 0 HP (frac 1) is very likely to come off on the next solid hit */
  deadPartDetachMul: 2.0,
  /** energy */
  dodgeCost: 12,
  specialCost: 45,
  /** reactor countdown (s) before the chest explodes */
  reactorSeconds: 1.25,
  /** extra "wow" knockback multiplier */
  kbScale: 1.0,
  /** hit-stop: ms at the heavy-hit threshold and the extra ms at full force (heavy hits only: 40..90 ms, see FightScene.impactFeel) */
  hitStopBase: 40,
  hitStopForce: 50,
  /** ring wall bounce */
  wallBounce: 0.15,
};

/** Difficulty tiers 1..5 (DESIGN 7.5). Arrays are indexed by difficulty-1. */
export const DIFFICULTY = {
  /** multiplier on the head's reaction time (ms) */
  reactMul: [2.4, 1.8, 1.35, 1.0, 0.78],
  aggression: [0.46, 0.58, 0.66, 0.76, 0.86],
  pBlock: [0.22, 0.38, 0.52, 0.64, 0.78],
  pDodge: [0.08, 0.16, 0.24, 0.32, 0.4],
  pCounter: [0.1, 0.25, 0.4, 0.55, 0.7],
  comboMax: [1, 2, 3, 3, 4],
  pSpecial: [0.15, 0.3, 0.45, 0.65, 0.85],
  /** probability that an attack string targets the opponent's weakest part */
  pWeak: [0.1, 0.2, 0.35, 0.55, 0.8],
  /** spacing noise (m) */
  spacingNoise: [0.55, 0.4, 0.28, 0.18, 0.1],
  /** damage multiplier for the AI side (assist at low tiers, bite at the top) */
  dmgMul: [0.9, 1.05, 1.08, 1.12, 1.18],
  /** global damage on both sides per tier: easy fights end by KO instead of dragging to a 90 s decision */
  tierDmg: [2.3, 1.7, 1.3, 1.15, 1.05],
};
