import { clamp, hyp2 } from '../anim/curves';
import { SPECIALS, specialOfMove, specialOfPart, type SpecialDef, type SpecialId } from '../bots/data/specials';
import type { Rng } from '../core/rng';
import type { Fighter } from './fighter';
import { TUNE } from './tuning';
import type { HitEvent, PartKey } from './types';
import type { World } from './world';

/**
 * Gameplay of the part specials (`bots/data/specials.ts`): cooldowns of the leg specials, the post-hit effects that the plain hit pipeline does not
 * know (Tesla energy drain, forced trips, burn, the Ram Charge carry and wall slam, the Earthquake shockwave, the Shield Bash stagger), match
 * statistics per special, and the little helpers the AI uses to decide when a special fits.
 *
 * The system hooks in without touching the combat core: it reads the `HitEvent`s the director already receives (`onHit`), polls the fighters'
 * move runners once per sim step (`update`) and applies effects through the public World / Fighter API one step after the hit, so they cannot
 * be overwritten by the hit's own state reaction. Presentation (particles, camera, callouts, commentary) hangs off `onEvent`.
 */

export type SpecialEventType =
  | 'start' // the special begins (callout, charge-up)
  | 'hit' // a special strike connected (clean or blocked)
  | 'shock' // the Earthquake shockwave left the floor
  | 'wall' // the Ram Charge drove the target into the barrier
  | 'ignite' // the target caught fire
  | 'trip' // the Arc Sweep took the legs
  | 'chain' // the Tesla arc jumped across the body
  | 'parry' // the Shield Bash parry caught a strike
  | 'bash'; // the parry counter landed

export interface SpecialEvent {
  type: SpecialEventType;
  id: SpecialId;
  atk: Fighter;
  def: Fighter | null;
  x: number;
  y: number;
  z: number;
  /** unit direction attacker -> defender (horizontal) */
  dx: number;
  dz: number;
  force: number;
  part: PartKey | '';
  blocked: boolean;
  /** the hit knocked the target down / staggered it */
  down: boolean;
  /** the big, replay-worthy moment */
  big: boolean;
}

export interface SpecialStat {
  uses: number;
  hits: number;
  blocked: number;
  /** guarded contacts that still did something that counts (guard broken, arc through the plating, flames on the forearm, the guard shredded) */
  partial: number;
  /** summed damage of its hits (including the effects it applied) */
  damage: number;
}

interface Pending {
  id: SpecialId;
  atk: Fighter;
  def: Fighter;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  force: number;
  part: PartKey;
  blocked: boolean;
  parried: boolean;
  at: number;
  moveId: string;
  /** the target was stepping in or striking when it was hit (the Rocket Knee punishes that) */
  counter: boolean;
}

interface Burn {
  part: PartKey;
  until: number;
  dps: number;
  /** attacker index, for the stats */
  by: number;
}

/** move time (base seconds) of the moment a leg special lands; polled instead of a cue so the gameplay needs no scene wiring */
const IMPACT_T: Partial<Record<string, number>> = { sp_quake: 0.585 };

const QUAKE_R = 3.1;
const WALL_N: Array<[number, number]> = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);

export class SpecialsSystem {
  readonly world: World;
  readonly f: [Fighter, Fighter];
  readonly rng: Rng;
  t = 0;
  onEvent: ((e: SpecialEvent) => void) | null = null;
  /** the special changes what a bot does next (the director routes it to the brains): a burning bot backs off, a Jet Fist hit lets the attacker press on */
  onTactic: ((kind: 'press' | 'retreat' | 'cover', f: Fighter, secs: number) => void) | null = null;
  /** match statistics per special id (tools, the match summary) */
  readonly stats: Partial<Record<SpecialId, SpecialStat>> = {};
  /** leg special cooldown end (system time) per fighter */
  readonly legReadyAt = [0, 0];
  /** burning parts per fighter (the FX layer draws flames on them) */
  readonly burning: [Burn[], Burn[]] = [[], []];
  /** a ram carry in progress: victim fighter index -> { attacker, until } */
  private readonly carry: Array<{ by: number; until: number; fly?: boolean } | null> = [null, null];
  private readonly seenSerial = [-1, -1];
  private readonly sawSerial = [-1, -1];
  private readonly sawTicks = [0, 0];
  private readonly lastHitSerial = [-1, -1];
  private readonly impactDone = [-1, -1];
  private readonly kneeSock: Array<{ sock: import('three').Object3D; parent: import('three').Object3D; px: number; py: number; pz: number } | null> = [null, null];
  private readonly queue: Pending[] = [];
  private readonly ev: SpecialEvent;

  constructor(world: World, a: Fighter, b: Fighter, rng: Rng) {
    this.world = world;
    this.f = [a, b];
    this.rng = rng;
    this.ev = { type: 'hit', id: 'piston', atk: a, def: b, x: 0, y: 0, z: 0, dx: 1, dz: 0, force: 1, part: '', blocked: false, down: false, big: false };
  }

  // ---- catalog queries (AI, FX, tools) ---------------------------------------------------------------------------------------------------------

  fistSpecial(f: Fighter): SpecialDef | null {
    return specialOfPart(f.bot.parts.fists.id);
  }

  legSpecial(f: Fighter): SpecialDef | null {
    return specialOfPart(f.bot.parts.legs.id);
  }

  /** can the fighter throw this special right now (energy, cooldown, working limbs)? */
  ready(f: Fighter, s: SpecialDef): boolean {
    if (f.energy < s.energy + 2) return false;
    if (s.slot === 'fists') {
      if (s.reactive) return f.specialCd <= 0 && (f.armUsable(0) || f.armUsable(1));
      return f.specialCd <= 0 && (f.armUsable(0) || f.armUsable(1));
    }
    return this.t >= this.legReadyAt[f.idx] && f.legUsable(0) && f.legUsable(1);
  }

  /** seconds until the playing no-hit-sphere special (the Earthquake) lands, Infinity when none is playing */
  impactIn(f: Fighter): number {
    const r = f.runner;
    const cm = r.cm;
    if (!cm || f.state !== 'move' || r.done) return Infinity;
    const it = IMPACT_T[cm.id.replace('~', '')];
    if (it === undefined || r.t >= it) return Infinity;
    return (it - r.t) / Math.max(0.5, r.speed);
  }

  /** seconds until the special is available again (0 = ready, ignoring energy) */
  cooldownLeft(f: Fighter, s: SpecialDef): number {
    return s.slot === 'fists' ? Math.max(0, f.specialCd) : Math.max(0, this.legReadyAt[f.idx] - this.t);
  }

  stat(id: SpecialId): SpecialStat {
    return (this.stats[id] ??= { uses: 0, hits: 0, blocked: 0, partial: 0, damage: 0 });
  }

  // ---- hooks -------------------------------------------------------------------------------------------------------------------------------

  /** the director forwards every hit event (also while the spectator skips) */
  onHit(e: HitEvent, a: Fighter, d: Fighter): void {
    // the parry counter of the Shield Bash: the defender's parry caught a strike
    if (e.parried) {
      if (d.runner.cm?.def.id === 'parry') {
        // the Shield Bash has landed when its parry caught a strike (the counter that follows adds its damage)
        this.stat('bash').hits++;
        this.fillEvent('parry', 'bash', a, d, e.x, e.y, e.z, e.dx, e.dz, 1, e.part, false);
        this.ev.big = true;
        this.onEvent?.(this.ev);
      }
      return;
    }
    // the Earthquake's own damage goes through grappleHit and is counted in quake(); the hit sphere moves are counted here
    if (e.moveId === 'sp_quake') return;
    const spec = specialOfMove(e.moveId);
    if (!spec) return;
    const serial = a.runner.serial;
    const st = this.stat(spec.id);
    if (spec.id === 'saw') this.sawTick(e, a, d);
    if (spec.id === 'bash') {
      // the parry itself was counted above; the counter strike only adds its damage
      if (!e.blocked) st.damage += e.damage;
    } else if (e.blocked) {
      if (this.lastHitSerial[a.idx] !== serial) {
        st.blocked++;
        // every special has its own answer to a guard (applyBlocked): the guarded contact still counts as a meaningful partial hit
        if (spec.id !== 'quake') st.partial++;
      }
    } else if (this.lastHitSerial[a.idx] !== serial || spec.id === 'saw') {
      if (this.lastHitSerial[a.idx] !== serial) st.hits++;
      st.damage += e.damage;
    }
    this.lastHitSerial[a.idx] = serial;
    this.queue.push({
      id: spec.id, atk: a, def: d, x: e.x, y: e.y, z: e.z, dx: e.dx, dz: e.dz, force: e.force, part: e.part, blocked: e.blocked, parried: false, at: this.t, moveId: e.moveId,
      counter: (d.state === 'move' && d.attacking) || (d.state === 'idle' && d.anim.root.vz > 0.8),
    });
    this.fillEvent('hit', spec.id, a, d, e.x, e.y, e.z, e.dx, e.dz, e.force, e.part, e.blocked);
    this.ev.down = e.knockdown || e.stagger;
    this.ev.big = !e.blocked && (spec.id !== 'saw' || false);
    this.onEvent?.(this.ev);
  }

  /**
   * Buzzsaw Knuckles: every tick grinds. A blocked tick drains the guard and chews the forearm plating, the third one shreds the guard open;
   * a clean tick takes extra plating off the part, the second one throws the victim clear (the blades only bite for a moment: a bot that is
   * hit steps out of them, it is never chained through the whole move) and the saw stops.
   */
  private sawTick(e: HitEvent, a: Fighter, d: Fighter): void {
    const i = a.idx;
    if (this.sawSerial[i] !== a.runner.serial) {
      this.sawSerial[i] = a.runner.serial;
      this.sawTicks[i] = 0;
    }
    const n = ++this.sawTicks[i];
    const w = this.world;
    if (e.part && !d.detached[e.part as PartKey]) {
      const extra = e.damage * (e.blocked ? 2.2 : 0.9);
      w.applyDamage(a, d, e.part as PartKey, extra, true);
      a.damageDealt += extra;
    }
    if (e.blocked) {
      d.energy = Math.max(0, d.energy - 7);
      if (n >= 3) {
        a.runner.lastHitT = a.runner.t + 99;
        if (this.canAffect(d) && d.state !== 'stagger') {
          d.poise = Math.min(d.poise, d.poiseMax * 0.15);
          this.rock(d);
          d.enterStagger();
          d.kbx += e.dx * 1.4;
          d.kbz += e.dz * 1.4;
          w.sink.callout?.('GUARD SHREDDED', 'warn', d);
        }
      }
    } else if (n >= 2) {
      a.runner.lastHitT = a.runner.t + 99;
      d.kbx += e.dx * 3.2;
      d.kbz += e.dz * 3.2;
    }
  }

  private fillEvent(type: SpecialEventType, id: SpecialId, a: Fighter, d: Fighter | null, x: number, y: number, z: number, dx: number, dz: number, force: number, part: PartKey | '', blocked: boolean): SpecialEvent {
    const e = this.ev;
    e.type = type;
    e.id = id;
    e.atk = a;
    e.def = d;
    e.x = x;
    e.y = y;
    e.z = z;
    e.dx = dx;
    e.dz = dz;
    e.force = force;
    e.part = part;
    e.blocked = blocked;
    e.down = false;
    e.big = false;
    return e;
  }

  /** once per sim step, before the world steps */
  update(dt: number): void {
    this.t += dt;
    for (let i = 0; i < 2; i++) {
      const f = this.f[i];
      const r = f.runner;
      const cm = r.cm;
      // move starts
      if (r.serial !== this.seenSerial[i]) {
        this.seenSerial[i] = r.serial;
        this.releaseKnee(i);
        this.impactDone[i] = -1;
        if (cm && f.state === 'move') {
          const spec = specialOfMove(cm.id);
          if (spec) this.onStart(f, spec, cm.id);
        }
      }
      // impact moments of moves without a hit sphere (the Earthquake)
      if (cm && f.state === 'move' && !r.done) {
        const it = IMPACT_T[cm.id.replace('~', '')];
        if (it !== undefined && this.impactDone[i] !== r.serial && r.t >= it) {
          this.impactDone[i] = r.serial;
          if (cm.id === 'sp_quake') this.quake(f);
        }
      } else if (this.kneeSock[i]) this.releaseKnee(i);
      if (this.kneeSock[i] && (!cm || cm.id !== 'sp_knee' || f.state !== 'move')) this.releaseKnee(i);
    }
    // post-hit effects, one step after the hit so the hit's own reaction has run
    for (let k = this.queue.length - 1; k >= 0; k--) {
      const p = this.queue[k];
      if (this.t > p.at + 1e-6) {
        this.queue.splice(k, 1);
        this.applyEffect(p);
      }
    }
    this.updateCarry();
    this.updateBurns();
  }

  private onStart(f: Fighter, spec: SpecialDef, moveId: string): void {
    const st = this.stat(spec.id);
    st.uses++;
    if (spec.slot === 'legs') this.legReadyAt[f.idx] = this.t + spec.cooldown;
    if (moveId === 'sp_knee') this.captureKnee(f);
    this.fillEvent('start', spec.id, f, f.opp, f.x, 1.2, f.z, Math.sin(f.yaw), Math.cos(f.yaw), 1, '', false);
    this.onEvent?.(this.ev);
  }

  /** the Ram Charge / the Rocket Knee hit with the shoulder / knee: a strike source follows the body part instead of the foot */
  private captureKnee(f: Fighter): void {
    const side = f.anim.sideOf(1);
    const sock = f.bot.sockets[`foot.${side}.sole`];
    if (!sock) return;
    const parent = sock.parent;
    if (!parent) return;
    this.kneeSock[f.idx] = { sock, parent, px: sock.position.x, py: sock.position.y, pz: sock.position.z };
    const shin = f.bot.joints.shin[side];
    shin.add(sock);
    sock.position.set(0, -0.05, 0.1);
  }

  private releaseKnee(i: number): void {
    const k = this.kneeSock[i];
    if (!k) return;
    k.parent.add(k.sock);
    k.sock.position.set(k.px, k.py, k.pz);
    this.kneeSock[i] = null;
  }

  // ---- effects -----------------------------------------------------------------------------------------------------------------------------

  private canAffect(d: Fighter): boolean {
    return d.state !== 'ko' && d.state !== 'down';
  }

  /** a stagger from a special rocks the bot (see World.resolveHit: the next heavy shot may drop it); a bot that is already rocked is ripe */
  private rock(d: Fighter): boolean {
    const was = d.rockedUntil > this.world.matchTime;
    d.rockedUntil = Math.max(d.rockedUntil, this.world.matchTime + 2.8);
    return was;
  }

  private applyEffect(p: Pending): void {
    const { atk: a, def: d } = p;
    const w = this.world;
    if (w.over) return;
    if (p.blocked) {
      this.applyBlocked(p);
      return;
    }
    switch (p.id) {
      case 'piston':
        // the hydraulic ram launches the target: a long slide, and a bot that is flung into the ropes hits them hard
        if (this.canAffect(d)) {
          this.rock(d);
          if (d.state !== 'stagger') d.enterStagger();
          d.kbx += p.dx * 3.4;
          d.kbz += p.dz * 3.4;
          if (this.nearestWall(d).gap < 1.9) this.carry[d.idx] = { by: a.idx, until: this.t + 0.75, fly: true };
        }
        break;
      case 'jet':
        // the dash carries through the target: it is shoved back and the attacker is already on it (press)
        if (this.canAffect(d)) {
          d.kbx += p.dx * 2.2;
          d.kbz += p.dz * 2.2;
          this.onTactic?.('press', a, 1.6);
        }
        break;
      case 'tesla': {
        // the arc drains the target's cells into the attacker's
        const drained = Math.min(d.energy, 34);
        d.energy -= drained;
        a.energy = Math.min(a.energyMax, a.energy + drained * 0.45);
        this.fillEvent('chain', 'tesla', a, d, p.x, p.y, p.z, p.dx, p.dz, 1, p.part, false);
        this.onEvent?.(this.ev);
        break;
      }
      case 'wreck':
        if (this.canAffect(d) && d.state !== 'stagger') {
          this.rock(d);
          d.enterStagger();
        }
        break;
      case 'knee':
        if (this.canAffect(d) && d.state !== 'stagger' && d.state !== 'zapped') {
          this.rock(d);
          d.enterStagger();
          // a bot that was stepping in (or throwing) runs onto the knee: the whole closing speed goes into it
          if (p.counter) {
            const bonus = 16 * clamp(a.stats.kickPower / 72, 0.5, 1.7);
            w.applyDamage(a, d, 'head', bonus, true);
            a.damageDealt += bonus;
            d.poise = Math.min(d.poise, d.poiseMax * 0.1);
            d.kbx += p.dx * 1.6;
            d.kbz += p.dz * 1.6;
            w.sink.callout?.('INTERCEPTED!', 'crit', a);
          }
        }
        break;
      case 'blade':
        // a deep gash: it keeps bleeding long after the kick
        this.gash(d, p.part, 9, 4.6);
        break;
      case 'sweep':
        // the arc runs up the legs: it burns energy whether or not the legs go
        d.energy = Math.max(0, d.energy - 16);
        if (this.canAffect(d)) {
          // a clean sweep takes the legs; a planted, heavy or braced bot only stumbles
          // (only a bot that is already rocked or off balance is swept off its feet for sure; a fresh one usually stumbles)
          const stand = 0.3 + 0.4 * d.massN * (d.blocking ? 1.4 : 1);
          const ripe = d.rockedUntil > this.world.matchTime || d.poise < d.poiseMax * 0.25;
          if (this.rng.chance((1 - stand) * (ripe ? 1 : 0.4))) this.trip(a, d, p);
          else if (d.state !== 'stagger') {
            this.rock(d);
            d.enterStagger();
            d.kbx += p.dx * 1.2;
            d.kbz += p.dz * 1.2;
          }
        }
        break;
      case 'ram':
        if (this.canAffect(d)) this.carry[d.idx] = { by: a.idx, until: this.t + 0.62 };
        break;
      case 'flame':
        // burning: damage over time, and a bot on fire backs off the flames (it is pushed out of the attacker's range)
        this.ignite(a, d, p.part, 7.5, 3.8, p.x, p.y, p.z);
        if (this.canAffect(d)) {
          d.kbx += p.dx * 1.6;
          d.kbz += p.dz * 1.6;
          this.onTactic?.('retreat', d, 1.3);
        }
        break;
      default:
        break;
    }
    // the shield bash that answers a parry (move parryCounter) is handled in onHit via the parry event; the counter strike itself:
    if (p.moveId === 'parryCounter' && this.canAffect(d)) {
      if (d.state !== 'stagger') d.enterStagger();
      d.kbx += p.dx * 3.2;
      d.kbz += p.dz * 3.2;
    }
  }

  /** what a special does to a bot that guarded it (the plain hit pipeline only knows chip damage) */
  private applyBlocked(p: Pending): void {
    const { atk: a, def: d } = p;
    const w = this.world;
    if (!this.canAffect(d)) return;
    switch (p.id) {
      case 'piston':
      case 'wreck':
      case 'ram':
        // a guard that takes a Piston / Wrecking / Ram blow is knocked open
        if (d.state !== 'stagger') {
          d.poise = Math.min(d.poise, d.poiseMax * 0.12);
          this.rock(d);
          d.enterStagger();
          w.sink.callout?.('GUARD BROKEN', 'warn', d);
          d.kbx += p.dx * (p.id === 'piston' ? 2.6 : 1.6);
          d.kbz += p.dz * (p.id === 'piston' ? 2.6 : 1.6);
          // the wrecking ball crushes the arms that held it
          if (p.id === 'wreck' && p.part && !d.detached[p.part]) {
            const crush = 18 * clamp(a.stats.power / 72, 0.5, 1.7);
            w.applyDamage(a, d, p.part, crush, true);
            a.damageDealt += crush;
          }
        }
        break;
      case 'tesla':
        // the arc does not care about the guard: it jumps across the plating and stuns anyway (shorter), draining the cells
        if (d.state !== 'zapped') {
          const drained = Math.min(d.energy, 24);
          d.energy -= drained;
          a.energy = Math.min(a.energyMax, a.energy + drained * 0.4);
          d.enterZap(0.6);
          this.fillEvent('chain', 'tesla', a, d, p.x, p.y, p.z, p.dx, p.dz, 1, p.part, true);
          this.onEvent?.(this.ev);
          w.sink.callout?.('ARC THROUGH GUARD', 'warn', d);
        }
        break;
      case 'jet':
        // the dash arrives with its whole speed: the guard is driven back and the cells behind it drain
        d.kbx += p.dx * 1.8;
        d.kbz += p.dz * 1.8;
        d.energy = Math.max(0, d.energy - 14);
        d.poise = Math.min(d.poise, d.poiseMax * 0.35);
        this.onTactic?.('press', a, 1.2);
        break;
      case 'knee':
        // the flying knee drives the arms into the face: the guard is knocked open, the bot reels
        d.kbx += p.dx * 2.0;
        d.kbz += p.dz * 2.0;
        d.energy = Math.max(0, d.energy - 12);
        if (d.state !== 'stagger' && d.state !== 'zapped') {
          d.poise = Math.min(d.poise, d.poiseMax * 0.14);
          this.rock(d);
          d.enterStagger();
          w.sink.callout?.('KNEE THROUGH THE GUARD', 'warn', d);
        }
        break;
      case 'flame':
        // the flames lick over and round the guard and catch the forearm and the body behind it; the heat drives the bot off
        this.ignite(a, d, p.part || 'armL', 6.5, 3.2, p.x, p.y, p.z);
        d.energy = Math.max(0, d.energy - 9);
        d.kbx += p.dx * 1.2;
        d.kbz += p.dz * 1.2;
        this.onTactic?.('retreat', d, 1.1);
        break;
      default:
        break;
    }
  }

  /** a bleeding gash on `part` that lasts `dur` seconds (the engine's bleed list does the damage and the loss check) */
  private gash(d: Fighter, part: PartKey, dps: number, dur: number): void {
    if (!part || d.detached[part]) return;
    for (const b of d.bleeds) {
      if (b.part === part) {
        b.t = Math.max(b.t, dur);
        b.dps = Math.max(b.dps, dps);
        return;
      }
    }
    if (d.bleeds.length < 3) d.bleeds.push({ part, dps, t: dur });
  }

  /** nearest of the eight ring walls: index and the gap (m) between the bot's body and it */
  private nearestWall(d: Fighter): { k: number; gap: number } {
    let nearest = -1e9;
    let wk = 0;
    for (let k = 0; k < 8; k++) {
      const n = WALL_N[k];
      const dd = d.x * n[0] + d.z * n[1];
      if (dd > nearest) {
        nearest = dd;
        wk = k;
      }
    }
    return { k: wk, gap: this.world.apothem - d.radius * 0.55 - nearest };
  }

  private trip(a: Fighter, d: Fighter, p: Pending): void {
    const w = this.world;
    d.enterDown(false);
    w.rollGetUp(d);
    w.sink.fall?.(d, 1.1);
    w.sink.callout?.('TRIPPED!', 'info', d);
    this.fillEvent('trip', 'sweep', a, d, p.x, 0.15, p.z, p.dx, p.dz, 1, p.part, false);
    this.ev.down = true;
    this.ev.big = true;
    this.onEvent?.(this.ev);
  }

  private ignite(a: Fighter, d: Fighter, part: PartKey, dps: number, dur: number, x: number, y: number, z: number): void {
    const burns = this.burning[d.idx];
    let found = false;
    for (const b of burns) {
      if (b.part === part) {
        b.until = this.t + dur;
        b.dps = Math.max(b.dps, dps);
        found = true;
      }
    }
    if (!found) burns.push({ part, until: this.t + dur, dps, by: a.idx });
    // the engine's bleed list does the damage and the loss check
    let merged = false;
    for (const b of d.bleeds) {
      if (b.part === part) {
        b.t = Math.max(b.t, dur);
        b.dps = Math.max(b.dps, dps);
        merged = true;
      }
    }
    if (!merged && d.bleeds.length < 3) d.bleeds.push({ part, dps, t: dur });
    if (!found) {
      this.world.sink.callout?.('ON FIRE!', 'warn', d);
      this.fillEvent('ignite', 'flame', a, d, x, y, z, 0, 0, 1, part, false);
      this.onEvent?.(this.ev);
    }
  }

  private updateBurns(): void {
    for (let i = 0; i < 2; i++) {
      const burns = this.burning[i];
      for (let k = burns.length - 1; k >= 0; k--) {
        const b = burns[k];
        if (this.t >= b.until || this.f[i].detached[b.part] || this.world.over) {
          burns.splice(k, 1);
          continue;
        }
        // a bot on fire from a stat point of view: the tick damage is credited to the special
        this.stat('flame').damage += b.dps / 60;
      }
    }
  }

  /** Ram Charge: the target is carried along the charge until the barrier stops it */
  private updateCarry(): void {
    for (let i = 0; i < 2; i++) {
      const c = this.carry[i];
      if (!c) continue;
      const d = this.f[i];
      const a = this.f[c.by];
      const cm = a.runner.cm;
      if (this.t >= c.until || (!c.fly && (!cm || cm.id !== 'sp_ram' || a.state !== 'move')) || d.state === 'down' || d.state === 'ko' || this.world.over) {
        this.carry[i] = null;
        continue;
      }
      if (!c.fly) {
        let dx = d.x - a.x;
        let dz = d.z - a.z;
        const l = hyp2(dx, dz) || 1;
        dx /= l;
        dz /= l;
        const v = 7.6;
        d.kbx = dx * v;
        d.kbz = dz * v;
      }
      // the barrier: the Ring clamps the body; when it is pinned against a wall the charge ends in the slam
      const nw = this.nearestWall(d);
      if (nw.gap < 0.12) {
        this.carry[i] = null;
        this.wallSlam(a, d, WALL_N[nw.k][0], WALL_N[nw.k][1], c.fly === true);
      }
    }
  }

  private wallSlam(a: Fighter, d: Fighter, nx: number, nz: number, fly = false): void {
    const w = this.world;
    if (this.f[0].state === 'ko' || this.f[1].state === 'ko') return;
    // a bot flung by the Piston Punch hits the ropes a little softer than one driven in by the Ram
    const dmg = fly ? 20 : 30;
    w.grappleHit(a, d, 'chest', dmg, fly ? 1.0 : 1.25, false, fly ? 'sp_pistonwall' : 'sp_ramslam');
    this.stat(fly ? 'piston' : 'ram').damage += dmg;
    d.kbx = -nx * 1.5;
    d.kbz = -nz * 1.5;
    d.poise = Math.min(d.poise, d.poiseMax * 0.1);
    if (d.state !== 'down' && d.state !== 'ko') d.enterStun(fly ? 0.7 : 1.15, 'hitHeavyA');
    if (!fly) {
      a.kbx = 0;
      a.kbz = 0;
    }
    w.sink.callout?.('WALL SLAM!', 'crit', a);
    this.fillEvent('wall', fly ? 'piston' : 'ram', a, d, d.x + nx * d.radius * 0.7, 1.15, d.z + nz * d.radius * 0.7, nx, nz, 1.3, 'chest', false);
    this.ev.big = true;
    this.onEvent?.(this.ev);
  }

  /** Earthquake Stomp: the shockwave that runs through the floor */
  private quake(f: Fighter): void {
    const w = this.world;
    const o = f.opp;
    const sock = f.srcPos[2 + 0];
    this.fillEvent('shock', 'quake', f, o, sock.x, 0.05, sock.z, Math.sin(f.yaw), Math.cos(f.yaw), 1.2, '', false);
    this.ev.big = true;
    this.onEvent?.(this.ev);
    if (w.over || !this.canAffect(o) || o.state === 'clinch') return;
    const dist = hyp2(o.x - sock.x, o.z - sock.z);
    // the wave travels along the floor: a bot that is airborne (jet, hop) or in i-frames rides over it
    if (dist > QUAKE_R || o.invulnerable || o.anim.loco.air > 0.4) return;
    const k = 1 - clamp(dist / QUAKE_R, 0, 1);
    const dmg = 14 + 26 * k;
    // only a bot right at the foot goes down: the rest staggers (the rng keeps it from being a coin flip every time)
    // (a rocked or off-balance bot goes down; a fresh one only staggers)
    const ripe = o.rockedUntil > w.matchTime || o.poise < o.poiseMax * 0.25;
    const slam = (dist < 1.35 && this.rng.chance(ripe ? 0.85 : 0.22)) || (o.state === 'stagger' && dist < 2.0 && ripe);
    const dx = (o.x - f.x) / (hyp2(o.x - f.x, o.z - f.z) || 1);
    const dz = (o.z - f.z) / (hyp2(o.x - f.x, o.z - f.z) || 1);
    this.stat('quake').hits++;
    this.stat('quake').damage += dmg;
    w.grappleHit(f, o, 'legs', dmg, 0.8 + 0.5 * k, slam, 'sp_quake');
    if (slam) {
      o.enterDown(false);
      w.rollGetUp(o);
      w.sink.fall?.(o, 1.2);
      w.sink.callout?.('KNOCKDOWN', 'info', o);
    } else {
      o.poise = Math.min(o.poise, o.poiseMax * 0.12);
      this.rock(o);
      o.enterStagger();
      o.kbx += dx * 2.4;
      o.kbz += dz * 2.4;
    }
  }

  // ---- AI helpers ------------------------------------------------------------------------------------------------------------------------

  /** is `d` in a state where a special has the best chance (hurt, off balance, recovering, backed to the wall, cornered)? 0..1 */
  exposure(d: Fighter): number {
    let x = 0;
    if (d.state === 'stun' || d.state === 'stagger') x += 0.7;
    if (d.recovering) x += 0.4;
    if (d.state === 'idle' && !d.blocking) x += 0.1;
    if (d.state === 'zapped') x += 0.8;
    return clamp(x, 0, 1);
  }

  /** how far the opponent stands from the nearest wall (m), for the Ram Charge */
  wallGap(d: Fighter): number {
    let m = 99;
    for (let k = 0; k < 8; k++) {
      const n = WALL_N[k];
      m = Math.min(m, TUNE.ringApothem - (d.x * n[0] + d.z * n[1]));
    }
    return m;
  }

  /** summary for the tools / getState */
  summary(): Record<string, SpecialStat> {
    const o: Record<string, SpecialStat> = {};
    for (const k of Object.keys(this.stats)) o[k] = { ...this.stats[k as SpecialId]! };
    return o;
  }
}

export { SPECIALS };
export type { SpecialDef, SpecialId };
