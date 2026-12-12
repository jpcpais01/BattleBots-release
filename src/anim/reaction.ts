import { stepSprings } from './curves';

/**
 * Physical hit-reaction layer (DESIGN 6.2.6): a bank of spring-dampers on spine / chest / head / arms /
 * pelvis. Hits add velocity impulses in the hit direction (scaled by force and stability); the springs
 * overshoot and settle, so heads snap and rebound and chests rock instead of playing canned flinches.
 */
export const RS = {
  chP: 0, chY: 1, chR: 2,
  spP: 3, spY: 4, spR: 5,
  hdP: 6, hdY: 7, hdR: 8,
  pvX: 9, pvZ: 10, drop: 11,
  a0X: 12, a0Y: 13, a0Z: 14,
  a1X: 15, a1Y: 16, a1Z: 17,
  pvY: 18,
  N: 19,
} as const;

const K = new Float32Array(RS.N);
const C = new Float32Array(RS.N);
const set = (i: number, k: number, zeta: number): void => {
  K[i] = k;
  C[i] = 2 * zeta * Math.sqrt(k);
};
// softer (lower, slower) than a servo: a blow throws the head and chest further and they come back over ~0.3 s instead of a quick nod
for (const i of [RS.hdP, RS.hdY, RS.hdR]) set(i, 130, 0.3);
for (const i of [RS.chP, RS.chY, RS.chR]) set(i, 78, 0.42);
for (const i of [RS.spP, RS.spY, RS.spR]) set(i, 62, 0.5);
set(RS.pvX, 120, 0.7);
set(RS.pvZ, 120, 0.7);
set(RS.drop, 190, 0.5);
set(RS.pvY, 105, 0.42);
for (const i of [RS.a0X, RS.a0Y, RS.a0Z, RS.a1X, RS.a1Y, RS.a1Z]) set(i, 150, 0.32);

export type HitPart = 'head' | 'chest' | 'core' | 'arm' | 'leg';

export class ReactionSprings {
  readonly x = new Float32Array(RS.N);
  readonly v = new Float32Array(RS.N);
  /** global scale of incoming impulses (stability, bot mass) */
  gain = 1;

  update(dt: number): void {
    stepSprings(this.x, this.v, K, C, RS.N, dt);
  }

  reset(): void {
    this.x.fill(0);
    this.v.fill(0);
  }

  /** a stiff impulse kick on one spring */
  kick(i: number, dv: number): void {
    this.v[i] += dv * this.gain;
  }

  /**
   * dx,dy,dz = unit push direction in the victim's root frame (+z forward, +x left); force 0..1.5;
   * armIdx = which arm spring set (0 lead / 1 rear) when part = 'arm'; lat = off-center factor (-1..1) twisting the part.
   */
  hit(part: HitPart, dx: number, dy: number, dz: number, force: number, armIdx = 0, lat = 0): void {
    this.v0.set(this.v);
    this.hitV(part, dx, dy, dz, force, armIdx, lat);
    // the struck part moves on the contact frame itself (a snap), the spring then carries it on and brings it back: with the soft
    // springs a pure velocity kick took ~0.15 s to show
    const x = this.x;
    const v = this.v;
    const v0 = this.v0;
    for (let i = 0; i < RS.N; i++) x[i] += (v[i] - v0[i]) * 0.045;
  }

  private readonly v0 = new Float32Array(RS.N);

  private hitV(part: HitPart, dx: number, dy: number, dz: number, force: number, armIdx: number, lat: number): void {
    const f = force * this.gain * 1.3;
    const v = this.v;
    // big hits (force >= ~0.9, crits) also twist the torso against the pelvis and make the knees give: the extra terms grow with force^2 so jabs stay light
    const big = Math.max(0, force - 0.55);
    const tw = (dx !== 0 ? dx : lat) * 0.7 + lat * 0.5;
    if (part !== 'arm') {
      v[RS.chY] += 9 * big * big * 4 * Math.sign(tw || 1) * Math.min(1, Math.abs(tw) + 0.45);
      v[RS.spY] += 5 * big * big * 4 * Math.sign(tw || 1) * Math.min(1, Math.abs(tw) + 0.45);
      v[RS.pvY] += 3.4 * big * big * 4 * Math.sign(tw || 1) * Math.min(1, Math.abs(tw) + 0.45);
      v[RS.drop] += 3.6 * big * this.gain;
    }
    switch (part) {
      case 'head':
        v[RS.hdP] += 7.5 * f * dz - 6.5 * f * Math.max(0, dy);
        v[RS.hdY] += 6.5 * f * dx + 2.5 * f * lat;
        v[RS.hdR] += -4.5 * f * dx;
        v[RS.chP] += 2.2 * f * dz - 1.5 * f * Math.max(0, dy);
        v[RS.chY] += 1.4 * f * dx;
        v[RS.spP] += 1.0 * f * dz;
        v[RS.pvZ] += 0.35 * f * dz;
        v[RS.drop] += 0.5 * f;
        break;
      case 'chest':
        v[RS.chP] += 4.2 * f * dz - 2.5 * f * Math.max(0, dy);
        v[RS.chY] += 3.0 * f * dx + 1.4 * f * lat;
        v[RS.chR] += -2.6 * f * dx;
        v[RS.spP] += 2.0 * f * dz;
        v[RS.hdP] += 3.2 * f * dz;
        v[RS.hdY] += 1.6 * f * dx;
        v[RS.pvZ] += 0.55 * f * dz;
        v[RS.pvX] += 0.3 * f * dx;
        v[RS.drop] += 0.7 * f;
        v[RS.a0Z] += 1.4 * f * dz;
        v[RS.a1Z] += 1.4 * f * dz;
        break;
      case 'core':
        v[RS.spP] += 3.6 * f * dz;
        v[RS.spY] += 2.6 * f * dx;
        v[RS.spR] += -2.4 * f * dx;
        v[RS.chP] += 1.8 * f * dz;
        v[RS.hdP] += 2.4 * f * dz;
        v[RS.pvZ] += 0.7 * f * dz;
        v[RS.pvX] += 0.4 * f * dx;
        v[RS.drop] += 0.9 * f;
        break;
      case 'arm': {
        const o = armIdx === 0 ? RS.a0X : RS.a1X;
        // a blow on the arm drives the glove back into the face and the chest: the whole upper body gives, not just the forearm
        v[o] += 2.6 * f * dx;
        v[o + 1] += 2.2 * f * dy;
        v[o + 2] += 2.6 * f * dz;
        v[RS.chY] += 1.8 * f * dx;
        v[RS.chP] += 2.2 * f * dz;
        v[RS.spP] += 0.9 * f * dz;
        v[RS.hdP] += 3.4 * f * dz;
        v[RS.hdY] += 1.6 * f * dx;
        v[RS.pvZ] += 0.25 * f * dz;
        v[RS.drop] += 0.35 * f;
        break;
      }
      case 'leg':
        // the struck leg gives: the hips drop and shift off it
        v[RS.pvX] += 1.1 * f * dx;
        v[RS.pvZ] += 0.6 * f * dz;
        v[RS.drop] += 1.8 * f;
        v[RS.spR] += -1.6 * f * dx;
        v[RS.spP] += 1.2 * f * dz;
        v[RS.hdP] += 1.4 * f * dz;
        break;
    }
  }
}
