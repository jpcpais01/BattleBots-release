/** Allocation-free segment math for hit detection (Ericson, Real-Time Collision Detection). */
export interface SegHit {
  /** parameter along the first segment (0..1) */
  s: number;
  /** parameter along the second segment (0..1) */
  t: number;
  distSq: number;
}

export const newSegHit = (): SegHit => ({ s: 0, t: 0, distSq: 0 });

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** squared distance between segments P(a->b) and Q(c->d); writes closest parameters into `out` */
export function segSegDistSq(
  ax: number, ay: number, az: number, bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number, dx: number, dy: number, dz: number,
  out: SegHit,
): number {
  const d1x = bx - ax, d1y = by - ay, d1z = bz - az;
  const d2x = dx - cx, d2y = dy - cy, d2z = dz - cz;
  const rx = ax - cx, ry = ay - cy, rz = az - cz;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s: number;
  let t: number;
  const EPS = 1e-9;
  if (a <= EPS && e <= EPS) {
    s = 0;
    t = 0;
  } else if (a <= EPS) {
    s = 0;
    t = clamp01(f / e);
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) {
      t = 0;
      s = clamp01(-c / a);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      s = denom > EPS ? clamp01((b * f - c * e) / denom) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }
  const px = ax + d1x * s - (cx + d2x * t);
  const py = ay + d1y * s - (cy + d2y * t);
  const pz = az + d1z * s - (cz + d2z * t);
  out.s = s;
  out.t = t;
  out.distSq = px * px + py * py + pz * pz;
  return out.distSq;
}

/**
 * Hurt capsule radius -> visible shell radius, by body part. Limb capsules are drawn about 1.15-1.25x fat for hit detection; the torso
 * capsules are about as wide as the (boxy) plates and narrower than a broad chest seen from the side.
 */
export function visR(part: string, r: number): number {
  switch (part) {
    case 'chest':
      return r * 1.08;
    case 'head':
    case 'core':
      return r;
    case 'legL':
    case 'legR':
      return r * 0.87;
    default:
      return r * 0.8;
  }
}
