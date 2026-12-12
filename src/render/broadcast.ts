import { Vector3 } from 'three';
import { angleDiff, clamp, hyp2 } from '../anim/curves';
import type { Rng } from '../core/rng';
import { ARENA, C8, T8 } from '../scenes/arena/structure';

/**
 * The broadcast camera director (DESIGN 7.1c), round 2: a real TV fight broadcast, never behind anything.
 *
 *  - Shots (few, classic): MASTER (high main camera outside the ring, wide), SIDE (medium, just outside and above the wall), CORNER (high
 *    three-quarter from a corner), LOW (a low floor-level camera inside the ring, side-on), plus the punch-in on big impacts (a telephoto
 *    push on the same camera, no new position), the knockdown shot and the replay cameras.
 *  - Occlusion: every candidate camera is ray-checked (analytically, against the ring wall, the energy barrier, the eight corner posts and
 *    masts, the other fighter's body, and the camera's own clearance) from the lens to head / chest / hip of both fighters with lateral
 *    offsets (so a post at the edge of a body counts too). A shot is only entered when a valid placement exists, the placement slides
 *    along the arena to the nearest clear spot while the bots move, and the smoothed camera itself is re-checked every frame
 *    (`tele.blocked` counts frames where something was in the way; the target is zero).
 *  - Motion: critically damped springs for position and aim (no jitter, no roll), slow drift along the shot, framing from the real
 *    smoothed pose: the lens widens quickly when a bot would leave the frame and narrows slowly.
 *  - Cuts: a shot lives 3+ s (the master up to 8 s); the camera stays on one side of the fighters' line (the player's bot on the left).
 */
export type ShotId = 'master' | 'side' | 'corner' | 'low' | 'impact' | 'knock' | 'replay';
type Kind = 'master' | 'side' | 'corner' | 'low' | 'knock';

export interface BcFighter {
  x: number;
  z: number;
  /** stature (m) */
  h: number;
  /** body radius */
  r: number;
  /** head world position */
  hx: number;
  hy: number;
  hz: number;
  state: string;
  attacking: boolean;
}

export interface BcContext {
  /** scene phase */
  phase: string;
  /** director phase */
  dir: string;
  momentum: number;
  /** fighter index currently throwing a strike, -1 none */
  attacker: number;
  aspect: number;
}

export interface BcOut {
  pos: Vector3;
  look: Vector3;
  fov: number;
  /** true on the frame the camera cuts (the camera snaps instead of gliding) */
  cut: boolean;
}

// ---- arena occluders ----------------------------------------------------------------------------------------------------------
const WALL_IN = ARENA.wallA;
const WALL_OUT = ARENA.wallA + ARENA.wallT + 0.07;
const WALL_TOP = 1.16;
const WALL_C = ARENA.wallA + ARENA.wallT / 2;
const WALL_HALF = WALL_C * T8 + 0.3;
const BAR_A0 = ARENA.wallA + 0.04;
const BAR_A1 = ARENA.wallA + 0.12;
const BAR_TOP = 2.36;
const POST_RV = WALL_C / C8;
const POST_RAD = 0.3;
const POST_TOP = 2.55;
/** the camera must stay clear of the energy barrier: outside the ring it lives above it */
const OUT_MIN_Y = 2.5;
const OUT_MAX_Y = 5.3;
const R_OUT_MIN = 6.35;
const R_MAX = 7.4;
const R_IN_MAX = 4.35;
const IN_MIN_Y = 0.5;
const IN_MAX_Y = 2.1;

const COS8 = new Float64Array(8);
const SIN8 = new Float64Array(8);
const POST_X = new Float64Array(8);
const POST_Z = new Float64Array(8);
for (let k = 0; k < 8; k++) {
  COS8[k] = Math.cos(k * (Math.PI / 4));
  SIN8[k] = Math.sin(k * (Math.PI / 4));
  POST_X[k] = Math.cos((k + 0.5) * (Math.PI / 4)) * POST_RV;
  POST_Z[k] = Math.sin((k + 0.5) * (Math.PI / 4)) * POST_RV;
}

// Hot-loop geometry runs on these scratch segments (x0 y0 z0 x1 y1 z1) and module constants instead of long numeric argument lists: V8
// boxes every non-inlined double argument into a heap number, which at ~10^4 tests per frame is garbage a phone does not want.
/** the ray under test: camera -> body point */
const SEG = new Float64Array(6);
/** the same ray rotated into one wall edge's frame */
const WSEG = new Float64Array(6);
/** a point (target end of the ray twice) and the other fighter's feet -> head segment */
const PSEG = new Float64Array(6);
const BSEG = new Float64Array(6);
const NEG_WALL_HALF = -WALL_HALF;
const WALL_Z0 = WALL_IN - 0.04;
const BAR_Y0 = WALL_TOP - 0.05;
const POST_SKIP = POST_RAD + 0.05;

function setSeg(a: Float64Array, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
  a[0] = x0; a[1] = y0; a[2] = z0; a[3] = x1; a[4] = y1; a[5] = z1;
}

/** WSEG against an axis-aligned box in its local frame */
function segBox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): boolean {
  const ax = WSEG[0], ay = WSEG[1], az = WSEG[2], bx = WSEG[3], by = WSEG[4], bz = WSEG[5];
  let t0 = 0;
  let t1 = 1;
  const d0 = bx - ax;
  const d1 = by - ay;
  const d2 = bz - az;
  if (Math.abs(d0) < 1e-9) {
    if (ax < x0 || ax > x1) return false;
  } else {
    let u = (x0 - ax) / d0;
    let v = (x1 - ax) / d0;
    if (u > v) { const t = u; u = v; v = t; }
    if (u > t0) t0 = u;
    if (v < t1) t1 = v;
    if (t0 > t1) return false;
  }
  if (Math.abs(d1) < 1e-9) {
    if (ay < y0 || ay > y1) return false;
  } else {
    let u = (y0 - ay) / d1;
    let v = (y1 - ay) / d1;
    if (u > v) { const t = u; u = v; v = t; }
    if (u > t0) t0 = u;
    if (v < t1) t1 = v;
    if (t0 > t1) return false;
  }
  if (Math.abs(d2) < 1e-9) {
    if (az < z0 || az > z1) return false;
  } else {
    let u = (z0 - az) / d2;
    let v = (z1 - az) / d2;
    if (u > v) { const t = u; u = v; v = t; }
    if (u > t0) t0 = u;
    if (v < t1) t1 = v;
    if (t0 > t1) return false;
  }
  return true;
}

/** SEG against the vertical corner-post cylinder k */
function segPost(k: number): boolean {
  const ax = SEG[0], ay = SEG[1], az = SEG[2], bx = SEG[3], by = SEG[4], bz = SEG[5];
  const cx = POST_X[k], cz = POST_Z[k], r = POST_RAD, y0 = 0, y1 = POST_TOP;
  const dx = bx - ax;
  const dz = bz - az;
  const fx = ax - cx;
  const fz = az - cz;
  const A = dx * dx + dz * dz;
  let t0 = 0;
  let t1 = 1;
  if (A < 1e-9) {
    if (fx * fx + fz * fz > r * r) return false;
  } else {
    const B = 2 * (fx * dx + fz * dz);
    const C = fx * fx + fz * fz - r * r;
    const disc = B * B - 4 * A * C;
    if (disc < 0) return false;
    const s = Math.sqrt(disc);
    t0 = Math.max(0, (-B - s) / (2 * A));
    t1 = Math.min(1, (-B + s) / (2 * A));
    if (t0 > t1) return false;
  }
  const ya = ay + (by - ay) * t0;
  const yb = ay + (by - ay) * t1;
  return Math.min(ya, yb) <= y1 && Math.max(ya, yb) >= y0;
}

/** minimum distance between two (x0 y0 z0 x1 y1 z1) segments (3D) */
function segSegDist(A: Float64Array, B: Float64Array): number {
  const p1x = A[0], p1y = A[1], p1z = A[2], q1x = A[3], q1y = A[4], q1z = A[5];
  const p2x = B[0], p2y = B[1], p2z = B[2], q2x = B[3], q2y = B[4], q2z = B[5];
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z;
  const d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s: number;
  let t: number;
  if (a <= 1e-9 && e <= 1e-9) return Math.sqrt(rx * rx + ry * ry + rz * rz);
  if (a <= 1e-9) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-9) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const den = a * e - b * b;
      s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  const cx = p1x + d1x * s - (p2x + d2x * t);
  const cy = p1y + d1y * s - (p2y + d2y * t);
  const cz = p1z + d1z * s - (p2z + d2z * t);
  return Math.sqrt(cx * cx + cy * cy + cz * cz);
}

/** scratch for fitFov: lens position, forward / right / up axes, aspect, running tan(half fov) need */
const FIT = new Float64Array(14);

/** grow FIT[13] so the point (x, y, z) sits inside the HUD-safe window */
function fitPoint(x: number, y: number, z: number): void {
  const dx = x - FIT[0], dy = y - FIT[1], dz = z - FIT[2];
  const zz = dx * FIT[3] + dy * FIT[4] + dz * FIT[5];
  if (zz < 0.3) return;
  const xx = dx * FIT[6] + dy * FIT[7] + dz * FIT[8];
  const yy = dx * FIT[9] + dy * FIT[10] + dz * FIT[11];
  const tx = Math.abs(xx) / zz / (MAR_X * FIT[12]);
  const ty = yy >= 0 ? yy / zz / MAR_TOP : -yy / zz / MAR_BOT;
  if (tx > FIT[13]) FIT[13] = tx;
  if (ty > FIT[13]) FIT[13] = ty;
}

function fitBody(f: BcFighter): void {
  fitPoint(f.x, 0.05, f.z);
  fitPoint(f.hx, f.hy + 0.28, f.hz);
  fitPoint(f.x + FIT[6] * 0.62, f.h * 0.6, f.z + FIT[8] * 0.62);
  fitPoint(f.x - FIT[6] * 0.62, f.h * 0.6, f.z - FIT[8] * 0.62);
}

// ---- shots --------------------------------------------------------------------------------------------------------------------
interface ShotParam {
  /** the camera lives outside the ring (above the barrier) or inside it */
  out: boolean;
  /** horizontal distance from the fighters' midpoint (m) */
  D: number;
  /** camera height (m) */
  y: number;
  /** azimuth offset from the perpendicular to the fighters' line (rad), sign chosen at the cut */
  azOff: number;
  fovMin: number;
  fovMax: number;
  minLen: number;
  maxLen: number;
  /** slow orbit along the shot (rad/s) */
  drift: number;
  /** spring rate of the camera (1/s) */
  rate: number;
  /** aim height as a fraction of the bots' height span, plus an absolute lift */
  aim: number;
}

const SHOTS: Record<Kind, ShotParam> = {
  master: { out: true, D: 6.5, y: 3.55, azOff: 0.1, fovMin: 20, fovMax: 46, minLen: 4.5, maxLen: 8, drift: 0.03, rate: 2.2, aim: 0.5 },
  side: { out: true, D: 5.0, y: 2.95, azOff: 0.18, fovMin: 17, fovMax: 38, minLen: 3.4, maxLen: 6, drift: 0.04, rate: 2.5, aim: 0.54 },
  corner: { out: true, D: 5.8, y: 4.1, azOff: 0.62, fovMin: 19, fovMax: 42, minLen: 3.4, maxLen: 5.6, drift: -0.035, rate: 2.2, aim: 0.46 },
  low: { out: false, D: 4.4, y: 0.85, azOff: 0.2, fovMin: 34, fovMax: 52, minLen: 2.8, maxLen: 4.4, drift: 0.03, rate: 2.8, aim: 0.58 },
  knock: { out: true, D: 5.2, y: 3.1, azOff: 0.3, fovMin: 19, fovMax: 40, minLen: 1, maxLen: 99, drift: 0.02, rate: 2.6, aim: 0.3 },
};

/** half-width / top / bottom of the HUD-safe window (NDC) the fighters are kept inside */
const MAR_X = 0.84;
const MAR_TOP = 0.6;
const MAR_BOT = 0.78;
/** lateral half width (m) of the body used for the occlusion rays */
const BODY_W = 0.5;
const MIN_FOLLOW_DIST = 2.6;

const DPSI = [0, 0.1, -0.1, 0.2, -0.2, 0.33, -0.33, 0.48, -0.48, 0.66, -0.66, 0.9, -0.9, 1.2, -1.2];
const D_ADD = [0, 0.7, -0.6, 1.4];
const Y_ADD = [0, 0.5, 1.1];

const _fw = new Vector3();
const _right = new Vector3();
const _up = new Vector3();

export interface BcTelemetry {
  cuts: number;
  impacts: number;
  lineCrosses: number;
  /** length (s) of each finished shot except impacts and replay */
  lengths: number[];
  /** over all live shots of the match (lengths keeps a window only) */
  lenMin: number;
  lenSum: number;
  lenN: number;
  shortCuts: number;
  history: string[];
  closeCuts: number;
  /** frames evaluated / frames where the smoothed camera had an occluder between the lens and a bot's head, chest or hip */
  frames: number;
  blocked: number;
  /** times the director had to snap the camera to a clear placement, and frames with no clear placement found at all */
  fixes: number;
  noPlace: number;
  /** why the frames counted in `blocked` were blocked: wall, barrier, post, bot */
  why: Record<string, number>;
}

interface Place {
  ok: boolean;
  psi: number;
  D: number;
  yAdd: number;
  P: Vector3;
  L: Vector3;
}

export class Broadcast {
  /** the shot on air (impact / knock / replay while those are running) */
  get shot(): ShotId {
    if (this.replay.on) return 'replay';
    if (this.mode === 'knock') return 'knock';
    if (this.impactLeft > 0) return 'impact';
    return this.kind;
  }
  shotT = 0;
  /** tools: hold one shot type (no cuts, no punch-ins); legacy names map to the new shots */
  pin: string = '';

  private kind: Kind = 'master';
  private mode: 'live' | 'knock' = 'live';
  private shotLen = 5;
  private az = 0;
  private azOff = 0.1;
  private driftDir = 1;
  private lastPsiI = 0;
  private lastDI = 0;
  private lastYI = 0;
  private prevShots: Kind[] = [];
  private lastImpactT = -99;
  private time = 0;
  private impactAt = new Vector3();
  private impactLeft = 0;
  private impactAge = 0;
  private knockSide = 1;
  private noPlaceT = 0;
  private offScale = 1;
  private axX = 1;
  private axZ = 0;
  private axisInit = false;
  /** the position the camera spring chases: the solver's clear spot, slew-limited along the arena */
  private readonly cmdP = new Vector3(0, 3.5, 7);
  /** +1: the camera sees the player's bot on the left; -1 after a forced flip across the line (only when no clear spot exists on the preferred side) */
  private lineSide = 1;
  private blockedT = 0;
  readonly tele: BcTelemetry = {
    cuts: 0, impacts: 0, lineCrosses: 0, lengths: [], lenMin: 99, lenSum: 0, lenN: 0, shortCuts: 0, history: [], closeCuts: 0,
    frames: 0, blocked: 0, fixes: 0, noPlace: 0, why: { wall: 0, barrier: 0, post: 0, bot: 0 },
  };
  private why = '';
  // smoothed camera
  private readonly pos = new Vector3(0, 3.5, 7);
  private readonly look = new Vector3(0, 1.2, 0);
  private readonly posV = new Vector3();
  private readonly lookV = new Vector3();
  private fovS = 34;
  private readonly place: Place = { ok: false, psi: 0, D: 0, yAdd: 0, P: new Vector3(), L: new Vector3() };
  private readonly desP = new Vector3(0, 3.5, 7);
  private readonly desL = new Vector3(0, 1.2, 0);
  private desFovMin = 24;
  // replay camera
  private replay: { on: boolean; t: number; style: number; focus: Vector3; dx: number; dz: number; dur: number; side: number } = {
    on: false, t: 0, style: 0, focus: new Vector3(), dx: 1, dz: 0, dur: 3, side: 1,
  };
  private rng: Rng;
  private cutPending = true;
  // per-frame body points (head, chest, hip) of both bots, and the fighters themselves
  private readonly bx = new Float64Array(18);
  private fa!: BcFighter;
  private fb!: BcFighter;
  /** where the fighters will be a moment from now (current + smoothed velocity x lead): placements must be clear for both */
  private readonly pa: BcFighter = { x: 0, z: 0, h: 2.4, r: 0.5, hx: 0, hy: 2, hz: 0, state: '', attacking: false };
  private readonly pb: BcFighter = { x: 0, z: 0, h: 2.4, r: 0.5, hx: 0, hy: 2, hz: 0, state: '', attacking: false };
  private readonly bp = new Float64Array(18);
  /** smoothed velocities (x, z, hx, hy, hz) of both fighters */
  private readonly vel = new Float64Array(10);
  private prevA: number[] | null = null;
  private prevB: number[] | null = null;
  private mx = 0;
  private mz = 0;
  private aspect = 16 / 9;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  /** reset for a new round / scene (cut to a master) */
  begin(): void {
    this.kind = 'master';
    this.mode = 'live';
    this.shotT = 0;
    this.shotLen = 3.5;
    this.cutPending = true;
    this.impactLeft = 0;
    this.azOff = SHOTS.master.azOff;
  }

  get replaying(): boolean {
    return this.replay.on;
  }

  // ---- events ---------------------------------------------------------------------------------------------------

  /** a hit landed at (x, y, z): big ones get a telephoto punch-in on the same camera */
  hit(x: number, y: number, z: number, force: number, crit: boolean, knockdown: boolean, detach: boolean): void {
    if (this.pin) return;
    if (this.replay.on) return;
    const big = detach || knockdown || crit || force >= 0.9;
    if (!big) return;
    if (this.impactLeft > 0) return;
    if (this.time - this.lastImpactT < 5 && !detach && !knockdown) return;
    // a punch-in right after a cut would flicker: leave the new shot on air for a moment
    if (this.shotT < 0.9 && !detach && !knockdown) return;
    this.impactAt.set(x, y, z);
    this.lastImpactT = this.time;
    this.impactLeft = detach || knockdown ? 1.5 : 1.15;
    this.impactAge = 0;
    this.tele.impacts++;
  }

  /** the referee's count starts: a camera on the downed bot until it is up */
  knockdown(side: number): void {
    if (this.pin) return;
    this.knockSide = side;
    this.mode = 'knock';
    this.impactLeft = 0;
    this.enter('knock', true);
  }

  startReplay(fx: number, fy: number, fz: number, dx: number, dz: number, style: number, dur: number): void {
    this.replay.on = true;
    this.replay.t = 0;
    this.replay.style = style % 3;
    this.replay.focus.set(fx, fy, fz);
    this.replay.dx = dx;
    this.replay.dz = dz;
    this.replay.dur = dur;
    this.replay.side = this.rng.chance(0.5) ? 1 : -1;
    this.impactLeft = 0;
    this.cutPending = true;
  }

  stopReplay(): void {
    if (!this.replay.on) return;
    this.replay.on = false;
    this.mode = 'live';
    this.enter('master', true);
    this.shotLen = 3;
  }

  // ---- shot selection -------------------------------------------------------------------------------------------

  private enter(k: Kind, forced = false): void {
    if (this.shotT > 0.05 && !this.replay.on) {
      this.tele.lengths.push(+this.shotT.toFixed(2));
      if (!forced) this.tele.lenMin = Math.min(this.tele.lenMin, this.shotT);
      this.tele.lenSum += this.shotT;
      this.tele.lenN++;
      if (this.shotT < 1.5 - 0.05 && !forced) this.tele.shortCuts++;
    }
    if (this.kind !== k) {
      this.prevShots.push(this.kind);
      if (this.prevShots.length > 4) this.prevShots.shift();
    }
    this.kind = k;
    this.shotT = 0;
    this.cutPending = true;
    this.tele.cuts++;
    this.tele.history.push(k);
    if (this.tele.history.length > 400) this.tele.history.shift();
    const sp = SHOTS[k];
    this.shotLen = this.rng.range(sp.minLen, sp.maxLen);
    this.azOff = sp.azOff * (this.rng.chance(0.5) ? 1 : -1);
    this.driftDir = this.rng.chance(0.5) ? 1 : -1;
    this.lastPsiI = 0;
    this.lastDI = 0;
    this.lastYI = 0;
    this.noPlaceT = 0;
    this.blockedT = 0;
  }

  /** weighted draw among the shots that have a clear placement right now */
  private pick(ctx: BcContext, allowCurrent = false): Kind | null {
    const w: Partial<Record<Kind, number>> = {};
    const d = ctx.dir;
    if (d === 'feel') Object.assign(w, { master: 3, side: 1.8, corner: 1.2, low: 0.8 });
    else if (d === 'exchange') Object.assign(w, { side: 2.6, low: 1.6, corner: 1.5, master: 1.2 });
    else if (d === 'finish' || d === 'pressure') Object.assign(w, { side: 2.4, low: 1.6, corner: 1.6, master: 0.8 });
    else if (d === 'clinch') Object.assign(w, { side: 2.2, corner: 1.6, master: 1 });
    else if (d === 'recover') Object.assign(w, { master: 2.5, side: 1 });
    else Object.assign(w, { master: 2.4, side: 1.6, corner: 1.2, low: 0.6 });
    for (let i = 0; i < this.prevShots.length; i++) {
      const p = this.prevShots[this.prevShots.length - 1 - i];
      if (p in w) w[p] = (w[p] ?? 0) * (i === 0 ? 0.0 : i === 1 ? 0.5 : 0.85);
    }
    if (!allowCurrent) w[this.kind] = 0;
    // low shots need the bots clear of the camera and not hugging a wall: never two in a row, and only after a wide / medium
    for (let guard = 0; guard < 5; guard++) {
      let total = 0;
      for (const k in w) total += w[k as Kind] ?? 0;
      if (total <= 0) break;
      let r = this.rng.next() * total;
      let chosen: Kind | null = null;
      for (const k in w) {
        r -= w[k as Kind] ?? 0;
        if (r <= 0) {
          chosen = k as Kind;
          break;
        }
      }
      if (!chosen) break;
      if (this.solve(chosen, this.az + this.azOff * (this.rng.chance(0.5) ? 1 : -1), 0, 0, 0, false)) return chosen;
      w[chosen] = 0;
    }
    // nothing drawn works: any shot with a clear placement at all
    for (const k of ['master', 'side', 'corner', 'low'] as Kind[]) {
      if ((allowCurrent || k !== this.kind) && this.solve(k, this.az + SHOTS[k].azOff * this.offScale, 0, 0, 0, false)) return k;
    }
    return null;
  }

  /**
   * No clear spot on the preferred side of the fighters' line (a bot hugging a wall, a corner post in every sight line): as a last
   * resort cut to the other side of the line. This is the only place the 180 degree rule is broken, and it is always a hard cut.
   */
  private flipRescue(ctx: BcContext): boolean {
    this.lineSide = -this.lineSide;
    this.az += Math.PI;
    const k = this.pick(ctx, true);
    if (k) {
      this.tele.lineCrosses++;
      this.enter(k, true);
      return true;
    }
    this.lineSide = -this.lineSide;
    this.az -= Math.PI;
    return false;
  }

  // ---- per frame ------------------------------------------------------------------------------------------------

  compute(dt: number, a: BcFighter, b: BcFighter, ctx: BcContext, out: BcOut): void {
    this.fa = a;
    this.fb = b;
    this.aspect = ctx.aspect;
    this.time += dt;
    this.shotT += dt;
    out.cut = false;
    this.mx = (a.x + b.x) * 0.5;
    this.mz = (a.z + b.z) * 0.5;
    this.bodyPoints(a, b, dt);

    // ---- the line: the camera is on the side where the player's bot (A) is on the left; its azimuth follows the fighters' axis.
    // The axis is low-passed (it spins wildly when the bots are chest to chest), the follow has a dead zone and a top speed:
    // the camera orbits like an operator panning a rail, it never whips round the ring.
    const sepAB = hyp2(b.x - a.x, b.z - a.z);
    const kAx = 1 - Math.exp(-7 * Math.max(dt, 1e-3));
    if (this.axisInit) {
      this.axX += ((b.x - a.x) - this.axX) * kAx;
      this.axZ += ((b.z - a.z) - this.axZ) * kAx;
    } else {
      this.axX = b.x - a.x;
      this.axZ = b.z - a.z;
      this.axisInit = true;
    }
    const targetAz = Math.atan2(-this.axZ, this.axX) + (this.lineSide < 0 ? Math.PI : 0);
    if (this.cutPending) this.az = targetAz;
    else {
      const diff = angleDiff(this.az, targetAz);
      const ad = Math.abs(diff);
      const dead = 0.16;
      // frozen while the bots are clinched (their axis means nothing), quick when the line is about to end up end-on
      const sepW = clamp((sepAB - 0.9) / 1.0, 0, 1);
      const follow = (1.6 + 3.5 * clamp((ad - 0.25) / 0.3, 0, 1)) * (0.15 + 0.85 * sepW);
      let step = ad > dead ? (diff - Math.sign(diff) * dead) * (1 - Math.exp(-follow * dt)) : 0;
      step += diff * (1 - Math.exp(-0.2 * dt)) * sepW;
      const maxStep = 1.0 * dt;
      this.az += clamp(step, -maxStep, maxStep);
    }

    let kind: Kind = this.kind;
    // close fighters overlap from any angle but a square-on side view: ease the shot's azimuth offset out when they are close
    this.offScale = clamp((hyp2(b.x - a.x, b.z - a.z) - 0.9) / 1.8, 0.2, 1);
    let psi = this.az + this.azOff * this.offScale + this.driftDir * SHOTS[kind].drift * this.shotT;
    let yAdd = 0;
    let dAdd = 0;
    let rate = SHOTS[kind].rate;
    let focusDown: BcFighter | null = null;

    if (this.replay.on) {
      this.replay.t += dt;
      const r = this.replayShot();
      kind = r.kind;
      psi = r.psi;
      dAdd = r.dAdd;
      yAdd = r.yAdd;
      rate = 2.4;
    } else {
      this.liveLogic(ctx, a, b);
      kind = this.kind;
      if (this.mode === 'knock') {
        const dn = a.state === 'down' || a.state === 'ko' ? a : b;
        focusDown = dn;
        psi = this.az + SHOTS.knock.azOff * this.knockSide + this.driftDir * SHOTS.knock.drift * this.shotT;
        kind = 'knock';
      } else psi = this.az + this.azOff * this.offScale + this.driftDir * SHOTS[kind].drift * this.shotT;
      rate = SHOTS[kind].rate;
    }

    // ---- placement: the clearest spot nearest to the nominal one
    const ok = this.solve(kind, psi, dAdd, yAdd, 0, true, focusDown);
    const sp = SHOTS[kind];
    if (!ok) {
      this.noPlaceT += dt;
      if (this.noPlaceT === dt) this.tele.noPlace++;
    } else this.noPlaceT = 0;
    this.desFovMin = sp.fovMin;
    // no clear spot: stay where the last clear one was (the shot is cut away from when this persists)
    if (ok) {
      this.desP.copy(this.place.P);
      this.desL.copy(this.place.L);
    }
    // the camera chases the clear spot along the arena at a bounded angular speed (a bot stepping into a sight line moves the clear
    // spot, never whips the camera); a spot more than ~80 degrees away is a cut
    if (this.cutPending || dt > 0.5) this.cmdP.copy(this.desP);
    else {
      const th0 = Math.atan2(this.cmdP.x, this.cmdP.z);
      const th1 = Math.atan2(this.desP.x, this.desP.z);
      const dth = angleDiff(th0, th1);
      const r0 = hyp2(this.cmdP.x, this.cmdP.z);
      const r1 = hyp2(this.desP.x, this.desP.z);
      if (Math.abs(dth) > 1.45) {
        this.cmdP.copy(this.desP);
        this.cutPending = true;
        this.tele.fixes++;
      } else {
        const th = th0 + clamp(dth, -0.75 * dt, 0.75 * dt);
        const rr = r0 + (r1 - r0) * (1 - Math.exp(-4 * dt));
        this.cmdP.set(Math.sin(th) * rr, this.cmdP.y + (this.desP.y - this.cmdP.y) * (1 - Math.exp(-3 * dt)), Math.cos(th) * rr);
      }
    }

    // ---- impact punch-in: the same camera, aim and lens pushed in on the contact
    const impacting = this.impactLeft > 0 && !this.replay.on && this.mode === 'live';
    if (impacting) {
      this.impactLeft -= dt;
      this.impactAge += dt;
      const k = clamp(this.impactAge / 0.22, 0, 1);
      this.desL.x += (this.impactAt.x - this.desL.x) * 0.85 * k;
      this.desL.y += (this.impactAt.y - 0.05 - this.desL.y) * 0.85 * k;
      this.desL.z += (this.impactAt.z - this.desL.z) * 0.85 * k;
    }

    // ---- smoothing: critically damped springs; a cut snaps
    const snap = this.cutPending || dt > 0.5 || (this.noPlaceT === 0 && this.blockedT > 0.2);
    if (snap) {
      this.pos.copy(this.cmdP);
      this.look.copy(this.desL);
      this.posV.set(0, 0, 0);
      this.lookV.set(0, 0, 0);
      if (this.blockedT > 0.2) {
        this.blockedT = 0;
        this.tele.fixes++;
      }
    } else {
      const lr = impacting ? 9 : 4;
      this.spring(this.pos, this.posV, this.cmdP, this.blockedT > 0 ? rate * 2.0 : rate, dt);
      this.spring(this.look, this.lookV, this.desL, lr, dt);
    }

    // ---- lens: framed from the real (smoothed) pose; widens fast, narrows slowly
    let fovT: number;
    if (impacting) {
      const dist = Math.hypot(this.pos.x - this.impactAt.x, this.pos.y - this.impactAt.y, this.pos.z - this.impactAt.z);
      fovT = clamp((2 * Math.atan(1.45 / Math.max(2, dist)) * 180) / Math.PI, 13, 30);
    } else {
      const need = this.fitFov(this.pos, this.look, a, b, this.aspect);
      fovT = clamp(Math.max(need, this.desFovMin), this.desFovMin, 64);
    }
    if (snap) this.fovS = fovT;
    else {
      const rateF = fovT > this.fovS ? (impacting ? 10 : 7) : impacting ? 9 : 1.3;
      this.fovS += (fovT - this.fovS) * (1 - Math.exp(-rateF * dt));
    }
    let fov = this.fovS;
    if (!impacting) {
      const need = this.fitFov(this.pos, this.look, a, b, this.aspect);
      if (need > fov) fov = Math.min(64, need);
    }

    out.pos.copy(this.pos);
    out.look.copy(this.look);
    out.fov = fov;
    if (this.cutPending) {
      out.cut = true;
      this.cutPending = false;
    }

    // ---- self check on the camera that is actually on air
    this.tele.frames++;
    const vis = this.visible(this.pos, 0.3);
    if (!vis) {
      this.tele.blocked++;
      this.tele.why[this.why] = (this.tele.why[this.why] ?? 0) + 1;
      this.blockedT += dt;
    } else this.blockedT = 0;
  }

  private spring(x: Vector3, v: Vector3, target: Vector3, w: number, dt: number): void {
    // sub-stepped semi-implicit critically damped spring
    const n = Math.max(1, Math.ceil(dt / 0.02));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      v.x += (w * w * (target.x - x.x) - 2 * w * v.x) * h;
      v.y += (w * w * (target.y - x.y) - 2 * w * v.y) * h;
      v.z += (w * w * (target.z - x.z) - 2 * w * v.z) * h;
      x.x += v.x * h;
      x.y += v.y * h;
      x.z += v.z * h;
    }
  }

  /** shot lifetime, cuts, phase overrides, tool pins */
  private liveLogic(ctx: BcContext, a: BcFighter, b: BcFighter): void {
    void a;
    void b;
    if (this.mode === 'knock') {
      if (ctx.dir !== 'knockdown' || this.shotT > 12 || this.noPlaceT > 0.25) {
        this.mode = 'live';
        this.enter(this.noPlaceT > 0.25 ? (this.pick(ctx, true) ?? 'master') : 'master', true);
        this.shotLen = 2.6;
      }
      return;
    }
    if (this.pin) {
      const alias: Record<string, Kind> = { hero: 'low', ringside: 'side', overhead: 'corner', ots: 'side', impact: 'master' };
      const want = (alias[this.pin] ?? this.pin) as Kind;
      if (SHOTS[want] && this.kind !== want) this.enter(want, true);
      return;
    }
    // a bot has stepped into the sight line of the camera on air: cut to another clear shot (a cut reads as TV, a slide does not)
    if (this.blockedT > 0.2 && this.noPlaceT === 0) {
      const k = this.pick(ctx, true);
      if (k) {
        this.tele.fixes++;
        this.enter(k, true);
        return;
      }
    }
    const minLen = Math.max(1.5, this.shotLen);
    const phaseWant = this.phaseOverride(ctx);
    const blind = this.noPlaceT > 0.25;
    if (blind) {
      const k = this.pick(ctx, true);
      if (k) this.enter(k, true);
      else if (this.noPlaceT > 0.5) this.flipRescue(ctx);
    } else if (this.shotT >= minLen || (phaseWant && this.shotT >= 1.5 && phaseWant !== this.kind)) {
      const next = phaseWant && phaseWant !== this.kind ? phaseWant : (this.pick(ctx) ?? this.kind);
      this.enter(next, false);
    }
  }

  private phaseOverride(ctx: BcContext): Kind | null {
    if (ctx.phase === 'break' || ctx.phase === 'roundEnd') return this.kind === 'master' ? null : 'master';
    return null;
  }

  // ---- replay cameras --------------------------------------------------------------------------------------------

  private replayShot(): { kind: Kind; psi: number; dAdd: number; yAdd: number } {
    const R = this.replay;
    const u = clamp(R.t / R.dur, 0, 1);
    // side-on to the blow, on the side of the live camera
    const base = Math.atan2(R.dx, R.dz);
    let perp = base + (Math.PI / 2) * R.side;
    const live = this.az;
    if (Math.abs(angleDiff(live, perp)) > Math.PI * 0.5) perp += Math.PI;
    switch (R.style) {
      case 0:
        // high corner orbit: sweeps ~30 degrees round the action
        return { kind: 'corner', psi: perp + (u - 0.5) * 0.6 * R.side, dAdd: 0, yAdd: 0 };
      case 1:
        // low inside the ring, pushing in
        return { kind: 'low', psi: perp + 0.15 * R.side, dAdd: -0.7 * u, yAdd: 0.1 * u };
      default:
        // side dolly: a slow track along the wall
        return { kind: 'side', psi: perp + (u - 0.5) * 0.45, dAdd: 0, yAdd: 0 };
    }
  }

  // ---- body points and the occlusion model --------------------------------------------------------------------------

  /** head / chest / hip of both fighters along the line feet -> head (so a lying bot is covered too) */
  private fillPoints(q: Float64Array, a: BcFighter, b: BcFighter): void {
    let i = 0;
    for (const f of [a, b]) {
      const hy = Math.max(0.3, f.hy);
      q[i++] = f.hx;
      q[i++] = hy + 0.1;
      q[i++] = f.hz;
      q[i++] = f.x + (f.hx - f.x) * 0.64;
      q[i++] = hy * 0.64;
      q[i++] = f.z + (f.hz - f.z) * 0.64;
      q[i++] = f.x + (f.hx - f.x) * 0.36;
      q[i++] = hy * 0.36;
      q[i++] = f.z + (f.hz - f.z) * 0.36;
    }
  }

  /** current and predicted body points; velocities from the frame-to-frame change */
  private bodyPoints(a: BcFighter, b: BcFighter, dt: number): void {
    const upd = (f: BcFighter, prev: number[] | null, o: number, p: BcFighter): number[] => {
      const cur = [f.x, f.z, f.hx, f.hy, f.hz];
      const k = 1 - Math.exp(-10 * Math.max(dt, 1e-3));
      for (let i = 0; i < 5; i++) {
        const raw = prev ? (cur[i] - prev[i]) / Math.max(dt, 1e-3) : 0;
        this.vel[o + i] += (clamp(raw, -6, 6) - this.vel[o + i]) * k;
      }
      const L = 0.22;
      p.x = f.x + this.vel[o] * L;
      p.z = f.z + this.vel[o + 1] * L;
      p.hx = f.hx + this.vel[o + 2] * L;
      p.hy = f.hy + this.vel[o + 3] * L;
      p.hz = f.hz + this.vel[o + 4] * L;
      p.h = f.h;
      p.r = f.r;
      p.state = f.state;
      return cur;
    };
    this.prevA = upd(a, this.prevA, 0, this.pa);
    this.prevB = upd(b, this.prevB, 5, this.pb);
    this.fillPoints(this.bx, a, b);
    this.fillPoints(this.bp, this.pa, this.pb);
  }

  /** is the ray SEG (lens -> body point) blocked by the ring, its posts and barrier, or by `other`'s body? */
  private blockedSeg(other: BcFighter, lowTarget: boolean): boolean {
    const px = SEG[0], py = SEG[1], pz = SEG[2], tx = SEG[3], ty = SEG[4], tz = SEG[5];
    const rp = Math.sqrt(px * px + pz * pz);
    const rt = Math.sqrt(tx * tx + tz * tz);
    // ring: both ends inside the inscribed circle cannot cross anything
    if (rp > WALL_IN - 0.05 || rt > WALL_IN - 0.05) {
      WSEG[1] = py;
      WSEG[4] = ty;
      for (let k = 0; k < 8; k++) {
        const c = COS8[k];
        const s = SIN8[k];
        WSEG[0] = -s * px + c * pz;
        WSEG[2] = c * px + s * pz;
        const bx = -s * tx + c * tz;
        const bz = c * tx + s * tz;
        WSEG[3] = bx;
        WSEG[5] = bz;
        // padded wall (with its post caps), then the thin energy barrier above it. A target that is itself inside the slab (a bot hugging
        // the pad, its head poking into it) cannot be blamed on the camera: that ray is not counted against this edge
        const inside = bz > WALL_IN - 0.06 && bz < WALL_OUT + 0.02 && bx > -WALL_HALF && bx < WALL_HALF && ty < WALL_TOP + 0.1;
        if (!inside && segBox(NEG_WALL_HALF, WALL_HALF, -1, WALL_TOP, WALL_Z0, WALL_OUT)) { this.why = 'wall'; return true; }
        // (the hip and below may be seen through the see-through barrier, the head and chest are kept above it)
        if (!inside && !lowTarget && segBox(NEG_WALL_HALF, WALL_HALF, BAR_Y0, BAR_TOP, BAR_A0, BAR_A1)) { this.why = 'barrier'; return true; }
      }
      for (let k = 0; k < 8; k++) {
        const ex = tx - POST_X[k];
        const ez = tz - POST_Z[k];
        if (Math.sqrt(ex * ex + ez * ez) < POST_SKIP) continue;
        if (segPost(k)) { this.why = 'post'; return true; }
      }
    }
    // the other fighter's body
    const o = other;
    const rad = clamp(o.r, 0.3, 0.7) * 0.85 + 0.06;
    const hy = Math.max(0.3, o.hy) + 0.1;
    setSeg(BSEG, o.x, 0, o.z, o.hx, hy, o.hz);
    // a point inside the other body (clinch overlap) is not blocked by it
    setSeg(PSEG, tx, ty, tz, tx, ty, tz);
    const dTo = segSegDist(PSEG, BSEG);
    if (dTo > rad * 1.05 && segSegDist(SEG, BSEG) < rad) { this.why = 'bot'; return true; }
    return false;
  }

  /** every ray from the lens to head / chest / hip of both bots (with lateral offsets) is clear; `predict` also tests where they are heading */
  private visible(P: Vector3, lateral: number, predict = false): boolean {
    if (!this.visibleSet(P, lateral, this.bx, this.fa, this.fb)) return false;
    return !predict || this.visibleSet(P, lateral, this.bp, this.pa, this.pb);
  }

  private visibleSet(P: Vector3, lateral: number, q: Float64Array, fa: BcFighter, fb: BcFighter): boolean {
    // lateral axis: perpendicular to the view direction towards the midpoint
    let fx = (fa.x + fb.x) * 0.5 - P.x;
    let fz = (fa.z + fb.z) * 0.5 - P.z;
    const fl = Math.sqrt(fx * fx + fz * fz) || 1;
    fx /= fl;
    fz /= fl;
    const lx = -fz * lateral;
    const lz = fx * lateral;
    for (let f = 0; f < 2; f++) {
      const other = f === 0 ? fb : fa;
      for (let j = 0; j < 3; j++) {
        const i = f * 9 + j * 3;
        // head and chest get the lateral rays, the hip only its centre
        const nOff = j === 2 ? 1 : 3;
        for (let s = 0; s < nOff; s++) {
          const m = nOff === 1 ? 0 : s - 1;
          setSeg(SEG, P.x, P.y, P.z, q[i] + lx * m, q[i + 1], q[i + 2] + lz * m);
          if (this.blockedSeg(other, j === 2)) return false;
        }
      }
    }
    return true;
  }

  /** the camera position itself: region rules, clearance to the bots and the posts, no post in the near frame */
  private cameraOk(P: Vector3, L: Vector3, out: boolean): boolean {
    const r = hyp2(P.x, P.z);
    if (r > R_MAX) return this.no('rmax');
    if (out) {
      if (r < R_OUT_MIN || P.y < OUT_MIN_Y || P.y > OUT_MAX_Y) return this.no('region');
    } else if (r > R_IN_MAX || P.y < IN_MIN_Y || P.y > IN_MAX_Y) return this.no('region');
    for (const f of [this.fa, this.fb]) {
      const d = hyp2(P.x - f.x, P.z - f.z);
      if (d < (out ? MIN_FOLLOW_DIST : 2.4)) return this.no('near');
      setSeg(PSEG, P.x, P.y, P.z, P.x, P.y, P.z);
      setSeg(BSEG, f.x, 0, f.z, f.hx, Math.max(0.3, f.hy) + 0.1, f.hz);
      if (segSegDist(PSEG, BSEG) < 1.0) return this.no('near');
    }
    // a post (or its LED mast) close to the lens or planted in the middle of the picture in front of the subject (posts that merely
    // cross the rays to the bodies are caught by the ray test)
    let fx = L.x - P.x;
    let fz = L.z - P.z;
    const fl = Math.sqrt(fx * fx + fz * fz) || 1;
    fx /= fl;
    fz /= fl;
    for (let k = 0; k < 8; k++) {
      const dx = POST_X[k] - P.x;
      const dz = POST_Z[k] - P.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < 1.3) return this.no('post');
      if (dist < Math.min(3.6, fl - 0.6)) {
        const cosA = (dx * fx + dz * fz) / dist;
        if (cosA > 0 && Math.acos(clamp(cosA, -1, 1)) < 0.3) return this.no('postFrame');
      }
    }
    // end-on views stack one bot behind the other: keep at least ~25 degrees off the fighters' line
    const ux = this.fb.x - this.fa.x;
    const uz = this.fb.z - this.fa.z;
    const ul = Math.sqrt(ux * ux + uz * uz);
    if (ul > 0.8) {
      const cross = Math.abs(fx * (uz / ul) - fz * (ux / ul));
      if (cross < 0.42) return this.no('endOn');
    }
    return true;
  }

  /** is `P` a clear camera position for aiming at `L`? */
  private clearAt(P: Vector3, L: Vector3, out: boolean): boolean {
    if (!this.cameraOk(P, L, out)) return false;
    return this.visible(P, BODY_W, true) || this.no('ray');
  }

  /** candidate rejected (the reason tag is documentation only: nothing is allocated or counted in the hot loop) */
  private no(_why: string): false {
    return false;
  }

  /**
   * Find the placement for a shot: start at the nominal azimuth / distance / height, then slide along the arena (and back off / up) to the
   * nearest spot with no occluder. The last solution is tried first so the camera does not flip between neighbours. Returns false when
   * nothing clear exists (the director cuts to another shot).
   */
  private solve(kind: Kind, psi0: number, dAdd: number, yAdd: number, _unused: number, commit = true, focusDown: BcFighter | null = null): boolean {
    const sp = SHOTS[kind];
    const P = this.place.P;
    const L = this.place.L;
    // aim: the fighters' midpoint (towards the downed bot in a knockdown), at the middle of their height span
    let ax = this.mx;
    let az = this.mz;
    if (focusDown) {
      ax = focusDown.x * 0.6 + this.mx * 0.4;
      az = focusDown.z * 0.6 + this.mz * 0.4;
    }
    const top = Math.max(this.fa.hy, this.fb.hy) + 0.28;
    const ly = clamp(top * sp.aim + (sp.out ? 0.12 : 0.0), 0.5, 2.0);
    const tryAt = (psi: number, D: number, y: number): boolean => {
      P.set(this.mx + Math.sin(psi) * D, y, this.mz + Math.cos(psi) * D);
      let r = hyp2(P.x, P.z);
      if (sp.out) {
        if (r < R_OUT_MIN + 0.05) {
          // the wall is in the way: slide the camera out along the radius
          const k = (R_OUT_MIN + 0.05) / Math.max(r, 0.01);
          if (r < 0.01) P.set(Math.sin(psi) * (R_OUT_MIN + 0.05), y, Math.cos(psi) * (R_OUT_MIN + 0.05));
          else {
            P.x *= k;
            P.z *= k;
          }
        } else if (r > R_MAX - 0.05) {
          P.x *= (R_MAX - 0.05) / r;
          P.z *= (R_MAX - 0.05) / r;
        }
      } else if (r > R_IN_MAX - 0.05) {
        P.x *= (R_IN_MAX - 0.05) / r;
        P.z *= (R_IN_MAX - 0.05) / r;
      }
      r = hyp2(P.x, P.z);
      L.set(ax, ly, az);
      if (!this.clearAt(P, L, sp.out)) return false;
      // a shot that would need a much wider lens than its own is not a good shot from here
      if (this.fitFov(P, L, this.fa, this.fb, this.aspect) > sp.fovMax + (kind === 'master' ? 14 : 6)) return this.no('fov');
      return true;
    };
    const D0 = sp.D + dAdd;
    const y0 = sp.y + yAdd;
    // last solution first
    const ds = this.lastDI < D_ADD.length ? D_ADD[this.lastDI] : 0;
    if (commit && tryAt(psi0 + DPSI[this.lastPsiI], D0 + ds, y0 + Y_ADD[this.lastYI])) {
      this.place.ok = true;
      return true;
    }
    for (let i = 0; i < DPSI.length; i++) {
      for (let yi = 0; yi < Y_ADD.length; yi++) {
        // the low camera cannot go up, the high ones can
        if (!sp.out && yi > 0) continue;
        for (let di = 0; di < D_ADD.length; di++) {
          if (tryAt(psi0 + DPSI[i], D0 + D_ADD[di], y0 + Y_ADD[yi])) {
            if (commit) {
              this.lastPsiI = i;
              this.lastDI = di;
              this.lastYI = yi;
            }
            this.place.ok = true;
            return true;
          }
        }
      }
    }
    this.place.ok = false;
    return false;
  }

  /** vertical field of view (deg) at which both bots fit inside the HUD-safe window from this camera */
  private fitFov(P: Vector3, L: Vector3, a: BcFighter, b: BcFighter, aspect: number): number {
    _fw.subVectors(L, P).normalize();
    _up.set(0, 1, 0);
    _right.crossVectors(_fw, _up).normalize();
    _up.crossVectors(_right, _fw);
    FIT[0] = P.x; FIT[1] = P.y; FIT[2] = P.z;
    FIT[3] = _fw.x; FIT[4] = _fw.y; FIT[5] = _fw.z;
    FIT[6] = _right.x; FIT[7] = _right.y; FIT[8] = _right.z;
    FIT[9] = _up.x; FIT[10] = _up.y; FIT[11] = _up.z;
    FIT[12] = aspect;
    FIT[13] = 0.18;
    fitBody(a);
    fitBody(b);
    return (2 * Math.atan(FIT[13]) * 180) / Math.PI;
  }
}
