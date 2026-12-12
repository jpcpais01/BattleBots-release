import { Vector3 } from 'three';
import { angleDiff, clamp, hyp2 } from '../anim/curves';
import { newSegHit, segSegDistSq, visR } from './geometry';
import { MOVES } from '../anim/library';
import { _add as addMove } from '../anim/moveLib';
import type { CueDef, MoveDef, SegDef } from '../anim/moves';
import type { Fighter } from './fighter';
import type { World } from './world';

/**
 * Grappling (the owner: "grabbing too, different things"). A grapple is a paired, scripted interaction between two bots: both play a
 * matching move (moveLib5) in lock-step, the world places the victim relative to the attacker with smooth key curves (the bodies are
 * kinematic while it runs), and the hands of both bots are pinned to anchor points on the other's body with IK (a second arm pass runs
 * after both bodies are posed, so a hand never lags a moving shoulder). Events on the timeline deal the damage (knees, punches, the slam)
 * and talk to the presentation layer through the same sink events the camera director already knows (clinch, hit, fall).
 */

/** a point on the partner's body (side = the partner's left / right, picked from which hand grabs it) */
export type AnchorId = 'neck' | 'shoulder' | 'chest' | 'back' | 'waist' | 'hip' | 'head' | 'headBack' | 'wrist' | 'elbow' | 'jaw' | 'belly';

export interface HoldDef {
  /** which of the holder's hands: 0 = the hand on the throw-direction side (see GrappleDef.sym), 1 = the other one */
  hand: 0 | 1;
  a: AnchorId;
  t0: number;
  t1: number;
  /** force the partner's side (+1 its left, -1 its right) instead of picking the nearer one */
  side?: 1 | -1;
}

/** the authored body of one half of a grapple: built per (stance mirror m, throw direction D) so one description serves both stances and both directions */
export interface GrappleBody {
  segs: SegDef[];
  cues?: CueDef[];
}
export type GrappleBuild = (c: { m: 1 | -1; D: 1 | -1 }) => GrappleBody;

export type GEvent =
  | { t: number; kind: 'hit'; part: 'head' | 'chest' | 'core' | 'legs'; dmg: number; force: number; id?: string }
  | { t: number; kind: 'slam'; dmg: number; force: number; part?: 'chest' | 'core' | 'head' }
  | { t: number; kind: 'wall'; dmg: number; force: number }
  | { t: number; kind: 'cue'; cue: 'whoosh' | 'stomp' | 'servo'; arg: number; who?: 'atk' | 'vic' };

export type GEnd = 'down' | 'stagger' | 'stun' | 'release';

export interface GrappleDef {
  id: string;
  /** commentary / callout word */
  name: string;
  dur: number;
  atk: GrappleBuild;
  vic: GrappleBuild;
  /** left-right symmetric choreography: no mirrored variant (D is always +1) */
  sym?: boolean;
  /**
   * victim placement relative to the attacker: [t, dist, lat, dyaw] with dist / lat in units of (attacker radius + victim radius) along / across the
   * attacker's START facing, dyaw = victim yaw relative to "facing the attacker". A NaN in the first key means "as the grapple found it".
   */
  place: number[][];
  /** attacker root motion [t, fwd, left, dyaw] (same units, relative to the start) */
  root?: number[][];
  atkHolds: HoldDef[];
  vicHolds: HoldDef[];
  events: GEvent[];
  end: GEnd;
  /** neutral-range grapple: no clinch needed first */
  neutral?: boolean;
  /** ring wall reached during the sequence: the victim ends against it */
  wall?: boolean;
}

export const GRAPPLES: Record<string, GrappleDef> = {};
export const addGrapple = (d: GrappleDef): void => {
  GRAPPLES[d.id] = d;
};

/** compile (once) the move of one role for a stance / direction pair and return its MOVES key */
function grappleMove(def: GrappleDef, role: 'a' | 'v', m: 1 | -1, D: 1 | -1): string {
  const key = `${def.id}.${role}${m > 0 ? 'L' : 'R'}${D > 0 ? 'p' : 'n'}`;
  if (!MOVES[key]) {
    const b = (role === 'a' ? def.atk : def.vic)({ m, D });
    const md: MoveDef = { id: key, kind: 'misc', blendIn: 0.14, segs: b.segs, cues: b.cues, noLead: true };
    addMove(md);
  }
  return key;
}

interface Active {
  def: GrappleDef;
  atk: Fighter;
  vic: Fighter;
  t: number;
  x0: number;
  z0: number;
  yaw0: number;
  u: number;
  /** key 0 of the victim placement as found */
  p0: [number, number, number];
  evI: number;
  /** throw direction: +1 toward the attacker's left, -1 toward its right */
  D: 1 | -1;
  /** how far the victim is drawn toward the attacker (m) so that no hand is out of reach: grows while a hand cannot reach its anchor */
  pull: number;
  /** body separation (world x/z, m) added to the victim's placement: grows while the two bodies (heads, torsos, legs) overlap, so a thrown
   * bot lands beside the thrower's feet instead of inside its legs, and a lifted one clears the thrower's head */
  sepX: number;
  sepZ: number;
}

export interface GrappleStats {
  n: number;
  errSum: number;
  errMax: number;
  samples: number;
  plant: number;
}

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _d = new Vector3();

/** non-uniform Catmull-Rom (cardinal) sample of key rows [t, v0, v1, ...]; ends have zero velocity */
function sampleRows(rows: number[][], t: number, out: number[], p0?: number[]): void {
  const n = rows.length;
  const nv = out.length;
  const val = (i: number, k: number): number => (i === 0 && p0 && Number.isFinite(p0[k]) && !Number.isFinite(rows[0][k + 1]) ? p0[k] : rows[i][k + 1]);
  if (t <= rows[0][0]) {
    for (let k = 0; k < nv; k++) out[k] = val(0, k);
    return;
  }
  if (t >= rows[n - 1][0]) {
    for (let k = 0; k < nv; k++) out[k] = val(n - 1, k);
    return;
  }
  let i = 0;
  while (i < n - 2 && t >= rows[i + 1][0]) i++;
  const t0 = rows[i][0];
  const t1 = rows[i + 1][0];
  const h = t1 - t0;
  const u = (t - t0) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  for (let k = 0; k < nv; k++) {
    const v0 = val(i, k);
    const v1 = val(i + 1, k);
    let m0 = 0;
    let m1 = 0;
    if (i > 0) m0 = (v1 - val(i - 1, k)) / (t1 - rows[i - 1][0]);
    if (i + 1 < n - 1) m1 = (val(i + 2, k) - v0) / (rows[i + 2][0] - t0);
    // keep the curve from overshooting a key it is meant to rest on (a hold): zero tangent where the neighbours are equal
    // monotone cubic (Fritsch-Carlson bound): tangents never exceed 3x the secant, so a key reached at speed cannot overshoot the next one
    const d = (v1 - v0) / h;
    if (d * m0 <= 0) m0 = 0;
    else if (Math.abs(m0) > 3 * Math.abs(d)) m0 = 3 * d;
    if (d * m1 <= 0) m1 = 0;
    else if (Math.abs(m1) > 3 * Math.abs(d)) m1 = 3 * d;
    out[k] = h00 * v0 + h10 * h * m0 + h01 * v1 + h11 * h * m1;
  }
}

const _pl = [0, 0, 0];
const _gseg = newSegHit();
const SEP_SLACK = 0.06;
const BODY_PART: Record<string, boolean> = { head: true, chest: true, core: true, legL: true, legR: true };
const _rt = [0, 0, 0];

export class GrappleSystem {
  readonly world: World;
  private g: Active | null = null;
  readonly stats: Record<string, GrappleStats> = {};
  /** counters for the sim tools: started per id and per attacker index */
  readonly started: Record<string, number> = {};
  count = 0;
  /** grapples started per attacker index */
  readonly byAtk = [0, 0];
  /** largest correction (m) the placement may draw the victim toward the attacker so that held hands can reach (tools set 0 to see the raw reach error) */
  pullMax = 0.35;
  /** last finished grapple (telemetry for tools / commentary) */
  last: { id: string; atk: number; t: number } | null = null;

  constructor(world: World) {
    this.world = world;
  }

  get active(): boolean {
    return this.g !== null;
  }
  get id(): string {
    return this.g?.def.id ?? '';
  }
  get time(): number {
    return this.g?.t ?? 0;
  }
  get attacker(): Fighter | null {
    return this.g?.atk ?? null;
  }
  get victim(): Fighter | null {
    return this.g?.vic ?? null;
  }

  /** can `atk` grab `vic` right now? */
  canStart(atk: Fighter, vic: Fighter, neutral: boolean): boolean {
    if (this.g || this.world.over) return false;
    if (vic.state === 'down' || vic.state === 'ko' || vic.state === 'zapped' || atk.state === 'down' || atk.state === 'ko') return false;
    if (!neutral && !(atk.state === 'clinch' && vic.state === 'clinch')) return false;
    return true;
  }

  start(atk: Fighter, vic: Fighter, id: string): boolean {
    const def = GRAPPLES[id];
    if (!def || !this.canStart(atk, vic, def.neutral === true)) return false;
    // arms needed: throws need both arms, one-arm bots only tie up and knee
    const w = this.world;
    const u = atk.radius + vic.radius + 0.2;
    const dx = vic.x - atk.x;
    const dz = vic.z - atk.z;
    const yaw0 = Math.atan2(dx, dz);
    const f0x = Math.sin(yaw0);
    const f0z = Math.cos(yaw0);
    const l0x = Math.cos(yaw0);
    const l0z = -Math.sin(yaw0);
    const dist = hyp2(dx, dz);
    const lat = 0;
    const D: 1 | -1 = def.sym ? 1 : w.rng.sign() > 0 ? 1 : -1;
    const g: Active = {
      def, atk, vic, t: 0, x0: atk.x, z0: atk.z, yaw0, u,
      p0: [dist / u, lat, angleDiff(yaw0 + Math.PI, vic.yaw)],
      evI: 0, D, pull: 0, sepX: 0, sepZ: 0,
    };
    void f0x; void f0z; void l0x; void l0z;
    this.g = g;
    atk.yaw = yaw0;
    atk.enterGrapple(vic, grappleMove(def, 'a', atk.anim.m, D));
    vic.enterGrapple(atk, grappleMove(def, 'v', vic.anim.m, D));
    atk.kbx = atk.kbz = vic.kbx = vic.kbz = 0;
    this.started[id] = (this.started[id] ?? 0) + 1;
    this.count++;
    this.byAtk[atk.idx]++;
    w.sink.clinch?.(atk, vic);
    w.sink.grapple?.(id, atk, vic);
    w.sink.callout?.(def.name, 'info', atk);
    return true;
  }

  /** abort (match over, a part flew off...) */
  cancel(): void {
    const g = this.g;
    if (!g) return;
    this.g = null;
    g.atk.leaveClinch();
    g.vic.leaveClinch();
  }

  /** one step: advance the timeline, place both bodies, fire events, end the sequence */
  update(dt: number): void {
    const g = this.g;
    if (!g) return;
    const w = this.world;
    const { atk, vic, def } = g;
    if (w.over || atk.state !== 'clinch' || vic.state !== 'clinch') {
      this.cancel();
      return;
    }
    g.t += dt;
    const t = g.t;
    const u = g.u;
    // attacker root
    let fwd = 0;
    let left = 0;
    let dyaw = 0;
    if (def.root) {
      sampleRows(def.root, t, _rt);
      fwd = _rt[0] * u;
      left = _rt[1] * u * g.D;
      dyaw = _rt[2] * g.D;
    }
    const f0x = Math.sin(g.yaw0);
    const f0z = Math.cos(g.yaw0);
    const l0x = Math.cos(g.yaw0);
    const l0z = -Math.sin(g.yaw0);
    atk.x = g.x0 + f0x * fwd + l0x * left;
    atk.z = g.z0 + f0z * fwd + l0z * left;
    atk.yaw = g.yaw0 + dyaw;
    // victim placement
    sampleRows(def.place, t, _pl, g.p0);
    const lat = _pl[1] * g.D;
    vic.x = atk.x + (f0x * _pl[0] + l0x * lat) * u;
    vic.z = atk.z + (f0z * _pl[0] + l0z * lat) * u;
    vic.yaw = g.yaw0 + Math.PI + _pl[2] * g.D;
    if (g.pull > 0) {
      // draw the victim toward the attacker along the line between them
      const px = atk.x - vic.x;
      const pz = atk.z - vic.z;
      const pl = hyp2(px, pz) || 1;
      const k = Math.min(g.pull, Math.max(0, pl - 0.3)) / pl;
      vic.x += px * k;
      vic.z += pz * k;
    }
    vic.x += g.sepX;
    vic.z += g.sepZ;
    // events
    const ev = def.events;
    while (g.evI < ev.length && ev[g.evI].t <= t) {
      this.fire(g, ev[g.evI]);
      g.evI++;
      if (this.g !== g) return;
    }
    // keep the pair inside the ring (a throw toward the wall must not put anybody outside): shift the whole choreography
    for (const f of [atk, vic]) {
      const r = hyp2(f.x, f.z);
      const lim = w.apothem - 0.25;
      if (r > lim) {
        const k = (r - lim) / r;
        g.x0 -= f.x * k;
        g.z0 -= f.z * k;
        atk.x -= f.x * k;
        atk.z -= f.z * k;
        vic.x -= f.x * k;
        vic.z -= f.z * k;
      }
    }
    if (t >= def.dur) this.finish(g);
  }

  private fire(g: Active, e: GEvent): void {
    const { atk, vic } = g;
    const w = this.world;
    switch (e.kind) {
      case 'hit':
        w.grappleHit(atk, vic, e.part, e.dmg, e.force, false, e.id ?? g.def.id);
        break;
      case 'slam':
        w.grappleHit(atk, vic, e.part ?? 'chest', e.dmg, e.force, true, g.def.id);
        break;
      case 'wall': {
        w.grappleHit(atk, vic, 'chest', e.dmg, e.force, false, g.def.id);
        const dx = vic.x - atk.x;
        const dz = vic.z - atk.z;
        w.sink.wall?.(vic, 4 + e.force * 3, vic.x + dx * 0.2, vic.z + dz * 0.2);
        break;
      }
      case 'cue': {
        const f = e.who === 'vic' ? vic : atk;
        w.sink.cue?.(f, { t: 0, type: e.cue, arg: e.arg });
        break;
      }
    }
  }

  private finish(g: Active): void {
    const { atk, vic, def } = g;
    this.g = null;
    this.last = { id: def.id, atk: atk.idx, t: this.world.matchTime };
    const w = this.world;
    atk.leaveClinch();
    atk.anim.holdHand[0] = atk.anim.holdHand[1] = false;
    vic.anim.holdHand[0] = vic.anim.holdHand[1] = false;
    // the attacker takes a breath: it may not start the next thing for a moment (the brain sees `locked` states only, so a short stun-free pause)
    switch (def.end) {
      case 'down': {
        vic.finishThrow();
        // a throw only takes a fresh bot off its feet for a moment (a takedown, not a knockdown: no count, it scrambles back up); a worn one stays down
        const quick = vic.hpPct() > 0.42 && vic.knockdowns <= 2;
        w.rollGetUp(vic, quick);
        if (quick) vic.knockdowns = Math.max(0, vic.knockdowns - 1);
        w.sink.fall?.(vic, 0.9);
        break;
      }
      case 'stagger':
        vic.leaveClinch();
        vic.poise = Math.min(vic.poise, vic.poiseMax * 0.2);
        vic.enterStagger();
        break;
      case 'stun':
        vic.leaveClinch();
        vic.enterStun(0.5, 'hitHeavyA');
        break;
      default:
        vic.leaveClinch();
        break;
    }
    w.sink.clinchBreak?.(atk, vic);
  }

  // ---- hands ----------------------------------------------------------------------------------------------------

  /** world point of anchor `a` on `p` (side +1 its left, -1 its right) */
  anchor(p: Fighter, a: AnchorId, side: number, out: Vector3): Vector3 {
    // an arm that has been torn off is debris in the world: its joints are no place to hold, use the shoulder stump instead
    if ((a === 'wrist' || a === 'elbow') && p.detached[side >= 0 ? 'armL' : 'armR']) a = 'shoulder';
    const bot = p.bot;
    const J = bot.joints;
    const r = bot.rig;
    const A = p.anim.A;
    const cd = bot.parts.chest.dims;
    const od = bot.parts.core.dims;
    const hd = bot.parts.head.dims;
    switch (a) {
      case 'neck':
        out.set(side * r.shoulderX * 0.34, r.neckY - 0.04 * A, 0.0);
        return J.chest.localToWorld(out);
      case 'shoulder':
        out.set(side * r.shoulderX * 0.95, r.shoulderY + 0.06 * A, 0.0);
        return J.chest.localToWorld(out);
      case 'chest':
        out.set(side * r.shoulderX * 0.45, r.shoulderY - 0.16 * A, cd.depth * 0.5 + 0.01);
        return J.chest.localToWorld(out);
      case 'back':
        out.set(side * r.shoulderX * 0.45, r.shoulderY - 0.2 * A, -cd.depth * 0.5 - 0.01);
        return J.chest.localToWorld(out);
      case 'waist':
        // the back of the belt: both hands of a body lock meet there
        out.set(side * od.pelvisW * 0.22, od.height * 0.4, -od.pelvisD * 0.5 - 0.01);
        return J.pelvis.localToWorld(out);
      case 'belly':
        out.set(side * od.pelvisW * 0.25, od.height * 0.45, od.pelvisD * 0.5 + 0.01);
        return J.pelvis.localToWorld(out);
      case 'hip':
        out.set(side * (od.pelvisW * 0.5 + 0.01), od.height * 0.2, 0.0);
        return J.pelvis.localToWorld(out);
      case 'head':
        out.set(side * hd.width * 0.5, hd.height * 0.5, 0.0);
        return J.head.localToWorld(out);
      case 'jaw':
        out.set(side * hd.width * 0.35, hd.height * 0.32, hd.depth * 0.3);
        return J.head.localToWorld(out);
      case 'headBack':
        out.set(0, hd.height * 0.5, -hd.depth * 0.5);
        return J.head.localToWorld(out);
      case 'wrist': {
        const s = side >= 0 ? 'L' : 'R';
        out.set(0, -bot.parts.fists.dims.palmLen * 0.3, 0);
        return J.hand[s].localToWorld(out);
      }
      default: {
        const s = side >= 0 ? 'L' : 'R';
        out.set(0, 0, 0);
        return J.forearm[s].localToWorld(out);
      }
    }
  }

  /** the hold (if any) that hand index `i` of `f` has right now: hold hand 0 = the hand on the throw-direction side of the attacker's frame */
  private holdFor(g: Active, f: Fighter, i: number, tPad0 = 0, tPad1 = 0): HoldDef | null {
    const holds = f === g.atk ? g.def.atkHolds : g.def.vicHolds;
    const isAtk = f === g.atk;
    // physical side of hand index i (+1 left): the victim faces the attacker, so the attacker's D side is the victim's -D side
    const phys = f.anim.sideOf(i) === 'L' ? 1 : -1;
    const want: 0 | 1 = (isAtk ? phys : -phys) === g.D ? 0 : 1;
    let h: HoldDef | null = null;
    for (let k = 0; k < holds.length; k++) {
      const x = holds[k];
      if (x.hand === want && g.t >= x.t0 + tPad0 && g.t < x.t1 - tPad1) h = x;
    }
    return h;
  }

  /** set the aim targets of `f`'s hands for this step (called from Fighter.updateAim while it is in a grapple); false = no grapple, use the plain clinch */
  aim(f: Fighter): boolean {
    const g = this.g;
    if (!g || (f !== g.atk && f !== g.vic)) return false;
    const p = f === g.atk ? g.vic : g.atk;
    const a = f.anim;
    for (let i = 0; i < 2; i++) {
      a.holdHand[i] = false;
      const h = this.holdFor(g, f, i);
      if (!h || !f.armUsable(i)) continue;
      this.handTarget(f, p, i, h, a.aim[i]);
      a.aimValid[i] = true;
      a.holdHand[i] = true;
    }
    return true;
  }

  /** wrist target for hand i on hold h (the palm centre ends on the anchor) */
  private handTarget(f: Fighter, p: Fighter, i: number, h: HoldDef, out: Vector3): void {
    const J = f.bot.joints;
    const rig = f.bot.rig;
    const sg = f.anim.signOf(i);
    let side = h.side ?? 0;
    // shoulder of the grabbing hand (world)
    _c.set(sg * rig.shoulderX, rig.shoulderY, 0);
    J.chest.localToWorld(_c);
    if (!side) {
      // the partner's side that lies in front of this hand: compare the lateral position of both candidates across my own body
      this.anchor(p, h.a, 1, _a);
      this.anchor(p, h.a, -1, _b);
      const lx = Math.cos(f.yaw);
      const lz = -Math.sin(f.yaw);
      const la = (_a.x - f.x) * lx + (_a.z - f.z) * lz;
      const lb = (_b.x - f.x) * lx + (_b.z - f.z) * lz;
      side = sg * la >= sg * lb ? 1 : -1;
    }
    this.anchor(p, h.a, side, out);
    // the wrist stops short of the anchor by the palm: the palm centre lands on it
    _d.subVectors(out, _c);
    const dl = _d.length() || 1;
    out.addScaledVector(_d, -(rig.palmLen * 0.55) / dl);
  }

  /** after both bodies are posed: pin the held hands to the final anchor positions, measure the contact error, and feed unreachable holds back into the placement */
  contact(): void {
    const g = this.g;
    if (!g) return;
    let worst = 0;
    for (const f of [g.atk, g.vic]) {
      const p = f === g.atk ? g.vic : g.atk;
      const a = f.anim;
      let any = false;
      for (let i = 0; i < 2; i++) {
        if (!a.holdHand[i]) continue;
        const h = this.holdFor(g, f, i);
        if (!h) {
          a.holdHand[i] = false;
          continue;
        }
        this.handTarget(f, p, i, h, a.aim[i]);
        any = true;
      }
      if (any) {
        a.resolveArms();
        f.updateHurt();
      }
      const e = this.measure(g, f, p);
      if (f === g.atk && e > worst) worst = e;
    }
    const overlapping = this.separate(g);
    // the attacker's hands could not reach (arm at full stretch): draw the victim in a little; let go slowly once there is slack.
    // Bodies that still overlap win over the reach: no pull into the other bot's chest (the arm stretches a little instead)
    if (overlapping) g.pull = Math.max(0, g.pull - 0.012);
    else if (worst > 0.03) g.pull = Math.min(g.pull + (worst - 0.02) * 0.5, this.pullMax);
    else if (worst < 0.012) g.pull = Math.max(0, g.pull - 0.003);
  }

  /**
   * Bodies never pass through each other: the overlap of the two bots' heads, torsos and legs (visible shells; the arms hold and tangle by
   * design) is measured after both are posed and the victim's placement is eased out along the horizontal contact normal. The correction
   * engages within a few frames and lets go slowly, so it reads as the bodies pressing against each other, not as a snap.
   */
  private separate(g: Active): boolean {
    const { atk, vic } = g;
    let px = 0, pz = 0, worst = 0;
    for (const h of vic.hurt) {
      if (!h.alive || !BODY_PART[h.part]) continue;
      for (const o of atk.hurt) {
        if (!o.alive || !BODY_PART[o.part]) continue;
        const reach = visR(h.part, h.r) + visR(o.part, o.r);
        const dsq = segSegDistSq(h.ax, h.ay, h.az, h.bx, h.by, h.bz, o.ax, o.ay, o.az, o.bx, o.by, o.bz, _gseg);
        if (dsq >= reach * reach) continue;
        const d = Math.sqrt(dsq);
        // a few cm of shell overlap reads as bodies pressed together (and keeps the holds in reach); only a real pass-through is pushed out
        const pen = reach - d - SEP_SLACK;
        if (pen <= 0) continue;
        let nx = h.ax + (h.bx - h.ax) * _gseg.s - (o.ax + (o.bx - o.ax) * _gseg.t);
        let nz = h.az + (h.bz - h.az) * _gseg.s - (o.az + (o.bz - o.az) * _gseg.t);
        let l = hyp2(nx, nz);
        // stacked (one capsule straight above the other): push apart along the line between the two bots
        if (l < 0.35 * d || l < 1e-4) {
          nx = vic.x - atk.x;
          nz = vic.z - atk.z;
          l = hyp2(nx, nz) || 1;
        }
        px += (nx / l) * pen;
        pz += (nz / l) * pen;
        if (pen > worst) worst = pen;
      }
    }
    const nl = hyp2(px, pz);
    if (nl > 0.005) {
      // the summed push overshoots when several capsule pairs share one overlap: move by the deepest one, in the summed direction
      const step = Math.min(worst * 0.7, 0.08);
      g.sepX += (px / nl) * step;
      g.sepZ += (pz / nl) * step;
      const sl = hyp2(g.sepX, g.sepZ);
      if (sl > 0.55) {
        g.sepX *= 0.55 / sl;
        g.sepZ *= 0.55 / sl;
      }
      return true;
    } else {
      const k = 1 - Math.exp(-1.5 / 60);
      g.sepX -= g.sepX * k;
      g.sepZ -= g.sepZ * k;
    }
    return false;
  }

  /** wrist-to-anchor distance of the hands that are on a hold (stats for the tools); returns the worst one */
  private measure(g: Active, f: Fighter, p: Fighter): number {
    const a = f.anim;
    const st = (this.stats[g.def.id] ??= { n: 0, errSum: 0, errMax: 0, samples: 0, plant: 0 });
    let worst = 0;
    for (let i = 0; i < 2; i++) {
      if (!a.holdHand[i]) continue;
      const h = this.holdFor(g, f, i, 0.15, 0.05);
      if (!h) continue;
      this.handTarget(f, p, i, h, _a);
      const k = f.anim.sideOf(i);
      f.bot.joints.hand[k].getWorldPosition(_c);
      const err = _c.distanceTo(_a);
      st.samples++;
      st.errSum += err;
      if (err > st.errMax) st.errMax = err;
      if (err > worst) worst = err;
    }
    void clamp;
    return worst;
  }
}

// ==================================================================================================
// The tie-up as a contest (decision layer): who has the position inside a clinch, and whether a throw goes through. The clinch pose and the
// scripted throws above are untouched; this only decides who wins the struggle, what the winner tries and how the other bot answers it.
// ==================================================================================================

/** how well a bot holds its ground in a tie-up (0..1): mass, strength, balance, energy, condition, grip skill; a rocked bot or a missing limb loses ground */
export function tieUpStrength(f: Fighter, skill: number, grapple: number, now: number): number {
  const arms = (f.armUsable(0) ? 1 : 0) + (f.armUsable(1) ? 1 : 0);
  const legs = (f.legUsable(0) ? 1 : 0) + (f.legUsable(1) ? 1 : 0);
  let s = 0.26 * f.massN + 0.12 * clamp(f.stats.power / 110, 0.3, 1.1) + 0.1 * clamp(f.stats.stability / 90, 0.3, 1.1);
  s += 0.2 * clamp(f.poise / f.poiseMax, 0, 1) + 0.1 * clamp(f.energy / f.energyMax, 0, 1) + 0.06 * f.hpPct();
  s += 0.1 * skill + 0.1 * clamp(grapple, 0, 1);
  if (f.rockedUntil > now) s -= 0.22;
  s -= 0.18 * (2 - arms) + 0.16 * (2 - legs);
  return clamp(s, 0.02, 1);
}

/** chance that the bot being thrown (or kneed) beats the attempt: sprawls, wrenches free or reverses */
export function throwDefence(atk: Fighter, vic: Fighter, atkS: number, vicS: number, vicSkill: number, knee: boolean, now: number): number {
  let p = 0.28 + 0.55 * (vicS - atkS) + 0.2 * clamp(vic.poise / vic.poiseMax, 0, 1) + 0.16 * vicSkill + 0.1 * clamp(vic.mass / atk.mass - 1, -0.5, 0.5);
  // a healthy bot with gas in the tank fights a throw; a hurt or spent one goes over
  p += 0.16 * clamp((vic.hpPct() - 0.5) / 0.5, -0.5, 1) + 0.08 * clamp((vic.energy / vic.energyMax - 0.3) / 0.7, -0.3, 1);
  if (vic.rockedUntil > now) p -= 0.18;
  if (knee) p *= 0.8;
  return clamp(p, 0.08, 0.8);
}

/**
 * The struggle inside one clinch: a position score that drifts toward the stronger bot and jitters with the pushing and pulling. When it
 * reaches either end (after a short minimum) that bot has the position and acts; the underdog may also wrench free earlier.
 */
export class TieUp {
  /** + = fighter 0 has the better of it, -1..1 */
  dom = 0;
  readonly s: [number, number] = [0.5, 0.5];
  private acc = 0;

  begin(sa: number, sb: number): void {
    this.s[0] = sa;
    this.s[1] = sb;
    this.dom = 0;
    this.acc = 0;
  }

  /** advance; returns 0 / 1 when that bot has won the position, 2 when the underdog (index in `breaker`) wrenched free, -1 while it goes on */
  step(dt: number, clinchT: number, rng: { next(): number; range(a: number, b: number): number }): { winner: -1 | 0 | 1; free: -1 | 0 | 1 } {
    this.acc += dt;
    let winner: -1 | 0 | 1 = -1;
    let free: -1 | 0 | 1 = -1;
    while (this.acc >= 0.1) {
      this.acc -= 0.1;
      // drift toward the stronger, pushing and pulling noise on top
      this.dom = clamp(this.dom + (this.s[0] - this.s[1]) * 0.45 + (rng.next() - 0.5) * 0.9, -1.2, 1.2);
      // the struggle for the position takes a while: the inside work (director.insideWork) happens in it
      if (clinchT < 1.35) continue;
      if (this.dom >= 1) winner = 0;
      else if (this.dom <= -1) winner = 1;
      // the underdog fights its way out now and then
      else if (Math.abs(this.dom) > 0.45 && rng.next() < 0.012 + 0.03 * (this.dom > 0 ? this.s[1] : this.s[0])) free = this.dom > 0 ? 1 : 0;
    }
    if (clinchT > 2.7 && winner < 0) winner = this.dom >= 0 ? 0 : 1;
    return { winner, free };
  }

  /** the pushing and pulling the viewer sees: the leader leans in, the other braces and gives ground (small, for the existing react springs) */
  strain(): number {
    return Math.abs(this.dom);
  }
}
