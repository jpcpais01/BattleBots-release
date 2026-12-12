import { clamp, hyp2, lerp } from '../anim/curves';
import { MOVES } from '../anim/library';
import type { PartTarget } from '../anim/moves';
import { specialOfMove, type SpecialDef } from '../bots/data/specials';
import type { Rng } from '../core/rng';
import type { Fighter } from './fighter';
import type { SpecialsSystem } from './specials';
import { STRIKE_IDS, type DefenseId, type FightStyle, type StrikeId } from './styles';
import type { CoachCmd, Temperament } from './temperament';
import { DIFFICULTY } from './tuning';

/**
 * One fighter's brain (DESIGN 7.1, 7.1b). It owns footwork (circling, in-and-out bounce, angle changes, pressure, cover-up), the
 * execution of a strike plan with real range checks, and the *reactions*: when the opponent commits to a strike the brain rolls an
 * answer (block, slip, duck, deflect, step back, side-step, cover, or eat it) from its style and skill, and times it from its
 * own reaction time against the strike's `timeToActive`, so late answers genuinely get hit. The FightDirector above both brains
 * decides who starts what, when; the brains never talk to the Fighter except through `Fighter.input`.
 */

const STRAIGHT = new Set(['jab', 'cross', 'uppercut', 'piston', 'tesla', 'jet', 'buzzsaw', 'parryCounter', 'sp_piston', 'sp_jet', 'sp_saw', 'sp_tesla', 'sp_knee', 'sp_flame']);
const SWING = new Set(['hook', 'roundhouse', 'haymaker', 'sp_wreck', 'sp_blade']);
/** low sweeps (nothing to slip, duck or deflect) and the floor-wide / body charges of the leg specials */
const LOW = new Set(['lowKick', 'sp_sweep']);
const AOE = new Set(['sp_quake']);
const CHARGE = new Set(['sp_ram']);
const PUNCHES = new Set(['jab', 'cross', 'hook', 'uppercut']);

/** seconds before the strike's hit window that each answer has to START to be in place (its protective window is open by then) */
const LEAD: Record<DefenseId, number> = { block: 0.07, slip: 0.085, duck: 0.1, deflect: 0.075, back: 0.09, side: 0.1, cover: 0.08, eat: 0 };

/** where in the strike the contact happens, seconds after its hit window opens (the middle of the spread: a shot at a head that moves lands late in its window) */
const CONTACT_OFF: Record<string, number> = { jab: 0.1, cross: 0.105, frontKick: 0.13, hook: 0.135, uppercut: 0.11, lowKick: 0.1, roundhouse: 0.15 };
/** the middle of each evasion's protective window, seconds after the move starts (the i-frames of the move library) */
const EVADE_MID: Partial<Record<DefenseId, number>> = { slip: 0.115, duck: 0.17, back: 0.15, side: 0.125, deflect: 0.11 };

/** seconds before the hit window opens that answer `k` has to start so that its protective window is centred on the contact of strike `id` */
function leadFor(id: string, k: DefenseId): number {
  const mid = EVADE_MID[k];
  if (mid === undefined) return LEAD[k];
  const base = id.replace('~', '');
  return Math.max(0.03, mid - (CONTACT_OFF[base] ?? (specialOfMove(base) ? 0.14 : 0.11)));
}

/** multiplier on the evasive answers against each part special (a device the defender has not seen: <1 = hard to read, >1 = a fast or slow shot that can be stepped out of) */
const SPECIAL_EVADE: Partial<Record<string, number>> = { knee: 0.6, tesla: 0.8, flame: 0.8, saw: 1.2, blade: 1.3, jet: 1.3, sweep: 1.5, ram: 1.2 };

/** can the evasive move `mv` (slipL, duck) get out of the way of strike `id`? (dodges without a list avoid everything) */
function evasionCovers(mv: string, id: string): boolean {
  const ev = MOVES[mv]?.def.evades;
  return !ev || ev.includes(id.replace('~', ''));
}

/** what follows what in a string (the first entry of a row is the most natural continuation) */
const NEXT: Record<string, StrikeId[]> = {
  '': ['jab', 'cross', 'hook', 'uppercut', 'frontKick', 'roundhouse', 'lowKick'],
  jab: ['cross', 'jab', 'hook', 'lowKick', 'uppercut', 'roundhouse', 'frontKick'],
  cross: ['hook', 'uppercut', 'jab', 'lowKick', 'roundhouse', 'frontKick'],
  hook: ['cross', 'uppercut', 'jab', 'lowKick'],
  uppercut: ['hook', 'cross', 'jab'],
  frontKick: ['jab', 'cross', 'roundhouse'],
  roundhouse: ['jab', 'cross'],
  lowKick: ['cross', 'hook', 'jab', 'roundhouse'],
};

/** the answer-to-counter table: what each evasion gets followed by */
const COUNTER_OF: Record<string, StrikeId[]> = {
  slip: ['cross', 'hook', 'jab'],
  duck: ['uppercut', 'hook', 'cross'],
  deflect: ['cross', 'jab', 'hook'],
  back: ['frontKick', 'jab', 'roundhouse'],
  side: ['hook', 'cross', 'roundhouse'],
  block: ['jab', 'cross', 'lowKick'],
};

const tier = (arr: number[], d: number): number => {
  const x = clamp(d - 1, 0, arr.length - 1);
  const i = Math.floor(x);
  return lerp(arr[i], arr[Math.min(arr.length - 1, i + 1)], x - i);
};

const moveReachCache = new Map<string, number>();
function lungeOf(id: string): number {
  let r = moveReachCache.get(id);
  if (r !== undefined) return r;
  const cm = MOVES[id];
  let lunge = 0;
  if (cm?.def.root) for (const k of cm.def.root) if ((k.z ?? 0) > 0) lunge += k.z ?? 0;
  moveReachCache.set(id, lunge);
  return lunge;
}

export type HurtMode = 'none' | 'cover' | 'retreat' | 'desperate' | 'clinch' | 'angle';

/** what a string of strikes is FOR: it decides the shots, their order and where they go */
export type PlanIntent = 'exchange' | 'measure' | 'feint' | 'bodyHead' | 'lowSlow' | 'press' | 'punish' | 'interrupt' | 'breakGuard';

interface Threat {
  id: string;
  outcome: DefenseId;
  at: number;
  activeAt: number;
  done: boolean;
  serial: number;
}

export interface BrainTelemetry {
  /** seconds of the live fight with this brain in neutral footwork and nothing happening */
  idleT: number;
  /** seconds walking forward / back / sideways / standing, summed distance to the foe (and the seconds it was sampled), guard-up seconds */
  fwdT: number;
  backT: number;
  sideT: number;
  stillT: number;
  distSum: number;
  distT: number;
  guardT: number;
  /** seconds spent essentially motionless on the feet (root speed < 0.15 m/s, no move playing): total, current run and longest run */
  staticT: number;
  staticRun: number;
  staticMax: number;
  moves: Record<string, number>;
  defenses: Record<string, number>;
  counters: number;
  feints: number;
}

export class Brain {
  readonly f: Fighter;
  readonly rng: Rng;
  /** the live style: the temperament rewrites this object in place, the brain only reads it */
  readonly style: FightStyle;
  readonly temper: Temperament;
  /** part specials gameplay (cooldowns, effects, stats); null in bare unit setups */
  specials: SpecialsSystem | null = null;
  /** 1..5, fractional */
  difficulty: number;
  foe: Brain | null = null;
  /** dev: stand still (tools) */
  paused = false;
  t = 0;
  readonly tele: BrainTelemetry = { idleT: 0, fwdT: 0, backT: 0, sideT: 0, stillT: 0, distSum: 0, distT: 0, guardT: 0, staticT: 0, staticRun: 0, staticMax: 0, moves: {}, defenses: {}, counters: 0, feints: 0 };
  /** called when this brain starts a counter-attack (the director shifts the momentum) */
  onCounter: ((b: Brain) => void) | null = null;
  /** called whenever a strike is committed (director telemetry, commentary) */
  onStrike: ((b: Brain, id: string) => void) | null = null;

  // ---- footwork
  private orbitDir = 1;
  private orbitT = 0;
  private orbitAmp = 0.7;
  private bph: number;
  private rangeNoise = 0;
  private burstT = 0;
  private burstUntil = 0;
  private burstSide = 0;
  private jitterPh: number;
  /** 0..1 pressure: how hard the brain walks the opponent down (director) */
  pressure = 0;
  /** extra aggression multiplier from the director (momentum, finish) */
  heat = 1;
  hurt: HurtMode = 'none';
  hurtUntil = 0;
  /** hold position and guard (referee count, round break) */
  holdUntil = 0;
  /** go to this point while held (neutral corner, stool) */
  goto: { x: number; z: number } | null = null;

  // ---- strike plan
  private plan: string[] = [];
  private planI = 0;
  planKind = '';
  /** what the current string is for (a range-finding jab may be thrown from the very tip of its reach and fall short) */
  private planIntent: PlanIntent = 'exchange';
  private planAt = 0;
  private planStart = 0;
  private windAt = -1;
  private pending = '';
  private pendingSerial = -1;
  private pendingT = 0;
  private lastFireT = -9;
  private recent: string[] = [];
  private planTarget: PartTarget | null = null;

  // ---- reactions
  private seenSerial = -1;
  private threat: Threat | null = null;
  private blockUntil = 0;
  private coverUntil = 0;
  private counterAt = -1;
  private counterUntil = 0;
  private counterKind = '';
  private lastAssessT = -9;
  private lastTauntT = -99;

  // ---- continuous decisions (no turns: the director only shapes the tempo, every brain decides on its own)
  /** match clock (live seconds, shared by both bots); the director sets it. `rockedUntil` of the fighters runs on it */
  clock: () => number = () => this.t;
  /** feeling-out: smaller plans, probes and jabs, no specials (set by the director for the first seconds of round 1) */
  feel = false;
  /** tempo multiplier from the director (1 = normal) */
  tempo = 1;
  /** extra urge (stalemate breaker): raises the attack rate until it runs out */
  urge = 0;
  urgeUntil = 0;
  private nextThink = 0;
  /** footwork reset after a burst: no new exchange is started on its own before this */
  private resetUntil = 0;
  /** more plans chained into the same burst */
  private burstLeft = 0;
  /**
   * the exchange (director): while the match clock is below this the bot is in a fight at close range: no footwork reset between its strings,
   * a strong urge to throw again and to answer, and it reads the foe's openings sharper. The director ends it after a few strikes of both bots
   */
  engagedUntil = 0;
  /** a return shot is due (match clock): the foe's strike was blocked or landed, the bot answers inside ~0.3-0.5 s instead of walking off */
  private replyAt = -1;
  private replyUntil = -1;
  private replyTrade = false;
  /** blocked contacts taken in a row without answering, and the clock of the last (a bot does not shell up for ever) */
  private blockRun = 0;
  private lastBlockT = -99;
  /** own strikes blocked in a row (a bot does not hammer a wall) */
  private ownBlocked = 0;
  private breakNext = false;
  /** the standing bot has played to the crowd during this count */
  private lyingShow = false;
  private prevDist = 2;
  private prevDistT = 0;
  private closing = 0;
  /** clean hits taken in a row without answering (resets when this bot throws or after a quiet spell) */
  private takenRun = 0;
  private lastTakenT = -9;
  private lastSurvivalT = -9;
  /** "I am being beaten up": clean hits taken without answering, decaying over ~6 s; a clean hit of its own halves it. Drives the adaptation (cover, get out, tie up) */
  private beatV = 0;
  private beatT = 0;
  /** guard policy: raised while the foe is in striking range, with human-ish lapses */
  private guardOn = false;
  private guardToggleAt = 0;
  private guardLapseUntil = 0;
  private planTgts: Array<PartTarget | null> = [];
  /** jab-led offence: when the last jab / front kick was thrown and when one last landed, when the last feint was thrown (match clock) */
  private lastJabT = -99;
  private lastJabLandT = -99;
  private lastFeintT = -99;
  /** the guard is held for a quarter of a second at least once it goes up (no flicker) */
  private guardHeld = false;
  private guardHoldUntil = 0;
  /** seconds both bots have been standing behind their guards at range with nothing thrown */
  private standoffT = 0;
  /** the foe was just rocked: the swarm window (match clock) */
  private swarmUntil = -1;
  /** what the foe has thrown lately (brain clock): a defender that has seen a pattern reads it earlier */
  private foeSeen: Array<{ id: string; t: number }> = [];
  /** (tools) when set, every executed answer is logged: kind, strike, seconds to its hit window, ideal lead */
  dbg: Array<[string, string, number, number]> | null = null;
  /** the answer that last made a strike miss (slip / duck / back / side) and when: it sets up the counter */
  private lastEvadeT = -99;
  /** specials are rationed: a bot picks its moment (a highlight a few times per fight), it does not spam them. The next one may start at this brain time */
  private spNextOk = 0;
  /** part specials thrown by this bot (telemetry) */
  spThrown = 0;

  constructor(f: Fighter, temper: Temperament, difficulty: number, rng: Rng) {
    this.f = f;
    this.temper = temper;
    this.style = temper.live;
    this.difficulty = clamp(difficulty, 1, 5);
    this.rng = rng;
    this.bph = rng.range(0, 6.28);
    this.spNextOk = rng.range(9, 15);
    this.jitterPh = rng.range(0, 6.28);
    this.orbitDir = rng.sign();
    this.orbitT = rng.range(0.4, 1.2);
  }

  get skill(): number {
    return (this.difficulty - 1) / 4;
  }

  get busy(): boolean {
    return this.plan.length > this.planI || this.pending !== '' || this.counterAt >= 0;
  }

  get planLen(): number {
    return this.plan.length;
  }

  get stalled(): number {
    return this.t - this.lastFireT;
  }

  /** punch reach (centre-to-centre) for the fighter */
  punchReach(): number {
    return this.f.anim.A + 0.34 + this.f.opp.radius * 0.4;
  }
  kickReach(): number {
    return this.f.anim.L + 0.5 + this.f.opp.radius * 0.3;
  }

  private reachOf(id: string): number {
    const sp = specialOfMove(id);
    if (sp) return sp.range[1];
    const kick = id === 'roundhouse' || id === 'frontKick' || id === 'lowKick';
    const base = kick ? this.kickReach() : id === 'clinchIn' ? this.f.radius + this.f.opp.radius + 0.55 : this.punchReach();
    return base + lungeOf(id) * 0.8 + 0.25 + 0.15;
  }

  reactDelay(): number {
    return (this.f.stats.reaction / 1000) * tier(DIFFICULTY.reactMul, this.difficulty) * 0.4;
  }

  // ---- director API --------------------------------------------------------------------------------------------

  /** drop everything (round start, knockdown, clinch) */
  reset(): void {
    this.plan = [];
    this.planI = 0;
    this.pending = '';
    this.threat = null;
    this.counterAt = -1;
    this.windAt = -1;
    this.blockUntil = 0;
    this.coverUntil = 0;
    this.planKind = '';
    this.burstLeft = 0;
    this.takenRun = 0;
    this.replyAt = -1;
    this.engagedUntil = 0;
  }

  /** start an exchange: a plan of `len` strikes, executed as soon as the range is right */
  attack(len: number, kind: string, opts: { feelOut?: boolean; intent?: PlanIntent } = {}): void {
    if (this.busy) return;
    this.planKind = kind;
    this.planStart = this.t;
    this.planTarget = this.chooseTarget();
    this.f.aimPref = this.planTarget;
    this.planTgts = [];
    this.planIntent = opts.intent ?? 'exchange';
    this.plan = this.makePlan(len, opts.feelOut === true, this.planIntent);
    this.jabLead();
    this.specialTarget();
    this.temper.notePlan(this.planTarget);
    this.planI = 0;
    this.windAt = -1;
    this.planAt = this.t;
  }

  /**
   * a string that opens with a power shot and nothing to set it up (a composed foe, no jab landed, no feint) gets a jab in front of it, or a front
   * kick when the foe is far: the jab finds the range and the guard, the power shot follows the one-two. A plan on an opening (the foe rocked,
   * in the recovery of its own strike) goes straight in.
   */
  private jabLead(): void {
    const plan = this.plan;
    const first = plan[0];
    if (!first || (first !== 'cross' && first !== 'hook' && first !== 'uppercut' && first !== 'roundhouse' && first !== 'lowKick')) return;
    if (this.planKind === 'rush' || !this.armOk()) return;
    const su = this.readSetup();
    if (!this.rng.chance(clamp(0.8 * (1 - su) * (first === 'lowKick' ? 0.5 : 1), 0, 0.75))) return;
    const f = this.f;
    const far = f.opponentDist > this.punchReach() + 0.1 && f.legUsable(0) && f.legUsable(1) && this.rng.chance(0.4);
    plan.unshift(far ? 'frontKick' : 'jab');
    if (this.planTgts.length) this.planTgts.unshift('head');
  }

  /** a special plan has its own target: the sweep goes low, the knee and the arc go for the head */
  private specialTarget(): void {
    const sp = this.plan.length === 1 ? specialOfMove(this.plan[0]) : null;
    if (!sp) return;
    const pref: PartTarget | null = sp.id === 'sweep' || sp.id === 'flame' || sp.id === 'blade' ? 'legs' : sp.id === 'knee' || sp.id === 'tesla' ? 'head' : this.planTarget;
    this.planTarget = pref;
    this.f.aimPref = pref;
  }

  /** a single probing step: a feint that makes the opponent show a reaction, optionally followed by the real strike */
  probe(real: boolean): void {
    if (this.busy) return;
    this.planKind = 'probe';
    this.planIntent = 'feint';
    this.planStart = this.t;
    this.planTarget = null;
    this.f.aimPref = null;
    const real1 = this.pickStrike('', true);
    this.plan = real ? ['feintJab', real1] : ['feintJab'];
    this.planI = 0;
    this.windAt = -1;
    this.planAt = this.t;
    this.tele.feints++;
  }

  endPlan(): void {
    this.plan = [];
    this.planI = 0;
    this.pending = '';
    this.windAt = -1;
    this.planKind = '';
  }

  /** the director tells the brain how its last strike resolved */
  onResult(kind: 'hit' | 'block' | 'parry'): void {
    if (kind === 'hit') {
      this.beatV = this.beat * 0.5;
      this.beatT = this.t;
      const last = this.recent[this.recent.length - 1];
      if (last === 'jab' || last === 'frontKick') this.lastJabLandT = this.clock();
    }
    this.ownBlocked = kind === 'block' ? this.ownBlocked + 1 : 0;
    if (kind === 'parry') this.endPlan();
    else if (kind === 'block' && this.ownBlocked >= 3) {
      // three shots into the same guard: stop hammering the wall, step off the line and look for a way round it (low, feint, grab, special)
      this.ownBlocked = 0;
      this.endPlan();
      this.breakNext = true;
      this.burstUntil = this.t + 0.4;
      this.burstSide = this.orbitDir;
      this.tele.defenses.rerouteWall = (this.tele.defenses.rerouteWall ?? 0) + 1;
    } else if (kind === 'block' && this.planI < this.plan.length) {
      // the string goes on round the guard: mostly it carries on (low kick / body shot), now and then it is called off
      if (!this.rng.chance(0.72 + 0.15 * this.style.aggression * this.heat)) this.endPlan();
      else this.reroute();
    }
  }

  /**
   * the foe's strike was blocked by this bot (`block`) or landed on it (`hit`): the answer is due soon (inside ~0.3-0.5 s), the bot does not
   * walk off into a reset. A bot that has shelled up behind the guard for two or three blocked shots answers for sure, or ties up / steps off.
   */
  returnFire(kind: 'hit' | 'block', delay: number): void {
    if (this.hurt !== 'none') return;
    const clk = this.clock();
    const st = this.style;
    if (kind === 'block') {
      this.blockRun = clk - this.lastBlockT < 2.6 ? this.blockRun + 1 : 1;
      this.lastBlockT = clk;
    } else this.blockRun = 0;
    if (this.blockRun >= 3 && this.rng.chance(0.45)) {
      // three blocked shots without a word: tie up the attacker or get off the line instead of sitting behind the guard
      this.blockRun = 0;
      this.setHurt(this.rng.chance(0.5 + 0.5 * st.clinch) && this.armOk() ? 'clinch' : 'angle', 1.0);
      this.tele.defenses.shellBreak = (this.tele.defenses.shellBreak ?? 0) + 1;
      return;
    }
    const p = clamp(0.3 + 0.38 * st.aggression + 0.4 * st.trade + 0.25 * this.skill + (kind === 'block' ? 0.12 : -0.08) + (this.blockRun >= 2 ? 0.55 : 0), 0.3, 0.95);
    if (!this.rng.chance(p)) return;
    this.replyAt = clk + delay + this.rng.range(0, 0.1) + (1 - this.skill) * 0.08;
    this.replyUntil = this.replyAt + (kind === 'hit' ? 1.0 : 0.7);
    this.replyTrade = this.rng.chance(0.2 + 0.7 * st.trade);
  }

  /** the exchange is over for now: footwork, feints, a breather (1-2.5 s) before the next one */
  breakOff(secs: number): void {
    this.engagedUntil = 0;
    this.replyAt = -1;
    this.burstLeft = 0;
    this.resetUntil = Math.max(this.resetUntil, this.t + secs);
  }

  private replyCheck(dist: number): void {
    const f = this.f;
    const o = f.opp;
    const clk = this.clock();
    if (clk > this.replyUntil) {
      this.replyAt = -1;
      return;
    }
    if (clk < this.replyAt || this.hurt !== 'none' || !f.canAct || this.planActive) return;
    if (f.state === 'move') {
      const k = f.runner.cm?.def.kind;
      if (k !== 'defense' && k !== 'dodge') return;
    } else if (f.state !== 'idle') return;
    if (o.state === 'down' || o.state === 'ko' || o.state === 'clinch' || !(f.armUsable(0) || f.armUsable(1)) || f.energy < 6) {
      this.replyAt = -1;
      return;
    }
    // the foe is still in the middle of its string: a bot that is not looking to trade keeps the guard up until the gap
    if (o.attacking && !this.replyTrade) return;
    this.replyAt = -1;
    if (dist > this.reachOf('cross') + 0.9) return;
    const r = this.rng.next();
    this.attack(r < 0.4 ? 1 : r < 0.8 ? 2 : 3, 'counter', { intent: 'exchange' });
    this.tele.defenses.reply = (this.tele.defenses.reply ?? 0) + 1;
  }

  /** a shot was blocked: the rest of the string does not repeat it into the same guard, it goes round (low kick, body shot, or a feint) */
  private reroute(): void {
    const f = this.f;
    const i = this.planI;
    const next = this.plan[i];
    if (!next || specialOfMove(next) || next === 'clinchIn' || next === 'feintJab') return;
    const r = this.rng.next();
    while (this.planTgts.length <= i) this.planTgts.push(this.planTarget);
    if (r < 0.4 && f.legUsable(0) && f.legUsable(1) && next !== 'lowKick') {
      this.plan[i] = 'lowKick';
      this.planTgts[i] = 'legs';
    } else if (r < 0.8 && this.armOk() && next !== 'uppercut') {
      this.plan[i] = this.rng.chance(0.6) ? 'uppercut' : 'hook';
      this.planTgts[i] = this.rng.chance(0.5) ? 'core' : 'chest';
    }
  }

  /**
   * this bot took a clean hit. Returns true when it has eaten two in a row without answering: it must stop standing there and get out of the
   * way (the director picks the survival behaviour: cover, angle off, clinch, fire back)
   */
  noteTaken(): boolean {
    this.takenRun = this.t - this.lastTakenT < 1.6 ? this.takenRun + 1 : 1;
    this.lastTakenT = this.t;
    this.beatV = this.beat + 1;
    this.beatT = this.t;
    // two in a row, or the third clean hit within a few seconds without an answer: stop standing there
    if ((this.takenRun >= 2 && this.t - this.lastSurvivalT > 0.9) || (this.beatV >= 2.6 && this.t - this.lastSurvivalT > 2.4)) {
      this.lastSurvivalT = this.t;
      this.takenRun = 0;
      return true;
    }
    return false;
  }

  /** how badly the bot is being beaten up right now (0 = fine, 3+ = three clean hits without an answer in the last seconds) */
  get beat(): number {
    return this.beatV * Math.exp(-(this.t - this.beatT) / 6);
  }

  /** the opponent is about to commit to `id` and will be in its hit window in `activeIn` seconds */
  alert(id: string, activeIn: number): void {
    this.assess(id, activeIn, -1);
  }

  // ---- main update ---------------------------------------------------------------------------------------------

  update(dt: number): void {
    const f = this.f;
    const inp = f.input;
    inp.fwd = 0;
    inp.side = 0;
    inp.block = false;
    inp.cover = false;
    if (this.paused) return;
    if (f.locked || !f.fightLive || f.state === 'ko') {
      this.tele.staticRun = 0;
      return;
    }
    this.t += dt;
    const o = f.opp;
    const dist = f.opponentDist;
    if (f.state === 'stun' || f.state === 'stagger' || f.state === 'down' || f.state === 'zapped' || f.state === 'clinch') {
      this.tele.staticRun = 0;
      if (this.plan.length) this.endPlan();
      this.threat = null;
      this.counterAt = -1;
      return;
    }

    // perceive a strike that started without a warning
    if (o.attacking && o.runner.serial !== this.seenSerial) {
      this.seenSerial = o.runner.serial;
      const cm = o.runner.cm;
      if (cm) this.noteFoeStrike(cm.id.replace('~', ''));
      if (cm && dist < this.reachOfFoe(cm.id) + 0.7 && !(this.threat && !this.threat.done && this.threat.id === cm.id && this.t - this.lastAssessT < 0.5)) {
        let tta = o.timeToActive;
        // moves without a hit sphere (the Earthquake) report their impact moment through the specials system
        if (!Number.isFinite(tta)) tta = this.specials?.impactIn(o) ?? Infinity;
        if (Number.isFinite(tta)) this.assess(cm.id, tta, o.runner.serial);
      }
    }
    if (this.threat && this.threat.serial < 0 && o.runner.serial !== this.seenSerial) this.threat.serial = o.runner.serial;
    this.executeThreat();
    // every brain decides on its own, all the time: openings, counters, interrupts, setups (no turns)
    if (this.hurt === 'none' && this.t >= this.holdUntil) this.think(dist);
    const guard = this.t < this.blockUntil;
    if (guard) inp.block = true;
    if (this.t < this.coverUntil) inp.cover = true;

    let fwd = 0;
    let side = 0;
    const lying = o.state === 'down' || o.state === 'ko';
    if (!lying) this.lyingShow = false;
    if (this.t < this.holdUntil || lying) {
      // referee's count / round break: walk to the point, then bounce on the spot with the guard up
      const g = this.goto;
      if (g) {
        const d = this.towards(g.x, g.z, 0.9);
        fwd = d.fwd;
        side = d.side;
      }
      if (!g || hyp2(g.x - f.x, g.z - f.z) < 0.25) {
        fwd = Math.sin(this.t * 3.2 + this.jitterPh) * 0.22;
        side = Math.sin(this.t * 1.9 + this.jitterPh) * 0.25;
        // at the neutral spot the standing bot bounces on its toes and, once, plays to the crowd (a flex, a shake of the shoulders) while the count runs
        if (lying && !this.lyingShow && f.state === 'idle' && this.rng.chance(0.03)) {
          this.lyingShow = true;
          f.input.move = this.rng.chance(0.6) ? 'tauntFlex' : 'shakeOff';
        }
      }
      if (lying && this.plan.length) this.endPlan();
    } else if (this.hurt !== 'none' && this.t < this.hurtUntil && !this.planActive) {
      const m = this.hurtMove(dist);
      fwd = m.fwd;
      side = m.side;
    } else if (this.plan.length > this.planI || this.pending) {
      const m = this.runPlan(dist);
      fwd = m.fwd;
      side = m.side;
    } else {
      const m = this.neutral(dist);
      fwd = m.fwd;
      side = m.side;
    }
    if (this.hurt !== 'none' && this.t >= this.hurtUntil) this.hurt = 'none';

    // wall avoidance: steer toward the ring centre when close to the ropes (never while deliberately cornering the opponent)
    const rad = hyp2(f.x, f.z);
    if (rad > 3.3) {
      const k = clamp((rad - 3.3) / 1.2, 0, 1) * (this.plan.length > this.planI ? 0.35 : 0.8);
      const cx = -f.x / rad;
      const cz = -f.z / rad;
      const sy = Math.sin(f.yaw);
      const cy = Math.cos(f.yaw);
      const lx = cx * cy - cz * sy;
      const lz = cx * sy + cz * cy;
      fwd = fwd * (1 - k) + lz * k;
      side = side * (1 - k) + lx * k;
    }
    // the guard is the default of a bot that is within striking range and not punching
    if (!guard && !inp.cover && this.guardPolicy(dist, fwd, side)) inp.block = true;
    // a guard that goes up stays up for a quarter of a second at least (the input does not flicker frame to frame); a string being thrown releases it at once
    if (inp.block || inp.cover) {
      if (!this.guardHeld) {
        this.guardHeld = true;
        this.guardHoldUntil = this.t + 0.25 + this.rng.next() * 0.1;
      }
    } else if (this.guardHeld) {
      if (this.t < this.guardHoldUntil && !this.planActive && this.counterAt < 0 && (f.state === 'idle' || f.blocking || this.inGuardMove()) && !lying && o.state !== 'clinch' && (f.armUsable(0) || f.armUsable(1)) && f.energy > 6) inp.block = true;
      else this.guardHeld = false;
    }
    // both bots stand behind their guards at range and nothing is thrown: counted for the stand-off breaker (think)
    if (f.blocking && o.blocking && !this.busy && !(this.foe?.busy ?? false) && dist < this.reachOf('cross') + 1.3) this.standoffT += dt;
    else this.standoffT = 0;
    if (f.state === 'idle' && fwd * fwd + side * side < 0.01 && !guard) this.tele.idleT += dt;
    inp.fwd = clamp(fwd, -1, 1);
    inp.side = clamp(side, -1, 1);
    this.telemetry(dt, dist);
  }

  private telemetry(dt: number, dist: number): void {
    const f = this.f;
    const T = this.tele;
    const inp = f.input;
    if (Math.abs(inp.side) > 0.2 && Math.abs(inp.side) >= Math.abs(inp.fwd)) T.sideT += dt;
    else if (inp.fwd > 0.2) T.fwdT += dt;
    else if (inp.fwd < -0.2) T.backT += dt;
    else T.stillT += dt;
    T.distSum += dist * dt;
    T.distT += dt;
    if (inp.block || inp.cover) T.guardT += dt;
    const sp = hyp2(f.anim.root.vx, f.anim.root.vz);
    // (a bot waiting out the referee's count or the corner break is not a feel-out: the stance bounce carries it)
    if (f.state === 'idle' && sp < 0.15 && this.t >= this.holdUntil && f.opp.state !== 'down' && f.opp.state !== 'ko') {
      T.staticT += dt;
      T.staticRun += dt;
      if (T.staticRun > T.staticMax) T.staticMax = T.staticRun;
    } else T.staticRun = 0;
  }

  private reachOfFoe(id: string): number {
    const o = this.f.opp;
    const sp = specialOfMove(id);
    if (sp) return sp.range[1] + 0.5;
    const kick = id === 'roundhouse' || id === 'frontKick' || id === 'lowKick';
    return (kick ? o.anim.L + 0.5 : o.anim.A + 0.34) + this.f.radius * 0.4 + lungeOf(id) * 0.8 + 0.4;
  }

  /** local-frame move command toward a world point */
  private towards(x: number, z: number, speed: number): { fwd: number; side: number } {
    const f = this.f;
    const dx = x - f.x;
    const dz = z - f.z;
    const d = hyp2(dx, dz);
    if (d < 0.05) return tmp0(0, 0);
    const c = Math.cos(f.yaw);
    const s = Math.sin(f.yaw);
    const k = speed * clamp(d / 0.7, 0.3, 1);
    return tmp0(((dx * s + dz * c) / d) * k, ((dx * c - dz * s) / d) * k);
  }

  // ---- guard ----------------------------------------------------------------------------------------------------------------------

  /** after a defended strike the bot stays braced for the rest of the string (the next shot comes faster than a reaction) */
  private brace(secs: number): void {
    if (!this.rng.chance(0.45 + 0.5 * this.skill)) return;
    this.guardOn = true;
    this.guardToggleAt = this.t + secs;
    this.guardLapseUntil = 0;
  }

  /**
   * The guard is the default of a bot that is inside striking range and not punching: hands up while it circles, with the lapses of a real
   * fighter (a skilled, cautious bot rarely drops them; it always drops them while it throws and for a moment after). A strike meets whatever
   * the guard is doing at contact, nothing is decided in advance.
   */
  /** the block / cover move is playing (the guard is going up or held) */
  private inGuardMove(): boolean {
    const f = this.f;
    if (f.state !== 'move') return false;
    const id = f.runner.cm?.def.id;
    return id === 'block' || id === 'cover';
  }

  private guardPolicy(dist: number, fwd: number, side: number): boolean {
    const f = this.f;
    const o = f.opp;
    if (this.planActive || this.counterAt >= 0) return false;
    if (!(f.armUsable(0) || f.armUsable(1)) || f.energy < 6) return false;
    if (o.state === 'down' || o.state === 'ko' || o.state === 'clinch') return false;
    // (the block move is "not blocking" for its first frames: it is still the guard going up, not another action)
    if (f.state !== 'idle' && !f.blocking && !this.inGuardMove()) return false;
    const danger = Math.max(this.reachOfFoe('cross'), this.reachOfFoe('roundhouse') * 0.9) + 0.45;
    if (dist > danger) {
      this.guardOn = false;
      return false;
    }
    // walking in or out fast (or a lateral burst) takes the hands off the guard: the block move slows the feet
    // the foe is winding up / stepping in for a shot: a bot that reads the shoulders gets the hands up first
    const winding = !!this.foe && this.foe.planActive && this.rng.chance(0.35 + 0.6 * this.skill);
    const immediate = dist < this.reachOfFoe('jab') + 0.1;
    if (!immediate && !winding && (Math.abs(fwd) > 0.75 || this.t < this.burstUntil)) return false;
    void side;
    if (this.t < this.guardLapseUntil && !winding) return false;
    if (this.t >= this.guardToggleAt || (winding && !this.guardOn)) {
      const st = this.style;
      const disc = clamp(0.7 + 0.3 * this.skill + 0.5 * st.guardUp + (this.takenRun > 0 ? 0.18 : 0) + (o.attacking ? 0.2 : 0) + (winding ? 0.35 : 0), 0.25, 0.97);
      this.guardOn = this.rng.chance(disc);
      this.guardToggleAt = this.t + this.rng.range(0.3, 0.8);
    }
    return this.guardOn;
  }

  // ---- footwork -------------------------------------------------------------------------------------------------

  private neutral(dist: number): { fwd: number; side: number } {
    const f = this.f;
    const st = this.style;
    const o = f.opp;
    const pr = this.punchReach();
    if (this.t >= this.orbitT) {
      this.orbitT = this.t + this.rng.range(0.8, 2.4) / (0.55 + 0.5 * st.circle);
      if (this.rng.chance(0.55)) this.orbitDir = -this.orbitDir;
      this.orbitAmp = this.rng.range(0.4, 0.95);
      this.rangeNoise = this.rng.range(-0.12, 0.14) + (1 - this.skill) * this.rng.range(-0.25, 0.25);
    }
    // the orbit prefers the direction that leads away from the wall
    const rad = hyp2(f.x, f.z);
    if (rad > 3.2) {
      const sy = Math.sin(f.yaw);
      const cy = Math.cos(f.yaw);
      const lx = (-f.x * cy + f.z * sy) / rad;
      if (lx * this.orbitDir < -0.2) this.orbitDir = lx >= 0 ? 1 : -1;
    }
    // quick lateral burst (angle change / pivot) now and then
    if (this.t >= this.burstT) {
      this.burstT = this.t + this.rng.range(2.4, 5.5);
      this.burstUntil = this.t + this.rng.range(0.28, 0.5);
      this.burstSide = this.orbitDir * this.rng.pick([1, 1, -1]);
    }
    const bursting = this.t < this.burstUntil;
    let gap = pr + st.range + st.bounceAmp * Math.sin(this.bph + this.t * Math.PI * 2 * st.bounceHz) + this.rangeNoise;
    gap -= this.pressure * (0.25 + 0.3 * this.pressure);
    // never closer than shoulder to shoulder plus a forearm: inside that the guards overlap and nothing can be thrown
    const personal = f.radius + o.radius + 0.32;
    if (gap < personal) gap = personal;
    // after a burst the bot steps out and moves on its feet before the next one
    const resetting = this.t < this.resetUntil;
    if (resetting) gap += 0.3 * (1 - this.pressure);
    let fwd = clamp((dist - gap) * 2.1, -1, 1);
    // never stand still: a small in-and-out sway on top
    fwd += Math.sin(this.t * 3.3 + this.jitterPh) * 0.16;
    let side = this.orbitDir * this.orbitAmp * clamp(st.circle * 0.85, 0.2, 1.3) * (resetting ? 1.3 : 1);
    if (bursting) {
      side = this.burstSide * 0.95;
      fwd = fwd * 0.5 - 0.1;
    }
    // pressure: cut the ring off, step to the side the opponent is escaping to
    if (this.pressure > 0.2 && o.state !== 'ko') {
      const orad = hyp2(o.x, o.z);
      // walk him down to punching range, not into his chest
      if (dist > personal + 0.1) fwd = Math.max(fwd, clamp((dist - Math.max(pr - 0.05, personal)) * 2.6, 0.2, 1) * (0.5 + 0.5 * this.pressure));
      if (orad > 3.0) side *= 0.55;
    }
    if (this.f.hpPct() < 0.3 && this.pressure < 0.3) fwd -= 0.15;
    return tmp0(fwd, side);
  }

  /** the survival behaviour starts: cover, retreat, angle off the line, clinch or fire back */
  setHurt(mode: HurtMode, secs: number): void {
    this.hurt = mode;
    this.hurtUntil = this.t + secs;
    this.angleDone = false;
    this.reset();
  }
  private angleDone = false;

  /** the movement of a hurt bot: cover up and back off, step off the line, clinch, or swing wildly */
  private hurtMove(dist: number): { fwd: number; side: number } {
    const f = this.f;
    const o = f.opp;
    const pr = this.punchReach();
    const guard = this.hurt === 'cover' || this.hurt === 'retreat' || this.hurt === 'angle';
    if (guard && f.energy > 4 && (f.armUsable(0) || f.armUsable(1))) {
      if (this.hurt === 'cover') this.coverUntil = Math.max(this.coverUntil, this.t + 0.12);
      else this.blockUntil = Math.max(this.blockUntil, this.t + 0.12);
    }
    // a hurt bot still answers the foe's mistakes: a whiffed strike next to it draws a quick shot back
    if (guard && f.canAct && (o.recovering || o.state === 'stun') && dist < this.reachOf('cross') && this.rng.chance(0.05 + 0.1 * this.skill + 0.12 * this.style.trade + (this.clock() < this.engagedUntil ? 0.06 : 0))) {
      this.hurt = 'none';
      this.attack(this.rng.int(1, 2), 'counter', { intent: 'punish' });
      this.tele.counters++;
      return tmp0(0, 0);
    }
    if (this.hurt === 'clinch') {
      if (f.canAct && f.state === 'idle' && dist < this.reachOf('clinchIn') - 0.1 && f.resolveCmd('clinchIn')) {
        f.input.move = 'clinchIn';
        this.hurt = 'none';
        return tmp0(0, 0);
      }
      return tmp0(0.9, this.orbitDir * 0.2);
    }
    if (this.hurt === 'desperate') {
      if (!this.busy && f.canAct && dist < this.reachOf('hook') && f.state === 'idle') this.attack(this.rng.int(2, 3), 'rush', { intent: 'press' });
      return tmp0(dist > pr - 0.05 ? 0.8 : 0, this.orbitDir * 0.25);
    }
    const rad = hyp2(f.x, f.z);
    if (this.hurt === 'angle') {
      // off the line: a quick side step (its i-frames dodge what is already on the way), then the guard and the feet keep circling away
      if (!this.angleDone && f.canAct && f.energy > 12 && dist < pr + 1.2) {
        this.angleDone = true;
        f.input.move = this.rng.chance(0.5) ? 'dodgeL' : 'dodgeR';
        return tmp0(0, 0);
      }
      let side = this.orbitDir * 0.9;
      if (rad > 2.8) {
        const sy = Math.sin(f.yaw);
        const cy = Math.cos(f.yaw);
        side = ((-f.x * cy + f.z * sy) / rad) * 0.9;
      }
      return tmp0(dist < pr + 0.5 ? -0.3 : 0, side);
    }
    // away from the opponent, angled toward the middle of the ring
    let side = this.orbitDir * 0.55;
    if (rad > 2.4) {
      const sy = Math.sin(f.yaw);
      const cy = Math.cos(f.yaw);
      side = ((-f.x * cy + f.z * sy) / rad) * 0.8;
    }
    return tmp0(dist < pr + 1.0 ? -0.75 : -0.1, side);
  }

  /** cancel the footwork reset (the director wants action now) */
  resetUntilClear(): void {
    this.resetUntil = 0;
    this.nextThink = Math.min(this.nextThink, this.t + 0.05);
  }

  /**
   * the foe was just rocked (stagger): swarm it. The bot closes in at once and throws a heavy string inside about a second (a window of `secs`)
   * instead of waiting for its next decision tick or a footwork reset to run out
   */
  swarm(secs: number): void {
    this.swarmUntil = this.clock() + secs;
    this.resetUntil = 0;
    this.replyAt = -1;
    this.engagedUntil = Math.max(this.engagedUntil, this.clock() + secs);
    this.nextThink = Math.min(this.nextThink, this.t + 0.02);
  }

  /** press the advantage (a big shot landed): no footwork reset, the next string comes straight away */
  press(secs: number): void {
    this.resetUntil = 0;
    this.burstLeft = Math.max(this.burstLeft, 1);
    this.urge = 2.2;
    this.urgeUntil = this.clock() + secs;
    this.nextThink = Math.min(this.nextThink, this.t + 0.1);
  }

  /**
   * the corner yelled: the order shapes the temperament over the next seconds (temperament.ts), and the brain reacts right away so it is seen at once:
   * "attack" cancels the footwork reset and starts the next string, "defend" puts the guard up and holds off new exchanges, "special" opens the ration
   * (the bot saves its energy for it), a target order makes the next plan aim there
   */
  coached(cmd: CoachCmd): void {
    this.nextThink = Math.min(this.nextThink, this.t + 0.05);
    switch (cmd) {
      case 'attack':
        this.resetUntil = 0;
        this.press(2.4);
        break;
      case 'defend':
        this.guardOn = true;
        this.guardToggleAt = this.t + 2.6;
        this.guardLapseUntil = 0;
        this.blockUntil = Math.max(this.blockUntil, this.t + 1.1);
        this.resetUntil = Math.max(this.resetUntil, this.t + 2.2);
        this.urge = 0;
        break;
      case 'special':
        this.spNextOk = Math.min(this.spNextOk, this.t);
        this.saveCool = 0;
        break;
      default:
        break;
    }
  }

  /** showboat / reset gestures, requested by the director when the moment fits */
  gesture(kind: 'taunt' | 'shake'): boolean {
    const f = this.f;
    if (f.state !== 'idle' || this.busy || this.t - this.lastTauntT < 6) return false;
    this.lastTauntT = this.t;
    if (kind === 'shake') f.input.move = 'shakeOff';
    else f.input.move = this.rng.pick(['tauntFlex', 'tauntBeckon', 'tauntWag', 'tauntChest', 'tauntShake', 'tauntPoint']);
    return true;
  }

  // ---- strike plans ---------------------------------------------------------------------------------------------

  private chooseTarget(): PartTarget | null {
    const f = this.f;
    const o = f.opp;
    const st = this.style.target;
    // (the arms are never a goal: a shot caught on a forearm is a partial block that does half damage and cannot drop a bot)
    const keys: PartTarget[] = ['head', 'chest', 'core', 'legs'];
    let best: PartTarget | null = null;
    let total = 0;
    const w: number[] = [];
    for (const k of keys) {
      let v = st[k] ?? 0.3;
      const frac = k === 'head' ? o.partFrac('head') : k === 'chest' ? o.partFrac('chest') : k === 'core' ? o.partFrac('core') : k === 'legs' ? Math.max(o.detached.legL ? 0 : o.partFrac('legL'), o.detached.legR ? 0 : o.partFrac('legR')) : Math.max(o.detached.armL || o.hp.armL <= 0 ? 0 : o.partFrac('armL'), o.detached.armR || o.hp.armR <= 0 ? 0 : o.partFrac('armR'));
      if (k === 'head') v *= 0.8;
      else if (k === 'core') v *= 1.25;
      v *= 1 + this.skill * 2.2 * frac;
      if (k === 'legs' && (o.detached.legL || o.detached.legR)) v *= 0.3;
      // the finisher's instinct: a dead head (0 HP) is one solid shot from coming off
      if (k === 'head' && frac >= 0.999 && !o.detached.head) v *= 2.2;
      w.push(v);
      total += v;
    }
    let r = this.rng.next() * total * 1.25;
    for (let i = 0; i < keys.length; i++) {
      r -= w[i];
      if (r <= 0) {
        best = keys[i];
        break;
      }
    }
    return best;
  }

  /** setup level used by the strike picker (set per pick: the first shot of a string reads the foe, the following ones read what the string has done) */
  private setupLevel = 0;

  /**
   * How well the foe is set up for a power shot right now (0 = composed, guard up, nothing going on .. 1 = rocked / helpless): a jab that
   * just landed, a feint that pulled the guard, a foe in the recovery of its own strike (a whiff most of all), a rocked or hurt foe.
   */
  private readSetup(): number {
    const o = this.f.opp;
    const clk = this.clock();
    if (o.state === 'stagger' || o.state === 'stun' || o.state === 'zapped' || this.foeRocked()) return 1;
    let s = 0;
    if (o.recovering) s = o.runner.hitConnected ? 0.55 : 0.95;
    if (clk - this.lastJabLandT < 1.5) s = Math.max(s, 0.8);
    else if (clk - this.lastJabT < 1.0) s = Math.max(s, 0.45);
    if (clk - this.lastFeintT < 1.3 && o.blocking) s = Math.max(s, 0.7);
    if (o.hpPct() < 0.28) s = Math.max(s, 0.6);
    if (o.attacking) s = Math.max(s, 0.3);
    return s;
  }

  private strikeWeight(id: StrikeId, dist: number): number {
    const f = this.f;
    let w = this.style.strike[id];
    const kick = id === 'frontKick' || id === 'roundhouse' || id === 'lowKick';
    if (kick) {
      if (!f.legUsable(0) || !f.legUsable(1)) return 0;
      if (dist > this.kickReach() + 0.6) return 0;
      if (dist < this.punchReach() - 0.3 && id !== 'lowKick') w *= 0.35;
    } else {
      if (!f.armUsable(0) && !f.armUsable(1)) return 0;
      if (dist > this.punchReach() + 1.1) w *= 0.3;
    }
    if (id === 'uppercut' && dist > this.punchReach() + 0.2) w *= 0.4;
    // targets pull their strikes
    if (this.planTarget === 'legs') w *= id === 'lowKick' ? 3.2 : kick ? 1.4 : 0.8;
    else if (this.planTarget === 'head') w *= id === 'hook' || id === 'jab' || id === 'cross' || id === 'roundhouse' ? 1.35 : 1;
    else if (this.planTarget === 'core' || this.planTarget === 'chest') w *= id === 'uppercut' || id === 'frontKick' || id === 'hook' ? 1.5 : 1;
    // jab-led offence: the jab (and the front kick from range) finds the distance and sets up; the power shots need a setup (the foe's guard
    // open, recovering or rocked, a jab that just landed) or an opening
    const su = this.setupLevel;
    if (id === 'jab') w *= 1 + 2.4 * (1 - su);
    else if (id === 'frontKick') w *= dist > this.punchReach() + 0.05 ? 1 + 1.3 * (1 - su) : 0.7;
    else if (id === 'cross' || id === 'hook' || id === 'uppercut' || id === 'roundhouse') w *= 0.28 + 1.15 * su;
    else if (id === 'lowKick' && this.planTarget !== 'legs') w *= 0.55;
    // variety: the more recently thrown, the less likely
    let seen = 0;
    for (let i = this.recent.length - 1, n = 0; i >= 0 && n < 6; i--, n++) if (this.recent[i] === id) seen++;
    w *= Math.pow(0.5, seen);
    if (f.energy < f.energyMax * 0.22 && (kick || id === 'uppercut')) w *= 0.4;
    return w;
  }

  private pickStrike(prev: string, feel: boolean, power = false): StrikeId {
    const dist = this.f.opponentDist;
    const row = NEXT[prev] ?? NEXT[''];
    // the first shot reads the foe; inside a string the shot after a jab / feint is the power shot of the one-two, later ones are mixed
    let su = this.readSetup();
    if (prev === 'jab' || prev === 'frontKick' || prev === 'feintJab') su = Math.max(su, 0.68);
    else if (prev) su = Math.max(su, 0.48);
    this.setupLevel = su;
    let total = 0;
    const w: number[] = [];
    for (let i = 0; i < row.length; i++) {
      let v = this.strikeWeight(row[i], dist) * (1 + (row.length - i) * 0.12);
      if (feel && (row[i] === 'uppercut' || row[i] === 'hook')) v *= 0.35;
      // power shots at a foe that is hurt or cornered: the heavy punches and kicks, not the jab
      if (power) v *= row[i] === 'jab' ? 0.35 : row[i] === 'cross' || row[i] === 'hook' || row[i] === 'uppercut' || row[i] === 'roundhouse' ? 1.5 : 1;
      w.push(v);
      total += v;
    }
    if (total <= 0) return 'jab';
    let r = this.rng.next() * total;
    for (let i = 0; i < row.length; i++) {
      r -= w[i];
      if (r <= 0) return row[i];
    }
    return row[0];
  }

  /** may a plain exchange carry a special? Not in the opening seconds, and a bot that is not itself in trouble */
  private specialOk(): boolean {
    if (this.temper.has('special') || this.temper.desperation > 0.4) return true;
    return this.t > 9 && this.rng.chance(0.4);
  }

  private makePlan(len: number, feel: boolean, intent: PlanIntent): string[] {
    const out: string[] = [];
    const f = this.f;
    const rng = this.rng;
    const dist = f.opponentDist;
    // a part special is a plan of its own (it cannot be chained into a string): it needs an opening (the foe is hurt, reeling, cornered, or
    // sitting behind its guard), never the first seconds of a round
    if (!feel && this.t > 4) {
      const mode = intent === 'punish' || intent === 'press' ? 'punish' : intent === 'breakGuard' ? 'plan' : intent === 'exchange' && this.specialOk() ? 'plan' : null;
      const spc = mode ? this.pickSpecial(feel, mode) : null;
      if (spc) {
        out.push(spc.move);
        return out;
      }
    }
    const legs = f.legUsable(0) && f.legUsable(1);
    const pr = this.punchReach();
    const tg = this.planTgts;
    const pick = (prev: string, power = false): StrikeId => {
      const id = this.pickStrike(prev, feel, power);
      return id;
    };
    switch (intent) {
      case 'measure': {
        // a jab (or a front kick from far out) to find the range
        const kick = legs && dist > pr + 0.45 && rng.chance(0.35) && this.strikeWeight('frontKick', dist) > 0;
        out.push(kick ? 'frontKick' : 'jab');
        if (len > 1 && !kick && this.armOk()) out.push(rng.chance(0.5) ? 'jab' : 'cross');
        tg.push('head', 'head');
        return out;
      }
      case 'feint': {
        // a feint makes the foe show its reaction, then the real shot goes where the guard just left
        const real = rng.pick(['cross', 'hook', 'cross', 'uppercut']) as StrikeId;
        out.push('feintJab', real);
        tg.push(null, rng.chance(0.6) ? 'head' : 'chest');
        this.tele.feints++;
        if (len > 2 && this.armOk()) {
          out.push(pick(real));
          tg.push('head');
        }
        return out;
      }
      case 'bodyHead': {
        // body first (the guard comes down), then the head
        out.push(rng.chance(0.4) ? 'jab' : rng.chance(0.5) ? 'uppercut' : 'hook', rng.chance(0.55) ? 'hook' : 'cross');
        tg.push(rng.chance(0.5) ? 'core' : 'chest', 'head');
        if (len > 2) {
          out.push('cross');
          tg.push('head');
        }
        return out;
      }
      case 'lowSlow': {
        if (!legs) break;
        // a low kick to slow the legs, then the hands over the top
        out.push('lowKick', 'cross');
        tg.push('legs', 'head');
        if (len > 2) {
          out.push('hook');
          tg.push('head');
        }
        return out;
      }
      case 'breakGuard': {
        // the foe is behind its guard: a low kick goes under it, a feint pulls it up, a heavy shot drains it, a grab goes round it
        const r = rng.next();
        if (r < 0.2 * (0.5 + this.style.grapple * 2) && this.armOk()) {
          out.push('clinchIn');
          return out;
        }
        if (legs && r < 0.4) {
          out.push('lowKick');
          tg.push('legs');
          if (len > 1) {
            out.push('cross');
            tg.push('head');
          }
          return out;
        }
        if (r < 0.8) {
          out.push('feintJab', rng.chance(0.5) ? 'hook' : 'uppercut');
          tg.push(null, rng.chance(0.5) ? 'chest' : 'core');
          this.tele.feints++;
          return out;
        }
        out.push('jab', rng.chance(0.6) ? 'hook' : 'cross');
        tg.push('head', 'chest');
        return out;
      }
      case 'interrupt': {
        // stop the foe's step with the quick shot that reaches: a jab, a front kick when it is still outside the punch
        const kick = legs && dist > pr + 0.25 && this.strikeWeight('frontKick', dist) > 0 && rng.chance(0.55);
        out.push(kick ? 'frontKick' : 'jab');
        if (len > 1 && !kick) out.push('cross');
        return out;
      }
      case 'press':
      case 'punish': {
        // heavy shots at a foe that cannot (or can no longer) defend
        let prev = '';
        for (let i = 0; i < len; i++) {
          const id = pick(prev, true);
          out.push(id);
          prev = id;
        }
        return out;
      }
      default:
        break;
    }
    let prev = '';
    for (let i = 0; i < len; i++) {
      const id = pick(prev);
      out.push(id);
      prev = id;
    }
    return out;
  }

  private armOk(): boolean {
    return this.f.armUsable(0) || this.f.armUsable(1);
  }

  // ---- part specials (bots/data/specials.ts) -----------------------------------------------------------------------------------

  /**
   * how well the special fits the picture right now (0 = poor, ~1 = fine, 2+ = made for it). Every special has its own situation:
   * the Piston and the Wrecking Haymaker break a guard (the Haymaker is slow: only against a bot that cannot dodge it), the Jet Fist and the Rocket
   * Knee close the gap (the knee meets a bot that steps in), the Buzzsaw chews a tired guard or a reeling bot, the Tesla arc goes through the guard,
   * the Earthquake needs the foe at its feet, the Sweep goes under a guard, the Ram needs the ropes behind the foe, the Flame Kick keeps a pressing foe off.
   */
  private specialFit(s: SpecialDef, dist: number): number {
    const sps = this.specials!;
    const f = this.f;
    const o = f.opp;
    const exp = sps.exposure(o);
    const guarding = o.blocking || o.parrying || (o.state === 'move' && o.runner.cm?.def.kind === 'defense');
    const lead = f.hpPct() - o.hpPct();
    const striking = o.attacking;
    const stepIn = this.closing > 0.7;
    const retreating = this.closing < -0.45;
    const wall = sps.wallGap(o);
    let fit = 0.75;
    switch (s.id) {
      case 'piston':
        fit -= 0.3;
        fit += (guarding ? 1.0 : 0) + exp * 1.1 + (dist < 1.7 ? 0.25 : 0) + (wall < 2.0 ? 0.55 : 0) - (striking ? 0.3 : 0);
        break;
      case 'wreck':
        // slow and wild: it needs a bot that cannot get out of the way
        fit -= 0.35;
        fit += (guarding ? 0.7 : 0) + exp * 1.5 + (o.state === 'idle' && !guarding ? -0.15 : 0) - (striking ? 0.5 : 0);
        break;
      case 'jet':
        fit += (dist > 2.7 ? 0.7 : -0.1) + (lead < -0.1 ? 0.4 : 0) + exp * 0.5 + (retreating ? 0.6 : 0) + (wall < 1.8 ? 0.3 : 0);
        break;
      case 'saw':
        // short and risky: against a tired guard or a reeling bot, never into a striker
        fit += exp * 0.9 + (guarding ? (o.energy < o.energyMax * 0.6 ? 0.7 : -0.25) : 0.2) + (o.hpPct() > 0.45 ? 0.15 : 0) - (striking ? 0.4 : 0);
        break;
      case 'tesla':
        fit += exp * 1.0 + (o.energy > o.energyMax * 0.55 ? 0.3 : -0.1) + (guarding ? 0.7 : 0) + (o.partFrac('head') > 0.4 ? 0.2 : 0);
        break;
      case 'quake':
        fit += (dist < 1.9 ? 0.35 : -0.25) + exp * 1.0 + (o.anim.loco.air > 0.2 ? -1 : 0) + (o.state === 'clinch' ? -1 : 0) + (striking && dist < 1.6 ? 0.2 : 0);
        break;
      case 'knee':
        fit += (dist > 2.4 ? 0.3 : 0) + exp * 0.9 + (o.hpPct() < 0.5 ? 0.3 : 0) + (stepIn ? 0.9 : 0) + (striking ? 0.3 : 0) - (guarding ? 0.2 : 0);
        break;
      case 'blade':
        fit += exp * 0.8 + (guarding ? 0.0 : 0.3) + (o.recovering ? 0.5 : 0);
        break;
      case 'sweep':
        fit += exp * 0.5 + (guarding ? 0.9 : 0) + Math.max(o.partFrac('legL'), o.partFrac('legR')) * 0.8;
        break;
      case 'ram': {
        fit += wall < 1.7 ? 1.5 : wall < 2.6 ? 0.0 : -0.6;
        fit += this.pressure * 0.4;
        break;
      }
      case 'flame':
        // the flames keep a foe off: best when it presses, when this bot is the one being beaten, or when the foe hides behind a guard
        fit += exp * 0.8 + (o.hpPct() > 0.5 ? 0.15 : 0) + (guarding ? 0.5 : 0) + (stepIn ? 0.5 : 0) + clamp(this.beat - 1, 0, 2) * 0.35;
        break;
      default:
        break;
    }
    return Math.max(0, fit);
  }

  /**
   * a special to throw as the next exchange (or null): weighs the ready ones by how well they fit and by the temperament's appetite.
   * `plan` = a normal exchange starts (the foe is on its guard: only a fitting special is worth it), `counter` = the foe just whiffed / is recovering,
   * `punish` = the foe is hurt, stunned or off balance (a special is the natural answer and cannot be defended)
   */
  private pickSpecial(feel: boolean, mode: 'plan' | 'counter' | 'punish' = 'plan'): SpecialDef | null {
    const sps = this.specials;
    if (!sps || feel) return null;
    const f = this.f;
    const o = f.opp;
    if (o.state === 'down' || o.state === 'ko' || o.state === 'clinch' || f.state === 'clinch') return null;
    const urge = this.temper.has('special') || this.temper.desperation > 0.4 ? 1 : 0;
    // rationed: a few per fight. The coach's order (and a long wait) loosens it
    if (this.t < this.spNextOk && !(urge && (this.temper.order('special') > 0.3 || this.temper.desperation > 0.4))) return null;
    const dist = f.opponentDist;
    const appetite = this.style.special * (0.06 + 0.17 * tier(DIFFICULTY.pSpecial, this.difficulty)) * this.heat * (1 + urge * 0.5);
    const need = mode === 'plan' ? 0.95 : 0.75;
    let pick: SpecialDef | null = null;
    let bestW = 0;
    const cands = [sps.fistSpecial(f), sps.legSpecial(f)];
    for (let i = 0; i < 2; i++) {
      const s = cands[i];
      if (!s || s.reactive || !sps.ready(f, s)) continue;
      if (dist < s.range[0] - 0.3 || dist > s.range[1] + (mode === 'plan' ? 1.5 : 0.7)) continue;
      const fit = this.specialFit(s, dist);
      if (fit < need && !(urge && fit > 0.6)) continue;
      // energy discipline: a bot that is nearly dry keeps the last of it for defending
      const reserve = f.energy - s.energy > f.energyMax * 0.1 ? 1 : 0.4;
      const w = fit * reserve * (0.6 + this.rng.next() * 0.8);
      if (w > bestW) {
        bestW = w;
        pick = s;
      }
    }
    if (!pick) return null;
    const boost = mode === 'plan' ? 1 : mode === 'counter' ? 2.2 : 3.2;
    const p = clamp(appetite * (0.35 + bestW) * boost * (urge ? 1.8 : 1), 0, 0.95);
    return this.rng.chance(p) ? pick : null;
  }

  // ---- continuous decisions -----------------------------------------------------------------------------------------------------

  /**
   * a bot that has a special in mind keeps its energy for it: with the ration open and the cooldown nearly over, but not enough energy yet, it
   * throws less (a low-tank bot would otherwise never have the 40+ points a special costs)
   */
  private saving(): boolean {
    const sps = this.specials;
    if (!sps || this.feel) return false;
    if (this.t < this.saveCool) return false;
    if (this.t < this.spNextOk && !(this.temper.order('special') > 0.3)) return false;
    const f = this.f;
    for (const s of [sps.fistSpecial(f), sps.legSpecial(f)]) {
      if (!s || s.reactive || f.energyMax < s.energy + 6) continue;
      if (sps.cooldownLeft(f, s) > 1.5) continue;
      if (f.energy < s.energy + 4) {
        // a rest of up to seven seconds, then it fights on whatever it has (and may try again later)
        if (this.t >= this.saveUntil) {
          this.saveUntil = this.t + 7;
          this.saveCool = this.t + 18;
        }
        return this.t < this.saveUntil;
      }
    }
    return false;
  }

  private saveUntil = 0;
  private saveCool = 0;

  private get planActive(): boolean {
    return this.plan.length > this.planI || this.pending !== '';
  }

  private foeRocked(): boolean {
    const o = this.f.opp;
    return o.rockedUntil > this.clock();
  }

  /** what the foe is showing right now: 0 = composed, guard up .. 1 = helpless; `kind` is the answer to it */
  private readOpening(dist: number): { open: number; kind: PlanIntent } {
    const o = this.f.opp;
    const rad = hyp2(o.x, o.z);
    if (o.state === 'stun' || o.state === 'stagger' || o.state === 'zapped') return { open: 1, kind: 'punish' };
    // the foe is in the recovery of its own strike: a whiff is a gift, a blocked or landed one less so
    if (o.recovering) return { open: o.runner.hitConnected ? 0.5 : 0.95, kind: 'punish' };
    if (this.foeRocked() || o.hpPct() < 0.28) return { open: 0.75, kind: 'press' };
    // the foe walks in: stop it with a quick shot
    if (this.closing > 0.85 && dist < this.reachOf('jab') + 1.0 && !o.attacking) return { open: 0.6, kind: 'interrupt' };
    if (o.attacking) return { open: 0.25, kind: 'exchange' };
    if (rad > 3.7 && dist < this.reachOf('cross') + 0.8) return { open: 0.45, kind: 'press' };
    if (o.blocking || (o.state === 'move' && o.runner.cm?.def.kind === 'defense')) return { open: 0, kind: 'breakGuard' };
    if (o.state === 'idle') return { open: 0.3, kind: 'exchange' };
    return { open: 0.1, kind: 'exchange' };
  }

  /**
   * The decision loop (~8 Hz, reaction-limited): attack when the foe shows an opening or when the mood says so. It never waits for a turn:
   * the other bot may be doing the same thing at the same moment, which is how trades and counters happen.
   */
  private think(dist: number): void {
    const f = this.f;
    const o = f.opp;
    const st = this.style;
    const rng = this.rng;
    const skill = this.skill;
    // closing speed of the foe (smoothed)
    const dtp = this.t - this.prevDistT;
    if (dtp > 0.09) {
      const c = (this.prevDist - dist) / dtp;
      this.closing += (c - this.closing) * 0.5;
      this.prevDist = dist;
      this.prevDistT = this.t;
    }
    if (this.counterAt >= 0 && !this.planActive) this.counterCheck(dist);
    if (this.replyAt >= 0 && !this.planActive) this.replyCheck(dist);
    if (this.t < this.nextThink) return;
    this.nextThink = this.t + 0.09 + rng.next() * 0.06 + (1 - skill) * 0.06;
    if (this.busy || this.hurt !== 'none' || !f.canAct) return;
    if (f.state === 'move') {
      const k = f.runner.cm?.def.kind;
      if (k !== 'defense' && k !== 'dodge') return;
    } else if (f.state !== 'idle') return;
    if (o.state === 'down' || o.state === 'ko' || o.state === 'clinch') return;
    const clk = this.clock();
    // swarm: the foe is rocked, the bot goes in right now with a heavy string (no dice, no reset)
    if (clk < this.swarmUntil) {
      if (o.state === 'stagger' || o.state === 'stun' || o.state === 'zapped' || this.foeRocked()) {
        if (dist > this.reachOf('cross') + 3.2 || !(f.armUsable(0) || f.armUsable(1)) || f.energy < 6) return;
        this.swarmUntil = -1;
        this.burstLeft = 1;
        this.attack(rng.int(2, 4), 'pressure', { intent: 'press' });
        this.tele.defenses.swarm = (this.tele.defenses.swarm ?? 0) + 1;
        return;
      }
      this.swarmUntil = -1;
    }
    // stand-off breaker: both bots stand behind their guards at range for a second and a half, the busier one does something about it
    if (this.standoffT > 1.5) {
      this.standoffT = 0;
      let mine = 0;
      let theirs = 0;
      for (const k in this.tele.moves) mine += this.tele.moves[k];
      if (this.foe) for (const k in this.foe.tele.moves) theirs += this.foe.tele.moves[k];
      if (mine > theirs || (mine === theirs && f.idx === 0)) {
        const r = rng.next();
        if (r < 0.4) this.probe(rng.chance(0.6));
        else if (r < 0.75) this.attack(rng.int(1, 2), 'exchange', { intent: 'measure' });
        else this.setHurt('angle', 0.9);
        this.tele.defenses.standoff = (this.tele.defenses.standoff ?? 0) + 1;
        return;
      }
    }
    const hurtFoe = this.foeRocked() || o.hpPct() < 0.3;
    const reachMax = Math.max(this.reachOf('cross'), f.legUsable(0) && f.legUsable(1) ? this.reachOf('frontKick') : 0);
    // a hurt foe is chased across the ring; otherwise the footwork brings the bot to its range
    if (dist > reachMax + (hurtFoe ? 2.2 : 0.9)) return;
    const op = this.readOpening(dist);
    const energyMul = f.energy < f.energyMax * 0.15 ? 0.5 : 1;
    const feel = this.feel || this.t < 4;
    // base appetite (per second) and what the opening adds on top of it; a fresh reset suppresses the base only
    let rate = 0.62 * st.aggression * this.heat * this.tempo * energyMul * (feel ? 0.5 : 1);
    if (this.t < this.resetUntil) rate *= 0.12;
    if (dist > reachMax + 0.2) rate *= 0.4;
    // having just been hit takes the edge off the urge to start something... but not the urge to answer an opening (that is how a hit gets answered)
    const rattled = this.takenRun > 0 && this.t - this.lastTakenT < 1.2;
    if (rattled) rate *= 0.5;
    if (clk < this.urgeUntil) rate += this.urge;
    // inside an exchange: both bots are in the pocket, the next string comes straight away (the director calls it off after a few strikes)
    const engaged = clk < this.engagedUntil;
    if (engaged) rate += 2.6 * (0.45 + 0.55 * clamp(st.aggression, 0.4, 1.3)) * this.heat;
    // impatience: when neither bot has thrown for a while (a guard-against-guard standoff) the appetite grows until somebody goes
    const lull = Math.min(this.stalled, this.foe ? this.foe.stalled : 9);
    if (lull > 1.1) rate += clamp((lull - 1.1) * 1.1, 0, 3) * (0.5 + 0.5 * st.aggression);
    // the openings are read with the reaction of the bot: a skilled bot punishes almost every one, a poor one misses many
    const seen = rng.chance(0.5 + 0.45 * skill + (engaged ? 0.15 : 0));
    const gain = 5.2 * (0.35 + 0.65 * skill) * (0.7 + 0.5 * st.counter) * (feel ? 0.6 : 1);
    // a bot that is being beaten up looks harder for the answer: a whiffed or blocked strike next to it draws the return shot
    if (seen) rate += op.open * gain * (1 + 0.3 * clamp(this.beat - 0.8, 0, 2));
    if (hurtFoe) rate += 1.4 * (0.5 + st.aggression * 0.5) * this.heat;
    if (this.saving() && !hurtFoe) rate *= 0.4;
    const p = 1 - Math.exp(-rate * 0.13);
    if (!rng.chance(p)) return;
    this.launch(op.kind, op.open, hurtFoe, feel, dist);
  }

  /** turn a decision into a plan: the intent decides the shots */
  private launch(kind: PlanIntent, open: number, hurtFoe: boolean, feel: boolean, dist: number): void {
    const f = this.f;
    const st = this.style;
    const rng = this.rng;
    const skill = this.skill;
    // after three shots into a guard the next string goes round it
    if (this.breakNext && (kind === 'exchange' || kind === 'breakGuard')) {
      kind = 'breakGuard';
      this.breakNext = false;
    }
    let intent: PlanIntent = kind;
    let len = 2;
    let pk = 'exchange';
    this.burstLeft = 0;
    switch (kind) {
      case 'punish':
        len = rng.int(2, 4);
        if (hurtFoe) len++;
        pk = 'counter';
        this.tele.counters++;
        this.onCounter?.(this);
        break;
      case 'press':
        len = rng.int(3, 5);
        pk = 'pressure';
        break;
      case 'interrupt':
        len = 1 + (rng.chance(0.3) ? 1 : 0);
        pk = 'counter';
        break;
      case 'breakGuard':
      case 'exchange':
      default: {
        // setups with intent: find the range, feint then strike, body then head, low kick to slow, or the plain string
        const r = rng.next();
        const pr = this.punchReach();
        const long = dist > pr + 0.35;
        intent = kind === 'breakGuard' ? 'breakGuard' : 'exchange';
        if (feel) {
          intent = r < 0.55 ? 'measure' : r < 0.8 ? 'feint' : 'exchange';
          len = rng.int(1, 2);
        } else if (kind === 'breakGuard') {
          len = rng.int(2, 3);
        } else if (long && r < 0.45) {
          intent = 'measure';
          len = rng.int(1, 2);
        } else if (r < 0.62) {
          intent = r < 0.2 ? 'feint' : r < 0.38 ? 'bodyHead' : r < 0.46 ? 'lowSlow' : 'exchange';
          len = rng.int(2, 3);
        } else {
          const [lo, hi] = st.exchange;
          len = rng.int(lo, hi + 1);
          if (this.heat > 1.3) len++;
        }
        // bursts: a run of 1-2 more strings straight after this one before the bot resets
        this.burstLeft = !feel && rng.chance(0.25 + 0.3 * clamp(st.aggression - 0.5, 0, 1)) ? rng.int(1, 2) : 0;
        break;
      }
    }
    if (this.foe && this.foe.f.hpPct() < f.hpPct() - 0.3) len++;
    len = clamp(len, 1, 6);
    this.attack(len, pk, { feelOut: feel, intent });
    void open;
    void skill;
  }

  /** a string ran its course: reset the footwork for a moment (a burst ends), or carry on with the next one */
  private planDone(): void {
    this.endPlan();
    this.guardLapseUntil = this.t + 0.12 + 0.25 * (1 - this.skill);
    const o = this.f.opp;
    // inside an exchange nobody walks off: the next string (or the answer to it) follows at once
    if (this.clock() < this.engagedUntil && o.state !== 'down' && o.state !== 'ko') {
      this.burstLeft = 0;
      this.resetUntil = 0;
      this.nextThink = Math.min(this.nextThink, this.t + 0.1);
      return;
    }
    if (this.burstLeft > 0 && !o.blocking && o.state !== 'down') {
      this.burstLeft--;
      this.nextThink = this.t + 0.06;
      this.resetUntil = 0;
      return;
    }
    const hot = clamp((this.heat - 1) * 1.2, 0, 0.7);
    this.resetUntil = this.t + this.rng.range(0.4, 1.25) * (1 - hot);
  }

  private tta(id: string): number {
    const cm = MOVES[id];
    if (!cm) return 0.12;
    const sp = cm.def.kind === 'strike' || cm.def.kind === 'special' ? this.f.attackSpeed() : 1;
    return cm.actStart / Math.max(0.5, sp);
  }

  private runPlan(dist: number): { fwd: number; side: number } {
    const f = this.f;
    const o = f.opp;
    const pr = this.punchReach();
    const side0 = this.orbitDir * 0.28;
    // waiting for the commanded move to start
    if (this.pending) {
      this.pendingT += 1 / 60;
      if (f.runner.serial !== this.pendingSerial && f.state === 'move') {
        this.pending = '';
        this.planI++;
        this.lastFireT = this.t;
        this.planAt = this.t;
        // the last strike of the string is on its way: the burst is over, reset the footwork (or chain the next string)
        if (this.planI >= this.plan.length) this.planDone();
      } else if (this.pendingT > 0.24) {
        this.pending = '';
        this.endPlan();
      }
      return tmp0(0, 0);
    }
    if (this.planI >= this.plan.length) {
      this.planDone();
      return this.neutral(dist);
    }
    if (o.state === 'down' || o.state === 'ko') {
      this.endPlan();
      return this.neutral(dist);
    }
    const id = this.plan[this.planI];
    const first = this.planI === 0;
    const reach = this.reachOf(id) + (first && this.planIntent === 'measure' && (id === 'jab' || id === 'frontKick') ? 0.3 : 0);
    const spc = first ? specialOfMove(id) : null;
    // a special that needs room (jet, knee, ram) is not thrown from inside its window: reset instead of mangling the move
    if (spc && dist < spc.range[0] - 0.25) {
      this.endPlan();
      return tmp0(-0.6, this.orbitDir * 0.3);
    }
    if (this.t - this.planStart > (first ? (this.planKind === 'counter' ? 0.7 : 2.4) : 0.9)) {
      this.endPlan();
      return this.neutral(dist);
    }
    // between strikes of a string: wait for the cancel window (the command buffer takes it from there)
    if (!first) {
      if (f.state === 'move' && f.runner.phase === 2 && f.resolveCmd(id) === null) {
        this.endPlan();
        return this.neutral(dist);
      }
      if (f.state === 'move' && !f.canAct) return tmp0(0, 0);
    }
    if (f.state !== 'idle' && f.state !== 'move') return tmp0(0, 0);
    // out of range: close in on an angle (stepping, not sliding)
    if (dist > reach) {
      const gain = this.planKind === 'rush' || this.planKind === 'pressure' ? 1 : 0.9;
      return tmp0(clamp((dist - reach + 0.35) * 2.6, 0.45, 1) * gain, side0 * (dist > reach + 0.8 ? 1 : 0.5));
    }
    if (!f.canAct || this.t < this.planAt) return tmp0(dist > pr ? 0.3 : 0.05, side0 * 0.4);
    // the tell: a short wind before the first strike (the defender reads it), none inside a string
    // a jab (or a feint) goes out of nowhere; a power shot thrown without a setup is loaded for longer and can be read, slipped, ducked or
    // blocked; the same shot on an opening comes quick (the foe has no time to react)
    const quickShot = id === 'jab' || id === 'frontKick' || id === 'feintJab' || id === 'lowKick';
    const su = first ? this.readSetup() : 1;
    const wk = 1.25 - this.skill * 0.6;
    const wind = this.planKind === 'counter' ? 0.02 : quickShot ? this.rng.range(su >= 0.6 ? 0.03 : 0.05, su >= 0.6 ? 0.09 : 0.15) * wk : su >= 0.6 ? this.rng.range(0.03, 0.09) * wk : this.rng.range(0.1, 0.22) * wk * (1.15 - 0.5 * su);
    if (first && this.windAt < 0) {
      this.windAt = this.t + wind;
      this.foe?.alert(id === 'feintJab' ? 'jab' : id, wind + this.tta(id === 'feintJab' ? 'jab' : id));
    }
    if (first && this.t < this.windAt) return tmp0(0.35, side0 * 0.5);
    if (!first) this.foe?.alert(id, this.tta(id));
    if (f.resolveCmd(id) === null) {
      // not allowed right now (energy, special on cooldown, cancel window closed): the plan ends unless a window may still open
      if (f.state === 'idle') this.endPlan();
      return tmp0(0, 0);
    }
    const tgt = this.planTgts[this.planI];
    f.aimPref = tgt !== undefined ? tgt : this.planTarget;
    f.input.move = id;
    this.pending = id;
    this.pendingSerial = f.runner.serial;
    this.pendingT = 0;
    this.takenRun = 0;
    this.recent.push(id);
    if (this.recent.length > 12) this.recent.shift();
    if (id === 'jab' || id === 'frontKick') this.lastJabT = this.clock();
    else if (id === 'feintJab') this.lastFeintT = this.clock();
    const sp = specialOfMove(id);
    if (sp && !sp.reactive) {
      // the highlight is used: the next one needs a while (shorter under the coach's "special!" order, longer for a bot that is not into them)
      this.spThrown++;
      this.spNextOk = this.t + (this.rng.range(24, 40) / clamp(this.style.special, 0.75, 1.25)) * (this.temper.has('special') || this.temper.desperation > 0.4 ? 0.4 : 1);
    }
    this.tele.moves[id] = (this.tele.moves[id] ?? 0) + 1;
    this.onStrike?.(this, id);
    return tmp0(0, 0);
  }

  // ---- reactions ------------------------------------------------------------------------------------------------

  private noteFoeStrike(id: string): void {
    this.foeSeen.push({ id, t: this.t });
    if (this.foeSeen.length > 10) this.foeSeen.shift();
  }

  /**
   * How well the bot has the foe's habit by now (0..1): the same shot thrown again and again inside the last few seconds (a repeated jab, a
   * second hook) is read earlier; a shot of the same family counts for half. A skilled bot reads a pattern sooner.
   */
  private familiarity(id: string): number {
    const grp = (x: string): number => (x === 'jab' || x === 'cross' || x === 'frontKick' ? 1 : x === 'hook' || x === 'roundhouse' || x === 'haymaker' ? 2 : x === 'uppercut' ? 3 : x === 'lowKick' ? 4 : 0);
    const g = grp(id);
    let s = 0;
    for (const h of this.foeSeen) {
      const age = this.t - h.t;
      if (age > 6) continue;
      const k = 1 - age / 7;
      if (h.id === id) s += 0.62 * k + 0.2;
      else if (g && grp(h.id) === g) s += 0.3 * k;
    }
    return clamp(s / 0.9, 0, 1) * (0.4 + 0.6 * this.skill);
  }

  /** the director saw the foe's strike go through the air: the answer was on time. A slip / duck / step-back is followed by a quick counter into the overextended foe */
  noteEvaded(): void {
    if (this.t - this.lastEvadeT < 0.2) return;
    const th = this.threat;
    const kind: DefenseId | '' = th && th.outcome !== 'eat' && th.outcome !== 'block' && th.outcome !== 'cover' && this.t - th.at < 0.9 ? th.outcome : '';
    this.lastEvadeT = this.t;
    this.tele.defenses.evaded = (this.tele.defenses.evaded ?? 0) + 1;
    if (!kind || this.hurt !== 'none' || !(this.f.armUsable(0) || this.f.armUsable(1))) return;
    const p = clamp(0.35 + 0.45 * this.skill + 0.3 * (this.style.counter - 0.5) + (this.heat > 1.2 ? 0.1 : 0), 0.25, 0.95);
    if (!this.rng.chance(p)) return;
    this.counterKind = kind;
    this.counterAt = this.t + 0.02;
    this.counterUntil = this.t + 0.75;
  }

  private assess(id: string, tta: number, serial: number): void {
    const f = this.f;
    if (f.state !== 'idle' && !f.canAct) return;
    if (this.threat && !this.threat.done && this.threat.id === id && this.t - this.lastAssessT < 0.4) return;
    this.lastAssessT = this.t;
    const st = this.style;
    const skill = this.skill;
    // a foe that keeps throwing the same shot is read early: the bot is already moving by the time the shot is clearly on its way
    const fam = LOW.has(id) || AOE.has(id) || CHARGE.has(id) || specialOfMove(id) ? 0 : this.familiarity(id);
    // a part special is a device the defender has not seen before: it reads it late
    const rd = (this.reactDelay() + this.rng.range(0, 0.03)) * (1 - 0.75 * fam) * (specialOfMove(id)?.reactive === false ? 1.25 : 1);
    const avail = tta - rd;
    // the bot is about to throw something itself: trade blows (when its shot is there first or the mood is for it) or bail out and defend
    if (this.planActive) {
      const next = this.plan[this.planI] ?? 'jab';
      const ours = Math.max(0, this.windAt - this.t) + this.tta(next === 'feintJab' ? 'jab' : next);
      const sure = !(LOW.has(id) || AOE.has(id) || CHARGE.has(id));
      let pTrade = 0.08 + 0.8 * st.trade + 0.25 * (st.aggression - 0.8) + (ours < tta + 0.02 ? 0.3 : -0.2) + (this.planKind === 'counter' || this.planKind === 'pressure' ? 0.12 : 0) - (sure ? 0 : 0.2);
      if (this.hurt !== 'none' || this.f.hpPct() < 0.25) pTrade -= 0.2;
      if (this.rng.chance(clamp(pTrade, 0.08, 0.92))) {
        this.tele.defenses.trade = (this.tele.defenses.trade ?? 0) + 1;
        return;
      }
      this.endPlan();
      this.tele.defenses.bail = (this.tele.defenses.bail ?? 0) + 1;
    }
    // counter-punch INTO the strike: a quick shot that is there before the foe's slow one lands (the first to hit interrupts the other)
    if (!this.planActive && !AOE.has(id) && !CHARGE.has(id) && !LOW.has(id) && f.canAct && (f.armUsable(0) || f.armUsable(1))) {
      const q = this.tta('jab');
      if (avail > q + 0.05 && this.hurt === 'none') {
        const guardHeld0 = this.t < this.blockUntil || f.blocking;
        // a grab that is seen coming is stuffed with a quick shot (a bot that is mid-strike cannot be grabbed, and the grabber is jolted out of it)
        const pc = (0.04 + 0.6 * st.trade + 0.1 * st.aggression) * (0.4 + 0.9 * skill) * Math.min(1.4, this.heat) * (guardHeld0 ? 0.65 : 1) * (this.t < this.resetUntil ? 0.6 : 1) * (id === 'clinchIn' ? 2.4 : 1) * (1 + 1.6 * clamp((this.beat - 1.6) / 2, 0, 1));
        if (this.rng.chance(pc)) {
          this.fireCounter([this.rng.chance(0.7) || avail < this.tta('cross') + 0.05 ? 'jab' : 'cross']);
          this.tele.defenses.counterInto = (this.tele.defenses.counterInto ?? 0) + 1;
          return;
        }
      }
    }
    const straight = STRAIGHT.has(id);
    const swing = SWING.has(id);
    const energy = f.energy;
    const hands = f.armUsable(0) || f.armUsable(1);
    const w: Record<DefenseId, number> = { ...st.defense };
    const lead = {} as Record<DefenseId, number>;
    const keys = Object.keys(w) as DefenseId[];
    for (const k of keys) lead[k] = leadFor(id, k);
    for (const k of keys) {
      if (k === 'eat') continue;
      if (avail < lead[k] - 0.035) w[k] = 0;
    }
    // a slip only takes a head off a punch line and a duck only goes under a swing: the answer has to be the one that works against this shot
    if (!straight) w.deflect = 0;
    if (!evasionCovers('slipL', id)) w.slip = 0;
    else w.slip *= 1.2;
    if (!evasionCovers('duck', id)) w.duck = 0;
    else if (!swing) w.duck *= 0.6;
    if (LOW.has(id)) {
      // a guard does not stop a kick at the shins: get the leg out of the way (or take it)
      w.duck = 0;
      w.slip = 0;
      w.deflect = 0;
      w.block = 0;
      w.cover = 0;
      w.back *= 2.2;
      w.side *= 1.8;
    }
    if (id === 'clinchIn') {
      // nobody blocks a grab: it is stepped out of, or stuffed with a shot
      w.block = w.cover = w.deflect = 0;
      w.slip *= 0.5;
      // (an evasion that works makes the tie-up rarer: a grab that is seen coming is mostly stuffed with a shot or walked into)
      w.back *= 0.8;
      w.side *= 0.9;
    }
    if (AOE.has(id)) {
      // the shockwave runs through the floor: only getting out of its way (the dodge's i-frames) helps
      w.block = w.cover = w.duck = w.slip = w.deflect = 0;
      w.back *= 2.2;
      w.side *= 2.2;
    }
    if (CHARGE.has(id)) {
      w.slip = w.duck = w.deflect = 0;
      w.back *= 1.2;
      w.side *= 2.4;
    }
    // the Shield Bash parry turns aside anything that is not low, swings included
    const bash = this.specials?.fistSpecial(f);
    if (bash && bash.reactive && this.specials!.ready(f, bash) && !LOW.has(id) && !AOE.has(id) && hands) {
      w.deflect = Math.max(w.deflect, st.defense.deflect * 0.9) * 1.7;
    }
    if (energy < 10) {
      w.slip = w.duck = w.back = w.side = 0;
    }
    if (!hands || energy < 3) {
      w.block = 0;
      w.cover = 0;
      w.deflect = 0;
    }
    if (f.state !== 'idle' && f.canAct) {
      // inside a cancel window only the answers the move allows
      w.cover = 0;
    }
    // a guard that is already up (the default of a bot in range) holds through the contact and makes the footwork answers less needed
    const guardUp = this.t < this.blockUntil || f.blocking || (f.state === 'move' && f.runner.cm?.def.id === 'cover');
    if (guardUp && !LOW.has(id) && !AOE.has(id)) {
      w.block *= 2.4;
      w.eat *= 0.25;
      w.slip *= 0.7;
      w.duck *= 0.7;
      w.back *= 0.7;
      w.side *= 0.7;
    } else if (this.t < this.blockUntil) {
      w.block *= 2.2;
      w.eat *= 0.4;
    }
    // a part special is a device the defender has not seen before: it reads it late and hesitates
    const dev = specialOfMove(id);
    if (dev && !dev.reactive) {
      // how hard each one is to get out of (tuned on the sim: every special is a highlight that lands about half to three quarters of the time)
      const k = SPECIAL_EVADE[dev.id] ?? 1;
      w.slip *= k;
      w.duck *= k;
      w.back *= k;
      w.side *= k;
    }
    // ... but each one has its answer: step out of the saw, do not stand behind a guard the Piston breaks, duck the knee, sidestep the dash
    if (dev && !dev.reactive) {
      switch (dev.id) {
        case 'saw':
          w.back *= 2.0;
          w.side *= 1.6;
          w.block *= 0.75;
          break;
        case 'piston':
        case 'wreck':
          w.block *= 0.35;
          w.cover *= 0.4;
          w.back *= 1.5;
          w.side *= 1.8;
          break;
        case 'tesla':
          w.block *= 0.7;
          w.cover *= 0.7;
          w.slip *= 1.25;
          w.side *= 1.3;
          break;
        case 'jet':
          w.back *= 0.4;
          w.side *= 1.7;
          w.slip *= 1.2;
          break;
        case 'knee':
          w.duck *= 1.8;
          w.side *= 1.4;
          break;
        case 'blade':
          w.back *= 1.8;
          w.duck *= 1.6;
          w.side *= 1.3;
          break;
        case 'flame':
          w.back *= 1.8;
          w.side *= 1.5;
          break;
        default:
          break;
      }
    }
    // a shot that was loaded for a while (a power shot without a setup) is seen coming: with time to spare the bot gets out of it (slip / duck / step)
    // rather than eat it, and the slip or the duck is timed to the window so the shot goes over
    if (!dev) {
      const slack = clamp((avail - 0.04) / 0.1, 0, 1);
      // a read pattern counts like extra time: the answer is chosen from the shot's family before it is thrown
      const see = clamp(slack + 0.75 * fam, 0, 1.4);
      if (see > 0) {
        w.slip *= 1 + 1.5 * see;
        w.duck *= 1 + 1.5 * see;
        w.side *= 1 + 0.8 * see;
        w.back *= 1 + 0.7 * see;
        w.eat *= Math.max(0.12, 1 - 0.7 * see);
      }
    }
    const surprise = dev && !dev.reactive ? 0.8 : 1;
    // skilled bots defend more often and eat less
    const dm = (0.45 + skill * 0.95) * surprise;
    for (const k of keys) if (k !== 'eat') w[k] *= dm;
    w.eat *= (1.2 - skill * 1.0) * (surprise < 1 ? 1.35 : 1) * 0.7;
    // a dodge leaves the bot open for the next shot of the string (its recovery outlasts the gap between strikes): prefer the guard unless
    // the strike is a slow special or a swing that will be a single shot anyway
    if (!dev && !swing) {
      w.back *= 0.6;
      w.side *= 0.6;
      w.block *= 1.25;
    }
    // a bot that is being beaten up adapts: the guard goes up, the feet get it out of the way, it stops standing there to be hit
    {
      const k = clamp((this.beat - 1) / 3, 0, 1);
      if (k > 0) {
        w.block *= 1 + 0.8 * k;
        w.cover *= 1 + 1.4 * k;
        w.back *= 1 + 0.7 * k;
        w.side *= 1 + 0.9 * k;
        w.eat *= 1 - 0.7 * k;
      }
    }
    // anything near the wall prefers to cover or block over stepping back
    if (hyp2(f.x, f.z) > 3.9) {
      w.back *= 0.3;
      w.cover *= 1.6;
    }
    // the special parry beats the plain deflect for Bulwark bots
    let total = 0;
    for (const k of keys) total += w[k];
    if (total <= 0) return;
    let r = this.rng.next() * total;
    let outcome: DefenseId = 'eat';
    for (const k of keys) {
      r -= w[k];
      if (r <= 0) {
        outcome = k;
        break;
      }
    }
    // timing: as late as the answer allows, never earlier than the reaction time; low skill is sloppier
    const err = (this.rng.next() * 0.8 - 0.25) * (1.15 - skill) * 0.075;
    const at = this.t + Math.max(rd, tta - lead[outcome] + err);
    this.threat = { id, outcome, at, activeAt: this.t + tta, done: false, serial };
    this.tele.defenses[outcome] = (this.tele.defenses[outcome] ?? 0) + 1;
    // some defenses are followed by a counter
    this.counterAt = -1;
    if (outcome !== 'eat' && outcome !== 'cover') {
      const p = st.counter * (0.35 + 0.85 * skill) * (outcome === 'block' ? 0.4 : 1) * (this.heat > 1.2 ? 1.2 : 1);
      if (this.rng.chance(p)) {
        this.counterKind = outcome;
        this.counterAt = this.t + tta + 0.08;
        this.counterUntil = this.t + tta + 0.85;
      }
    }
  }

  private executeThreat(): void {
    const th = this.threat;
    const f = this.f;
    if (!th || th.done || this.t < th.at) return;
    // the answer is timed on what the foe is really doing, not on the plan it had a moment ago: a shot that waits for its cancel window or is
    // thrown late is not answered early (the dodge would be over before it arrives); a feint that never comes is not answered at all
    let activeAt = th.activeAt;
    if (th.outcome !== 'eat' && this.t <= th.activeAt + 0.3) {
      const o = f.opp;
      const cm = o.runner.cm;
      const live = o.state === 'move' && !!cm && !o.runner.done && !!cm.def.hit;
      const bite = o.state === 'move' && cm?.id === 'feintJab';
      // moves without a hit sphere (the Earthquake) report their impact moment through the specials system
      const tn = live ? o.timeToActive : o.state === 'move' && o.attacking ? this.specials?.impactIn(o) ?? Infinity : Infinity;
      if (!bite) {
        if (!Number.isFinite(tn)) {
          if (o.state === 'down' || o.state === 'ko' || o.state === 'stagger' || o.state === 'stun' || o.state === 'clinch') {
            th.done = true;
            return;
          }
          // the foe has not thrown it yet (or has stopped): keep waiting until the deadline
          if (this.t < th.activeAt + 0.3) return;
        } else {
          activeAt = this.t + tn;
          if (th.outcome !== 'block' && th.outcome !== 'cover' && tn > leadFor(th.id, th.outcome) + 0.012) return;
        }
      }
    }
    th.done = true;
    // the threat ended before the answer was due (the opponent cancelled it)
    if (this.t > th.activeAt + 0.3) return;
    if (this.dbg) this.dbg.push([th.outcome, th.id, +(activeAt - this.t).toFixed(3), +leadFor(th.id, th.outcome).toFixed(3)]);
    const inp = f.input;
    this.brace(0.9);
    switch (th.outcome) {
      case 'block':
        this.blockUntil = activeAt + 0.2 + this.rng.next() * 0.22 + (this.rng.chance(0.3 + 0.5 * this.skill) ? 0.35 : 0);
        inp.move = 'block';
        break;
      case 'cover':
        this.coverUntil = activeAt + 0.35 + this.rng.next() * 0.4;
        inp.move = 'cover';
        break;
      case 'slip':
        inp.move = this.rng.chance(0.5) ? 'slipL' : 'slipR';
        break;
      case 'duck':
        inp.move = 'duck';
        break;
      case 'deflect':
        inp.move = f.specialId() === 'parry' && this.specials?.ready(f, this.specials.fistSpecial(f)!) && !LOW.has(th.id) && f.opponentDist < this.reachOfFoe(th.id) - 0.5 && this.rng.chance(0.6 + this.skill * 0.35) ? 'parry' : 'deflect';
        break;
      case 'back':
        inp.move = 'dodgeBack';
        break;
      case 'side':
        inp.move = 'dodgeSlip';
        break;
      default:
        break;
    }
  }

  /** start a counter plan right now (the shots may be a special when the picture says so) */
  private fireCounter(ids: string[]): void {
    const f = this.f;
    this.counterAt = -1;
    this.planKind = 'counter';
    this.planIntent = 'punish';
    this.planStart = this.t;
    this.planTgts = [];
    this.planTarget = this.chooseTarget();
    f.aimPref = this.planTarget;
    this.plan = ids;
    this.jabLead();
    this.specialTarget();
    this.planI = 0;
    this.windAt = this.t;
    this.planAt = this.t;
    this.tele.counters++;
    this.onCounter?.(this);
  }

  private counterCheck(dist: number): void {
    const f = this.f;
    const o = f.opp;
    if (this.counterAt < 0) return;
    if (this.t > this.counterUntil) {
      this.counterAt = -1;
      return;
    }
    if (this.t < this.counterAt) return;
    if (!f.canAct || f.state === 'stun') return;
    const exposed = o.recovering || o.state === 'stun' || o.state === 'stagger' || (o.state === 'idle' && !o.blocking) || (o.state === 'move' && !o.blocking && o.runner.cm?.def.kind !== 'defense' && !o.attacking);
    if (!exposed || o.state === 'down' || o.state === 'ko') {
      this.counterAt = -1;
      return;
    }
    const opts = COUNTER_OF[this.counterKind] ?? COUNTER_OF.block;
    let id: string = opts[0];
    let r = this.rng.next();
    for (let i = 0; i < opts.length; i++) {
      r -= i === 0 ? 0.5 : 0.3;
      if (r <= 0) {
        id = opts[i];
        break;
      }
    }
    if (dist > this.reachOf(id) + 0.9) {
      this.counterAt = -1;
      return;
    }
    // a recovering foe cannot answer a special: the counter may be the big one
    const spc = this.pickSpecial(false, 'counter');
    const second = !spc && this.rng.chance(0.35 + this.skill * 0.25) ? [this.pickStrike(id, false)] : [];
    this.fireCounter(spc ? [spc.move] : [id, ...second]);
  }
}

const _t = { fwd: 0, side: 0 };
function tmp0(fwd: number, side: number): { fwd: number; side: number } {
  _t.fwd = fwd;
  _t.side = side;
  return _t;
}

void STRIKE_IDS;
void PUNCHES;
