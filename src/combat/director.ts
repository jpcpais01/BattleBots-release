import { clamp } from '../anim/curves';
import type { Rng } from '../core/rng';
import { Brain, type HurtMode } from './brain';
import type { Fighter } from './fighter';
import { CoachSystem } from './coach';
import { SpecialsSystem } from './specials';
import type { StyleId } from './styles';
import { Temperament } from './temperament';
import { TUNE } from './tuning';
import type { HitEvent } from './types';
import type { World } from './world';

/**
 * The fight director (DESIGN 7.1b): sits above both brains and gives the fight a shape. It decides who starts the next exchange and
 * how long it is, keeps a rhythm of feeling-out -> exchanges -> resets, swings the momentum when somebody lands a big shot, sends the
 * hurt bot into cover / retreat / clinch / desperation, clears the ring for the referee's count, breaks stalemates and keeps the
 * telemetry the sim tools and the commentary read.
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

  private nextBeatAt = 0;
  private feelUntil = 0;
  private lastStrikeT = 0;
  private lastActionT = 0;
  private lastBeatWho = -1;
  private beatStreak = 0;
  private downSeen = [false, false];
  private recoverUntil = 0;
  private heatUntil = [0, 0];
  private pressureUntil = [0, 0];
  private lastTauntT = -99;
  private idleRun = 0;

  /** `_styles` is ignored (kept so that old callers keep compiling): temperaments are derived from the builds */
  constructor(world: World, a: Fighter, b: Fighter, _styles: unknown, difficulty: [number, number], rng: Rng) {
    this.world = world;
    this.rng = rng;
    this.temper = [new Temperament(a), new Temperament(b)];
    this.archetypes = [this.temper[0].archetype, this.temper[1].archetype];
    this.brains = [new Brain(a, this.temper[0], difficulty[0], rng.fork('b0')), new Brain(b, this.temper[1], difficulty[1], rng.fork('b1'))];
    this.specials = new SpecialsSystem(world, a, b, rng.fork('sp'));
    this.brains[0].specials = this.brains[1].specials = this.specials;
    this.coach = new CoachSystem(this, rng.fork('coach'));
    a.anim.setStyle(this.archetypes[0]);
    b.anim.setStyle(this.archetypes[1]);
    this.brains[0].foe = this.brains[1];
    this.brains[1].foe = this.brains[0];
    for (let i = 0; i < 2; i++) {
      const br = this.brains[i];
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
    this.nextBeatAt = this.t + this.rng.range(0.6, 1.4);
    this.momentum *= 0.3;
    this.lastStrikeT = this.t;
    for (const b of this.brains) {
      b.reset();
      b.hurt = 'none';
      b.goto = null;
      b.holdUntil = 0;
      b.pressure = 0;
      b.heat = 1;
    }
    this.downSeen[0] = this.downSeen[1] = false;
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
    this.specials.onHit(e, atk, def);
    if (!e.blocked && !e.parried) this.temper[ia].noteHit(e.part);
    if (e.parried) {
      this.shift(-sign * 0.22);
      B[ia].onResult('parry');
      return;
    }
    if (e.blocked) {
      this.shift(sign * 0.03);
      B[ia].onResult('block');
      return;
    }
    B[ia].onResult('hit');
    const big = e.force >= 0.8 || e.crit || e.knockdown || e.stagger || e.detached;
    this.shift(sign * (0.08 + e.force * 0.2 + (e.crit ? 0.1 : 0) + (big ? 0.12 : 0)));
    if (big && !e.knockdown) {
      // a big shot: the hitter gets a pressure window, the victim covers up, retreats, swings back or looks for the clinch
      this.heatUntil[ia] = this.t + 2.6;
      this.pressureUntil[ia] = this.t + 3.2;
      this.sendHurt(B[id], def);
      this.emit('swing', ia);
      this.stats.swings++;
    }
  }

  private sendHurt(b: Brain, f: Fighter): void {
    const st = b.style;
    const low = f.hpPct() < 0.35;
    const w: Array<[HurtMode, number]> = [
      ['cover', 0.9 + (low ? 0.5 : 0) + st.defense.cover],
      ['retreat', 0.8 + st.defense.back],
      ['desperate', 0.25 + st.trade * 1.4 + st.aggression * 0.3],
      ['clinch', st.clinch * 3 + (low ? 0.35 : 0)],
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
    b.hurt = mode;
    b.hurtUntil = b.t + this.rng.range(0.9, 1.7);
    b.reset();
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
    void b;
    void id;
  }

  private clinchDur = 1.2;

  onClinch(): void {
    this.phase = 'clinch';
    this.clinchDur = this.rng.range(0.9, 1.9);
    this.brains[0].reset();
    this.brains[1].reset();
    this.emit('clinch', 0);
  }

  /** a scripted grapple (grapple.ts) started: the camera and commentary treat it like a clinch with a payoff */
  onGrapple(id: string, atk: Fighter): void {
    this.phase = 'clinch';
    this.lastGrabT = this.t;
    this.lastGrapple = id;
    this.stats.grapples++;
    this.emit('grapple', atk.idx);
  }

  /** which grapple (if any) `atk` runs on `vic` out of a clinch: needs working arms and legs, heavier bots slam, lighter ones throw */
  private pickGrapple(atk: Fighter, vic: Fighter): string | null {
    const st = this.brains[atk.idx].style;
    if (!atk.armUsable(0) && !atk.armUsable(1)) return null;
    if (!atk.legUsable(0) || !atk.legUsable(1)) return null;
    if (!this.rng.chance(clamp(0.25 + st.grapple, 0.1, 0.95))) return null;
    const both = atk.armUsable(0) && atk.armUsable(1);
    const ratio = clamp(atk.mass / vic.mass, 0.5, 1.8);
    const ws: Array<[string, number]> = [['plumKnee', 1.0]];
    if (both) {
      ws.push(['hipThrow', (0.8 + 0.6 * (1 - atk.massN)) * (ratio < 0.6 ? 0.4 : 1)]);
      ws.push(['slam', (0.25 + 0.8 * ratio) * (ratio < 0.7 ? 0.3 : 1)]);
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

  private lastGrabT = -99;
  private lastGrapple = '';

  onClinchBreak(shover: Fighter): void {
    this.phase = 'reset';
    this.nextBeatAt = this.t + this.rng.range(0.9, 1.6);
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
    this.momentum -= this.momentum * Math.min(1, dt * 0.09);
    const fa = A.f;
    const fb = B.f;
    this.specials.update(dt);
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
        this.emit('knockdown', idx);
        // the standing bot walks to a neutral corner
        const st = this.brains[1 - idx];
        st.goto = this.neutralCorner(st.f, this.brains[idx].f);
        st.holdUntil = st.t + 30;
        this.shift(idx === 0 ? -0.4 : 0.4);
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
      this.recoverUntil = this.t + 1.4;
      const idx = this.downSeen[0] ? 0 : 1;
      const dz = this.brains[idx];
      const st = this.brains[1 - idx];
      dz.hurt = this.rng.chance(0.55) ? 'cover' : 'retreat';
      dz.hurtUntil = dz.t + 1.3;
      st.goto = null;
      st.holdUntil = st.t + 0.7;
      this.emit('getup', idx);
      this.downSeen[0] = this.downSeen[1] = false;
      this.nextBeatAt = this.t + 1.4;
    }
    if (this.phase === 'clinch' && fa.state !== 'clinch' && fb.state !== 'clinch') {
      this.phase = 'reset';
      this.nextBeatAt = this.t + 0.8;
    } else if (fa.state === 'clinch' || fb.state === 'clinch') {
      this.phase = 'clinch';
      if (this.world.gs.active) {
        // a scripted grapple is running: it owns both bodies until it ends
      } else if (fa.clinchT > this.clinchDur) {
        // the fresher, healthier bot ends it: with a throw / knees when its style and body allow, else the shove
        const sa = fa.energy / fa.energyMax + fa.hpPct() + A.heat * 0.2 + this.rng.range(-0.25, 0.25);
        const sb = fb.energy / fb.energyMax + fb.hpPct() + B.heat * 0.2 + this.rng.range(-0.25, 0.25);
        const atk = sa >= sb ? fa : fb;
        const gid = this.pickGrapple(atk, atk.opp);
        if (!gid || !this.world.gs.start(atk, atk.opp, gid)) this.world.breakClinch(atk);
      }
      A.update(dt);
      B.update(dt);
      return;
    }
    if (this.phase === 'recover' && this.t >= this.recoverUntil) this.phase = 'reset';

    // ---- beats
    const busy = A.busy || B.busy;
    if (busy) {
      if (this.phase !== 'exchange' && this.phase !== 'finish' && this.phase !== 'feel') this.phase = this.isFinish() ? 'finish' : 'exchange';
    } else if (this.phase === 'exchange' || this.phase === 'finish') {
      this.phase = this.t < this.feelUntil && this.round === 1 ? 'feel' : 'reset';
      this.nextBeatAt = Math.max(this.nextBeatAt, this.t + this.resetDur());
    }
    if (this.phase === 'feel' && this.roundT > this.feelUntil) this.phase = 'reset';
    const free = !busy && fa.state === 'idle' && fb.state === 'idle' && A.hurt === 'none' && B.hurt === 'none' && this.phase !== 'recover';
    if (free && this.t >= this.nextBeatAt) this.beat();
    else if (!busy && this.t - this.lastStrikeT > 3.2 && this.phase !== 'recover') {
      // stalemate: somebody has to do something now
      this.stats.stalemates++;
      this.emit('stalemate', 0);
      this.nextBeatAt = 0;
      if (free) this.beat(true);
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

  private resetDur(): number {
    const avg = (this.brains[0].style.aggression * this.brains[0].heat + this.brains[1].style.aggression * this.brains[1].heat) * 0.5;
    const base = this.phase === 'feel' ? this.rng.range(1.2, 2.2) : this.isFinish() ? this.rng.range(0.25, 0.7) : this.rng.range(0.45, 1.35);
    return base * clamp(1.35 - avg * 0.4, 0.6, 1.4);
  }

  private neutralCorner(stand: Fighter, down: Fighter): { x: number; z: number } {
    // the corner (of the 8) furthest from the downed bot among the ones the standing bot is near
    let best = 0;
    let bd = -1;
    for (let k = 0; k < 8; k++) {
      const ang = (k + 0.5) * (Math.PI / 4);
      const cx = Math.cos(ang) * 3.9;
      const cz = Math.sin(ang) * 3.9;
      const dd = Math.hypot(cx - down.x, cz - down.z) * 1.0 - Math.hypot(cx - stand.x, cz - stand.z) * 0.8;
      if (dd > bd) {
        bd = dd;
        best = k;
      }
    }
    const ang = (best + 0.5) * (Math.PI / 4);
    return { x: Math.cos(ang) * 3.9, z: Math.sin(ang) * 3.9 };
  }

  /** choose who starts the next exchange and what it is */
  private beat(urgent = false): void {
    const [A, B] = this.brains;
    const ws: number[] = [];
    let total = 0;
    for (let i = 0; i < 2; i++) {
      const b = this.brains[i];
      const sgn = i === 0 ? 1 : -1;
      let w = b.style.aggression * b.heat * (1 + 0.8 * this.momentum * sgn);
      // an exchange starter does not start twice in a row all the time: the other gets a say
      if (this.lastBeatWho === i) w *= this.beatStreak >= 2 ? 0.35 : 0.8;
      if (b.f.hpPct() < 0.25) w *= 0.7;
      if (b.f.energy < b.f.energyMax * 0.12) w *= 0.5;
      ws.push(Math.max(0.05, w));
      total += ws[i];
    }
    const who = this.rng.next() * total < ws[0] ? 0 : 1;
    const br = this.brains[who];
    const foe = this.brains[1 - who];
    if (this.lastBeatWho === who) this.beatStreak++;
    else this.beatStreak = 1;
    this.lastBeatWho = who;
    const feel = this.phase === 'feel' || (this.round === 1 && this.roundT < this.feelUntil);
    const finish = this.isFinish();
    const lead = this.momentum * (who === 0 ? 1 : -1);

    // showboating: the dominant bot taunts when the moment is quiet
    if (!feel && !finish && lead > 0.45 && this.t - this.lastTauntT > 12 && this.rng.chance(br.style.taunt * 1.6) && br.f.opponentDist > 1.6) {
      if (br.gesture('taunt')) {
        this.lastTauntT = this.t;
        this.nextBeatAt = this.t + 1.6;
        this.emit('taunt', who);
        return;
      }
    }
    // a grappler looks for the tie-up when the moment is quiet (the brain walks in and reaches; the director turns the clinch into a throw)
    if (!feel && !finish && !urgent && this.t - this.lastGrabT > 8 && br.hurt === 'none' && br.f.opponentDist < 2.6 && this.rng.chance(br.style.grapple * 0.22 * (lead < 0 ? 1.4 : 1))) {
      br.hurt = 'clinch';
      br.hurtUntil = br.t + 1.2;
      br.reset();
      this.lastGrabT = this.t;
      this.nextBeatAt = this.t + 1.0;
      return;
    }
    if (feel && this.rng.chance(0.62)) {
      br.probe(this.rng.chance(0.45));
      this.stats.probes++;
      this.emit('probe', who);
      this.nextBeatAt = this.t + 0.5;
      this.phase = 'feel';
      return;
    }
    if (!feel && !finish && !urgent && this.rng.chance(0.07 + (1 - br.skill) * 0.03)) {
      br.probe(true);
      this.stats.probes++;
      this.emit('probe', who);
      return;
    }
    const [lo, hi] = br.style.exchange;
    let len = this.rng.int(lo, hi + 1);
    if (feel) len = Math.min(len, this.rng.int(1, 3));
    if (finish) len += 1;
    if (lead > 0.35) len += this.rng.chance(0.5) ? 1 : 0;
    if (foe.f.hpPct() < br.f.hpPct() - 0.3) len += 1;
    len = clamp(len, 1, 6);
    br.attack(len, urgent ? 'rush' : lead > 0.4 ? 'pressure' : 'exchange', { feelOut: feel });
    this.stats.exchanges++;
    this.emit(finish ? 'finish' : 'exchange', who);
    void A;
    void B;
    this.phase = finish ? 'finish' : feel ? 'feel' : 'exchange';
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
