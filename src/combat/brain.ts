import { clamp, hyp2, lerp } from '../anim/curves';
import { MOVES } from '../anim/library';
import type { PartTarget } from '../anim/moves';
import { specialOfMove, type SpecialDef } from '../bots/data/specials';
import type { Rng } from '../core/rng';
import type { Fighter } from './fighter';
import type { SpecialsSystem } from './specials';
import { STRIKE_IDS, type DefenseId, type FightStyle, type StrikeId } from './styles';
import type { Temperament } from './temperament';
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

export type HurtMode = 'none' | 'cover' | 'retreat' | 'desperate' | 'clinch';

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

  constructor(f: Fighter, temper: Temperament, difficulty: number, rng: Rng) {
    this.f = f;
    this.temper = temper;
    this.style = temper.live;
    this.difficulty = clamp(difficulty, 1, 5);
    this.rng = rng;
    this.bph = rng.range(0, 6.28);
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
  }

  /** start an exchange: a plan of `len` strikes, executed as soon as the range is right */
  attack(len: number, kind: string, opts: { feelOut?: boolean } = {}): void {
    if (this.busy) return;
    this.planKind = kind;
    this.planStart = this.t;
    this.planTarget = this.chooseTarget();
    this.f.aimPref = this.planTarget;
    this.plan = this.makePlan(len, opts.feelOut === true);
    this.specialTarget();
    this.temper.notePlan(this.planTarget);
    this.planI = 0;
    this.windAt = -1;
    this.planAt = this.t;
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
    if (kind === 'parry') this.endPlan();
    else if (kind === 'block' && this.planI < this.plan.length && !this.rng.chance(0.5 + 0.2 * this.style.aggression * this.heat)) this.endPlan();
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
      if (cm && dist < this.reachOfFoe(cm.id) + 0.7 && !(this.threat && !this.threat.done && this.threat.id === cm.id && this.t - this.lastAssessT < 0.5)) {
        let tta = o.timeToActive;
        // moves without a hit sphere (the Earthquake) report their impact moment through the specials system
        if (!Number.isFinite(tta)) tta = this.specials?.impactIn(o) ?? Infinity;
        if (Number.isFinite(tta)) this.assess(cm.id, tta, o.runner.serial);
      }
    }
    if (this.threat && this.threat.serial < 0 && o.runner.serial !== this.seenSerial) this.threat.serial = o.runner.serial;
    this.executeThreat();
    const guard = this.t < this.blockUntil;
    if (guard) inp.block = true;
    if (this.t < this.coverUntil) inp.cover = true;

    let fwd = 0;
    let side = 0;
    const lying = o.state === 'down' || o.state === 'ko';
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
      }
      if (lying && this.plan.length) this.endPlan();
    } else if (this.hurt !== 'none' && this.t < this.hurtUntil) {
      const m = this.hurtMove(dist);
      fwd = m.fwd;
      side = m.side;
    } else if (this.plan.length > this.planI || this.pending) {
      const m = this.runPlan(dist);
      fwd = m.fwd;
      side = m.side;
    } else {
      if (!this.punishCheck(dist)) this.counterCheck(dist);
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
    let fwd = clamp((dist - gap) * 2.1, -1, 1);
    // never stand still: a small in-and-out sway on top
    fwd += Math.sin(this.t * 3.3 + this.jitterPh) * 0.16;
    let side = this.orbitDir * this.orbitAmp * clamp(st.circle * 0.85, 0.2, 1.3);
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

  /** the movement of a hurt bot: cover up and back off, retreat on an angle, or swing wildly */
  private hurtMove(dist: number): { fwd: number; side: number } {
    const f = this.f;
    const pr = this.punchReach();
    const guard = this.hurt === 'cover' || this.hurt === 'retreat';
    if (guard && f.energy > 4 && (f.armUsable(0) || f.armUsable(1))) {
      if (this.hurt === 'cover') this.coverUntil = Math.max(this.coverUntil, this.t + 0.12);
      else this.blockUntil = Math.max(this.blockUntil, this.t + 0.12);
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
      if (!this.busy && f.canAct && dist < this.reachOf('hook') && f.state === 'idle') this.attack(2, 'desperate');
      return tmp0(dist > pr - 0.05 ? 0.8 : 0, this.orbitDir * 0.25);
    }
    // away from the opponent, angled toward the middle of the ring
    const rad = hyp2(f.x, f.z);
    let side = this.orbitDir * 0.55;
    if (rad > 2.4) {
      const sy = Math.sin(f.yaw);
      const cy = Math.cos(f.yaw);
      side = ((-f.x * cy + f.z * sy) / rad) * 0.8;
    }
    return tmp0(dist < pr + 1.0 ? -0.75 : -0.1, side);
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
    const keys: PartTarget[] = ['head', 'chest', 'core', 'legs', 'arms'];
    let best: PartTarget | null = null;
    let total = 0;
    const w: number[] = [];
    for (const k of keys) {
      let v = st[k] ?? 0.3;
      const frac = k === 'head' ? o.partFrac('head') : k === 'chest' ? o.partFrac('chest') : k === 'core' ? o.partFrac('core') : k === 'legs' ? Math.max(o.detached.legL ? 0 : o.partFrac('legL'), o.detached.legR ? 0 : o.partFrac('legR')) : Math.max(o.detached.armL || o.hp.armL <= 0 ? 0 : o.partFrac('armL'), o.detached.armR || o.hp.armR <= 0 ? 0 : o.partFrac('armR'));
      v *= 1 + this.skill * 2.2 * frac;
      if (k === 'legs' && (o.detached.legL || o.detached.legR)) v *= 0.3;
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
    // variety: the more recently thrown, the less likely
    let seen = 0;
    for (let i = this.recent.length - 1, n = 0; i >= 0 && n < 6; i--, n++) if (this.recent[i] === id) seen++;
    w *= Math.pow(0.5, seen);
    if (f.energy < f.energyMax * 0.22 && (kick || id === 'uppercut')) w *= 0.4;
    return w;
  }

  private pickStrike(prev: string, feel: boolean): StrikeId {
    const dist = this.f.opponentDist;
    const row = NEXT[prev] ?? NEXT[''];
    let total = 0;
    const w: number[] = [];
    for (let i = 0; i < row.length; i++) {
      let v = this.strikeWeight(row[i], dist) * (1 + (row.length - i) * 0.12);
      if (feel && (row[i] === 'uppercut' || row[i] === 'hook')) v *= 0.35;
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

  private makePlan(len: number, feel: boolean): string[] {
    const out: string[] = [];
    // a part special is a plan of its own (it cannot be chained into a string): when it is ready and the moment fits it IS the exchange
    const spc = this.pickSpecial(feel, this.punishing ? 'punish' : 'plan');
    if (spc) {
      out.push(spc.move);
      return out;
    }
    let prev = '';
    for (let i = 0; i < len; i++) {
      const id = this.pickStrike(prev, feel);
      out.push(id);
      prev = id;
    }
    return out;
  }

  // ---- part specials (bots/data/specials.ts) -----------------------------------------------------------------------------------

  /** how well the special fits the picture right now (0 = poor, ~1 = fine, 2+ = made for it) */
  private specialFit(s: SpecialDef, dist: number): number {
    const sps = this.specials!;
    const f = this.f;
    const o = f.opp;
    const exp = sps.exposure(o);
    const guarding = o.blocking || o.parrying || (o.state === 'move' && o.runner.cm?.def.kind === 'defense');
    const lead = f.hpPct() - o.hpPct();
    let fit = 0.75;
    switch (s.id) {
      case 'piston':
      case 'wreck':
        fit -= 0.3;
        fit += (guarding ? 0.9 : 0) + exp * 1.2 + (dist < 1.7 ? 0.25 : 0);
        break;
      case 'jet':
        fit += (dist > 2.7 ? 0.7 : -0.1) + (lead < -0.1 ? 0.4 : 0) + exp * 0.5;
        break;
      case 'saw':
        fit += exp * 0.9 + (guarding ? -0.3 : 0.25) + (o.hpPct() > 0.45 ? 0.2 : 0);
        break;
      case 'tesla':
        fit += exp * 1.1 + (o.energy > o.energyMax * 0.55 ? 0.25 : 0) + (guarding ? 0.35 : 0);
        break;
      case 'quake':
        fit += (dist < 1.9 ? 0.35 : -0.25) + exp * 1.0 + (o.anim.loco.air > 0.2 ? -1 : 0) + (o.state === 'clinch' ? -1 : 0);
        break;
      case 'knee':
        fit += (dist > 2.4 ? 0.3 : 0) + exp * 1.0 + (o.hpPct() < 0.5 ? 0.3 : 0);
        break;
      case 'blade':
        fit += exp * 0.8 + (guarding ? 0.1 : 0.3);
        break;
      case 'sweep':
        fit += exp * 0.6 + (guarding ? 0.7 : 0) + Math.max(o.partFrac('legL'), o.partFrac('legR')) * 0.8;
        break;
      case 'ram': {
        const gap = sps.wallGap(o);
        fit += gap < 1.7 ? 1.5 : gap < 3 ? 0.2 : -0.55;
        fit += this.pressure * 0.4;
        break;
      }
      case 'flame':
        fit += exp * 1.0 + (o.hpPct() > 0.5 ? 0.15 : 0) + (guarding ? 0.5 : 0);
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
    const dist = f.opponentDist;
    const urge = this.temper.has('special') ? 1 : 0;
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

  /** the foe is stunned, staggering or zapped and cannot defend: hit it now, with the special when it fits */
  private punishAt = 0;
  private punishCheck(dist: number): boolean {
    const f = this.f;
    const o = f.opp;
    if (this.t < this.punishAt || this.busy || !f.canAct || f.state !== 'idle' || this.hurt !== 'none') return false;
    if (o.state !== 'stun' && o.state !== 'stagger' && o.state !== 'zapped') return false;
    this.punishAt = this.t + 0.3;
    if (dist > 3.4 || !this.rng.chance(0.3 + 0.5 * this.skill)) return false;
    this.punishing = true;
    this.attack(this.rng.int(1, 3), 'counter');
    this.punishing = false;
    this.tele.counters++;
    return true;
  }
  private punishing = false;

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
      } else if (this.pendingT > 0.24) {
        this.pending = '';
        this.endPlan();
      }
      return tmp0(0, 0);
    }
    if (this.planI >= this.plan.length) {
      this.endPlan();
      return this.neutral(dist);
    }
    if (o.state === 'down' || o.state === 'ko') {
      this.endPlan();
      return this.neutral(dist);
    }
    const id = this.plan[this.planI];
    const first = this.planI === 0;
    const reach = this.reachOf(id);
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
    const wind = this.planKind === 'counter' ? 0.02 : this.rng.range(0.05, 0.16) * (1.25 - this.skill * 0.6);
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
    f.input.move = id;
    this.pending = id;
    this.pendingSerial = f.runner.serial;
    this.pendingT = 0;
    this.recent.push(id);
    if (this.recent.length > 12) this.recent.shift();
    this.tele.moves[id] = (this.tele.moves[id] ?? 0) + 1;
    this.onStrike?.(this, id);
    return tmp0(0, 0);
  }

  // ---- reactions ------------------------------------------------------------------------------------------------

  private assess(id: string, tta: number, serial: number): void {
    const f = this.f;
    if (f.state !== 'idle' && !f.canAct) return;
    if (this.threat && !this.threat.done && this.threat.id === id && this.t - this.lastAssessT < 0.4) return;
    this.lastAssessT = this.t;
    const st = this.style;
    const skill = this.skill;
    const rd = this.reactDelay() + this.rng.range(0, 0.03);
    const avail = tta - rd;
    const straight = STRAIGHT.has(id);
    const swing = SWING.has(id);
    const energy = f.energy;
    const hands = f.armUsable(0) || f.armUsable(1);
    const w: Record<DefenseId, number> = { ...st.defense };
    const lead = LEAD;
    const keys = Object.keys(w) as DefenseId[];
    for (const k of keys) {
      if (k === 'eat') continue;
      if (avail < lead[k] - 0.035) w[k] = 0;
    }
    if (!straight) {
      w.slip = 0;
      w.deflect = 0;
    } else w.slip *= 1.2;
    if (!swing && id !== 'jab' && id !== 'cross') w.duck *= 0.35;
    if (LOW.has(id)) {
      w.duck = 0;
      w.slip = 0;
      w.deflect = 0;
      w.back *= 1.6;
      w.side *= 1.4;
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
    const guardUp = this.t < this.blockUntil;
    if (guardUp) {
      w.block *= 2.2;
      w.eat *= 0.4;
    }
    // a part special is a device the defender has not seen before: it reads it late and hesitates
    const dev = specialOfMove(id);
    const surprise = dev && !dev.reactive ? 0.8 : 1;
    // skilled bots defend more often and eat less
    const dm = (0.45 + skill * 0.95) * surprise;
    for (const k of keys) if (k !== 'eat') w[k] *= dm;
    w.eat *= (1.45 - skill * 1.1) * (surprise < 1 ? 1.35 : 1);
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
    th.done = true;
    // the threat ended before the answer was due (the opponent cancelled it)
    if (this.t > th.activeAt + 0.3) return;
    const inp = f.input;
    switch (th.outcome) {
      case 'block':
        this.blockUntil = th.activeAt + 0.2 + this.rng.next() * 0.22;
        inp.move = 'block';
        break;
      case 'cover':
        this.coverUntil = th.activeAt + 0.35 + this.rng.next() * 0.4;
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
    const exposed = o.recovering || o.state === 'stun' || o.state === 'stagger' || (o.state === 'idle' && !o.blocking);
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
    this.counterAt = -1;
    this.planKind = 'counter';
    this.planStart = this.t;
    this.planTarget = this.chooseTarget();
    f.aimPref = this.planTarget;
    // a recovering foe cannot answer a special: the counter may be the big one
    const spc = this.pickSpecial(false, 'counter');
    const second = !spc && this.rng.chance(0.35 + this.skill * 0.25) ? [this.pickStrike(id, false)] : [];
    this.plan = spc ? [spc.move] : [id, ...second];
    this.specialTarget();
    this.planI = 0;
    this.windAt = this.t;
    this.planAt = this.t;
    this.tele.counters++;
    this.onCounter?.(this);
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
