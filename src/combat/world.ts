import { Vector3, type Group, type Object3D } from 'three';
import type { CompiledMove, CueDef, HitDef } from '../anim/moves';
import { clamp, hyp2, hyp3 } from '../anim/curves';
import { RS } from '../anim/reaction';
import { Rng } from '../core/rng';
import { Fighter, type WorldHurt } from './fighter';
import { GrappleSystem } from './grapple';
import './grappleLib';
import { newSegHit, segSegDistSq, visR } from './geometry';
import { TUNE } from './tuning';
import { PART_KEYS, slotOf, type HitEvent, type LossMethod, type PartKey } from './types';

export type CalloutKind = 'crit' | 'detach' | 'warn' | 'info' | 'ko' | 'block';

/** Everything the presentation layer (camera, FX, HUD, audio events) wants to know. All optional. */
export interface WorldSink {
  /** a hit landed or was blocked/parried. `e` is a shared object: read it synchronously. */
  hit?(e: HitEvent, atk: Fighter, def: Fighter): void;
  detach?(def: Fighter, part: PartKey, holder: Group, vx: number, vy: number, vz: number, force: number): void;
  /** knockdown / fall onto the floor */
  fall?(f: Fighter, force: number): void;
  ko?(loser: Fighter, winner: Fighter, method: LossMethod): void;
  reactor?(f: Fighter): void;
  beep?(f: Fighter, rate: number): void;
  explosion?(f: Fighter, x: number, y: number, z: number): void;
  cue?(f: Fighter, c: CueDef): void;
  evade?(f: Fighter, attacker: Fighter): void;
  wall?(f: Fighter, speed: number, x: number, z: number): void;
  callout?(text: string, kind: CalloutKind, f: Fighter): void;
  step?(f: Fighter, foot: number, heavy: number): void;
  /** a stump/part state changed (damage thresholds): HUD refresh */
  damaged?(f: Fighter, part: PartKey, frac: number): void;
  parry?(def: Fighter, atk: Fighter): void;
  zap?(def: Fighter): void;
  /** the referee's count over a downed bot (n = 1..10) */
  count?(f: Fighter, n: number): void;
  /** the round clock ran out and both bots are on their feet: the scene runs the corner break (not sent after the last round: that is `ko` DECISION) */
  roundEnd?(round: number): void;
  clinch?(a: Fighter, d: Fighter): void;
  /** a scripted grapple (hip throw, suplex, headlock...) began: `a` is the attacker. `id` keys GRAPPLES (grapple.ts). */
  grapple?(id: string, a: Fighter, d: Fighter): void;
  /** `shover` pushed `victim` out of a clinch */
  clinchBreak?(shover: Fighter, victim: Fighter): void;
}

export interface MatchOutcome {
  winner: number;
  loser: number;
  method: LossMethod;
  time: number;
}

const ev: HitEvent = {
  attacker: 0, defender: 1, part: 'chest', x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, damage: 0, force: 0, crit: false,
  blocked: false, parried: false, moveId: '', partDamage: 0, detached: false, knockdown: false, stagger: false,
};
const seg = newSegHit();
const seg2 = { a: 0, b: 0 };
const HALF_ARC = Math.cos((78 * Math.PI) / 180);
const WALL_N: Array<[number, number]> = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);

/**
 * The combat simulation for one match: steps both fighters, resolves body collisions and the ring, runs swept-sphere
 * hit detection against per-part hurtbox capsules, applies the damage model (poise, block, parry, detachment) and
 * decides the loss conditions of DESIGN 7.3. Presentation hooks live in `sink`.
 */
export class World {
  readonly f: [Fighter, Fighter];
  sink: WorldSink = {};
  /** global damage multiplier of the difficulty tier */
  tierDmg = 1;
  rng: Rng;
  /** round clock (s), only runs while live */
  time = 0;
  /** 1-based round number and the total live time of the match (s) */
  round = 1;
  matchTime = 0;
  /** accepting hits and inputs */
  live = false;
  over = false;
  outcome: MatchOutcome | null = null;
  /** parent for detached part holders (the scene root) */
  parent: Object3D | null = null;
  /** ring apothem for the body clamp */
  apothem = TUNE.ringApothem;
  hitCount = 0;
  private lastEvade = [-1, -1];
  private beepT = 0;
  /** paired grapple choreography (hip throw, suplex, headlock ...) */
  readonly gs: GrappleSystem;

  constructor(a: Fighter, b: Fighter, rng: Rng) {
    this.f = [a, b];
    this.rng = rng;
    a.opp = b;
    b.opp = a;
    this.gs = new GrappleSystem(this);
    for (const f of this.f) {
      f.grappleAim = (ff) => this.gs.aim(ff);
      f.onCue = (ff, c) => this.sink.cue?.(ff, c);
      f.anim.loco.onStep = (foot, heavy) => {
        f.anim.footfall(foot, heavy);
        this.sink.step?.(f, foot, heavy);
      };
    }
  }

  setLive(v: boolean): void {
    this.live = v;
    this.f[0].fightLive = v;
    this.f[1].fightLive = v;
  }

  /** remaining fraction of total HP for each fighter */
  hpPct(i: number): number {
    return this.f[i].hpPct();
  }

  // ---- main step -------------------------------------------------------------------------------------

  update(dt: number): void {
    const [a, b] = this.f;
    if (this.live && !this.over) {
      this.time += dt;
      this.matchTime += dt;
    }
    a.kinematic = b.kinematic = this.gs.active;
    a.step(dt);
    b.step(dt);
    if (this.gs.active) this.gs.update(dt);
    else this.updateClinch(dt);
    // during a grapple the choreography owns both bodies (no collision push); afterwards the normal separation resumes
    const wrestling = this.gs.active;
    if (!wrestling) this.separate(dt);
    a.animate(dt);
    b.animate(dt);
    if (wrestling && this.gs.active) this.gs.contact();
    else this.torsoPush(a, b);
    if (this.live && !this.over) {
      this.detect(a, b);
      this.detect(b, a);
    }
    // grapples too: the hands on a hold are skipped (pinned to their anchors), a free arm still stops on the partner's plating
    a.contactPass();
    b.contactPass(1);
    if (this.live && !this.over) {
      this.tickBleed(a, dt);
      this.tickBleed(b, dt);
    }
    this.tickReactor(a, dt);
    this.tickReactor(b, dt);
    this.tickCount(a);
    this.tickCount(b);
    if (this.live && !this.over && this.time >= TUNE.roundSeconds && a.state !== 'down' && b.state !== 'down' && a.state !== 'clinch' && b.state !== 'clinch' && !this.pendingExplosion()) this.endRound();
  }

  private pendingExplosion(): boolean {
    return this.f[0].reactorT >= 0 || this.f[1].reactorT >= 0;
  }

  /** the bell: last round = judges' decision, otherwise the scene runs the corner break */
  private endRound(): void {
    if (this.round >= TUNE.rounds) {
      this.decide();
      return;
    }
    this.setLive(false);
    this.sink.roundEnd?.(this.round);
  }

  /** start the next round: fresh round clock, fighters live again (the scene walks them back to the centre first) */
  nextRound(): void {
    this.round++;
    this.time = 0;
    for (const f of this.f) {
      f.energy = f.energyMax;
      f.poise = f.poiseMax;
      f.specialCd = 0;
    }
  }

  // ---- referee count ------------------------------------------------------------------------------------

  /** decide how long a knocked-down bot takes to beat the count; badly hurt bots can stay down for the full ten */
  rollGetUp(f: Fighter, quick = false): void {
    // a takedown (a throw on a fresh bot): it is bounced off the canvas and scrambles straight back up, no count
    if (quick) {
      f.countShown = 0;
      f.getUpAt = 0.3 + 0.25 * this.rng.next();
      return;
    }
    const hp = f.hpPct();
    const prior = Math.max(0, f.knockdowns - 1);
    const stay = f.lieDir > 0 ? clamp((0.5 - hp) * 1.1 + prior * 0.08 - 0.03, 0, 0.6) : 0;
    f.countShown = 0;
    if (stay > 0 && this.rng.chance(stay)) f.getUpAt = Infinity;
    else {
      // healthy bots pop up on 2-4, hurt ones take until 5-8 (the count is a beat of the fight, not a break in it)
      const n = clamp(Math.round(1.3 + (1 - hp) * 3 + prior * 0.7 + this.rng.range(-0.6, 0.9)), 2, 8);
      f.getUpAt = 0.5 + n * TUNE.countStep;
    }
  }

  private tickCount(f: Fighter): void {
    if (f.state !== 'down') return;
    const t = f.downT - 0.5;
    if (t < 0) return;
    const n = Math.min(10, Math.floor(t / TUNE.countStep) + 1);
    if (n !== f.countShown) {
      f.countShown = n;
      if (f.getUpAt === Infinity || n * TUNE.countStep + 0.5 <= f.getUpAt + TUNE.countStep) this.sink.count?.(f, n);
    }
    if (f.getUpAt === Infinity && t >= 10 * TUNE.countStep && !this.over) this.endMatch(f, f.opp, 'KO_COUNT', 0, 0);
  }

  // ---- clinch ----------------------------------------------------------------------------------------------

  private clinchSpin = 0;

  private tryClinch(a: Fighter, d: Fighter): boolean {
    if (a.state === 'clinch' || d.state === 'clinch' || d.state === 'down' || d.state === 'ko' || d.state === 'zapped') return false;
    if (d.state === 'move' && d.attacking) return false;
    // both press their heads past each other on the same own-side; each picks an opening grip
    const hs = this.rng.sign();
    a.enterClinch(d, hs, this.rng.chance(0.7) ? 0 : 1);
    d.enterClinch(a, hs, this.rng.chance(0.75) ? 0 : 2);
    a.kbx = a.kbz = d.kbx = d.kbz = 0;
    this.clinchSpin = this.rng.sign() * this.rng.range(0.5, 0.9);
    this.sink.clinch?.(a, d);
    return true;
  }

  private updateClinch(dt: number): void {
    const [a, b] = this.f;
    if (a.state !== 'clinch' && b.state !== 'clinch') return;
    if (a.state !== 'clinch' || b.state !== 'clinch' || a.clinchWith !== b || b.clinchWith !== a || this.over) {
      a.leaveClinch();
      b.leaveClinch();
      return;
    }
    // the director breaks it (a shove) when the moment has passed; this is the safety net
    if (a.clinchT > 3.4) {
      this.breakClinch(this.rng.chance(0.5) ? a : b);
      return;
    }
    // hold each other at arm's length and wrestle round in a slow circle, drifting toward the middle of the ring
    // chest to chest: the plates just touch (the heads pass each other on one side), hips stay back
    // a broad bot's upper arms and chest plates differ from the round chest model: where the posed upper arms / chests still sink into
    // the partner (last step's shells), the pair eases a little further apart
    let worst = 0;
    for (let side = 0; side < 2; side++) {
      const p = side === 0 ? a : b;
      const q = side === 0 ? b : a;
      for (const h of p.hurt) {
        if (!h.alive || !(h.id.startsWith('upperArm') || h.part === 'chest' || h.part === 'core' || h.part === 'head')) continue;
        for (const o of q.hurt) {
          if (!o.alive || !(o.part === 'chest' || o.part === 'head' || o.part === 'core')) continue;
          const reach = visR(h.part, h.r) + visR(o.part, o.r);
          const dsq = segSegDistSq(h.ax, h.ay, h.az, h.bx, h.by, h.bz, o.ax, o.ay, o.az, o.bx, o.by, o.bz, seg);
          if (dsq < reach * reach) worst = Math.max(worst, reach - Math.sqrt(dsq));
        }
      }
    }
    if (worst > 0.05) this.clinchGap = Math.min(0.45, this.clinchGap + Math.min(0.03, (worst - 0.05) * 0.6));
    else if (worst < 0.02) this.clinchGap = Math.max(0, this.clinchGap - 0.002);
    const want = (a.chestR() + b.chestR()) * 1.06 + 0.09 + this.clinchGap;
    let cx = (a.x + b.x) * 0.5;
    let cz = (a.z + b.z) * 0.5;
    const cr = hyp2(cx, cz);
    if (cr > 2.2) {
      const k = Math.min(0.5 * dt, cr - 2.2);
      cx -= (cx / cr) * k;
      cz -= (cz / cr) * k;
    }
    const ang = Math.atan2(b.z - a.z, b.x - a.x) + this.clinchSpin * dt * Math.min(1, a.clinchT * 2);
    const nx = Math.cos(ang);
    const nz = Math.sin(ang);
    // the struggle: fighter 0 drives in on the beats where fighter 1 braces (the loops in moveLib3 are 0.6 s long), so the pair rocks along its axis
    const drive = 0.55 - 0.45 * Math.cos(((a.clinchT - 0.3) / 0.6) * Math.PI * 2);
    const rock = (2 * drive - 1) * 0.13 * Math.min(1, a.clinchT * 2);
    cx += nx * rock;
    cz += nz * rock;
    const k = 1 - Math.exp(-9 * dt);
    a.x += (cx - nx * want * 0.5 - a.x) * k;
    a.z += (cz - nz * want * 0.5 - a.z) * k;
    b.x += (cx + nx * want * 0.5 - b.x) * k;
    b.z += (cz + nz * want * 0.5 - b.z) * k;
    // the pair's weight sways side to side across the axis (each one leans its hips out, then back) so the struggle never stands still
    const sway = Math.sin(a.clinchT * 3.4) * 0.06 * Math.min(1, a.clinchT * 2);
    a.x += -nz * sway * k;
    a.z += nx * sway * k;
    b.x += -nz * sway * k;
    b.z += nx * sway * k;
    // tug of war: every ~1.3 s the upper hand changes; the one driving leans into the partner, the other is bent back over its hips
    // (held against the chest / spine springs, so it eases in and out)
    {
      const ph = Math.sin(a.clinchT * 2.4);
      const amp = 0.11 * Math.min(1, a.clinchT * 2);
      for (const f of this.f) {
        const lean = (f.idx === 0 ? ph : -ph) * amp;
        f.anim.react.kick(RS.chP, 78 * lean * dt * 1.1);
        f.anim.react.kick(RS.spP, 62 * lean * 0.6 * dt * 1.1);
      }
    }
    // jostling: shoulders shove against each other, a knee or hip drives in, the other gives a little ground
    if (Math.floor(a.clinchT / 0.36) !== Math.floor((a.clinchT - dt) / 0.36)) {
      const s = this.rng.sign();
      const pusher = this.rng.chance(0.5) ? 0 : 1;
      for (const f of this.f) {
        const push = f.idx === pusher;
        f.anim.react.kick(RS.chY, 3.0 * s * (f.idx ? -1 : 1));
        f.anim.react.kick(RS.pvX, 0.7 * s);
        f.anim.react.kick(RS.drop, push ? 1.3 : 0.6);
        f.anim.react.kick(RS.chP, push ? 1.6 : -1.2);
        f.anim.react.kick(RS.pvZ, push ? 0.5 : -0.4);
      }
      this.sink.cue?.(a, { t: 0, type: 'stomp', arg: 0.3 });
    }
    // pummelling: every so often one of them fights for a better grip (the hands travel there at servo speed)
    for (const f of this.f) {
      if (f.clinchT < f.gripAt) continue;
      f.gripAt = f.clinchT + this.rng.range(0.7, 1.4);
      const r = this.rng.next();
      f.clinchGrip = r < 0.5 ? 0 : r < 0.75 ? 1 : 2;
      f.anim.react.kick(RS.chY, (f.idx ? -1 : 1) * 1.6);
    }
  }

  /** end a clinch: `shover` throws a two-handed push, the other bot staggers back */
  breakClinch(shover: Fighter): void {
    const v = shover.opp;
    if (shover.state !== 'clinch') return;
    shover.leaveClinch();
    v.leaveClinch();
    shover.startMove('shove');
    this.sink.clinchBreak?.(shover, v);
  }

  // ---- collisions ------------------------------------------------------------------------------------

  /** extra clinch distance (m) learned from the posed shells, see updateClinch */
  private clinchGap = 0;

  private separate(dt: number): void {
    const [a, b] = this.f;
    void dt;
    const la = a.lyingAmt();
    const lb = b.lyingAmt();
    if (la > 0.3 || lb > 0.3) {
      // a body on the floor is a long capsule: the standing fighter is pushed off it, never through it
      if (la > 0.3) this.pushFromLying(a, b, la);
      if (lb > 0.3) this.pushFromLying(b, a, lb);
      if (la > 0.3 && lb <= 0.3) this.stepOffLying(a, b);
      if (lb > 0.3 && la <= 0.3) this.stepOffLying(b, a);
    } else {
      // a bot getting up off the floor (still 'down', most of the way upright) rises clear of the other: the standing one steps aside
      if (a.state === 'down' && b.state !== 'down') this.stepOffLying(a, b);
      if (b.state === 'down' && a.state !== 'down') this.stepOffLying(b, a);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = hyp2(dx, dz) || 1e-4;
      const locked = a.state === 'clinch' && b.state === 'clinch';
      const min = locked ? (a.chestR() + b.chestR()) * 0.98 : a.radius + b.radius;
      // personal space between exchanges: two bots that are only standing / walking ease apart to a guard's length (a lunge or a clinch
      // entry is a move and may close in)
      if (!locked && a.state === 'idle' && b.state === 'idle') {
        const ps = min + 0.22;
        if (d < ps && d >= min) {
          const step = Math.min(ps - d, 0.6 / 60);
          a.x -= (dx / d) * step * 0.5;
          a.z -= (dz / d) * step * 0.5;
          b.x += (dx / d) * step * 0.5;
          b.z += (dz / d) * step * 0.5;
        }
      }
      if (d < min) {
        const over = min - d;
        const nx = dx / d;
        const nz = dz / d;
        // heavier bot gets pushed less
        const wa = b.mass / (a.mass + b.mass);
        a.x -= nx * over * wa;
        a.z -= nz * over * wa;
        b.x += nx * over * (1 - wa);
        b.z += nz * over * (1 - wa);
      }
    }
    this.ring(this.f[0]);
    this.ring(this.f[1]);
  }

  /**
   * After the pose is solved: the torso (head, chest, core capsules) is what must never visibly merge with the other bot. Bodies lean
   * and twist well off the root circle, so the worst capsule overlap pushes both roots apart along the line between the closest points
   * (mass weighted, at most 4 cm per step so it never reads as a jolt).
   */
  private torsoPush(a: Fighter, b: Fighter): void {
    if (a.lyingAmt() > 0.3 || b.lyingAmt() > 0.3) return;
    // locked up, the plates may touch: only the visible shells must not merge
    const locked = a.state === 'clinch' && b.state === 'clinch';
    let worst = 0;
    let wx = 0;
    let wz = 0;
    for (let i = 0; i < a.hurt.length; i++) {
      const ha = a.hurt[i];
      if (!ha.alive || (ha.part !== 'chest' && ha.part !== 'core' && ha.part !== 'head')) continue;
      for (let j = 0; j < b.hurt.length; j++) {
        const hb = b.hurt[j];
        if (!hb.alive || (hb.part !== 'chest' && hb.part !== 'core' && hb.part !== 'head')) continue;
        const dsq = segSegDistSq(ha.ax, ha.ay, ha.az, ha.bx, ha.by, ha.bz, hb.ax, hb.ay, hb.az, hb.bx, hb.by, hb.bz, seg);
        const reach = locked ? visR(ha.part, ha.r) + visR(hb.part, hb.r) : (ha.r + hb.r) * 1.12 + 0.03;
        if (dsq >= reach * reach) continue;
        const pen = reach - Math.sqrt(dsq);
        if (pen <= worst) continue;
        // horizontal direction a -> b between the closest points
        const px = ha.ax + (ha.bx - ha.ax) * seg.s, pz = ha.az + (ha.bz - ha.az) * seg.s;
        const qx = hb.ax + (hb.bx - hb.ax) * seg.t, qz = hb.az + (hb.bz - hb.az) * seg.t;
        worst = pen;
        wx = qx - px;
        wz = qz - pz;
      }
    }
    if (worst <= 0.002) return;
    let l = hyp2(wx, wz);
    if (l < 1e-4) {
      wx = b.x - a.x;
      wz = b.z - a.z;
      l = hyp2(wx, wz) || 1;
    }
    wx /= l;
    wz /= l;
    const push = Math.min(worst, 0.04);
    const wa = b.mass / (a.mass + b.mass);
    a.x -= wx * push * wa;
    a.z -= wz * push * wa;
    b.x += wx * push * (1 - wa);
    b.z += wz * push * (1 - wa);
  }

  /** push `o` out of the lying capsule of `l` (head and feet lie along l's facing axis) */
  private pushFromLying(l: Fighter, o: Fighter, amt: number): void {
    const fx = Math.sin(l.yaw);
    const fz = Math.cos(l.yaw);
    l.lieSegment(amt, seg2);
    const ax = l.x + fx * seg2.a, az = l.z + fz * seg2.a;
    const bx = l.x + fx * seg2.b, bz = l.z + fz * seg2.b;
    const abx = bx - ax, abz = bz - az;
    const len2 = abx * abx + abz * abz || 1e-6;
    const t = clamp(((o.x - ax) * abx + (o.z - az) * abz) / len2, 0, 1);
    const cx = ax + abx * t, cz = az + abz * t;
    let dx = o.x - cx, dz = o.z - cz;
    const d = hyp2(dx, dz);
    const min = o.radius + 0.3 * amt;
    if (d >= min) return;
    if (d < 1e-4) {
      // standing right on the axis: step off sideways
      dx = fz;
      dz = -fx;
    } else {
      dx /= d;
      dz /= d;
    }
    const over = min - Math.max(d, 1e-4);
    o.x += dx * over;
    o.z += dz * over;
  }

  /**
   * The long axis above is a rough model of the lying body: the posed shells decide. A standing bot whose legs or hips sink into the
   * downed bot's head, torso or legs (a thrower left standing on its victim, a bot walking over a body) steps off it, a few cm per step.
   */
  private stepOffLying(l: Fighter, o: Fighter): void {
    let px = 0, pz = 0, worst = 0;
    for (const h of l.hurt) {
      if (!h.alive) continue;
      for (const q of o.hurt) {
        if (!q.alive || q.part === 'fistL' || q.part === 'fistR' || q.part === 'armL' || q.part === 'armR') continue;
        const reach = visR(h.part, h.r) + visR(q.part, q.r);
        const dsq = segSegDistSq(q.ax, q.ay, q.az, q.bx, q.by, q.bz, h.ax, h.ay, h.az, h.bx, h.by, h.bz, seg);
        if (dsq >= reach * reach) continue;
        const pen = reach - Math.sqrt(dsq);
        let nx = q.ax + (q.bx - q.ax) * seg.s - (h.ax + (h.bx - h.ax) * seg.t);
        let nz = q.az + (q.bz - q.az) * seg.s - (h.az + (h.bz - h.az) * seg.t);
        let nl = hyp2(nx, nz);
        if (nl < 0.05) {
          // straight above the body: step off across the body's long axis, to the side the bot already stands on
          const ax = h.bx - h.ax, az = h.bz - h.az;
          nx = -az;
          nz = ax;
          if (nx * (o.x - l.x) + nz * (o.z - l.z) < 0) { nx = -nx; nz = -nz; }
          nl = hyp2(nx, nz) || 1;
        }
        px += (nx / nl) * pen;
        pz += (nz / nl) * pen;
        if (pen > worst) worst = pen;
      }
    }
    const n = hyp2(px, pz);
    if (n < 1e-4 || worst < 0.01) return;
    const step = Math.min(worst * 0.6, 0.06);
    o.x += (px / n) * step;
    o.z += (pz / n) * step;
  }

  private ring(f: Fighter): void {
    const lie = f.lyingAmt();
    if (lie > 0.05) {
      // a falling or lying body: every part (head and shoulders included, not just the root) stays inside the walls
      for (let k = 0; k < 8; k++) {
        const n = WALL_N[k];
        let worst = 0;
        for (const h of f.hurt) {
          if (!h.alive) continue;
          const lim = this.apothem - 0.08 - h.r * 0.8;
          const oa = h.ax * n[0] + h.az * n[1] - lim;
          const ob = h.bx * n[0] + h.bz * n[1] - lim;
          if (oa > worst) worst = oa;
          if (ob > worst) worst = ob;
        }
        if (worst > 0) {
          f.x -= n[0] * worst;
          f.z -= n[1] * worst;
        }
      }
    }
    if (lie > 0.3) {
      // keep the head and feet of a lying body inside the walls
      f.lieSegment(lie, seg2);
      const sx = Math.sin(f.yaw);
      const sz = Math.cos(f.yaw);
      for (let ei = 0; ei < 2; ei++) {
        const e = ei === 0 ? seg2.a : seg2.b;
        const ex = f.x + sx * e;
        const ez = f.z + sz * e;
        for (let k = 0; k < 8; k++) {
          const n = WALL_N[k];
          const over = ex * n[0] + ez * n[1] - (this.apothem - 0.3);
          if (over > 0) {
            f.x -= n[0] * over;
            f.z -= n[1] * over;
          }
        }
      }
    }
    const lim = this.apothem - f.radius * 0.55;
    for (let k = 0; k < 8; k++) {
      const n = WALL_N[k];
      const dd = f.x * n[0] + f.z * n[1];
      if (dd <= lim) continue;
      const over = dd - lim;
      f.x -= n[0] * over;
      f.z -= n[1] * over;
      const vn = f.kbx * n[0] + f.kbz * n[1];
      if (vn > 0.3) {
        f.kbx -= (1 + TUNE.wallBounce) * vn * n[0];
        f.kbz -= (1 + TUNE.wallBounce) * vn * n[1];
        if (vn > 2.4) this.sink.wall?.(f, vn, f.x + n[0] * f.radius * 0.6, f.z + n[1] * f.radius * 0.6);
      }
    }
  }

  // ---- hit detection ----------------------------------------------------------------------------------

  private detect(a: Fighter, d: Fighter): void {
    if (a.state !== 'move') return;
    const r = a.runner;
    const cm = r.cm;
    if (!cm || r.done) return;
    const h = cm.def.hit;
    if (!h || !r.active) return;
    if (d.state === 'ko' || d.state === 'down') return;
    if (r.hitCount > 0) {
      if (!h.multi) return;
      if (r.t - r.lastHitT < h.multi) return;
    }
    const si = a.srcIndex(h.src);
    const p0 = a.srcPrev[si];
    const p1 = a.srcPos[si];
    const rs = a.srcR[si] * (h.radius ?? 1);
    // prefer the capsule of a part the move aims at, then body, then limbs
    let best: WorldHurt | null = null;
    let bestScore = -1e9;
    let bs = 0;
    let bt = 0;
    const aimsBody = a.aimPref !== 'arms';
    let far: WorldHurt | null = null;
    let farD = 1e9;
    let fs = 0;
    let ft = 0;
    for (let i = 0; i < d.hurt.length; i++) {
      const w = d.hurt[i];
      if (!w.alive) continue;
      const dsq = segSegDistSq(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, w.ax, w.ay, w.az, w.bx, w.by, w.bz, seg);
      const reach = rs + w.r;
      const isArmW = w.part === 'armL' || w.part === 'armR' || w.part === 'fistL' || w.part === 'fistR';
      // a shot aimed at the head or the body that has only reached a forearm is still carried a hand's breadth on to what it was aimed at
      if (dsq > reach * reach) {
        const wt = w.part === 'head' ? 'head' : w.part === 'chest' ? 'chest' : w.part === 'core' ? 'core' : 'legs';
        if (aimsBody && !isArmW && dsq < farD && dsq <= (reach + 0.14) * (reach + 0.14) && ((a.aimPref ? matchesPref(a.aimPref, w.part) : false) || h.aim.includes(wt))) {
          far = w;
          farD = dsq;
          fs = seg.s;
          ft = seg.t;
        }
        continue;
      }
      const depth = reach - Math.sqrt(dsq);
      let score = depth;
      score += aimBonus(h, w.part);
      if (a.aimPref && matchesPref(a.aimPref, w.part)) score += 0.7;
      // a shot that is aimed at the head or the body goes through to it when it can: forearms only take what has nowhere else to go
      else if (a.aimPref !== 'arms' && (w.part === 'armL' || w.part === 'armR' || w.part === 'fistL' || w.part === 'fistR')) score -= 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = w;
        bs = seg.s;
        bt = seg.t;
      }
    }
    if (far && best && (best.part === 'armL' || best.part === 'armR' || best.part === 'fistL' || best.part === 'fistR')) {
      best = far;
      bs = fs;
      bt = ft;
    }
    if (!best) return;
    if (d.evades(cm.id)) {
      if (this.lastEvade[a.idx] !== r.serial) {
        this.lastEvade[a.idx] = r.serial;
        d.evaded++;
        this.sink.evade?.(d, a);
      }
      return;
    }
    // contact point: on the capsule surface toward the striker
    const px = p0.x + (p1.x - p0.x) * bs;
    const py = p0.y + (p1.y - p0.y) * bs;
    const pz = p0.z + (p1.z - p0.z) * bs;
    const cx = best.ax + (best.bx - best.ax) * bt;
    const cy = best.ay + (best.by - best.ay) * bt;
    const cz = best.az + (best.bz - best.az) * bt;
    let ox = px - cx;
    let oy = py - cy;
    let oz = pz - cz;
    const ol = hyp3(ox, oy, oz) || 1;
    ox /= ol; oy /= ol; oz /= ol;
    ev.x = cx + ox * best.r * 0.85;
    ev.y = cy + oy * best.r * 0.85;
    ev.z = cz + oz * best.r * 0.85;
    this.resolveHit(a, d, cm, h, best);
  }

  private resolveHit(a: Fighter, d: Fighter, cm: CompiledMove, h: HitDef, w: WorldHurt): void {
    const r = a.runner;
    const rng = this.rng;
    r.hitCount++;
    r.lastHitT = r.t;
    r.hitConnected = true;
    this.hitCount++;
    // recoil of the attacker: landing a punch on a solid body jolts the shoulders and hips back (more when the target is heavy and the strike hard)
    {
      const rm = clamp(d.mass / a.mass, 0.6, 1.6);
      const f = h.force * (0.6 + 0.4 * rm);
      a.anim.react.kick(RS.chP, -2.0 * f);
      a.anim.react.kick(RS.spP, -1.0 * f);
      a.anim.react.kick(RS.pvZ, -0.9 * f);
      a.anim.react.kick(RS.drop, 0.5 * f);
    }
    // the fist (or elbow) bounces back off what it hit: a guard sends it back further than a body
    const fistI: number = h.src === 'fist0' ? 0 : h.src === 'fist1' ? 1 : -1;
    const guarded = d.blocking || d.parrying;
    if (fistI >= 0) a.anim.reboundT[fistI] = guarded ? 0.2 : 0.11;

    // push direction (attacker -> defender, horizontal) + a lift for uppercuts / slams
    let dx = d.x - a.x;
    let dz = d.z - a.z;
    const dl = hyp2(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    const dy = cm.def.id === 'uppercut' ? 0.55 : h.src.startsWith('foot') && h.height === 'high' ? 0.15 : 0.05;
    // defender-frame direction
    const sy = Math.sin(d.yaw);
    const cy = Math.cos(d.yaw);
    const lx = dx * cy - dz * sy;
    const lz = dx * sy + dz * cy;

    // is the hit within the defender's guard arc?
    const toAx = a.x - d.x;
    const toAz = a.z - d.z;
    const tl = hyp2(toAx, toAz) || 1;
    const front = (toAx * sy + toAz * cy) / tl > HALF_ARC;
    const isFist = h.src.startsWith('fist') || h.src.startsWith('shoulder');

    // ---- grab (clinch) and shove
    if (h.grab) {
      if (!this.tryClinch(a, d)) {
        // stuffed: the grab is shrugged off
        a.enterStun(0.25);
      }
      return;
    }
    if (h.push) {
      ev.blocked = false;
      ev.parried = false;
      this.fillEvent(a, d, h, w, dx, dy, dz, 0, 0, false);
      ev.part = 'chest';
      this.sink.hit?.(ev, a, d);
      d.noteHit();
      d.anim.react.hit('chest', lx, 0.1, lz, 0.9, 0, 0);
      d.kbx += dx * h.kb;
      d.kbz += dz * h.kb;
      d.poise = Math.min(d.poise, d.poiseMax * 0.2);
      d.enterStagger();
      return;
    }

    // ---- parry (Bulwark special / the hand-slap deflect)
    if (d.parrying && front && h.height !== 'low') {
      const special = d.runner.cm?.def.id === 'parry';
      ev.blocked = true;
      ev.parried = true;
      this.fillEvent(a, d, h, w, dx, dy, dz, 0, 0, false);
      this.sink.hit?.(ev, a, d);
      this.sink.parry?.(d, a);
      d.parried++;
      if (special) {
        this.sink.callout?.('PARRY!', 'block', d);
        a.poise = Math.min(a.poise, 0);
        a.enterStagger();
        a.kbx += dx * -2.4;
        a.kbz += dz * -2.4;
        d.startMove('parryCounter', 1.1);
        d.energy = Math.min(d.energyMax, d.energy + 10);
      } else {
        // the strike is slapped wide: the attacker stumbles through its own punch, the defender is already set to counter
        a.kbx += dx * -1.5;
        a.kbz += dz * -1.5;
        a.poise -= 14;
        a.anim.react.hit('chest', 0, 0, 0.4, 0.8, 0, h.src === 'fist0' ? 1 : -1);
        a.enterStun(0.5, h.src === 'fist0' ? 'hitHeavyA' : 'hitHeavyB');
        d.energy = Math.min(d.energyMax, d.energy + 5);
        d.kbx += dx * 0.5;
        d.kbz += dz * 0.5;
      }
      return;
    }

    // ---- damage numbers
    const pw = clamp((isFist ? a.stats.power : a.stats.kickPower) / 72, 0.5, 1.7);
    const crit = rng.chance(a.stats.critChance * (h.multi ? 0.2 : 1));
    let counter = false;
    if (d.state === 'move' && d.runner.phase === 0 && (d.runner.cm?.def.kind === 'strike' || d.runner.cm?.def.kind === 'special')) counter = true;
    let dmg = h.dmg * pw * TUNE.dmgScale * rng.range(0.9, 1.1) * (crit ? TUNE.critMul : 1) * (1 - d.stats.armor) * a.dmgMul * this.tierDmg;
    if (w.part === 'head') dmg *= (h.headBonus ?? 1) * TUNE.headDmgMul;
    else if (w.part === 'legL' || w.part === 'legR') dmg *= TUNE.legDmgMul;
    if (counter) dmg *= TUNE.counterMul;
    // a mismatch is softened: a strong hitter against a frail frame lands less per blow, so a fight does not end in one exchange
    dmg *= this.mismatchDamper(pw, d);

    // the Blade Kick comes round the guard to the body and the legs: a bot that has its guard up can only check it with a lifted leg (a chance), a bot that
    // steps back or slips out of it has already avoided it (i-frames)
    let around = false;
    if (h.special === 'blade' && d.blocking && front && d.energy > 0 && !rng.chance(0.22 + 0.2 * clamp(d.energy / d.energyMax, 0, 1))) {
      around = true;
      let alt: WorldHurt | null = null;
      let altScore = -1;
      for (const q of d.hurt) {
        if (!q.alive || !(q.part === 'core' || q.part === 'legL' || q.part === 'legR')) continue;
        const sc = (q.part === 'core' ? 0.4 : 0.6) + rng.next() * 0.5;
        if (sc > altScore) {
          altScore = sc;
          alt = q;
        }
      }
      if (alt) {
        // the damage was figured for the original target: re-figure it for the part the blade really takes (a little less than a clean hit)
        if (w.part === 'head') dmg /= (h.headBonus ?? 1) * TUNE.headDmgMul;
        if (alt.part !== 'core') dmg *= TUNE.legDmgMul;
        dmg *= 0.8;
        w = alt;
      } else around = false;
      if (around) this.sink.callout?.('SLICED UNDER THE GUARD', 'warn', d);
    }
    const blocked = !around && d.blocking && front && h.height !== 'low' && d.energy > 0;
    if (blocked) {
      const bm = d.runner.cm?.def.blockMul ?? 1;
      // the flames spray through and round a guard: a share of the hit gets through (and the forearm catches fire, specials.ts)
      const through = dmg * TUNE.blockChip * d.stats.blockChip * bm * (h.special === 'flame' ? 3.2 : 1);
      // only a genuine guard-breaker (piston, haymaker, saw, ram) can empty a guard in one go: a plain shot drains a bounded share of the energy
      const breaker = h.special === 'piston' || h.special === 'haymaker' || h.special === 'wreck' || h.special === 'saw' || h.special === 'ram';
      let drain = dmg * TUNE.blockEnergy * (0.6 + h.force * 0.5) * (0.5 + 0.5 * bm);
      if (!breaker) drain = Math.min(drain, d.energyMax * TUNE.blockDrainCap);
      d.blocked++;
      d.energy = Math.max(0, d.energy - drain);
      const broke = breaker && d.energy <= 0;
      // chip damage lands on the forearms
      const ai = d.armUsable(0) && d.armUsable(1) ? (rng.chance(0.5) ? 0 : 1) : d.armUsable(0) ? 0 : 1;
      const k: PartKey = d.anim.sideOf(ai) === 'L' ? 'armL' : 'armR';
      if (!d.detached[k]) this.applyDamage(a, d, k, through, false);
      a.damageDealt += through;
      ev.blocked = true;
      ev.parried = false;
      this.fillEvent(a, d, h, w, dx, dy, dz, through, 0, crit);
      ev.part = k;
      this.sink.hit?.(ev, a, d);
      // reaction: arms absorb, body rocks a little
      d.anim.react.hit('arm', lx * 0.4, dy * 0.4, lz, h.force * 0.8, ai, 0);
      d.anim.react.kick(RS.drop, 1.2 * h.force);
      // the guard is driven back into the face and the hips give: both forearms and the pelvis rock back on their springs
      d.anim.react.kick(RS.a0X + 2, -1.1 * h.force);
      d.anim.react.kick(RS.a0X + 5, -1.1 * h.force);
      d.anim.react.kick(RS.pvZ, -0.5 * h.force);
      d.anim.react.kick(RS.chP, -0.7 * h.force);
      const kbm = Math.sqrt(clamp(a.mass / d.mass, 0.6, 1.6));
      // a guard soaks the blow in the arms and the torso: a short shove (a step's worth), not a slide across the ring
      const bk = Math.min(0.7, h.kb * 0.16 * kbm);
      d.kbx += dx * bk;
      d.kbz += dz * bk;
      d.noteHit();
      a.noteHit();
      this.noteCombo(a, 0);
      if (broke || (d.poise -= h.poise * pw * (breaker ? 0.55 : 0.4)) <= 0) {
        d.poise = d.poiseMax * 0.4;
        d.enterStagger();
        this.sink.callout?.('GUARD BREAK', 'warn', d);
      }
      return;
    }

    // ---- clean hit
    d.noteHit();
    a.noteHit();
    a.landed++;
    const part = w.part === 'fistL' ? 'armL' : w.part === 'fistR' ? 'armR' : w.part;
    // a shot caught on the forearm is a partial block: about half the damage, a fraction of the poise, and it never drops the bot
    const onArm = part === 'armL' || part === 'armR';
    if (onArm) dmg *= 0.5;
    dmg = Math.min(dmg, this.hitCap(d, part, h));
    ev.blocked = false;
    ev.parried = false;
    const partFracBefore = d.partFrac(part);
    this.applyDamage(a, d, part, dmg, true);
    if (h.special && a.specialHitSerial !== a.runner.serial) {
      a.specialHitSerial = a.runner.serial;
      a.specialHits++;
    }
    a.damageDealt += dmg;
    a.energy = Math.min(a.energyMax, a.energy + h.dmg * 0.12);
    const frac = d.partFrac(part);
    this.noteCombo(a, dmg);

    // detachment roll (DESIGN 7.3)
    let detached = false;
    if ((part === 'head' || part === 'armL' || part === 'armR' || part === 'legL' || part === 'legR') && !d.detached[part] && frac >= 0.7 && h.force >= TUNE.detachForce && !h.multi) {
      // the head's neck bolts need several solid hits before a roll is even allowed
      const q = (d.qualHits[part] = (d.qualHits[part] ?? 0) + 1);
      if (q >= (part === 'head' ? TUNE.headQualHits : TUNE.limbQualHits)) {
        // the bolts give once the whole frame is worn: a fresh bot's neck and shoulders hold for the first exchanges
        const wear = clamp((1 - d.hpPct()) / 0.25, 0.2, 1);
        const p = clamp((frac - 0.7) / 0.3, 0, 1) * clamp(h.force / 0.9, 0.3, 1.4) * TUNE.detachChance * (part === 'head' ? TUNE.headDetachMul : TUNE.limbDetachMul) * (crit ? 1.25 : 1) * (frac >= 0.999 ? TUNE.deadPartDetachMul : 1) * wear * (part !== 'head' ? 1.8 : 1);
        if (rng.chance(p)) detached = true;
      }
    }
    // a head that is already dead (0 HP) does not survive the next solid clean hit: the finish is decided, not a lottery
    if (part === 'head' && !d.detached.head && !h.multi && frac >= 0.999 && partFracBefore >= 0.999 && h.force >= 0.6) detached = true;
    void partFracBefore;

    // poise / stagger / knockdown
    let stagger = false;
    let knock = false;
    d.poise -= h.poise * pw * (onArm ? 0.4 : 1);
    if (d.poise <= 0 || (!onArm && d.state === 'stagger' && (h.knock ?? 0.1) > 0.2 && rng.chance(0.5))) {
      // a knockdown is earned: the first poise break only ROCKS the bot (stagger, wobbling legs for ~3 s); a heavy clean shot on a
      // bot that is already rocked, or on one that is badly hurt, takes it off its feet
      const rocked = d.rockedUntil > this.matchTime;
      const kn = h.knock ?? 0.12;
      const heavy = kn >= 0.25 && (h.force >= 0.85 || crit || kn >= 0.5);
      const hurtBad = d.hpPct() < 0.4 || d.partFrac(part) > 0.7;
      d.poise = d.poiseMax * (rocked ? 0.55 : 0.7);
      let pk = 0;
      if (rocked && heavy) pk = clamp(kn * 0.9 + (hurtBad ? 0.25 : 0) + (crit ? 0.15 : 0), 0.1, 0.92);
      else if (hurtBad && heavy) pk = clamp(kn * 0.6, 0, 0.5);
      else if (rocked) pk = kn * 0.25;
      if (!onArm && rng.chance(pk)) knock = true;
      else {
        stagger = true;
        d.rockedUntil = this.matchTime + 2.6 + 0.5 * rng.next();
      }
    }
    if (h.zap) {
      this.sink.zap?.(d);
    }

    this.fillEvent(a, d, h, w, dx, dy, dz, dmg, 0, crit);
    ev.part = part;
    ev.partDamage = frac;
    ev.detached = detached;
    ev.knockdown = knock;
    ev.stagger = stagger;
    this.sink.hit?.(ev, a, d);

    // physical reaction springs
    const hp = part === 'head' ? 'head' : part === 'chest' ? 'chest' : part === 'core' ? 'core' : part === 'armL' || part === 'armR' ? 'arm' : 'leg';
    const armIdx = part === 'armL' ? d.anim.idxOf('L') : d.anim.idxOf('R');
    // which way the torso whips: the attacker's lead hand and rear hand knock it opposite ways (random for kicks)
    const twist = h.src === 'fist0' ? 0.6 : h.src === 'fist1' ? -0.6 : rng.range(-0.7, 0.7);
    d.anim.react.hit(hp, lx, dy, lz, h.force * (crit ? 1.25 : 1), armIdx, twist * a.anim.m + rng.range(-0.15, 0.15));
    d.setLastHit(dx, dz);
    d.bot.hitPart(slotOf(w.part).slot, slotOf(w.part).side, clamp(0.35 + h.force * 0.6 + (crit ? 0.25 : 0), 0.3, 1), tmpPoint(ev));

    // knock-back (heavier attackers shove more; heavy defenders resist)
    const kbm = Math.sqrt(clamp(a.mass / d.mass, 0.6, 1.6)) * clamp(1.2 - d.stats.stability / 320, 0.7, 1.15);
    // a knockdown travels mostly through the fall itself (stumble, seat, roll): a big slide on top of it reads as an upright glide
    const kbMul = knock ? 0.75 : stagger ? 0.8 : 1;
    // an ordinary punch or kick rocks the body back half a step (the springs and the stagger carry the rest); only the big launchers
    // (kb 8+: pistons, rams, specials) may throw a body further
    const kbv = Math.min(h.kb * kbm * kbMul * TUNE.kbScale, h.kb >= 8 ? 99 : 4.6);
    d.kbx += dx * kbv;
    d.kbz += dz * kbv;

    // state reaction
    const heavyArmor = d.state === 'move' && d.runner.phase === 1 && h.force < 0.95 && !knock && !stagger && (d.runner.cm?.def.kind === 'strike' || d.runner.cm?.def.kind === 'special');
    if (h.zap) d.enterZap(h.zap);
    else if (knock) {
      // hit from the front (lz < 0) -> topple onto the back, away from the attacker; hit from behind -> face down, still away
      d.enterDown(lz > 0);
      this.rollGetUp(d);
      this.sink.fall?.(d, h.force);
      this.sink.callout?.('KNOCKDOWN', 'info', d);
    } else if (stagger) d.enterStagger();
    else if (!heavyArmor) {
      const bigHit = h.force >= 0.85 || (crit && h.force >= 0.5);
      if (bigHit) d.enterStun(Math.max(0.4, h.stun * rng.range(0.9, 1.1)), twist * a.anim.m * d.anim.m >= 0 ? 'hitHeavyA' : 'hitHeavyB');
      else d.enterStun(h.stun * rng.range(0.9, 1.1));
    }
    if (h.dot) this.addBleed(d, part, h.dot * pw * TUNE.dmgScale);

    if (crit && h.force >= 0.55) this.sink.callout?.('CRITICAL!', 'crit', a);
    else if (counter && h.force >= 0.55) this.sink.callout?.('COUNTER!', 'crit', a);

    if (detached) this.detach(d, part, h.force, dx, dz, a);
    this.checkLoss(d, a, dx, dz);
    this.checkThresholds(d, part);
  }

  private fillEvent(a: Fighter, d: Fighter, h: HitDef, w: WorldHurt, dx: number, dy: number, dz: number, dmg: number, pd: number, crit: boolean): void {
    ev.attacker = a.idx;
    ev.defender = d.idx;
    ev.part = w.part;
    ev.dx = dx;
    ev.dy = dy;
    ev.dz = dz;
    ev.damage = dmg;
    ev.force = h.force * (crit ? 1.2 : 1);
    ev.crit = crit;
    ev.moveId = a.runner.cm?.id ?? '';
    ev.partDamage = pd;
    ev.detached = false;
    ev.knockdown = false;
    ev.stagger = false;
  }

  /** damage dealt by an event of a scripted grapple (knee, punch, slam, wall check): no hit detection, no block, no detach roll */
  grappleHit(a: Fighter, d: Fighter, part0: PartKey | 'legs', dmg0: number, force: number, slam: boolean, moveId: string): void {
    if (this.over) return;
    const rng = this.rng;
    let part: PartKey;
    if (part0 === 'legs') part = !d.detached.legL && (d.detached.legR || rng.chance(0.5)) ? 'legL' : 'legR';
    else part = part0;
    const pw = clamp(a.stats.power / 72, 0.5, 1.7);
    let dmg = dmg0 * pw * TUNE.dmgScale * rng.range(0.92, 1.08) * (1 - d.stats.armor) * a.dmgMul * this.tierDmg;
    if (part === 'head') dmg *= TUNE.headDmgMul;
    else if (part === 'legL' || part === 'legR') dmg *= TUNE.legDmgMul;
    d.noteHit();
    a.noteHit();
    a.landed++;
    this.hitCount++;
    this.applyDamage(a, d, part, dmg, true);
    a.damageDealt += dmg;
    a.energy = Math.min(a.energyMax, a.energy + dmg0 * 0.1);
    this.noteCombo(a, dmg);
    // contact point and push direction
    const tp = part === 'legL' || part === 'legR' ? 'legs' : part === 'armL' || part === 'armR' || part === 'fistL' || part === 'fistR' ? 'arms' : part;
    const rad = d.targetPoint(tp, a.anim.look, tmpV);
    if (rad <= 0) tmpV.set(d.x, d.bot.height * 0.5, d.z);
    let dx = d.x - a.x;
    let dz = d.z - a.z;
    const dl = hyp2(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    ev.attacker = a.idx;
    ev.defender = d.idx;
    ev.part = part;
    ev.x = tmpV.x - dx * 0.1;
    ev.y = tmpV.y;
    ev.z = tmpV.z - dz * 0.1;
    ev.dx = dx;
    ev.dy = slam ? -0.4 : 0.15;
    ev.dz = dz;
    ev.damage = dmg;
    ev.force = force;
    ev.crit = false;
    ev.blocked = false;
    ev.parried = false;
    ev.moveId = moveId;
    ev.partDamage = d.partFrac(part);
    ev.detached = false;
    ev.knockdown = slam;
    ev.stagger = false;
    this.sink.hit?.(ev, a, d);
    const hp = part === 'head' ? 'head' : part === 'chest' ? 'chest' : part === 'core' ? 'core' : part === 'armL' || part === 'armR' ? 'arm' : 'leg';
    const sy = Math.sin(d.yaw);
    const cy = Math.cos(d.yaw);
    d.anim.react.hit(hp, dx * cy - dz * sy, ev.dy * 0.4, dx * sy + dz * cy, force * 0.7, 0, rng.range(-0.3, 0.3));
    if (slam) {
      // the body slaps the canvas: the arms flop out and bounce, the head snaps, the chest and hips rebound off the floor
      const rs = d.anim.react;
      rs.kick(RS.a0X, rng.range(1.5, 3.0));
      rs.kick(RS.a1X, -rng.range(1.5, 3.0));
      rs.kick(RS.a0Y, rng.range(1.5, 3.2));
      rs.kick(RS.a1Y, rng.range(1.5, 3.2));
      rs.kick(RS.hdP, -4.5 * force);
      rs.kick(RS.chP, -2.5 * force);
      rs.kick(RS.drop, -2.0 * force);
    }
    d.bot.hitPart(slotOf(part).slot, slotOf(part).side, clamp(0.3 + force * 0.5, 0.3, 1), tmpPoint(ev));
    d.setLastHit(dx, dz);
    this.sink.damaged?.(d, part, d.partFrac(part));
    this.checkLoss(d, a, dx, dz);
  }

  noteCombo(a: Fighter, dmg: number): void {
    a.comboCount++;
    a.comboDamage += dmg;
    a.comboAge = 0;
    if (a.comboCount > a.maxCombo) a.maxCombo = a.comboCount;
  }

  // ---- damage model ----------------------------------------------------------------------------------

  /** one clean blow may take only so much of the part it hits (and of the whole bot): heavier blows more, a rocked bot more again */
  private hitCap(d: Fighter, part: PartKey, h: HitDef): number {
    const pm = d.maxHp[part] || d.maxHp.chest;
    let tot = 0;
    for (let i = 0; i < PART_KEYS.length; i++) tot += d.maxHp[PART_KEYS[i]];
    const k = d.rockedUntil > this.matchTime || d.state === 'stagger' || d.state === 'stun' ? TUNE.hitCapRocked : 1;
    return Math.min(pm * (TUNE.hitCapBase + TUNE.hitCapForce * h.force) * k, tot * TUNE.hitCapTotal * k);
  }

  /** hitter power against the target's frame (1 = even): a lopsided pairing hits for less per blow (down to 0.6) */
  private mismatchDamper(pw: number, d: Fighter): number {
    let tot = this.hpTotal[d.idx];
    if (!tot) {
      tot = 0;
      for (let i = 0; i < PART_KEYS.length; i++) tot += d.maxHp[PART_KEYS[i]];
      this.hpTotal[d.idx] = tot;
    }
    const r = pw / (tot / 2800);
    return r <= 1.1 ? 1 : Math.max(0.6, Math.pow(1.1 / r, 0.9));
  }
  private readonly hpTotal = [0, 0];

  applyDamage(a: Fighter, d: Fighter, part: PartKey, dmg: number, visual: boolean): void {
    // a hit that lands on a part that is already gone (shoulder stump, bleed, splash) goes into the chest plate instead of vanishing
    if (d.detached[part] && part !== 'chest') {
      part = d.detached.chest ? 'core' : 'chest';
      dmg *= 0.6;
    }
    d.hp[part] = Math.max(0, d.hp[part] - dmg);
    d.damageTaken += dmg;
    d.syncDamage(part);
    if (part === 'armL' || part === 'armR') d.syncDamage(part === 'armL' ? 'fistL' : 'fistR');
    void a;
    void visual;
  }

  private addBleed(d: Fighter, part: PartKey, dps: number): void {
    for (let bi = 0; bi < d.bleeds.length; bi++) {
      const b = d.bleeds[bi];
      if (b.part === part) {
        b.t = 2.4;
        b.dps = Math.max(b.dps, dps);
        return;
      }
    }
    if (d.bleeds.length < 3) d.bleeds.push({ part, dps, t: 2.4 });
  }

  private tickBleed(f: Fighter, dt: number): void {
    for (let i = 0; i < f.bleeds.length; i++) {
      const b = f.bleeds[i];
      if (f.detached[b.part]) continue;
      f.hp[b.part] = Math.max(0, f.hp[b.part] - b.dps * dt);
      f.damageTaken += b.dps * dt;
      f.opp.damageDealt += b.dps * dt;
      f.syncDamage(b.part);
    }
    if (f.bleeds.length > 0) this.checkLoss(f, f.opp, 0, 0);
  }

  checkThresholds(d: Fighter, part: PartKey): void {
    this.sink.damaged?.(d, part, d.partFrac(part));
  }

  /** tear a part off the bot: it becomes a debris rigid body owned by the sink */
  detach(d: Fighter, part: PartKey, force: number, dx: number, dz: number, a: Fighter | null): void {
    if (d.detached[part]) return;
    const { slot, side } = slotOf(part);
    const holder = d.bot.detachPart(slot, side, this.parent ?? undefined);
    if (!holder) return;
    d.markDetached(part);
    a && a.partsDetachedOnOpp++;
    const k = 2.2 + force * 2.8;
    const vx = dx * k + this.rng.range(-0.8, 0.8);
    const vz = dz * k + this.rng.range(-0.8, 0.8);
    const vy = 2.2 + force * 2.2 + this.rng.range(0, 1);
    this.sink.detach?.(d, part, holder, vx, vy, vz, force);
    const label = part === 'head' ? 'HEAD OFF!' : part.startsWith('arm') ? 'ARM OFF!' : 'LEG OFF!';
    this.sink.callout?.(label, 'detach', d);
    d.anim.react.kick(RS.drop, 2.2);
    this.checkLoss(d, a ?? d.opp, dx, dz);
  }

  // ---- loss conditions (DESIGN 7.3) ---------------------------------------------------------------------

  checkLoss(d: Fighter, winner: Fighter, dx: number, dz: number): void {
    if (this.over || d.state === 'ko') return;
    let m: LossMethod | null = null;
    if (d.detached.head) m = 'KO_HEAD';
    else if (d.detached.armL && d.detached.armR) m = 'KO_ARMS';
    else if (d.detached.legL && d.detached.legR) m = 'KO_LEGS';
    else if (d.hp.core <= 0) m = 'CORE_COLLAPSE';
    if (m) {
      this.endMatch(d, winner, m, dx, dz);
      return;
    }
    if (d.hp.chest <= 0 && d.reactorT < 0 && !d.exploded) this.startReactor(d);
  }

  private startReactor(d: Fighter): void {
    d.reactorT = TUNE.reactorSeconds;
    this.beepT = 0;
    d.enterZap(TUNE.reactorSeconds + 0.3);
    d.locked = true;
    this.sink.reactor?.(d);
    this.sink.callout?.('REACTOR CRITICAL', 'warn', d);
  }

  private tickReactor(d: Fighter, dt: number): void {
    if (d.reactorT < 0 || d.exploded) return;
    d.reactorT -= dt;
    this.beepT -= dt;
    if (this.beepT <= 0) {
      const rate = clamp(1 - d.reactorT / TUNE.reactorSeconds, 0, 1);
      this.sink.beep?.(d, rate);
      this.beepT = 0.34 - 0.2 * rate;
    }
    if (d.reactorT > 0) return;
    d.exploded = true;
    d.reactorT = -1;
    const J = d.bot.joints;
    const p = J.chest.getWorldPosition(tmpV);
    this.sink.explosion?.(d, p.x, p.y, p.z);
    d.bot.setPartDamage('chest', 'C', 1);
    d.bot.setPartDamage('core', 'C', Math.max(0.6, d.partFrac('core')));
    // blast shoves the other fighter
    const o = d.opp;
    let ex = o.x - d.x;
    let ez = o.z - d.z;
    const el = hyp2(ex, ez) || 1;
    ex /= el;
    ez /= el;
    if (el < 3.2 && o.state !== 'ko') {
      o.kbx += ex * 5.5;
      o.kbz += ez * 5.5;
      o.enterStagger();
    }
    if (!this.over) this.endMatch(d, o, 'CHEST_EXPLODED', -ex, -ez);
    else d.enterKO(false);
  }

  private endMatch(loser: Fighter, winner: Fighter, method: LossMethod, dx: number, dz: number): void {
    if (this.over) return;
    this.over = true;
    this.outcome = { winner: winner.idx, loser: loser.idx, method, time: this.matchTime };
    loser.locked = true;
    winner.locked = true;
    winner.input.block = false;
    // fall direction: along the last push in the loser's frame
    const sy = Math.sin(loser.yaw);
    const cy = Math.cos(loser.yaw);
    const lz = dx * sy + dz * cy;
    const falls = method === 'KO_LEGS' || method === 'KO_ARMS' || method === 'CORE_COLLAPSE' ? lz > 0 : lz <= 0;
    loser.kbx += dx * 2.4;
    loser.kbz += dz * 2.4;
    loser.enterKO(falls);
    loser.reactorT = loser.exploded ? -1 : loser.reactorT;
    this.sink.ko?.(loser, winner, method);
    this.sink.callout?.(method === 'DECISION' ? 'DECISION' : 'K.O.!', 'ko', winner);
  }

  /** after round 3: higher remaining total HP% wins; a draw goes to the player's bot (fighter 0) */
  decide(): void {
    if (this.over) return;
    const p0 = this.f[0].hpPct();
    const p1 = this.f[1].hpPct();
    const w = p1 > p0 + 1e-3 ? this.f[1] : this.f[0];
    const l = w === this.f[0] ? this.f[1] : this.f[0];
    this.over = true;
    this.outcome = { winner: w.idx, loser: l.idx, method: 'DECISION', time: this.matchTime };
    for (const f of this.f) {
      f.locked = true;
      f.input.block = false;
    }
    this.sink.ko?.(l, w, 'DECISION');
    this.sink.callout?.('DECISION', 'ko', w);
  }

  /** dev: apply raw damage to a part (loss conditions are checked as in a normal hit) */
  debugDamage(i: number, part: PartKey, dmg: number): void {
    const d = this.f[i];
    d.hp[part] = Math.max(0, d.hp[part] - dmg);
    d.syncDamage(part);
    this.checkLoss(d, d.opp, 0, 1);
  }

  /** dev: end the match with fighter i losing by `method` */
  forceKO(i: number, method: LossMethod): void {
    const d = this.f[i];
    const dx = d.x - d.opp.x;
    const dz = d.z - d.opp.z;
    const l = hyp2(dx, dz) || 1;
    this.endMatch(d, d.opp, method, dx / l, dz / l);
  }

  /** dev: force a detach (debug API) */
  forceDetach(i: number, part: PartKey): void {
    const d = this.f[i];
    const dx = d.x - d.opp.x;
    const dz = d.z - d.opp.z;
    const l = hyp2(dx, dz) || 1;
    d.hp[part] = Math.min(d.hp[part], d.maxHp[part] * 0.2);
    this.detach(d, part, 1.0, dx / l, dz / l, d.opp);
  }

}

function matchesPref(pref: string, part: PartKey): boolean {
  return pref === 'head' ? part === 'head' : pref === 'chest' ? part === 'chest' : pref === 'core' ? part === 'core' : pref === 'arms' ? part === 'armL' || part === 'armR' || part === 'fistL' || part === 'fistR' : part === 'legL' || part === 'legR';
}

function aimBonus(h: HitDef, part: PartKey): number {
  const t = part === 'head' ? 'head' : part === 'chest' ? 'chest' : part === 'core' ? 'core' : part.startsWith('arm') || part.startsWith('fist') ? 'arms' : 'legs';
  const i = h.aim.indexOf(t);
  if (i >= 0) return 0.6 - i * 0.05;
  return t === 'arms' || t === 'legs' ? -0.1 : 0.05;
}

const tmpV = new Vector3();
const tmpP = new Vector3();
function tmpPoint(e: HitEvent): Vector3 {
  return tmpP.set(e.x, e.y, e.z);
}
