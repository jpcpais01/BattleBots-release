import { Vector3, type Group, type Object3D } from 'three';
import type { CompiledMove, CueDef, HitDef } from '../anim/moves';
import { clamp, hyp2, hyp3 } from '../anim/curves';
import { RS } from '../anim/reaction';
import { Rng } from '../core/rng';
import { Fighter, type WorldHurt } from './fighter';
import { newSegHit, segSegDistSq } from './geometry';
import { TUNE } from './tuning';
import { slotOf, type HitEvent, type LossMethod, type PartKey } from './types';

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
  /** match clock (s), only runs while live */
  time = 0;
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

  constructor(a: Fighter, b: Fighter, rng: Rng) {
    this.f = [a, b];
    this.rng = rng;
    a.opp = b;
    b.opp = a;
    for (const f of this.f) {
      f.onCue = (ff, c) => this.sink.cue?.(ff, c);
      f.anim.loco.onStep = (foot, heavy) => this.sink.step?.(f, foot, heavy);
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
    if (this.live && !this.over) this.time += dt;
    a.step(dt);
    b.step(dt);
    this.separate(dt);
    a.animate(dt);
    b.animate(dt);
    this.torsoPush(a, b);
    if (this.live && !this.over) {
      this.detect(a, b);
      this.detect(b, a);
      this.tickBleed(a, dt);
      this.tickBleed(b, dt);
    }
    this.tickReactor(a, dt);
    this.tickReactor(b, dt);
    if (this.live && !this.over && this.time >= TUNE.matchSeconds) this.decide();
  }

  // ---- collisions ------------------------------------------------------------------------------------

  private separate(dt: number): void {
    const [a, b] = this.f;
    void dt;
    const la = a.lyingAmt();
    const lb = b.lyingAmt();
    if (la > 0.3 || lb > 0.3) {
      // a body on the floor is a long capsule: the standing fighter is pushed off it, never through it
      if (la > 0.3) this.pushFromLying(a, b, la);
      if (lb > 0.3) this.pushFromLying(b, a, lb);
    } else {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = hyp2(dx, dz) || 1e-4;
      const min = a.radius + b.radius;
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
        const reach = (ha.r + hb.r) * 1.12 + 0.03;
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

  private ring(f: Fighter): void {
    const lie = f.lyingAmt();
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
    for (let i = 0; i < d.hurt.length; i++) {
      const w = d.hurt[i];
      if (!w.alive) continue;
      const dsq = segSegDistSq(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, w.ax, w.ay, w.az, w.bx, w.by, w.bz, seg);
      const reach = rs + w.r;
      if (dsq > reach * reach) continue;
      const depth = reach - Math.sqrt(dsq);
      let score = depth;
      score += aimBonus(h, w.part);
      if (a.aimPref && matchesPref(a.aimPref, w.part)) score += 0.7;
      if (score > bestScore) {
        bestScore = score;
        best = w;
        bs = seg.s;
        bt = seg.t;
      }
    }
    if (!best) return;
    if (d.invulnerable) {
      if (this.lastEvade[a.idx] !== r.serial) {
        this.lastEvade[a.idx] = r.serial;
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

    // ---- parry (Bulwark)
    if (d.parrying && front && h.height !== 'low') {
      ev.blocked = true;
      ev.parried = true;
      this.fillEvent(a, d, h, w, dx, dy, dz, 0, 0, false);
      this.sink.hit?.(ev, a, d);
      this.sink.parry?.(d, a);
      this.sink.callout?.('PARRY!', 'block', d);
      a.poise = Math.min(a.poise, 0);
      a.enterStagger();
      a.kbx += dx * -2.4;
      a.kbz += dz * -2.4;
      d.startMove('parryCounter', 1.1);
      d.energy = Math.min(d.energyMax, d.energy + 10);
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
    if (counter) dmg *= 1.2;

    const blocked = d.blocking && front && h.height !== 'low' && d.energy > 0;
    if (blocked) {
      const through = dmg * TUNE.blockChip * d.stats.blockChip;
      const drain = dmg * TUNE.blockEnergy * (0.6 + h.force * 0.5);
      d.energy = Math.max(0, d.energy - drain);
      const broke = d.energy <= 0;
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
      d.anim.react.hit('arm', lx, dy * 0.4, lz, h.force * 0.8, ai, 0);
      const kbm = Math.sqrt(clamp(a.mass / d.mass, 0.6, 1.6));
      d.kbx += dx * h.kb * 0.38 * kbm;
      d.kbz += dz * h.kb * 0.38 * kbm;
      d.noteHit();
      a.noteHit();
      this.noteCombo(a, 0);
      if (broke || (d.poise -= h.poise * pw * 0.5) <= 0) {
        d.poise = d.poiseMax * 0.4;
        d.enterStagger();
        this.sink.callout?.('GUARD BREAK', 'warn', d);
      }
      return;
    }

    // ---- clean hit
    d.noteHit();
    a.noteHit();
    const part = w.part === 'fistL' ? 'armL' : w.part === 'fistR' ? 'armR' : w.part;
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
        const p = clamp((frac - 0.7) / 0.3, 0, 1) * clamp(h.force / 0.9, 0.3, 1.4) * TUNE.detachChance * (part === 'head' ? TUNE.headDetachMul : TUNE.limbDetachMul) * (crit ? 1.25 : 1) * (frac >= 0.999 ? TUNE.deadPartDetachMul : 1);
        if (rng.chance(p)) detached = true;
      }
    }
    void partFracBefore;

    // poise / stagger / knockdown
    let stagger = false;
    let knock = false;
    d.poise -= h.poise * pw;
    if (d.poise <= 0 || (d.state === 'stagger' && (h.knock ?? 0.1) > 0.2 && rng.chance(0.5))) {
      d.poise = d.poiseMax * 0.55;
      if (rng.chance(clamp((h.knock ?? 0.12) * 1.2, 0.05, 1))) knock = true;
      else stagger = true;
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
    const kbMul = knock ? 1.5 : stagger ? 1.2 : 1;
    d.kbx += dx * h.kb * kbm * kbMul * TUNE.kbScale;
    d.kbz += dz * h.kb * kbm * kbMul * TUNE.kbScale;

    // state reaction
    const heavyArmor = d.state === 'move' && d.runner.phase === 1 && h.force < 0.95 && !knock && !stagger && (d.runner.cm?.def.kind === 'strike' || d.runner.cm?.def.kind === 'special');
    if (h.zap) d.enterZap(h.zap);
    else if (knock) {
      // hit from the front (lz < 0) -> topple onto the back, away from the attacker; hit from behind -> face down, still away
      d.enterDown(lz > 0);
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

  private noteCombo(a: Fighter, dmg: number): void {
    a.comboCount++;
    a.comboDamage += dmg;
    a.comboAge = 0;
    if (a.comboCount > a.maxCombo) a.maxCombo = a.comboCount;
  }

  // ---- damage model ----------------------------------------------------------------------------------

  private applyDamage(a: Fighter, d: Fighter, part: PartKey, dmg: number, visual: boolean): void {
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

  private checkThresholds(d: Fighter, part: PartKey): void {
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

  private checkLoss(d: Fighter, winner: Fighter, dx: number, dz: number): void {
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
    this.outcome = { winner: winner.idx, loser: loser.idx, method, time: this.time };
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

  /** time-out: higher remaining total HP% wins; a draw goes to the player (fighter 0) */
  decide(): void {
    if (this.over) return;
    const p0 = this.f[0].hpPct();
    const p1 = this.f[1].hpPct();
    const w = p1 > p0 + 1e-3 ? this.f[1] : this.f[0];
    const l = w === this.f[0] ? this.f[1] : this.f[0];
    this.over = true;
    this.outcome = { winner: w.idx, loser: l.idx, method: 'DECISION', time: this.time };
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
