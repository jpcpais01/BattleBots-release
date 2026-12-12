/**
 * Moves as data (DESIGN 6.2): phases anticipation -> active -> recovery, each a segment that eases the
 * pose channels to a target pose; plus root motion, hitbox source, damage/knockback, cancel windows,
 * invulnerability frames and FX/sound cues. `compileMove` turns the authoring format into per-channel
 * keyframe tracks; `MoveRunner` plays one without allocating.
 */
import { clamp, ease, E } from './curves';
import { applySparse, ch, compileSparse, GUARD, NCH, type CompiledSparse, type Pose, type SparsePose } from './pose';

export type HitSrc = 'fist0' | 'fist1' | 'foot0' | 'foot1' | 'shoulder0' | 'shoulder1';
export type PartTarget = 'head' | 'chest' | 'core' | 'legs' | 'arms';
export type MoveKind = 'strike' | 'defense' | 'dodge' | 'react' | 'taunt' | 'special' | 'victory' | 'misc';
export type InputBtn = 'jab' | 'heavy' | 'kick' | 'special' | 'dodge' | 'block';
export type Phase = 0 | 1 | 2; // anticipation / active / recovery

export interface SegDef {
  /** 0 anticipation, 1 active, 2 recovery */
  ph: Phase;
  /** base seconds (scaled by attack speed at runtime) */
  dur: number;
  /** easing of the transition INTO this segment's pose */
  ease: number;
  /** channels not listed return to the guard value by the end of the segment */
  pose: SparsePose;
}

export interface HitDef {
  src: HitSrc;
  /** base damage before power/crit/armor */
  dmg: number;
  /** 0..1.5: drives hit-stop, shake, spark size, haptics */
  force: number;
  /** knockback speed (m/s) */
  kb: number;
  /** poise damage (stagger/knockdown resistance) */
  poise: number;
  /** hit stun seconds on a clean hit */
  stun: number;
  height: 'high' | 'mid' | 'low';
  /** preferred target parts, best first (IK aims at the first one that is attached) */
  aim: PartTarget[];
  /** 0..1: chance-free knockdown when poise is broken (heavier = more likely) */
  knock?: number;
  /** hit sphere radius multiplier */
  radius?: number;
  /** multi-hit interval in seconds (0 = single) */
  multi?: number;
  /** bleed damage per second applied to the part hit */
  dot?: number;
  /** stun seconds (Tesla) */
  zap?: number;
  /** extra damage multiplier vs the head */
  headBonus?: number;
  /** special id */
  special?: string;
  /** pushes the victim hard (piston) */
  slam?: boolean;
  /** a two-handed shove: no real damage, the victim always staggers back (clinch break) */
  push?: boolean;
  /** grabs the victim (clinch): both fighters lock up instead of the victim taking damage */
  grab?: boolean;
}

export interface RootKey {
  t0: number;
  t1: number;
  /** displacement in the fighter frame: z toward the opponent, x toward the fighter's left */
  z?: number;
  x?: number;
  ease: number;
}

export interface CancelDef {
  from: number;
  to: number;
  chain: Partial<Record<InputBtn, string>>;
  /** replaces chain.heavy when the stick pushes toward the opponent */
  heavyFwd?: string;
  /** only when the move connected */
  onHit?: boolean;
  /** extra move ids the brain may chain into inside the window (on top of `chain`) */
  also?: string[];
}

export interface CueDef {
  t: number;
  type: 'whoosh' | 'servo' | 'stomp' | 'spark' | 'fx' | 'sfx';
  arg?: number;
  name?: string;
}

export interface MoveDef {
  id: string;
  kind: MoveKind;
  segs: SegDef[];
  start?: SparsePose;
  hit?: HitDef;
  root?: RootKey[];
  cancel?: CancelDef;
  cues?: CueDef[];
  /** timeline pauses after this segment index while the hold input is down (block) */
  holdAfter?: number;
  loop?: boolean;
  /** looping move whose first key equals its last pose (no snap back to the guard pose at the loop seam) */
  seamless?: boolean;
  /** crossfade from the current pose (seconds) */
  blendIn?: number;
  energy?: number;
  cooldown?: number;
  /** arm index (0 lead / 1 rear) this move needs; a missing arm swaps in a shoulder check */
  arm?: 0 | 1;
  leg?: 0 | 1;
  /** invulnerability window in base seconds */
  iframes?: [number, number];
  /** blocking window (base seconds from move start) */
  guard?: [number, number];
  /** parry window (Bulwark special, or the hand-slap deflect) */
  parry?: [number, number];
  /** attacker move ids this move's invulnerability window avoids (slip: straight punches, duck: hooks / kicks); undefined = everything */
  evades?: string[];
  /** fraction of the normal chip damage that goes through while this guard is up (cover-up absorbs more) */
  blockMul?: number;
  /** looks like a strike to the opponent's brain but never hits (feint) */
  feint?: boolean;
  /** locomotion speed multiplier while playing */
  moveMul?: number;
  /** root-motion z of this dash move is scaled at start so it ends at fist range of the opponent (value = the authored full travel in metres) */
  lunge?: number;
  /** facing does not follow the opponent while playing */
  noTurn?: boolean;
  /** free body (falls, lying): legs and pelvis are driven by the pose */
  freeBody?: boolean;
  /** how the fighter slides when the move ends in a lunge: facing tracking rate multiplier */
  turnMul?: number;
  /** which input starts it (used by AI + replacement logic) */
  input?: InputBtn;
  /** no kinetic-chain lead on the body channels */
  noLead?: boolean;
}

export interface CompiledMove {
  def: MoveDef;
  id: string;
  total: number;
  segEnd: Float32Array;
  actStart: number;
  actEnd: number;
  /** channel index per track */
  trackCh: Int16Array;
  /** key offset/count per track into the shared key arrays */
  trackOff: Int32Array;
  trackN: Int32Array;
  keyT: Float32Array;
  keyV: Float32Array;
  keyE: Uint8Array;
  /** per-key tangent (value per second) for E.spline segments: monotone cubic (PCHIP), so multi-key arcs have continuous velocity through every key */
  keyM: Float32Array;
  /** per-track time lead (base seconds): a strike's kinetic chain: hips fire first, then the spine and chest, then the arm, the wrist and the head trail */
  trackLead: Float32Array;
  startSparse: CompiledSparse | null;
  holdT: number;
  /** tracks resampled at BAKE_HZ and smoothed (see bakeMove); null = sample the keys directly */
  baked: Float32Array | null;
  bakedN: number;
  hasHand: boolean;
}

/**
 * Kinetic chain (DESIGN 6.2 overlapping action): in a strike the pelvis starts and finishes its motion a few hundredths of a second BEFORE the
 * spine, the spine before the chest, the chest before the arm; the wrist and the head lag. The arm (hit window) stays on the move's own clock.
 * Lead in base seconds per channel group; only strikes / specials use it.
 */
const LEAD_BY_NAME: Record<string, number> = {
  pYaw: 0.045, pPitch: 0.04, pRoll: 0.04, pDrop: 0.04, pX: 0.035, pZ: 0.03,
  sYaw: 0.026, sPitch: 0.026, sRoll: 0.026, cYaw: 0.012, cPitch: 0.012, cRoll: 0.012,
  nPitch: -0.016, nYaw: -0.016, nRoll: -0.016,
  awp0: -0.014, awp1: -0.014, awr0: -0.01, awr1: -0.01,
  hl0: 0.05, hl1: 0.05, fv0: 0.035, fv1: 0.035,
};
const LEAD_CH = new Map<number, number>(Object.entries(LEAD_BY_NAME).map(([k, v]) => [ch(k), v]));

export function compileMove(def: MoveDef): CompiledMove {
  const segs = def.segs;
  const segEnd = new Float32Array(segs.length);
  let t = 0;
  let actStart = Infinity;
  let actEnd = 0;
  segs.forEach((s, i) => {
    if (s.ph === 1) {
      actStart = Math.min(actStart, t);
      actEnd = Math.max(actEnd, t + s.dur);
    }
    t += s.dur;
    segEnd[i] = t;
  });
  if (actStart === Infinity) actStart = actEnd = 0;
  const startPose: Record<number, number> = {};
  if (def.start) for (const k of Object.keys(def.start)) startPose[ch(k)] = def.start[k];
  // channels touched by any segment
  const touched = new Set<number>(Object.keys(startPose).map(Number));
  const segCh: Array<Map<number, number>> = segs.map((s) => {
    const m = new Map<number, number>();
    for (const k of Object.keys(s.pose)) {
      const c = ch(k);
      m.set(c, s.pose[k]);
      touched.add(c);
    }
    return m;
  });
  const chans = Array.from(touched).sort((a, b) => a - b);
  const keyT: number[] = [];
  const keyV: number[] = [];
  const keyE: number[] = [];
  const trackOff = new Int32Array(chans.length);
  const trackN = new Int32Array(chans.length);
  chans.forEach((c, ti) => {
    trackOff[ti] = keyT.length;
    keyT.push(0);
    keyV.push(def.seamless ? (segCh[segs.length - 1].get(c) ?? GUARD[c]) : (startPose[c] ?? GUARD[c]));
    keyE.push(0);
    segs.forEach((s, si) => {
      keyT.push(segEnd[si]);
      keyV.push(segCh[si].get(c) ?? GUARD[c]);
      keyE.push(s.ease);
    });
    trackN[ti] = segs.length + 1;
  });
  const keyMa = new Float32Array(keyT.length);
  chans.forEach((_c, ti) => {
    const o = trackOff[ti];
    const n = trackN[ti];
    const d = (j: number): number => {
      const h = keyT[o + j + 1] - keyT[o + j];
      return h > 1e-6 ? (keyV[o + j + 1] - keyV[o + j]) / h : 0;
    };
    for (let j = 1; j < n - 1; j++) {
      const h0 = keyT[o + j] - keyT[o + j - 1];
      const h1 = keyT[o + j + 1] - keyT[o + j];
      const d0 = d(j - 1);
      const d1 = d(j);
      if (h0 < 1e-6 || h1 < 1e-6 || d0 * d1 <= 0) keyMa[o + j] = 0;
      else {
        const w1 = 2 * h1 + h0;
        const w2 = h1 + 2 * h0;
        keyMa[o + j] = (w1 + w2) / (w1 / d0 + w2 / d1);
      }
    }
    // ends: zero velocity (the move starts from / settles into a rest pose; the animator crossfades the entry)
    keyMa[o] = 0;
    keyMa[o + n - 1] = 0;
  });
  const useLead = (def.kind === 'strike' || def.kind === 'special') && !def.noLead;
  const trackLead = new Float32Array(chans.length);
  // a kick's hips can only lead a little: the kicking foot is aimed in root space and the thigh has to absorb every degree the pelvis gets ahead
  const kickMove = chans.includes(ch('fw0')) || chans.includes(ch('fw1'));
  if (useLead) chans.forEach((c, ti) => (trackLead[ti] = (LEAD_CH.get(c) ?? 0) * (kickMove ? 0.18 : 1)));
  const cm: CompiledMove = {
    def,
    id: def.id,
    keyM: keyMa,
    trackLead,
    total: t,
    segEnd,
    actStart,
    actEnd,
    trackCh: Int16Array.from(chans),
    trackOff,
    trackN,
    keyT: Float32Array.from(keyT),
    keyV: Float32Array.from(keyV),
    keyE: Uint8Array.from(keyE),
    startSparse: def.start ? compileSparse(def.start) : null,
    holdT: def.holdAfter !== undefined ? segEnd[def.holdAfter] : -1,
    hasHand: chans.includes(ch('hand0')) || chans.includes(ch('hand1')),
    baked: null,
    bakedN: 0,
  };
  if (SMOOTH_MOVES) bakeMove(cm);
  return cm;
}

/** debug switch (tools compare raw vs smoothed key motion): `?rawmoves=1` */
export const SMOOTH_MOVES = typeof location === 'undefined' || !/[?&]rawmoves=1/.test(location.search);

/** value of track `i` at key time `tt` straight from the authored keys */
function rawTrack(cm: CompiledMove, i: number, tt: number): number {
  const { trackOff, trackN, keyT, keyV, keyE, keyM } = cm;
  const o = trackOff[i];
  const n = trackN[i];
  if (tt >= keyT[o + n - 1]) return keyV[o + n - 1];
  let j = 0;
  const tc = tt < 0 ? 0 : tt;
  while (j < n - 2 && tc >= keyT[o + j + 1]) j++;
  const t0 = keyT[o + j];
  const t1 = keyT[o + j + 1];
  const u = t1 > t0 ? (tc - t0) / (t1 - t0) : 1;
  const a = keyV[o + j];
  if (keyE[o + j + 1] === E.spline) {
    const hh = t1 - t0;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * hh * keyM[o + j] + (-2 * u3 + 3 * u2) * keyV[o + j + 1] + (u3 - u2) * hh * keyM[o + j + 1];
  }
  return a + (keyV[o + j + 1] - a) * ease(keyE[o + j + 1], u);
}

export const BAKE_HZ = 120;
/** channels that are codes or switches, never blurred */
const NO_SMOOTH = new Set<number>([ch('hand0'), ch('hand1'), ch('free')]);

/**
 * Natural motion through the key poses: every authored segment eases into its key and most eases arrive at rest, so a raw move stops dead
 * at each key and restarts with a velocity jump (the "pose to pose" robot look). The tracks are resampled and run through a zero-phase
 * gaussian (a few hundredths of a second wide, tighter for strikes so they keep their snap): the body now flows through the keys with
 * continuous velocity, the timing (hit window, cues, root motion) is unchanged. A hold point (block, lying count) splits the smoothing so the
 * held pose is exact; looping moves wrap.
 */
function bakeMove(cm: CompiledMove): void {
  const def = cm.def;
  const sigma = def.kind === 'strike' || def.kind === 'special' ? 0.016 : def.kind === 'react' ? 0.022 : def.kind === 'dodge' || def.kind === 'defense' ? 0.02 : 0.026;
  const nS = Math.max(2, Math.ceil(cm.total * BAKE_HZ) + 1);
  const nT = cm.trackCh.length;
  const out = new Float32Array(nT * nS);
  const raw = new Float32Array(nS);
  const rad = Math.ceil(sigma * 3 * BAKE_HZ);
  const w = new Float32Array(2 * rad + 1);
  let ws = 0;
  for (let k = -rad; k <= rad; k++) {
    const x = k / BAKE_HZ / sigma;
    w[k + rad] = Math.exp(-0.5 * x * x);
    ws += w[k + rad];
  }
  for (let k = 0; k < w.length; k++) w[k] /= ws;
  const holdS = cm.holdT >= 0 ? Math.round(cm.holdT * BAKE_HZ) : -1;
  const loop = !!def.loop && !!def.seamless;
  for (let i = 0; i < nT; i++) {
    for (let k = 0; k < nS; k++) raw[k] = rawTrack(cm, i, Math.min(cm.total, k / BAKE_HZ));
    const o = i * nS;
    if (NO_SMOOTH.has(cm.trackCh[i])) {
      out.set(raw, o);
      continue;
    }
    for (let k = 0; k < nS; k++) {
      // the window never crosses the hold point; outside the timeline the end values hold (or wrap for loops)
      const lo = holdS >= 0 && k > holdS ? holdS : 0;
      const hi = holdS >= 0 && k <= holdS ? holdS : nS - 1;
      let acc = 0;
      for (let q = -rad; q <= rad; q++) {
        let m = k + q;
        if (loop) m = ((m % (nS - 1)) + (nS - 1)) % (nS - 1);
        else m = m < lo ? lo : m > hi ? hi : m;
        acc += raw[m] * w[q + rad];
      }
      out[o + k] = acc;
    }
    // the very ends stay exact (the move starts from / settles into the authored rest poses)
    if (!loop) {
      out[o] = raw[0];
      out[o + nS - 1] = raw[nS - 1];
      if (holdS >= 0) out[o + holdS] = raw[holdS];
    }
  }
  cm.baked = out;
  cm.bakedN = nS;
}

/** Write the move's pose at base time `t` into `out` (only the channels the move touches). */
export function sampleMove(cm: CompiledMove, t: number, out: Pose, weight = 1): void {
  const { trackCh, trackLead, baked, bakedN } = cm;
  for (let i = 0; i < trackCh.length; i++) {
    const tt = t + trackLead[i];
    let v: number;
    if (baked) {
      let f = (tt < 0 ? 0 : tt > cm.total ? cm.total : tt) * BAKE_HZ;
      if (f > bakedN - 1) f = bakedN - 1;
      const k = f | 0;
      const o = i * bakedN + k;
      v = k >= bakedN - 1 ? baked[o] : baked[o] + (baked[o + 1] - baked[o]) * (f - k);
    } else v = rawTrack(cm, i, tt);
    const c = trackCh[i];
    out[c] = weight >= 1 ? v : out[c] + (v - out[c]) * weight;
  }
}

/** Displacement along an axis (z or x) accumulated by time `t`. */
export function rootAt(keys: RootKey[] | undefined, t: number, axis: 'z' | 'x'): number {
  if (!keys) return 0;
  let d = 0;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const dist = axis === 'z' ? k.z : k.x;
    if (!dist) continue;
    if (t <= k.t0) continue;
    d += dist * (t >= k.t1 ? 1 : ease(k.ease, (t - k.t0) / (k.t1 - k.t0)));
  }
  return d;
}

export class MoveRunner {
  cm: CompiledMove | null = null;
  /** base-time position along the timeline */
  t = 0;
  prevT = 0;
  speed = 1;
  /** paused at the hold point */
  holding = false;
  /** hold input currently down */
  holdInput = false;
  done = true;
  hitConnected = false;
  /** how many hit windows have run (multi-hit bookkeeping) */
  hitCount = 0;
  lastHitT = -1;
  /** elapsed real time inside the move (for timeouts) */
  elapsed = 0;
  /** increments on every start(): lets the animator detect a new move */
  serial = 0;
  /** per-play amplitude of the body motion (no two jabs are the same): 1 = as authored */
  amp = 1;

  start(cm: CompiledMove, speed = 1): void {
    this.cm = cm;
    this.serial++;
    this.t = 0;
    this.prevT = 0;
    this.speed = speed;
    this.holding = false;
    this.holdInput = false;
    this.done = false;
    this.hitConnected = false;
    this.hitCount = 0;
    this.lastHitT = -1;
    this.elapsed = 0;
    this.amp = 1;
  }

  stop(): void {
    this.cm = null;
    this.done = true;
    this.holding = false;
  }

  get phase(): Phase {
    const cm = this.cm;
    if (!cm) return 2;
    if (this.t < cm.actStart) return 0;
    if (this.t < cm.actEnd) return 1;
    return 2;
  }

  /** inside the hit window */
  get active(): boolean {
    const cm = this.cm;
    return !!cm && cm.actEnd > cm.actStart && this.t >= cm.actStart && this.t < cm.actEnd;
  }

  /** progress 0..1 of the whole move */
  get progress(): number {
    return this.cm ? clamp(this.t / this.cm.total, 0, 1) : 1;
  }

  /** advance by dt real sim seconds; returns true when the move finished this step */
  advance(dt: number, onCue?: (c: CueDef) => void): boolean {
    const cm = this.cm;
    if (!cm || this.done) return false;
    this.elapsed += dt;
    this.prevT = this.t;
    // attack speed mostly shortens wind-up and recovery: the active (travel) phase only gets the square root of it,
    // so fast fighters do not turn their strikes into per-frame teleports
    const inAct = cm.actEnd > cm.actStart && this.t >= cm.actStart - 1e-6 && this.t < cm.actEnd;
    const sp = inAct && this.speed > 1 ? Math.sqrt(this.speed) : this.speed;
    let nt = this.t + dt * sp;
    if (cm.holdT >= 0 && this.t < cm.holdT + 1e-6 && nt >= cm.holdT && this.holdInput) {
      nt = cm.holdT;
      this.holding = true;
    } else if (this.holding) {
      if (this.holdInput) nt = cm.holdT;
      else this.holding = false;
    }
    this.t = nt;
    if (onCue && cm.def.cues) {
      const cues = cm.def.cues;
      for (let i = 0; i < cues.length; i++) if (cues[i].t > this.prevT && cues[i].t <= nt) onCue(cues[i]);
    }
    if (nt >= cm.total - 1e-6 && !this.holding) {
      if (cm.def.loop) {
        this.t = 0;
        this.prevT = 0;
      } else {
        this.done = true;
        return true;
      }
    }
    return false;
  }

  sample(out: Pose): void {
    if (this.cm) sampleMove(this.cm, this.t, out);
  }

  rootZ(t = this.t): number {
    return this.cm ? rootAt(this.cm.def.root, t, 'z') : 0;
  }
  rootX(t = this.t): number {
    return this.cm ? rootAt(this.cm.def.root, t, 'x') : 0;
  }
}

export { E, NCH, applySparse };
