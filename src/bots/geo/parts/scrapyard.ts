/**
 * SCRAPYARD Surplus: bolted-together, mismatched, rusted.
 * Silhouette: bucket head, boiler torso with gauge and smokestack, tyre belt, pipe limbs with flanges, pogo spring legs.
 * Identity: each part wears a different paint (see liveryFor), welded patch plates, rust, tape, hoses; chain-wrapped clamp fists
 * (Haymaker) and an exhaust pipe with a flame nozzle on the leg.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var, roundProfile } from '../kit';
import { Decal, bellows, boltRing, bottle, cable, chain, coil, helix, label, lens, lod, nozzle, plate, ram, screws, servo, shellFront, shellSide, sign, tyre, weld, hazard } from '../detail';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;
const RUSTY = Var.C; // rusted metal

/** pipe flange: ring with bolts around a pipe of radius r at p (axis Y) */
function flange(g: Geo, p: [number, number, number], r: number, rot?: [number, number, number]): void {
  g.group({ p, r: rot }, (gg) => {
    gg.cyl(r * 1.45, r * 1.45, r * 0.4, 12, 0, { m: M, v: RUSTY });
    if (lod() >= 1) for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; gg.cyl(r * 0.16, r * 0.16, r * 0.5, 5, 0, { p: [Math.cos(a) * r * 1.15, 0, Math.sin(a) * r * 1.15], m: M, facet: true }); }
  });
}

/** welded patch plate with weld beads along its edges, facing +Z */
function patch(g: Geo, p: [number, number, number], w: number, h: number, m: number, seed: number, rot?: [number, number, number]): void {
  g.group({ p, r: rot }, (gg) => {
    plate(gg, [w, h, 0.012], 0.004, { m, v: seed % 2 ? 0 : Var.C });
    if (lod() >= 1) {
      weld(gg, [-w / 2, h / 2, 0.01], [w / 2, h / 2, 0.01], 0.004, seed);
      weld(gg, [-w / 2, -h / 2, 0.01], [w / 2, -h / 2, 0.01], 0.004, seed + 1);
      weld(gg, [-w / 2, -h / 2, 0.01], [-w / 2, h / 2, 0.01], 0.004, seed + 2);
    }
    gg.rivets([-w * 0.4, h * 0.36, 0.006], [w * 0.4, h * 0.36, 0.006], [0, 0, 1], 3, 0.007);
  });
}

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.cyl(0.05, 0.055, neck + 0.12, 8, 0, { p: [0, -neck * 0.5 - 0.02, 0], m: D });
  // the bucket: tapered drum, rolled rim, handle, dents
  // two mismatched halves welded together
  g.cyl(w * 0.5, w * 0.455, h * 0.5, lod() >= 1 ? 16 : 10, 0.01, { p: [0, h * 0.7, 0], m: P, capBot: false });
  g.cyl(w * 0.455, w * 0.4, h * 0.5, lod() >= 1 ? 16 : 10, 0.01, { p: [0, h * 0.27, 0], m: S, v: RUSTY, capBot: true });
  g.torus(w * 0.46, 0.009, { p: [0, h * 0.455, 0], radial: lod() >= 1 ? 20 : 10, tube: 4, m: M, v: Var.B });
  g.torus(w * 0.5, 0.014, { p: [0, h * 0.98, 0], radial: 24, tube: 6, m: S });
  g.torus(w * 0.42, 0.012, { p: [0, h * 0.74, 0], radial: 24, tube: 6, m: S });
  g.torus(w * 0.4, 0.01, { p: [0, h * 0.1, 0], r: [0, 0, 0], radial: 24, tube: 6, m: M, v: RUSTY });
  g.torus(w * 0.34, 0.01, { p: [0, h * 1.06, 0], r: [0.3, 0, 0], radial: 16, tube: 5, m: M, arc: Math.PI, v: RUSTY });
  // visor slot cut: dark housing, one big eye lens + one dead eye
  plate(g, [w * 0.74, h * 0.2, 0.05], 0.01, { p: [0, h * 0.58, d * 0.44], m: D });
  g.cyl(0.05, 0.05, 0.04, 14, 0.006, { p: [-w * 0.18, h * 0.58, d * 0.47], r: [Math.PI / 2, 0, 0], m: M, v: RUSTY });
  g.cyl(0.044, 0.044, 0.034, 14, 0, { p: [-w * 0.18, h * 0.58, d * 0.5], r: [Math.PI / 2, 0, 0], m: E, v: 1 });
  g.cyl(0.036, 0.036, 0.03, 12, 0.004, { p: [w * 0.2, h * 0.58, d * 0.47], r: [Math.PI / 2, 0, 0], m: GL });
  // mouth grille of mismatched slats, dent patches, tape
  g.grille(w * 0.4, h * 0.14, 3, 0.03, { p: [0, h * 0.26, d * 0.42], slatMat: M });
  // bent road-sign brim + wire cage over the dead eye + a funnel and a tin-can ear (asymmetric on purpose)
  sign(g, [-w * 0.02, h * 0.82, d * 0.47], w * 0.84, h * 0.2, { r: [-0.5, 0, 0.07], m: S, v: Var.C, cell: Decal.CAUTION, ink: 0, bend: 0.03 });
  if (lod() >= 1) for (let k = -1; k <= 1; k++) g.cyl(0.003, 0.003, 0.085, 4, 0, { p: [w * 0.2 + k * 0.022, h * 0.58, d * 0.5], m: M });
  if (lod() >= 1) g.torus(0.047, 0.004, { p: [w * 0.2, h * 0.58, d * 0.5], radial: 12, tube: 4, m: M });
  g.lathe(roundProfile([[0.012, 0], [0.012, 0.03], [0.06, 0.1], [0.064, 0.12]], 0.01, 2), lod() >= 1 ? 12 : 8, { p: [-w * 0.22, h * 0.97, -d * 0.12], r: [0.2, 0, 0.25], m: M, v: RUSTY });
  if (lod() >= 1) g.cyl(0.04, 0.04, 0.07, 10, 0.004, { p: [w * 0.55, h * 0.42, 0], r: [0, 0, Math.PI / 2], m: S, v: Var.C });
  if (lod() >= 1) g.cyl(0.032, 0.032, 0.01, 10, 0, { p: [w * 0.55 + 0.04, h * 0.42, 0], r: [0, 0, Math.PI / 2], m: D });
  patch(g, [-w * 0.46, h * 0.5, d * 0.1], d * 0.3, h * 0.3, S, 5, [0, -Math.PI / 2, 0.1]);
  g.both((gg, s) => {
    gg.cyl(0.03, 0.03, 0.06, 8, 0.005, { p: [s * (w * 0.48), h * 0.4, 0], r: [0, 0, Math.PI / 2], m: M, v: RUSTY });
    gg.rivets([s * w * 0.36, h * 0.9, d * 0.28], [s * w * 0.36, h * 0.9, -d * 0.1], [0, 1, 0], 3, 0.009);
  });
  // pipe antenna and a spark plug
  g.cyl(0.012, 0.016, 0.24, 6, 0, { p: [w * 0.28, h + 0.12, -d * 0.1], r: [0.1, 0, -0.18], m: M, v: RUSTY });
  g.sphere(0.02, { p: [w * 0.37, h + 0.24, -d * 0.12], radial: 6, rings: 4, m: E, v: 0 });
  label(g, Decal.N13, [-w * 0.24, h * 0.8, d * 0.4], w * 0.24, w * 0.12, [0, 0, 1], 0, P);
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.58, d * 0.48], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  plate(g, [w * 0.4, h * 0.2, d * 0.5], 0.02, { p: [0, h * 0.1, 0], m: D });
  g.cyl(0.14, 0.17, 0.04, 14, 0.005, { p: [0, 0.015, 0], m: M, v: RUSTY });
  // the boiler: fat upright drum with riveted bands
  g.cyl(w * 0.42, w * 0.46, h * 0.86, lod() >= 1 ? 22 : 12, 0.02, { p: [0, h * 0.5, 0], m: P, s: [1, 1, d / w * 1.05] });
  for (const y of [0.16, 0.5, 0.84]) {
    g.cyl(w * 0.465, w * 0.465, 0.04, lod() >= 1 ? 22 : 12, 0.006, { p: [0, h * y, 0], m: M, v: RUSTY, s: [1, 1, d / w * 1.05] });
    if (lod() >= 1) for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; g.rivet([Math.sin(a) * w * 0.468, h * y + 0.025, Math.cos(a) * d * 0.5], [Math.sin(a), 0, Math.cos(a)], 0.009); }
  }
  // pressure gauge, valve wheel and steam pipe on the front
  g.cyl(0.075, 0.075, 0.035, 18, 0.006, { p: [-w * 0.2, h * 0.48, d * 0.49], r: [Math.PI / 2, 0, 0], m: M, v: RUSTY });
  g.cyl(0.06, 0.06, 0.03, 18, 0, { p: [-w * 0.2, h * 0.48, d * 0.5], r: [Math.PI / 2, 0, 0], m: GL });
  g.box([0.006, 0.05, 0.006], { p: [-w * 0.2, h * 0.49, d * 0.512], r: [0, 0, 0.8], m: E }, 0.1);
  g.torus(0.05, 0.008, { p: [w * 0.16, h * 0.55, d * 0.51], radial: 14, tube: 5, m: S, v: RUSTY });
  for (let k = 0; k < 3; k++) g.box([0.1, 0.01, 0.01], { p: [w * 0.16, h * 0.55, d * 0.51], r: [0, 0, k * Math.PI / 3], m: S }, 0.2);
  cable(g, [[w * 0.1, h * 0.3, d * 0.5], [w * 0.28, h * 0.34, d * 0.52], [w * 0.3, h * 0.55, d * 0.52]], 0.018, D, { v: 0 });
  patch(g, [w * 0.2, h * 0.28, d * 0.5], w * 0.3, h * 0.22, S, 7, [0, 0, -0.08]);
  patch(g, [-w * 0.18, h * 0.38, d * 0.5], w * 0.24, h * 0.18, S, 9, [0, 0, 0.1]);
  // hazard bar and stencil
  hazard(g, [w * 0.6, 0.05, 0.012], [0, h * 0.14, d * 0.505], { m: S });
  // curved to follow the drum (osculating radius), sat between the bands and clear of the gauge
  label(g, Decal.SCRAP, [0, h * 0.72, d * 0.48], w * 0.46, w * 0.23, [0, 0, 1], 0, P, { curve: 0.4 });
  label(g, Decal.CAUTION, [w * 0.2, h * 0.9, d * 0.46], w * 0.2, w * 0.1, [0, 0.3, 1], 0, P);
  g.both((gg, s) => {
    // shoulder yokes: bolted channel iron + big hub
    plate(gg, [shoulderX - w * 0.3, 0.14, d * 0.5], 0.02, { p: [s * (w * 0.3 + (shoulderX - w * 0.3) * 0.5), shoulderY, 0], m: S, v: Var.C });
    gg.cyl(0.11, 0.11, 0.1, 14, 0.01, { p: [s * (shoulderX - 0.04), shoulderY, 0], r: [0, 0, Math.PI / 2], m: M, v: RUSTY });
    boltRing(gg, [s * (shoulderX + 0.02), shoulderY, 0], 0.075, 6, 0.01, [s, 0, 0]);
    // exhaust stack (one side) / lift handle
    if (s > 0) {
      gg.cyl(0.05, 0.055, 0.34, 10, 0.006, { p: [w * 0.26, h * 1.02, -d * 0.2], m: M, v: RUSTY });
      gg.cyl(0.05, 0.05, 0.14, 10, 0.006, { p: [w * 0.26 + 0.05, h * 1.2 + 0.02, -d * 0.2], r: [0, 0, -0.9], m: M, v: RUSTY });
      gg.cyl(0.062, 0.062, 0.03, 10, 0, { p: [w * 0.26 + 0.11, h * 1.2 + 0.07, -d * 0.2], r: [0, 0, -0.9], m: D });
      flange(gg, [w * 0.26, h * 0.88, -d * 0.2], 0.05);
    } else {
      gg.torus(0.07, 0.012, { p: [-w * 0.2, h * 0.98, -d * 0.1], r: [Math.PI / 2, 0, 0], radial: 14, tube: 5, m: M, v: RUSTY, arc: Math.PI });
    }
    ram(gg, [s * w * 0.42, h * 0.16, d * 0.2], [s * w * 0.46, h * 0.7, d * 0.18], 0.024);
  });
  // asymmetric shoulders: a salvaged tyre on the left, a bent diamond road sign on the right
  tyre(g, [-(shoulderX + 0.0), shoulderY + 0.13, 0], 0.115, 0.085, { rot: [0.2, Math.PI / 2, 0.45] });
  sign(g, [shoulderX + 0.05, shoulderY + 0.2, 0.02], 0.36, 0.36, { r: [-0.1, 0.55, -0.2], shape: 'diamond', m: S, v: Var.C, cell: Decal.CAUTION, ink: 0 });
  // chain bandolier across the boiler
  if (lod() >= 1) chain(g, [-w * 0.34, h * 0.9, d * 0.5], [w * 0.3, h * 0.32, d * 0.52], 8, 0.04, 0.03);
  // propane bottle strapped across the back, hoses to the boiler
  bottle(g, [-w * 0.1, h * 0.52, -d * 0.74], 0.1, 0.42, { rot: [0, 0, 0.35], m: P });
  if (lod() >= 1) for (const y of [0.4, 0.62]) g.torus(0.103, 0.008, { p: [-w * 0.1 - (y - 0.52) * 0.35 * h, h * y, -d * 0.74], radial: 12, tube: 4, m: D, v: 1, r: [Math.PI / 2, 0, 0.35] });
  cable(g, [[-w * 0.2, h * 0.82, -d * 0.72], [-w * 0.36, h * 0.9, -d * 0.4], [-w * 0.3, h * 0.7, -d * 0.1]], 0.014, D, { v: 0 });
  // welded seams around the boiler bands
  if (lod() >= 1) g.torus(w * 0.44, 0.006, { p: [0, h * 0.33, 0], radial: lod() >= 1 ? 22 : 10, tube: 4, m: M, v: Var.B, s: [1, 1, d / w * 1.05] });
  if (lod() >= 1) g.torus(w * 0.44, 0.006, { p: [0, h * 0.67, 0], radial: lod() >= 1 ? 22 : 10, tube: 4, m: M, v: Var.B, s: [1, 1, d / w * 1.05] });
  // back: engine scrap, fan, cable loom
  plate(g, [w * 0.6, h * 0.5, 0.08], 0.02, { p: [0, h * 0.5, -d * 0.42], m: S, v: Var.C });
  g.cyl(0.11, 0.11, 0.04, 18, 0.006, { p: [0, h * 0.52, -d * 0.48], r: [Math.PI / 2, 0, 0], m: D });
  for (let k = 0; k < 5; k++) g.box([0.2, 0.02, 0.012], { p: [0, h * 0.52, -d * 0.5], r: [0, 0, (k / 5) * Math.PI], m: M }, 0.2);
  cable(g, [[-w * 0.3, h * 0.2, -d * 0.45], [-w * 0.1, h * 0.4, -d * 0.52], [w * 0.2, h * 0.3, -d * 0.5], [w * 0.3, h * 0.7, -d * 0.46]], 0.014, D);
  patch(g, [w * 0.15, h * 0.74, -d * 0.5], w * 0.28, h * 0.2, P, 11, [0, Math.PI, 0.1]);
  g.cyl(0.09, 0.11, 0.08, 12, 0.006, { p: [0, neckY - 0.02, 0], m: D });
  g.cyl(0.12, 0.12, 0.02, 14, 0, { p: [0, neckY + 0.02, 0], m: M, v: RUSTY });
  void lens; void servo; void shellFront; void shellSide; void coil;
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.66, d * 0.5], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  // oil-drum pelvis with a tyre belt
  g.cyl(pw * 0.42, pw * 0.4, ph * 1.1, lod() >= 1 ? 18 : 10, 0.01, { p: [0, 0, 0], m: S, v: Var.C, s: [1, 1, pd / pw * 1.05] });
  g.torus(pw * 0.44, 0.05, { p: [0, ph * 0.3, 0], radial: lod() >= 1 ? 26 : 14, tube: 10, m: D, v: Var.A, s: [1, 1, pd / pw * 1.05] });
  for (const y of [-0.28, 0.0]) g.cyl(pw * 0.43, pw * 0.43, 0.03, lod() >= 1 ? 22 : 12, 0.004, { p: [0, ph * y, 0], m: M, v: RUSTY, s: [1, 1, pd / pw * 1.05] });
  patch(g, [pw * 0.14, -ph * 0.05, pd * 0.45], pw * 0.28, ph * 0.5, P, 13, [0, 0, 0.1]);
  // straps and padlock
  g.box([0.04, ph * 1.0, 0.014], { p: [-pw * 0.2, 0, pd * 0.49], m: D, v: 1 }, 0.1);
  g.box([0.04, ph * 1.0, 0.014], { p: [pw * 0.28, 0, pd * 0.47], r: [0, 0.4, 0], m: D, v: 1 }, 0.1);
  g.box([0.05, 0.06, 0.03], { p: [-pw * 0.2, ph * 0.1, pd * 0.5], m: M, v: RUSTY }, 0.3);
  g.cyl(0.095, 0.105, h + 0.02, 10, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, ph * 0.5 + h * 0.45, 0], 0.115, h * 0.8, 4, { m: D });
  g.sphere(0.11, { p: [0, h, 0], m: D, radial: 12, rings: 6 });
  g.cyl(0.15, 0.15, 0.025, 14, 0.004, { p: [0, h - 0.06, 0], m: M, v: RUSTY });
  g.both((gg, s) => {
    gg.cyl(0.095, 0.095, 0.09, 12, 0.008, { p: [s * (hipX + 0.02), -hipDrop, 0], r: [0, 0, Math.PI / 2], m: M, v: RUSTY });
    gg.cyl(0.05, 0.05, 0.1, 8, 0.004, { p: [s * (hipX + 0.1), -hipDrop, 0], r: [0, 0, Math.PI / 2], m: S });
    ram(gg, [s * pw * 0.42, -ph * 0.2, pd * 0.28], [s * pw * 0.46, ph * 0.5, pd * 0.2], 0.02);
  });
  label(g, Decal.N13, [0, -ph * 0.28, pd * 0.5], pw * 0.2, pw * 0.1, [0, 0, 1], 1, S);
  void screws;
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.09, { m: D, radial: 12, rings: 6 });
  // pipe arm: big pipe, flanges, valve wheel, hose, welded patch
  u.cyl(rU * 1.05, rU * 1.0, upper * 0.84, lod() >= 1 ? 16 : 10, 0.008, { p: [0, -upper * 0.5, 0], m: P });
  flange(u, [0, -upper * 0.1, 0], rU);
  flange(u, [0, -upper * 0.88, 0], rU);
  u.cyl(rU * 1.25, rU * 1.25, upper * 0.16, 14, 0.006, { p: [0, -upper * 0.55, 0], m: S, v: Var.C });
  patch(u, [rU * 1.05, -upper * 0.36, rU * 0.5], rU * 1.1, upper * 0.3, S, 17, [0, 1.1, 0.1]);
  u.torus(0.04, 0.007, { p: [0, -upper * 0.3, -rU * 1.25], radial: 12, tube: 5, m: S, v: RUSTY });
  cable(u, [[-rU * 1.0, -0.08, -rU * 0.5], [-rU * 1.8, -upper * 0.4, -rU * 0.2], [-rU * 1.0, -upper + 0.1, -rU * 0.4]], 0.016, D, { v: 0 });
  u.cyl(rU * 0.5, rU * 0.5, rU * 2.2, 8, 0, { p: [0, -upper * 0.7, -rU * 1.2], r: [0, 0, Math.PI / 2], m: M, v: RUSTY });
  // hose wound round the pipe + a bent rebar spike on the shoulder
  if (lod() >= 1) helix(u, [0, -upper * 0.5, 0], rU * 1.12, 0.011, 2.5, upper * 0.3, D, Var.A, { radial: 5 });
  if (lod() >= 1) u.cyl(0.006, 0.006, 0.17, 5, 0, { p: [rU * 0.8, -0.04, -rU * 0.7], r: [0.5, 0, -0.9], m: M, v: RUSTY });
  servo(u, [0, -upper, 0], 0.065, 0.16, { axis: 'x', m: S, cap: M, ribs: 2 });
  const f = new Geo();
  f.sphere(0.08, { m: D, radial: 12, rings: 6 });
  f.cyl(rF * 1.05, rF * 1.1, fore * 0.86, lod() >= 1 ? 16 : 10, 0.008, { p: [0, -fore * 0.5, 0], m: S, v: Var.C });
  flange(f, [0, -fore * 0.1, 0], rF);
  f.cyl(rF * 1.3, rF * 1.3, fore * 0.18, 14, 0.006, { p: [0, -fore * 0.34, 0], m: P });
  patch(f, [-rF * 1.0, -fore * 0.55, rF * 0.5], rF * 1.3, fore * 0.3, P, 19, [0, -1.1, 0.2]);
  weld(f, [rF * 0.9, -fore * 0.25, rF * 0.4], [rF * 0.9, -fore * 0.8, rF * 0.4], 0.006, 4);
  f.torus(rF * 1.1, 0.014, { p: [0, -fore * 0.75, 0], radial: 18, tube: 5, m: M, v: RUSTY });
  flange(f, [0, -fore + 0.03, 0], rF * 1.05);
  // hubcap bolted over the outer forearm as a buckler
  if (lod() >= 1) f.cyl(rF * 1.55, rF * 1.55, 0.016, 16, 0.004, { p: [rF * 1.25, -fore * 0.5, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.C });
  if (lod() >= 1) f.sphere(rF * 0.55, { p: [rF * 1.32, -fore * 0.5, 0], s: [0.35, 1, 1], radial: 8, rings: 5, m: S });
  label(f, Decal.HOT, [0, -fore * 0.58, rF * 1.12], rF * 1.1, rF * 0.55, [0, 0, 1], 0, S);
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const scrapHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.5, { m: D, radial: 10, rings: 5 });
    // sheet-metal clamp: two plates riveted over a pipe core
    plate(g, [d.palmT * 0.9, d.palmLen * 0.84, d.palmW * 1.0], 0.012, { p: [0, -d.palmLen * 0.5, 0], m: S, v: Var.C });
    plate(g, [d.palmT * 0.3, d.palmLen * 0.8, d.palmW * 1.12], 0.008, { p: [d.palmT * 0.6, -d.palmLen * 0.5, 0], m: P });
    plate(g, [d.palmT * 0.3, d.palmLen * 0.5, d.palmW * 1.12], 0.008, { p: [-d.palmT * 0.6, -d.palmLen * 0.4, 0], m: P });
    g.rivets([d.palmT * 0.78, -d.palmLen * 0.2, d.palmW * 0.4], [d.palmT * 0.78, -d.palmLen * 0.2, -d.palmW * 0.4], [1, 0, 0], 3, 0.009);
    g.rivets([d.palmT * 0.78, -d.palmLen * 0.76, d.palmW * 0.4], [d.palmT * 0.78, -d.palmLen * 0.76, -d.palmW * 0.4], [1, 0, 0], 3, 0.009);
    plate(g, [d.palmT * 1.1, 0.05, d.palmW * 1.12], 0.01, { p: [0, -d.palmLen, 0], m: M, v: RUSTY });
    // CHAIN wrapped around the knuckles + a loose tail (Haymaker)
    for (let k = 0; k < 3; k++) {
      g.torus(d.palmW * 0.5 + 0.012, 0.008, { p: [0, -d.palmLen * (0.3 + k * 0.28), 0], r: [0, 0, Math.PI / 2], radial: 16, tube: 5, m: M, v: RUSTY, s: [1, 1, 0.95] });
    }
    chain(g, [d.palmT * 0.6, -d.palmLen * 0.2, d.palmW * 0.5], [d.palmT * 1.2, -d.palmLen * 0.9, d.palmW * 0.9], 7, 0.034, 0.03);
    chain(g, [-d.palmT * 0.5, -d.palmLen * 0.5, -d.palmW * 0.5], [-d.palmT * 0.2, -d.palmLen * 1.2, -d.palmW * 0.6], 5, 0.034, 0.02);
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    plate(g, [t, len, w * 0.94], 0.008, { p: [0, -len / 2, 0], m: seg === 0 ? S : P, v: seg === 0 ? Var.C : 0, b: bone });
    if (seg === 1) g.box([t * 0.6, len * 0.2, w * 0.7], { p: [t * 0.5, -len * 0.5, 0], m: M, v: RUSTY, b: bone }, 0.2);
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, scrapHand);
  const d = part.dims;
  hand.sockets.device = [d.palmT * 1.2, -d.palmLen * 0.5, 0];
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.1, { m: D, radial: 12, rings: 6 });
  t.cyl(rT * 1.05, rT * 0.95, thigh * 0.84, lod() >= 1 ? 16 : 10, 0.008, { p: [0, -thigh * 0.5, 0], m: P });
  flange(t, [0, -thigh * 0.1, 0], rT);
  t.cyl(rT * 1.25, rT * 1.25, thigh * 0.2, 14, 0.006, { p: [0, -thigh * 0.5, 0], m: S, v: Var.C });
  patch(t, [rT * 0.9, -thigh * 0.38, rT * 0.8], rT * 1.3, thigh * 0.3, S, 23, [0, 0.8, 0.1]);
  cable(t, [[-rT * 1.0, -0.08, -rT * 0.6], [-rT * 1.7, -thigh * 0.4, -rT * 0.2], [-rT * 1.0, -thigh + 0.08, -rT * 0.5]], 0.016, D, { v: 0 });
  // tyre knee pad + licence plate
  if (lod() >= 1) tyre(t, [0, -thigh + 0.03, rT * 1.15], 0.065, 0.05, { rot: [0, 0, 0] });
  servo(t, [0, -thigh, 0], 0.07, 0.17, { axis: 'x', m: S, cap: M, ribs: 2 });
  label(t, Decal.N13, [rT * 1.2, -thigh * 0.5, 0], rT * 1.4, rT * 0.7, [1, 0, 0], 0, S, { roll: -Math.PI / 2 });
  const s = new Geo();
  s.sphere(0.07, { m: D, radial: 12, rings: 6 });
  // POGO shin: coil spring around a piston, with end flanges
  s.cyl(rS * 0.5, rS * 0.5, shin * 0.8, 10, 0, { p: [0, -shin * 0.5, 0], m: M, v: Var.A });
  coil(s, [0, -shin * 0.48, 0], rS * 1.05, 0.016, 11, shin * 0.6, { m: M, v: RUSTY });
  flange(s, [0, -shin * 0.12, 0], rS);
  flange(s, [0, -shin * 0.86, 0], rS);
  s.cyl(rS * 0.9, rS * 0.9, shin * 0.14, 12, 0.006, { p: [0, -shin * 0.3, rS * 1.1], m: P });
  patch(s, [0, -shin * 0.62, rS * 1.2], rS * 1.6, shin * 0.22, S, 29, [0, 0, 0.12]);
  // EXHAUST PIPE with a flame nozzle running down the back of the shin
  s.cyl(0.026, 0.026, shin * 0.7, 8, 0.004, { p: [0, -shin * 0.45, -rS * 1.5], m: M, v: RUSTY });
  s.cyl(0.032, 0.032, 0.04, 8, 0, { p: [0, -shin * 0.14, -rS * 1.5], m: S });
  s.cyl(0.032, 0.032, 0.04, 8, 0, { p: [0, -shin * 0.62, -rS * 1.5], m: S });
  nozzle(s, [0, -shin * 0.82, -rS * 1.5 - 0.02], [0, -0.5, -1], 0.04, 0.1, { m: D });
  s.sphere(0.06, { p: [0, -shin, 0], m: D, radial: 10, rings: 5 });
  label(s, Decal.HOT, [rS * 1.0, -shin * 0.4, rS * 0.9], rS * 1.3, rS * 0.65, [1, 0, 1], 0, P, { roll: 0 });
  const f = new Geo();
  f.sphere(0.06, { m: D, radial: 10, rings: 5 });
  // boot: rubber-soled bucket foot with a strap and mismatched toe cap
  shellSide(f, [[-footLen * 0.2, -footH + 0.0], [footLen * 0.8, -footH + 0.0], [footLen * 0.86, -footH * 0.4], [footLen * 0.4, footH * 0.2], [-footLen * 0.14, footH * 0.24]], footW * 0.92, { m: S, v: Var.C, bevel: 0.012 });
  shellSide(f, [[-footLen * 0.2, -footH + 0.0], [footLen * 0.84, -footH + 0.0], [footLen * 0.84, -footH * 0.7], [-footLen * 0.2, -footH * 0.7]], footW * 1.0, { m: D, v: Var.A, bevel: 0.008 });
  shellSide(f, [[footLen * 0.5, -footH * 0.6], [footLen * 0.9, -footH * 0.5], [footLen * 0.7, footH * 0.1]], footW * 0.98, { m: P, bevel: 0.008 });
  g_strap(f, footW, footH, footLen);
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62], exhaust: [0, -shin * 0.82, -rS * 1.5 - 0.02] },
  };
}

function g_strap(f: Geo, footW: number, footH: number, footLen: number): void {
  f.box([footW * 1.04, 0.025, 0.05], { p: [0, footH * 0.1, footLen * 0.1], m: D, v: 1 }, 0.1);
  f.box([0.03, 0.04, 0.04], { p: [0, footH * 0.1, footLen * 0.1 + 0.03], m: M, v: RUSTY }, 0.2);
  void GL;
}
