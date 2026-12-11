/**
 * Easing curves + spring-damper helpers shared by the animation, camera and FX code.
 * Easing functions are addressed by small integer ids so move tracks can store them in typed arrays.
 */

export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** frame-rate independent exponential approach (lambda = 1/seconds-ish) */
export const damp = (cur: number, target: number, lambda: number, dt: number): number => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
/** shortest signed angle difference b - a in (-PI, PI] */
export const angleDiff = (a: number, b: number): number => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** Cubic bezier easing like CSS cubic-bezier(x1,y1,x2,y2), evaluated through a 33 sample LUT (no allocation at runtime). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const N = 32;
  const lut = new Float32Array(N + 1);
  const bx = (u: number): number => 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
  const by = (u: number): number => 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  // invert x(u) with bisection per LUT sample
  for (let i = 0; i <= N; i++) {
    const x = i / N;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) * 0.5;
      if (bx(mid) < x) lo = mid;
      else hi = mid;
    }
    lut[i] = by((lo + hi) * 0.5);
  }
  return (t: number): number => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const f = t * N;
    const i = f | 0;
    return lut[i] + (lut[i + 1] - lut[i]) * (f - i);
  };
}

const outBack = (s: number) => (t: number): number => {
  const u = t - 1;
  return 1 + u * u * ((s + 1) * u + s);
};
const inBack = (s: number) => (t: number): number => t * t * ((s + 1) * t - s);

const snapOut = cubicBezier(0.08, 0.7, 0.2, 1);
const whipIn = cubicBezier(0.5, 0, 0.9, 0.35);
const punchOut = cubicBezier(0.05, 0.85, 0.25, 1.0);
const soft = cubicBezier(0.3, 0, 0.2, 1);
// velocity-limited strike curves (peak slope <= ~2.3): the active phase stays under the per-frame joint rotation budget
const ext = cubicBezier(0.35, 0.25, 0.35, 1.0); // bounded-velocity limb extension: eases in, peaks early-mid (slope ~2), long soft landing
const launch = cubicBezier(0.6, 0.0, 0.85, 0.55); // loads slowly, accelerates into the strike
const swing = cubicBezier(0.32, 0.0, 0.25, 1.0); // heavy swing: eases in, speeds up, settles
const follow = cubicBezier(0.2, 0.0, 0.2, 1.0); // follow-through glide

export const EASE_FNS: Array<(t: number) => number> = [
  (t) => t, // 0 lin
  (t) => t * t, // 1 in2
  (t) => 1 - (1 - t) * (1 - t), // 2 out2
  (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)), // 3 io2
  (t) => t * t * t, // 4 in3
  (t) => 1 - (1 - t) * (1 - t) * (1 - t), // 5 out3
  (t) => (t < 0.5 ? 4 * t * t * t : 1 - 4 * (1 - t) * (1 - t) * (1 - t)), // 6 io3
  outBack(1.2), // 7 outBack (light overshoot)
  inBack(1.6), // 8 inBack (anticipation dip)
  (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(2, -9 * t) * Math.cos((t * 10 - 0.75) * ((2 * Math.PI) / 3)) * 1.0), // 9 outElastic-ish
  snapOut, // 10 snap: fast start, soft settle (punch extension)
  whipIn, // 11 whip: slow start, fast end (wind-ups loading)
  (t) => (t >= 1 ? 1 : 0), // 12 hold (step at end)
  outBack(2.6), // 13 big overshoot
  punchOut, // 14 punch: almost instant then ease
  soft, // 15 soft in-out
  (t) => Math.sin(t * Math.PI * 0.5), // 16 sine out
  (t) => 1 - Math.cos(t * Math.PI * 0.5), // 17 sine in
  ext, // 18 extension: bounded-velocity strike launch
  launch, // 19 accelerating wind-up release
  swing, // 20 heavy swing
  follow, // 21 follow-through glide
  outBack(0.9), // 22 gentle overshoot (follow-through settle)
  (t) => 0.5 - 0.5 * Math.cos(Math.PI * t), // 23 sine in-out (peak slope 1.57: big rotations)
  (t) => t, // 24 spline: not an easing, the segment is a monotone cubic (PCHIP) through the neighbouring keys (see sampleMove)
];

export const E = {
  lin: 0, in2: 1, out2: 2, io2: 3, in3: 4, out3: 5, io3: 6, back: 7, inBack: 8, elastic: 9, snap: 10, whip: 11, hold: 12, back2: 13, punch: 14, soft: 15, sinOut: 16, sinIn: 17, ext: 18, launch: 19, swing: 20, follow: 21, back1: 22, sinIO: 23, spline: 24,
} as const;
export type EaseName = keyof typeof E;

export function ease(id: number, t: number): number {
  return EASE_FNS[id](t < 0 ? 0 : t > 1 ? 1 : t);
}

// -------------------------------------------------------------------------------------------------
// Springs
// -------------------------------------------------------------------------------------------------

/**
 * Damped spring parameter bundle. `k` stiffness (1/s^2), `c` damping (1/s). Damping ratio = c / (2 sqrt k).
 */
export interface SpringParams {
  k: number;
  c: number;
}

/**
 * Integrate a bank of scalar springs stored in flat typed arrays (x, v, target 0) with semi-implicit Euler,
 * sub-stepped so stiff springs stay stable at 60 Hz.
 */
export function stepSprings(x: Float32Array, v: Float32Array, k: Float32Array, c: Float32Array, n: number, dt: number): void {
  const sub = 2;
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    for (let i = 0; i < n; i++) {
      v[i] += (-k[i] * x[i] - c[i] * v[i]) * h;
      x[i] += v[i] * h;
    }
  }
}

/** Single-use scalar spring toward a moving target (camera, UI). */
export class Spring1 {
  x = 0;
  v = 0;
  constructor(public k = 120, public c = 16) {}
  update(target: number, dt: number): number {
    const sub = dt > 1 / 45 ? 4 : 2;
    const h = dt / sub;
    for (let i = 0; i < sub; i++) {
      this.v += (this.k * (target - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  snap(x: number): void {
    this.x = x;
    this.v = 0;
  }
}

/** cheap smooth value noise in [-1,1] (sum of sines; allocation free) used for camera shake / jitter */
export function noise1(t: number, seed = 0): number {
  return (Math.sin(t * 1.0 + seed * 12.9898) * 0.5 + Math.sin(t * 2.31 + seed * 7.13 + 1.7) * 0.3 + Math.sin(t * 4.77 + seed * 3.7 + 0.4) * 0.2);
}

/** sqrt(a^2 + b^2) / sqrt(a^2 + b^2 + c^2): Math.hypot is a variadic builtin that allocates in unoptimised code, these do not */
export const hyp2 = (a: number, b: number): number => Math.sqrt(a * a + b * b);
export const hyp3 = (a: number, b: number, c: number): number => Math.sqrt(a * a + b * b + c * c);
