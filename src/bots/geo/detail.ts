/**
 * Hard-surface detail macros on top of the kit: the "greeble vocabulary" every maker builds its parts from
 * (cables, rams, servos, vents, coils, nozzles, bellows, plate layering, stencils).
 * All take positions in the current Geo frame. `lod()` gates micro detail so the Low tier stays cheap.
 */
import { Quaternion, Vector3 } from 'three';
import { Geo, Mat, Var, geoDetail, mv, quatFromY, rawLathe, roundProfile, type LP, type V3 } from './kit';
import { Decal } from '../../render/materials/decalTex';

export { Decal };

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;

/** 0 = low tier, 1 = medium, 2 = high */
export function lod(): 0 | 1 | 2 {
  const d = geoDetail();
  return d >= 0.99 ? 2 : d >= 0.7 ? 1 : 0;
}

const v3 = (a: V3): Vector3 => new Vector3(a[0], a[1], a[2]);
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** quaternion aligning +Z (a decal / panel normal) with direction n */
export function quatFromZ(n: V3): Quaternion {
  return new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), v3(n).normalize());
}

/** Catmull-Rom through key points -> dense polyline */
export function spline(pts: V3[], perSeg = 4): V3[] {
  const out: V3[] = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg, t2 = t * t, t3 = t2 * t;
      const o: number[] = [];
      for (let k = 0; k < 3; k++) o.push(0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
      out.push(o as V3);
    }
  }
  out.push(pts[n - 1]);
  return out;
}

/** Cable / hose through key points with end collars. */
export function cable(g: Geo, pts: V3[], r = 0.012, m: number = D, o: { v?: number; collars?: boolean; radial?: number; seg?: number } = {}): void {
  const path = spline(pts, o.seg ?? (lod() >= 1 ? 4 : 2));
  g.tube(path, r, o.radial ?? (lod() >= 1 ? 7 : 5), { m, v: o.v ?? Var.A });
  if (o.collars !== false && lod() >= 1) {
    for (const [a, b] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]] as Array<[V3, V3]>) {
      const dir: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      g.cyl(r * 1.5, r * 1.5, r * 2.2, 8, r * 0.2, { p: lerp3(a, b, r * 1.4 / Math.hypot(...dir)), q: quatFromY(dir), m: M });
    }
  }
}

/** Hydraulic ram between a and b: barrel with ribs + chrome rod + clevis mounts + hose stub. */
export function ram(g: Geo, a: V3, b: V3, r = 0.028, o: { frac?: number; hose?: boolean; body?: number } = {}): void {
  const dir = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = dir.length();
  dir.normalize();
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir);
  const frac = o.frac ?? 0.58;
  g.group({ p: a, q }, (gg) => {
    gg.cyl(r * 1.35, r * 1.35, r * 1.8, 8, r * 0.25, { p: [0, r * 0.4, 0], m: M, v: Var.A });
    gg.cyl(r, r, len * frac, 10, r * 0.22, { p: [0, len * frac * 0.5 + r, 0], m: o.body ?? D, capBot: false });
    if (lod() >= 1) {
      gg.cyl(r * 1.12, r * 1.12, len * 0.04, 10, 0, { p: [0, len * frac * 0.3 + r, 0], m: M });
      gg.cyl(r * 1.12, r * 1.12, len * 0.04, 10, 0, { p: [0, len * frac * 0.75 + r, 0], m: M });
    }
    gg.cyl(r * 1.2, r * 1.2, len * 0.05, 10, 0, { p: [0, len * frac + r, 0], m: M });
    gg.cyl(r * 0.5, r * 0.5, len * (1 - frac) - r, 8, 0, { p: [0, len * frac + (len * (1 - frac)) * 0.5, 0], m: M, v: Var.A, capTop: false });
    gg.cyl(r * 1.1, r * 1.1, r * 1.6, 8, r * 0.2, { p: [0, len - r * 0.6, 0], m: M, v: Var.A });
    if (o.hose && lod() >= 1) cable(gg, [[r * 1.1, len * frac * 0.5, 0], [r * 3, len * frac * 0.6, r * 1], [r * 2.6, len * frac * 1.0, r * 2]], r * 0.28, D, { collars: false });
  });
}

/** Servo can: ribbed motor drum along an axis (default X) with end cap and wire stub. */
export function servo(g: Geo, p: V3, r: number, len: number, o: { axis?: 'x' | 'y' | 'z'; m?: number; cap?: number; ribs?: number } = {}): void {
  const axis = o.axis ?? 'x';
  const rot: V3 = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  g.group({ p, r: rot }, (gg) => {
    gg.cyl(r, r, len, 14, r * 0.12, { m: o.m ?? D });
    const ribs = o.ribs ?? 3;
    for (let k = 0; k < ribs; k++) gg.cyl(r * 1.06, r * 1.06, len * 0.07, 14, 0, { p: [0, (k / Math.max(1, ribs - 1) - 0.5) * len * 0.6, 0], m: M });
    gg.cyl(r * 0.55, r * 0.55, len * 0.1, 10, 0, { p: [0, len * 0.5, 0], m: o.cap ?? M, v: Var.A });
    gg.cyl(r * 0.2, r * 0.2, len * 0.18, 6, 0, { p: [0, -len * 0.55, 0], m: M });
  });
}

/** Heat-sink fin block: n thin fins standing off a base along Z (faces +Y up). */
export function fins(g: Geo, p: V3, w: number, h: number, d: number, n: number, m: number = M, o: { rot?: V3 } = {}): void {
  g.group({ p, r: o.rot ?? [0, 0, 0] }, (gg) => {
    gg.box([w, h * 0.16, d], { p: [0, -h * 0.42, 0], m: D }, 0.3);
    for (let k = 0; k < n; k++) {
      const x = (k / Math.max(1, n - 1) - 0.5) * (w * 0.92);
      gg.box([w / n * 0.38, h * 0.84, d * 0.94], { p: [x, h * 0.08, 0], m, v: Var.A }, 0.5);
    }
  });
}

/** Accordion bellows along Y. */
export function bellows(g: Geo, p: V3, r: number, len: number, folds = 5, o: { m?: number; r?: V3 } = {}): void {
  const pts: Array<[number, number, number?]> = [[r * 0.82, -len / 2, 0]];
  for (let k = 0; k < folds; k++) {
    const y0 = -len / 2 + ((k + 0.5) / folds) * len;
    pts.push([r * 1.12, y0 - len / folds * 0.18, 0], [r * 0.8, y0 + len / folds * 0.22, 0]);
  }
  pts.push([r * 0.82, len / 2, 0]);
  const prof: LP[] = pts.map(([rr, y]) => ({ r: rr, y, e: 0.35 }));
  g.add(rawLathe(prof, lod() >= 1 ? 14 : 8, { crease: 20 }), { p, r: o.r, m: o.m ?? D, v: Var.A });
}

/** Round bolt cluster ring: n hex bolts on a circle of radius R in the plane facing n (default +Z). */
export function boltRing(g: Geo, p: V3, R: number, n: number, r = 0.008, nrm: V3 = [0, 0, 1], start = 0): void {
  if (lod() < 1) return;
  const q = quatFromZ(nrm);
  g.group({ p, q }, (gg) => {
    for (let k = 0; k < n; k++) {
      const a = start + (k / n) * Math.PI * 2;
      gg.cyl(r, r, r * 0.9, 6, 0, { p: [Math.cos(a) * R, Math.sin(a) * R, r * 0.45], r: [Math.PI / 2, 0, 0], m: M, facet: true, capBot: false, e: 0.3 });
    }
  });
}

/** Row of socket screws / bolt heads along a line, facing n. */
export function screws(g: Geo, a: V3, b: V3, n: V3, count: number, r = 0.008): void {
  if (lod() < 1) return;
  g.rivets(a, b, n, count, r, true);
}

/** Row of small LED lights (emissive pills) between a and b facing +Z (frame-local). */
export function ledRow(g: Geo, a: V3, b: V3, count: number, size = 0.012, v = 0): void {
  for (let k = 0; k < count; k++) {
    const t = count === 1 ? 0.5 : k / (count - 1);
    const p = lerp3(a, b, t);
    g.box([size * 1.6, size, size * 0.6], { p, m: E, v }, 0.1);
  }
}

/** Coil winding: n tori stacked along local Y (emissive wire) around a core drum. */
export function coil(g: Geo, p: V3, R: number, r: number, n: number, len: number, o: { m?: number; v?: number; core?: number; rot?: V3 } = {}): void {
  g.group({ p, r: o.rot }, (gg) => {
    if (o.core !== undefined) gg.cyl(R * 0.94, R * 0.94, len, 14, 0, { m: o.core });
    for (let k = 0; k < n; k++) gg.torus(R, r, { p: [0, (k / Math.max(1, n - 1) - 0.5) * len, 0], radial: lod() >= 2 ? 13 : lod() >= 1 ? 10 : 8, tube: 3, m: o.m ?? E, v: o.v ?? 0 });
  });
}

/** Exhaust / thruster nozzle along local +Y (outward = +Y): flared bell with emissive throat. */
export function nozzle(g: Geo, p: V3, dir: V3, r: number, len: number, o: { m?: number; glow?: number; vanes?: boolean } = {}): void {
  const q = quatFromY(dir);
  g.group({ p, q }, (gg) => {
    const prof = roundProfile([[r * 0.7, -len * 0.5, 0], [r * 0.82, -len * 0.1, 0.01], [r * 1.25, len * 0.5, 0.01], [r * 1.12, len * 0.5, 0], [r * 0.7, len * 0.05, 0]], 0.012, 2);
    gg.lathe(prof, lod() >= 1 ? (r < 0.05 ? 12 : 16) : 8, { m: o.m ?? D });
    gg.cyl(r * 1.14, r * 1.14, len * 0.1, lod() >= 1 ? 12 : 8, r * 0.06, { p: [0, len * 0.5, 0], m: M, v: Var.A, capTop: false });
    gg.cyl(r * 0.92, r * 0.92, len * 0.05, 10, 0, { p: [0, len * 0.3, 0], m: o.glow !== undefined ? o.glow : E, v: 1 });
    if (o.vanes && lod() >= 1) for (let k = 0; k < 6; k++) gg.box([r * 1.6, len * 0.06, r * 0.1], { p: [0, len * 0.2, 0], r: [0, (k / 6) * Math.PI, 0], m: M }, 0.4);
  });
}

/** Chain between two points hanging with `sag` (metres, -Y): alternating link orientation. Returns nothing. */
export function chain(g: Geo, a: V3, b: V3, links: number, size = 0.03, sag = 0.05, m: number = M): void {
  for (let k = 0; k < links; k++) {
    const t = (k + 0.5) / links;
    const p = lerp3(a, b, t);
    p[1] -= Math.sin(t * Math.PI) * sag;
    const dir = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const q = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), dir);
    const roll = new Quaternion().setFromAxisAngle(dir, k % 2 ? Math.PI / 2 : 0);
    q.premultiply(roll);
    g.torus(size * 0.5, size * 0.14, { p, q, radial: 10, tube: 5, m, v: k % 3 === 0 ? Var.C : 0, e: 0.2 });
    g.cyl(size * 0.14, size * 0.14, size * 0.9, 5, 0, { p, q: q.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)), m });
  }
}

/** Armor plate: chamfered box with an optional inset panel face (recessed dark window) and stencil decal. */
export function plate(g: Geo, size: V3, ch: number, o: { p?: V3; r?: V3; m?: number; v?: number; taper?: [number, number]; taperBot?: [number, number]; shear?: [number, number]; e?: number; b?: number } = {}): void {
  g.cbox(size, ch, { p: o.p, r: o.r, m: o.m ?? P, v: o.v, taper: o.taper, taperBot: o.taperBot, shear: o.shear, e: o.e, b: o.b });
}

/** Extruded armour shell from a FRONT outline (x,y), thickness `depth` along Z, centred on z. */
export function shellFront(g: Geo, pts: Array<[number, number]>, depth: number, o: { p?: V3; r?: V3; m?: number; v?: number; bevel?: number; seg?: number } = {}): void {
  g.plate(pts, depth, o.bevel ?? 0.014, { p: o.p, r: o.r, m: o.m ?? P, v: o.v, bevelSeg: o.seg ?? 1 });
}

/** Extruded armour shell from a SIDE outline (z forward, y up), thickness `width` along X, centred on x. */
export function shellSide(g: Geo, pts: Array<[number, number]>, width: number, o: { p?: V3; m?: number; v?: number; bevel?: number; seg?: number } = {}): void {
  g.plate(pts, width, o.bevel ?? 0.014, { p: o.p, r: [0, -Math.PI / 2, 0], m: o.m ?? P, v: o.v, bevelSeg: o.seg ?? 1 });
}

/** Mirror an outline across x (for symmetric front shells built from half outlines). */
export function mirrorOutline(half: Array<[number, number]>): Array<[number, number]> {
  const right = half.map(([x, y]) => [x, y] as [number, number]);
  const left = half.slice().reverse().map(([x, y]) => [-x, y] as [number, number]);
  return [...right, ...left];
}

/** Thin dark recessed seam strip between layers (panel gap look): a flat dark box slightly proud of the base. */
export function seam(g: Geo, p: V3, size: V3, r?: V3): void {
  g.box(size, { p, r, m: D, e: -0.8 }, 0);
}

/** Stencil label: small flat plate carrying a decal (decal is painted straight onto the host material). */
export function label(g: Geo, cell: number, p: V3, w: number, h: number, nrm: V3 = [0, 0, 1], ink = 0, m: number = P, o: { curve?: number; roll?: number; flip?: boolean } = {}): void {
  const q = quatFromZ(nrm);
  if (o.roll) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), o.roll));
  g.decal(cell, w, h, { p, q, ink, m, curve: o.curve, flip: o.flip });
}

/** Hazard bar (diagonal stripes). */
export function hazard(g: Geo, size: V3, p: V3, o: { r?: V3; m?: number } = {}): void {
  g.cbox(size, Math.min(0.012, size[1] * 0.3), { p, r: o.r, m: o.m ?? P, v: Var.A });
}

/** Vertical louvre vent (frame + angled slats) facing +Z. */
export function louvre(g: Geo, p: V3, w: number, h: number, n: number, o: { r?: V3; m?: number; q?: Quaternion } = {}): void {
  g.group({ p, r: o.r, q: o.q }, (gg) => {
    gg.rbox([w, h, 0.018], Math.min(w, h) * 0.1, 1, { m: D, e: -0.8 });
    for (let k = 0; k < n; k++) {
      const y = ((k + 0.5) / n - 0.5) * h * 0.86;
      gg.box([w * 0.88, h / n * 0.34, 0.016], { p: [0, y, 0.012], r: [-0.55, 0, 0], m: o.m ?? M }, 0.4);
    }
  });
}

/** Glowing visor / lens strip: dark housing + glass + emissive core. */
export function visor(g: Geo, p: V3, w: number, h: number, o: { ch?: number; depth?: number; r?: V3; glow?: number } = {}): void {
  const dp = o.depth ?? 0.04;
  g.group({ p, r: o.r }, (gg) => {
    gg.cbox([w, h, dp], o.ch ?? Math.min(h * 0.3, 0.012), { m: D });
    gg.cbox([w * 0.92, h * 0.74, dp * 0.9], Math.min(h * 0.2, 0.01), { p: [0, 0, dp * 0.12], m: GL });
    gg.box([w * 0.86, h * 0.34, dp * 0.4], { p: [0, 0, dp * 0.42], m: o.glow ?? E }, 0.1);
  });
}

/** Round emitter lens (reactor / lamp): ring + glass dome + emissive centre. Faces +Z. */
export function lens(g: Geo, p: V3, r: number, o: { nrm?: V3; ring?: number; glow?: number; v?: number } = {}): void {
  const q = quatFromZ(o.nrm ?? [0, 0, 1]);
  g.group({ p, q }, (gg) => {
    gg.torus(r, r * 0.16, { radial: lod() >= 1 ? 20 : 12, tube: 6, m: o.ring ?? M, p: [0, 0, 0] });
    gg.cyl(r, r, r * 0.3, 18, 0, { r: [Math.PI / 2, 0, 0], p: [0, 0, -r * 0.1], m: D });
    gg.cyl(r * 0.78, r * 0.78, r * 0.18, 18, 0, { r: [Math.PI / 2, 0, 0], p: [0, 0, r * 0.02], m: o.glow ?? E, v: o.v ?? 0 });
    gg.sphere(r * 0.8, { p: [0, 0, r * 0.02], s: [1, 1, 0.28], m: GL, v: 1, radial: 14, rings: 6 });
  });
}

/** Quick triangular / polygonal plate from 2D outline (XY plane, thickness Z) with bevel. */
export function blade(g: Geo, pts: Array<[number, number]>, thick: number, o: { p?: V3; r?: V3; m?: number; v?: number; bevel?: number } = {}): void {
  g.plate(pts, thick, o.bevel ?? 0.006, { p: o.p, r: o.r, m: o.m ?? M, v: o.v ?? Var.A, bevelSeg: 1 });
}

/** A pin joint: cross-drilled axle with end caps along X at p. */
export function pin(g: Geo, p: V3, r: number, len: number): void {
  g.cyl(r, r, len, 10, r * 0.2, { p, r: [0, 0, Math.PI / 2], m: M, v: Var.A });
  for (const s of [-1, 1]) g.cyl(r * 1.5, r * 1.5, r * 0.5, 10, r * 0.1, { p: [p[0] + s * len * 0.5, p[1], p[2]], r: [0, 0, Math.PI / 2], m: D });
}

/** Weld bead: a wobbly thin tube between two points (scrapyard). */
export function weld(g: Geo, a: V3, b: V3, r = 0.006, seed = 1): void {
  const pts: V3[] = [];
  const n = 7;
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const w = Math.sin(seed * 12.9 + k * 2.3) * r * 1.2;
    const p = lerp3(a, b, t);
    pts.push([p[0] + w, p[1] + w * 0.6, p[2] + w * 0.8]);
  }
  g.tube(pts, r, 5, { m: M, v: Var.B, caps: false });
}

export { mv, P, S, M, D, E, GL };
