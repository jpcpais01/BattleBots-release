/**
 * Pose channels (DESIGN 6.2): a pose is a flat Float32Array of normalized, proportion independent
 * channels. Angles are radians in the ORTHODOX convention (yaw > 0 turns toward the fighter's left);
 * the animator mirrors them for southpaw stances. Hand/foot targets are in units of arm length / leg
 * length so a pose authored once works on every bot.
 *
 * Arms/legs are addressed by index: 0 = LEAD side, 1 = REAR side (lead = the side whose shoulder/foot
 * is forward in the guard). The animator maps lead/rear onto left/right.
 */

export const REGION = {
  PELVIS: 1,
  SPINE: 2,
  HEAD: 4,
  ARM0: 8,
  ARM1: 16,
  LEG0: 32,
  LEG1: 64,
  ARMS: 8 | 16,
  LEGS: 32 | 64,
  UPPER: 2 | 4 | 8 | 16,
  ALL: 127,
} as const;

interface ChDef {
  name: string;
  guard: number;
  region: number;
}

const defs: ChDef[] = [];
const def = (name: string, guard: number, region: number): void => {
  defs.push({ name, guard, region });
};

const P = REGION.PELVIS, S = REGION.SPINE, H = REGION.HEAD;
// ---- body --------------------------------------------------------------------------------------
def('pYaw', -0.22, P); // pelvis yaw relative to facing
def('pPitch', 0.0, P);
def('pRoll', 0.0, P);
def('pDrop', 0.05, P); // crouch (units of leg length, + lowers the pelvis)
def('pX', 0, P); // pelvis offset (units of leg length), x outward-left
def('pY', 0, P); // absolute pelvis height above the floor (units of leg length) when `free` = 1
def('pZ', 0, P);
def('free', 0, P | REGION.LEGS); // 1 = body is free (no planted-feet solve): falls, lying poses
def('sYaw', -0.2, S); // spine + chest twist relative to the pelvis
def('sPitch', 0.12, S);
def('sRoll', 0, S);
def('cYaw', 0, S); // extra chest only
def('cPitch', 0, S);
def('cRoll', 0, S);
def('nPitch', 0.1, H); // head offsets on top of the look-at tracking
def('nYaw', 0, H);
def('nRoll', 0, H);
def('look', 1, H); // weight of the look-at-opponent head tracking
// ---- arms (0 lead / 1 rear) ----------------------------------------------------------------------
const armDef = (i: 0 | 1, g: { ax: number; ay: number; az: number; aex: number; aey: number; awp: number; awr: number }): void => {
  const r = i === 0 ? REGION.ARM0 : REGION.ARM1;
  def(`ax${i}`, g.ax, r); // hand lateral offset from the chest midline, units of arm length, + = outward
  def(`ay${i}`, g.ay, r); // hand height relative to the shoulder, units of arm length
  def(`az${i}`, g.az, r); // hand forward of the shoulder plane, units of arm length
  def(`aex${i}`, g.aex, r); // elbow pole: outward component
  def(`aey${i}`, g.aey, r); // elbow pole: vertical component (-1 down)
  def(`awp${i}`, g.awp, r); // wrist flex (rad)
  def(`awr${i}`, g.awr, r); // wrist roll about the forearm axis (rad, + = palm turns toward the body for the lead arm in orthodox)
  def(`aim${i}`, 0, r); // 0..1 blend toward the attack-aim target
  def(`hand${i}`, 0, r); // hand shape (0 fist, 1 open, 2 point, 3 thumbs up, 4 peace, 5 relaxed)
  def(`aw${i}`, 0, r); // arm limp amount: 0 normal, 1 dead arm hanging
};
armDef(0, { ax: 0.27, ay: 0.1, az: 0.46, aex: 0.35, aey: -1, awp: 0.0, awr: 0.0 });
armDef(1, { ax: 0.14, ay: 0.17, az: 0.3, aex: 0.25, aey: -1, awp: 0.0, awr: 0.0 });
// ---- legs (0 lead / 1 rear). Free-foot targets are in root space (x outward from the midline, y above floor, z forward)
const legDef = (i: 0 | 1): void => {
  const r = i === 0 ? REGION.LEG0 : REGION.LEG1;
  def(`fx${i}`, 0, r);
  def(`fy${i}`, 0, r);
  def(`fz${i}`, 0, r);
  def(`fw${i}`, 0, r); // 0 = locomotion owns the foot (planted/stepping), 1 = pose owns the foot
  def(`fp${i}`, 0, r); // foot pitch (rad, + toes down)
  def(`fk${i}`, 0.15, r); // knee pole: outward component
  def(`fv${i}`, 0, r); // pivot: planted foot yaw follows this fraction of the pelvis twist
  def(`faim${i}`, 0, r); // aim blend toward the kick target
  def(`hl${i}`, 0, r); // heel raise of a planted foot (rad): the toes stay put, the ankle rises (boxer bounce, cross pivot)
};
legDef(0);
legDef(1);

export const NCH = defs.length;
export const CH: Record<string, number> = {};
export const CH_REGION = new Int32Array(NCH);
export const GUARD = new Float32Array(NCH);
export const CH_NAMES: string[] = [];
defs.forEach((d, i) => {
  CH[d.name] = i;
  CH_REGION[i] = d.region;
  GUARD[i] = d.guard;
  CH_NAMES.push(d.name);
});

/** paired channels by side index: CHI.ax[1] === CH.ax1 (the animator reads these every frame; building `ax${i}` keys allocated strings) */
export const CHI: Record<string, [number, number]> = {};
for (const n of CH_NAMES) {
  const m = /^(.*)([01])$/.exec(n);
  if (m) (CHI[m[1]] ??= [-1, -1])[+m[2]] = CH[n];
}

export type ChannelName = string;
export type SparsePose = Record<ChannelName, number>;

export function ch(name: string): number {
  const i = CH[name];
  if (i === undefined) throw new Error(`unknown pose channel "${name}"`);
  return i;
}

export type Pose = Float32Array;
export function makePose(): Pose {
  const p = new Float32Array(NCH);
  p.set(GUARD);
  return p;
}

// ---- masks ----------------------------------------------------------------------------------------------

/** Per-channel weight mask compiled from per-region weights. */
export class PoseMask {
  readonly w = new Float32Array(NCH);
  constructor(regionWeights: Partial<Record<keyof typeof REGION, number>> | number = 1) {
    this.set(regionWeights);
  }
  set(rw: Partial<Record<keyof typeof REGION, number>> | number): this {
    const bits: Array<[number, keyof typeof REGION]> = [
      [REGION.PELVIS, 'PELVIS'], [REGION.SPINE, 'SPINE'], [REGION.HEAD, 'HEAD'], [REGION.ARM0, 'ARM0'], [REGION.ARM1, 'ARM1'], [REGION.LEG0, 'LEG0'], [REGION.LEG1, 'LEG1'],
    ];
    for (let i = 0; i < NCH; i++) {
      let w = 0;
      if (typeof rw === 'number') w = rw;
      else {
        // composite keys (ARMS, LEGS, UPPER, ALL) apply first, specific regions override
        if (rw.ALL !== undefined) w = rw.ALL;
        if (rw.UPPER !== undefined && (CH_REGION[i] & REGION.UPPER) === CH_REGION[i] && CH_REGION[i] !== 0) w = rw.UPPER;
        if (rw.ARMS !== undefined && (CH_REGION[i] & REGION.ARMS) && !(CH_REGION[i] & ~REGION.ARMS)) w = rw.ARMS;
        if (rw.LEGS !== undefined && (CH_REGION[i] & REGION.LEGS)) w = rw.LEGS;
        for (const [bit, key] of bits) if ((CH_REGION[i] & bit) && rw[key] !== undefined) w = rw[key]!;
      }
      this.w[i] = w;
    }
    return this;
  }
}

/**
 * Pose blender: out = lerp(a, b, t * mask). `out` may alias `a`. Hand-shape channels are discrete and
 * switch at t*mask >= 0.5. Allocation free.
 */
export function blendPose(out: Pose, a: Pose, b: Pose, t: number, mask?: PoseMask): void {
  const w = mask ? mask.w : null;
  for (let i = 0; i < NCH; i++) {
    const k = w ? w[i] * t : t;
    out[i] = a[i] + (b[i] - a[i]) * k;
  }
  // discrete hand shapes
  for (const hi of HAND_CH) {
    const k = w ? w[hi] * t : t;
    out[hi] = k >= 0.5 ? b[hi] : a[hi];
  }
}

export const HAND_CH = [CH.hand0, CH.hand1];

/** Copy `b` over `a` only where the mask is > 0 (layering an upper-body overlay onto a base pose). */
export function overlayPose(out: Pose, over: Pose, mask: PoseMask, weight = 1): void {
  for (let i = 0; i < NCH; i++) out[i] += (over[i] - out[i]) * mask.w[i] * weight;
}

export function resetPose(p: Pose): void {
  p.set(GUARD);
}

// ---- sparse authoring helpers -------------------------------------------------------------------------

/** Compile `{ pYaw: 0.4, ax0: 0.3 }` into parallel index/value arrays. */
export interface CompiledSparse {
  idx: Int16Array;
  val: Float32Array;
}
export function compileSparse(p: SparsePose): CompiledSparse {
  const keys = Object.keys(p);
  const idx = new Int16Array(keys.length);
  const val = new Float32Array(keys.length);
  keys.forEach((k, i) => {
    idx[i] = ch(k);
    val[i] = p[k];
  });
  return { idx, val };
}

export function applySparse(out: Pose, s: CompiledSparse, w = 1): void {
  for (let i = 0; i < s.idx.length; i++) out[s.idx[i]] += (s.val[i] - out[s.idx[i]]) * w;
}
