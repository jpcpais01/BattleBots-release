/**
 * VOLTA Electrodynamics: rounded capsules, glowing coils, transparent energy cells.
 * Silhouette: barrel reactor chest with a glass core, spherical shoulders, capsule limbs wound with glowing coils, floating halo.
 * Identity: deep violet metallic paint, navy frame, white ceramic insulators, violet + teal energy glow. Tesla knuckle electrodes on the fists.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var, type Section } from '../kit';
import { Decal, arcBolt, bellows, boltRing, cable, coil, ledRow, label, lod, plate, ram, servo, shellFront, shellSide, teslaCoil, visor } from '../detail';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;
const CELL = Var.A; // energy-cell glass

function pod(g: Geo, st: Array<[number, number, number]>, m: number, v = 0, k = 2): void {
  const secs: Section[] = st.map(([y, rx, rz]) => ({ y, w: rx * 2, d: rz * 2, r: Math.min(rx, rz) * 0.95 }));
  g.loft(secs, { m, v, k: lod() >= 2 ? k : 1 });
}

/** white ceramic insulator stack along Y */
function insulator(g: Geo, p: [number, number, number], r: number, n: number, rot?: [number, number, number]): void {
  g.group({ p, r: rot }, (gg) => {
    gg.cyl(r * 0.45, r * 0.45, n * r * 0.5, 8, 0, { m: M });
    for (let k = 0; k < n; k++) gg.cyl(r, r * 0.8, r * 0.3, lod() >= 1 ? 14 : 8, r * 0.05, { p: [0, (k - (n - 1) / 2) * r * 0.5, 0], m: P, v: Var.A });
  });
}

/** energy cell: glass capsule with a glowing core and metal end caps along Y */
function cell(g: Geo, p: [number, number, number], r: number, len: number, rot?: [number, number, number]): void {
  g.group({ p, r: rot }, (gg) => {
    gg.cyl(r, r, len, lod() >= 1 ? 12 : 8, r * 0.15, { m: GL, v: CELL, capTop: true, capBot: true });
    gg.cyl(r * 1.12, r * 1.12, len * 0.07, 12, r * 0.04, { p: [0, len * 0.5, 0], m: M, v: Var.A });
    gg.cyl(r * 1.12, r * 1.12, len * 0.07, 12, r * 0.04, { p: [0, -len * 0.5, 0], m: M, v: Var.A });
    gg.cyl(r * 0.22, r * 0.22, len * 0.96, 8, 0, { m: E, v: 1 });
  });
}

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.cyl(0.055, 0.065, neck + 0.1, 10, 0, { p: [0, -neck * 0.5 - 0.02, 0], m: D });
  insulator(g, [0, -neck * 0.5 + 0.0, 0], 0.07, 3);
  // capsule skull: lofted rounded dome
  pod(g, [[h * 0.04, w * 0.3, d * 0.3], [h * 0.25, w * 0.46, d * 0.46], [h * 0.55, w * 0.5, d * 0.5], [h * 0.82, w * 0.42, d * 0.42], [h * 0.98, w * 0.2, d * 0.2]], P);
  // navy face recess with the glowing sensor orb
  shellSide(g, [[d * 0.15, h * 0.22], [d * 0.5, h * 0.26], [d * 0.54, h * 0.62], [d * 0.15, h * 0.74]], w * 0.6, { m: S, bevel: 0.014 });
  g.sphere(w * 0.26, { p: [0, h * 0.48, d * 0.4], radial: lod() >= 1 ? 20 : 12, rings: 10, m: GL, v: CELL });
  g.torus(w * 0.27, 0.012, { p: [0, h * 0.48, d * 0.4], r: [0, 0, 0], radial: 20, tube: 4, m: M, v: Var.A });
  g.sphere(w * 0.14, { p: [0, h * 0.48, d * 0.45], radial: 10, rings: 6, m: E, v: 1 });
  // floating halo ring above the head, held by three struts
  g.torus(w * 0.46, 0.014, { p: [0, h * 1.14, -d * 0.02], radial: 20, tube: 4, m: E, v: 1 });
  g.torus(w * 0.46, 0.022, { p: [0, h * 1.14, -d * 0.02], radial: 20, tube: 4, m: M, v: Var.A, s: [1, 0.4, 1] });
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.5;
    g.cyl(0.006, 0.006, h * 0.2, 5, 0, { p: [Math.sin(a) * w * 0.3, h * 1.04, Math.cos(a) * w * 0.3 - d * 0.02], r: [Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25], m: M });
  }
  // crown: a miniature tesla coil rising through the halo, arcing to the ring and the antenna tips
  teslaCoil(g, [0, h * 0.95, -d * 0.04], 0.044, 0.26, { rings: lod() >= 1 ? 5 : 3 });
  arcBolt(g, [0, h * 0.95 + 0.27, -d * 0.04], [w * 0.4, h * 1.14, -d * 0.02], 3, 0.004, 0.03);
  arcBolt(g, [0, h * 0.95 + 0.27, -d * 0.04], [-w * 0.33, h * 1.1, -d * 0.24], 7, 0.004, 0.03);
  // brow sensor cluster, jaw plate and cheek vents
  if (lod() >= 1) for (const k of [-1, 0, 1]) {
    g.cyl(0.016, 0.016, 0.02, 8, 0, { p: [k * w * 0.2, h * 0.7, d * 0.41], r: [Math.PI / 2 - 0.35, 0, 0], m: D });
    g.sphere(0.011, { p: [k * w * 0.2, h * 0.7 + 0.004, d * 0.425], radial: 6, rings: 4, m: E, v: k === 0 ? 1 : 0 });
  }
  plate(g, [w * 0.5, h * 0.1, 0.05], 0.012, { p: [0, h * 0.2, d * 0.42], r: [-0.25, 0, 0], m: S });
  g.rivets([-w * 0.2, h * 0.2, d * 0.445], [w * 0.2, h * 0.2, d * 0.445], [0, 0, 1], 3, 0.007);
  if (lod() >= 1) g.both((gg, s) => {
    gg.grille(0.07, 0.12, 4, 0.02, { p: [s * (w * 0.43), h * 0.55, d * 0.22], r: [0, s * 1.1, 0], slatMat: M, vertical: true });
  });
  g.both((gg, s) => {
    // side capacitor pods with coil windings
    gg.cyl(0.055, 0.055, 0.1, 14, 0.006, { p: [s * (w * 0.5 + 0.02), h * 0.38, -d * 0.04], r: [0, 0, Math.PI / 2], m: S });
    coil(gg, [s * (w * 0.5 + 0.02), h * 0.38, -d * 0.04], 0.058, 0.006, 4, 0.09, { m: E, v: 1, rot: [0, 0, Math.PI / 2] });
    gg.cyl(0.03, 0.03, 0.03, 10, 0, { p: [s * (w * 0.5 + 0.09), h * 0.38, -d * 0.04], r: [0, 0, Math.PI / 2], m: M });
    // antenna rods with arc tips
    gg.cyl(0.005, 0.007, 0.16, 5, 0, { p: [s * w * 0.3, h * 1.02, -d * 0.2], r: [-0.2, 0, s * -0.2], m: M });
    gg.sphere(0.012, { p: [s * w * 0.35, h * 1.1, -d * 0.24], radial: 8, rings: 5, m: E, v: 1 });
  });
  label(g, Decal.BOLT, [0, h * 0.9, d * 0.36], w * 0.22, w * 0.11, [0, 0.6, 1], 3, P);
  label(g, Decal.VOLTA, [w * 0.5 - 0.005, h * 0.68, 0], d * 0.4, d * 0.2, [1, 0, 0], 1, P);
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.48, d * 0.48], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  plate(g, [w * 0.4, h * 0.2, d * 0.5], 0.025, { p: [0, h * 0.1, 0], m: D });
  g.cyl(0.14, 0.16, 0.04, 16, 0.006, { p: [0, 0.015, 0], m: M, v: Var.A });
  // barrel torso (violet) with navy ribs
  pod(g, [[h * 0.05, w * 0.28, d * 0.34], [h * 0.3, w * 0.42, d * 0.46], [h * 0.65, w * 0.48, d * 0.5], [h * 0.92, w * 0.44, d * 0.44], [h * 1.0, w * 0.3, d * 0.3]], P);
  for (const y of [0.2, 0.52, 0.86]) g.cyl(w * 0.5, w * 0.5, 0.028, 18, 0.004, { p: [0, h * y, 0], m: M, v: Var.A, s: [1, 1, d / w * 1.05] });
  // reactor window: glass cell cylinder with glowing core, framed
  shellFront(g, [[-w * 0.17, h * 0.2], [w * 0.17, h * 0.2], [w * 0.2, h * 0.86], [-w * 0.2, h * 0.86]], 0.06, { p: [0, 0, d * 0.44], m: S, bevel: 0.016 });
  cell(g, [0, h * 0.53, d * 0.485], w * 0.14, h * 0.62);
  for (const dx of [-1, 1]) g.box([0.01, h * 0.62, 0.014], { p: [dx * w * 0.16, h * 0.53, d * 0.5], m: M }, 0.4);
  ledRow(g, [-w * 0.1, h * 0.14, d * 0.45], [w * 0.1, h * 0.14, d * 0.45], 5, 0.014, 1);
  label(g, Decal.VOLTA, [0, h * 0.93, d * 0.44], w * 0.34, w * 0.17, [0, 0, 1], 1, P);
  g.both((gg, s) => {
    // spherical shoulders with coil rings
    gg.sphere(0.17, { p: [s * (shoulderX - 0.02), shoulderY + 0.02, 0], radial: 16, rings: 9, m: P });
    gg.torus(0.17, 0.012, { p: [s * (shoulderX - 0.02), shoulderY + 0.02, 0], r: [Math.PI / 2, 0, 0], radial: 22, tube: 4, m: E, v: 1 });
    gg.torus(0.15, 0.016, { p: [s * (shoulderX - 0.02), shoulderY + 0.02, 0], r: [0.4, 0, s * 0.5], radial: 22, tube: 4, m: M, v: Var.A });
    plate(gg, [shoulderX - w * 0.3, 0.14, d * 0.4], 0.03, { p: [s * (w * 0.3 + (shoulderX - w * 0.3) * 0.5), shoulderY - 0.02, 0], m: S });
    // side capacitor cylinders
    cell(gg, [s * w * 0.46, h * 0.42, d * 0.12], 0.04, h * 0.4);
    // tesla tower rising from the upper back: the signature silhouette, arcing down to the shoulder globe
    teslaCoil(gg, [s * w * 0.4, h * 0.94, -d * 0.12], 0.095, 0.52, { rings: lod() >= 1 ? 9 : 4 });
    arcBolt(gg, [s * w * 0.4, h * 0.94 + 0.53, -d * 0.12], [s * (shoulderX + 0.05), shoulderY + 0.17, -0.08], 5 + s, 0.0045, 0.05);
  });
  arcBolt(g, [-w * 0.4, h * 0.94 + 0.53, -d * 0.12], [w * 0.4, h * 0.94 + 0.53, -d * 0.12], 11, 0.0045, 0.06);
  // capacitor bank flanking the reactor window: stacked ceramic discs
  if (lod() >= 1) g.both((gg, s) => {
    insulator(gg, [s * w * 0.28, h * 0.5, d * 0.46], 0.032, 6, [0, 0, 0]);
    gg.sphere(0.018, { p: [s * w * 0.28, h * 0.5 + 0.1, d * 0.46], radial: 8, rings: 5, m: E, v: 1 });
  });
  // back: transformer block with fins and cable loom
  shellFront(g, [[-w * 0.36, h * 0.24], [w * 0.36, h * 0.24], [w * 0.4, h * 0.86], [-w * 0.4, h * 0.86]], 0.08, { p: [0, 0, -d * 0.38], m: S, bevel: 0.02 });
  for (let k = 0; k < 3; k++) coil(g, [(k - 1) * w * 0.24, h * 0.56, -d * 0.48], 0.07, 0.01, 5, h * 0.4, { m: E, v: k % 2, core: S, rot: [0, 0, 0] });
  cable(g, [[-w * 0.3, h * 0.92, -d * 0.4], [0, h * 1.0, -d * 0.5], [w * 0.3, h * 0.92, -d * 0.4]], 0.01, D);
  boltRing(g, [0, h * 0.3, -d * 0.43], 0.1, 6, 0.008, [0, 0, -1]);
  g.cyl(0.08, 0.1, 0.08, 14, 0.006, { p: [0, neckY - 0.02, 0], m: D });
  g.cyl(0.11, 0.11, 0.02, 16, 0, { p: [0, neckY + 0.02, 0], m: M });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.53, d * 0.52], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  pod(g, [[-ph * 0.5, pw * 0.3, pd * 0.32], [-ph * 0.15, pw * 0.5, pd * 0.5], [ph * 0.45, pw * 0.44, pd * 0.44]], S);
  // capacitor bank belt: ring of glowing cells around the pelvis
  const n = 8;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    if (Math.sin(a) < -0.5) continue;
    cell(g, [Math.sin(a) * pw * 0.5, ph * 0.1, Math.cos(a) * pd * 0.5], 0.036, ph * 0.7);
  }
  g.torus(pw * 0.5, 0.012, { p: [0, ph * 0.52, 0], radial: 20, tube: 4, m: E, v: 1, s: [1, 1, pd / pw] });
  shellFront(g, [[-pw * 0.14, ph * 0.3], [pw * 0.14, ph * 0.3], [pw * 0.1, -ph * 0.5], [-pw * 0.1, -ph * 0.5]], 0.04, { p: [0, 0, pd * 0.5], m: P, bevel: 0.01 });
  label(g, Decal.BOLT, [0, ph * 0.0, pd * 0.525], pw * 0.16, pw * 0.08, [0, 0, 1], 1, P);
  g.cyl(0.095, 0.1, h + 0.02, 12, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, ph * 0.5 + h * 0.5, 0], 0.115, h * 0.8, 5, { m: S });
  g.sphere(0.11, { p: [0, h, 0], m: D, radial: 12, rings: 6 });
  g.cyl(0.15, 0.15, 0.025, 16, 0.004, { p: [0, h - 0.06, 0], m: M, v: Var.A });
  g.both((gg, s) => {
    gg.sphere(0.1, { p: [s * hipX, -hipDrop, 0], m: P, radial: 14, rings: 7 });
    gg.torus(0.1, 0.01, { p: [s * hipX, -hipDrop, 0], r: [0, 0, Math.PI / 2], radial: 20, tube: 4, m: E, v: 1 });
    cable(gg, [[s * hipX * 0.5, ph * 0.2, pd * 0.4], [s * hipX * 1.1, -ph * 0.1, pd * 0.45], [s * hipX, -hipDrop + 0.08, pd * 0.2]], 0.01, D);
  });
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.1, { m: D, radial: 12, rings: 6 });
  // capsule upper arm with glowing coil winding and ceramic insulators
  pod(u, [[-upper + 0.08, rU * 0.85, rU * 0.85], [-upper * 0.7, rU * 1.05, rU * 1.05], [-upper * 0.3, rU * 1.15, rU * 1.15], [-0.08, rU * 1.0, rU * 1.0]], P);
  coil(u, [0, -upper * 0.52, 0], rU * 1.2, 0.01, 7, upper * 0.46, { m: E, v: 1 });
  u.cyl(rU * 1.05, rU * 1.05, 0.03, 16, 0.004, { p: [0, -upper * 0.2, 0], m: M, v: Var.A });
  insulator(u, [rU * 1.4, -upper * 0.5, 0], 0.02, 5, [0, 0, 0]);
  cable(u, [[-rU * 0.9, -0.07, -rU * 0.7], [-rU * 1.3, -upper * 0.5, -rU * 0.5], [-rU * 0.9, -upper + 0.07, -rU * 0.7]], 0.009, D);
  u.sphere(0.075, { p: [0, -upper, 0], m: D, radial: 12, rings: 6 });
  servo(u, [0, -upper, 0], 0.055, 0.17, { axis: 'x', m: S, cap: E, ribs: 2 });
  // elbow electrode pair with a live arc
  if (lod() >= 1) for (const z of [-1, 1]) {
    u.cyl(0.004, 0.016, 0.07, 6, 0, { p: [rU * 1.1, -upper + 0.01, z * 0.045], r: [0, 0, -Math.PI / 2 + 0.2], m: M });
  }
  if (lod() >= 1) arcBolt(u, [rU * 1.1 + 0.05, -upper + 0.025, -0.045], [rU * 1.1 + 0.05, -upper + 0.025, 0.045], 13, 0.004, 0.025);
  const f = new Geo();
  f.sphere(0.07, { m: D, radial: 12, rings: 6 });
  if (lod() >= 1) for (let k = 0; k < 5; k++) f.box([0.09, 0.012, 0.045], { p: [-rF * 1.2, -fore * (0.3 + k * 0.1), 0], r: [0, 0, 0.0], m: M, v: Var.A }, 0.3);
  pod(f, [[-fore + 0.06, rF * 0.82, rF * 0.82], [-fore * 0.65, rF * 1.1, rF * 1.1], [-fore * 0.3, rF * 1.25, rF * 1.2], [-0.06, rF * 1.0, rF * 1.0]], P);
  coil(f, [0, -fore * 0.5, 0], rF * 1.3, 0.011, 8, fore * 0.5, { m: E, v: 1 });
  // forearm cell window (outer side)
  cell(f, [rF * 1.35, -fore * 0.5, 0], 0.028, fore * 0.5);
  f.cyl(rF * 1.0, rF * 1.05, 0.05, 16, 0.006, { p: [0, -fore + 0.03, 0], m: M, v: Var.A });
  f.torus(rF * 1.02, 0.01, { p: [0, -fore + 0.07, 0], radial: 20, tube: 4, m: E });
  label(f, Decal.VOLT, [0, -fore * 0.76, rF * 1.2], rF * 1.0, rF * 0.5, [0, 0, 1], 1, P);
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const voltaHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.5, { m: D, radial: 10, rings: 5 });
    pod(g, [[-d.palmLen * 0.9, d.palmW * 0.52, d.palmT * 0.55], [-d.palmLen * 0.45, d.palmW * 0.56, d.palmT * 0.6], [-d.palmLen * 0.06, d.palmW * 0.44, d.palmT * 0.5]].map(([y, rz, rx]) => [y, rx, rz]) as Array<[number, number, number]>, P);
    // wrist coil
    coil(g, [0, -d.palmLen * 0.1, 0], d.palmW * 0.6, 0.009, 4, d.palmLen * 0.26, { m: E, v: 1 });
    // TESLA KNUCKLES: electrode prongs on the knuckle line, arc gap glow, ceramic bases
    for (let k = -1.5; k <= 1.5; k += 1) {
      const z = k * d.palmW * 0.26;
      g.cyl(0.014, 0.018, 0.03, 8, 0, { p: [d.palmT * 0.1, -d.palmLen - 0.005, z], m: P, v: Var.A });
      g.cyl(0.006, 0.008, 0.07, 6, 0, { p: [d.palmT * 0.1, -d.palmLen - 0.05, z], m: M });
      g.sphere(0.013, { p: [d.palmT * 0.1, -d.palmLen - 0.09, z], radial: 8, rings: 5, m: E, v: 1 });
    }
    if (lod() >= 1) for (let k = -1.5; k < 1.5; k += 1) arcBolt(g, [d.palmT * 0.1, -d.palmLen - 0.09, k * d.palmW * 0.26], [d.palmT * 0.1, -d.palmLen - 0.09, (k + 1) * d.palmW * 0.26], 19 + k, 0.0035, 0.02);
    plate(g, [d.palmT * 0.9, 0.035, d.palmW * 1.1], 0.01, { p: [0, -d.palmLen + 0.005, 0], m: M, v: Var.A });
    g.cyl(d.palmW * 0.26, d.palmW * 0.26, 0.03, 14, 0.004, { p: [d.palmT * 0.62, -d.palmLen * 0.5, 0], r: [0, 0, Math.PI / 2], m: S });
    g.cyl(d.palmW * 0.15, d.palmW * 0.15, 0.034, 12, 0, { p: [d.palmT * 0.62, -d.palmLen * 0.5, 0], r: [0, 0, Math.PI / 2], m: GL, v: CELL });
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    g.capsule(Math.min(t, w) * 0.46, Math.max(0.001, len - Math.min(t, w) * 0.9), { p: [0, -len / 2, 0], m: seg === 0 ? S : P, radial: 8, rings: 3, b: bone, s: [t / Math.min(t, w) * 0.95, 1, w / Math.min(t, w) * 0.95] });
    if (seg === 1) g.sphere(0.011, { p: [t * 0.4, -len * 0.7, 0], radial: 6, rings: 4, m: E, v: 1, b: bone });
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, voltaHand);
  const d = part.dims;
  hand.sockets.device = [d.palmT * 0.1, -d.palmLen - 0.09, 0];
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.115, { m: P, radial: 14, rings: 7 });
  t.torus(0.115, 0.01, { r: [Math.PI / 2, 0, 0], radial: 20, tube: 4, m: E, v: 1 });
  pod(t, [[-thigh + 0.08, rT * 0.85, rT * 0.85], [-thigh * 0.65, rT * 1.05, rT * 1.05], [-thigh * 0.3, rT * 1.2, rT * 1.2], [-0.08, rT * 1.0, rT * 1.0]], P);
  coil(t, [0, -thigh * 0.5, 0], rT * 1.25, 0.011, 6, thigh * 0.4, { m: E, v: 1 });
  insulator(t, [rT * 1.3, -thigh * 0.5, 0], 0.025, 5);
  t.sphere(0.085, { p: [0, -thigh, 0], m: D, radial: 12, rings: 6 });
  if (lod() >= 1) for (const x of [-1, 1]) t.cyl(0.004, 0.015, 0.07, 6, 0, { p: [x * 0.07, -thigh + 0.03, rT * 1.2], r: [Math.PI / 2, 0, x * 0.3], m: M });
  if (lod() >= 1) arcBolt(t, [-0.06, -thigh + 0.03, rT * 1.2 + 0.05], [0.06, -thigh + 0.03, rT * 1.2 + 0.05], 17, 0.004, 0.025);
  servo(t, [0, -thigh, 0], 0.062, 0.18, { axis: 'x', m: S, cap: E, ribs: 2 });
  const s = new Geo();
  s.sphere(0.07, { m: D, radial: 12, rings: 6 });
  // shin with a visible energy cell column
  pod(s, [[-shin + 0.06, rS * 0.85, rS * 0.85], [-shin * 0.6, rS * 1.05, rS * 1.05], [-shin * 0.25, rS * 1.2, rS * 1.15], [-0.06, rS * 1.0, rS * 1.0]], P);
  cell(s, [0, -shin * 0.47, rS * 1.0], rS * 0.52, shin * 0.55);
  shellFront(s, [[-rS * 0.9, -shin * 0.18], [rS * 0.9, -shin * 0.18], [rS * 0.8, -shin * 0.78], [-rS * 0.8, -shin * 0.78]], rS * 0.4, { p: [0, 0, rS * 0.78], m: S, bevel: 0.01 });
  coil(s, [0, -shin * 0.47, 0], rS * 1.28, 0.009, 5, shin * 0.5, { m: E, v: 1 });
  if (lod() >= 1) for (let k = 0; k < 6; k++) s.box([0.05, 0.012, rS * 1.3], { p: [0, -shin * (0.25 + k * 0.09), -rS * 1.15], m: M, v: Var.A }, 0.3);
  cable(s, [[rS * 0.8, -0.06, -rS * 0.9], [rS * 1.2, -shin * 0.5, -rS * 0.7], [rS * 0.8, -shin + 0.07, -rS * 0.8]], 0.008, D);
  label(s, Decal.VOLTA, [rS * 1.17, -shin * 0.3, 0], rS * 1.6, rS * 0.8, [1, 0, 0], 1, P, { roll: -Math.PI / 2 });
  s.sphere(0.06, { p: [0, -shin, 0], m: D, radial: 10, rings: 5 });
  const f = new Geo();
  f.sphere(0.06, { m: D, radial: 10, rings: 5 });
  pod(f, [[-footH + 0.005, footW * 0.5, footLen * 0.34], [-footH * 0.3, footW * 0.52, footLen * 0.44], [0.02, footW * 0.4, footLen * 0.3]], P, 0, 2);
  shellSide(f, [[-footLen * 0.2, -footH + 0.0], [footLen * 0.8, -footH + 0.0], [footLen * 0.86, -footH * 0.5], [footLen * 0.4, footH * 0.05], [-footLen * 0.14, footH * 0.15]], footW * 0.92, { m: S, bevel: 0.012 });
  shellSide(f, [[-footLen * 0.2, -footH + 0.0], [footLen * 0.8, -footH + 0.0], [footLen * 0.8, -footH + 0.03], [-footLen * 0.2, -footH + 0.03]], footW * 0.98, { m: D, bevel: 0.006 });
  g_electrodes(f, footW, footH, footLen);
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62], arc: [0, -footH * 0.5, footLen * 0.85] },
  };
}

function g_electrodes(f: Geo, footW: number, footH: number, footLen: number): void {
  for (const x of [-1, 1]) {
    f.cyl(0.014, 0.016, 0.04, 8, 0, { p: [x * footW * 0.28, -footH * 0.4, footLen * 0.8], r: [Math.PI / 2, 0, 0], m: P, v: Var.A });
    f.cyl(0.006, 0.006, 0.07, 6, 0, { p: [x * footW * 0.28, -footH * 0.4, footLen * 0.88], r: [Math.PI / 2, 0, 0], m: M });
    f.sphere(0.013, { p: [x * footW * 0.28, -footH * 0.4, footLen * 0.94], radial: 8, rings: 5, m: E, v: 1 });
  }
  if (lod() >= 1) arcBolt(f, [-footW * 0.28, -footH * 0.4, footLen * 0.94], [footW * 0.28, -footH * 0.4, footLen * 0.94], 23, 0.0035, 0.025);
  void ram; void ledRow; void visor;
}
