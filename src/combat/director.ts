import { clamp } from '../anim/curves';
import type { Rng } from '../core/rng';
import { Brain, type HurtMode } from './brain';
import type { Fighter } from './fighter';
import { CoachSystem } from './coach';
import { SpecialsSystem } from './specials';
import type { StyleId } from './styles';
import { TieUp, tieUpStrength, throwDefence } from './grapple';
import { Temperament } from './temperament';
import { TUNE } from './tuning';
import type { HitEvent } from './types';
import type { World } from './world';
import { RS } from '../anim/reaction';

/**
 * The fight director (DESIGN 7.1b): sits above both brains and shapes the TEMPO of the fight; it does not hand out turns. Both brains
 * decide continuously and independently (brain.ts think()), so trades, counters and interrupts happen on their own. The director keeps
 * the feeling-out window of round 1, swings the momentum / heat when somebody lands a big shot (the hitter presses, the victim goes into
 * survival: cover / angle off / retreat / clinch / fire back), clears the ring for the referee's count, breaks stalemates, lets the
 * grapplers look for the tie-up and keeps the telemetry the sim tools and the commentary read.
 */
export type DirPhase = 'idle' | 'feel' | 'exchange' | 'reset' | 'pressure' | 'finish' | 'clinch' | 'knockdown' | 'recover' | 'break' | 'ko';

export interface DirectorEvent {
  kind: 'exchange' | 'probe' | 'counter' | 'swing' | 'knockdown' | 'getup' | 'clinch' | 'shove' | 'grapple' | 'stalemate' | 'finish' | 'taunt' | 'pressure';
  /** fighter index the event is about (starter / winner of the swing) */
  who: number;
}

export interface DirectorStats {
  exchanges: number;
  probes: number;
  counters: number;
  swings: number;
  stalemates: number;
  grapples: number;
  strikes: number;
  /** live seconds simulated */
  liveT: number;
  /** seconds of dead air: no strike for 2.5 s or longer AND nothing else going on (no count, clinch, grapple, bot on the floor), summed */
  quietT: number;
  /** same, but only strikes count as action (the count and the grapples are quiet too) */
  quietRawT: number;
  /** seconds both bots stood about (no motion) */
  idleBoth: number;
}

export class FightDirector {
  readonly brains: [Brain, Brain];
  /** dynamic temperaments (no chosen styles any more): derived from the build, rewritten live from the fight */
  readonly temper: [Temperament, Temperament];
  /** the part specials of both bots (cooldowns, effects, stats) */
  readonly specials: SpecialsSystem;
  /** the corner: coach yells from the bus nudge the temperament (coach.ts) */
  readonly coach: CoachSystem;
  /** dominant temperament anchors, for the HUD labels and the stance pose */
  readonly archetypes: [StyleId, StyleId];
  readonly world: World;
  readonly rng: Rng;
  phase: DirPhase = 'idle';
  t = 0;
  roundT = 0;
  round = 1;
  /** -1..1, + = favours fighter 0 */
  momentum = 0;
  readonly stats: DirectorStats = { exchanges: 0, probes: 0, counters: 0, swings: 0, stalemates: 0, grapples: 0, strikes: 0, liveT: 0, quietT: 0, quietRawT: 0, idleBoth: 0 };
  onEvent: ((e: DirectorEvent) => void) | null = null;

  private feelUntil = 0;
  private lastStrikeT = 0;
  private lastActionT = 0;
  private nextTempoAt = 0;
  private downSeen = [false, false];
  private readonly evadedSeen = [0, 0];
  private recoverUntil = 0;
  /** the bot on the floor was thrown on a fresh frame and scrambles up without a count */
  private quickUp = false;
  private heatUntil = [0, 0];
  private pressureUntil = [0, 0];
  private lastTauntT = -99;
  private idleRun = 0;
  /** clean hits taken per fighter (match clock), last two seconds */
  private readonly takenAt: [number[], number[]] = [[], []];
  /** stun-lock governor: flinches to shorten after this step's hits */
  private readonly gov: Array<{ f: Fighter; n: number }> = [];
  /**
   * the rhythm of the fight: strikes of EITHER bot that follow each other closely are one exchange. It runs for 3-8 strikes (both bots staying in the
   * pocket, answering each other, no footwork reset in between), then both bots reset for 1-2.5 s (footwork, feints) before the next one starts
   */
  private exchN = 0;
  private exchTarget = 0;
  private exchLastT = -99;
  private exchCoolUntil = 0;
  /** exchanges played / strikes in them (telemetry) */
  exchangesPlayed = 0;

  /** `_styles` is ignored (kept so that old callers keep compiling): temperaments are derived from the builds */
  constructor(world: World, a: Fighter, b: Fighter, _styles: unknown, difficulty: [number, number], rng: Rng) {
    this.world = world;
    this.rng = rng;
    this.temper = [new Temperament(a), new Temperament(b)];
    this.archetypes = [this.temper[0].archetype, this.temper[1].archetype];
    this.brains = [new Brain(a, this.temper[0], difficulty[0], rng.fork('b0')), new Brain(b, this.temper[1], difficulty[1], rng.fork('b1'))];
    this.specials = new SpecialsSystem(world, a, b, rng.fork('sp'));
    this.brains[0].specials = this.brains[1].specials = this.specials;
    this.specials.onTactic = (kind, f, secs): void => this.onTactic(kind, f, secs);
    this.coach = new CoachSystem(this, rng.fork('coach'));
    a.anim.setStyle(this.archetypes[0]);
    b.anim.setStyle(this.archetypes[1]);
    this.brains[0].foe = this.brains[1];
    this.brains[1].foe = this.brains[0];
    for (let i = 0; i < 2; i++) {
      const br = this.brains[i];
      br.clock = (): number => this.world.matchTime;
      br.onCounter = (x): void => this.onCounter(x);
      br.onStrike = (x, id): void => this.onStrike(x, id);
    }
  }

  /** release the bus subscription of the corner (the match is over) */
  dispose(): void {
    this.coach.dispose();
  }

  /** a round (re)starts: clear plans, set the feeling-out window */
  startRound(round: number): void {
    this.round = round;
    this.roundT = 0;
    this.phase = round === 1 ? 'feel' : 'reset';
    this.feelUntil = round === 1 ? this.rng.range(4.5, 8) : this.rng.range(1.2, 2.6);
    this.nextTempoAt = this.t + 0.5;
    this.momentum *= 0.3;
    this.lastStrikeT = this.t;
    for (const b of this.brains) {
      b.reset();
      b.hurt = 'none';
      b.goto = null;
      b.holdUntil = 0;
      b.pressure = 0;
      b.heat = 1;
      b.urge = 0;
      b.feel = round === 1;
    }
    this.downSeen[0] = this.downSeen[1] = false;
    this.exchN = 0;
    this.exchCoolUntil = 0;
    this.exchLastT = -99;
  }

  private emit(kind: DirectorEvent['kind'], who: number): void {
    this.onEvent?.({ kind, who });
  }

  // ---- world events ---------------------------------------------------------------------------------------------

  onHit(e: HitEvent, atk: Fighter, def: Fighter): void {
    const ia = atk.idx;
    const id = def.idx;
    this.lastStrikeT = this.t;
    const sign = ia === 0 ? 1 : -1;
    const B = this.brains;
    const now = this.world.matchTime;
    // a contact keeps the exchange alive; while it runs, the bot that was hit or had to block fires back within a few tenths of a second
    this.exchLastT = now;
    const answer = now >= this.exchCoolUntil;
    this.specials.onHit(e, atk, def);
    // a shot caught on the forearm is a partial block (half damage, world.ts): to the fighters it is a blocked shot, not a landed one
    const caught = !e.blocked && !e.parried && !e.stagger && (e.part === 'armL' || e.part === 'armR') && !e.detached;
    if (!e.blocked && !e.parried && !caught) this.temper[ia].noteHit(e.part);
    if (e.parried) {
      this.shift(-sign * 0.22);
      B[ia].onResult('parry');
      return;
    }
    if (e.blocked || caught) {
      this.shift(sign * 0.03);
      B[ia].onResult('block');
      if (answer) B[id].returnFire('block', 0.12);
      else B[id].returnFire('block', 0.12 + this.exchCoolUntil - now);
      return;
    }
    B[ia].onResult('hit');
    if (e.stagger && !e.knockdown) B[ia].swarm(1.6);
    if (answer && !e.knockdown && !e.stagger) B[id].returnFire('hit', 0.2);
    // stun-lock governor: the more clean hits a bot has taken in the last two seconds, the shorter the flinch of the next one, so it regains
    // control (and its brain gets to cover, step out, tie up or fire back) instead of being chained through a whole string
    {
      const ts = this.takenAt[id];
      const now = this.world.matchTime;
      ts.push(now);
      while (ts.length > 0 && now - ts[0] > 2.0) ts.shift();
      if (ts.length >= 2) this.gov.push({ f: def, n: ts.length });
    }
    const big = e.force >= 0.8 || e.crit || e.knockdown || e.stagger || e.detached;
    this.shift(sign * (0.08 + e.force * 0.2 + (e.crit ? 0.1 : 0) + (big ? 0.12 : 0)));
    // two clean hits in a row without an answer: the bot has to get out of there (cover, angle off, clinch or fire back)
    const survive = B[id].noteTaken();
    if (big && !e.knockdown) {
      // a big shot: the hitter presses (heat, pressure, the next string straight away), the victim covers up, angles off, retreats, swings back or looks for the clinch
      this.heatUntil[ia] = this.t + 2.6;
      this.pressureUntil[ia] = this.t + 3.2;
      B[ia].press(2.0);
      this.sendHurt(B[id], def);
      this.emit('swing', ia);
      this.stats.swings++;
    } else if (survive && !e.knockdown && def.state !== 'down') {
      this.sendHurt(B[id], def);
    }
  }

  /** a part special changed the picture: the attacker presses on (Jet Fist), a bot that is on fire backs off the flames */
  private onTactic(kind: 'press' | 'retreat' | 'cover', f: Fighter, secs: number): void {
    const b = this.brains[f.idx];
    if (kind === 'press') {
      this.heatUntil[f.idx] = this.t + secs + 0.8;
      b.press(secs);
    } else b.setHurt(kind, secs);
  }

  private sendHurt(b: Brain, f: Fighter): void {
    const st = b.style;
    const low = f.hpPct() < 0.35;
    const cornered = Math.hypot(f.x, f.z) > 3.6;
    const arms = f.armUsable(0) || f.armUsable(1);
    const dsp = b.temper.desperation;
    const w: Array<[HurtMode, number]> = [
      ['cover', (0.8 + (low ? 0.5 : 0) + st.defense.cover) * (arms ? 1 : 0.2) * (1 - 0.6 * dsp)],
      ['angle', (0.45 + 0.9 * b.skill + st.circle * 0.3) * (cornered ? 0.5 : 1) * (f.energy > 14 ? 1 : 0.3)],
      ['retreat', (0.6 + st.defense.back) * (cornered ? 0.25 : 1)],
      ['desperate', (0.25 + st.trade * 1.4 + st.aggression * 0.3 + 0.55 * clamp((b.beat - 1.5) / 2, 0, 1) + 2.2 * dsp) * (arms ? 1 : 0.2)],
      ['clinch', (st.clinch * 3 + (low ? 0.35 : 0) + (cornered ? 0.7 : 0)) * (arms ? 1 : 0.2)],
    ];
    let total = 0;
    for (const x of w) total += x[1];
    let r = this.rng.next() * total;
    let mode: HurtMode = 'cover';
    for (const x of w) {
      r -= x[1];
      if (r <= 0) {
        mode = x[0];
        break;
      }
    }
    b.setHurt(mode, this.rng.range(0.9, 1.6));
  }

  private shift(d: number): void {
    this.momentum = clamp(this.momentum + d, -1, 1);
  }

  private onCounter(b: Brain): void {
    this.stats.counters++;
    const i = b.f.idx;
    this.shift(i === 0 ? 0.12 : -0.12);
    this.emit('counter', i);
    this.lastStrikeT = this.t;
  }

  private onStrike(b: Brain, id: string): void {
    this.stats.strikes++;
    this.lastStrikeT = this.t;
    void id;
    const now = this.world.matchTime;
    if (now < this.exchCoolUntil) return;
    if (now - this.exchLastT > 1.4 || this.exchN === 0) {
      // a new exchange: its length is rolled now (a lopsided or finishing fight runs longer, a feeling-out one shorter)
      this.exchN = 0;
      const fin = this.isFinish() ? 2 : 0;
      this.exchTarget = (this.round === 1 && this.roundT < this.feelUntil ? this.rng.int(2, 5) : this.rng.int(3, 9)) + fin;
      this.exchangesPlayed++;
      this.stats.exchanges++;
    }
    this.exchLastT = now;
    this.exchN++;
    const A = this.brains[0];
    const B = this.brains[1];
    if (this.exchN >= this.exchTarget) {
      // enough: both bots take their breather (footwork, feints), then the next exchange
      const cool = this.rng.range(1.0, 2.5);
      this.exchCoolUntil = now + cool + 0.35;
      this.exchN = 0;
      A.breakOff(cool + 0.35);
      B.breakOff(cool + 0.35);
    } else {
      A.engagedUntil = B.engagedUntil = now + 1.5;
    }
    void b;
  }

  /** the contest inside the clinch in progress (who has the position, see grapple.ts) */
  private readonly tie = new TieUp();
  private strainT = 0;

  onClinch(): void {
    this.phase = 'clinch';
    const [A, B] = this.brains;
    const now = this.world.matchTime;
    this.tie.begin(tieUpStrength(A.f, A.skill, A.style.grapple, now), tieUpStrength(B.f, B.skill, B.style.grapple, now));
    this.strainT = 0;
    this.insideAt = now + 0.5;
    this.insideN = 0;
    this.pinned = false;
    A.reset();
    B.reset();
    this.emit('clinch', 0);
  }

  // ---- the work inside the tie-up ---------------------------------------------------------------------------------

  private insideAt = 0;
  private insideN = 0;
  private pinned = false;
  /** (tools) short shots thrown inside clinches, per attacker, and rope pins */
  readonly inside = { shots: [0, 0], pins: 0, byKind: {} as Record<string, number> };

  /**
   * While the two are tied up and nobody has won the position yet, the bot that is winning the struggle walks the other one back (the pair drifts
   * along the push, toward the ropes) and works inside: short hooks to the body, a short uppercut, knees to the belly and the thighs. The other
   * bot fights for it with the odd shot of its own, and a bot that is pinned against the ropes takes more of it. The shots go through the same
   * scripted-damage path as the knees of the plum clinch (no block, no detach roll), so they stay small: they wear the bot down and soften it
   * for the throw, the shove-off or the stuffed attempt that ends the clinch.
   */
  private insideWork(dt: number): void {
    const w = this.world;
    const [A, B] = this.brains;
    const fa = A.f;
    const fb = B.f;
    if (fa.state !== 'clinch' || fb.state !== 'clinch') return;
    const dom = this.tie.dom;
    const lead = dom >= 0 ? fa : fb;
    const back = lead === fa ? fb : fa;
    const mag = clamp(Math.abs(dom), 0, 1.2);
    // the push: the whole pair is walked toward the loser's side (the clinch itself keeps the bodies chest to chest and drifts them to the middle at half a metre per second)
    if (mag > 0.12) {
      const dx = back.x - lead.x;
      const dz = back.z - lead.z;
      const l = Math.hypot(dx, dz) || 1;
      const v = (0.7 + 1.5 * Math.min(1, mag)) * dt;
      fa.x += (dx / l) * v;
      fa.z += (dz / l) * v;
      fb.x += (dx / l) * v;
      fb.z += (dz / l) * v;
    }
    // pinned: the loser's back is against the ropes while the other one leans on it
    const rad = Math.hypot(back.x, back.z);
    const outward = rad > 0 ? (back.x * (back.x - lead.x) + back.z * (back.z - lead.z)) / (rad * (Math.hypot(back.x - lead.x, back.z - lead.z) || 1)) : 0;
    const pinNow = rad > w.apothem - 1.0 && outward > 0.45 && mag > 0.25;
    if (pinNow && !this.pinned) {
      this.pinned = true;
      this.inside.pins++;
      w.sink.callout?.('PINNED ON THE ROPES', 'info', back);
    }
    const now = w.matchTime;
    if (now < this.insideAt) return;
    // who works: the leader, mostly; the other one fights back now and then while the position is still open
    const worker = this.rng.chance(mag > 0.45 ? 0.85 : 0.62) ? lead : back;
    const target = worker.opp;
    const bw = this.brains[worker.idx];
    this.insideAt = now + this.rng.range(0.5, 0.8) * (this.pinned && worker === lead ? 0.8 : 1) * (worker === lead ? 1 : 1.5);
    const arms = worker.armUsable(0) || worker.armUsable(1);
    const legs = worker.legUsable(0) && worker.legUsable(1);
    if (!arms && !legs) return;
    const aggr = 0.55 + 0.35 * bw.style.grapple + 0.2 * bw.style.aggression;
    // the shot: a short hook to the body, a short uppercut (to the chest, or the chin of a bot that is bent over), a knee to the belly or the thighs
    const ws: Array<[string, number]> = [
      ['clinchBody', arms ? 1.0 : 0],
      ['clinchUpper', arms ? 0.55 : 0],
      ['clinchKnee', legs ? (this.pinned ? 1.2 : 0.75) : 0],
    ];
    let total = 0;
    for (const x of ws) total += x[1];
    let r = this.rng.next() * total;
    let kind = ws[0][0];
    for (const x of ws) {
      r -= x[1];
      if (r <= 0) {
        kind = x[0];
        break;
      }
    }
    const pin = this.pinned && worker === lead ? 1.3 : 1;
    const str = clamp(0.5 + 0.5 * mag, 0.45, 1.1) * (worker === lead ? 1 : 0.7) * pin * aggr;
    let part: 'head' | 'chest' | 'core' | 'legs' = 'core';
    let dmg = 5;
    let force = 0.3;
    if (kind === 'clinchUpper') {
      part = target.partFrac('head') < 0.9 && !target.detached.head && this.rng.chance(0.4) ? 'head' : 'chest';
      dmg = 6;
      force = 0.34;
    } else if (kind === 'clinchKnee') {
      part = this.rng.chance(0.55) ? 'core' : 'legs';
      dmg = 6.5;
      force = 0.36;
    }
    w.grappleHit(worker, target, part, dmg * str, force * clamp(str, 0.6, 1.2), false, kind);
    this.insideN++;
    this.inside.shots[worker.idx]++;
    this.inside.byKind[kind] = (this.inside.byKind[kind] ?? 0) + 1;
    worker.energy = Math.max(0, worker.energy - 1.5);
    target.poise = Math.max(0, target.poise - 5 * str);
    // the shot is seen: the thrower drops its weight and drives (a hook / knee), the other one folds over it
    const rk = worker.anim.react;
    rk.kick(RS.drop, kind === 'clinchKnee' ? 1.8 : 1.4);
    rk.kick(RS.chP, kind === 'clinchUpper' ? -1.2 : 2.2);
    rk.kick(RS.spP, 1.2);
    rk.kick(RS.pvZ, 0.5);
    if (kind === 'clinchKnee') w.sink.cue?.(worker, { t: 0, type: 'stomp', arg: 0.7 });
    else w.sink.cue?.(worker, { t: 0, type: 'servo', arg: 0.6 });
    const tk = target.anim.react;
    tk.kick(RS.chP, kind === 'clinchUpper' ? -1.4 : 2.0);
    tk.kick(RS.drop, 1.0);
    tk.kick(RS.pvZ, -0.7);
    // a bot that has been worked over inside loses the position: the clinch is over with a shove
    if (target.poise <= 0 && this.insideN >= 2 && worker.state === 'clinch') {
      target.poise = target.poiseMax * 0.3;
      w.breakClinch(worker);
    }
  }

  /** a scripted grapple (grapple.ts) started: the camera and commentary treat it like a clinch with a payoff */
  onGrapple(id: string, atk: Fighter): void {
    this.phase = 'clinch';
    this.lastGrabT = this.t;
    this.lastGrapple = id;
    this.stats.grapples++;
    this.emit('grapple', atk.idx);
  }

  /** the bot that lost the struggle for a moment is shoved off by the other... or the other way round: `f` wrenches out of the hold and shoves */
  private breakFree(f: Fighter): void {
    const w = this.world;
    if (f.state !== 'clinch' || w.gs.active) return;
    w.sink.callout?.('BREAKS FREE', 'info', f);
    f.energy = Math.max(0, f.energy - 6);
    w.breakClinch(f);
  }

  /** the pushing and pulling of the tie-up, as posture kicks on the existing reaction springs: the leader leans in, the other braces and gives ground */
  private struggle(dt: number): void {
    this.strainT -= dt;
    if (this.strainT > 0) return;
    this.strainT = 0.36;
    const k = this.tie.strain();
    if (k < 0.12) return;
    const [A, B] = this.brains;
    const lead = this.tie.dom >= 0 ? A.f : B.f;
    const back = lead === A.f ? B.f : A.f;
    lead.anim.react.kick(RS.chP, 1.3 * k);
    lead.anim.react.kick(RS.drop, 0.5 * k);
    back.anim.react.kick(RS.chP, -1.6 * k);
    back.anim.react.kick(RS.drop, 0.9 * k);
    back.anim.react.kick(RS.pvZ, -0.5 * k);
  }

  /**
   * `win` has the position. It goes for knees or a throw when its body and style allow it, otherwise it shoves the other off. The other bot gets
   * to answer the attempt: a sprawl that stuffs it, or a reversal (it wrenches free and shoves instead), both more likely for the stronger,
   * steadier and more skilled; a rocked or tired bot goes over.
   */
  private resolveTie(win: Fighter): void {
    const w = this.world;
    if (w.gs.active || win.state !== 'clinch') return;
    const vic = win.opp;
    const bw = this.brains[win.idx];
    const bv = this.brains[vic.idx];
    const gid = this.pickGrapple(win, vic);
    if (!gid) {
      w.breakClinch(win);
      return;
    }
    const now = w.matchTime;
    const pd = throwDefence(win, vic, this.tie.s[win.idx], this.tie.s[vic.idx], bv.skill, gid === 'plumKnee', now);
    if (this.rng.chance(pd)) {
      this.defended++;
      if (this.rng.chance(0.5)) {
        // reversal: the victim wrenches free and shoves the attacker off
        w.sink.callout?.('REVERSED!', 'info', vic);
        win.energy = Math.max(0, win.energy - 8);
        w.breakClinch(vic);
      } else {
        // sprawl: the hips drop, the attempt is stuffed, the bots are pushed apart; the attacker has wasted its energy
        w.sink.callout?.('STUFFED!', 'info', vic);
        win.energy = Math.max(0, win.energy - 14);
        win.poise = Math.max(0, win.poise - 14);
        const dx = vic.x - win.x;
        const dz = vic.z - win.z;
        const l = Math.hypot(dx, dz) || 1;
        win.leaveClinch();
        vic.leaveClinch();
        win.kbx -= (dx / l) * 1.6;
        win.kbz -= (dz / l) * 1.6;
        vic.kbx += (dx / l) * 1.6;
        vic.kbz += (dz / l) * 1.6;
        this.onClinchBreak(vic);
      }
      bv.heat = Math.max(bv.heat, 1.1);
      return;
    }
    void bw;
    if (!w.gs.start(win, vic, gid)) w.breakClinch(win);
  }

  /** what the bot with the position tries (null = the shove-off): knees with one arm, throws with both arms and legs; its build and temperament pick */
  private pickGrapple(atk: Fighter, vic: Fighter): string | null {
    const st = this.brains[atk.idx].style;
    if (!atk.armUsable(0) && !atk.armUsable(1)) return null;
    // a throw needs the other's balance beaten (rocked, tired or hurt): a fresh, planted bot gets knees instead
    const fresh = vic.rockedUntil <= this.world.matchTime && vic.poise > vic.poiseMax * 0.6 && vic.hpPct() > 0.45;
    const both = atk.armUsable(0) && atk.armUsable(1) && atk.legUsable(0) && atk.legUsable(1);
    const ahead = clamp(this.tie.s[atk.idx] - this.tie.s[vic.idx], -0.4, 0.4);
    // having the position is no promise of a throw: many tie-ups simply end in the shove-off
    if (!this.rng.chance(clamp(0.42 + 0.7 * st.grapple + 0.5 * ahead + (vic.rockedUntil > this.world.matchTime ? 0.2 : 0) + (this.pinned ? 0.15 : 0) + 0.05 * this.insideN, 0.15, 0.92))) return null;
    const ratio = clamp(atk.mass / vic.mass, 0.5, 1.8);
    const ws: Array<[string, number]> = [['plumKnee', 1.0]];
    if (both) {
      ws.push(['hipThrow', (0.8 + 0.6 * (1 - atk.massN)) * (ratio < 0.6 ? 0.4 : 1) * (fresh ? 0.45 : 1)]);
      ws.push(['slam', (0.25 + 0.8 * ratio) * (ratio < 0.7 ? 0.3 : 1) * (fresh ? 0.45 : 1)]);
    }
    let total = 0;
    for (const x of ws) {
      if (x[0] === this.lastGrapple) x[1] *= 0.4;
      total += x[1];
    }
    let r = this.rng.next() * total;
    for (const x of ws) {
      r -= x[1];
      if (r <= 0) return x[0];
    }
    return ws[0][0];
  }

  /** tie-up attempts that the other bot defended (tools) */
  defended = 0;

  private lastGrabT = -99;
  private lastGrapple = '';

  onClinchBreak(shover: Fighter): void {
    this.phase = 'reset';
    this.shift(shover.idx === 0 ? 0.06 : -0.06);
    this.emit('shove', shover.idx);
  }

  // ---- per tick ---------------------------------------------------------------------------------------------------

  /** call once per sim step before World.update */
  update(dt: number): void {
    const w = this.world;
    const [A, B] = this.brains;
    if (!w.live || w.over) {
      if (w.over) this.phase = 'ko';
      return;
    }
    this.t += dt;
    this.roundT += dt;
    this.stats.liveT += dt;
    if (this.gov.length > 0) {
      for (const g of this.gov) if (g.f.state === 'zapped' && g.n >= 3) g.f.zapT = Math.min(g.f.zapT, 0.25);
      for (const g of this.gov) if (g.f.state === 'stun') g.f.stunT = Math.min(g.f.stunT, Math.max(0.08, g.f.stunT * (g.n <= 2 ? 0.8 : g.n === 3 ? 0.55 : 0.35)));
      this.gov.length = 0;
    }
    this.momentum -= this.momentum * Math.min(1, dt * 0.09);
    const fa = A.f;
    const fb = B.f;
    this.specials.update(dt);
    // a strike that went through the air (slip, duck, step out of it): the defender is set up for the counter
    for (let i = 0; i < 2; i++) {
      const f = i === 0 ? fa : fb;
      if (f.evaded !== this.evadedSeen[i]) {
        this.evadedSeen[i] = f.evaded;
        this.brains[i].noteEvaded();
      }
    }
    this.coach.update();
    this.updateTemper(dt);

    // telemetry: quiet stretches and standing about
    const quietRaw = this.t - this.lastStrikeT > 2.5;
    if (quietRaw) this.stats.quietRawT += dt;
    // the referee's count, a clinch, a throw and a bot on the floor are all action: dead air is only what is left
    if (this.phase === 'knockdown' || this.phase === 'clinch' || this.phase === 'recover' || w.gs.active || fa.state === 'down' || fb.state === 'down') this.lastActionT = this.t;
    if (quietRaw && this.t - this.lastActionT > 2.5) this.stats.quietT += dt;
    const still = fa.state === 'idle' && fb.state === 'idle' && Math.hypot(fa.input.fwd, fa.input.side) < 0.1 && Math.hypot(fb.input.fwd, fb.input.side) < 0.1;
    if (still) this.idleRun += dt;
    else this.idleRun = 0;
    if (this.idleRun > 0.5) this.stats.idleBoth += dt;

    // heat / pressure windows
    for (let i = 0; i < 2; i++) {
      const b = this.brains[i];
      const sgn = i === 0 ? 1 : -1;
      const lead = this.momentum * sgn;
      let heat = 1 + clamp(lead, 0, 1) * 0.45;
      if (this.t < this.heatUntil[i]) heat += 0.35;
      // the closing seconds of a round: both go for it
      if (this.roundT > TUNE.roundSeconds - 9) heat += 0.2;
      // the finish: the opponent is hurt
      const oh = this.brains[1 - i].f.hpPct();
      if (oh < 0.3) heat += 0.3;
      b.heat = heat;
      const press = b.style.pressure * (0.3 + 0.7 * clamp(lead + 0.4, 0, 1)) + (this.t < this.pressureUntil[i] ? 0.5 : 0);
      b.pressure = this.phase === 'feel' ? 0 : clamp(press * (b.f.opp.state === 'down' ? 0 : 1) * 0.8, 0, 1);
      if (b.f.hpPct() < 0.3 && lead < 0) b.pressure *= 0.3;
    }

    // ---- knockdown handling: clear the ring, count, get-up
    const downA = fa.state === 'down';
    const downB = fb.state === 'down';
    if (downA || downB) {
      if (this.phase !== 'knockdown') {
        this.phase = 'knockdown';
        for (const b of this.brains) b.reset();
        const idx = downA ? 0 : 1;
        const dn = idx === 0 ? fa : fb;
        const st = this.brains[1 - idx];
        // a takedown (a throw on a fresh bot: it scrambles straight back up): nobody walks anywhere, the thrower stays on its toes beside it
        this.quickUp = dn.getUpAt < 1.2;
        if (this.quickUp) {
          st.goto = null;
          st.holdUntil = 0;
        } else {
          this.emit('knockdown', idx);
          // the standing bot walks to a neutral corner
          st.goto = this.neutralCorner(st.f, this.brains[idx].f);
          st.holdUntil = st.t + 30;
          this.shift(idx === 0 ? -0.4 : 0.4);
        }
      }
      this.downSeen[0] = downA || this.downSeen[0];
      this.downSeen[1] = downB || this.downSeen[1];
      A.update(dt);
      B.update(dt);
      return;
    }
    if (this.phase === 'knockdown') {
      // the downed bot is back on its feet: a short standing recovery before the action resumes
      this.phase = 'recover';
      this.recoverUntil = this.t + (this.quickUp ? 0.35 : 1.0);
      const idx = this.downSeen[0] ? 0 : 1;
      const dz = this.brains[idx];
      const st = this.brains[1 - idx];
      dz.hurt = this.rng.chance(0.55) ? 'cover' : 'retreat';
      dz.hurtUntil = dz.t + (this.quickUp ? 0.4 : 1.0);
      st.goto = null;
      st.holdUntil = this.quickUp ? 0 : st.t + 0.35;
      if (!this.quickUp) this.emit('getup', idx);
      this.downSeen[0] = this.downSeen[1] = false;
    }
    if (this.phase === 'clinch' && fa.state !== 'clinch' && fb.state !== 'clinch') {
      this.phase = 'reset';
    } else if (fa.state === 'clinch' || fb.state === 'clinch') {
      this.phase = 'clinch';
      if (this.world.gs.active) {
        // a scripted grapple is running: it owns both bodies until it ends
      } else {
        // the struggle: whoever wins the position acts (throw, knees or the shove-off); the other may wrench free before that
        const r = this.tie.step(dt, fa.clinchT, this.rng);
        this.struggle(dt);
        this.insideWork(dt);
        if (r.free >= 0) this.breakFree(r.free === 0 ? fa : fb);
        else if (r.winner >= 0) this.resolveTie(r.winner === 0 ? fa : fb);
      }
      A.update(dt);
      B.update(dt);
      return;
    }
    if (this.phase === 'recover' && this.t >= this.recoverUntil) this.phase = 'reset';

    // ---- tempo: no turns. Both brains decide on their own (brain.think); the director only labels the phase and shapes the pace
    const wc = w.matchTime;
    const inExch = this.exchN > 0 && wc - this.exchLastT < 1.4 && wc >= this.exchCoolUntil;
    const busy = A.busy || B.busy || inExch || fa.state === 'move' && fa.attacking || fb.state === 'move' && fb.attacking;
    if (busy) {
      if (this.phase !== 'exchange' && this.phase !== 'finish' && this.phase !== 'feel') this.phase = this.isFinish() ? 'finish' : 'exchange';
    } else if (this.phase === 'exchange' || this.phase === 'finish') {
      this.phase = this.t < this.feelUntil && this.round === 1 ? 'feel' : 'reset';
    }
    if (this.phase === 'feel' && this.roundT > this.feelUntil) this.phase = 'reset';
    if (this.phase === 'recover' && this.t >= this.recoverUntil) this.phase = 'reset';
    const feel = this.round === 1 && this.roundT < this.feelUntil;
    A.feel = B.feel = feel;
    if (this.t >= this.nextTempoAt) {
      this.nextTempoAt = this.t + 0.5;
      this.tempoCheck(busy);
    }
    // stalemate breaker: nobody has thrown for a while and nothing else is going on
    if (!busy && this.t - this.lastStrikeT > 3.0 && this.phase !== 'recover' && !feel) {
      this.stats.stalemates++;
      this.emit('stalemate', 0);
      const mc = this.world.matchTime;
      for (const br of this.brains) {
        br.urge = 1.6 + 1.4 * br.style.aggression;
        br.urgeUntil = mc + 1.8;
        br.resetUntilClear();
      }
      this.lastStrikeT = this.t - 1.2;
    }
    A.update(dt);
    B.update(dt);
  }

  private readonly mctx = { momentum: 0, roundT: 0, round: 1 };
  private watchAt = 0;

  /** the live temperaments follow the fight (4 Hz); what each saw of the other is refreshed every 2 s */
  private updateTemper(dt: number): void {
    const c = this.mctx;
    c.momentum = this.momentum;
    c.roundT = this.roundT;
    c.round = this.round;
    if (this.t >= this.watchAt) {
      this.watchAt = this.t + 2;
      for (let i = 0; i < 2; i++) {
        const foe = this.brains[1 - i];
        const mv = foe.tele.moves;
        let kicks = 0;
        let all = 0;
        for (const k in mv) {
          all += mv[k];
          if (k === 'frontKick' || k === 'roundhouse' || k === 'lowKick' || k.startsWith('sp_k') || k === 'sp_blade' || k === 'sp_sweep' || k === 'sp_flame') kicks += mv[k];
        }
        const live = Math.max(1, foe.tele.distT);
        this.temper[i].watch(all > 3 ? kicks / all : 0.3, foe.tele.guardT / live);
      }
    }
    this.temper[0].update(dt, c);
    this.temper[1].update(dt, c);
  }

  private isFinish(): boolean {
    return this.brains[0].f.hpPct() < 0.28 || this.brains[1].f.hpPct() < 0.28;
  }

  private neutralCorner(stand: Fighter, down: Fighter): { x: number; z: number } {
    // the corner (of the 8) furthest from the downed bot among the ones the standing bot is near
    let best = 0;
    let bd = -1;
    for (let k = 0; k < 8; k++) {
      const ang = (k + 0.5) * (Math.PI / 4);
      const cx = Math.cos(ang) * 3.4;
      const cz = Math.sin(ang) * 3.4;
      const dd = Math.hypot(cx - down.x, cz - down.z) * 1.0 - Math.hypot(cx - stand.x, cz - stand.z) * 0.8;
      if (dd > bd) {
        bd = dd;
        best = k;
      }
    }
    const ang = (best + 0.5) * (Math.PI / 4);
    return { x: Math.cos(ang) * 3.4, z: Math.sin(ang) * 3.4 };
  }

  /**
   * Twice a second: the things that are not a bot's own decision. The dominant bot may showboat when the moment is really quiet (never with
   * the foe hurt or in reach), a grappler goes looking for the tie-up, and the tempo of the opening of round 1 stays low (feel).
   */
  private tempoCheck(busy: boolean): void {
    if (busy) return;
    const feel = this.round === 1 && this.roundT < this.feelUntil;
    const finish = this.isFinish();
    if (feel || finish || this.phase === 'recover' || this.phase === 'knockdown') return;
    for (let i = 0; i < 2; i++) {
      const br = this.brains[i];
      const foe = this.brains[1 - i];
      const lead = this.momentum * (i === 0 ? 1 : -1);
      const f = br.f;
      const o = foe.f;
      if (f.state !== 'idle' || o.state !== 'idle' || br.hurt !== 'none' || foe.hurt !== 'none') continue;
      const dist = f.opponentDist;
      const foeHurt = o.rockedUntil > this.world.matchTime || o.hpPct() < 0.4;
      // showboating: the dominant bot taunts only when the foe is well out of reach and not hurt (never over a foe it should be finishing)
      if (lead > 0.45 && !foeHurt && this.t - this.lastTauntT > 12 && dist > 2.6 && this.rng.chance(br.style.taunt * 0.35)) {
        if (br.gesture('taunt')) {
          this.lastTauntT = this.t;
          this.emit('taunt', i);
          return;
        }
      }
      // a grappler looks for the tie-up when the moment is quiet (the brain walks in and reaches; the director turns the clinch into a throw)
      if (this.t - this.lastGrabT > 6 && dist < 2.6 && !br.busy && this.rng.chance(br.style.grapple * 0.075 * (lead < 0 ? 1.4 : 1))) {
        br.setHurt('clinch', 1.2);
        this.lastGrabT = this.t;
        return;
      }
    }
  }

  summary(): Record<string, unknown> {
    const s = this.stats;
    const min = Math.max(1 / 60, s.liveT / 60);
    return {
      phase: this.phase,
      momentum: +this.momentum.toFixed(2),
      exchanges: s.exchanges,
      probes: s.probes,
      counters: s.counters,
      swings: s.swings,
      stalemates: s.stalemates,
      grapples: s.grapples,
      strikesPerMin: +(s.strikes / min).toFixed(1),
      quietPct: +((100 * s.quietT) / Math.max(1, s.liveT)).toFixed(1),
      quietRawPct: +((100 * s.quietRawT) / Math.max(1, s.liveT)).toFixed(1),
      idlePct: +((100 * s.idleBoth) / Math.max(1, s.liveT)).toFixed(1),
    };
  }
}
