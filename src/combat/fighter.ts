import { Box3, Quaternion, Vector3 } from 'three';
import { newSegHit, segSegDistSq, visR } from './geometry';
import { Animator } from '../anim/animator';
import { angleDiff, clamp, damp, hyp2, hyp3 } from '../anim/curves';
import { MOVES } from '../anim/library';
import { RS } from '../anim/reaction';
import { MoveRunner, rootAt, type CueDef, type HitSrc, type PartTarget } from '../anim/moves';
import { Bot } from '../bots/assemble';
import type { BotBuild, MakerId } from '../bots/data/types';
import { specialOfPart } from '../bots/data/specials';
import { Rng } from '../core/rng';
import { newInput, PART_KEYS, partKeyOf, slotOf, type FighterInput, type FState, type PartKey } from './types';
import { TUNE } from './tuning';

const SRC: Record<HitSrc, number> = { fist0: 0, fist1: 1, foot0: 2, foot1: 3, shoulder0: 4, shoulder1: 5 };

const FIST_KEY = { L: 'fist.L.strike', R: 'fist.R.strike' } as const;
const SOLE_KEY = { L: 'foot.L.sole', R: 'foot.R.sole' } as const;
const _v = new Vector3();
const _cq = new Quaternion();
const _cp = new Vector3();
const _cseg = newSegHit();
/** hurt capsules are drawn generously for hit tests; the visible shell is about this fraction of their radius */
const VIS_R = 0.8;
const _v2 = new Vector3();

/** world-space capsule of one hurtbox, refreshed once per sim step */
export interface WorldHurt {
  id: string;
  part: PartKey;
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  r: number;
  alive: boolean;
}

export interface BleedFx {
  part: PartKey;
  dps: number;
  t: number;
}

export type CueHandler = (f: Fighter, c: CueDef) => void;

/**
 * One fighter: stats, per-part HP, state machine (idle / move / stun / stagger / down / zapped / ko), input buffer, combos
 * through cancel windows, locomotion intent, root physics and the Animator that poses the bot. Allocation free per step.
 */
export class Fighter {
  readonly idx: number;
  readonly bot: Bot;
  readonly build: BotBuild;
  readonly name: string;
  readonly stats = null as unknown as Bot['stats'];
  readonly anim: Animator;
  readonly runner = new MoveRunner();
  readonly lead: 'L' | 'R';
  readonly input: FighterInput = newInput();
  readonly maxHp: Record<PartKey, number>;
  readonly hp: Record<PartKey, number>;
  readonly detached: Record<PartKey, boolean>;
  /** per part: forceful hits taken while >= 70% damaged (a detach roll needs TUNE.*QualHits of them) */
  readonly qualHits: Partial<Record<PartKey, number>> = {};
  /** match stats (specials thrown / landed, dodges thrown); read by getState and the sim tools */
  specialUses = 0;
  specialHits = 0;
  /** runner serial of the last strike that was already counted as a whiff (over-extension kick) */
  private whiffSerial = -1;
  /** runner serial of the last special that counted as landed */
  specialHitSerial = -1;
  dodges = 0;
  /** per-match stats for the stat cards, commentary and sim tools */
  thrown = 0;
  landed = 0;
  blocked = 0;
  evaded = 0;
  parried = 0;
  knockdowns = 0;
  clinches = 0;
  /** referee's count: seconds on the floor, and the moment the body is allowed to get up (s on the floor) */
  downT = 0;
  getUpAt = 0;
  countShown = 0;
  /** clinch partner while locked up */
  clinchWith: Fighter | null = null;
  clinchT = 0;
  readonly makers: MakerId[];
  opp!: Fighter;
  rng: Rng;

  state: FState = 'idle';
  stateT = 0;
  // root state
  x = 0;
  z = 0;
  yaw = 0;
  /** locomotion velocity in the fighter frame */
  vlx = 0;
  vlz = 0;
  /** knockback velocity (world) */
  kbx = 0;
  kbz = 0;
  radius: number;
  mass: number;
  massN: number;
  energy: number;
  readonly energyMax: number;
  poise: number;
  readonly poiseMax: number;
  /** match clock (World.matchTime) until which the bot is "rocked": its first poise break staggers it and the next heavy shot can drop it */
  rockedUntil = 0;
  private lastHitAge = 99;
  specialCd = 0;
  /** control lock (intro, victory scripts): input ignored */
  locked = false;
  /** script: walk toward this world point (intro) */
  walkTo: { x: number; z: number; speed: number } | null = null;
  /** scale of the playing move's root-motion z (dash moves end at contact range instead of running through the opponent) */
  private rootScale = 1;
  /** facing override (world yaw) when locked; NaN = face the opponent */
  faceYaw = NaN;
  /** damage multiplier on everything this fighter deals (difficulty assist / bite) */
  dmgMul = 1;
  private aimFlip = false;
  /** AI target preference for attacks */
  aimPref: PartTarget | null = null;

  // combo tracking
  comboCount = 0;
  comboDamage = 0;
  comboAge = 99;
  maxCombo = 0;
  // stats
  damageDealt = 0;
  damageTaken = 0;
  partsDetachedOnOpp = 0;
  /** reactor countdown (s), -1 off */
  reactorT = -1;
  /** reactor already exploded */
  exploded = false;
  zapT = 0;
  stunT = 0;
  /** last hit direction (world, horizontal) for fall direction */
  private hitDx = 0;
  private hitDz = 0;
  readonly bleeds: BleedFx[] = [];
  /** debug / HUD: the id of the move being played */
  get moveId(): string {
    return this.runner.cm && !this.runner.done ? this.runner.cm.id : '';
  }

  // command buffer: the latest requested move id waits up to TUNE.inputBuffer seconds for its window (idle / combo cancel)
  private cmd: { id: string; age: number } | null = null;
  private lastPosX = 0;
  private lastPosZ = 0;
  private velX = 0;
  private velZ = 0;
  // hit sources
  readonly srcPos: Vector3[] = Array.from({ length: 6 }, () => new Vector3());
  readonly srcPrev: Vector3[] = Array.from({ length: 6 }, () => new Vector3());
  readonly srcR = new Float32Array(6);
  readonly hurt: WorldHurt[] = [];
  /** cue sink (set by the world) */
  onCue: CueHandler | null = null;
  /** time since the match began for this fighter (s) */
  t = 0;
  /** set by World: true while the fight is live (inputs accepted) */
  fightLive = true;
  private strikeOff: number;
  private cueSink = (c: CueDef): void => {
    this.onCue?.(this, c);
  };
  /** how long a stagger/knockdown has the opponent invulnerable-ish: used by AI to know "free hits" */
  lastHitTime = -99;

  constructor(idx: number, bot: Bot, build: BotBuild, name: string, lead: 'L' | 'R', rng: Rng) {
    this.idx = idx;
    this.bot = bot;
    this.build = build;
    this.name = name;
    this.lead = lead;
    this.rng = rng;
    (this as { stats: Bot['stats'] }).stats = bot.stats;
    bot.externalAnim = true;
    this.anim = new Animator(bot, this.runner, lead);
    this.makers = bot.makers;
    this.mass = bot.stats.mass;
    this.massN = clamp((this.mass - 220) / 650, 0, 1);
    const r = bot.rig;
    this.radius = clamp(r.shoulderX * 0.62 + 0.12, 0.34, 0.58);
    this.energyMax = bot.stats.energyMax;
    this.energy = this.energyMax * 0.6;
    this.poiseMax = 40 + bot.stats.stability * 0.95;
    this.poise = this.poiseMax;
    const m = bot.stats.maxHP;
    // fists share their arm's HP pool (hits on the hand count against the arm)
    this.maxHp = { head: m.head * TUNE.headHpMul, chest: m.chest * TUNE.chestHpMul, core: m.core * TUNE.coreHpMul, armL: m.armL + m.fistL * 0.5, armR: m.armR + m.fistR * 0.5, fistL: 0, fistR: 0, legL: m.legL, legR: m.legR };
    this.hp = { ...this.maxHp };
    this.detached = { head: false, chest: false, core: false, armL: false, armR: false, fistL: false, fistR: false, legL: false, legR: false };
    const fd = bot.parts.fists.dims;
    this.strikeOff = fd.palmLen + fd.finger * 0.35;
    for (const hb of bot.hurtboxes) {
      this.hurt.push({ id: hb.id, part: partKeyOf(hb.slot, hb.side), ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r: hb.radius, alive: true });
    }
    this.srcR[0] = this.srcR[1] = fd.palmW * 0.72 + 0.04;
    const ld = bot.parts.legs.dims;
    this.srcR[2] = this.srcR[3] = ld.footW * 0.8 + 0.05;
    this.footW = ld.footW;
    this.srcR[4] = this.srcR[5] = 0.24;
    this.calibrateLying();
  }

  /** measure how far the body must be lifted so the lying (KO) pose rests exactly on the floor */
  private calibrateLying(): void {
    const a = this.anim;
    const cm = MOVES.lying;
    this.runner.start(cm, 1);
    a.reset(0, 0, 0);
    a.lieLift = 0;
    a.rateLimit = false;
    a.update(1 / 60);
    for (let i = 0; i < 4; i++) a.update(1 / 60);
    a.rateLimit = true;
    a.applySim();
    const minY = lowestPoint(this.bot);
    a.lieLift = -minY;
    this.runner.stop();
    a.reset(0, 0, 0);
  }

  // ---- setup ----------------------------------------------------------------------------------------

  reset(x: number, z: number, yaw: number): void {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.vlx = this.vlz = 0;
    this.kbx = this.kbz = 0;
    this.state = 'idle';
    this.runner.stop();
    this.anim.reset(x, z, yaw);
    this.lastPosX = x;
    this.lastPosZ = z;
    this.velX = this.velZ = 0;
    this.tgtX = this.postX = x;
    this.tgtZ = this.postZ = z;
    this.svx = this.svz = 0;
    this.cmd = null;
    this.refreshSources(true);
    this.updateHurt();
  }

  get opponentDist(): number {
    return hyp2(this.opp.x - this.x, this.opp.z - this.z);
  }

  // ---- queries --------------------------------------------------------------------------------------

  partFrac(k: PartKey): number {
    if (k === 'fistL') k = 'armL';
    else if (k === 'fistR') k = 'armR';
    return this.detached[k] ? 1 : 1 - this.hp[k] / this.maxHp[k];
  }

  /** remaining total HP as a fraction of the starting total (detached parts count 0) */
  hpPct(): number {
    let cur = 0;
    let max = 0;
    for (let i = 0; i < PART_KEYS.length; i++) {
      const k = PART_KEYS[i];
      max += this.maxHp[k];
      if (!this.detached[k]) cur += this.hp[k];
    }
    return max > 0 ? cur / max : 0;
  }

  armPresent(i: number): boolean {
    return !this.detached[this.anim.sideOf(i) === 'L' ? 'armL' : 'armR'];
  }
  armUsable(i: number): boolean {
    const k = this.anim.sideOf(i) === 'L' ? 'armL' : 'armR';
    return !this.detached[k] && this.hp[k] > 0;
  }
  legPresent(i: number): boolean {
    return !this.detached[this.anim.sideOf(i) === 'L' ? 'legL' : 'legR'];
  }
  legUsable(i: number): boolean {
    const k = this.anim.sideOf(i) === 'L' ? 'legL' : 'legR';
    return !this.detached[k] && this.hp[k] > 0;
  }

  /** how much of a lying body this fighter currently is (1 down / KO, fading out while it gets back up) */
  lyingAmt(): number {
    if (this.state !== 'down' && this.state !== 'ko') return 0;
    const cm = this.runner.cm;
    // the floor capsule grows as the body topples (0.1 .. 0.5 s into the fall): a standing attacker is never shoved out of a body that has not fallen yet
    const t = this.runner.t;
    const grow = clamp((t - 0.1) / 0.4, 0, 1);
    if (this.state === 'ko' || !cm || cm.segEnd.length < 6) return grow;
    const lieEnd = cm.segEnd[4];
    if (t <= lieEnd) return grow;
    return clamp(1 - (t - lieEnd) / (0.75 * (cm.total - lieEnd)), 0, 1);
  }

  /** +1 supine (head behind the root, feet in front), -1 prone */
  lieDir = 1;
  /** direction sign of the fall slide: +1 forward / -1 backward in the fighter frame (set so it always travels away from the attacker) */
  fallSign = 1;

  /** extent of the lying body along the facing axis: head end `a`, feet end `b` (metres from the root) */
  lieSegment(amt: number, out: { a: number; b: number }): void {
    const head = 1.25 * amt;
    const feet = 0.95 * amt;
    if (this.lieDir > 0) {
      out.a = -head;
      out.b = feet;
    } else {
      out.a = -feet;
      out.b = head;
    }
  }

  get oneLegged(): boolean {
    return this.detached.legL !== this.detached.legR;
  }

  get busy(): boolean {
    return this.state !== 'idle';
  }

  get attacking(): boolean {
    const cm = this.runner.cm;
    return this.state === 'move' && !!cm && (cm.def.kind === 'strike' || cm.def.kind === 'special') && this.runner.phase < 2;
  }

  get recovering(): boolean {
    const cm = this.runner.cm;
    return this.state === 'move' && !!cm && (cm.def.kind === 'strike' || cm.def.kind === 'special') && this.runner.phase === 2;
  }

  get blocking(): boolean {
    const cm = this.runner.cm;
    if (this.state !== 'move' || !cm || !cm.def.guard) return false;
    return this.runner.t >= cm.def.guard[0] && this.runner.t <= cm.def.guard[1] && this.energy > 0;
  }

  get parrying(): boolean {
    const cm = this.runner.cm;
    if (this.state !== 'move' || !cm || !cm.def.parry) return false;
    return this.runner.t >= cm.def.parry[0] && this.runner.t <= cm.def.parry[1];
  }

  get invulnerable(): boolean {
    const cm = this.runner.cm;
    if (!cm || !cm.def.iframes) return false;
    if (this.state !== 'move' && this.state !== 'down' && this.state !== 'ko' && this.state !== 'stagger') return false;
    const w = cm.def.iframes;
    return this.runner.t >= w[0] && this.runner.t <= w[1];
  }

  /** speed multiplier for attacks: stats and low-energy fatigue (DESIGN 7.4) */
  attackSpeed(): number {
    const e = this.energy / this.energyMax;
    const fatigue = e > 0.25 ? 1 : 0.78 + 0.22 * (e / 0.25);
    return clamp(this.stats.attackSpeed * fatigue, 0.6, 1.7);
  }

  /** maker whose parts dominate the build (victory pose) */
  dominantMaker(): MakerId {
    const count = new Map<MakerId, number>();
    for (const s of ['head', 'chest', 'core', 'arms', 'fists', 'legs'] as const) {
      const m = this.bot.parts[s].maker;
      count.set(m, (count.get(m) ?? 0) + 1);
    }
    let best: MakerId = this.bot.parts.chest.maker;
    let bc = 0;
    for (const [m, c] of count) if (c > bc || (c === bc && m === this.bot.parts.chest.maker)) { best = m; bc = c; }
    return best;
  }

  // ---- hurtboxes / hit sources ---------------------------------------------------------------------

  /** refresh world capsules (after the animator wrote the joints for this step) */
  updateHurt(): void {
    const hbs = this.bot.hurtboxes;
    for (let i = 0; i < hbs.length; i++) {
      const hb = hbs[i];
      const w = this.hurt[i];
      w.alive = !this.detached[w.part];
      if (!w.alive) continue;
      _v.set(hb.a[0], hb.a[1], hb.a[2]);
      hb.joint.localToWorld(_v);
      w.ax = _v.x; w.ay = _v.y; w.az = _v.z;
      _v.set(hb.b[0], hb.b[1], hb.b[2]);
      hb.joint.localToWorld(_v);
      w.bx = _v.x; w.by = _v.y; w.bz = _v.z;
    }
  }

  refreshSources(first = false): void {
    const J = this.bot.joints;
    const r = this.bot.rig;
    for (let i = 0; i < 2; i++) {
      const side = this.anim.sideOf(i);
      const p = this.srcPos[i];
      this.srcPrev[i].copy(first ? p : p);
      // fists
      const sock = this.bot.sockets[FIST_KEY[side]];
      if (sock && !this.detached[side === 'L' ? 'armL' : 'armR']) {
        sock.getWorldPosition(_v);
        this.assignSrc(i, _v, first);
      }
      // feet
      const fs = this.bot.sockets[SOLE_KEY[side]];
      if (fs && !this.detached[side === 'L' ? 'legL' : 'legR']) {
        fs.getWorldPosition(_v);
        this.assignSrc(2 + i, _v, first);
      }
      // shoulders
      const sg = this.anim.signOf(i);
      _v.set(sg * r.shoulderX, r.shoulderY, 0.12);
      J.chest.localToWorld(_v);
      this.assignSrc(4 + i, _v, first);
    }
  }

  private assignSrc(i: number, v: Vector3, first: boolean): void {
    if (first) this.srcPrev[i].copy(v);
    else this.srcPrev[i].copy(this.srcPos[i]);
    this.srcPos[i].copy(v);
  }

  /** first alive hurtbox centre for a target part, written to out; returns capsule radius or 0 when unavailable */
  targetPoint(part: PartTarget, from: Vector3, out: Vector3): number {
    const ids: string[] = [];
    switch (part) {
      case 'head': ids.push('head'); break;
      case 'chest': ids.push('chest'); break;
      case 'core': ids.push('core'); break;
      case 'arms': ids.push('forearm.L', 'forearm.R'); break;
      case 'legs': ids.push('thigh.L', 'thigh.R'); break;
    }
    let best = 0;
    let bestD = Infinity;
    for (let wi = 0; wi < this.hurt.length; wi++) {
      const w = this.hurt[wi];
      if (!w.alive || !ids.includes(w.id)) continue;
      const cx = (w.ax + w.bx) * 0.5, cy = (w.ay + w.by) * 0.5, cz = (w.az + w.bz) * 0.5;
      const d = (cx - from.x) ** 2 + (cz - from.z) ** 2;
      if (d < bestD) {
        bestD = d;
        out.set(cx, cy, cz);
        best = w.r;
      }
    }
    return best;
  }

  // ---- main step ------------------------------------------------------------------------------------

  /** logic + root integration for one sim step. Collisions and animation follow in World. */
  step(dt: number): void {
    const opp = this.opp;
    this.t += dt;
    this.lastHitAge += dt;
    this.comboAge += dt;
    if (this.comboAge > 1.7 && this.comboCount > 0) {
      this.comboCount = 0;
      this.comboDamage = 0;
    }
    // energy & poise regen
    if (this.state !== 'ko') {
      const blockingNow = this.blocking;
      this.energy = Math.min(this.energyMax, this.energy + this.stats.energyRegen * 1.6 * dt * (blockingNow ? 0.35 : 1));
      if (this.lastHitAge > TUNE.poiseDelay) this.poise = Math.min(this.poiseMax, this.poise + TUNE.poiseRegen * dt);
    }
    if (this.specialCd > 0) this.specialCd -= dt;
    // bleed (Buzzsaw)
    for (let i = this.bleeds.length - 1; i >= 0; i--) {
      const b = this.bleeds[i];
      b.t -= dt;
      if (b.t <= 0 || this.detached[b.part]) this.bleeds.splice(i, 1);
    }

    // ---- state timers
    switch (this.state) {
      case 'stun':
        this.stunT -= dt;
        if (this.stunT <= 0) this.toIdle();
        break;
      case 'zapped':
        this.zapT -= dt;
        if (this.zapT <= 0) this.toIdle();
        break;
      case 'clinch':
        this.clinchT += dt;
        break;
      default:
        break;
    }

    // ---- input -> actions
    const live = this.fightLive && !this.locked && this.state !== 'ko';
    if (live) this.processInput(dt);
    else this.cmd = null;

    // ---- move timeline
    const r = this.runner;
    let rootDz = 0;
    let rootDx = 0;
    if (r.cm && !r.done) {
      const cm = r.cm;
      if (cm.def.id === 'block') r.holdInput = this.input.block && this.energy > 0 && live;
      else if (cm.def.id === 'cover') r.holdInput = this.input.cover && this.energy > 0 && live;
      else if (this.state === 'ko') r.holdInput = true;
      else if (this.state === 'down') {
        // the referee's count: the body stays on the floor until the count lets it up (then the get-up plays)
        this.downT += dt;
        r.holdInput = this.downT < this.getUpAt;
        // heavy machines are slow to haul themselves up, light ones scramble (the fall itself plays at full speed)
        r.speed = this.downT < this.getUpAt ? 1 : 1.18 - 0.42 * this.massN;
      }
      const t0 = r.t;
      const fin = r.advance(dt, this.cueSink);
      const t1 = r.t;
      // a strike that swings through the active window without touching anything over-extends: the chest and shoulders carry on, the pelvis
      // lurches after the fist, the knees give a little (heavier strikes and heavier bots lurch more)
      const wh = cm.def.hit;
      if (wh && cm.def.kind === 'strike' && !wh.grab && !r.hitConnected && this.whiffSerial !== r.serial && t1 > cm.actEnd && cm.actEnd > cm.actStart) {
        this.whiffSerial = r.serial;
        const f = wh.force;
        const mk = 0.8 + 0.5 * this.massN;
        const rs = this.anim.react;
        rs.kick(RS.chP, (1.5 + 2.2 * f) * mk);
        rs.kick(RS.spP, (0.9 + 1.2 * f) * mk);
        rs.kick(RS.pvZ, (0.5 + 0.9 * f) * mk);
        rs.kick(RS.drop, 0.5 + 0.9 * f);
        rs.kick(RS.chY, (wh.src === 'fist0' || wh.src === 'foot0' ? 1 : -1) * 1.4 * f * mk);
      }
      rootDz = (rootAt(cm.def.root, t1, 'z') - rootAt(cm.def.root, t0, 'z')) * this.rootScale;
      if (cm.def.freeBody && cm.def.kind === 'react') rootDz *= this.fallSign;
      rootDx = rootAt(cm.def.root, t1, 'x') - rootAt(cm.def.root, t0, 'x');
      if (fin) this.onMoveDone(cm.def.kind);
    }

    // ---- locomotion intent
    this.locomote(dt, opp);

    // ---- facing
    this.face(dt, opp);

    // ---- integrate
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    // move velocity (fighter frame) -> world
    let wx = this.vlx * c + this.vlz * s;
    let wz = -this.vlx * s + this.vlz * c;
    wx += this.kbx;
    wz += this.kbz;
    // every displacement source (footwork, a move's root motion, knockback) drives a target; the body follows it through a critically damped
    // spring, so its velocity never jumps: a lunge accelerates, a stop decelerates, a heavy bot carries its momentum (collision pushes in
    // World move body and target together, see `stepSpring`)
    this.tgtX += this.x - this.postX;
    this.tgtZ += this.z - this.postZ;
    this.tgtX += wx * dt + rootDx * c + rootDz * s;
    this.tgtZ += wz * dt - rootDx * s + rootDz * c;
    // a lunge stops at the opponent's body instead of running through it (the torso push in World handles the lean on top of this)
    if (rootDz > 0.0004 && this.state === 'move' && opp.lyingAmt() < 0.3) {
      const ox = opp.x - this.tgtX;
      const oz = opp.z - this.tgtZ;
      const od = hyp2(ox, oz) || 1e-4;
      const min = this.radius + opp.radius + 0.03;
      if (od < min) {
        this.tgtX -= (ox / od) * (min - od);
        this.tgtZ -= (oz / od) * (min - od);
      }
    }
    this.stepSpring(dt);
    // a big blow sends a body back a step or two, not across the ring: knockback speed is capped (about 1.2-1.5 m of travel left)
    {
      const kv = hyp2(this.kbx, this.kbz);
      const cap = this.state === 'down' ? 2.6 : 8.5;
      if (kv > cap) {
        this.kbx *= cap / kv;
        this.kbz *= cap / kv;
      }
    }
    // on the floor the body scrapes to a stop (friction), standing it slides on its feet
    // a stumbling bot digs its feet in (a stagger is two or three steps, not a 2.5 m skate)
    const kbk = Math.exp(-dt * (3.2 + 2.2 * this.massN + (this.state === 'down' ? 5 : this.state === 'stagger' || this.state === 'stun' ? 2.4 : 0)));
    this.kbx *= kbk;
    this.kbz *= kbk;
    if (Math.abs(this.kbx) < 0.01) this.kbx = 0;
    if (Math.abs(this.kbz) < 0.01) this.kbz = 0;
  }

  /** body position target (see step) and the spring that follows it */
  private tgtX = 0;
  private tgtZ = 0;
  private svx = 0;
  private svz = 0;
  /** position at the end of the last step: anything that moved the body since (collisions, clinch, ring) moves the target too */
  private postX = 0;
  private postZ = 0;

  /** set by World while a scripted grapple places the bodies: no spring, no carried momentum */
  kinematic = false;

  private stepSpring(dt: number): void {
    if (this.kinematic) {
      this.tgtX = this.postX = this.x;
      this.tgtZ = this.postZ = this.z;
      this.svx = this.svz = 0;
      return;
    }
    // stiffer for light bots; a knocked-back or falling body follows the hit almost rigidly (the impulse itself is the event)
    const w = (this.state === 'move' || this.state === 'idle' ? 30 - 8 * this.massN : 42);
    const e = Math.exp(-w * dt);
    let y = this.x - this.tgtX;
    let j = this.svx + w * y;
    this.x = this.tgtX + (y + j * dt) * e;
    this.svx = (this.svx - w * j * dt) * e;
    y = this.z - this.tgtZ;
    j = this.svz + w * y;
    this.z = this.tgtZ + (y + j * dt) * e;
    this.svz = (this.svz - w * j * dt) * e;
    this.postX = this.x;
    this.postZ = this.z;
  }

  private toIdle(): void {
    this.state = 'idle';
    if (this.runner.cm && this.state === 'idle') this.runner.stop();
    this.anim.interrupt(0.12);
  }

  private onMoveDone(kind: string): void {
    this.runner.stop();
    if (this.state === 'down') {
      // back on its feet: the legs take the weight with a dip and a wobble before the guard settles (not a snap to attention)
      const rs = this.anim.react;
      rs.kick(RS.drop, 2.6 + 1.2 * this.massN);
      rs.kick(RS.chP, 1.6);
      rs.kick(RS.pvX, this.rng.sign() * 0.7);
      rs.kick(RS.chR, this.rng.sign() * 1.4);
      this.anim.interrupt(0.2);
    }
    if (this.state === 'move' || this.state === 'stagger' || this.state === 'down') {
      this.state = 'idle';
      this.stateT = 0;
    }
    void kind;
  }

  // ---- command handling -----------------------------------------------------------------------------

  private processInput(dt: number): void {
    const inp = this.input;
    if (inp.move) {
      this.cmd = { id: inp.move, age: 0 };
      inp.move = '';
    }
    if (this.cmd) {
      this.cmd.age += dt;
      if (this.cmd.age > TUNE.inputBuffer) this.cmd = null;
    }
    // held guards
    if (this.state === 'idle' && !this.cmd) {
      if (inp.cover && this.energy > 4 && (this.armUsable(0) || this.armUsable(1))) this.startMove('cover');
      else if (inp.block && this.energy > 4 && (this.armUsable(0) || this.armUsable(1))) this.startMove('block');
    }
    if (!this.cmd) return;
    const id = this.resolveCmd(this.cmd.id);
    if (id) {
      this.cmd = null;
      this.startMove(id);
    }
  }

  /** the move a command turns into right now (idle, a combo cancel window, a guard that may be dropped), or null when it must wait */
  resolveCmd(want: string): string | null {
    const cm = MOVES[want];
    if (!cm) return null;
    const r = this.runner;
    const kind = cm.def.kind;
    if (this.state === 'move' && r.cm && !r.done) {
      const cur = r.cm.def;
      if (cur.holdAfter !== undefined && cur.kind === 'defense') {
        /* a held guard gives way to anything */
      } else {
        const c = cur.cancel;
        if (!c || r.t < c.from || r.t > c.to) return null;
        if (kind === 'defense' || kind === 'dodge') {
          if (!('dodge' in c.chain)) return null;
        } else if (kind === 'strike' || kind === 'special') {
          const ok = want === c.heavyFwd || Object.values(c.chain).includes(want) || (c.also?.includes(want) ?? false);
          if (!ok) return null;
          if (c.onHit && !r.hitConnected) return null;
        } else return null;
      }
    } else if (this.state !== 'idle') return null;
    return this.substitute(want);
  }

  /** can a brand new action start right now? (idle, or the combo window of the current move is open) */
  get canAct(): boolean {
    if (this.state === 'idle') return true;
    if (this.state !== 'move') return false;
    const r = this.runner;
    const c = r.cm?.def.cancel;
    return !!c && !r.done && r.t >= c.from && r.t <= c.to;
  }

  /** seconds until the playing strike's hit window opens (0 when it is open / over, Infinity when not striking) */
  get timeToActive(): number {
    const r = this.runner;
    const cm = r.cm;
    if (this.state !== 'move' || !cm || r.done || !cm.def.hit) return Infinity;
    if (r.t >= cm.actStart) return 0;
    return (cm.actStart - r.t) / Math.max(0.5, r.speed);
  }

  /** the playing move's invulnerability window is open and it avoids attacker move `id` */
  evades(id: string): boolean {
    if (!this.invulnerable) return false;
    const ev = this.runner.cm?.def.evades;
    return !ev || ev.includes(id);
  }

  /** the move of the fist part's special (bots/data/specials.ts) */
  specialId(): string | null {
    return specialOfPart(this.bot.parts.fists.id)?.move ?? null;
  }

  private substitute(id: string): string | null {
    const cm = MOVES[id];
    if (!cm) return null;
    const d = cm.def;
    if (d.energy !== undefined && this.energy < d.energy) return null;
    if (d.cooldown !== undefined && d.kind === 'special' && this.specialCd > 0) return null;
    if (d.kind === 'dodge' && this.energy < TUNE.dodgeCost * 0.6) return null;
    if (d.arm !== undefined && !this.armUsable(d.arm)) {
      // the other arm throws it (mirrored version); a shoulder charge only when both arms are out
      const mir = MOVES[`${id}~`];
      if (mir && this.armUsable(1 - d.arm) && (mir.def.energy === undefined || this.energy >= mir.def.energy)) return `${id}~`;
      if (d.kind === 'strike' && !d.id.startsWith('shoulder') && !this.armUsable(1 - d.arm)) return `shoulder${d.arm}`;
      return null;
    }
    if (d.leg !== undefined) {
      if (!this.legUsable(0) || !this.legUsable(1)) return null;
    }
    return id;
  }

  /** start a move (no checks). */
  startMove(id: string, speedOverride?: number): void {
    const cm = MOVES[id];
    if (!cm) return;
    const d = cm.def;
    let speed = 1;
    if (speedOverride !== undefined) speed = speedOverride;
    else if (d.kind === 'strike' || d.kind === 'special') speed = this.attackSpeed();
    else if (d.kind === 'dodge') speed = 1 / clamp(this.stats.dodgeRecovery, 0.7, 1.2);
    else if (d.kind === 'defense') speed = clamp(this.attackSpeed(), 0.9, 1.4);
    // no two strikes are the same: a little speed and body-amplitude variation per play (heavy bots vary less, light bots are livelier)
    if (d.kind === 'strike' || d.kind === 'special') speed *= this.rng.range(0.94, 1.07);
    this.runner.start(cm, speed);
    if (d.kind === 'strike' || d.kind === 'special') this.runner.amp = this.rng.range(0.86, 1.14) * (1.04 - 0.06 * this.massN);
    this.rootScale = 1;
    if (d.lunge) {
      // the dash ends where the fist reaches the target: gap to stand at (never closer than the bodies' radii) is subtracted from the distance
      const gap = Math.max(this.radius + this.opp.radius + 0.12, 1.15);
      this.rootScale = clamp((this.opponentDist - gap) / d.lunge, 0.2, 1);
    } else if (d.kind === 'strike' && d.leg !== undefined && d.root) {
      // a kick is thrown from range: the step-in stops where the shin reaches the target, the kicker does not drift into the other bot
      let fwd = 0;
      for (const r of d.root) if ((r.z ?? 0) > 0) fwd += r.z!;
      if (fwd > 0.05) {
        const gap = Math.max(this.radius + this.opp.radius + 0.3, 1.3);
        this.rootScale = clamp((this.opponentDist - gap) / fwd, 0.25, 1);
      }
    }
    this.state = 'move';
    if (d.kind === 'dodge') this.energy = Math.max(0, this.energy - TUNE.dodgeCost * (d.id.startsWith('slip') || d.id === 'duck' ? 0.5 : 1));
    if (d.energy !== undefined) this.energy = Math.max(0, this.energy - d.energy);
    if (d.cooldown !== undefined && (d.kind === 'special' || d.id === 'parry')) this.specialCd = d.cooldown;
    if (d.kind === 'special' || d.id === 'parry') this.specialUses++;
    else if (d.kind === 'dodge') this.dodges++;
    if ((d.kind === 'strike' || d.kind === 'special') && d.hit && !d.hit.grab && !d.hit.push) this.thrown++;
    this.aimFlip = d.kind === 'strike' && !d.id.startsWith('kick') && this.rng.chance(0.6);
  }

  // ---- locomotion -----------------------------------------------------------------------------------

  private locomote(dt: number, opp: Fighter): void {
    const inp = this.input;
    let fwd = 0;
    let side = 0;
    let speedMul = 1;
    const r = this.runner;
    const moving = this.state === 'idle' || this.state === 'move';
    let pacing = false;
    let speedCap = 1;
    if (this.locked && this.walkTo) {
      const dx = this.walkTo.x - this.x;
      const dz = this.walkTo.z - this.z;
      const d = hyp2(dx, dz);
      if (d > 0.06) {
        // walk in world space: convert to the fighter frame
        const c = Math.cos(this.yaw);
        const s = Math.sin(this.yaw);
        const lx = (dx * c - dz * s) / d;
        const lz = (dx * s + dz * c) / d;
        side = lx;
        fwd = lz;
        speedCap = this.walkTo.speed * clamp(d / 0.8, 0.25, 1);
      } else this.walkTo = null;
    } else if (this.locked && this.state === 'idle' && opp.state === 'down') {
      // sent to a neutral corner for the count and arrived: pace there (a slow walk back and forth, turning to watch), never a statue
      if (!this.paceSet) {
        this.paceSet = true;
        this.paceX = this.x;
        this.paceZ = this.z;
      }
      const ph = this.t * 0.9 + this.idx * 1.7;
      let ax = this.paceX - opp.x;
      let az = this.paceZ - opp.z;
      const al = hyp2(ax, az) || 1;
      ax /= al;
      az /= al;
      const tx = this.paceX - az * Math.sin(ph) * 0.7 + ax * 0.15 * Math.sin(ph * 0.5);
      const tz = this.paceZ + ax * Math.sin(ph) * 0.7 + az * 0.15 * Math.sin(ph * 0.5);
      const dx = tx - this.x;
      const dz = tz - this.z;
      const d = hyp2(dx, dz);
      if (d > 0.1) {
        const c = Math.cos(this.yaw);
        const sn = Math.sin(this.yaw);
        side = (dx * c - dz * sn) / d;
        fwd = (dx * sn + dz * c) / d;
        speedCap = 0.4 * clamp(d / 0.5, 0.3, 1);
        pacing = true;
      }
    } else if (moving && this.fightLive && !this.locked) {
      fwd = inp.fwd;
      side = inp.side;
      // nobody stands flat-footed in range: with no footwork asked for, the bot rocks in and out and drifts on its feet (a slow
      // rhythm a few cm each way; heavy bots less), so the feet keep re-setting between exchanges
      // the other bot is down and being counted: back off to a neutral spot and pace there (shake out the arms, keep the feet moving)
      // instead of standing over the body like a statue
      if (this.state === 'idle' && opp.state === 'down') {
        let ax = this.x - opp.x;
        let az = this.z - opp.z;
        let al = hyp2(ax, az) || 1;
        ax /= al;
        az /= al;
        // a body down by the ropes: the neutral spot is out toward the middle of the ring, not pinned against the wall behind me
        const or = hyp2(opp.x, opp.z);
        if (or > 1.2) {
          const w = clamp((or - 1.2) / 1.5, 0, 0.75);
          ax = ax * (1 - w) - (opp.x / or) * w;
          az = az * (1 - w) - (opp.z / or) * w;
          al = hyp2(ax, az) || 1;
          ax /= al;
          az /= al;
        }
        const pace = Math.sin(this.t * 1.25 + this.idx * 1.7) * 1.3;
        // shake out the arms and roll the shoulders now and then while pacing
        if (Math.floor(this.t / 0.9) !== Math.floor((this.t - 1 / 60) / 0.9)) {
          const rs = this.anim.react;
          const sg = Math.sin(this.t * 7.3) > 0 ? 1 : -1;
          rs.kick(RS.a0Y, -1.6);
          rs.kick(RS.a1Y, -1.4);
          rs.kick(RS.chY, 1.6 * sg);
          rs.kick(RS.hdP, 1.2);
        }
        let tx = opp.x + ax * 2.5 - az * pace;
        let tz = opp.z + az * 2.5 + ax * pace;
        const tr = hyp2(tx, tz);
        if (tr > 3.1) {
          tx *= 3.1 / tr;
          tz *= 3.1 / tr;
        }
        const dx = tx - this.x;
        const dz = tz - this.z;
        const d = hyp2(dx, dz);
        if (d > 0.15) {
          const c = Math.cos(this.yaw);
          const sn = Math.sin(this.yaw);
          const k = 0.75 * clamp(d / 0.8, 0.3, 1);
          side = ((dx * c - dz * sn) / d) * k;
          fwd = ((dx * sn + dz * c) / d) * k;
        }
      } else if (this.state === 'idle' && hyp2(fwd, side) < 0.12) {
        const w = 1 - 0.45 * this.massN;
        const ph = this.idx * 2.1;
        fwd += 0.28 * w * Math.sin(this.t * 3.7 + ph) + 0.12 * w * Math.sin(this.t * 1.3 + ph * 1.7);
        side += 0.22 * w * Math.sin(this.t * 2.1 + ph * 0.6);
        // shuffle: every 0.45-0.8 s a quick step-and-drag (in, out or to the side) that actually moves the feet, as a boxer resets range
        this.shufT -= 1 / 60;
        if (this.shufT <= 0) {
          this.shufT = 0.45 + 0.35 * this.rng.next();
          const r = this.rng.next();
          this.shufF = r < 0.35 ? 0.85 : r < 0.6 ? -0.8 : 0;
          this.shufS = r >= 0.6 ? (this.rng.chance(0.5) ? 0.85 : -0.85) : 0.25 * this.rng.sign();
          this.shufOn = 0.17;
        }
        if (this.shufOn > 0) {
          this.shufOn -= 1 / 60;
          fwd += this.shufF * w;
          side += this.shufS * w;
        }
      }
    }
    if (this.state === 'move' && r.cm) speedMul = r.cm.def.moveMul ?? (r.cm.def.kind === 'strike' || r.cm.def.kind === 'special' ? 0.12 : r.cm.def.kind === 'taunt' || r.cm.def.kind === 'victory' ? 0 : 0.1);
    else if (this.state !== 'idle') speedMul = 0;
    if (this.state === 'idle' && this.locked && !this.walkTo && !pacing) speedMul = 0;
    if (opp.state !== 'down') this.paceSet = false;
    // damage state affects mobility
    let maxSpeed = this.stats.speed * speedMul * speedCap;
    if (this.oneLegged) maxSpeed *= 0.52;
    const lcrip = (this.legUsable(0) ? 0 : 1) + (this.legUsable(1) ? 0 : 1);
    if (lcrip > 0 && !this.oneLegged) maxSpeed *= 1 - 0.34 * lcrip;
    if (this.opponentDist < this.radius + opp.radius + 0.05 && fwd > 0) fwd *= 0.2;
    const len = hyp2(fwd, side);
    if (len > 1) {
      fwd /= len;
      side /= len;
    }
    const tvx = side * maxSpeed * 0.82;
    const tvz = fwd * maxSpeed * (fwd > 0 ? 1 : 0.78);
    // heavy bots accelerate and brake slowly
    const acc = (11 + 14 * (1 - this.massN)) * (hyp2(tvx, tvz) < hyp2(this.vlx, this.vlz) ? 1.5 : 1);
    const dvx = tvx - this.vlx;
    const dvz = tvz - this.vlz;
    const dl = hyp2(dvx, dvz);
    const mx = acc * dt;
    if (dl <= mx) {
      this.vlx = tvx;
      this.vlz = tvz;
    } else {
      this.vlx += (dvx / dl) * mx;
      this.vlz += (dvz / dl) * mx;
    }
  }

  private face(dt: number, opp: Fighter): void {
    let turnMul = 1;
    const cm = this.runner.cm;
    if (this.state === 'move' && cm) {
      turnMul = cm.def.noTurn ? 0 : cm.def.turnMul ?? (cm.def.kind === 'strike' || cm.def.kind === 'special' ? (this.runner.phase === 1 ? 0.25 : 0.55) : 1);
    } else if (this.state === 'down' || this.state === 'ko' || this.state === 'zapped') turnMul = 0;
    else if (this.state === 'stagger') turnMul = 0.3;
    else if (this.state === 'stun') turnMul = 0.5;
    const want = Number.isFinite(this.faceYaw) ? this.faceYaw : Math.atan2(opp.x - this.x, opp.z - this.z);
    const rate = ((this.stats.turnSpeed * Math.PI) / 180) * 0.85 * turnMul;
    const d = angleDiff(this.yaw, want);
    this.yaw += clamp(d, -rate * dt, rate * dt);
    if (Math.abs(this.yaw) > Math.PI * 2) this.yaw = angleDiff(0, this.yaw);
  }

  // ---- reactions (called by World) ----------------------------------------------------------------

  /** note a landed/received hit for combo and poise regen timers */
  noteHit(): void {
    this.lastHitAge = 0;
  }

  enterStun(t: number, id = 'flinch'): void {
    if (this.state === 'ko' || this.state === 'down' || this.state === 'zapped') return;
    if (this.state === 'stagger') return;
    this.stunT = Math.max(this.stunT * (this.state === 'stun' ? 0.7 : 0), t);
    this.state = 'stun';
    this.rootScale = 1;
    this.runner.start(MOVES[id] ?? MOVES.flinch, 1);
  }

  enterStagger(): void {
    if (this.state === 'ko' || this.state === 'down') return;
    this.state = 'stagger';
    this.rootScale = 1;
    this.runner.start(MOVES.stagger, 1);
  }

  /** +1 when the attacker is in front of this fighter (falls backwards, slides back), -1 when behind */
  private attackerSide(): number {
    const o = this.opp;
    return (o.x - this.x) * Math.sin(this.yaw) + (o.z - this.z) * Math.cos(this.yaw) >= 0 ? 1 : -1;
  }

  enterDown(front: boolean): void {
    if (this.state === 'ko') return;
    // falls always slide away from the opponent: a face-down fall faces away from it, a back fall faces it
    const s = this.attackerSide();
    if (front && s > 0) front = false;
    else if (!front && s < 0) front = true;
    this.lieDir = front ? -1 : 1;
    this.fallSign = front ? 1 : s > 0 ? 1 : -1;
    this.state = 'down';
    // a falling body does not skate: what the blow left in the knockback goes into the stumble of the fall (the move's own root drive),
    // only a short scrape is left over
    const kv = hyp2(this.kbx, this.kbz);
    if (kv > 2.6) {
      this.kbx *= 2.6 / kv;
      this.kbz *= 2.6 / kv;
    }
    this.runner.start(front ? MOVES.knockFront : MOVES.knockBack, 1);
    this.poise = this.poiseMax * 0.6;
    this.downT = 0;
    this.downLifeT = 0.12;
    this.triedRise = false;
    this.stirT = 9;
    this.getUpAt = 3;
    this.knockdowns++;
    this.clinchWith = null;
  }

  enterKO(_front: boolean): void {
    const wasDown = this.state === 'down' && this.lieDir > 0 && this.runner.cm && !this.runner.done && this.runner.t >= this.runner.cm.segEnd[2] - 0.02;
    this.state = 'ko';
    this.clinchWith = null;
    this.cmd = null;
    if (wasDown) {
      // counted out: the body is already on its back, it simply stays there (the fall poses of knockBack and koBack are identical)
      this.runner.holdInput = true;
      return;
    }
    this.lieDir = 1;
    this.fallSign = this.attackerSide() > 0 ? 1 : -1;
    // a knocked-out bot always ends up on its back: the stretcher stage lays it out supine
    this.runner.start(MOVES.koBack, 1);
    this.runner.holdInput = true;
  }

  /** lock up with `p` (clinch): both bots hold each other until the World breaks it */
  enterClinch(p: Fighter, headSide = 1, grip = 0): void {
    this.state = 'clinch';
    this.clinchWith = p;
    this.clinchT = 0;
    this.clinches++;
    this.cmd = null;
    this.rootScale = 1;
    this.clinchSide = headSide;
    this.clinchGrip = grip;
    this.gripAt = 0.6 + 0.5 * this.rng.next();
    // the pose variant tilts the head toward the lead ('') or the rear ('R') side: pick the one that lands on the shared own-side
    const leadIsLeft = this.lead === 'L';
    const v = (headSide > 0) === leadIsLeft ? '' : 'R';
    this.runner.start(MOVES[(this.idx === 0 ? 'clinchHold' : 'clinchHoldB') + v], 1);
  }

  private downLifeT = 0.4;
  private triedRise = false;
  private shufT = 0.5;
  private shufOn = 0;
  private shufF = 0;
  private shufS = 0;
  private paceSet = false;
  private paceX = 0;
  private paceZ = 0;
  private stirKind = 0;
  private stirSg = 1;
  private stirAmp = 0;
  private stirDur = 0;
  private stirT = 9;

  /** sole width (m), for foot placement around the other bot */
  footW = 0.15;

  /** visible radius of the chest plate (hurt capsule without the hit-test margin) */
  chestR(): number {
    for (let i = 0; i < this.hurt.length; i++) if (this.hurt[i].part === 'chest') return this.hurt[i].r * VIS_R;
    return this.radius * 0.6;
  }

  /** tie-up: +1 heads to the own left, -1 to the right (both bots share it); grip 0 collar tie + underhook, 1 plum (both hands behind the neck), 2 body lock */
  clinchSide = 1;
  clinchGrip = 0;
  gripAt = 0;

  /** callback set by the World: aim the hands for a running grapple (true = handled) */
  grappleAim: ((f: Fighter) => boolean) | null = null;

  /** start one half of a paired grapple (grapple.ts): the move plays in lock-step with the partner's, the world places the bodies */
  enterGrapple(p: Fighter, moveId: string): void {
    if (this.state !== 'clinch') this.clinches++;
    this.state = 'clinch';
    this.clinchWith = p;
    this.clinchT = 0;
    this.cmd = null;
    this.rootScale = 1;
    this.vlx = 0;
    this.vlz = 0;
    this.runner.start(MOVES[moveId] ?? MOVES.clinchHold, 1);
  }

  /**
   * A throw ended: the body is already lying in the last pose of its grapple move. Carry on as an ordinary knock-down from the landed
   * segment of the fall, so the referee's count, the get-up and the KO hold all work as usual.
   */
  finishThrow(): void {
    this.state = 'down';
    this.clinchWith = null;
    this.lieDir = 1;
    this.fallSign = 1;
    const cm = MOVES.knockBack;
    this.runner.start(cm, 1);
    this.runner.t = cm.segEnd[3] - 0.02;
    this.runner.prevT = this.runner.t;
    this.poise = this.poiseMax * 0.6;
    this.downT = 0;
    this.downLifeT = 0.12;
    this.triedRise = false;
    this.stirT = 9;
    this.getUpAt = 3;
    this.knockdowns++;
    this.cmd = null;
  }

  leaveClinch(): void {
    if (this.state !== 'clinch') return;
    this.clinchWith = null;
    this.state = 'idle';
    this.runner.stop();
    this.anim.interrupt(0.15);
  }

  enterZap(t: number): void {
    if (this.state === 'ko' || this.state === 'down') return;
    this.state = 'zapped';
    this.zapT = t;
    this.runner.start(MOVES.flinch, 0.35);
  }

  get lastHit(): { dx: number; dz: number } {
    return { dx: this.hitDx, dz: this.hitDz };
  }
  setLastHit(dx: number, dz: number): void {
    this.hitDx = dx;
    this.hitDz = dz;
  }

  // ---- contact -------------------------------------------------------------------------------------

  /** hurt indices [forearm, hand] per arm index (0 lead, 1 rear), resolved on first use */
  private armHurt: number[][] | null = null;
  /** diagnostics: summed hand correction this step (m) */
  contactPush = 0;

  private readonly cNeed = [new Vector3(), new Vector3()];
  /** applied (smoothed) hand correction per arm, world space */
  private readonly cOff = [new Vector3(), new Vector3()];

  /** world-space push that takes arm `i` (hand + forearm) out of the opponent's capsules; false when there is no overlap */
  private contactNeed(i: number, armShare: number, out: Vector3): boolean {
    const opp = this.opp;
    const cm = this.runner.cm;
    const clinch = this.state === 'clinch' || (this.state === 'move' && !!cm && !!(cm.def.hit?.grab || cm.def.hit?.push));
    let px = 0, py = 0, pz = 0;
    for (let c = 0; c < 2; c++) {
      const hi = this.armHurt![i][c];
      if (hi < 0) continue;
      const h = this.hurt[hi];
      if (!h.alive) continue;
      for (let j = 0; j < opp.hurt.length; j++) {
        const o = opp.hurt[j];
        if (!o.alive) continue;
        const oArm = o.part === 'armL' || o.part === 'armR' || o.part === 'fistL' || o.part === 'fistR';
        // locked in a clinch the arms tangle by design; the hands still rest on the partner's plating, never inside it
        if (clinch && oArm) continue;
        const reach = h.r * VIS_R + visR(o.part, o.r);
        const dsq = segSegDistSq(h.ax, h.ay, h.az, h.bx, h.by, h.bz, o.ax, o.ay, o.az, o.bx, o.by, o.bz, _cseg);
        if (dsq >= reach * reach) continue;
        const d = Math.sqrt(dsq);
        const s = _cseg.s, t = _cseg.t;
        let nx = h.ax + (h.bx - h.ax) * s - (o.ax + (o.bx - o.ax) * t);
        let ny = h.ay + (h.by - h.ay) * s - (o.ay + (o.by - o.ay) * t);
        let nz = h.az + (h.bz - h.az) * s - (o.az + (o.bz - o.az) * t);
        if (d > 1e-4) { nx /= d; ny /= d; nz /= d; } else { nx = this.x - opp.x; ny = 0; nz = this.z - opp.z; const l = hyp2(nx, nz) || 1; nx /= l; nz /= l; }
        // the hand moves its own capsule fully; the forearm only near the wrist; arm-on-arm is shared with the other bot
        const w = (c === 1 ? 1 : 0.25 + 0.75 * s) * (oArm ? armShare : 1);
        const pen = (reach - d) * w;
        px += nx * pen; py += ny * pen; pz += nz * pen;
      }
    }
    if (hyp3(px, py, pz) < 0.004) return false;
    out.set(px, py, pz);
    return true;
  }

  /**
   * Real contact (after both bodies are posed and hits were tested): a fist or forearm that would sink into the other bot's head, body or
   * arms is pushed back to the surface and the arm is re-solved, so a guard stops a punch on the gloves, a landed punch stops on the plate
   * and two guards rest against each other instead of passing through. Arm-on-arm contact is split between the two bots.
   */
  contactPass(armShare = 0.5): void {
    this.contactPush = 0;
    const opp = this.opp;
    if (this.state === 'ko' || this.lyingAmt() > 0.05 || opp.lyingAmt() > 0.3) {
      this.cOff[0].set(0, 0, 0);
      this.cOff[1].set(0, 0, 0);
      return;
    }
    if (!this.armHurt) {
      this.armHurt = [0, 1].map((i) => {
        const sd = this.anim.sideOf(i);
        return [this.hurt.findIndex((h) => h.id === `forearm.${sd}`), this.hurt.findIndex((h) => h.id === `hand.${sd}`)];
      });
    }
    const chest = this.bot.joints.chest;
    const need = this.cNeed;
    need[0].set(0, 0, 0);
    need[1].set(0, 0, 0);
    // two passes measure the full correction (the first push can slide a forearm onto something else)
    for (let it = 0; it < 2; it++) {
      let moved = false;
      for (let i = 0; i < 2; i++) {
        // a hand gripping the partner in a grapple is pinned to its hold: the choreography owns it
        if (!this.armPresent(i) || this.anim.limp[i] || this.anim.holdHand[i]) continue;
        if (!this.contactNeed(i, armShare, _cp)) continue;
        need[i].add(_cp);
        chest.getWorldQuaternion(_cq).invert();
        this.anim.contactArm(i, _cp.copy(need[i]).applyQuaternion(_cq));
        moved = true;
      }
      if (!moved) break;
      this.updateHurt();
    }
    // the applied correction is a servo, not a teleport: it engages fast (a guard stops a fist within a frame or two) and lets go smoothly
    const dt = 1 / 60;
    for (let i = 0; i < 2; i++) {
      const off = this.cOff[i];
      if (this.anim.holdHand[i]) {
        off.set(0, 0, 0);
        continue;
      }
      const n = need[i];
      const nl = n.length();
      if (nl > 0.3) n.multiplyScalar(0.3 / nl);
      const ol = off.length();
      if (nl >= ol) {
        _cp.subVectors(n, off);
        const l = _cp.length();
        const mx = 0.075;
        off.addScaledVector(_cp, l > mx ? mx / l : 1);
      } else off.lerp(n, 1 - Math.exp(-14 * dt));
      if (off.lengthSq() < 1e-6 && nl === 0) { off.set(0, 0, 0); if (ol === 0) continue; }
      chest.getWorldQuaternion(_cq).invert();
      this.anim.contactArm(i, _cp.copy(off).applyQuaternion(_cq));
      this.contactPush += off.length();
    }
    this.updateHurt();
    if (this.contactPush > 0) this.refreshSources();
  }

  // ---- animation ------------------------------------------------------------------------------------

  /** push the (collision-resolved) root into the animator, aim IK, solve, and refresh hit data */
  animate(dt: number): void {
    const a = this.anim;
    const opp = this.opp;
    // root velocity for foot planting: actual displacement, lightly smoothed
    if (dt > 0) {
      const vx = (this.x - this.lastPosX) / dt;
      const vz = (this.z - this.lastPosZ) / dt;
      this.velX = damp(this.velX, vx, 40, dt);
      this.velZ = damp(this.velZ, vz, 40, dt);
    }
    this.lastPosX = this.x;
    this.lastPosZ = this.z;
    a.root.x = this.x;
    a.root.z = this.z;
    a.root.yaw = this.yaw;
    a.root.vx = this.velX;
    a.root.vz = this.velZ;
    // idle life: calmer when disabled
    a.idle = this.state === 'ko' ? 0 : 1;
    a.bounce = this.state === 'idle' ? 1 : 0.4;
    // fatigue and damage show in the posture and the breathing (smoothed: energy and hp change in steps)
    const tiredT = clamp(1 - this.energy / (this.energyMax * 0.55), 0, 1);
    const hurtT = clamp((1 - this.hpPct()) * 1.5 - 0.1, 0, 1);
    a.tired = damp(a.tired, tiredT, 1.5, dt);
    a.hurtK = damp(a.hurtK, hurtT, 1.5, dt);
    a.deadLeg[0] = this.legPresent(0) && !this.legUsable(0);
    a.deadLeg[1] = this.legPresent(1) && !this.legUsable(1);
    a.limp[0] = this.hp[this.anim.sideOf(0) === 'L' ? 'armL' : 'armR'] <= 0 && !this.detached[this.anim.sideOf(0) === 'L' ? 'armL' : 'armR'];
    a.limp[1] = this.hp[this.anim.sideOf(1) === 'L' ? 'armL' : 'armR'] <= 0 && !this.detached[this.anim.sideOf(1) === 'L' ? 'armL' : 'armR'];
    // damage jitter (servo trouble)
    let worst = 0;
    for (let i = 0; i < PART_KEYS.length; i++) if (!this.detached[PART_KEYS[i]]) worst = Math.max(worst, this.partFrac(PART_KEYS[i]));
    a.jitter = Math.max(this.state === 'zapped' ? 1 : 0, worst > 0.65 ? (worst - 0.65) / 0.35 : 0, this.reactorT >= 0 ? 1 : 0);
    // look at the opponent's head (or where it was)
    let headHb: (typeof opp.hurt)[number] | undefined;
    for (let i = 0; i < opp.hurt.length; i++) if (opp.hurt[i].id === 'head') headHb = opp.hurt[i];
    if (headHb && headHb.alive) a.look.set((headHb.ax + headHb.bx) * 0.5, (headHb.ay + headHb.by) * 0.5, (headHb.az + headHb.bz) * 0.5);
    else a.look.set(opp.x, opp.bot.height * 0.78, opp.z);
    // footwork knows where the other bot stands: square up in a clinch, never plant a foot on the other bot's feet
    const lo = a.loco;
    lo.fidget = this.state === 'idle' && !this.locked;
    lo.clinchK = damp(lo.clinchK, this.state === 'clinch' && !this.kinematic ? 1 : 0, 6, dt);
    lo.avoidN = 0;
    if (opp.lyingAmt() < 0.3) {
      const of = opp.anim.loco.feet;
      for (let i = 0; i < 2; i++) {
        if (!of[i].present) continue;
        lo.avoid[lo.avoidN * 2] = of[i].x;
        lo.avoid[lo.avoidN * 2 + 1] = of[i].z;
        lo.avoidN++;
      }
      lo.avoidR = (this.footW + opp.footW) * 0.75 + 0.06;
    } else {
      // a body on the floor: never plant a foot on it (head, chest, hips and both legs are keep-out discs)
      for (const h of opp.hurt) {
        // (the flung arms too: a thrower used to plant a foot on the victim's outstretched forearm)
        if (!h.alive || lo.avoidN >= 10) continue;
        lo.avoid[lo.avoidN * 2] = (h.ax + h.bx) * 0.5;
        lo.avoid[lo.avoidN * 2 + 1] = (h.az + h.bz) * 0.5;
        lo.avoidN++;
      }
      lo.avoidR = 0.42 + this.footW * 0.5;
    }
    // on the floor during the count the body is alive: heavy breathing, a leg that slides and draws up, an arm that paws at the canvas,
    // the head lifting to look for the referee, more often as the count runs (a bot that will be counted out stirs less)
    const dcm = this.runner.cm;
    // alive from the moment the body has settled (after the rebound), not only once the lie segment has run out
    const lyingStill = this.runner.holding || (!!dcm && dcm.segEnd.length > 4 && this.runner.t > dcm.segEnd[3] && this.runner.t < dcm.segEnd[4]);
    if (this.state === 'down' && lyingStill && dt > 0) {
      const rs = a.react;
      this.downLifeT -= dt;
      // heavy breathing: the chest plate heaves and the hips shift with it (big enough to read from the broadcast camera)
      const br = Math.sin(this.t * (4.2 + 1.5 * this.massN));
      rs.kick(RS.chP, br * 1.0 * dt * 60 * 0.08);
      rs.kick(RS.spP, br * 0.6 * dt * 60 * 0.08);
      rs.kick(RS.chR, Math.sin(this.t * 1.7 + this.idx) * 0.5 * dt * 60 * 0.08);
      if (this.downLifeT <= 0) {
        const will = clamp(this.getUpAt < 9 ? 1 - this.downT / Math.max(0.5, this.getUpAt) * 0.3 : 0.35, 0.2, 1);
        this.downLifeT = (0.1 + this.rng.next() * 0.3) / will;
        const r = this.rng.next();
        const sg = this.rng.sign();
        // a slow stir (0.6-1.1 s, eased in and out) held against the springs, not a twitch: the head lifts to look, the chest curls up,
        // an arm reaches across, the body rolls half onto a shoulder
        this.stirKind = r < 0.35 ? 0 : r < 0.6 ? 1 : r < 0.85 ? 2 : 3;
        this.stirSg = sg;
        this.stirAmp = will * 1.7;
        this.stirDur = 0.6 + this.rng.next() * 0.5;
        // once in the count: a real try to rise (head and chest come well up, the arms brace) that sinks back
        if (!this.triedRise && this.downT > 1.1) {
          this.triedRise = true;
          this.stirKind = 0;
          this.stirAmp = 1.9 * will + 0.4;
          this.stirDur = 1.0;
        }
        this.stirT = 0;
        this.downLifeT += this.stirDur;
      }
      if (this.stirT < this.stirDur) {
        this.stirT += dt;
        const e = Math.sin(Math.PI * clamp(this.stirT / this.stirDur, 0, 1));
        const k = e * e * this.stirAmp * dt;
        const sg = this.stirSg;
        // dv = K * x * dt holds a spring of stiffness K displaced by x (K: head 130, chest 78, arm 150, pelvis 120)
        switch (this.stirKind) {
          case 0: rs.kick(RS.hdP, -130 * 0.7 * k); rs.kick(RS.chP, -78 * 0.5 * k); rs.kick(RS.spP, -62 * 0.35 * k); break;
          case 1: rs.kick(sg > 0 ? RS.a0Y : RS.a1Y, 150 * 0.6 * k); rs.kick(sg > 0 ? RS.a0Z : RS.a1Z, 150 * 0.3 * k); rs.kick(RS.hdY, 130 * sg * 0.25 * k); break;
          case 2: rs.kick(RS.chR, 78 * sg * 0.45 * k); rs.kick(RS.pvX, 120 * sg * 0.16 * k); rs.kick(RS.hdR, -130 * sg * 0.2 * k); break;
          default: rs.kick(RS.hdY, 130 * sg * 0.6 * k); rs.kick(RS.hdP, -130 * 0.3 * k); break;
        }
      }
    }
    this.lastDt = dt;
    this.updateAim();
    a.update(dt);
    a.applySim();
    this.refreshSources();
    this.updateHurt();
  }

  private updateAim(): void {
    const a = this.anim;
    a.aimValid[0] = a.aimValid[1] = false;
    a.kickValid[0] = a.kickValid[1] = false;
    a.aimHold[0] = a.aimHold[1] = false;
    a.kickHold[0] = a.kickHold[1] = false;
    if (this.state === 'clinch' && this.clinchWith) {
      if (this.grappleAim && this.grappleAim(this)) return;
      this.clinchAim(this.clinchWith);
      return;
    }
    const r = this.runner;
    const cm = r.cm;
    if (!cm || r.done || !cm.def.hit || this.state !== 'move') return;
    const h = cm.def.hit;
    if ((h.grab || cm.id === 'shove') && !r.hitConnected && r.t <= cm.actEnd + 0.01) {
      // two-handed moves: both hands go for the partner (the grab for neck and shoulder, the shove for the chest plate)
      this.twoHandAim(this.opp, cm.id === 'shove' ? 'chest' : 'collar');
      return;
    }
    const idx = SRC[h.src];
    if (idx >= 4) return;
    const limbIsFoot = idx >= 2;
    const lim = limbIsFoot ? idx - 2 : idx;
    // after contact (or once the active window is over) the limb stops chasing the recoiling victim: it keeps the last aim point
    // and the pose's own aim channel fades it out smoothly through the recovery (no sudden hand of the IK target)
    if ((r.hitConnected && !h.multi) || r.t > cm.actEnd + 0.01 || this.opp.evades(cm.id)) {
      // (a defender who is slipping / ducking / sidestepping the strike makes it whiff: the limb stops chasing the head)
      if (this.aimSerial[idx] === r.serial) {
        if (limbIsFoot) {
          a.kickValid[lim] = true;
          a.kickHold[lim] = true;
        } else {
          a.aimValid[lim] = true;
          a.aimHold[lim] = true;
        }
      }
      return;
    }
    const aim = h.aim;
    const J = this.bot.joints;
    const rig = this.bot.rig;
    const sg = this.anim.signOf(lim);
    if (limbIsFoot) _v2.set(sg * rig.hipX, -rig.hipDrop, 0).applyMatrix4(J.pelvis.matrixWorld);
    else _v2.set(sg * rig.shoulderX, rig.shoulderY, 0).applyMatrix4(J.chest.matrixWorld);
    // target choice: the AI's preferred weak part, else head/body mix (a move aims at the first listed part, or reversed)
    let radius = 0;
    if (this.aimPref && (aim.includes(this.aimPref) || (this.aimPref === 'arms' && h.height === 'high' && !limbIsFoot) || (this.aimPref === 'core' && aim.includes('chest') && !limbIsFoot))) radius = this.opp.targetPoint(this.aimPref, _v2, _v);
    if (radius <= 0) {
      if (this.aimFlip && aim.length > 1) for (let i = aim.length - 1; i >= 0 && radius <= 0; i--) radius = this.opp.targetPoint(aim[i], _v2, _v);
      else for (let i = 0; i < aim.length && radius <= 0; i++) radius = this.opp.targetPoint(aim[i], _v2, _v);
    }
    if (radius <= 0) return;
    // reach check
    const dx = _v.x - _v2.x, dy = _v.y - _v2.y, dz = _v.z - _v2.z;
    const dist = hyp3(dx, dy, dz);
    const reach = limbIsFoot ? (this.anim.L + 0.5) * 1.3 : (this.anim.A + this.strikeOff) * 1.5;
    if (dist > reach) return;
    // direction must be roughly forward
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const hd = hyp2(dx, dz) || 1;
    if ((dx * fx + dz * fz) / hd < 0.25) return;
    // the fist / foot stops just inside the target's surface (a few cm of sink so the hit reads as contact) instead of burying itself in the capsule
    const back = (limbIsFoot ? radius * 0.72 + 0.12 : radius * 0.82 + this.strikeOff) / (dist || 1);
    const tgt = limbIsFoot ? a.kickAim[lim] : a.aim[lim];
    tgt.set(_v.x - dx * back, _v.y - dy * back, _v.z - dz * back);
    if (limbIsFoot) a.kickValid[lim] = true;
    else a.aimValid[lim] = true;
    this.aimSerial[idx] = r.serial;
  }

  /**
   * Both hands aimed at the partner's upper body (clinch hold / grab / shove). 'collar': each hand goes to the partner's nearer neck side or
   * shoulder top (a collar tie, elbows flared); 'chest': flat hands on the chest plate.
   */
  private twoHandAim(p: Fighter, mode: 'collar' | 'chest'): void {
    const a = this.anim;
    const pr = p.bot.rig;
    const PJ = p.bot.joints;
    const J = this.bot.joints;
    const Ap = p.anim.A;
    // the partner's two target points (chest space -> world), side s = -1 / +1
    const pts = this.clinchPts;
    for (let k = 0; k < 2; k++) {
      const sx = k === 0 ? -1 : 1;
      if (mode === 'collar') {
        // [0],[1]: neck side (lead hand); [2],[3]: shoulder top (rear hand)
        pts[k].set(sx * pr.shoulderX * 0.34, pr.neckY - 0.06 * Ap, 0.02 * Ap).applyMatrix4(PJ.chest.matrixWorld);
        pts[2 + k].set(sx * pr.shoulderX * 0.92, pr.shoulderY + 0.1 * Ap, 0.02 * Ap).applyMatrix4(PJ.chest.matrixWorld);
      } else {
        pts[k].set(sx * pr.shoulderX * 0.5, pr.shoulderY - 0.12 * Ap, 0.3 * Ap).applyMatrix4(PJ.chest.matrixWorld);
        pts[2 + k].copy(pts[k]);
      }
    }
    // which partner side is nearer to my hand 0 (world distance from my own shoulder)
    _v2.set(this.anim.signOf(0) * this.bot.rig.shoulderX, this.bot.rig.shoulderY, 0).applyMatrix4(J.chest.matrixWorld);
    const near0 = pts[0].distanceToSquared(_v2) <= pts[1].distanceToSquared(_v2) ? 0 : 1;
    a.aim[0].copy(pts[near0]);
    a.aim[1].copy(pts[2 + (1 - near0)]);
    a.aimValid[0] = a.aimValid[1] = true;
  }
  /** tie-up hands: anchors on the partner's back (collar tie behind the neck, underhook behind the shoulder blade, body lock round the waist) */
  private clinchAim(p: Fighter): void {
    const a = this.anim;
    const pr = p.bot.rig;
    const PM = p.bot.joints.chest.matrixWorld;
    const Ap = p.anim.A;
    const J = this.bot.joints;
    const pts = this.clinchPts;
    const headKey = this.clinchSide > 0 ? 'L' : 'R';
    for (let i = 0; i < 2; i++) {
      if (!this.armPresent(i)) continue;
      const kind = this.clinchGrip === 1 ? 0 : this.clinchGrip === 2 ? 2 : a.sideOf(i) === headKey ? 1 : 0;
      // hand fighting: each hand works its grip on its own rhythm (slides up and down, digs in and eases), so the tie-up never freezes
      const ph = this.t * (5.2 + 0.9 * i) + i * 2.1 + this.idx * 1.3;
      const wy = 0.07 * Ap * Math.sin(ph);
      const wz = 0.05 * Ap * Math.sin(ph * 0.7 + 1.1);
      for (let k = 0; k < 2; k++) {
        const sx = k === 0 ? -1 : 1;
        // anchors sit on the partner's surface (back of the neck, the armpit, the flank of the waist), not deep behind its back, so a
        // forearm wraps the body instead of passing through it
        if (kind === 0) pts[k].set(sx * pr.shoulderX * 0.3, pr.neckY - 0.03 * Ap + wy * 0.5, -0.08 * Ap + wz);
        else if (kind === 1) pts[k].set(sx * pr.shoulderX * 1.1, pr.shoulderY - 0.26 * Ap + wy, -0.02 * Ap + wz);
        else pts[k].set(sx * pr.shoulderX * 0.85, pr.shoulderY - 0.6 * Ap + wy, 0.0 * Ap + wz);
        pts[k].applyMatrix4(PM);
      }
      _v2.set(a.signOf(i) * this.bot.rig.shoulderX, this.bot.rig.shoulderY, 0).applyMatrix4(J.chest.matrixWorld);
      a.aim[i].copy(pts[0].distanceToSquared(_v2) <= pts[1].distanceToSquared(_v2) ? pts[0] : pts[1]);
      // over-under: where this arm sinks into one of the partner's arms, the first bot's hand rides up over it and the second's digs
      // under it (eased, so the arms slide past each other instead of passing through)
      const myArm = a.sideOf(i) === 'L' ? 'armL' : 'armR';
      let pen = 0;
      for (const h of this.hurt) {
        if (!h.alive || h.part !== myArm) continue;
        for (const o of p.hurt) {
          if (!o.alive || (o.part !== 'armL' && o.part !== 'armR')) continue;
          const reach = visR(h.part, h.r) + visR(o.part, o.r);
          const dsq = segSegDistSq(h.ax, h.ay, h.az, h.bx, h.by, h.bz, o.ax, o.ay, o.az, o.bx, o.by, o.bz, _cseg);
          if (dsq < reach * reach) pen = Math.max(pen, reach - Math.sqrt(dsq));
        }
      }
      const want = Math.min(0.32, pen * 3 + (pen > 0.01 ? 0.06 : 0));
      this.clinchLift[i] = want > this.clinchLift[i] ? damp(this.clinchLift[i], want, 10, this.lastDt) : damp(this.clinchLift[i], want, 1.5, this.lastDt);
      a.aim[i].y += (this.idx === 0 ? 1 : -1) * this.clinchLift[i];
      a.aimValid[i] = true;
    }
  }

  private readonly clinchPts = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  private readonly clinchLift = [0, 0];
  private lastDt = 1 / 60;

  /** runner serial of the move whose aim point each hit source last set */
  private readonly aimSerial = [-1, -1, -1, -1, -1, -1];

  /** index into srcPos for a hit source */
  srcIndex(s: HitSrc): number {
    return SRC[s];
  }

  /** damage visuals for a part from its HP */
  syncDamage(k: PartKey): void {
    const { slot, side } = slotOf(k);
    this.bot.setPartDamage(slot, side, this.partFrac(k));
  }

  /** an arm/leg/head was detached from the skeleton */
  markDetached(k: PartKey): void {
    this.detached[k] = true;
    this.hp[k] = 0;
    if (k === 'armL') this.detached.fistL = true;
    if (k === 'armR') this.detached.fistR = true;
    this.anim.refreshParts();
    this.updateHurt();
  }

  dispose(): void {
    this.bot.dispose();
  }
}

const _box = new Box3();
function lowestPoint(bot: Bot): number {
  bot.root.updateMatrixWorld(true);
  _box.makeEmpty();
  _box.setFromObject(bot.root, true);
  return _box.min.y;
}
