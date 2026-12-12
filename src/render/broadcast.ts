import { Vector3 } from 'three';
import { angleDiff, clamp, hyp2 } from '../anim/curves';
import type { Rng } from '../core/rng';
import { ARENA, C8, T8 } from '../scenes/arena/structure';

/**
 * The broadcast camera director (DESIGN 7.1c), round 2: a real TV fight broadcast, never behind anything.
 *
 *  - Shots (few, classic): MASTER (the stable side-on main camera outside the ring, wide), SIDE (closer medium, just outside and above the
 *    wall), CLOSE (a telephoto upper-body two-shot), HIGH (the overhead / high-wide boom: 45-65 degrees down from above the ring edge),
 *    CORNER (high three-quarter from a corner), LOW (a low floor-level camera inside the ring, side-on), plus the punch-in on big impacts
 *    (a telephoto push on the same camera, no new position, heads kept under the HUD), the knockdown shot and the replay cameras.
 *  - Framing: both heads stay under the HUD band (read from the DOM by the scene: `BcContext.hudTop`) and the feet above the bottom bar.
 *    The lens is fitted to that window and the aim is pitched so the fighters sit centred in it (headroom), not in the screen centre.
 *  - Occlusion: every candidate camera is ray-checked (analytically, against the ring wall, the energy barrier, the eight corner posts and
 *    masts, the other fighter's body, and the camera's own clearance) from the lens to head / chest / hip of both fighters with lateral
 *    offsets (so a post at the edge of a body counts too). A shot is only entered when a valid placement exists, the placement slides
 *    along the arena to the nearest clear spot while the bots move, and the smoothed camera itself is re-checked every frame
 *    (`tele.blocked` counts frames where something was in the way; the target is zero).
 *  - Motion: critically damped springs for position and aim (no jitter, no roll), slow drift along the shot, framing from the real
 *    smoothed pose: the lens widens quickly when a bot would leave the frame and narrows slowly.
 *  - Cuts: a shot lives 3+ s (the master up to 8 s); the camera stays on one side of the fighters' line (the player's bot on the left).
 */
export type ShotId = 'master' | 'side' | 'close' | 'high' | 'corner' | 'low' | 'impact' | 'knock' | 'replay';
type Kind = 'master' | 'side' | 'close' | 'high' | 'corner' | 'low' | 'knock';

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
  /** NDC y of the lower edge of the top HUD band (the scorebug) and of the upper edge of the bottom controls (negative) */
  hudTop: number;
  hudBot: number;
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
/** the overhead / high-wide boom: above the barrier, below the lighting truss (y 8.3 and up), outside the hanging jumbotron */
const HIGH_MIN_Y = 5.5;
const HIGH_MAX_Y = 7.3;
const JUMBO_HALF = 1.95;
const JUMBO_CLEAR = 2.9;
const JUMBO_Y0 = 5.7;
const JUMBO_Y1 = 8.5;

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
/** the HUD-safe window (NDC): the head tops stay below WIN_TOP, the feet above -WIN_BOT, everything inside +-WIN_X (set per frame from the HUD) */
let WIN_TOP = 0.62;
let WIN_BOT = 0.78;
const WIN_X = 0.86;
/** what is fitted: 0 whole bodies, 1 upper bodies (feet cropped), 2 an impact (victim, maybe the attacker, and the contact point) */
let FIT_MODE = 0;
/** impact fit: which fighters count (1 = a, 2 = b) and the contact point */
let FIT_MASK = 3;
const IMP = new Float64Array(3);

/** grow FIT[13] so the point (x, y, z) sits inside the HUD-safe window */
function fitPoint(x: number, y: number, z: number): void {
  const dx = x - FIT[0], dy = y - FIT[1], dz = z - FIT[2];
  const zz = dx * FIT[3] + dy * FIT[4] + dz * FIT[5];
  if (zz < 0.3) return;
  const xx = dx * FIT[6] + dy * FIT[7] + dz * FIT[8];
  const yy = dx * FIT[9] + dy * FIT[10] + dz * FIT[11];
  const tx = Math.abs(xx) / zz / (WIN_X * FIT[12]);
  const ty = yy >= 0 ? yy / zz / WIN_TOP : -yy / zz / WIN_BOT;
  if (tx > FIT[13]) FIT[13] = tx;
  if (ty > FIT[13]) FIT[13] = ty;
}

function fitBody(f: BcFighter): void {
  fitPoint(f.hx, f.hy + 0.28, f.hz);
  if (FIT_MODE === 0) {
    // the feet: the root on the floor, and the toe of a stance planted towards the lens (a steep high shot would crop it)
    fitPoint(f.x, 0.05, f.z);
    const cx = FIT[0] - f.x;
    const cz = FIT[2] - f.z;
    const cl = Math.sqrt(cx * cx + cz * cz) || 1;
    fitPoint(f.x + (cx / cl) * 0.42, 0.03, f.z + (cz / cl) * 0.42);
  }
  else fitPoint(f.x + (f.hx - f.x) * 0.38, Math.max(0.3, f.hy) * 0.4, f.z + (f.hz - f.z) * 0.38);
  const hw = FIT_MODE === 0 ? 0.62 : 0.55;
  fitPoint(f.x + FIT[6] * hw, f.h * 0.6, f.z + FIT[8] * hw);
  fitPoint(f.x - FIT[6] * hw, f.h * 0.6, f.z - FIT[8] * hw);
}

// ---- shots --------------------------------------------------------------------------------------------------------------------
/** where the lens lives: 0 outside the ring above the barrier, 1 inside the ring, 2 on the high boom above the ring edge */
type Region = 0 | 1 | 2;
interface ShotParam {
  reg: Region;
  /** upper bodies only (the feet may fall out of the bottom of the frame): the tight shots */
  crop: boolean;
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
  /** alternative distances / heights the solver may slide to (added to D / y) */
  dAdd: number[];
  yAdd: number[];
}

const D_OUT = [0, 0.7, -0.6, 1.4];
const Y_OUT = [0, 0.5, 1.1, 1.7];
const SHOTS: Record<Kind, ShotParam> = {
  master: { reg: 0, crop: false, D: 6.6, y: 3.5, azOff: 0.08, fovMin: 21, fovMax: 46, minLen: 5, maxLen: 9, drift: 0.022, rate: 2.0, aim: 0.5, dAdd: D_OUT, yAdd: Y_OUT },
  side: { reg: 0, crop: false, D: 5.2, y: 2.85, azOff: 0.17, fovMin: 15, fovMax: 36, minLen: 3.2, maxLen: 5.5, drift: 0.04, rate: 2.5, aim: 0.54, dAdd: D_OUT, yAdd: Y_OUT },
  close: { reg: 0, crop: true, D: 6.2, y: 3.0, azOff: 0.2, fovMin: 11, fovMax: 30, minLen: 2.4, maxLen: 4.2, drift: -0.03, rate: 2.8, aim: 0.6, dAdd: D_OUT, yAdd: Y_OUT },
  high: { reg: 2, crop: false, D: 5.0, y: 6.7, azOff: 0.22, fovMin: 19, fovMax: 46, minLen: 3.2, maxLen: 5.2, drift: 0.045, rate: 2.2, aim: 0.3, dAdd: [0, 0.8, -0.8, -1.6, 1.4], yAdd: [0, -0.6, 0.5, -1.0] },
  corner: { reg: 0, crop: false, D: 5.8, y: 4.1, azOff: 0.62, fovMin: 19, fovMax: 42, minLen: 3.2, maxLen: 5.2, drift: -0.035, rate: 2.2, aim: 0.46, dAdd: D_OUT, yAdd: Y_OUT },
  low: { reg: 1, crop: false, D: 4.4, y: 0.85, azOff: 0.2, fovMin: 34, fovMax: 52, minLen: 2.6, maxLen: 4.0, drift: 0.03, rate: 2.8, aim: 0.58, dAdd: D_OUT, yAdd: [0] },
  knock: { reg: 0, crop: false, D: 5.2, y: 3.1, azOff: 0.3, fovMin: 19, fovMax: 40, minLen: 1, maxLen: 99, drift: 0.02, rate: 2.6, aim: 0.3, dAdd: D_OUT, yAdd: Y_OUT },
};

/** lateral half width (m) of the body used for the occlusion rays */
const BODY_W = 0.5;
const MIN_FOLLOW_DIST = 2.6;
/** lateral sight-line half width per strictness level (0 strict, 2 loosest) */
const RELAX_W = [BODY_W, 0.28, 0.1];

const DPSI = [0, 0.1, -0.1, 0.2, -0.2, 0.33, -0.33, 0.48, -0.48, 0.66, -0.66, 0.9, -0.9, 1.2, -1.2];
/** last-resort sweep for a placement that has to exist (a pinned shot, a rescue): the whole line side, nearest azimuth first */
const DPSI_WIDE = [0, 0.1, -0.1, 0.2, -0.2, 0.33, -0.33, 0.48, -0.48, 0.66, -0.66, 0.9, -0.9, 1.2, -1.2, 1.5, -1.5, 1.8, -1.8, 2.2, -2.2];

/** a fighter far away from everything (clearSight asks about the architecture only) */
const FAR: BcFighter = { x: 99, z: 99, h: 2, r: 0.3, hx: 99, hy: 2, hz: 99, state: 'idle', attacking: false };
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
  /** why forced cuts happened: head (a head fully hidden), over (a lens too wide for this camera), blocked, blind (no placement), pin */
  cutWhy: Record<string, number>;
  /** shots cut before 1.5 s: 'from>to:length:reason' (diagnostics) */
  shortLog: string[];
  /** cost of `compute` (ms): total, worst frame */
  ms: number;
  msMax: number;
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
  /** consecutive cuts that were not the wide master (the director goes back to the master after two) */
  private nonMasterRun = 0;
  /** the azimuth side pick() validated the next shot on (0: none) */
  private pickSign = 0;
  /** the wide sweep (any azimuth on the line side, any region slide) is allowed: pinned shots and rescues */
  private wide = false;
  /** the punch-in: which fighters it frames (1 = a, 2 = b) */
  private impactMask = 3;
  private impactFresh = false;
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
  /** how long (s) a head of the camera on air has been completely hidden (all sight lines to it blocked) */
  private headHidT = 0;
  /** how long (s) the fighters have needed a wider lens than the camera on air can give (they are too close to this camera) */
  private overT = 0;
  readonly tele: BcTelemetry = {
    cuts: 0, impacts: 0, lineCrosses: 0, lengths: [], lenMin: 99, lenSum: 0, lenN: 0, shortCuts: 0, history: [], closeCuts: 0,
    frames: 0, blocked: 0, fixes: 0, noPlace: 0, why: { wall: 0, barrier: 0, post: 0, bot: 0 }, ms: 0, msMax: 0, cutWhy: {}, shortLog: [],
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
    this.impactFresh = true;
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
    this.replay.style = style % 5;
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

  private cutTag = '';

  private enter(k: Kind, forced = false): void {
    if (this.shotT < 1.45 && this.shotT > 0.02 && !this.replay.on && this.mode === 'live' && this.tele.shortLog.length < 60) {
      this.tele.shortLog.push(`${this.kind}>${k}:${this.shotT.toFixed(2)}:${this.cutTag || (forced ? 'forced' : 'normal')}`);
    }
    this.cutTag = '';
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
    this.nonMasterRun = k === 'master' || k === 'knock' ? 0 : this.nonMasterRun + 1;
    this.kind = k;
    this.shotT = 0;
    this.cutPending = true;
    this.tele.cuts++;
    this.tele.history.push(k);
    if (this.tele.history.length > 400) this.tele.history.shift();
    const sp = SHOTS[k];
    this.shotLen = this.rng.range(sp.minLen, sp.maxLen);
    // the side the placement was validated on (pick), else a coin toss
    this.azOff = sp.azOff * (this.pickSign !== 0 ? this.pickSign : this.rng.chance(0.5) ? 1 : -1);
    this.pickSign = 0;
    this.driftDir = this.rng.chance(0.5) ? 1 : -1;
    this.lastPsiI = 0;
    this.lastDI = 0;
    this.lastYI = 0;
    this.noPlaceT = 0;
    this.blockedT = 0;
    this.headHidT = 0;
    this.overT = 0;
  }

  /** weighted draw among the shots that have a clear placement right now */
  private pick(ctx: BcContext, allowCurrent = false, noJump = true, relaxed = false): Kind | null {
    const w: Partial<Record<Kind, number>> = {};
    const d = ctx.dir;
    if (d === 'feel') Object.assign(w, { master: 3, side: 1.7, corner: 1.1, high: 0.8, close: 0.7, low: 0.5 });
    else if (d === 'exchange') Object.assign(w, { side: 2.2, close: 2.0, low: 1.3, corner: 1.3, high: 0.9, master: 1.2 });
    else if (d === 'finish' || d === 'pressure') Object.assign(w, { close: 2.3, side: 2.0, low: 1.3, corner: 1.4, high: 0.7, master: 0.6 });
    else if (d === 'clinch') Object.assign(w, { side: 2.0, corner: 1.4, high: 1.2, master: 1.2, close: 0.2 });
    else if (d === 'recover') Object.assign(w, { master: 2.5, high: 0.9, side: 1 });
    else Object.assign(w, { master: 2.4, side: 1.4, corner: 1.1, high: 0.7, close: 0.5, low: 0.4 });
    for (let i = 0; i < this.prevShots.length; i++) {
      const p = this.prevShots[this.prevShots.length - 1 - i];
      if (p in w) w[p] = (w[p] ?? 0) * (i === 0 ? 0.0 : i === 1 ? 0.5 : 0.85);
    }
    // TV rhythm: two coverage cuts, then back to the wide master so the viewer re-orients
    if (this.nonMasterRun >= 2 && w.master !== undefined) w.master = (w.master || 0.5) * 3;
    if (!allowCurrent) w[this.kind] = 0;
    // low shots need the bots clear of the camera and not hugging a wall: never two in a row, and only after a wide / medium
    for (let guard = 0; guard < 7; guard++) {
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
      const sign = this.rng.chance(0.5) ? 1 : -1;
      if (this.solve(chosen, this.az + SHOTS[chosen].azOff * sign * this.offScale, 0, 0, 0, false) && (!noJump || this.notJumpCut(chosen))) {
        this.pickSign = sign;
        return chosen;
      }
      w[chosen] = 0;
    }
    // nothing drawn works: any shot with a clear placement at all
    for (const k of ['master', 'side', 'high', 'corner', 'close', 'low'] as Kind[]) {
      if ((allowCurrent || k !== this.kind) && this.solve(k, this.az + SHOTS[k].azOff * this.offScale, 0, 0, relaxed ? 2 : 0, false)) {
        this.pickSign = 1;
        return k;
      }
    }
    return null;
  }

  /**
   * A cut has to look like a new camera, not a glitch: the candidate (the last solve) must differ from the camera on air by at least ~24
   * degrees round the action, or ~15 degrees of elevation, or a clearly different distance / lens.
   */
  private notJumpCut(k: Kind): boolean {
    if (this.cutPending) return true;
    const P = this.place.P;
    const c = this.pos;
    const d0 = hyp2(c.x - this.mx, c.z - this.mz);
    const d1 = hyp2(P.x - this.mx, P.z - this.mz);
    const dpsi = Math.abs(angleDiff(Math.atan2(c.x - this.mx, c.z - this.mz), Math.atan2(P.x - this.mx, P.z - this.mz)));
    const de = Math.abs(Math.atan2(P.y - 1.2, d1) - Math.atan2(c.y - 1.2, d0));
    FIT_MODE = SHOTS[k].crop ? 1 : 0;
    const f1 = this.fitFov(P, this.place.L, this.fa, this.fb, this.aspect);
    const lens = Math.max(f1, SHOTS[k].fovMin) / Math.max(1, this.fovS);
    return dpsi > 0.42 || de > 0.26 || lens > 1.5 || lens < 0.66 || Math.max(d0, d1) / Math.max(0.1, Math.min(d0, d1)) > 1.5;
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
    const t0 = performance.now();
    this.computeInner(dt, a, b, ctx, out);
    const ms = performance.now() - t0;
    this.tele.ms += ms;
    if (ms > this.tele.msMax) this.tele.msMax = ms;
  }

  private computeInner(dt: number, a: BcFighter, b: BcFighter, ctx: BcContext, out: BcOut): void {
    this.fa = a;
    this.fb = b;
    this.aspect = ctx.aspect;
    this.time += dt;
    this.shotT += dt;
    out.cut = false;
    // the HUD-safe window: head tops stay clear of the scorebug (+ margin), the feet above the bottom bar
    WIN_TOP = clamp(ctx.hudTop - 0.085, 0.4, 0.84);
    WIN_BOT = clamp(0.02 - ctx.hudBot, 0.6, 0.92);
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
      this.wide = true;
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
      this.wide = this.pin !== '';
    }
    const sp = SHOTS[kind];

    // ---- placement: the clearest spot nearest to the nominal one
    FIT_MODE = sp.crop ? 1 : 0;
    this.tag = 'T:';
    const ok = this.solve(kind, psi, dAdd, yAdd, 1, true, focusDown);
    this.tag = '';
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
    // the camera on air: is it (or will it be within a moment) behind something? Then it slides round fast, or cuts
    const hot = !this.visible(this.pos, 0.34, true);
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
        const slew = hot || this.blockedT > 0 ? 2.4 : 0.75;
        const th = th0 + clamp(dth, -slew * dt, slew * dt);
        const rr = r0 + (r1 - r0) * (1 - Math.exp(-4 * dt));
        this.cmdP.set(Math.sin(th) * rr, this.cmdP.y + (this.desP.y - this.cmdP.y) * (1 - Math.exp(-3 * dt)), Math.cos(th) * rr);
      }
    }

    // ---- impact punch-in: the same camera, tighter lens, aimed between the contact and the action. It frames the victim (and the
    // attacker when they are close), head under the HUD, feet cropped: a telephoto close-up, never a cut-off head
    const impacting = this.impactLeft > 0 && !this.replay.on && this.mode === 'live';
    if (impacting) {
      this.impactLeft -= dt;
      this.impactAge += dt;
      const k = clamp(this.impactAge / 0.2, 0, 1);
      const ia = hyp2(this.impactAt.x - a.x, this.impactAt.z - a.z);
      const ib = hyp2(this.impactAt.x - b.x, this.impactAt.z - b.z);
      FIT_MODE = 2;
      IMP[0] = this.impactAt.x;
      IMP[1] = clamp(this.impactAt.y, 0.3, 2.6);
      IMP[2] = this.impactAt.z;
      // frame the pair (attacker and victim) while that is still a punch-in; a pair that drifts too far apart is cut down to the
      // victim (hysteresis: it does not flip back and forth). Checked every frame: the fighters leap apart after a heavy blow
      FIT_MASK = 3;
      const both = this.fitFov(this.pos, this.desL, a, b, this.aspect);
      if (this.impactFresh) {
        this.impactFresh = false;
        this.impactMask = both <= 33 ? 3 : ia <= ib ? 1 : 2;
      } else if (this.impactMask === 3 && both > 38) this.impactMask = ia <= ib ? 1 : 2;
      FIT_MASK = this.impactMask;
      const vx = this.impactMask === 3 ? this.mx : this.impactMask === 1 ? a.x : b.x;
      const vz = this.impactMask === 3 ? this.mz : this.impactMask === 1 ? a.z : b.z;
      this.desL.x += (vx + (this.impactAt.x - vx) * 0.45 - this.desL.x) * k;
      this.desL.z += (vz + (this.impactAt.z - vz) * 0.45 - this.desL.z) * k;
    }

    // ---- smoothing: critically damped springs; a cut snaps
    const snap = this.cutPending || dt > 0.5 || (this.noPlaceT === 0 && this.headHidT > 0.07);
    if (snap) {
      this.pos.copy(this.cmdP);
      this.posV.set(0, 0, 0);
      this.lookV.set(0, 0, 0);
      if (this.headHidT > 0.07) {
        this.headHidT = 0;
        this.blockedT = 0;
        this.tele.fixes++;
      }
    } else this.spring(this.pos, this.posV, this.cmdP, this.blockedT > 0 || hot ? rate * 2.0 : rate, dt);

    // ---- lens: framed from the real (smoothed) pose in the HUD-safe window; widens fast, narrows slowly
    this.frameAim(this.pos, this.desL, Math.tan((this.fovS * Math.PI) / 360));
    let fovT: number;
    const need0 = this.fitFov(this.pos, this.desL, a, b, this.aspect);
    if (impacting) fovT = clamp(need0, 9, 40);
    else fovT = clamp(Math.max(need0, this.desFovMin), this.desFovMin, 64);
    if (snap) this.fovS = fovT;
    else {
      const rateF = fovT > this.fovS ? (impacting ? 10 : 7) : impacting ? 9 : 1.3;
      this.fovS += (fovT - this.fovS) * (1 - Math.exp(-rateF * dt));
    }
    // aim: centred in the window for the lens in use
    this.frameAim(this.pos, this.desL, Math.tan((this.fovS * Math.PI) / 360));
    if (snap) {
      this.look.copy(this.desL);
    } else this.spring(this.look, this.lookV, this.desL, impacting ? 9 : 4.5, dt);
    let fov = this.fovS;
    // hard guarantee on the picture that is actually on air
    const need = this.fitFov(this.pos, this.look, a, b, this.aspect);
    if (need > fov) fov = Math.min(impacting ? 44 : 64, need);
    if (impacting && this.headOverHud(this.pos, this.look, fov)) {
      // a head would stand in the scorebug band (the pair is leaving the punch-in frame): widen to the pair and end the punch-in
      FIT_MASK = 3;
      fov = Math.min(64, Math.max(fov, this.fitFov(this.pos, this.look, a, b, this.aspect)));
      this.impactLeft = Math.min(this.impactLeft, 0.05);
      this.fovS = Math.max(this.fovS, fov);
    }
    if (!impacting && need > 60 && this.mode === 'live' && !this.replay.on) this.overT += dt;
    else this.overT = 0;

    out.pos.copy(this.pos);
    out.look.copy(this.look);
    out.fov = fov;
    if (this.cutPending) {
      out.cut = true;
      this.cutPending = false;
    }
    FIT_MODE = 0;

    // ---- self check on the camera that is actually on air
    this.tele.frames++;
    const vis = this.visible(this.pos, 0.3);
    if (!vis) {
      this.tele.blocked++;
      this.tele.why[this.why] = (this.tele.why[this.why] ?? 0) + 1;
      this.blockedT += dt;
    } else this.blockedT = 0;
    if (this.headHidden(this.pos)) this.headHidT += dt;
    else this.headHidT = 0;
  }

  /**
   * HUD-safe framing for the scripted cameras (KO): sets the aim HEIGHT of L so both fighters' full bodies are centred in the safe
   * window (head tops under the scorebug, feet above the bottom bar) and returns the vertical lens (deg, at least minFov) that fits them
   * from P. With `lens` given it only measures: the lens the bodies need from the real pose P -> L.
   */
  frameBoth(P: Vector3, L: Vector3, a: BcFighter, b: BcFighter, ctx: BcContext, minFov: number, lens = 0): number {
    this.fa = a;
    this.fb = b;
    this.aspect = ctx.aspect;
    WIN_TOP = clamp(ctx.hudTop - 0.085, 0.4, 0.84);
    WIN_BOT = clamp(0.02 - ctx.hudBot, 0.6, 0.92);
    FIT_MODE = 0;
    if (lens > 0) return this.fitFov(P, L, a, b, ctx.aspect);
    let fov = Math.max(minFov, 18);
    for (let i = 0; i < 3; i++) {
      this.frameAim(P, L, Math.tan((fov * Math.PI) / 360));
      fov = Math.max(minFov, this.fitFov(P, L, a, b, ctx.aspect));
    }
    this.frameAim(P, L, Math.tan((fov * Math.PI) / 360));
    return fov;
  }

  /** would a visible fighter's head (crown) project above the HUD-safe window at this lens? */
  private headOverHud(P: Vector3, L: Vector3, fov: number): boolean {
    this.setBasis(P, L, this.aspect);
    const tanH = Math.tan((fov * Math.PI) / 360);
    for (let i = 0; i < 2; i++) {
      const f = i === 0 ? this.fa : this.fb;
      const dx = f.hx - FIT[0], dy = f.hy + 0.28 - FIT[1], dz = f.hz - FIT[2];
      const zz = dx * FIT[3] + dy * FIT[4] + dz * FIT[5];
      if (zz < 0.3) continue;
      const nx = ((dx * FIT[6] + dy * FIT[7] + dz * FIT[8]) / zz) / (tanH * this.aspect);
      const ny = ((dx * FIT[9] + dy * FIT[10] + dz * FIT[11]) / zz) / tanH;
      if (Math.abs(nx) <= 1 && ny > WIN_TOP + 0.02) return true;
    }
    return false;
  }

  /** is a head of one of the fighters completely hidden from the lens (the centre and both +-0.2 m sight lines blocked)? */
  private headHidden(P: Vector3): boolean {
    for (let f = 0; f < 2; f++) {
      const other = f === 0 ? this.fb : this.fa;
      const i = f * 9;
      let fx = this.mx - P.x;
      let fz = this.mz - P.z;
      const fl = Math.sqrt(fx * fx + fz * fz) || 1;
      fx /= fl;
      fz /= fl;
      let clear = false;
      for (let m = -1; m <= 1 && !clear; m++) {
        setSeg(SEG, P.x, P.y, P.z, this.bx[i] - fz * 0.2 * m, this.bx[i + 1], this.bx[i + 2] + fx * 0.2 * m);
        if (!this.blockedSeg(other, false)) clear = true;
      }
      if (!clear) return true;
    }
    return false;
  }

  /** set the aim height of L (its x / z stay) so the fighters' vertical extent is centred in the HUD-safe window for half-height tangent tanH */
  private frameAim(P: Vector3, L: Vector3, tanH: number): void {
    const wc = (WIN_TOP - WIN_BOT) * 0.5;
    // first guess from the angles of the highest and lowest points, then two exact corrections from the projected extents
    let ux = L.x - P.x;
    let uz = L.z - P.z;
    const d0 = Math.sqrt(ux * ux + uz * uz) || 1;
    ux /= d0;
    uz /= d0;
    let amax = -9;
    let amin = 9;
    for (let i = 0; i < 2; i++) {
      if (FIT_MODE === 2 && !(FIT_MASK & (1 << i))) continue;
      const f = i === 0 ? this.fa : this.fb;
      const at = Math.atan2(f.hy + 0.28 - P.y, Math.max(0.6, (f.hx - P.x) * ux + (f.hz - P.z) * uz));
      if (at > amax) amax = at;
      const lowY = FIT_MODE === 0 ? 0.05 : Math.max(0.3, f.hy) * 0.4;
      const lowX = FIT_MODE === 0 ? f.x : f.x + (f.hx - f.x) * 0.38;
      const lowZ = FIT_MODE === 0 ? f.z : f.z + (f.hz - f.z) * 0.38;
      const al = Math.atan2(lowY - P.y, Math.max(0.6, (lowX - P.x) * ux + (lowZ - P.z) * uz));
      if (al < amin) amin = al;
    }
    if (FIT_MODE === 2) {
      const ai = Math.atan2(IMP[1] - P.y, Math.max(0.6, (IMP[0] - P.x) * ux + (IMP[2] - P.z) * uz));
      if (ai > amax) amax = ai;
      if (ai < amin) amin = ai;
    }
    if (amax < amin) return;
    let y = P.y + Math.tan((amax + amin) * 0.5 - Math.atan(wc * tanH)) * d0;
    for (let it = 0; it < 2; it++) {
      L.y = y;
      this.setBasis(P, L, this.aspect);
      let hi = -9;
      let lo = 9;
      for (let i = 0; i < 2; i++) {
        if (FIT_MODE === 2 && !(FIT_MASK & (1 << i))) continue;
        const f = i === 0 ? this.fa : this.fb;
        const top = this.ndcY(f.hx, f.hy + 0.28, f.hz, tanH);
        const low = FIT_MODE === 0 ? this.ndcY(f.x, 0.05, f.z, tanH) : this.ndcY(f.x + (f.hx - f.x) * 0.38, Math.max(0.3, f.hy) * 0.4, f.z + (f.hz - f.z) * 0.38, tanH);
        if (top > hi) hi = top;
        if (low < lo) lo = low;
      }
      if (FIT_MODE === 2) {
        const v = this.ndcY(IMP[0], IMP[1], IMP[2], tanH);
        if (v > hi) hi = v;
        if (v < lo) lo = v;
      }
      if (hi < lo) break;
      const err = (hi + lo) * 0.5 - wc;
      y += err * tanH * Math.hypot(L.x - P.x, y - P.y, L.z - P.z);
    }
    L.y = y;
  }

  /** normalised screen y of a world point for the basis in FIT (large negative when behind the lens) */
  private ndcY(x: number, y: number, z: number, tanH: number): number {
    const dx = x - FIT[0], dy = y - FIT[1], dz = z - FIT[2];
    const zz = dx * FIT[3] + dy * FIT[4] + dz * FIT[5];
    if (zz < 0.3) return -9;
    return ((dx * FIT[9] + dy * FIT[10] + dz * FIT[11]) / zz) / tanH;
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
        this.enter(this.noPlaceT > 0.25 ? (this.pick(ctx, true, false) ?? 'master') : 'master', true);
        this.shotLen = 2.6;
      }
      return;
    }
    if (this.pin) {
      // a tool pins one shot type. It is a strong preference, not a licence to film through a post: when the pinned shot has no clear
      // placement the director covers with another shot until it has one again
      const alias: Record<string, Kind> = { hero: 'low', ringside: 'side', overhead: 'high', ots: 'close', impact: 'master', highwide: 'high', tele: 'close' };
      const want = (alias[this.pin] ?? this.pin) as Kind;
      if (!SHOTS[want]) return;
      if (this.kind === want) {
        if (this.headHidT > 0.07 || this.overT > 0.2 || this.blockedT > 0.7 || this.noPlaceT > 0.1) {
          const k = this.pick(ctx, false, false);
          if (k) {
            this.tele.fixes++;
            this.cutTag = 'pinfix';
            this.enter(k, true);
            this.shotLen = 1.6;
          }
        }
      } else if (this.shotT >= this.shotLen && this.solve(want, this.az + SHOTS[want].azOff * this.offScale, 0, 0, 0, false)) this.enter(want, true);
      return;
    }
    // a bot has stepped into the sight line of the camera on air: cut to another clear shot (a cut reads as TV, a slide does not)
    // (a head completely hidden cuts at once; a partly blocked view, as in a clinch where the bodies overlap, is given time to clear)
    if ((this.headHidT > 0.07 || this.overT > 0.2 || (this.blockedT > 0.7 && this.shotT > 1.5)) && this.noPlaceT === 0) {
      const k = this.pick(ctx, true, false, true);
      if (k) {
        const why = this.headHidT > 0.07 ? 'head' : this.overT > 0.2 ? 'over' : 'blocked';
        this.cutTag = why;
        this.tele.cutWhy[why] = (this.tele.cutWhy[why] ?? 0) + 1;
        this.tele.fixes++;
        this.enter(k, true);
        return;
      }
    }
    const minLen = Math.max(1.5, this.shotLen);
    const phaseWant = this.phaseOverride(ctx);
    const blind = this.noPlaceT > 0.25;
    if (blind) {
      const k = this.pick(ctx, true, false, true);
      if (k) {
        this.tele.cutWhy.blind = (this.tele.cutWhy.blind ?? 0) + 1;
        this.cutTag = 'blind';
        this.enter(k, true);
      } else if (this.noPlaceT > 0.5) this.flipRescue(ctx);
    } else if (this.shotT >= minLen || (phaseWant && this.shotT >= 1.5 && phaseWant !== this.kind)) {
      const next = phaseWant && phaseWant !== this.kind ? phaseWant : (this.pick(ctx) ?? null);
      // nothing that reads as a different camera is available: stay on this one a little longer rather than jump-cut
      if (next) this.enter(next, false);
      else this.shotLen = this.shotT + 1.2;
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
      case 2:
        // side dolly: a slow track along the wall
        return { kind: 'side', psi: perp + (u - 0.5) * 0.45, dAdd: 0, yAdd: 0 };
      case 3:
        // telephoto upper-body two-shot square on to the blow, a slow push
        return { kind: 'close', psi: perp + 0.1 * R.side, dAdd: 0, yAdd: 0 };
      default:
        // high boom looking down on the blow, sweeping round
        return { kind: 'high', psi: perp + (u - 0.5) * 0.7 * R.side, dAdd: 0, yAdd: 0 };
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
        // (a head leaning over the wall, i.e. a target inside the barrier slab itself, is not behind the barrier either)
        const inSlab = bz > BAR_A0 - 0.22 && bz < BAR_A1 + 0.15 && bx > -WALL_HALF && bx < WALL_HALF;
        if (!inside && !lowTarget && !inSlab && segBox(NEG_WALL_HALF, WALL_HALF, BAR_Y0, BAR_TOP, BAR_A0, BAR_A1)) { this.why = 'barrier'; return true; }
      }
      for (let k = 0; k < 8; k++) {
        const ex = tx - POST_X[k];
        const ez = tz - POST_Z[k];
        if (Math.sqrt(ex * ex + ez * ez) < POST_SKIP) continue;
        if (segPost(k)) { this.why = 'post'; return true; }
      }
    }
    // the hanging jumbotron (only the high boom looks past it)
    if (py > JUMBO_Y0 - 0.3 || ty > JUMBO_Y0 - 0.3) {
      setSeg(WSEG, px, py, pz, tx, ty, tz);
      if (segBox(-JUMBO_HALF, JUMBO_HALF, JUMBO_Y0, JUMBO_Y1, -JUMBO_HALF, JUMBO_HALF)) { this.why = 'rig'; return true; }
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
  private cameraOk(P: Vector3, L: Vector3, reg: Region): boolean {
    const r = hyp2(P.x, P.z);
    if (r > R_MAX) return this.no('rmax');
    if (reg === 0) {
      if (r < R_OUT_MIN || P.y < OUT_MIN_Y || P.y > OUT_MAX_Y) return this.no('region');
    } else if (reg === 1) {
      if (r > R_IN_MAX || P.y < IN_MIN_Y || P.y > IN_MAX_Y) return this.no('region');
    } else if (P.y < HIGH_MIN_Y || P.y > HIGH_MAX_Y || Math.max(Math.abs(P.x), Math.abs(P.z)) < JUMBO_CLEAR) return this.no('region');
    for (const f of [this.fa, this.fb]) {
      if (reg === 2) {
        // up on the boom a bot can be right below the lens: keep a real 3D distance
        const dy = P.y - Math.max(0.3, f.hy);
        if (Math.sqrt((P.x - f.x) * (P.x - f.x) + (P.z - f.z) * (P.z - f.z) + dy * dy) < 4.2) return this.no('near');
        continue;
      }
      const d = hyp2(P.x - f.x, P.z - f.z);
      if (d < (reg === 0 ? MIN_FOLLOW_DIST : 2.6)) return this.no('near');
      setSeg(PSEG, P.x, P.y, P.z, P.x, P.y, P.z);
      setSeg(BSEG, f.x, 0, f.z, f.hx, Math.max(0.3, f.hy) + 0.1, f.hz);
      if (segSegDist(PSEG, BSEG) < (reg === 0 ? 1.0 : 1.4)) return this.no('near');
    }
    // a post (or its LED mast) close to the lens or planted in the middle of the picture in front of the subject (posts that merely
    // cross the rays to the bodies are caught by the ray test)
    let fx = L.x - P.x;
    let fz = L.z - P.z;
    const fl = Math.sqrt(fx * fx + fz * fz) || 1;
    fx /= fl;
    fz /= fl;
    if (reg !== 2) {
      for (let k = 0; k < 8; k++) {
        const dx = POST_X[k] - P.x;
        const dz = POST_Z[k] - P.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        // (strict placements keep a post out of the foreground: a big dark column at the edge of the picture reads as a mistake)
        if (dist < (reg === 0 ? (this.relax === 0 ? 2.2 : this.relax === 1 ? 1.5 : 1.0) : 1.0)) return this.no('post');
        if (dist < Math.min(3.6, fl - 0.8)) {
          const cosA = (dx * fx + dz * fz) / dist;
          if (cosA > 0 && Math.acos(clamp(cosA, -1, 1)) < 0.17) return this.no('postFrame');
        }
      }
    }
    // end-on views stack one bot behind the other: keep at least ~25 degrees off the fighters' line (from above it matters less)
    const ux = this.fb.x - this.fa.x;
    const uz = this.fb.z - this.fa.z;
    const ul = Math.sqrt(ux * ux + uz * uz);
    if (ul > 0.8) {
      const cross = Math.abs(fx * (uz / ul) - fz * (ux / ul));
      if (cross < (reg === 2 ? 0.22 : 0.42)) return this.no('endOn');
    }
    return true;
  }

  /** is `P` a clear camera position for aiming at `L`? */
  private clearAt(P: Vector3, L: Vector3, reg: Region): boolean {
    if (!this.cameraOk(P, L, reg)) return false;
    // strict: +-0.5 m sight lines now and where the bodies are heading; looser levels are the fallback for entangled fighters
    return this.visible(P, RELAX_W[this.relax], this.relax < 2) || this.no('ray:' + this.why);
  }

  /** candidate rejected (the reason tag is documentation only: nothing is allocated or counted in the hot loop) */
  private no(why: string): false {
    if (this.dbg) this.dbg[this.solving + ':' + why] = (this.dbg[this.solving + ':' + why] ?? 0) + 1;
    return false;
  }
  /** tools: when set, counts why candidate placements were rejected, per shot kind (`master:near`, `high:ray` ...) */
  dbg: Record<string, number> | null = null;
  private solving = '';
  private tag = '';
  /** placement strictness: 0 strict .. 2 loosest (see RELAX_W) */
  private relax = 0;

  /**
   * Find the placement for a shot: start at the nominal azimuth / distance / height, then slide along the arena (and back off / up) to the
   * nearest spot with no occluder. The last solution is tried first so the camera does not flip between neighbours. Returns false when
   * nothing clear exists (the director cuts to another shot). `wide` (pinned shots, replays) widens the azimuth sweep to the whole line side.
   */
  private solve(kind: Kind, psi0: number, dAdd: number, yAdd: number, maxRelax: number, commit = true, focusDown: BcFighter | null = null): boolean {
    for (let lv = 0; lv <= maxRelax; lv++) {
      this.relax = lv;
      if (this.solveAt(kind, psi0, dAdd, yAdd, commit, focusDown)) {
        this.relax = 0;
        return true;
      }
    }
    this.relax = 0;
    return false;
  }

  private solveAt(kind: Kind, psi0: number, dAdd: number, yAdd: number, commit: boolean, focusDown: BcFighter | null): boolean {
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
    const ly = clamp(top * sp.aim + (sp.reg === 0 ? 0.12 : 0.0), 0.5, 2.0);
    const mode = FIT_MODE;
    FIT_MODE = sp.crop ? 1 : 0;
    this.solving = this.tag + kind;
    const tryAt = (psi: number, D: number, y: number): boolean => {
      P.set(this.mx + Math.sin(psi) * D, y, this.mz + Math.cos(psi) * D);
      let r = hyp2(P.x, P.z);
      if (sp.reg === 0) {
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
      } else if (sp.reg === 2) {
        if (r > R_MAX - 0.05) {
          P.x *= (R_MAX - 0.05) / r;
          P.z *= (R_MAX - 0.05) / r;
        }
      } else if (r > R_IN_MAX - 0.05) {
        P.x *= (R_IN_MAX - 0.05) / r;
        P.z *= (R_IN_MAX - 0.05) / r;
      }
      r = hyp2(P.x, P.z);
      L.set(ax, ly, az);
      if (!this.clearAt(P, L, sp.reg)) return false;
      // a shot that would need a much wider lens than its own is not a good shot from here
      if (this.fitFov(P, L, this.fa, this.fb, this.aspect) > sp.fovMax + (kind === 'master' ? 14 : 6)) return this.no('fov');
      return true;
    };
    const D0 = sp.D + dAdd;
    const y0 = sp.y + yAdd;
    const dA = sp.dAdd;
    const yA = sp.yAdd;
    const sweep = this.wide ? DPSI_WIDE : DPSI;
    let found = false;
    // last solution first
    const ds = this.lastDI < dA.length ? dA[this.lastDI] : 0;
    const ys = this.lastYI < yA.length ? yA[this.lastYI] : 0;
    if (commit && this.lastPsiI < sweep.length && tryAt(psi0 + sweep[this.lastPsiI], D0 + ds, y0 + ys)) found = true;
    for (let i = 0; i < sweep.length && !found; i++) {
      for (let yi = 0; yi < yA.length && !found; yi++) {
        for (let di = 0; di < dA.length; di++) {
          if (tryAt(psi0 + sweep[i], D0 + dA[di], y0 + yA[yi])) {
            if (commit) {
              this.lastPsiI = i;
              this.lastDI = di;
              this.lastYI = yi;
            }
            found = true;
            break;
          }
        }
      }
    }
    FIT_MODE = mode;
    this.place.ok = found;
    return found;
  }

  /**
   * For the scripted cameras (stretcher): is the sight line from (px, py, pz) to (tx, ty, tz) clear of the ring wall, the energy barrier,
   * the corner posts and the hanging rig? (no fighter is considered)
   */
  clearSight(px: number, py: number, pz: number, tx: number, ty: number, tz: number): boolean {
    setSeg(SEG, px, py, pz, tx, ty, tz);
    return !this.blockedSeg(FAR, false);
  }

  /** horizontal distance from (px, pz) to the nearest corner post (the scripted cameras keep clear of them) */
  postClearance(px: number, pz: number): number {
    let m = 99;
    for (let k = 0; k < 8; k++) m = Math.min(m, Math.hypot(px - POST_X[k], pz - POST_Z[k]));
    return m;
  }

  /** the camera basis for lens P aimed at L (written to FIT) */
  private setBasis(P: Vector3, L: Vector3, aspect: number): void {
    _fw.subVectors(L, P).normalize();
    _up.set(0, 1, 0);
    _right.crossVectors(_fw, _up).normalize();
    _up.crossVectors(_right, _fw);
    FIT[0] = P.x; FIT[1] = P.y; FIT[2] = P.z;
    FIT[3] = _fw.x; FIT[4] = _fw.y; FIT[5] = _fw.z;
    FIT[6] = _right.x; FIT[7] = _right.y; FIT[8] = _right.z;
    FIT[9] = _up.x; FIT[10] = _up.y; FIT[11] = _up.z;
    FIT[12] = aspect;
  }

  /** vertical field of view (deg) at which the fitted bodies (FIT_MODE) sit inside the HUD-safe window from this camera */
  private fitFov(P: Vector3, L: Vector3, a: BcFighter, b: BcFighter, aspect: number): number {
    this.setBasis(P, L, aspect);
    FIT[13] = 0.18;
    if (FIT_MODE === 2) {
      if (FIT_MASK & 1) fitBody(a);
      if (FIT_MASK & 2) fitBody(b);
      fitPoint(IMP[0], IMP[1], IMP[2]);
    } else {
      fitBody(a);
      fitBody(b);
    }
    return (2 * Math.atan(FIT[13]) * 180) / Math.PI;
  }
}
