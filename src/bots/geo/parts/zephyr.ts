/**
 * ZEPHYR Motion: slim, aerodynamic, swept fins, thin limbs, carbon fibre.
 * Silhouette: tall and narrow, lofted gloss-white shells over carbon, swept blade fins, wasp waist, long springy legs.
 * Identity: white clearcoat + carbon weave + cyan light lines; wrist thrusters (Jet Fist) and rear knee boosters.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var, type Section } from '../kit';
import { Decal, bellows, cable, coil, label, lod, louvre, nozzle, plate, ram, servo, shellFront, shellSide, visor, ledRow, boltRing, screws } from '../detail';
import type { PartDef } from '../../data/types';
import { Quaternion, Vector3 } from 'three';
type V3 = [number, number, number];

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;
const CF = Var.B; // carbon weave


type Sta = Array<[number, number, number]>;
/** Light strip glued to a fairing's skin: follows the loft stations (y, rx, rz) at polar angle `ang` (0 = +x, PI/2 = +z) from y0 to y1, so it never floats off the body. */
function surfBar(g: Geo, st: Sta, ang: number, y0: number, y1: number, w = 0.01, m = E, grow = 1.0): void {
  const at = (y: number): V3 => {
    // stations run bottom-to-top or top-to-bottom: find the bracketing pair
    let a = st[0], b = st[st.length - 1];
    for (let i = 0; i < st.length - 1; i++) {
      const lo = Math.min(st[i][0], st[i + 1][0]), hi = Math.max(st[i][0], st[i + 1][0]);
      if (y >= lo && y <= hi) { a = st[i]; b = st[i + 1]; break; }
    }
    const t = a[0] === b[0] ? 0 : Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
    const rx = a[1] + (b[1] - a[1]) * t, rz = a[2] + (b[2] - a[2]) * t;
    return [Math.cos(ang) * rx * grow, y, Math.sin(ang) * rz * grow];
  };
  const A = at(y0), B = at(y1);
  const dir = new Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
  const len = dir.length();
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize());
  g.box([w, len, w], { p: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2], q, m }, 0.1);
}

/** round limb fairing along Y from y0 (bottom) to y1 (top): radii (rx, rz) per station */
function fairing(g: Geo, st: Array<[number, number, number]>, m: number, o: { v?: number; p?: [number, number, number]; cx?: number; k?: number } = {}): void {
  const secs: Section[] = st.map(([y, rx, rz]) => ({ y, w: rx * 2, d: rz * 2, r: Math.min(rx, rz) * 0.9, cx: o.cx ?? 0 }));
  g.loft(secs, { m, v: o.v, p: o.p, k: o.k ?? (lod() >= 1 ? 3 : 2) });
}

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.cyl(0.05, 0.06, neck + 0.12, 10, 0, { p: [0, -neck * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, -neck * 0.5, 0], 0.062, neck + 0.04, 3, { m: S });
  // lofted gloss skull
  fairing(g, [[h * 0.02, w * 0.3, d * 0.3], [h * 0.3, w * 0.46, d * 0.46], [h * 0.62, w * 0.5, d * 0.48], [h * 0.9, w * 0.4, d * 0.36], [h * 1.0, w * 0.22, d * 0.2]], P, { cx: 0 });
  // carbon face mask + wrap visor
  shellSide(g, [[d * 0.1, h * 0.14], [d * 0.5, h * 0.18], [d * 0.58, h * 0.46], [d * 0.46, h * 0.64], [d * 0.1, h * 0.7]], w * 0.66, { m: S, v: CF, bevel: 0.01 });
  visor(g, [0, h * 0.5, d * 0.575], w * 0.76, h * 0.14, { depth: 0.04, r: [0.14, 0, 0] });
  g.both((gg, s) => {
    visor(gg, [s * w * 0.4, h * 0.5, d * 0.36], d * 0.4, h * 0.12, { depth: 0.03, r: [0, s * (Math.PI / 2 - 0.5), 0] });
    // swept crest blade (side) and back fin
    shellSide(gg, [[-d * 0.2, h * 0.9], [-d * 1.1, h * 1.18], [-d * 0.5, h * 0.74]], 0.012, { p: [s * w * 0.18, 0, 0], m: P, bevel: 0.004 });
    shellSide(gg, [[-d * 0.3, h * 0.84], [-d * 0.95, h * 1.0], [-d * 0.5, h * 0.72]], 0.008, { p: [s * w * 0.24, 0, 0], m: S, v: CF, bevel: 0.003 });
    // cheek intakes + ear caps
    servo(gg, [s * (w * 0.5 + 0.015), h * 0.34, -d * 0.08], 0.05, 0.05, { axis: 'x', m: S, cap: E, ribs: 2 });
    gg.box([0.012, h * 0.2, d * 0.22], { p: [s * (w * 0.44), h * 0.22, d * 0.2], r: [0, 0, s * 0.2], m: E }, 0.1);
  });
  // face detail: brow ridge, chin vent, jaw light line, dorsal crest fin, twin sensor pips
  plate(g, [w * 0.78, h * 0.07, 0.06], 0.012, { p: [0, h * 0.64, d * 0.49], r: [0.5, 0, 0], m: P });
  g.grille(w * 0.3, h * 0.1, 3, 0.022, { p: [0, h * 0.24, d * 0.5], r: [-0.12, 0, 0], slatMat: M });
  g.box([w * 0.5, 0.008, 0.01], { p: [0, h * 0.13, d * 0.5], r: [0.1, 0, 0], m: E }, 0.1);
  shellSide(g, [[-d * 0.35, h * 0.97], [d * 0.28, h * 0.99], [d * 0.1, h * 1.1], [-d * 0.3, h * 1.06]], 0.014, { m: S, v: CF, bevel: 0.004 });
  for (const x of [-1, 1]) {
    g.cyl(0.012, 0.012, 0.014, 8, 0, { p: [x * w * 0.3, h * 0.7, d * 0.45], r: [Math.PI / 2 - 0.3, 0, 0], m: D });
    g.sphere(0.008, { p: [x * w * 0.3, h * 0.7 + 0.004, d * 0.46], radial: 6, rings: 4, m: E, v: 1 });
  }
  shellSide(g, [[-d * 0.1, h * 0.96], [-d * 0.62, h * 1.04], [-d * 0.5, h * 0.96], [-d * 0.1, h * 0.86]], 0.026, { m: S, v: CF, bevel: 0.006 });
  g.cyl(0.006, 0.01, 0.22, 5, 0, { p: [w * 0.26, h + 0.1, -d * 0.3], r: [-0.5, 0, -0.1], m: M });
  g.cyl(0.006, 0.01, 0.2, 5, 0, { p: [-w * 0.26, h + 0.09, -d * 0.3], r: [-0.5, 0, 0.1], m: M });
  label(g, Decal.WING, [0, h * 0.86, d * 0.4], w * 0.3, w * 0.15, [0, 0.5, 1], 0, P);
  label(g, Decal.ZEPHYR, [w * 0.5 - 0.02, h * 0.74, d * 0.04], d * 0.4, d * 0.2, [1, 0, 0.05], 0, P, { curve: 0 });
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.5, d * 0.5], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  // inner frame + waist
  plate(g, [w * 0.4, h * 0.2, d * 0.5], 0.02, { p: [0, h * 0.1, 0], m: D });
  g.cyl(0.11, 0.13, 0.04, 14, 0.006, { p: [0, 0.015, 0], m: M, v: Var.A });
  // lofted V-torso, gloss white
  const torsoSt: Sta = [[h * 0.06, w * 0.2, d * 0.3], [h * 0.3, w * 0.3, d * 0.4], [h * 0.62, w * 0.4, d * 0.44], [h * 0.9, w * 0.46, d * 0.4], [h * 1.0, w * 0.3, d * 0.3]];
  fairing(g, torsoSt, P);
  // carbon chest plate with cyan underline, keel ridge
  shellFront(g, [[-w * 0.22, h * 0.52], [w * 0.22, h * 0.52], [w * 0.27, h * 0.86], [-w * 0.27, h * 0.86]], 0.04, { p: [0, 0, d * 0.45], m: S, v: CF, bevel: 0.01 });
  g.box([w * 0.46, 0.012, 0.012], { p: [0, h * 0.5, d * 0.49], m: E }, 0.1);
  g.box([0.02, h * 0.36, 0.03], { p: [0, h * 0.7, d * 0.485], m: P }, 0.4);
  shellFront(g, [[-w * 0.17, h * 0.18], [w * 0.17, h * 0.18], [w * 0.22, h * 0.44], [-w * 0.22, h * 0.44]], 0.035, { p: [0, 0, d * 0.43], m: P, bevel: 0.008 });
  ledRow(g, [-w * 0.12, h * 0.3, d * 0.47], [w * 0.12, h * 0.3, d * 0.47], 5, 0.012);
  // reactor
  g.cyl(0.04, 0.04, 0.012, 14, 0, { p: [0, h * 0.62, d * 0.5], r: [Math.PI / 2, 0, 0], m: E, v: 1 });
  g.torus(0.045, 0.006, { p: [0, h * 0.62, d * 0.5], radial: 16, tube: 5, m: M });
  // front dressing: cyan chevron, carbon pectoral intakes with louvres, collarbone struts, flank light lines
  for (const s of [-1, 1]) {
    g.box([w * 0.3, 0.011, 0.012], { p: [s * w * 0.12, h * 0.46, d * 0.5], r: [0, 0, s * 0.42], m: E }, 0.1);
    g.box([w * 0.26, 0.009, 0.012], { p: [s * w * 0.1, h * 0.4, d * 0.5], r: [0, 0, s * 0.42], m: E, v: 1 }, 0.1);
    louvre(g, [s * w * 0.24, h * 0.7, d * 0.46], w * 0.15, h * 0.1, 3, { r: [0, s * -0.3, s * 0.12], m: M });
    plate(g, [w * 0.3, 0.02, 0.03], 0.006, { p: [s * w * 0.2, h * 0.93, d * 0.38], r: [0, s * -0.3, s * -0.25], m: S, v: CF });
    surfBar(g, torsoSt, s > 0 ? 0.62 : Math.PI - 0.62, h * 0.34, h * 0.78, 0.012, E, 1.0);
  }
  label(g, Decal.ZEPHYR, [-w * 0.1, h * 0.8, d * 0.5], w * 0.26, w * 0.13, [0, 0.1, 1], 1, S);
  label(g, Decal.WING, [w * 0.14, h * 0.8, d * 0.5], w * 0.16, w * 0.08, [0, 0.1, 1], 1, S);
  g.both((gg, s) => {
    // swept shoulder fins (blade plates) and shoulder cap
    shellFront(gg, [[w * 0.3, h * 0.92], [shoulderX + 0.12, h * 0.9], [shoulderX + 0.2, h * 0.7], [shoulderX + 0.04, h * 0.84], [w * 0.28, h * 0.78]], 0.018, { p: [0, 0, -d * 0.04], m: P, bevel: 0.006 });
    shellSide(gg, [[-d * 0.2, shoulderY + 0.12], [-d * 0.9, shoulderY + 0.2], [-d * 0.4, shoulderY - 0.04]], 0.012, { p: [s * (shoulderX + 0.02), 0, 0], m: P, bevel: 0.004 });
    // shoulder hub
    gg.cyl(0.08, 0.08, 0.04, 14, 0.004, { p: [s * (shoulderX - 0.02), shoulderY, 0], r: [0, 0, Math.PI / 2], m: S, v: CF });
    gg.torus(0.075, 0.008, { p: [s * (shoulderX + 0.015), shoulderY, 0], r: [0, Math.PI / 2, 0], radial: 18, tube: 5, m: E });
    plate(gg, [shoulderX - w * 0.3, 0.12, d * 0.34], 0.025, { p: [s * (w * 0.3 + (shoulderX - w * 0.3) * 0.5), shoulderY - 0.03, 0], m: S, v: CF });
    // side intake
    louvre(gg, [s * (w * 0.42), h * 0.42, d * 0.1], d * 0.34, h * 0.2, 4, { r: [0, s * Math.PI / 2, 0] });
  });
  // back pack: carbon shell with twin thrusters
  shellSide(g, [[-d * 0.3, h * 0.3], [-d * 0.52, h * 0.34], [-d * 0.6, h * 0.8], [-d * 0.3, h * 0.92]], w * 0.5, { m: S, v: CF, bevel: 0.012 });
  g.both((gg, s) => {
    nozzle(gg, [s * w * 0.15, h * 0.62, -d * 0.62], [0, 0.35, -1], 0.04, 0.09, { m: D, vanes: true });
    gg.box([0.01, h * 0.5, 0.02], { p: [s * w * 0.14, h * 0.6, -d * 0.575], m: E }, 0.1);
  });
  cable(g, [[-w * 0.2, h * 0.9, -d * 0.4], [0, h * 0.95, -d * 0.52], [w * 0.2, h * 0.9, -d * 0.4]], 0.008, D);
  // airbrake wings: swept gloss blades on hinge servos with a carbon insert and a glowing leading edge, plus a lit spine channel
  g.both((gg, s) => {
    const wz = -d * 0.7;
    const a: [number, number] = [w * 0.58, h * 0.66], b: [number, number] = [w * 0.82, h * 1.1];
    shellFront(gg, [[w * 0.12, h * 0.4], a, b, [w * 0.46, h * 1.0], [w * 0.16, h * 0.86]], 0.014, { p: [0, 0, wz], m: P, bevel: 0.005 });
    shellFront(gg, [[w * 0.2, h * 0.48], [w * 0.52, h * 0.68], [w * 0.7, h * 1.0], [w * 0.44, h * 0.93], [w * 0.22, h * 0.82]], 0.008, { p: [0, 0, wz - 0.009], m: S, v: CF, bevel: 0.003 });
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    gg.box([L, 0.009, 0.02], { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, wz], r: [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])], m: E }, 0.1);
    servo(gg, [w * 0.13, h * 0.5, -d * 0.6], 0.03, 0.09, { axis: 'z', m: D, cap: E, ribs: 2 });
    gg.cyl(0.011, 0.011, h * 0.44, 6, 0, { p: [w * 0.3, h * 0.64, -d * 0.66], r: [0.0, 0, -0.5], m: M });
  });
  g.box([0.014, h * 0.6, 0.02], { p: [0, h * 0.6, -d * 0.62], m: E, v: 1 }, 0.1);
  g.both((gg, s) => louvre(gg, [s * w * 0.12, h * 0.3, -d * 0.58], w * 0.1, h * 0.12, 3, { r: [0, Math.PI, 0] }));
  g.cyl(0.06, 0.08, 0.08, 12, 0.006, { p: [0, neckY - 0.02, 0], m: D });
  g.cyl(0.09, 0.09, 0.015, 14, 0, { p: [0, neckY + 0.02, 0], m: M });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.62, d * 0.42], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  fairing(g, [[-ph * 0.5, pw * 0.3, pd * 0.32], [-ph * 0.1, pw * 0.5, pd * 0.5], [ph * 0.45, pw * 0.42, pd * 0.42]], P);
  shellFront(g, [[-pw * 0.2, -ph * 0.4], [pw * 0.2, -ph * 0.4], [pw * 0.08, ph * 0.3], [-pw * 0.08, ph * 0.3]], 0.03, { p: [0, 0, pd * 0.44], m: S, v: CF, bevel: 0.008 });
  g.cyl(0.026, 0.026, 0.01, 10, 0, { p: [0, ph * 0.05, pd * 0.465], r: [Math.PI / 2, 0, 0], m: E, v: 1 });
  // slim waist: carbon column + glowing gyro ring + bellows
  g.cyl(0.075, 0.085, h + 0.02, 12, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, ph * 0.5 + h * 0.48, 0], 0.095, h * 0.8, 6, { m: S });
  g.torus(0.15, 0.012, { p: [0, ph * 0.5 + h * 0.35, 0], radial: 28, tube: 6, m: E });
  g.torus(0.15, 0.02, { p: [0, ph * 0.5 + h * 0.35 - 0.045, 0], radial: 28, tube: 6, m: S, v: CF });
  g.torus(0.15, 0.02, { p: [0, ph * 0.5 + h * 0.35 + 0.045, 0], radial: 28, tube: 6, m: S, v: CF });
  g.sphere(0.1, { p: [0, h, 0], m: D, radial: 14, rings: 7 });
  g.cyl(0.13, 0.13, 0.02, 14, 0.004, { p: [0, h - 0.06, 0], m: M, v: Var.A });
  g.both((gg, s) => {
    gg.sphere(0.075, { p: [s * hipX, -hipDrop, 0], m: D, radial: 12, rings: 6 });
    gg.cyl(0.07, 0.07, 0.035, 14, 0.004, { p: [s * (hipX + 0.04), -hipDrop, 0], r: [0, 0, Math.PI / 2], m: S, v: CF });
    gg.torus(0.066, 0.006, { p: [s * (hipX + 0.06), -hipDrop, 0], r: [0, Math.PI / 2, 0], radial: 16, tube: 5, m: E });
    shellFront(gg, [[hipX * 0.3, -ph * 0.1], [hipX + 0.05, -ph * 0.2], [hipX + 0.02, -ph * 0.7], [hipX * 0.4, -ph * 0.55]], 0.022, { p: [0, 0, pd * 0.2], m: P, bevel: 0.006 });
  });
  shellSide(g, [[-pd * 0.5, ph * 0.1], [-pd * 0.9, -ph * 0.1], [-pd * 0.5, -ph * 0.4]], pw * 0.4, { m: S, v: CF, bevel: 0.01 });
  label(g, Decal.SERIAL, [0, -ph * 0.1, -pd * 0.46], pw * 0.3, pw * 0.15, [0, 0, -1], 1, P);
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.07, { m: D, radial: 12, rings: 6 });
  // shoulder cap: swept white fin plate
  shellFront(u, [[-0.04, 0.09], [0.16, 0.08], [0.2, -0.02], [0.02, -0.06]], 0.09, { p: [0, 0, 0], m: P, bevel: 0.014 });
  // slim biceps fairing with carbon sleeve and cyan line
  const upSt: Sta = [[-upper + 0.1, rU * 0.8, rU * 0.8], [-upper * 0.7, rU * 1.0, rU * 1.0], [-upper * 0.35, rU * 1.15, rU * 1.1], [-0.08, rU * 1.0, rU * 1.0]];
  fairing(u, upSt, P);
  u.cyl(rU * 1.08, rU * 1.08, upper * 0.18, 12, 0.004, { p: [0, -upper * 0.62, 0], m: S, v: CF });
  surfBar(u, upSt, 0, -upper * 0.14, -upper * 0.52, 0.009);
  surfBar(u, upSt, Math.PI, -upper * 0.14, -upper * 0.52, 0.009);
  cable(u, [[rU * 0.9, -0.06, -rU * 0.7], [rU * 1.1, -upper * 0.5, -rU * 0.9], [rU * 0.9, -upper + 0.08, -rU * 0.6]], 0.007, D);
  // elbow
  u.sphere(0.065, { p: [0, -upper, 0], m: D, radial: 12, rings: 6 });
  servo(u, [0, -upper, 0], 0.05, 0.12, { axis: 'x', m: S, cap: E, ribs: 2 });
  const f = new Geo();
  f.sphere(0.058, { m: D, radial: 12, rings: 6 });
  // long forearm fairing + wing fin + wrist thruster pods
  const foSt: Sta = [[-fore + 0.05, rF * 0.9, rF * 0.9], [-fore * 0.6, rF * 1.2, rF * 1.2], [-fore * 0.25, rF * 1.3, rF * 1.25], [-0.05, rF * 1.0, rF * 1.0]];
  fairing(f, foSt, P);
  plate(f, [rF * 0.5, fore * 0.5, rF * 1.4], 0.012, { p: [-rF * 1.2, -fore * 0.45, 0], m: S, v: CF });
  shellFront(f, [[rF * 0.9, -0.04], [rF * 2.6, -fore * 0.5], [rF * 1.1, -fore * 0.5]], 0.012, { p: [0, 0, -rF * 0.4], m: P, bevel: 0.004 });
  surfBar(f, foSt, 0.5, -fore * 0.12, -fore * 0.62, 0.009);
  // wrist thruster pods (Jet Fist): two nozzles flanking the wrist, pointing back up the arm
  f.both((gg, s) => {
    gg.cyl(rF * 0.6, rF * 0.6, 0.1, 12, 0.006, { p: [s * rF * 1.15, -fore + 0.09, 0], m: S, v: CF });
    nozzle(gg, [s * rF * 1.2, -fore + 0.14, -0.005], [s * 0.18, 1, 0], rF * 0.55, 0.08, { m: D, vanes: true });
  });
  f.cyl(rF * 0.95, rF * 1.0, 0.05, 14, 0.006, { p: [0, -fore + 0.03, 0], m: M, v: Var.A });
  label(f, Decal.CHEVRON, [0, -fore * 0.5, rF * 1.28], rF * 1.1, rF * 0.3, [0, 0, 1], 1, P);
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0], thruster: [0, -fore + 0.2, 0] } };
}

const zephyrHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.5, { m: D, radial: 10, rings: 5 });
    plate(g, [d.palmT * 0.9, d.palmLen * 0.84, d.palmW * 1.0], 0.022, { p: [0, -d.palmLen * 0.5, 0], m: S, v: CF, taperBot: [1.1, 1.05] });
    // white back-of-hand shell + jet manifold
    shellSide(g, [[-d.palmW * 0.5, -d.palmLen * 0.06], [d.palmW * 0.5, -d.palmLen * 0.06], [d.palmW * 0.56, -d.palmLen * 0.84], [-d.palmW * 0.56, -d.palmLen * 0.84]], d.palmT * 0.34, { p: [d.palmT * 0.6, 0, 0], m: P, bevel: 0.01 });
    g.box([0.01, d.palmLen * 0.6, 0.012], { p: [d.palmT * 0.8, -d.palmLen * 0.5, 0], m: E }, 0.1);
    plate(g, [d.palmT * 1.0, 0.04, d.palmW * 1.1], 0.014, { p: [0, -d.palmLen, 0], m: M, v: Var.A });
    // wrist thruster ring
    g.torus(d.palmW * 0.52, 0.008, { p: [0, -0.01, 0], r: [Math.PI / 2, 0, 0], radial: 18, tube: 5, m: E });
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    plate(g, [t, len, w * 0.92], 0.01, { p: [0, -len / 2, 0], m: seg === 0 ? S : P, v: seg === 0 ? CF : 0, b: bone });
    if (seg === 1) g.box([t * 1.02, len * 0.18, w * 0.7], { p: [0, -len * 0.82, 0], m: E, b: bone }, 0.1);
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, zephyrHand);
  hand.sockets.thruster = [0, 0.02, 0];
  hand.sockets.device = [0, 0.02, 0];
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.085, { m: D, radial: 12, rings: 6 });
  const thSt: Sta = [[-thigh + 0.08, rT * 0.8, rT * 0.8], [-thigh * 0.7, rT * 1.0, rT * 1.0], [-thigh * 0.3, rT * 1.25, rT * 1.2], [-0.04, rT * 1.1, rT * 1.1]];
  fairing(t, thSt, P);
  plate(t, [rT * 1.3, thigh * 0.4, 0.03], 0.012, { p: [0, -thigh * 0.5, rT * 1.18], m: S, v: CF });
  surfBar(t, thSt, 0.35, -thigh * 0.12, -thigh * 0.74, 0.009);
  // livery dressing (the white shell must not read as bare stock on mixed builds): cyan side lines, carbon thigh sleeve + knee collar
  surfBar(t, thSt, 0, -thigh * 0.1, -thigh * 0.6, 0.009);
  surfBar(t, thSt, Math.PI, -thigh * 0.1, -thigh * 0.6, 0.009);
  t.cyl(rT * 1.12, rT * 1.12, thigh * 0.2, 12, 0.004, { p: [0, -thigh * 0.24, 0], m: S, v: CF });
  t.cyl(rT * 1.0, rT * 1.0, 0.035, 12, 0.004, { p: [0, -thigh + 0.1, 0], m: S, v: CF });
  // spring strut along the back of the thigh
  coil(t, [0, -thigh * 0.45, -rT * 1.1], 0.026, 0.005, 9, thigh * 0.5, { m: M });
  t.cyl(0.012, 0.012, thigh * 0.6, 6, 0, { p: [0, -thigh * 0.45, -rT * 1.1], m: S });
  t.sphere(0.07, { p: [0, -thigh, 0], m: D, radial: 12, rings: 6 });
  servo(t, [0, -thigh, 0], 0.055, 0.14, { axis: 'x', m: S, cap: E, ribs: 2 });
  plate(t, [rT * 1.6, 0.07, 0.07], 0.02, { p: [0, -thigh + 0.02, rT * 0.9], m: P });
  const s = new Geo();
  s.sphere(0.06, { m: D, radial: 12, rings: 6 });
  const shSt: Sta = [[-shin + 0.04, rS * 0.9, rS * 0.9], [-shin * 0.7, rS * 1.0, rS * 1.0], [-shin * 0.3, rS * 1.3, rS * 1.25], [-0.04, rS * 1.1, rS * 1.1]];
  fairing(s, shSt, P);
  plate(s, [rS * 1.1, shin * 0.5, 0.028], 0.01, { p: [0, -shin * 0.42, rS * 1.12], m: S, v: CF });
  surfBar(s, shSt, 0.3, -shin * 0.14, -shin * 0.66, 0.009);
  surfBar(s, shSt, 0, -shin * 0.12, -shin * 0.6, 0.009);
  surfBar(s, shSt, Math.PI, -shin * 0.12, -shin * 0.6, 0.009);
  s.cyl(rS * 1.02, rS * 1.02, shin * 0.22, 12, 0.004, { p: [0, -shin * 0.8, 0], m: S, v: CF });
  // rear knee boosters: twin pods on the back of the calf pointing down/back (Rocket Knee)
  s.both((gg, sd) => {
    gg.cyl(rS * 0.62, rS * 0.62, shin * 0.3, 12, 0.006, { p: [sd * rS * 0.85, -shin * 0.18, -rS * 1.15], m: S, v: CF });
    nozzle(gg, [sd * rS * 0.85, -shin * 0.36, -rS * 1.2], [0, -0.55, -1], rS * 0.58, 0.1, { m: D, vanes: true });
  });
  s.cyl(rS * 1.05, rS * 1.05, 0.04, 12, 0.004, { p: [0, -shin + 0.04, 0], m: M, v: Var.A });
  s.sphere(0.052, { p: [0, -shin, 0], m: D, radial: 10, rings: 5 });
  label(s, Decal.ZEPHYR, [0, -shin * 0.5, rS * 1.16], rS * 1.7, rS * 0.85, [0, 0, 1], 1, S, { roll: Math.PI / 2 });
  const f = new Geo();
  f.sphere(0.055, { m: D, radial: 10, rings: 5 });
  fairing(f, [[-footH + 0.01, footW * 0.45, footLen * 0.3], [-footH * 0.4, footW * 0.5, footLen * 0.42], [0.02, footW * 0.4, footLen * 0.3]], P, { cx: 0 });
  shellSide(f, [[-footLen * 0.2, -footH + 0.015], [footLen * 0.82, -footH + 0.015], [footLen * 0.78, -footH * 0.4], [footLen * 0.4, 0.0], [-footLen * 0.1, 0.02]], footW * 0.9, { p: [0, 0, 0], m: P, bevel: 0.012 });
  shellSide(f, [[-footLen * 0.2, -footH + 0.0], [footLen * 0.84, -footH + 0.0], [footLen * 0.84, -footH + 0.03], [-footLen * 0.2, -footH + 0.03]], footW * 0.95, { m: D, bevel: 0.006 });
  f.box([footW * 0.3, 0.012, footLen * 0.3], { p: [0, -footH * 0.35, footLen * 0.62], m: E }, 0.1);
  shellSide(f, [[-footLen * 0.1, -footH * 0.2], [-footLen * 0.38, -footH * 0.9], [-footLen * 0.05, -footH * 0.9]], 0.02, { m: S, v: CF, bevel: 0.006 });
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62], booster: [0, -shin * 0.36, -rS * 1.2] },
  };
}

void GL; void ram; void boltRing; void screws;
