/**
 * Hard-surface geometry kit (DESIGN §5).
 *
 * Every primitive returns a `Raw` mesh (positions, smooth/sharp-correct normals, an edge value and
 * indices). `Geo` is the builder that places primitives (with a transform stack), tags every vertex
 * with a material id (`aMat`) and merges everything into ONE indexed BufferGeometry, which is what a
 * rigid segment of a bot renders as (one draw call).
 *
 * Attributes emitted by Geo.toGeometry():
 *   position, normal   - local space
 *   aMat   (float)     - id + 0.05 + variant*0.15, see `mv()`; ids: Mat.PRIMARY..Mat.GLASS
 *   aEdge  (float)     - -1..1; >0 convex edge/bevel factor (edge wear), <0 cavity (grime/AO)
 *   skinIndex/skinWeight (only when `skinned`) - rigid single-bone binding for the fists
 */
import {
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  Matrix3,
  Matrix4,
  Quaternion,
  Shape,
  Vector3,
} from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// ---- tier-dependent tessellation -----------------------------------------------------------------------------------------
// One global knob scales every primitive's bevel segments / radial counts, so a low-end phone builds roughly half the
// triangles of the same parts (set from the quality tier before anything is built; geometry is cached afterwards).
let DETAIL = 1;
export function setGeoDetail(k: number): void {
  DETAIL = k;
}
export function geoDetail(): number {
  return DETAIL;
}
const dseg = (n: number): number => (DETAIL >= 1 ? n : Math.max(1, Math.round(n * DETAIL)));
const drad = (n: number): number => (DETAIL >= 1 ? n : Math.max(6, Math.round(n * DETAIL)));


export type V3 = [number, number, number];
export type V2 = [number, number];

/** Material IDs consumed by the bot shader (see render/materials/botMaterial.ts). */
export const Mat = {
  PRIMARY: 0,
  SECONDARY: 1,
  METAL: 2,
  DARK: 3,
  EMISSIVE: 4,
  GLASS: 5,
} as const;

/** Variants (pattern / sub-material selectors, 0..3). Semantics depend on the id, see the shader. */
export const Var = {
  NONE: 0,
  /** PRIMARY/SECONDARY: hazard stripes. METAL: brushed. DARK: rubber. EMISSIVE: secondary glow. GLASS: energy cell */
  A: 1,
  /** PRIMARY/SECONDARY: carbon weave. METAL: brass/copper. DARK: rusty frame */
  B: 2,
  /** PRIMARY/SECONDARY: matte/rough. METAL: rusted. */
  C: 3,
} as const;

/** Packs material id + variant into the aMat float (floor-safe under interpolation). */
export function mv(id: number, variant = 0): number {
  return id + 0.05 + variant * 0.15;
}

// ---------------------------------------------------------------------------------------------
// Raw meshes
// ---------------------------------------------------------------------------------------------

export interface Raw {
  p: number[];
  n: number[];
  e: number[];
  i: number[];
  /** decal channel (4 floats per vertex: u, v, atlas cell, ink); only decal quads carry it */
  d?: number[];
}

export const newRaw = (): Raw => ({ p: [], n: [], e: [], i: [] });

const HALF_PI = Math.PI / 2;
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

/** Plain 12-triangle box with hard edges. `edge` is a constant edge-wear value for all vertices. */
export function rawBox(sx: number, sy: number, sz: number, edge = 0.25): Raw {
  const r = newRaw();
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const faces: Array<[V3, V3, V3, V3, V3]> = [
    [[1, 0, 0], [hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]],
    [[-1, 0, 0], [-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]],
    [[0, 1, 0], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]],
    [[0, -1, 0], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]],
    [[0, 0, 1], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]],
    [[0, 0, -1], [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]],
  ];
  for (const f of faces) {
    const b = r.p.length / 3;
    for (let k = 1; k <= 4; k++) {
      r.p.push(...f[k]);
      r.n.push(...f[0]);
      r.e.push(edge);
    }
    r.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return r;
}

/**
 * Rounded / chamfer-ish box. `seg` = bevel segments per 45 degrees (1 = tight low-poly round,
 * 2-3 = smooth). Normals are analytic (smooth inside the bevel, perfectly flat on the faces).
 * edge: 0 on flat faces, ramping to 1 at the apex of each bevel.
 */
export function rawRoundedBox(sx: number, sy: number, sz: number, rad: number, seg = 2, edgeGain = 1): Raw {
  seg = dseg(seg);
  const h: V3 = [sx / 2, sy / 2, sz / 2];
  const r = Math.min(rad, h[0] * 0.999, h[1] * 0.999, h[2] * 0.999);
  if (r < 1e-5) return rawBox(sx, sy, sz, 0.2);
  const out = newRaw();
  const lists = h.map((hh) => {
    const L: number[] = [];
    const B: number[] = [];
    for (let k = seg; k >= 0; k--) {
      const t = Math.tan((k / seg) * (Math.PI / 4));
      L.push(-(hh - r) - r * t);
      B.push(t);
    }
    for (let k = 0; k <= seg; k++) {
      const t = Math.tan((k / seg) * (Math.PI / 4));
      L.push(hh - r + r * t);
      B.push(t);
    }
    return { L, B };
  });
  for (let a = 0; a < 3; a++) {
    for (const s of [1, -1]) {
      const u = (a + 1) % 3;
      const v = (a + 2) % 3;
      const nu = lists[u].L.length;
      const nv = lists[v].L.length;
      const base = out.p.length / 3;
      for (let iu = 0; iu < nu; iu++) {
        for (let iv = 0; iv < nv; iv++) {
          const c: V3 = [0, 0, 0];
          c[a] = s * h[a];
          c[u] = lists[u].L[iu];
          c[v] = lists[v].L[iv];
          const d: V3 = [0, 0, 0];
          for (let k = 0; k < 3; k++) d[k] = c[k] - clamp(c[k], -(h[k] - r), h[k] - r);
          const len = Math.hypot(d[0], d[1], d[2]) || 1;
          const nx = d[0] / len, ny = d[1] / len, nz = d[2] / len;
          out.p.push(c[0] - d[0] + nx * r, c[1] - d[1] + ny * r, c[2] - d[2] + nz * r);
          out.n.push(nx, ny, nz);
          out.e.push(Math.min(1, Math.max(lists[u].B[iu], lists[v].B[iv]) * edgeGain));
        }
      }
      for (let iu = 0; iu < nu - 1; iu++) {
        for (let iv = 0; iv < nv - 1; iv++) {
          const i0 = base + iu * nv + iv;
          const i1 = base + (iu + 1) * nv + iv;
          const i2 = base + iu * nv + iv + 1;
          const i3 = base + (iu + 1) * nv + iv + 1;
          if (s > 0) out.i.push(i0, i1, i2, i1, i3, i2);
          else out.i.push(i0, i2, i1, i1, i2, i3);
        }
      }
    }
  }
  return out;
}

/**
 * True chamfered box: 6 inset faces + 12 chamfer quads + 8 corner triangles (44 tris), flat normals.
 * The cheap way to get thick slab-armor edges that catch a crisp highlight. edge: 0 on faces,
 * ~0.7-0.9 on the chamfer facets (wear lives there).
 */
export function rawChamferBox(sx: number, sy: number, sz: number, ch: number, edgeFace = 0): Raw {
  const h: V3 = [sx / 2, sy / 2, sz / 2];
  const c = Math.min(ch, h[0] * 0.98, h[1] * 0.98, h[2] * 0.98);
  if (c < 1e-5) return rawBox(sx, sy, sz, 0.2);
  const out = newRaw();
  const tri = (a: V3, b: V3, d: V3, n: V3, e: number): void => {
    const base = out.p.length / 3;
    for (const p of [a, b, d]) {
      out.p.push(p[0], p[1], p[2]);
      out.n.push(n[0], n[1], n[2]);
      out.e.push(e);
    }
    out.i.push(base, base + 1, base + 2);
  };
  const quad = (a: V3, b: V3, d: V3, f: V3, n: V3, ea: number, eb: number): void => {
    const base = out.p.length / 3;
    const ee = [ea, ea, eb, eb];
    [a, b, d, f].forEach((p, k) => {
      out.p.push(p[0], p[1], p[2]);
      out.n.push(n[0], n[1], n[2]);
      out.e.push(ee[k]);
    });
    out.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const s2 = Math.SQRT1_2;
  const s3 = 1 / Math.sqrt(3);
  // helper: orient a polygon so that its geometric normal agrees with n
  const orient = (pts: V3[], n: V3): V3[] => {
    const u = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
    const v = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
    const cx = u[1] * v[2] - u[2] * v[1], cy = u[2] * v[0] - u[0] * v[2], cz = u[0] * v[1] - u[1] * v[0];
    return cx * n[0] + cy * n[1] + cz * n[2] >= 0 ? pts : [...pts].reverse();
  };
  // main faces
  for (let a = 0; a < 3; a++) {
    for (const s of [1, -1]) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      const mk = (du: number, dv: number): V3 => {
        const p: V3 = [0, 0, 0];
        p[a] = s * h[a];
        p[u] = du * (h[u] - c);
        p[v] = dv * (h[v] - c);
        return p;
      };
      const n: V3 = [0, 0, 0];
      n[a] = s;
      const pts = orient([mk(-1, -1), mk(1, -1), mk(1, 1), mk(-1, 1)], n);
      quad(pts[0], pts[1], pts[2], pts[3], n, edgeFace, edgeFace);
    }
  }
  // edge chamfers: along axis a, between faces on axes b and d
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, d = (a + 2) % 3;
    for (const sb of [1, -1]) {
      for (const sd of [1, -1]) {
        const mk = (t: number, inner: boolean): V3 => {
          const p: V3 = [0, 0, 0];
          p[a] = t * (h[a] - c);
          p[b] = sb * (inner ? h[b] : h[b] - c);
          p[d] = sd * (inner ? h[d] - c : h[d]);
          return p;
        };
        const n: V3 = [0, 0, 0];
        n[b] = sb * s2;
        n[d] = sd * s2;
        const pts = orient([mk(-1, true), mk(1, true), mk(1, false), mk(-1, false)], n);
        quad(pts[0], pts[1], pts[2], pts[3], n, 0.85, 0.85);
      }
    }
  }
  // corners
  for (const sx_ of [1, -1]) {
    for (const sy_ of [1, -1]) {
      for (const sz_ of [1, -1]) {
        const A: V3 = [sx_ * h[0], sy_ * (h[1] - c), sz_ * (h[2] - c)];
        const B: V3 = [sx_ * (h[0] - c), sy_ * h[1], sz_ * (h[2] - c)];
        const C: V3 = [sx_ * (h[0] - c), sy_ * (h[1] - c), sz_ * h[2]];
        const n: V3 = [sx_ * s3, sy_ * s3, sz_ * s3];
        const pts = orient([A, B, C], n);
        tri(pts[0], pts[1], pts[2], n, 0.9);
      }
    }
  }
  return out;
}

export interface LP {
  r: number;
  y: number;
  e?: number;
}

/** Fillet the corners of a profile polyline: pts[k] = [r, y, filletRadius?]. Quadratic arcs. */
export function roundProfile(pts: Array<[number, number, number?]>, defaultRad = 0, segs = 3): LP[] {
  segs = dseg(segs);
  const out: LP[] = [];
  const n = pts.length;
  for (let k = 0; k < n; k++) {
    const [r, y, fr] = pts[k];
    const rad = fr ?? defaultRad;
    if (k === 0 || k === n - 1 || rad <= 1e-6) {
      out.push({ r, y, e: 0 });
      continue;
    }
    const [ar, ay] = pts[k - 1];
    const [br, by] = pts[k + 1];
    let d1r = r - ar, d1y = y - ay;
    let d2r = br - r, d2y = by - y;
    const l1 = Math.hypot(d1r, d1y), l2 = Math.hypot(d2r, d2y);
    d1r /= l1; d1y /= l1; d2r /= l2; d2y /= l2;
    const cosT = clamp(d1r * d2r + d1y * d2y, -1, 1);
    const theta = Math.acos(cosT);
    if (theta < 0.05) {
      out.push({ r, y, e: 0 });
      continue;
    }
    const tl = Math.min(rad * Math.tan(theta / 2), l1 * 0.5, l2 * 0.5);
    const p0r = r - d1r * tl, p0y = y - d1y * tl;
    const p2r = r + d2r * tl, p2y = y + d2y * tl;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w0 = (1 - t) * (1 - t), w1 = 2 * (1 - t) * t, w2 = t * t;
      out.push({ r: w0 * p0r + w1 * r + w2 * p2r, y: w0 * p0y + w1 * y + w2 * p2y, e: Math.sin(Math.PI * t) });
    }
  }
  return out;
}

export interface LatheOpts {
  /** crease angle (deg) above which profile corners get split normals; default 38 */
  crease?: number;
  /** flat-shaded around the axis (hex nuts, prisms) */
  facet?: boolean;
  /** sweep arc in radians (default full circle) */
  arc?: number;
  /** start angle (rad) */
  start?: number;
}

/** Revolve a profile (r,y pairs, ordered bottom->top on the outer side) around Y. */
export function rawLathe(profile: LP[], radial = 24, o: LatheOpts = {}): Raw {
  radial = drad(radial);
  const out = newRaw();
  const np = profile.length;
  if (np < 2) return out;
  const crease = Math.cos(((o.crease ?? 38) * Math.PI) / 180);
  const segN: Array<[number, number]> = [];
  for (let k = 0; k < np - 1; k++) {
    const dr = profile[k + 1].r - profile[k].r;
    const dy = profile[k + 1].y - profile[k].y;
    const l = Math.hypot(dr, dy) || 1;
    segN.push([dy / l, -dr / l]);
  }
  // ring vertices with split corners
  interface RV { r: number; y: number; e: number; nr: number; ny: number }
  const rv: RV[] = [];
  const vStart: number[] = [];
  const vEnd: number[] = [];
  let prevIdx = -1;
  for (let k = 0; k < np; k++) {
    const P = profile[k];
    const e = P.e ?? 0;
    if (k === 0) {
      rv.push({ r: P.r, y: P.y, e, nr: segN[0][0], ny: segN[0][1] });
      vStart[0] = rv.length - 1;
    } else if (k === np - 1) {
      rv.push({ r: P.r, y: P.y, e, nr: segN[np - 2][0], ny: segN[np - 2][1] });
      vEnd[np - 2] = rv.length - 1;
    } else {
      const a = segN[k - 1], b = segN[k];
      if (a[0] * b[0] + a[1] * b[1] < crease) {
        rv.push({ r: P.r, y: P.y, e: Math.max(e, 0.9), nr: a[0], ny: a[1] });
        vEnd[k - 1] = rv.length - 1;
        rv.push({ r: P.r, y: P.y, e: Math.max(e, 0.9), nr: b[0], ny: b[1] });
        vStart[k] = rv.length - 1;
      } else {
        let nr = a[0] + b[0], ny = a[1] + b[1];
        const l = Math.hypot(nr, ny) || 1;
        nr /= l; ny /= l;
        rv.push({ r: P.r, y: P.y, e, nr, ny });
        vEnd[k - 1] = rv.length - 1;
        vStart[k] = rv.length - 1;
      }
    }
    prevIdx = k;
  }
  void prevIdx;

  const arc = o.arc ?? Math.PI * 2;
  const full = Math.abs(arc - Math.PI * 2) < 1e-6;
  const start = o.start ?? 0;
  const cols: Array<{ pa: number; na: number }> = [];
  const pairs: Array<[number, number]> = [];
  if (o.facet) {
    for (let j = 0; j < radial; j++) {
      const a0 = start + (j / radial) * arc;
      const a1 = start + ((j + 1) / radial) * arc;
      cols.push({ pa: a0, na: (a0 + a1) / 2 }, { pa: a1, na: (a0 + a1) / 2 });
      pairs.push([cols.length - 2, cols.length - 1]);
    }
  } else {
    const nc = full ? radial : radial + 1;
    for (let j = 0; j < nc; j++) cols.push({ pa: start + (j / radial) * arc, na: start + (j / radial) * arc });
    for (let j = 0; j < radial; j++) pairs.push([j, full ? (j + 1) % radial : j + 1]);
  }
  const nc = cols.length;
  for (let k = 0; k < rv.length; k++) {
    const V = rv[k];
    for (let j = 0; j < nc; j++) {
      const c = cols[j];
      out.p.push(V.r * Math.sin(c.pa), V.y, V.r * Math.cos(c.pa));
      out.n.push(V.nr * Math.sin(c.na), V.ny, V.nr * Math.cos(c.na));
      out.e.push(V.e);
    }
  }
  for (let s = 0; s < np - 1; s++) {
    const va = vStart[s], vb = vEnd[s];
    for (const [c0, c1] of pairs) {
      const a = va * nc + c0, b = vb * nc + c0, c = vb * nc + c1, d = va * nc + c1;
      out.i.push(a, b, c, a, c, d);
    }
  }
  orientToNormals(out);
  return out;
}

/** Flip all triangle windings if the dominant triangle disagrees with its vertex normals. */
function orientToNormals(raw: Raw): void {
  const P = raw.p, N = raw.n, I = raw.i;
  let best = 0;
  let sign = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const area = Math.hypot(cx, cy, cz);
    if (area > best) {
      const d = cx * N[a] + cy * N[a + 1] + cz * N[a + 2];
      if (Math.abs(d) > 1e-9) {
        best = area;
        sign = d;
      }
    }
  }
  if (sign < 0) {
    for (let t = 0; t < I.length; t += 3) {
      const tmp = I[t + 1];
      I[t + 1] = I[t + 2];
      I[t + 2] = tmp;
    }
  }
}

/** Beveled cylinder / cone frustum along Y, centered on the origin. */
export function rawCylinder(rTop: number, rBot: number, h: number, radial = 16, bevel = 0, bevelSeg = 2, o: LatheOpts & { capTop?: boolean; capBot?: boolean } = {}): Raw {
  const hh = h / 2;
  // small cylinders (pins, rods, hoses, bolts, rams) are most of the part count and never show a fillet: fewer sides, hard edge
  // (the crease split still tags the rim with a high edge value, so wear and catch-lights stay)
  const rmax = Math.max(rTop, rBot);
  if (rmax < 0.03) radial = Math.min(radial, 8);
  else if (rmax < 0.055) radial = Math.min(radial, 10);
  else if (rmax < 0.09) radial = Math.min(radial, 14);
  if (rmax < 0.05) bevel = 0;
  const pts: Array<[number, number, number?]> = [];
  const capBot = (o.capBot ?? true) && rBot > 1e-4;
  const capTop = (o.capTop ?? true) && rTop > 1e-4;
  const cone = rTop <= 1e-4 || rBot <= 1e-4; // apex has no bevel (degenerate segments)
  const bv = cone ? 0 : bevel;
  if (capBot) pts.push([0, -hh]);
  pts.push([rBot, -hh, bv], [rTop, hh, bv]);
  if (capTop) pts.push([0, hh]);
  const prof = roundProfile(pts, bv, bevelSeg + 1);
  // cap fan centers need sharp normals: handled by crease split in lathe
  return rawLathe(prof, radial, o);
}

/** Capsule along Y: `len` is the straight section; total height = len + 2r. */
export function rawCapsule(r: number, len: number, radial = 14, rings = 5): Raw {
  rings = dseg(rings);
  const prof: LP[] = [];
  for (let k = 0; k <= rings; k++) {
    const a = (k / rings) * HALF_PI; // 0 = pole
    prof.push({ r: Math.sin(a) * r, y: -len / 2 - Math.cos(a) * r, e: 0 });
  }
  for (let k = rings; k >= 0; k--) {
    const a = (k / rings) * HALF_PI;
    prof.push({ r: Math.sin(a) * r, y: len / 2 + Math.cos(a) * r, e: 0 });
  }
  // remove duplicate seam points (a=90deg appears twice)
  const dedup: LP[] = [];
  for (const p of prof) {
    const l = dedup[dedup.length - 1];
    if (!l || Math.abs(l.r - p.r) > 1e-9 || Math.abs(l.y - p.y) > 1e-9) dedup.push(p);
  }
  return rawLathe(dedup, radial, { crease: 80 });
}

export function rawSphere(r: number, radial = 14, rings = 8): Raw {
  rings = Math.max(4, dseg(rings));
  const prof: LP[] = [];
  for (let k = 0; k <= rings; k++) {
    const a = (k / rings) * Math.PI;
    prof.push({ r: Math.sin(a) * r, y: -Math.cos(a) * r, e: 0 });
  }
  return rawLathe(prof, radial, { crease: 80 });
}

export function rawTorus(R: number, r: number, radial = 20, tube = 8, arc = Math.PI * 2): Raw {
  radial = drad(radial);
  tube = Math.max(5, dseg(tube));
  const out = newRaw();
  const full = Math.abs(arc - Math.PI * 2) < 1e-6;
  const nj = full ? radial : radial + 1;
  for (let j = 0; j < nj; j++) {
    const a = (j / radial) * arc;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let k = 0; k < tube; k++) {
      const b = (k / tube) * Math.PI * 2;
      const cb = Math.cos(b), sb = Math.sin(b);
      out.p.push((R + r * cb) * ca, r * sb, (R + r * cb) * sa);
      out.n.push(cb * ca, sb, cb * sa);
      out.e.push(0.15);
    }
  }
  for (let j = 0; j < radial; j++) {
    const j1 = full ? (j + 1) % radial : j + 1;
    for (let k = 0; k < tube; k++) {
      const k1 = (k + 1) % tube;
      const a = j * tube + k, b = j1 * tube + k, c = j1 * tube + k1, d = j * tube + k1;
      out.i.push(a, b, c, a, c, d);
    }
  }
  orientToNormals(out);
  return out;
}

export interface Section {
  y: number;
  /** full width (x) and depth (z) */
  w: number;
  d: number;
  /** corner radius */
  r?: number;
  cx?: number;
  cz?: number;
  /** extra edge value for the whole ring (bevel stations near ends) */
  e?: number;
}

/**
 * Loft rounded-rectangle sections along Y into a smooth hard-surface shell (torso, helmet, limb
 * armor). Normals come from the lofted surface, so tapers and flares shade correctly.
 */
export function rawLoft(sections: Section[], o: { k?: number; capTop?: boolean; capBot?: boolean; edgeGain?: number } = {}): Raw {
  const K = o.k ?? 3;
  const out = newRaw();
  const ns = sections.length;
  const per = 4 * (K + 1);
  const gain = o.edgeGain ?? 1;
  const ringP: number[][] = [];
  const ringE: number[] = [];
  const ringC: number[][] = [];
  for (let s = 0; s < ns; s++) {
    const S = sections[s];
    const hw = S.w / 2, hd = S.d / 2;
    const r = Math.max(0.004, Math.min(S.r ?? Math.min(hw, hd) * 0.25, hw * 0.98, hd * 0.98));
    const cx = S.cx ?? 0, cz = S.cz ?? 0;
    const pts: number[] = [];
    // corners CCW from +x+z: centers and start angles
    const corners: Array<[number, number, number]> = [
      [hw - r, hd - r, 0],
      [-(hw - r), hd - r, HALF_PI],
      [-(hw - r), -(hd - r), Math.PI],
      [hw - r, -(hd - r), Math.PI * 1.5],
    ];
    for (const [ccx, ccz, a0] of corners) {
      for (let m = 0; m <= K; m++) {
        const a = a0 + (m / K) * HALF_PI;
        pts.push(cx + ccx + Math.cos(a) * r, cz + ccz + Math.sin(a) * r);
      }
    }
    ringP.push(pts);
    ringC.push([cx, cz]);
    if (s === 0) for (let m = 0; m < per; m++) ringE.push(Math.min(1, Math.sin((Math.PI * (m % (K + 1))) / K) * gain));
  }
  const P = (s: number, j: number): V3 => {
    const jj = ((j % per) + per) % per;
    return [ringP[s][jj * 2], sections[s].y, ringP[s][jj * 2 + 1]];
  };
  for (let s = 0; s < ns; s++) {
    for (let j = 0; j < per; j++) {
      const p = P(s, j);
      const pa = P(s, j + 1), pb = P(s, j - 1);
      const s0 = Math.max(0, s - 1), s1 = Math.min(ns - 1, s + 1);
      const q0 = P(s0, j), q1 = P(s1, j);
      const tr: V3 = [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]];
      const ty: V3 = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
      let nx = tr[1] * ty[2] - tr[2] * ty[1];
      let ny = tr[2] * ty[0] - tr[0] * ty[2];
      let nz = tr[0] * ty[1] - tr[1] * ty[0];
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const rx = p[0] - ringC[s][0], rz = p[2] - ringC[s][1];
      if (nx * rx + nz * rz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      out.p.push(p[0], p[1], p[2]);
      out.n.push(nx, ny, nz);
      out.e.push(clamp(ringE[j] + (sections[s].e ?? 0), 0, 1));
    }
  }
  for (let s = 0; s < ns - 1; s++) {
    for (let j = 0; j < per; j++) {
      const j1 = (j + 1) % per;
      const a = s * per + j, b = s * per + j1, c = (s + 1) * per + j1, d = (s + 1) * per + j;
      out.i.push(a, b, c, a, c, d);
    }
  }
  orientToNormals(out);
  const addCap = (s: number, up: boolean): void => {
    const base = out.p.length / 3;
    const S = sections[s];
    out.p.push(ringC[s][0], S.y, ringC[s][1]);
    out.n.push(0, up ? 1 : -1, 0);
    out.e.push(0);
    for (let j = 0; j < per; j++) {
      const p = P(s, j);
      out.p.push(p[0], p[1], p[2]);
      out.n.push(0, up ? 1 : -1, 0);
      out.e.push(clamp(ringE[j] * 0.5 + (S.e ?? 0), 0, 1));
    }
    for (let j = 0; j < per; j++) {
      const a = base + 1 + j, b = base + 1 + ((j + 1) % per);
      // sections are built CCW seen from +Y
      if (up) out.i.push(base, b, a);
      else out.i.push(base, a, b);
    }
  };
  // The ring order is CCW in (x,z) with +z -> +x convention; verify cap facing by area sign
  const capWinding = (): void => {
    if (o.capTop ?? true) addCap(ns - 1, true);
    if (o.capBot ?? true) addCap(0, false);
  };
  const before = out.i.length;
  capWinding();
  // fix cap winding with a direct check on the first cap triangle
  if (out.i.length > before) {
    const t = before;
    const a = out.i[t] * 3, b = out.i[t + 1] * 3, c = out.i[t + 2] * 3;
    const ux = out.p[b] - out.p[a], uy = out.p[b + 1] - out.p[a + 1], uz = out.p[b + 2] - out.p[a + 2];
    const vx = out.p[c] - out.p[a], vy = out.p[c + 1] - out.p[a + 1], vz = out.p[c + 2] - out.p[a + 2];
    const ny = uz * vx - ux * vz;
    const expected = out.n[a + 1];
    if (ny * expected < 0) {
      for (let k = before; k < out.i.length; k += 3) {
        const tmp = out.i[k + 1];
        out.i[k + 1] = out.i[k + 2];
        out.i[k + 2] = tmp;
      }
    }
    void uy; void vy;
  }
  return out;
}

/** Extruded, beveled plate from a 2D outline (XY plane), thickness along Z (centered). */
export function rawExtrude(points: V2[], thick: number, bevel = 0.006, bevelSeg = 2, crease = 42, edgeGain = 1): Raw {
  bevelSeg = dseg(bevelSeg);
  const shape = new Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let k = 1; k < points.length; k++) shape.lineTo(points[k][0], points[k][1]);
  shape.closePath();
  const bt = Math.min(bevel, thick * 0.45);
  const depth = Math.max(0.0005, thick - 2 * bt);
  const eg = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bt > 0,
    bevelThickness: bt,
    bevelSize: bt,
    bevelOffset: -bt,
    bevelSegments: bevelSeg,
    steps: 1,
    curveSegments: dseg(4),
  });
  eg.translate(0, 0, -depth / 2);
  eg.deleteAttribute('uv');
  const cg = toCreasedNormals(eg, (crease * Math.PI) / 180);
  eg.dispose();
  const pos = cg.getAttribute('position');
  const nor = cg.getAttribute('normal');
  const out = newRaw();
  for (let k = 0; k < pos.count; k++) {
    out.p.push(pos.getX(k), pos.getY(k), pos.getZ(k));
    const nz = nor.getZ(k);
    out.n.push(nor.getX(k), nor.getY(k), nz);
    out.e.push(Math.min(0.92, (1 - Math.abs(nz)) * 0.9 * edgeGain));
  }
  cg.dispose();
  return weld(out);
}

/** Merge vertices with identical position/normal/edge (turns non-indexed output into indexed). */
export function weld(raw: Raw): Raw {
  const out = newRaw();
  const map = new Map<string, number>();
  const nv = raw.p.length / 3;
  const idx = new Array<number>(nv);
  const q = (x: number): number => Math.round(x * 4000);
  for (let k = 0; k < nv; k++) {
    const key = `${q(raw.p[k * 3])},${q(raw.p[k * 3 + 1])},${q(raw.p[k * 3 + 2])},${q(raw.n[k * 3])},${q(raw.n[k * 3 + 1])},${q(raw.n[k * 3 + 2])}`;
    let id = map.get(key);
    if (id === undefined) {
      id = out.p.length / 3;
      map.set(key, id);
      out.p.push(raw.p[k * 3], raw.p[k * 3 + 1], raw.p[k * 3 + 2]);
      out.n.push(raw.n[k * 3], raw.n[k * 3 + 1], raw.n[k * 3 + 2]);
      out.e.push(raw.e[k]);
    }
    idx[k] = id;
  }
  if (raw.i.length) for (const i of raw.i) out.i.push(idx[i]);
  else for (let k = 0; k < nv; k++) out.i.push(idx[k]);
  return out;
}

/** Sweep a circle along a polyline (cable, pipe, hose). radius may vary along the path. */
export function rawTube(path: V3[], radius: number | ((t: number) => number), radial = 8, caps = true): Raw {
  radial = Math.max(5, dseg(radial));
  const out = newRaw();
  const n = path.length;
  const tangents: Vector3[] = [];
  for (let k = 0; k < n; k++) {
    const a = path[Math.max(0, k - 1)], b = path[Math.min(n - 1, k + 1)];
    tangents.push(new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize());
  }
  let nrm = new Vector3(0, 1, 0);
  if (Math.abs(tangents[0].y) > 0.9) nrm = new Vector3(1, 0, 0);
  nrm.sub(tangents[0].clone().multiplyScalar(nrm.dot(tangents[0]))).normalize();
  const rf = typeof radius === 'number' ? (): number => radius : radius;
  const q = new Quaternion();
  for (let k = 0; k < n; k++) {
    if (k > 0) {
      q.setFromUnitVectors(tangents[k - 1], tangents[k]);
      nrm.applyQuaternion(q);
      nrm.sub(tangents[k].clone().multiplyScalar(nrm.dot(tangents[k]))).normalize();
    }
    const bin = new Vector3().crossVectors(tangents[k], nrm);
    const rr = rf(k / (n - 1));
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const dx = nrm.x * Math.cos(a) + bin.x * Math.sin(a);
      const dy = nrm.y * Math.cos(a) + bin.y * Math.sin(a);
      const dz = nrm.z * Math.cos(a) + bin.z * Math.sin(a);
      out.p.push(path[k][0] + dx * rr, path[k][1] + dy * rr, path[k][2] + dz * rr);
      out.n.push(dx, dy, dz);
      out.e.push(0.1);
    }
  }
  for (let k = 0; k < n - 1; k++) {
    for (let j = 0; j < radial; j++) {
      const j1 = (j + 1) % radial;
      const a = k * radial + j, b = k * radial + j1, c = (k + 1) * radial + j1, d = (k + 1) * radial + j;
      out.i.push(a, d, c, a, c, b);
    }
  }
  if (caps) {
    for (const end of [0, n - 1]) {
      const base = out.p.length / 3;
      const t = tangents[end].clone().multiplyScalar(end === 0 ? -1 : 1);
      out.p.push(path[end][0], path[end][1], path[end][2]);
      out.n.push(t.x, t.y, t.z);
      out.e.push(0);
      for (let j = 0; j < radial; j++) {
        const src = (end * radial + j) * 3;
        out.p.push(out.p[src], out.p[src + 1], out.p[src + 2]);
        out.n.push(t.x, t.y, t.z);
        out.e.push(0.5);
      }
      for (let j = 0; j < radial; j++) {
        const a = base + 1 + j, b = base + 1 + ((j + 1) % radial);
        if (end === 0) out.i.push(base, a, b);
        else out.i.push(base, b, a);
      }
    }
  }
  fixOrientation(out);
  return out;
}

/** Orient triangles outward using the vertex normals (for generic closed shells). */
function fixOrientation(raw: Raw): void {
  const P = raw.p, N = raw.n, I = raw.i;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const d = cx * (N[a] + N[b] + N[c]) + cy * (N[a + 1] + N[b + 1] + N[c + 1]) + cz * (N[a + 2] + N[b + 2] + N[c + 2]);
    if (d < 0) {
      const tmp = I[t + 1];
      I[t + 1] = I[t + 2];
      I[t + 2] = tmp;
    }
  }
}

/**
 * Generic position deformation (taper, shear, bend, flare). Normals are transformed with the
 * inverse-transpose of a finite-difference Jacobian, so shading stays correct.
 */
export function deformRaw(raw: Raw, fn: (p: Vector3) => void): Raw {
  const nv = raw.p.length / 3;
  const eps = 1e-3;
  const P = new Vector3(), A = new Vector3(), B = new Vector3(), C = new Vector3(), P0 = new Vector3();
  const J = new Matrix3();
  const nrm = new Vector3();
  for (let k = 0; k < nv; k++) {
    const x = raw.p[k * 3], y = raw.p[k * 3 + 1], z = raw.p[k * 3 + 2];
    P0.set(x, y, z);
    A.set(x + eps, y, z); fn(A);
    B.set(x, y + eps, z); fn(B);
    C.set(x, y, z + eps); fn(C);
    P.copy(P0); fn(P);
    // rows of J: d(out.x)/d(x,y,z) ...
    J.set(
      (A.x - P.x) / eps, (B.x - P.x) / eps, (C.x - P.x) / eps,
      (A.y - P.y) / eps, (B.y - P.y) / eps, (C.y - P.y) / eps,
      (A.z - P.z) / eps, (B.z - P.z) / eps, (C.z - P.z) / eps,
    );
    const inv = J.clone().invert().transpose();
    nrm.set(raw.n[k * 3], raw.n[k * 3 + 1], raw.n[k * 3 + 2]).applyMatrix3(inv).normalize();
    raw.p[k * 3] = P.x;
    raw.p[k * 3 + 1] = P.y;
    raw.p[k * 3 + 2] = P.z;
    raw.n[k * 3] = nrm.x;
    raw.n[k * 3 + 1] = nrm.y;
    raw.n[k * 3 + 2] = nrm.z;
  }
  return raw;
}

/** Scale x/z along Y: factor goes from (sx0,sz0) at y0 to (sx1,sz1) at y1. */
export function taperRaw(raw: Raw, y0: number, y1: number, sx0: number, sz0: number, sx1: number, sz1: number): Raw {
  return deformRaw(raw, (p) => {
    const t = clamp((p.y - y0) / (y1 - y0), 0, 1);
    p.x *= sx0 + (sx1 - sx0) * t;
    p.z *= sz0 + (sz1 - sz0) * t;
  });
}

/** Shear x/z with height: offset (dx,dz) at y1 relative to y0. */
export function shearRaw(raw: Raw, y0: number, y1: number, dx: number, dz: number): Raw {
  return deformRaw(raw, (p) => {
    const t = (p.y - y0) / (y1 - y0);
    p.x += dx * t;
    p.z += dz * t;
  });
}

// ---------------------------------------------------------------------------------------------
// Geo builder
// ---------------------------------------------------------------------------------------------

export interface Place {
  p?: V3;
  /** Euler XYZ in radians */
  r?: V3;
  s?: number | V3;
  q?: Quaternion;
}

export interface Opt extends Place {
  /** material id (Mat.*) */
  m?: number;
  /** variant 0..3 */
  v?: number;
  /** added to the edge attribute (negative = cavity) */
  e?: number;
  /** bone index (skinned geometry) */
  b?: number;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _v = new Vector3();
const _s = new Vector3();
const _n3 = new Matrix3();

function placeMatrix(pl: Place | undefined, out: Matrix4): Matrix4 {
  if (!pl) return out.identity();
  if (pl.q) _q.copy(pl.q);
  else if (pl.r) {
    // XYZ euler -> quaternion without allocating an Euler
    const c1 = Math.cos(pl.r[0] / 2), c2 = Math.cos(pl.r[1] / 2), c3 = Math.cos(pl.r[2] / 2);
    const s1 = Math.sin(pl.r[0] / 2), s2 = Math.sin(pl.r[1] / 2), s3 = Math.sin(pl.r[2] / 2);
    _q.set(
      s1 * c2 * c3 + c1 * s2 * s3,
      c1 * s2 * c3 - s1 * c2 * s3,
      c1 * c2 * s3 + s1 * s2 * c3,
      c1 * c2 * c3 - s1 * s2 * s3,
    );
  } else _q.identity();
  const p = pl.p ?? [0, 0, 0];
  const s = pl.s === undefined ? [1, 1, 1] : typeof pl.s === 'number' ? [pl.s, pl.s, pl.s] : pl.s;
  _v.set(p[0], p[1], p[2]);
  _s.set(s[0], s[1], s[2]);
  return out.compose(_v, _q, _s);
}

/** Quaternion rotating +Y onto direction d. */
export function quatFromY(d: V3 | Vector3): Quaternion {
  const v = Array.isArray(d) ? new Vector3(d[0], d[1], d[2]) : d.clone();
  return new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), v.normalize());
}

export class Geo {
  p: number[] = [];
  n: number[] = [];
  m: number[] = [];
  e: number[] = [];
  i: number[] = [];
  b: number[] = [];
  /** decal channel: u, v, cell, ink per vertex */
  dc: number[] = [];
  skinned: boolean;
  private cur = new Matrix4();
  private stack: Matrix4[] = [];
  /** default material for primitives that omit `m` */
  defMat = Mat.PRIMARY;

  constructor(skinned = false) {
    this.skinned = skinned;
  }

  get vertexCount(): number {
    return this.p.length / 3;
  }

  get triCount(): number {
    return this.i.length / 3;
  }

  /** Push a local transform; everything added until pop() is placed inside it. */
  push(pl: Place): this {
    this.stack.push(this.cur.clone());
    this.cur.multiply(placeMatrix(pl, _m));
    return this;
  }

  pop(): this {
    const m = this.stack.pop();
    if (m) this.cur.copy(m);
    return this;
  }

  group(pl: Place, fn: (g: this) => void): this {
    this.push(pl);
    fn(this);
    return this.pop();
  }

  /** Run `fn` twice: normally and mirrored across X (symmetric details). */
  both(fn: (g: this, side: 1 | -1) => void): this {
    fn(this, 1);
    this.push({ s: [-1, 1, 1] });
    fn(this, -1);
    return this.pop();
  }

  add(raw: Raw, o: Opt = {}): this {
    const mat = mv(o.m ?? this.defMat, o.v ?? 0);
    const M = _m.copy(this.cur).multiply(placeMatrix(o, new Matrix4()));
    _n3.getNormalMatrix(M);
    const flip = M.determinant() < 0;
    const base = this.p.length / 3;
    const nv = raw.p.length / 3;
    const bone = o.b ?? 0;
    const eo = o.e ?? 0;
    const me = M.elements;
    const ne = _n3.elements;
    for (let k = 0; k < nv; k++) {
      const x = raw.p[k * 3], y = raw.p[k * 3 + 1], z = raw.p[k * 3 + 2];
      this.p.push(
        me[0] * x + me[4] * y + me[8] * z + me[12],
        me[1] * x + me[5] * y + me[9] * z + me[13],
        me[2] * x + me[6] * y + me[10] * z + me[14],
      );
      const nx = raw.n[k * 3], ny = raw.n[k * 3 + 1], nz = raw.n[k * 3 + 2];
      let tx = ne[0] * nx + ne[3] * ny + ne[6] * nz;
      let ty = ne[1] * nx + ne[4] * ny + ne[7] * nz;
      let tz = ne[2] * nx + ne[5] * ny + ne[8] * nz;
      const l = Math.hypot(tx, ty, tz) || 1;
      tx /= l; ty /= l; tz /= l;
      this.n.push(tx, ty, tz);
      this.m.push(mat);
      this.e.push(clamp(raw.e[k] + eo, -1, 1));
      if (raw.d) this.dc.push(raw.d[k * 4], raw.d[k * 4 + 1], raw.d[k * 4 + 2], raw.d[k * 4 + 3]);
      else this.dc.push(0, 0, 0, 0);
      if (this.skinned) this.b.push(bone);
    }
    const I = raw.i;
    for (let t = 0; t < I.length; t += 3) {
      if (flip) this.i.push(base + I[t], base + I[t + 2], base + I[t + 1]);
      else this.i.push(base + I[t], base + I[t + 1], base + I[t + 2]);
    }
    return this;
  }

  // ---- primitives ------------------------------------------------------------------------

  box(size: V3, o: Opt = {}, edge = 0.25): this {
    return this.add(rawBox(size[0], size[1], size[2], edge), o);
  }

  /** Rounded box; `taper` = [topScaleX, topScaleZ] relative to bottom; `shear` = [dx,dz] top offset. */
  rbox(size: V3, rad: number, seg = 2, o: Opt & { taper?: V2; taperBot?: V2; shear?: V2; edgeGain?: number } = {}): this {
    let raw = rawRoundedBox(size[0], size[1], size[2], rad, seg, o.edgeGain ?? 1);
    if (o.taper || o.taperBot || o.shear) {
      const tb = o.taperBot ?? [1, 1];
      const tt = o.taper ?? [1, 1];
      const hy = size[1] / 2;
      if (o.taper || o.taperBot) raw = taperRaw(raw, -hy, hy, tb[0], tb[1], tt[0], tt[1]);
      if (o.shear) raw = shearRaw(raw, -hy, hy, o.shear[0], o.shear[1]);
    }
    return this.add(raw, o);
  }

  /** Chamfered box (44 tris, flat facets). `taper`/`taperBot`/`shear` as in rbox. */
  cbox(size: V3, ch: number, o: Opt & { taper?: V2; taperBot?: V2; shear?: V2 } = {}): this {
    let raw = rawChamferBox(size[0], size[1], size[2], ch);
    if (o.taper || o.taperBot || o.shear) {
      const tb = o.taperBot ?? [1, 1];
      const tt = o.taper ?? [1, 1];
      const hy = size[1] / 2;
      if (o.taper || o.taperBot) raw = taperRaw(raw, -hy, hy, tb[0], tb[1], tt[0], tt[1]);
      if (o.shear) raw = shearRaw(raw, -hy, hy, o.shear[0], o.shear[1]);
    }
    return this.add(raw, o);
  }

  /** Cylinder along Y (use `r`/`q` in Opt to orient). */
  cyl(rTop: number, rBot: number, h: number, radial = 12, bevel = 0, o: Opt & { bevelSeg?: number; facet?: boolean; capTop?: boolean; capBot?: boolean; arc?: number; start?: number } = {}): this {
    return this.add(
      rawCylinder(rTop, rBot, h, radial, bevel, o.bevelSeg ?? 1, {
        facet: o.facet,
        capTop: o.capTop,
        capBot: o.capBot,
        arc: o.arc,
        start: o.start,
      }),
      o,
    );
  }

  capsule(r: number, len: number, o: Opt & { radial?: number; rings?: number } = {}): this {
    return this.add(rawCapsule(r, len, o.radial ?? 14, o.rings ?? 4), o);
  }

  sphere(r: number, o: Opt & { radial?: number; rings?: number } = {}): this {
    return this.add(rawSphere(r, o.radial ?? 14, o.rings ?? 8), o);
  }

  torus(R: number, r: number, o: Opt & { radial?: number; tube?: number; arc?: number } = {}): this {
    return this.add(rawTorus(R, r, o.radial ?? 20, o.tube ?? 8, o.arc ?? Math.PI * 2), o);
  }

  lathe(profile: LP[], radial = 24, o: Opt & LatheOpts = {}): this {
    return this.add(rawLathe(profile, radial, o), o);
  }

  loft(sections: Section[], o: Opt & { k?: number; capTop?: boolean; capBot?: boolean; edgeGain?: number } = {}): this {
    return this.add(rawLoft(sections, o), o);
  }

  /** Extruded beveled plate from a 2D outline in the XY plane; thickness along Z. */
  plate(points: V2[], thick: number, bevel = 0.006, o: Opt & { bevelSeg?: number; crease?: number } = {}): this {
    return this.add(rawExtrude(points, thick, bevel, o.bevelSeg ?? 2, o.crease ?? 42), o);
  }

  tube(path: V3[], radius: number | ((t: number) => number), radial = 8, o: Opt & { caps?: boolean } = {}): this {
    return this.add(rawTube(path, radius, radial, o.caps ?? true), o);
  }

  /** Hydraulic piston from a to b: dark cylinder body + chrome rod + collars (~200 tris). */
  piston(a: V3, b: V3, bodyR = 0.03, rodR = 0.016, o: { body?: number; rod?: number; frac?: number; bodyV?: number } = {}): this {
    const va = new Vector3(...a), vb = new Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    dir.normalize();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir);
    const frac = o.frac ?? 0.55;
    this.group({ p: a, q }, (g) => {
      g.cyl(bodyR, bodyR, len * frac, 10, bodyR * 0.2, { p: [0, (len * frac) / 2, 0], m: o.body ?? Mat.DARK, v: o.bodyV ?? 0, capBot: false });
      g.cyl(bodyR * 1.2, bodyR * 1.2, len * 0.05, 10, 0, { p: [0, len * frac, 0], m: Mat.METAL });
      g.cyl(rodR, rodR, len * (1 - frac) + len * 0.08, 8, 0, { p: [0, len * frac + (len * (1 - frac)) / 2 - len * 0.03, 0], m: o.rod ?? Mat.METAL, v: Var.A, capTop: false });
    });
    return this;
  }

  /** Hex bolt head sitting on a surface at p with outward direction n. */
  bolt(p: V3, n: V3, r = 0.012, h = 0.008, o: { m?: number } = {}): this {
    const q = quatFromY(n);
    return this.cyl(r, r, h, 6, 0, { p: [p[0] + n[0] * h * 0.5, p[1] + n[1] * h * 0.5, p[2] + n[2] * h * 0.5], q, m: o.m ?? Mat.METAL, facet: true, e: 0.35, capBot: false });
  }

  /** Dome rivet (24 tris). */
  rivet(p: V3, n: V3, r = 0.009, o: { m?: number } = {}): this {
    const q = quatFromY(n);
    const prof: LP[] = [{ r, y: 0, e: 0 }, { r: r * 0.78, y: r * 0.55, e: 0.7 }, { r: 0, y: r * 0.85, e: 0.8 }];
    return this.add(rawLathe(prof, 6, { crease: 80 }), { p, q, m: o.m ?? Mat.METAL });
  }

  /** Row of bolts/rivets between a and b with outward normal n. */
  rivets(a: V3, b: V3, n: V3, count: number, r = 0.008, hex = false): this {
    for (let k = 0; k < count; k++) {
      const t = count === 1 ? 0.5 : k / (count - 1);
      const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      if (hex) this.bolt(p, n, r * 1.3, r);
      else this.rivet(p, n, r);
    }
    return this;
  }

  /** Recessed vent: dark inset box with raised slats. The panel faces +Z in its own frame. */
  grille(w: number, h: number, slats: number, depth = 0.02, o: Opt & { slatMat?: number; vertical?: boolean } = {}): this {
    const { slatMat, vertical, ...place } = o;
    this.group(place, (g) => {
      g.rbox([w, h, depth], Math.min(w, h) * 0.08, 1, { m: Mat.DARK, e: -0.7, p: [0, 0, 0] });
      const sm = slatMat ?? Mat.METAL;
      for (let k = 0; k < slats; k++) {
        const t = (k + 0.5) / slats - 0.5;
        if (vertical) g.box([(w / slats) * 0.5, h * 0.86, depth * 0.55], { p: [t * w, 0, depth * 0.28], m: sm }, 0.35);
        else g.box([w * 0.88, (h / slats) * 0.5, depth * 0.55], { p: [0, t * h, depth * 0.28], r: [-0.35, 0, 0], m: sm }, 0.35);
      }
    });
    return this;
  }

  /**
   * Decal / stencil quad (atlas cell from render/materials/decalTex `Decal`), `w` x `h` metres, facing +Z in the current frame. It is painted
   * in the host material `m` (the shader overlays the ink). `ink` 0 dark, 1 light, 2 secondary paint, 3 primary paint, 4 glow.
   * `curve` > 0 wraps the quad around a cylinder of that radius (axis = Y, the patch faces +Z at its centre).
   */
  decal(cell: number, w: number, h: number, o: Opt & { ink?: number; curve?: number; flip?: boolean } = {}): this {
    const seg = o.curve ? 6 : 1;
    const raw = newRaw();
    raw.d = [];
    const R = o.curve ?? 0;
    for (let sx = 0; sx <= seg; sx++) {
      const t = sx / seg;
      for (const v of [0, 1]) {
        let x = (t - 0.5) * w, z = 0, nx = 0, nz = 1;
        if (R > 0) {
          const a = (t - 0.5) * (w / R);
          x = Math.sin(a) * R;
          z = Math.cos(a) * R - R;
          nx = Math.sin(a);
          nz = Math.cos(a);
        }
        raw.p.push(x, (v - 0.5) * h, z);
        raw.n.push(nx, 0, nz);
        raw.e.push(0);
        raw.d.push(o.flip ? 1 - t : t, v, cell, o.ink ?? 0);
      }
    }
    for (let k = 0; k < seg; k++) {
      const a = k * 2, b = k * 2 + 1, c2 = k * 2 + 2, d = k * 2 + 3;
      raw.i.push(a, c2, b, b, c2, d);
    }
    return this.add(raw, o);
  }

  /** Finish: one indexed BufferGeometry with all kit attributes. */
  toGeometry(): BufferGeometry {
    const g = new BufferGeometry();
    const nv = this.vertexCount;
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('aMat', new BufferAttribute(new Float32Array(this.m), 1));
    g.setAttribute('aEdge', new BufferAttribute(new Float32Array(this.e), 1));
    g.setAttribute('aDec', new BufferAttribute(new Float32Array(this.dc), 4));
    g.setAttribute('aOcc', new BufferAttribute(bakeOcclusion(this.p, this.n, this.i, this.m), 1));
    if (this.skinned) {
      const si = new Uint16Array(nv * 4);
      const sw = new Float32Array(nv * 4);
      for (let k = 0; k < nv; k++) {
        si[k * 4] = this.b[k];
        sw[k * 4] = 1;
      }
      g.setAttribute('skinIndex', new BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
    }
    g.setIndex(new BufferAttribute(nv > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------------------------------------
// Baked occlusion
// ---------------------------------------------------------------------------------------------

/**
 * Cheap baked ambient occlusion per vertex (aOcc: 0 = open, 1 = fully occluded), computed once when a part is built.
 * Every triangle becomes an area-weighted disc sample (centroid, normal, area); each vertex gathers the disc form factor
 * of the samples inside radius R that sit above its tangent plane and face it. A spatial hash keeps it near-linear.
 * Emissive and glass vertices are never occluded. Low tier (geoDetail < 0.7) skips it (all zeros).
 */
const AO_R = 0.085;
function bakeOcclusion(P: number[], N: number[], I: number[], M: number[]): Float32Array {
  const nv = P.length / 3;
  const out = new Float32Array(nv);
  if (DETAIL < 0.7 || nv === 0) return out;
  const nt = I.length / 3;
  const cx = new Float32Array(nt), cy = new Float32Array(nt), cz = new Float32Array(nt);
  const fx = new Float32Array(nt), fy = new Float32Array(nt), fz = new Float32Array(nt), fa = new Float32Array(nt);
  const inv = 1 / AO_R;
  const cells = new Map<number, number[]>();
  const key = (ix: number, iy: number, iz: number): number => ((ix + 512) & 1023) | (((iy + 512) & 1023) << 10) | (((iz + 512) & 1023) << 20);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    fx[t] = nx / l; fy[t] = ny / l; fz[t] = nz / l; fa[t] = l * 0.5;
    cx[t] = (P[a] + P[b] + P[c]) / 3; cy[t] = (P[a + 1] + P[b + 1] + P[c + 1]) / 3; cz[t] = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    const k = key(Math.floor(cx[t] * inv), Math.floor(cy[t] * inv), Math.floor(cz[t] * inv));
    const arr = cells.get(k);
    if (arr) arr.push(t); else cells.set(k, [t]);
  }
  const R2 = AO_R * AO_R;
  for (let v = 0; v < nv; v++) {
    const mid = Math.floor(M[v]);
    if (mid === Mat.EMISSIVE || mid === Mat.GLASS) continue;
    const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2];
    const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
    // start slightly off the surface so coplanar neighbours do not self-occlude
    const ox = px + nx * 0.004, oy = py + ny * 0.004, oz = pz + nz * 0.004;
    const ix = Math.floor(px * inv), iy = Math.floor(py * inv), iz = Math.floor(pz * inv);
    let occ = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const arr = cells.get(key(ix + dx, iy + dy, iz + dz));
      if (!arr) continue;
      for (let q = 0; q < arr.length; q++) {
        const t = arr[q];
        const rx = cx[t] - ox, ry = cy[t] - oy, rz = cz[t] - oz;
        const d2 = rx * rx + ry * ry + rz * rz;
        if (d2 > R2 || d2 < 1e-8) continue;
        const dl = Math.sqrt(d2);
        const c1 = (rx * nx + ry * ny + rz * nz) / dl;
        if (c1 < 0.1) continue;
        const c2 = -(rx * fx[t] + ry * fy[t] + rz * fz[t]) / dl;
        if (c2 <= 0.05) continue;
        // falloff to zero at the radius edge
        const fall = 1 - d2 / R2;
        occ += (fa[t] * c1 * c2 / (3.1416 * d2 + fa[t])) * fall;
      }
    }
    out[v] = Math.min(1, occ * 2.4);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// BufferGeometry utilities
// ---------------------------------------------------------------------------------------------

/** Mirror a kit geometry across X (right limb from left limb). Fixes winding and normals. */
export function mirrorX(src: BufferGeometry): BufferGeometry {
  const g = src.clone();
  const pos = g.getAttribute('position') as BufferAttribute;
  const nor = g.getAttribute('normal') as BufferAttribute;
  for (let k = 0; k < pos.count; k++) {
    pos.setX(k, -pos.getX(k));
    nor.setX(k, -nor.getX(k));
  }
  // decal text must still read left to right on the mirrored limb
  const dec = g.getAttribute('aDec') as BufferAttribute | undefined;
  if (dec) for (let k = 0; k < dec.count; k++) if (dec.getZ(k) > 0.5) dec.setX(k, 1 - dec.getX(k));
  const idx = g.getIndex()!;
  for (let t = 0; t < idx.count; t += 3) {
    const b = idx.getX(t + 1), c = idx.getX(t + 2);
    idx.setX(t + 1, c);
    idx.setX(t + 2, b);
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  idx.needsUpdate = true;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * Merge kit geometries (same attribute set) into one, optionally baking a matrix into each.
 * This is the general "merge utility"; Geo already merges its own primitives.
 */
export function mergeKit(list: BufferGeometry[], matrices?: Matrix4[]): BufferGeometry {
  const first = list[0];
  const names = Object.keys(first.attributes);
  const out = new BufferGeometry();
  let nv = 0;
  let ni = 0;
  for (const g of list) {
    nv += g.getAttribute('position').count;
    ni += g.getIndex() ? g.getIndex()!.count : g.getAttribute('position').count;
  }
  const arrays: Record<string, Float32Array | Uint16Array> = {};
  for (const name of names) {
    const a = first.getAttribute(name);
    arrays[name] = a.array instanceof Uint16Array ? new Uint16Array(nv * a.itemSize) : new Float32Array(nv * a.itemSize);
  }
  const indices = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0;
  let io = 0;
  const nm = new Matrix3();
  const tv = new Vector3();
  list.forEach((g, gi) => {
    const m = matrices?.[gi];
    const count = g.getAttribute('position').count;
    for (const name of names) {
      const a = g.getAttribute(name);
      const dst = arrays[name];
      const is = a.itemSize;
      for (let k = 0; k < count; k++) {
        for (let c = 0; c < is; c++) dst[(vo + k) * is + c] = a.getComponent(k, c);
        if (m && name === 'position') {
          tv.set(dst[(vo + k) * 3], dst[(vo + k) * 3 + 1], dst[(vo + k) * 3 + 2]).applyMatrix4(m);
          dst[(vo + k) * 3] = tv.x; dst[(vo + k) * 3 + 1] = tv.y; dst[(vo + k) * 3 + 2] = tv.z;
        } else if (m && name === 'normal') {
          nm.getNormalMatrix(m);
          tv.set(dst[(vo + k) * 3], dst[(vo + k) * 3 + 1], dst[(vo + k) * 3 + 2]).applyMatrix3(nm).normalize();
          dst[(vo + k) * 3] = tv.x; dst[(vo + k) * 3 + 1] = tv.y; dst[(vo + k) * 3 + 2] = tv.z;
        }
      }
    }
    const idx = g.getIndex();
    if (idx) for (let k = 0; k < idx.count; k++) indices[io + k] = idx.getX(k) + vo;
    else for (let k = 0; k < count; k++) indices[io + k] = k + vo;
    io += idx ? idx.count : count;
    vo += count;
  });
  for (const name of names) {
    const a = first.getAttribute(name);
    out.setAttribute(name, new BufferAttribute(arrays[name], a.itemSize));
  }
  out.setIndex(new BufferAttribute(indices, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** Triangle count of a geometry. */
export function triCount(g: BufferGeometry): number {
  return (g.getIndex() ? g.getIndex()!.count : g.getAttribute('position').count) / 3;
}
