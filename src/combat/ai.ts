import { clamp, hyp2 } from '../anim/curves';
import { MOVES } from '../anim/library';
import type { Rng } from '../core/rng';
import type { MakerId } from '../bots/data/types';
import type { Fighter } from './fighter';
import { DIFFICULTY } from './tuning';
import { PART_KEYS } from './types';
import type { PartTarget } from '../anim/moves';

/**
 * Utility AI (DESIGN 7.5). It commits to a plan for 0.5-1.5 s (rush / poke / circle / guard / retreat / weave /
 * special), executes attack strings through the same input buffer a player uses, reacts to the opponent's
 * wind-ups after a reaction delay derived from the Head's reaction stat and the difficulty tier, punishes whiffs and
 * recoveries, avoids the ring walls and goes after the opponent's most damaged part at higher tiers.
 */
type Intent = 'jab' | 'hook' | 'uppercut' | 'roundhouse' | 'frontKick' | 'lowKick' | 'special';
type PlanKind = 'rush' | 'poke' | 'circle' | 'guard' | 'retreat' | 'weave' | 'special' | 'feint';

interface Style {
  aggro: number;
  guard: number;
  circle: number;
  kicks: number;
  special: number;
  dodge: number;
}

const STYLE: Record<MakerId, Style> = {
  kodiak: { aggro: 1.25, guard: 0.8, circle: 0.5, kicks: 0.7, special: 1.0, dodge: 0.5 },
  zephyr: { aggro: 0.95, guard: 0.6, circle: 1.7, kicks: 1.3, special: 0.9, dodge: 1.6 },
  talon: { aggro: 1.3, guard: 0.6, circle: 1.0, kicks: 1.2, special: 1.0, dodge: 1.0 },
  volta: { aggro: 1.0, guard: 0.9, circle: 1.1, kicks: 0.9, special: 1.5, dodge: 1.0 },
  aegis: { aggro: 0.8, guard: 1.7, circle: 0.7, kicks: 0.8, special: 1.1, dodge: 0.7 },
  scrapyard: { aggro: 1.1, guard: 0.7, circle: 0.9, kicks: 0.9, special: 0.8, dodge: 0.8 },
};

const STRINGS_CLOSE: Intent[][] = [
  ['jab'], ['jab', 'jab'], ['jab', 'jab', 'hook'], ['jab', 'hook'], ['jab', 'uppercut'], ['hook'], ['jab', 'roundhouse'],
  ['uppercut'], ['jab', 'jab', 'uppercut'], ['jab', 'jab', 'jab', 'hook'], ['lowKick', 'hook'], ['lowKick', 'lowKick'],
];
const STRINGS_MID: Intent[][] = [['frontKick'], ['jab'], ['roundhouse'], ['jab', 'jab'], ['lowKick'], ['frontKick', 'jab'], ['lowKick', 'roundhouse']];

interface Plan {
  kind: PlanKind;
  until: number;
  side: number;
  str: Intent[];
  i: number;
  wait: number;
  fired: boolean;
  /** time the plan started (feints are timed from it) */
  t0?: number;
}

const reachCache = new Map<string, number>();
function moveReach(id: string): number {
  let r = reachCache.get(id);
  if (r !== undefined) return r;
  const cm = MOVES[id];
  let lunge = 0;
  if (cm?.def.root) for (const k of cm.def.root) lunge += k.z ?? 0;
  r = lunge;
  reachCache.set(id, r);
  return r;
}

export class AIController {
  readonly f: Fighter;
  difficulty: number;
  private rng: Rng;
  private t = 0;
  private plan: Plan = { kind: 'weave', until: 0, side: 1, str: [], i: 0, wait: 0, fired: false };
  private style: Style;
  private di: number;
  // reaction layer
  private seenSerial = -1;
  private threatAt = -1;
  private threatSerial = -1;
  private blockUntil = 0;
  private punishAt = -1;
  private dodgeCd = 0;
  private reactDelay: number;
  private feintT = 0;
  private stanceT = 0;
  private ovF = 0;
  private ovS = 0;
  private ovN = 0;
  /** when true the AI stands still (debug) */
  paused = false;

  constructor(f: Fighter, difficulty: number, rng: Rng) {
    this.f = f;
    this.rng = rng;
    this.difficulty = clamp(Math.round(difficulty), 1, 5);
    this.di = this.difficulty - 1;
    this.style = STYLE[f.dominantMaker()];
    this.reactDelay = (f.stats.reaction / 1000) * DIFFICULTY.reactMul[this.di];
    this.t = rng.range(0, 0.5);
  }

  setDifficulty(d: number): void {
    this.difficulty = clamp(Math.round(d), 1, 5);
    this.di = this.difficulty - 1;
    this.reactDelay = (this.f.stats.reaction / 1000) * DIFFICULTY.reactMul[this.di];
  }

  /** punch reach (centre-to-centre) for the fighter */
  private punchReach(): number {
    return this.f.anim.A + 0.34 + this.f.opp.radius * 0.4;
  }
  private kickReach(): number {
    return this.f.anim.L + 0.5 + this.f.opp.radius * 0.3;
  }

  update(dt: number): void {
    const f = this.f;
    const inp = f.input;
    inp.fwd = 0;
    inp.side = 0;
    inp.block = false;
    if (this.paused || f.locked || !f.fightLive || f.state === 'ko') return;
    this.t += dt;
    if (this.dodgeCd > 0) this.dodgeCd -= dt;
    const o = f.opp;
    const dist = f.opponentDist;

    this.reactions(dist);

    // plan selection
    const p = this.plan;
    if (this.t >= p.until || (p.kind !== 'rush' && p.kind !== 'special' && p.str.length > 0 && p.i >= p.str.length && p.wait <= 0)) this.choose(dist);

    let fwd = 0;
    let side = 0;
    let block = this.t < this.blockUntil;
    const pl = this.plan;
    const pr = this.punchReach();
    const want = this.spacing(pl);

    switch (pl.kind) {
      case 'rush': {
        if (dist > pr - 0.05) fwd = dist > pr + 0.7 ? 1 : 0.7;
        else if (pl.str.length === 0) this.pickString(dist);
        side = 0.2 * Math.sin(this.t * 2.2) * (1 - this.di * 0.1);
        break;
      }
      case 'poke': {
        const err = dist - want;
        fwd = clamp(err * 1.8, -0.8, 0.8);
        side = pl.side * 0.35;
        if (Math.abs(err) < 0.25 && pl.str.length === 0 && o.state !== 'ko') this.pickString(dist);
        break;
      }
      case 'circle': {
        this.stanceShift(pl);
        side = pl.side;
        fwd = clamp((dist - want) * 1.4, -0.6, 0.6);
        break;
      }
      case 'guard': {
        block = true;
        fwd = dist > pr + 0.35 ? 0.35 : dist < pr - 0.2 ? -0.25 : 0;
        side = pl.side * 0.25;
        break;
      }
      case 'retreat': {
        fwd = -0.9;
        side = pl.side * 0.5;
        block = dist < pr + 0.4 && this.rng.chance(0.02) ? true : block;
        break;
      }
      case 'feint': {
        // step in (looks like a lunge), pull back out, then commit to the real string
        const u = this.t - (pl.t0 ?? this.t);
        if (u < 0.24) {
          fwd = 1;
          side = pl.side * 0.25;
        } else if (u < 0.58) {
          fwd = -0.95;
          side = pl.side * 0.35;
        } else if (dist > pr - 0.05) fwd = 1;
        else if (pl.str.length === 0) this.pickString(dist, this.rng.chance(0.3));
        break;
      }
      case 'weave': {
        this.stanceShift(pl);
        this.feintT += dt;
        fwd = Math.sin(this.t * 4.2) * 0.45 + (dist > want + 0.4 ? 0.4 : dist < want - 0.4 ? -0.4 : 0);
        side = pl.side * 0.3 * Math.sin(this.t * 1.9);
        break;
      }
      case 'special': {
        if (dist > pr - 0.05) fwd = 0.8;
        else if (pl.str.length === 0) pl.str = ['special'];
        break;
      }
    }

    // wall avoidance: steer toward the ring centre when close to the ropes
    const rad = hyp2(f.x, f.z);
    if (rad > 3.5) {
      const k = clamp((rad - 3.5) / 1.1, 0, 1) * 0.9;
      const cx = -f.x / rad;
      const cz = -f.z / rad;
      const sy = Math.sin(f.yaw);
      const cy = Math.cos(f.yaw);
      const lx = cx * cy - cz * sy;
      const lz = cx * sy + cz * cy;
      fwd = fwd * (1 - k) + lz * k;
      side = side * (1 - k) + lx * k;
    }

    // attack string execution
    if (pl.str.length > 0 && pl.i < pl.str.length) this.execute(pl, o, dist);

    if (this.ovN > 0) {
      this.ovN--;
      fwd = this.ovF;
      side = this.ovS;
    }
    inp.fwd = fwd;
    inp.side = side;
    inp.block = block;
  }

  /** hold a stick direction for the frames around a button press (the press resolves the move variant from it) */
  private stick(fwd: number, side: number): void {
    this.ovF = fwd;
    this.ovS = side;
    this.ovN = 3;
  }

  /** stance shift: the circling direction flips now and then so the pattern is never a metronome */
  private stanceShift(pl: Plan): void {
    if (this.t < this.stanceT) return;
    this.stanceT = this.t + this.rng.range(0.55, 1.3);
    if (this.rng.chance(0.4 + this.di * 0.06)) pl.side = -pl.side;
  }

  /** preferred distance for the current plan */
  private spacing(pl: Plan): number {
    const base = this.punchReach();
    const noise = Math.sin(this.t * 0.9 + pl.until) * DIFFICULTY.spacingNoise[this.di];
    switch (pl.kind) {
      case 'poke': return base + 0.55 + noise;
      case 'circle': return base + 0.35 + noise;
      case 'weave': return base + 0.7 + noise;
      default: return base + noise;
    }
  }

  // ---- reactions ----------------------------------------------------------------------------------------

  private reactions(dist: number): void {
    const f = this.f;
    const o = f.opp;
    const inp = f.input;
    // the opponent started an attack: react after the reaction delay
    if (o.state === 'move' && (o.attacking || o.runner.cm?.def.kind === 'special') && o.runner.serial !== this.seenSerial) {
      this.seenSerial = o.runner.serial;
      const reach = Math.max(this.punchReach(), this.kickReach()) + 0.6;
      if (dist < reach) {
        this.threatAt = this.t + this.reactDelay * (0.85 + this.rng.next() * 0.5);
        this.threatSerial = o.runner.serial;
      }
    }
    if (this.threatAt >= 0 && this.t >= this.threatAt) {
      this.threatAt = -1;
      const still = o.state === 'move' && o.runner.serial === this.threatSerial && o.runner.phase < 2;
      if (still && (f.state === 'idle' || (f.state === 'move' && f.runner.cm?.def.kind === 'defense'))) {
        const d = this.di;
        const r = this.rng.next();
        const pd = DIFFICULTY.pDodge[d] * this.style.dodge;
        const pb = DIFFICULTY.pBlock[d] * this.style.guard;
        const parryReady = f.specialId() === 'parry' && f.specialCd <= 0 && f.energy >= 52;
        if (parryReady && this.rng.chance(Math.min(0.9, 0.25 + DIFFICULTY.pSpecial[d] * 0.85))) {
          // Bulwark Parry is a reactive special: fire it into the incoming strike
          inp.pressSpecial = true;
        } else if (r < pd && this.dodgeCd <= 0 && f.energy > 16) {
          this.dodgeCd = 1.0;
          const wide = o.runner.cm?.id === 'hook' || o.runner.cm?.id === 'haymaker' || o.runner.cm?.id === 'roundhouse';
          inp.pressDodge = true;
          if (wide && this.rng.chance(0.5)) this.stick(0.7, 0);
          else if (this.rng.chance(0.55)) this.stick(0, this.rng.sign());
          else this.stick(-0.8, 0);
        } else if (r < pd + pb) {
          this.blockUntil = this.t + 0.35 + this.rng.next() * 0.35;
        }
      }
    }
    // punish: opponent in recovery or stunned and within reach
    const os = o.state;
    const exposed = (os === 'move' && o.recovering) || os === 'stun' || os === 'stagger' || os === 'zapped';
    if (exposed && this.punishAt < 0 && this.plan.str.length === 0 && f.state === 'idle') {
      if (this.rng.chance(os === 'move' ? DIFFICULTY.pCounter[this.di] : 0.35 + this.di * 0.12)) {
        this.punishAt = this.t + this.reactDelay * 0.6;
      }
    }
    if (this.punishAt >= 0 && this.t >= this.punishAt) {
      this.punishAt = -1;
      if (f.state === 'idle' && (o.state === 'move' || o.state === 'stun' || o.state === 'stagger' || o.state === 'zapped') && dist < this.punchReach() + 0.5) {
        this.plan = { kind: 'rush', until: this.t + 0.9, side: 1, str: [], i: 0, wait: 0, fired: false };
        this.pickString(dist, true);
      }
    }
  }

  // ---- planning -----------------------------------------------------------------------------------------

  private choose(dist: number): void {
    const f = this.f;
    const o = f.opp;
    const d = this.di;
    const st = this.style;
    const myHp = f.hpPct();
    const oHp = o.hpPct();
    const pr = this.punchReach();
    let aggr = DIFFICULTY.aggression[d] * st.aggro;
    if (myHp < oHp - 0.2) aggr *= 1.15;
    const hurt = myHp < 0.3 ? 1 : 0;
    const tired = f.energy < f.energyMax * 0.18;
    const w: Record<PlanKind, number> = { rush: 0, poke: 0, circle: 0, guard: 0, retreat: 0, weave: 0, special: 0, feint: 0 };
    w.rush = aggr * (dist > pr + 0.4 ? 1.6 : 1.1);
    w.poke = 0.55 * (dist < pr + 0.9 ? 1.1 : 0.7) * (0.6 + st.kicks * 0.5);
    w.circle = 0.55 * st.circle;
    w.guard = 0.5 * (1.15 - aggr * 0.7) * st.guard * (o.attacking ? 1.5 : 1);
    w.retreat = 0.12 + hurt * 1.4 + (tired ? 0.9 : 0) + (dist < pr - 0.35 ? 0.2 : 0);
    w.weave = 0.35;
    // bait: a quick step-in / step-out that draws a guard or a dodge, then the real string (D2+)
    if (d >= 1 && dist < pr + 1.5 && dist > pr - 0.2) w.feint = 0.08 + 0.07 * d;
    const ready = f.specialCd <= 0 && f.energy >= 52 && f.specialId() !== null && f.specialId() !== 'parry';
    if (ready) w.special = DIFFICULTY.pSpecial[d] * st.special * (o.state === 'stun' || o.state === 'stagger' || o.state === 'zapped' || o.recovering ? 2.4 : o.blocking ? 1.1 : 0.45);
    if (f.oneLegged) w.rush *= 0.7;
    // pick
    let total = 0;
    for (const k in w) total += w[k as PlanKind];
    let r = this.rng.next() * total;
    let kind: PlanKind = 'weave';
    for (const k in w) {
      r -= w[k as PlanKind];
      if (r <= 0) {
        kind = k as PlanKind;
        break;
      }
    }
    const dur = kind === 'retreat' ? this.rng.range(0.5, 1.0) : this.rng.range(0.5, 1.5);
    this.plan = { kind, until: this.t + (kind === 'feint' ? 1.5 : dur), side: this.rng.sign(), str: [], i: 0, wait: 0, fired: false, t0: this.t };
    // prefer the circling direction that leads toward the ring centre
    if (kind === 'circle' || kind === 'retreat') {
      const rad = hyp2(f.x, f.z);
      if (rad > 3.0) {
        const sy = Math.sin(f.yaw);
        const cy = Math.cos(f.yaw);
        const lx = (-f.x * cy + f.z * sy) / rad;
        this.plan.side = lx >= 0 ? 1 : -1;
      }
    }
    this.chooseTarget();
  }

  /** target the opponent's weakest part according to difficulty */
  private chooseTarget(): void {
    const f = this.f;
    const o = f.opp;
    f.aimPref = null;
    if (!this.rng.chance(DIFFICULTY.pWeak[this.di])) return;
    let best: PartTarget | null = null;
    let bf = 0.3;
    const test = (t: PartTarget, v: number): void => {
      if (v > bf) {
        bf = v;
        best = t;
      }
    };
    test('head', o.detached.head ? 0 : o.partFrac('head') * 0.85);
    test('arms', Math.max(o.detached.armL || o.hp.armL <= 0 ? 0 : o.partFrac('armL'), o.detached.armR || o.hp.armR <= 0 ? 0 : o.partFrac('armR')) * 0.95);
    test('chest', o.partFrac('chest') * 0.78);
    test('core', o.partFrac('core'));
    test('legs', Math.max(o.detached.legL ? 0 : o.partFrac('legL'), o.detached.legR ? 0 : o.partFrac('legR')) * (o.detached.legL !== o.detached.legR ? 1.6 : 1.15));
    f.aimPref = best;
  }

  private pickString(dist: number, heavy = false): void {
    const f = this.f;
    const pl = this.plan;
    const pr = this.punchReach();
    const kr = this.kickReach();
    const maxLen = DIFFICULTY.comboMax[this.di];
    let pool: Intent[][];
    if (dist < pr + 0.25) pool = STRINGS_CLOSE;
    else pool = dist < kr ? STRINGS_MID : [['jab']];
    let s = pool[this.rng.int(0, pool.length)].slice(0, maxLen);
    const pref = f.aimPref;
    if (pref === 'legs' && dist < kr) s = ['lowKick', ...s.slice(0, Math.max(0, maxLen - 1))];
    else if ((pref === 'core' || pref === 'chest') && dist < kr && this.rng.chance(0.6)) s = ['frontKick'];
    if (heavy) s = this.rng.chance(0.5) ? ['hook'] : ['uppercut'];
    // arms missing: kicks only matter for legs, everything else is replaced by shoulder checks automatically
    pl.str = s;
    pl.i = 0;
    pl.wait = 0;
    pl.fired = false;
    // do not open with a kick from punching range for weak-kick bots
    void f;
  }

  /** press the next intent of the string when the fighter can act (idle, or inside a cancel window) */
  private execute(pl: Plan, o: Fighter, dist: number): void {
    const f = this.f;
    const inp = f.input;
    pl.wait += 1 / 60;
    if (pl.wait > 1.2 && f.state === 'idle') {
      pl.i = pl.str.length;
      return;
    }
    const r = f.runner;
    let ready = false;
    if (f.state === 'idle') ready = true;
    else if (f.state === 'move' && r.cm && !r.done) {
      const c = r.cm.def.cancel;
      if (c && r.t >= c.from - 0.04 && r.t <= c.to && (!c.onHit || r.hitConnected)) ready = true;
      // whiffed: the rest of the string is abandoned
      if (!r.hitConnected && r.phase === 2 && pl.i > 0) {
        pl.i = pl.str.length;
        return;
      }
    }
    if (!ready) return;
    const intent = pl.str[pl.i];
    // out of range for this intent: close in first
    const reach = (intent === 'roundhouse' || intent === 'frontKick' || intent === 'lowKick' ? this.kickReach() : this.punchReach()) + moveReach(intent) * 0.8 + 0.25;
    if (pl.i === 0 && dist > reach + 0.15) return;
    if (pl.i === 0 && f.state === 'idle' && o.state === 'ko') return;
    switch (intent) {
      case 'jab': inp.pressJab = true; break;
      case 'hook': inp.pressHeavy = true; this.stick(0, 0); break;
      case 'uppercut': inp.pressHeavy = true; this.stick(0.9, 0); break;
      case 'roundhouse': inp.pressKick = true; this.stick(0, 0); break;
      case 'frontKick': inp.pressKick = true; this.stick(0.9, 0); break;
      case 'lowKick': inp.pressKick = true; this.stick(-0.5, 0); break;
      case 'special': inp.pressSpecial = true; break;
    }
    pl.i++;
    pl.wait = 0;
    pl.fired = true;
    if (pl.i >= pl.str.length) pl.until = Math.min(pl.until, this.t + 0.25 + this.rng.next() * 0.4);
  }

  /** debug info for HUD / tests */
  get planKind(): string {
    return this.plan.kind;
  }
}

void PART_KEYS;
