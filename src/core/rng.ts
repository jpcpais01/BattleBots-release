/** Deterministic seeded RNG (mulberry32). Same seed => same sequence, on every platform. */
export class Rng {
  private s: number;

  constructor(seed = 1) {
    this.s = seed >>> 0 || 0x9e3779b9;
  }

  get state(): number {
    return this.s;
  }

  set state(v: number) {
    this.s = v >>> 0;
  }

  /** float in [0,1) */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** float in [a,b) */
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  /** integer in [a,b) */
  int(a: number, b: number): number {
    return a + Math.floor(this.next() * (b - a));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }

  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** approx. N(0,1) via Irwin-Hall */
  gauss(): number {
    return this.next() + this.next() + this.next() + this.next() - 2;
  }

  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  /** Independent child stream (stable for a given salt). */
  fork(salt: number | string = 0): Rng {
    const h = typeof salt === 'string' ? hashString(salt) : salt | 0;
    return new Rng((this.s ^ Math.imul(h + 0x7f4a7c15, 0x85ebca6b)) >>> 0);
  }
}

export function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Shared gameplay RNG (seedable through ?seed=). Cosmetic-only randomness should use its own Rng. */
export const gameRng = new Rng(1);
