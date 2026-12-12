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
  const path = spline(pts, o.seg ?? (lod() >= 1 ? 3 : 2));
  g.tube(path, r, o.radial ?? (lod() >= 1 ? 6 : 5), { m, v: o.v ?? Var.A });
  if (o.collars !== false && lod() >= 1) {
    for (const [a, b] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]] as Array<[V3, V3]>) {
      const dir: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      g.cyl(r * 1.5, r * 1.5, r * 2.2, 6, 0, { p: lerp3(a, b, r * 1.4 / Math.hypot(...dir)), q: quatFromY(dir), m: M });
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
  const rad = 6;
  g.group({ p: a, q }, (gg) => {
    gg.cyl(r * 1.35, r * 1.35, r * 1.8, rad, 0, { p: [0, r * 0.4, 0], m: M, v: Var.A });
    gg.cyl(r, r, len * frac, rad, r * 0.2, { p: [0, len * frac * 0.5 + r, 0], m: o.body ?? D, capBot: false, bevelSeg: 1 });
    if (lod() >= 2) gg.cyl(r * 1.12, r * 1.12, len * 0.04, rad, 0, { p: [0, len * frac * 0.55 + r, 0], m: M });
    gg.cyl(r * 1.2, r * 1.2, len * 0.05, rad, 0, { p: [0, len * frac + r, 0], m: M });
    gg.cyl(r * 0.5, r * 0.5, len * (1 - frac) - r, 6, 0, { p: [0, len * frac + (len * (1 - frac)) * 0.5, 0], m: M, v: Var.A, capTop: false });
    gg.cyl(r * 1.1, r * 1.1, r * 1.6, rad, 0, { p: [0, len - r * 0.6, 0], m: M, v: Var.A });
    if (o.hose && lod() >= 1) cable(gg, [[r * 1.1, len * frac * 0.5, 0], [r * 3, len * frac * 0.6, r * 1], [r * 2.6, len * frac * 1.0, r * 2]], r * 0.28, D, { collars: false });
  });
}

/** Servo can: ribbed motor drum along an axis (default X) with end cap and wire stub. */
export function servo(g: Geo, p: V3, r: number, len: number, o: { axis?: 'x' | 'y' | 'z'; m?: number; cap?: number; ribs?: number } = {}): void {
  const axis = o.axis ?? 'x';
  const rot: V3 = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  g.group({ p, r: rot }, (gg) => {
    const rad = lod() >= 2 ? 10 : 7;
    gg.cyl(r, r, len, rad, r * 0.12, { m: o.m ?? D, bevelSeg: 1 });
    const ribs = o.ribs ?? 3;
    for (let k = 0; k < ribs; k++) gg.cyl(r * 1.06, r * 1.06, len * 0.07, rad, 0, { p: [0, (k / Math.max(1, ribs - 1) - 0.5) * len * 0.6, 0], m: M });
    gg.cyl(r * 0.55, r * 0.55, len * 0.1, 8, 0, { p: [0, len * 0.5, 0], m: o.cap ?? M, v: Var.A });
    gg.cyl(r * 0.2, r * 0.2, len * 0.18, 5, 0, { p: [0, -len * 0.55, 0], m: M });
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
    const glow = (o.m ?? E) === E;
    // glowing windings get a solid brass former so the gaps between turns read as metal (not background) and a fat wire (turns nearly touch)
    if (o.core !== undefined) gg.cyl(R * 0.94, R * 0.94, len, lod() >= 1 ? 10 : 7, 0, { m: o.core });
    else if (glow) gg.cyl(R * 0.93, R * 0.93, len * 0.99, lod() >= 1 ? 10 : 7, 0, { m: M, v: Var.B, capTop: false, capBot: false });
    const wire = glow ? Math.max(r * 1.15, (len / n) * 0.4) : r * 1.15;
    // one continuous winding (cheaper than stacked rings, reads as a real wound coil)
    helix(gg, [0, 0, 0], R, wire, n, len * (1 - 0.5 / n), o.m ?? E, o.v ?? 0, { seg: lod() >= 2 ? 8 : 6, radial: lod() >= 1 ? 5 : 4 });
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
    g.torus(size * 0.5, size * 0.14, { p, q, radial: 8, tube: 4, m, v: k % 3 === 0 ? Var.C : 0, e: 0.2 });
    g.cyl(size * 0.14, size * 0.14, size * 0.9, 4, 0, { p, q: q.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)), m });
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
    // the eye: a tall emissive bar (readable at fight distance) with a hotter second-colour core
    gg.box([w * 0.9, h * 0.62, dp * 0.4], { p: [0, 0, dp * 0.46], m: o.glow ?? E }, 0.1);
    gg.box([w * 0.74, h * 0.2, dp * 0.3], { p: [0, 0, dp * 0.62], m: o.glow ?? E, v: 1 }, 0.1);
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

/** Jagged lightning bolt (emissive tube with random kinks) between a and b. Static, but reads as a live arc. */
export function arcBolt(g: Geo, a: V3, b: V3, seed = 1, r = 0.0045, jag = 0.035, m: number = E, v = 1): void {
  const n = lod() >= 2 ? 7 : 4;
  const pts: V3[] = [];
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const edge = k === 0 || k === n ? 0 : 1;
    const j = (x: number): number => (Math.sin(seed * 37.7 + k * 12.9898 + x * 78.233) * 43758.5453 % 1) * jag * edge;
    pts.push([a[0] + dx * t + j(1), a[1] + dy * t + j(2), a[2] + dz * t + j(3)]);
  }
  g.tube(pts, r, 4, { m, v, caps: false });
}

/** Helical wire / spring around local Y (continuous tube, cheaper and nicer than stacked rings). */
export function helix(g: Geo, p: V3, R: number, r: number, turns: number, len: number, m: number = M, v = 0, o: { rot?: V3; seg?: number; radial?: number; taper?: number } = {}): void {
  const per = o.seg ?? (lod() >= 2 ? 8 : 6);
  const n = Math.max(4, Math.round(turns * per));
  const pts: V3[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const a = t * turns * Math.PI * 2;
    const rr = R * (1 + ((o.taper ?? 1) - 1) * t);
    pts.push([Math.cos(a) * rr, (t - 0.5) * len, Math.sin(a) * rr]);
  }
  g.group({ p, r: o.rot }, (gg) => gg.tube(pts, r, o.radial ?? 4, { m, v, caps: true }));
}

/**
 * Tesla coil tower along +Y from p: ceramic foot, tapering copper winding (ridged lathe), toroid collar, spire and a glowing tip.
 * Silhouette piece for VOLTA; `glow` draws the tip + a crackling gap lamp.
 */
export function teslaCoil(g: Geo, p: V3, r: number, h: number, o: { rot?: V3; glow?: boolean; rings?: number } = {}): void {
  g.group({ p, r: o.rot }, (gg) => {
    const hi = lod() >= 1;
    gg.cyl(r * 1.3, r * 1.45, h * 0.07, hi ? 12 : 8, 0.004, { p: [0, h * 0.035, 0], m: P, v: Var.A, bevelSeg: 1 });
    gg.cyl(r * 0.8, r * 1.0, h * 0.04, hi ? 12 : 8, 0, { p: [0, h * 0.09, 0], m: M, v: Var.A });
    // brass-wound tapering core with a glowing winding over it
    gg.lathe(roundProfile([[r * 0.01, h * 0.1], [r * 0.82, h * 0.1], [r * 0.58, h * 0.78], [r * 0.01, h * 0.78]], 0, 1), hi ? 12 : 8, { m: M, v: Var.B });
    helix(gg, [0, (h * 0.1 + h * 0.78) / 2, 0], r * 0.87, Math.max(r * 0.13, (h * 0.66 / (o.rings ?? 8)) * 0.4), o.rings ?? 8, h * 0.66, E, 1, { taper: 0.7, seg: hi ? 8 : 5, radial: 4 });
    gg.torus(r * 0.98, r * 0.3, { p: [0, h * 0.84, 0], radial: hi ? 16 : 8, tube: 6, m: M, v: Var.A, s: [1, 0.75, 1] });
    gg.cyl(r * 0.05, r * 0.09, h * 0.2, 5, 0, { p: [0, h * 0.95, 0], m: M });
    if (o.glow !== false) gg.sphere(r * 0.26, { p: [0, h * 1.06, 0], radial: 8, rings: 5, m: E, v: 1 });
  });
}

/** Wire-mesh cage / roll bar over a point: n bent rods (half hoops) around local Y. */
export function hoop(g: Geo, p: V3, R: number, r: number, o: { rot?: V3; arc?: number; m?: number; v?: number } = {}): void {
  g.torus(R, r, { p, r: o.rot, radial: lod() >= 1 ? 14 : 8, tube: 4, m: o.m ?? M, v: o.v ?? 0, arc: o.arc });
}

/** Salvaged road sign / plate: thin bent plate with a dark rim line, optional stencil, rivets. Faces +Z. */
export function sign(g: Geo, p: V3, w: number, h: number, o: { r?: V3; m?: number; v?: number; cell?: number; ink?: number; shape?: 'rect' | 'diamond' | 'oct'; bend?: number } = {}): void {
  g.group({ p, r: o.r }, (gg) => {
    const hw = w / 2, hh = h / 2;
    const bend = o.bend ?? 0;
    let pts: Array<[number, number]>;
    if (o.shape === 'diamond') pts = [[0, -hh], [hw, 0], [0, hh], [-hw, 0]];
    else if (o.shape === 'oct') { const c = Math.min(hw, hh) * 0.42; pts = [[-hw + c, -hh], [hw - c, -hh], [hw, -hh + c], [hw, hh - c], [hw - c, hh], [-hw + c, hh], [-hw, hh - c], [-hw, -hh + c]]; }
    else pts = [[-hw, -hh], [hw, -hh + bend], [hw, hh], [-hw, hh - bend]];
    gg.plate(pts, 0.012, 0.004, { m: o.m ?? P, v: o.v ?? 0, bevelSeg: 1 });
    if (o.cell !== undefined) gg.decal(o.cell, w * 0.78, h * 0.5, { p: [0, 0, 0.0075], ink: o.ink ?? 0, m: o.m ?? P });
    if (lod() >= 1) gg.rivets([-hw * 0.7, hh * 0.78, 0.008], [hw * 0.7, hh * 0.78, 0.008], [0, 0, 1], 2, 0.008);
  });
}

/** Salvaged tyre: tread torus + hub plate, axis along local Z by default (rot to taste). */
export function tyre(g: Geo, p: V3, R: number, w: number, o: { rot?: V3; hub?: boolean } = {}): void {
  g.group({ p, r: o.rot }, (gg) => {
    const hi = lod() >= 1;
    gg.torus(R, w * 0.5, { radial: hi ? 20 : 12, tube: 6, m: D, v: Var.A, s: [1, 1, 1.15] });
    if (hi) for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; gg.box([w * 0.16, w * 0.2, w * 0.8], { p: [Math.cos(a) * (R + w * 0.46), Math.sin(a) * (R + w * 0.46), 0], r: [0, 0, a], m: D, v: Var.A }, 0.2); }
    if (o.hub !== false) gg.cyl(R * 0.74, R * 0.74, w * 0.3, hi ? 14 : 8, 0.004, { r: [Math.PI / 2, 0, 0], m: M, v: Var.C });
  });
}

/** Gas bottle / canister: rounded lathe body, neck collar, valve wheel. Axis +Y at p. */
export function bottle(g: Geo, p: V3, r: number, h: number, o: { rot?: V3; m?: number; v?: number } = {}): void {
  g.group({ p, r: o.rot }, (gg) => {
    gg.lathe(roundProfile([[0, -h / 2], [r, -h / 2, r * 0.6], [r, h * 0.28, r * 0.8], [r * 0.34, h * 0.5, r * 0.5], [0, h * 0.5]], 0, 3), lod() >= 1 ? 14 : 8, { m: o.m ?? P, v: o.v ?? 0 });
    gg.cyl(r * 0.2, r * 0.26, h * 0.12, 6, 0, { p: [0, h * 0.54, 0], m: M, v: Var.C });
    gg.torus(r * 0.22, 0.007, { p: [0, h * 0.61, 0], r: [Math.PI / 2, 0, 0], radial: 10, tube: 4, m: S, v: Var.C });
    gg.cyl(r * 1.02, r * 1.02, h * 0.07, lod() >= 1 ? 14 : 8, 0, { p: [0, -h * 0.3, 0], m: M, v: Var.C });
    gg.cyl(r * 1.02, r * 1.02, h * 0.07, lod() >= 1 ? 14 : 8, 0, { p: [0, h * 0.12, 0], m: M, v: Var.C });
  });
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
