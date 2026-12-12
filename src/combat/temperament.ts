import { clamp } from '../anim/curves';
import type { PartTarget } from '../anim/moves';
import { specialOfPart } from '../bots/data/specials';
import type { Fighter } from './fighter';
import { STRIKE_IDS, STYLES, type DefenseId, type FightStyle, type StrikeId, type StyleId } from './styles';
import { TUNE } from './tuning';

/**
 * Dynamic temperament (owner round 3: "no predefined styles"): nobody picks a fighting style any more. Every bot gets a *base* temperament
 * derived from what it is made of (reach against the opponent's, mass, speed, power, toughness, the specials its parts carry) and a *live*
 * one that is rewritten four times a second from how the fight is going: a hurt bot covers up and looks for the clinch, a bot that is ahead
 * on points keeps the distance and counters, one that is behind late in the round throws caution away, a damaged enemy limb draws the
 * attacks, a gassed bot stops kicking, and the coach in the corner (`coach.ts`) pushes it for ten seconds at a time.
 *
 * The result is a plain `FightStyle` that the Brain already reads live (`brain.style`), so the whole AI keeps working on the same
 * numbers. `STYLES` stays as the table of *anchors* the build-derived temperament is blended from, not as something anyone chooses.
 */

export type CoachCmd = 'attack' | 'defend' | 'head' | 'body' | 'legs' | 'arms' | 'special';
export const COACH_CMDS: readonly CoachCmd[] = ['attack', 'defend', 'head', 'body', 'legs', 'arms', 'special'];

export type Mood = 'steady' | 'covering up' | 'protecting the lead' | 'chasing the fight' | 'hunting a limb' | 'running on empty' | 'pressing' | 'coached';

export interface MatchCtx {
  /** -1..1, + = favours fighter 0 */
  momentum: number;
  roundT: number;
  round: number;
}

interface Active {
  cmd: CoachCmd;
  from: number;
  until: number;
}

const ANCHORS: StyleId[] = ['balanced', 'aggressor', 'counter', 'outboxer', 'brawler', 'limb'];
const DEF_KEYS: DefenseId[] = ['block', 'slip', 'duck', 'deflect', 'back', 'side', 'cover', 'eat'];
const TARGETS: PartTarget[] = ['head', 'chest', 'core', 'legs', 'arms'];

const cloneStyle = (s: FightStyle): FightStyle => ({ ...s, exchange: [...s.exchange], strike: { ...s.strike }, defense: { ...s.defense }, target: { ...s.target } });

function copyInto(dst: FightStyle, src: FightStyle): void {
  dst.id = src.id;
  dst.name = src.name;
  dst.blurb = src.blurb;
  dst.range = src.range;
  dst.bounceAmp = src.bounceAmp;
  dst.bounceHz = src.bounceHz;
  dst.aggression = src.aggression;
  dst.exchange[0] = src.exchange[0];
  dst.exchange[1] = src.exchange[1];
  for (const k of STRIKE_IDS) dst.strike[k] = src.strike[k];
  for (const k of DEF_KEYS) dst.defense[k] = src.defense[k];
  dst.counter = src.counter;
  dst.trade = src.trade;
  dst.clinch = src.clinch;
  dst.grapple = src.grapple;
  dst.circle = src.circle;
  dst.taunt = src.taunt;
  dst.pressure = src.pressure;
  dst.special = src.special;
  for (const k of TARGETS) dst.target[k] = src.target[k] ?? 0.3;
  dst.guardUp = src.guardUp;
}

const n01 = (v: number, lo: number, hi: number): number => clamp((v - lo) / (hi - lo), 0, 1);

/** the blurb words of a build: dominant anchor + what stands out */
const ARCHETYPE_NAME: Record<StyleId, string> = {
  balanced: 'ALL-ROUNDER', aggressor: 'PRESSURE FIGHTER', counter: 'COUNTER FIGHTER', outboxer: 'LONG-RANGE', brawler: 'HEAVY HITTER', limb: 'DEMOLITION',
};

export class Temperament {
  readonly f: Fighter;
  /** the live style the Brain reads (rewritten in place, 4 Hz) */
  readonly live: FightStyle;
  /** the build-derived base */
  readonly base: FightStyle;
  /** dominant anchor (stance pose, display, telemetry) */
  archetype: StyleId = 'balanced';
  /** blend weights of the anchors (same order as ANCHORS) */
  readonly mix: number[] = [];
  mood: Mood = 'steady';
  /** 0..1: how badly this bot is losing (hp gap or a nearly spent frame): the comeback mode of the brain reads it */
  desperation = 0;
  private baseDmg = -1;
  /** the opponent part the bot is currently going after (when one is clearly weak), for the HUD / commentary */
  focus: PartTarget | null = null;
  /** coach orders in force */
  private readonly orders: Active[] = [];
  private clock = 0;
  private nextAt = 0;
  /** hits landed by this bot per opponent part while the order was (or was not) in force (tools) */
  readonly landed: Record<string, Record<string, number>> = {};
  /** plan targets chosen per order in force ('none' when no order) (tools) */
  readonly planned: Record<string, Record<string, number>> = {};
  /** tendencies observed about the opponent (kick share of its strikes, guard share) */
  private foeKick = 0.3;
  private foeGuard = 0.2;

  constructor(f: Fighter) {
    this.f = f;
    this.base = cloneStyle(STYLES.balanced);
    this.live = cloneStyle(STYLES.balanced);
    this.derive();
    copyInto(this.live, this.base);
  }

  /** the label shown for the build ("HEAVY HITTER") */
  get label(): string {
    return ARCHETYPE_NAME[this.archetype];
  }

  // ---- the build -------------------------------------------------------------------------------------------------------------

  /** (re)derive the base temperament from the build and the opponent it faces (call when the opponent is known) */
  derive(): void {
    const f = this.f;
    const o = f.opp;
    const s = f.stats;
    const os = o?.stats;
    // traits 0..1
    const heft = f.massN;
    const agile = 0.5 * n01(s.speed, 1.8, 3.6) + 0.5 * n01(s.attackSpeed, 0.6, 1.25);
    const power = n01(s.power, 40, 135);
    const tough = 0.5 * n01(s.armor, 0.04, 0.25) + 0.5 * n01(s.totalHP, 1600, 3800);
    const reachRel = o ? clamp(0.5 + (f.anim.A - o.anim.A) * 3.3 + (s.reach - (os?.reach ?? s.reach)) * 0.6, 0, 1) : n01(f.anim.A, 0.8, 1.05);
    const legRel = o ? clamp(0.5 + (f.anim.L - o.anim.L) * 2.2, 0, 1) : n01(f.anim.L, 0.78, 1.22);
    const kick = n01(s.kickPower, 40, 100);
    const react = n01(300 - s.reaction, 20, 170);
    const tank = n01(s.energyMax, 70, 140);
    const fs = specialOfPart(f.bot.parts.fists.id);
    const ls = specialOfPart(f.bot.parts.legs.id);

    // affinity with each anchor
    const a: number[] = [];
    a.push(0.42);
    a.push(0.12 + 0.62 * agile + 0.4 * power * (1 - heft) + 0.12 * (1 - tough));
    a.push(0.14 + 0.45 * tough * (1 - agile * 0.5) + 0.42 * react + 0.3 * tank);
    a.push(0.06 + 0.55 * reachRel + 0.34 * agile + 0.24 * legRel + 0.1 * kick);
    a.push(0.05 + 0.72 * heft + 0.5 * power);
    a.push(0.06 + 0.5 * (1 - power) + 0.34 * kick + 0.22 * (1 - tank));
    // the specials the parts carry lean the temperament
    if (fs) {
      if (fs.id === 'bash') a[2] += 0.25;
      else if (fs.id === 'piston' || fs.id === 'wreck') a[4] += 0.18;
      else if (fs.id === 'jet') a[3] += 0.12;
      else if (fs.id === 'saw') a[1] += 0.15;
      else if (fs.id === 'tesla') a[2] += 0.12;
    }
    if (ls) {
      if (ls.id === 'sweep' || ls.id === 'blade' || ls.id === 'flame') a[5] += 0.22;
      else if (ls.id === 'knee') a[1] += 0.14;
      else if (ls.id === 'ram' || ls.id === 'quake') a[4] += 0.14;
    }
    // sharpen and normalise
    let tot = 0;
    for (let i = 0; i < a.length; i++) {
      a[i] = Math.pow(Math.max(0.02, a[i]), 2.4);
      tot += a[i];
    }
    this.mix.length = 0;
    let best = 0;
    for (let i = 0; i < a.length; i++) {
      this.mix.push(a[i] / tot);
      if (this.mix[i] > this.mix[best]) best = i;
    }
    this.archetype = ANCHORS[best];
    this.blend();
    const b = this.base;
    // reach decides the distance more than the blend does: a long-armed bot keeps out, a short-armed one has to work its way inside
    b.range += (reachRel - 0.5) * 0.5 + (legRel - 0.5) * 0.12;
    // nobody is a spectator: the blend of the anchors is pulled toward the willingness of a normal fighter, so two patient bots still make a fight of it
    b.aggression = 0.82 + (b.aggression - 0.82) * 0.6;
    b.exchange[0] = Math.max(2, b.exchange[0]);
    b.exchange[1] = Math.max(b.exchange[0] + 1, b.exchange[1]);
    b.circle *= 0.85 + 0.35 * agile;
    b.bounceHz *= 0.85 + 0.35 * agile;
    // the heavy and powerful commit to the big punches and the special; the fragile stay mobile
    b.special *= 0.8 + 0.3 * power + (fs && fs.reactive ? 0.15 : 0.2) + (ls ? 0.1 : 0);
    b.trade *= 0.7 + 0.6 * tough;
    b.id = this.archetype;
    b.name = ARCHETYPE_NAME[this.archetype];
    b.blurb = `${ARCHETYPE_NAME[this.archetype]}: ${fs?.name ?? 'fists'} and ${ls?.name ?? 'legs'}.`;
    // leg specials pull the attacks that carry them
    if (ls) {
      if (ls.id === 'sweep' || ls.id === 'flame' || ls.id === 'blade') b.target.legs = (b.target.legs ?? 0.5) + 0.18;
      if (ls.id === 'knee') b.target.head = (b.target.head ?? 1) + 0.1;
    }
    if (fs && fs.id === 'tesla') b.target.head = (b.target.head ?? 1) + 0.15;
  }

  private blend(): void {
    const b = this.base;
    const zero = (): void => {
      b.range = b.bounceAmp = b.bounceHz = b.aggression = b.counter = b.trade = b.clinch = b.grapple = b.circle = b.taunt = b.pressure = b.special = b.guardUp = 0;
      b.exchange[0] = b.exchange[1] = 0;
      for (const k of STRIKE_IDS) b.strike[k] = 0;
      for (const k of DEF_KEYS) b.defense[k] = 0;
      for (const k of TARGETS) b.target[k] = 0;
    };
    zero();
    for (let i = 0; i < ANCHORS.length; i++) {
      const w = this.mix[i];
      const s = STYLES[ANCHORS[i]];
      b.range += s.range * w;
      b.bounceAmp += s.bounceAmp * w;
      b.bounceHz += s.bounceHz * w;
      b.aggression += s.aggression * w;
      b.exchange[0] += s.exchange[0] * w;
      b.exchange[1] += s.exchange[1] * w;
      for (const k of STRIKE_IDS) b.strike[k] += s.strike[k] * w;
      for (const k of DEF_KEYS) b.defense[k] += s.defense[k] * w;
      b.counter += s.counter * w;
      b.trade += s.trade * w;
      b.clinch += s.clinch * w;
      b.grapple += s.grapple * w;
      b.circle += s.circle * w;
      b.taunt += s.taunt * w;
      b.pressure += s.pressure * w;
      b.special += s.special * w;
      for (const k of TARGETS) b.target[k] = (b.target[k] ?? 0) + (s.target[k] ?? 0.3) * w;
      b.guardUp += s.guardUp * w;
    }
    b.exchange[0] = Math.max(1, Math.round(b.exchange[0]));
    b.exchange[1] = Math.max(b.exchange[0], Math.round(b.exchange[1]));
  }

  // ---- coach ----------------------------------------------------------------------------------------------------------------

  /** the corner shouts: the order shapes the temperament for `secs` seconds (a repeat renews it) */
  nudge(cmd: CoachCmd, secs: number): void {
    // an order of the same family replaces its sibling (attack vs defend, one target group at a time)
    const fam = (c: CoachCmd): string => (c === 'attack' || c === 'defend' ? 'stance' : c === 'special' ? 'special' : 'target');
    for (let i = this.orders.length - 1; i >= 0; i--) if (this.orders[i].cmd === cmd || fam(this.orders[i].cmd) === fam(cmd)) this.orders.splice(i, 1);
    this.orders.push({ cmd, from: this.clock, until: this.clock + secs });
    this.nextAt = 0;
  }

  /** the order of this kind in force (0..1 strength incl. fade in / out), or 0 */
  order(cmd: CoachCmd): number {
    for (const o of this.orders) {
      if (o.cmd !== cmd) continue;
      if (this.clock >= o.until) return 0;
      return clamp((this.clock - o.from) / 0.35, 0, 1) * clamp((o.until - this.clock) / 1.6, 0, 1);
    }
    return 0;
  }

  /** is any order of this kind still in force (no fade) */
  has(cmd: CoachCmd): boolean {
    for (const o of this.orders) if (o.cmd === cmd && this.clock < o.until) return true;
    return false;
  }

  /** the target group order in force */
  get targetOrder(): CoachCmd | null {
    for (const o of this.orders) if ((o.cmd === 'head' || o.cmd === 'body' || o.cmd === 'legs' || o.cmd === 'arms') && this.clock < o.until) return o.cmd;
    return null;
  }

  /** label of what the bot is under for the tools: the cmd (stance, target) or 'none' */
  get coachKey(): string {
    let key = '';
    for (const o of this.orders) if (this.clock < o.until) key += (key ? '+' : '') + o.cmd;
    return key || 'none';
  }

  /** a strike plan with this target was made (telemetry) */
  notePlan(t: PartTarget | null): void {
    const k = this.targetOrder ?? 'none';
    const row = (this.planned[k] ??= {});
    const name = t ?? 'any';
    row[name] = (row[name] ?? 0) + 1;
  }

  /** a hit of this bot landed on `part` (telemetry) */
  noteHit(part: string): void {
    const k = this.targetOrder ?? 'none';
    const row = (this.landed[k] ??= {});
    row[part] = (row[part] ?? 0) + 1;
  }

  // ---- live ------------------------------------------------------------------------------------------------------------------

  /** call every sim step; the live style is rewritten four times a second */
  update(dt: number, ctx: MatchCtx): void {
    this.clock += dt;
    if (this.clock < this.nextAt) return;
    this.nextAt = this.clock + 0.25;
    this.adapt(ctx);
  }

  /** mood from the picture */
  private adapt(ctx: MatchCtx): void {
    const f = this.f;
    const o = f.opp;
    const L = this.live;
    copyInto(L, this.base);
    L.exchange[0] = this.base.exchange[0];
    const hp = f.hpPct();
    const ohp = o.hpPct();
    const lead = hp - ohp;
    const en = f.energy / f.energyMax;
    const hurt = clamp((0.58 - hp) / 0.42, 0, 1);
    const timeLeft = TUNE.roundSeconds - ctx.roundT;
    const lastRound = ctx.round >= TUNE.rounds;
    // how much the end of the fight is close: the closing seconds of the last round weigh most
    const late = clamp((22 - timeLeft) / 22, 0, 1) * (lastRound ? 1 : 0.55);
    const ahead = clamp((lead - 0.04) / 0.22, 0, 1);
    const behind = clamp((-lead - 0.04) / 0.22, 0, 1);
    let m: Mood = 'steady';

    // ---- losing clearly (a gap of 15%+ in hp, or a spent frame that is behind): the bot stops hiding and goes for a swing
    const gap = ohp - hp;
    const dsp = Math.max(clamp((gap - 0.12) / 0.24, 0, 1), clamp((0.38 - hp) / 0.2, 0, 1) * (gap > 0.04 ? 1 : 0));
    this.desperation += (dsp - this.desperation) * 0.35;
    const dz = this.desperation;
    // second wind: a bot that is being beaten hits a little harder (adrenaline); the base multiplier is the one the scene set
    if (this.baseDmg < 0) this.baseDmg = f.dmgMul;
    f.dmgMul = this.baseDmg * (1 + 0.28 * dz);

    // ---- a hurt bot covers up, backs off and looks for the clinch (and swings when there is nothing to lose)
    if (hurt > 0) {
      const desperate = Math.max(clamp((0.2 - hp) / 0.2, 0, 1) * (behind > 0.5 ? 1 : 0), dz * 0.8);
      L.aggression *= 1 - 0.38 * hurt * (1 - desperate);
      L.defense.block *= 1 + 0.8 * hurt;
      L.defense.cover *= 1 + 1.4 * hurt;
      L.defense.back *= 1 + 0.6 * hurt;
      L.defense.eat *= 1 - 0.6 * hurt;
      L.clinch = Math.min(1, L.clinch + 0.32 * hurt);
      L.guardUp = Math.min(1, L.guardUp + 0.35 * hurt);
      L.range += 0.28 * hurt;
      L.trade *= 1 - 0.55 * hurt + desperate * 1.2;
      L.counter = Math.min(0.95, L.counter + 0.22 * hurt);
      L.pressure *= 1 - 0.6 * hurt;
      L.special *= 1 + 0.45 * hurt;
      L.circle *= 1 + 0.2 * hurt;
      if (hurt > 0.3) m = 'covering up';
    }

    // ---- all in: heavy shots, specials as soon as they are ready, strings that go on, the foe's worst part, and a clinch to catch the breath
    if (dz > 0.05) {
      L.aggression *= 1 + 0.55 * dz;
      L.pressure += 0.45 * dz;
      L.trade += 0.4 * dz;
      L.range -= 0.2 * dz;
      L.special *= 1 + 1.0 * dz;
      L.exchange[1] = Math.min(6, L.exchange[1] + (dz > 0.4 ? 1 : 0));
      L.strike.cross *= 1 + 0.5 * dz;
      L.strike.hook *= 1 + 0.7 * dz;
      L.strike.uppercut *= 1 + 0.6 * dz;
      L.strike.jab *= 1 - 0.35 * dz;
      L.defense.eat *= 1 + 0.4 * dz;
      L.defense.block *= 1 - 0.3 * dz;
      L.defense.cover *= 1 - 0.5 * dz;
      L.guardUp *= 1 - 0.5 * dz;
      // a spent bot ties the foe up to breathe instead of swinging on fumes
      if (en < 0.4) L.clinch = Math.min(1, L.clinch + 0.4 * dz);
      else L.clinch *= 1 - 0.4 * dz;
      if (dz > 0.3) m = 'chasing the fight';
    }

    // ---- ahead on points: manage the distance, counter, let the clock run (but a leader still works: it only gets patient, never passive)
    if (ahead > 0 && hurt < 0.4 && ohp > 0.42) {
      const k = ahead * (0.35 + 0.65 * late);
      L.aggression *= 1 - 0.2 * k;
      L.range += 0.3 * k;
      L.circle *= 1 + 0.3 * k;
      L.pressure *= 1 - 0.45 * k;
      L.counter = Math.min(0.95, L.counter + 0.2 * k);
      L.trade *= 1 - 0.5 * k;
      L.defense.back *= 1 + 0.4 * k;
      L.defense.side *= 1 + 0.35 * k;
      L.defense.eat *= 1 - 0.4 * k;
      L.strike.jab *= 1 + 0.5 * k;
      L.strike.frontKick *= 1 + 0.5 * k;
      L.taunt *= 1 + 1.0 * k;
      if (k > 0.25) m = 'protecting the lead';
    }

    // ---- the opponent is wounded: smell blood, go and finish it (a bot that is not itself in trouble)
    if (ohp < 0.42 && hurt < 0.35 && en > 0.15) {
      const k = clamp((0.42 - ohp) / 0.3, 0, 1);
      L.aggression *= 1 + 0.35 * k;
      L.pressure += 0.45 * k;
      L.range -= 0.22 * k;
      L.special *= 1 + 0.5 * k;
      L.exchange[1] = Math.min(6, L.exchange[1] + (k > 0.5 ? 1 : 0));
      L.clinch *= 1 - 0.5 * k;
      if (k > 0.2) m = 'pressing';
    }

    // ---- behind late: nothing to lose
    if (behind > 0 && hurt < 0.7) {
      const k = behind * (0.3 + 0.7 * late);
      L.aggression *= 1 + 0.45 * k;
      L.range -= 0.3 * k;
      L.pressure += 0.5 * k;
      L.trade += 0.3 * k;
      L.special *= 1 + 0.6 * k;
      L.exchange[1] = Math.min(6, L.exchange[1] + (k > 0.5 ? 1 : 0));
      L.defense.eat *= 1 + 0.4 * k;
      L.clinch *= 1 - 0.5 * k;
      if (k > 0.3) m = 'chasing the fight';
    }

    // ---- momentum: the one who swings the exchange keeps the pressure on
    const mom = ctx.momentum * (f.idx === 0 ? 1 : -1);
    if (mom > 0.35 && hurt < 0.3) {
      L.pressure += 0.3 * (mom - 0.35);
      L.aggression *= 1 + 0.15 * (mom - 0.35);
    } else if (mom < -0.45) {
      L.defense.cover *= 1.2;
      L.guardUp = Math.min(1, L.guardUp + 0.1);
    }

    // ---- energy: a gassed bot stops kicking and big swings, stays out of reach and clinches to breathe
    if (en < 0.32) {
      const k = (0.32 - en) / 0.32;
      L.aggression *= 1 - 0.4 * k;
      L.strike.frontKick *= 1 - 0.6 * k;
      L.strike.roundhouse *= 1 - 0.6 * k;
      L.strike.uppercut *= 1 - 0.4 * k;
      L.clinch = Math.min(1, L.clinch + 0.2 * k);
      L.range += 0.2 * k;
      L.circle *= 1 - 0.2 * k;
      if (k > 0.4 && m === 'steady') m = 'running on empty';
    }

    // ---- the opponent's weaknesses: the damaged limb draws the attacks
    this.focus = null;
    let weakKey: PartTarget | null = null;
    let weakFrac = 0;
    const legFrac = Math.max(o.detached.legL ? 0 : o.partFrac('legL'), o.detached.legR ? 0 : o.partFrac('legR'));
    const armFrac = Math.max(o.detached.armL ? 0 : o.partFrac('armL'), o.detached.armR ? 0 : o.partFrac('armR'));
    const headFrac = o.partFrac('head');
    const coreFrac = Math.max(o.partFrac('core'), o.partFrac('chest'));
    if (legFrac > weakFrac && !(o.detached.legL && o.detached.legR)) {
      weakFrac = legFrac;
      weakKey = 'legs';
    }
    if (armFrac > weakFrac) {
      weakFrac = armFrac;
      weakKey = 'arms';
    }
    if (headFrac > weakFrac + 0.1) {
      weakFrac = headFrac;
      weakKey = 'head';
    }
    if (coreFrac > weakFrac + 0.15) {
      weakFrac = coreFrac;
      weakKey = 'core';
    }
    if (weakKey && weakFrac > 0.42) {
      const k = clamp((weakFrac - 0.42) / 0.4, 0, 1);
      const boost = 1 + 2.4 * k + 1.5 * k * dz;
      if (weakKey === 'core') {
        L.target.core = (L.target.core ?? 0.5) * boost;
        L.target.chest = (L.target.chest ?? 0.5) * (1 + 1.4 * k);
      } else L.target[weakKey] = (L.target[weakKey] ?? 0.5) * boost;
      if (weakKey === 'legs') {
        L.strike.lowKick *= 1 + 1.2 * k;
      }
      if (k > 0.35 && (weakKey === 'legs' || weakKey === 'arms')) {
        this.focus = weakKey;
        if (m === 'steady') m = 'hunting a limb';
      }
    }
    // a detached limb or a dead arm is a gift: go to the body
    if (o.detached.armL && o.detached.armR) L.target.core = (L.target.core ?? 0.5) * 1.6;

    // ---- what the opponent does: a kicker is closed down, a guard-hugger is hit low and grabbed, a runner is chased
    const share = this.observe();
    if (share.kick > 0.5) {
      L.range -= 0.12 * (share.kick - 0.5) * 2;
      L.pressure += 0.12;
    }
    if (share.guard > 0.35) {
      L.grapple *= 1.5;
      L.clinch = Math.min(1, L.clinch + 0.08);
      L.strike.lowKick *= 1.3;
      L.special *= 1.2;
    }

    // ---- coach orders on top (moderate, 8..12 s, fade in / out)
    this.applyOrders(L);
    if (m === 'steady' && this.orders.length) for (const c of this.orders) if (this.clock < c.until) m = 'coached';
    this.mood = m;
    // sanity
    L.range = clamp(L.range, -0.3, 1.4);
    L.aggression = clamp(L.aggression, 0.12, 1.9);
    L.pressure = clamp(L.pressure, 0, 1.6);
    L.guardUp = clamp(L.guardUp, 0, 1);
    L.clinch = clamp(L.clinch, 0, 1);
    L.exchange[0] = clamp(L.exchange[0], 1, 5);
    L.exchange[1] = clamp(Math.max(L.exchange[0], L.exchange[1]), 1, 6);
  }

  private observe(): { kick: number; guard: number } {
    // the opponent's brain telemetry is not reachable from here without a cycle: the director fills `foeKick` / `foeGuard`
    return { kick: this.foeKick, guard: this.foeGuard };
  }

  /** the director passes what it has seen of the opponent (cheap, every few seconds) */
  watch(kickShare: number, guardShare: number): void {
    this.foeKick = kickShare;
    this.foeGuard = guardShare;
  }

  private applyOrders(L: FightStyle): void {
    for (const o of this.orders) {
      if (this.clock >= o.until) continue;
      const k = this.order(o.cmd);
      if (k <= 0) continue;
      switch (o.cmd) {
        case 'attack':
          L.aggression *= 1 + 0.45 * k;
          L.pressure += 0.55 * k;
          L.range -= 0.3 * k;
          L.trade += 0.25 * k;
          L.defense.eat *= 1 + 0.35 * k;
          L.clinch *= 1 - 0.7 * k;
          L.exchange[1] = Math.min(6, L.exchange[1] + (k > 0.5 ? 1 : 0));
          L.taunt *= 1 - 0.8 * k;
          break;
        case 'defend':
          L.aggression *= 1 - 0.5 * k;
          L.pressure *= 1 - 0.9 * k;
          L.range += 0.28 * k;
          L.guardUp = Math.min(1, L.guardUp + 0.5 * k);
          L.defense.block *= 1 + 0.7 * k;
          L.defense.cover *= 1 + 1.0 * k;
          L.defense.slip *= 1 + 0.4 * k;
          L.defense.back *= 1 + 0.5 * k;
          L.defense.eat *= 1 - 0.8 * k;
          L.counter = Math.min(0.95, L.counter + 0.3 * k);
          L.trade *= 1 - 0.8 * k;
          break;
        case 'head':
          this.pull(L, ['head'], k);
          L.strike.hook *= 1 + 0.35 * k;
          L.strike.cross *= 1 + 0.25 * k;
          L.strike.jab *= 1 + 0.2 * k;
          L.strike.roundhouse *= 1 + 0.3 * k;
          L.strike.lowKick *= 1 - 0.5 * k;
          break;
        case 'body':
          this.pull(L, ['chest', 'core'], k);
          L.strike.uppercut *= 1 + 0.45 * k;
          L.strike.frontKick *= 1 + 0.5 * k;
          L.strike.hook *= 1 + 0.15 * k;
          break;
        case 'legs':
          this.pull(L, ['legs'], k);
          L.strike.lowKick *= 1 + 1.8 * k;
          L.strike.roundhouse *= 1 + 0.3 * k;
          L.strike.uppercut *= 1 - 0.5 * k;
          break;
        case 'arms':
          this.pull(L, ['arms'], k);
          L.strike.jab *= 1 + 0.35 * k;
          L.strike.hook *= 1 + 0.25 * k;
          L.strike.lowKick *= 1 - 0.4 * k;
          break;
        case 'special':
          L.special *= 1 + 3.2 * k;
          L.aggression *= 1 + 0.18 * k;
          L.defense.eat *= 1 + 0.15 * k;
          break;
      }
    }
  }

  /** push the target weights toward these parts (the others fade) */
  private pull(L: FightStyle, parts: PartTarget[], k: number): void {
    for (const t of TARGETS) {
      const v = L.target[t] ?? 0.3;
      L.target[t] = parts.includes(t) ? v * (1 + 4 * k) + 0.25 * k : v * (1 - 0.7 * k);
    }
  }

  /** is the strike id one the style weights (tools) */
  static isStrike(id: string): id is StrikeId {
    return (STRIKE_IDS as readonly string[]).includes(id);
  }
}
