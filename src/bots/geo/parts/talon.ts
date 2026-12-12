/**
 * TALON Combat Systems: angular, blade-like plates, forward-raked, mean visor.
 * Silhouette: V-shaped torso, forward-raked shoulder and dorsal blades, bladed elbows and knees, spiked heels.
 * Identity: crimson plate over matte black, brushed steel blades with red glow edges, claw stencil.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var } from '../kit';
import { Decal, bellows, boltRing, cable, label, lens, nozzle, plate, ram, screws, servo, shellFront, shellSide, visor, ledRow, louvre } from '../detail';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE;

/** steel blade with a red glow edge strip: side outline (z, y) */
function bladeSide(g: Geo, pts: Array<[number, number]>, w: number, p: [number, number, number], glow = true): void {
  shellSide(g, pts, w, { p, m: M, v: Var.A, bevel: Math.min(0.006, w * 0.4) });
  if (glow) {
    const [a, b] = [pts[0], pts[1]];
    g.box([w * 0.5, 0.008, Math.hypot(b[0] - a[0], b[1] - a[1])], { p: [p[0], p[1] + (a[1] + b[1]) / 2, p[2] + (a[0] + b[0]) / 2], r: [-Math.atan2(b[1] - a[1], b[0] - a[0]), 0, 0], m: E }, 0.1);
  }
}

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.cyl(0.06, 0.07, neck + 0.12, 10, 0, { p: [0, -neck * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, -neck * 0.5, 0], 0.075, neck + 0.03, 3, { m: S });
  // raked mask: black core + crimson faceplates
  shellSide(g, [[-d * 0.5, h * 0.06], [d * 0.34, h * 0.0], [d * 0.5, h * 0.22], [d * 0.44, h * 0.62], [-d * 0.1, h * 0.92], [-d * 0.5, h * 0.78]], w * 0.84, { m: S, bevel: 0.02 });
  shellSide(g, [[-d * 0.46, h * 0.5], [d * 0.12, h * 0.56], [d * 0.62, h * 0.54], [d * 0.5, h * 0.72], [d * 0.06, h * 1.0], [-d * 0.5, h * 0.9]], w * 0.9, { m: P, bevel: 0.022 });
  shellSide(g, [[d * 0.18, h * 0.04], [d * 0.62, h * 0.14], [d * 0.46, h * 0.34], [d * 0.12, h * 0.3]], w * 0.52, { m: P, bevel: 0.014 });
  // V visor: two angled slits meeting at the brow
  g.both((gg, s) => visor(gg, [s * w * 0.2, h * 0.46, d * 0.5], w * 0.42, h * 0.1, { depth: 0.04, r: [0, s * 0.18, s * -0.28] }));
  // mandible spikes + cheek blades + chin
  g.both((gg, s) => {
    bladeSide(gg, [[d * 0.3, h * 0.16], [d * 0.74, h * 0.0], [d * 0.36, h * 0.04]], 0.016, [s * w * 0.3, 0, 0]);
    bladeSide(gg, [[-d * 0.1, h * 0.5], [d * 0.3, h * 0.48], [d * 0.5, h * 0.34], [d * 0.0, h * 0.32]], 0.014, [s * (w * 0.46), 0, 0], false);
    servo(gg, [s * (w * 0.44 + 0.02), h * 0.34, -d * 0.12], 0.045, 0.06, { axis: 'x', m: S, cap: E, ribs: 2 });
  });
  // fangs under the visor, brow sensor spikes, cheek vents
  for (let k = -3; k <= 3; k++) g.cyl(0.002, 0.009, 0.045, 4, 0, { p: [k * w * 0.1, h * 0.07, d * 0.6 - Math.abs(k) * 0.012], r: [Math.PI + 0.25, 0, 0], m: M, v: Var.A });
  g.both((gg, s) => {
    gg.cyl(0.002, 0.012, 0.09, 5, 0, { p: [s * w * 0.3, h * 0.78, d * 0.5], r: [Math.PI / 2 - 0.5, 0, s * -0.3], m: D });
    gg.sphere(0.01, { p: [s * w * 0.31, h * 0.795, d * 0.55], radial: 6, rings: 4, m: E, v: 1 });
    gg.grille(0.05, 0.09, 3, 0.016, { p: [s * (w * 0.45 + 0.065), h * 0.18, -d * 0.02], r: [0, s * Math.PI / 2, 0], slatMat: M });
  });
  // crest blade (sweeping back) and dorsal fins
  bladeSide(g, [[d * 0.1, h * 0.98], [-d * 1.0, h * 1.2], [-d * 0.6, h * 0.94], [-d * 0.1, h * 0.9]], 0.02, [0, 0, 0], false);
  bladeSide(g, [[-d * 0.1, h * 0.88], [-d * 0.7, h * 1.0], [-d * 0.5, h * 0.8]], 0.014, [w * 0.24, 0, 0], false);
  bladeSide(g, [[-d * 0.1, h * 0.88], [-d * 0.7, h * 1.0], [-d * 0.5, h * 0.8]], 0.014, [-w * 0.24, 0, 0], false);
  g.box([0.012, 0.012, d * 0.7], { p: [0, h * 0.99, -d * 0.2], m: E }, 0.1);
  // back of the skull: crimson cap, cooling slits and a cable port
  shellSide(g, [[-d * 0.46, h * 0.3], [-d * 0.58, h * 0.34], [-d * 0.6, h * 0.84], [-d * 0.5, h * 0.9]], w * 0.7, { m: P, bevel: 0.012 });
  for (let k = 0; k < 4; k++) g.box([w * 0.46, 0.012, 0.012], { p: [0, h * (0.42 + k * 0.1), -d * 0.6], m: E, v: k % 2 }, 0.1);
  g.cyl(0.03, 0.03, 0.04, 8, 0, { p: [0, h * 0.22, -d * 0.55], r: [Math.PI / 2, 0, 0], m: M, v: Var.A });
  label(g, Decal.CLAW, [0, h * 0.72, d * 0.43], w * 0.3, w * 0.15, [0, 0.5, 1], 0, P);
  label(g, Decal.TALON, [w * 0.45 + 0.012, h * 0.7, 0], d * 0.46, d * 0.23, [1, 0, 0], 1, P);
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.46, d * 0.5], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  plate(g, [w * 0.4, h * 0.2, d * 0.5], 0.025, { p: [0, h * 0.1, 0], m: D });
  g.cyl(0.13, 0.15, 0.04, 14, 0.006, { p: [0, 0.015, 0], m: M, v: Var.A });
  // black V-core, ribs
  shellSide(g, [[-d * 0.3, h * 0.1], [d * 0.26, h * 0.1], [d * 0.34, h * 0.5], [d * 0.3, h * 0.92], [-d * 0.34, h * 0.88], [-d * 0.34, h * 0.3]], w * 0.78, { m: S, bevel: 0.02 });
  // crimson front: two raked pec blades meeting at a keel, pointed lower plates
  shellFront(g, [[w * 0.02, h * 0.5], [w * 0.5, h * 0.64], [w * 0.5, h * 0.9], [w * 0.02, h * 0.82]], 0.09, { p: [0, 0, d * 0.32], m: P, bevel: 0.02 });
  shellFront(g, [[-w * 0.02, h * 0.5], [-w * 0.5, h * 0.64], [-w * 0.5, h * 0.9], [-w * 0.02, h * 0.82]], 0.09, { p: [0, 0, d * 0.32], m: P, bevel: 0.02 });
  shellFront(g, [[0, h * 0.14], [w * 0.36, h * 0.3], [w * 0.28, h * 0.5], [0, h * 0.44]], 0.07, { p: [0, 0, d * 0.34], m: P, bevel: 0.016 });
  shellFront(g, [[0, h * 0.14], [-w * 0.36, h * 0.3], [-w * 0.28, h * 0.5], [0, h * 0.44]], 0.07, { p: [0, 0, d * 0.34], m: P, bevel: 0.016 });
  // steel keel + sternum glow
  shellFront(g, [[-w * 0.04, h * 0.2], [w * 0.04, h * 0.2], [w * 0.05, h * 0.86], [-w * 0.05, h * 0.86]], 0.06, { p: [0, 0, d * 0.38], m: M, v: Var.A, bevel: 0.012 });
  lens(g, [0, h * 0.7, d * 0.425], 0.045, { glow: E });
  ledRow(g, [-w * 0.18, h * 0.42, d * 0.4], [w * 0.18, h * 0.42, d * 0.4], 5, 0.014);
  louvre(g, [-w * 0.26, h * 0.34, d * 0.44], w * 0.16, h * 0.1, 3, { r: [0, 0, 0.5] });
  louvre(g, [w * 0.26, h * 0.34, d * 0.44], w * 0.16, h * 0.1, 3, { r: [0, 0, -0.5] });
  label(g, Decal.CLAW, [w * 0.27, h * 0.76, d * 0.372], w * 0.22, w * 0.11, [0, 0, 1], 0, P);
  label(g, Decal.TALON, [-w * 0.27, h * 0.76, d * 0.372], w * 0.24, w * 0.12, [0, 0, 1], 1, P);
  g.both((gg, s) => {
    // forward-raked shoulder blade stacks
    bladeSide(gg, [[-d * 0.3, shoulderY + 0.14], [d * 0.9, shoulderY + 0.08], [d * 0.5, shoulderY + 0.2], [-d * 0.2, shoulderY + 0.3]], 0.02, [s * (shoulderX - 0.04), 0, 0], false);
    shellSide(gg, [[-d * 0.35, shoulderY + 0.04], [d * 0.6, shoulderY + 0.0], [d * 0.4, shoulderY + 0.14], [-d * 0.3, shoulderY + 0.18]], 0.11, { p: [s * (shoulderX - 0.08), 0, 0], m: P, bevel: 0.016 });
    plate(gg, [shoulderX - w * 0.3, 0.16, d * 0.5], 0.03, { p: [s * (w * 0.3 + (shoulderX - w * 0.3) * 0.5), shoulderY - 0.02, 0], m: S });
    gg.cyl(0.1, 0.1, 0.04, 14, 0.004, { p: [s * (shoulderX + 0.0), shoulderY, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    gg.torus(0.09, 0.008, { p: [s * (shoulderX + 0.025), shoulderY, 0], r: [0, Math.PI / 2, 0], radial: 18, tube: 5, m: E });
    ram(gg, [s * w * 0.42, h * 0.12, d * 0.2], [s * w * 0.46, h * 0.62, d * 0.18], 0.024);
  });
  // dorsal razor fins (back), exhaust
  shellFront(g, [[-w * 0.34, h * 0.3], [w * 0.34, h * 0.3], [w * 0.4, h * 0.9], [-w * 0.4, h * 0.9]], 0.06, { p: [0, 0, -d * 0.34], m: S, bevel: 0.016 });
  for (let k = 0; k < 4; k++) bladeSide(g, [[-d * 0.3, h * (0.4 + k * 0.14)], [-d * (0.78 - k * 0.05), h * (0.52 + k * 0.16)], [-d * 0.3, h * (0.58 + k * 0.1)]], 0.016, [0, 0, 0], false);
  g.both((gg, s) => nozzle(gg, [s * w * 0.18, h * 0.26, -d * 0.4], [0, 0.2, -1], 0.032, 0.07, { m: D }));
  // predator back: swept dorsal horns off each shoulder, a vertebra ridge with red slits, and ribbed lower plates
  g.both((gg, s) => {
    bladeSide(gg, [[-d * 0.2, h * 0.9], [-d * 1.5, h * 1.42], [-d * 0.9, h * 1.02], [-d * 0.5, h * 0.82]], 0.03, [s * w * 0.24, 0, 0]);
    bladeSide(gg, [[-d * 0.2, h * 0.78], [-d * 1.1, h * 1.04], [-d * 0.74, h * 0.78], [-d * 0.4, h * 0.7]], 0.024, [s * w * 0.4, 0, 0], false);
    plate(gg, [w * 0.2, h * 0.34, 0.03], 0.012, { p: [s * w * 0.22, h * 0.55, -d * 0.4], m: P, r: [0, 0, -s * 0.12] });
  });
  for (let k = 0; k < 6; k++) {
    const y = h * (0.28 + k * 0.1), ww = w * (0.1 + k * 0.012);
    plate(g, [ww, h * 0.07, 0.07 + k * 0.004], 0.012, { p: [0, y, -d * 0.42], m: k % 2 ? P : M, v: k % 2 ? 0 : Var.A });
    g.box([ww * 0.7, 0.007, 0.014], { p: [0, y + h * 0.045, -d * 0.46], m: E }, 0.1);
  }
  cable(g, [[-w * 0.3, h * 0.3, -d * 0.4], [-w * 0.16, h * 0.55, -d * 0.5], [-w * 0.2, h * 0.88, -d * 0.4]], 0.012, D);
  cable(g, [[w * 0.3, h * 0.3, -d * 0.4], [w * 0.16, h * 0.55, -d * 0.5], [w * 0.2, h * 0.88, -d * 0.4]], 0.012, D);
  g.cyl(0.07, 0.09, 0.08, 12, 0.006, { p: [0, neckY - 0.02, 0], m: D });
  g.cyl(0.1, 0.1, 0.018, 14, 0, { p: [0, neckY + 0.02, 0], m: M });
  screws(g, [-w * 0.3, h * 0.95, d * 0.3], [w * 0.3, h * 0.95, d * 0.3], [0, 1, 0], 6, 0.008);
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.7, d * 0.43], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  shellSide(g, [[-pd * 0.46, -ph * 0.5], [pd * 0.44, -ph * 0.5], [pd * 0.5, ph * 0.2], [pd * 0.3, ph * 0.5], [-pd * 0.4, ph * 0.5]], pw * 0.92, { m: S, bevel: 0.016 });
  // V belt buckle + kilt blades
  shellFront(g, [[-pw * 0.5, ph * 0.5], [pw * 0.5, ph * 0.5], [pw * 0.42, ph * 0.18], [0, -ph * 0.1], [-pw * 0.42, ph * 0.18]], 0.05, { p: [0, 0, pd * 0.48], m: P, bevel: 0.012 });
  shellFront(g, [[-pw * 0.12, ph * 0.1], [pw * 0.12, ph * 0.1], [0, -ph * 0.5]], 0.07, { p: [0, 0, pd * 0.5], m: M, v: Var.A, bevel: 0.01 });
  label(g, Decal.CLAW, [0, ph * 0.28, pd * 0.51 + 0.001], pw * 0.28, pw * 0.14, [0, 0, 1], 0, P);
  g.both((gg, s) => {
    shellFront(gg, [[pw * 0.12, -ph * 0.1], [pw * 0.46, -ph * 0.1], [pw * 0.4, -ph * 0.7], [pw * 0.22, -ph * 0.56]], 0.04, { p: [0, 0, pd * 0.44], m: P, bevel: 0.01 });
    bladeSide(gg, [[0, ph * 0.1], [-pd * 0.8, -ph * 0.1], [-pd * 0.2, -ph * 0.4]], 0.014, [s * pw * 0.48, 0, 0], false);
    gg.cyl(0.09, 0.09, 0.05, 12, 0.005, { p: [s * (hipX + 0.06), -hipDrop, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    gg.torus(0.08, 0.007, { p: [s * (hipX + 0.09), -hipDrop, 0], r: [0, Math.PI / 2, 0], radial: 16, tube: 5, m: E });
  });
  g.cyl(0.095, 0.105, h + 0.02, 12, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, ph * 0.5 + h * 0.5, 0], 0.115, h * 0.8, 5, { m: D });
  g.sphere(0.11, { p: [0, h, 0], m: D, radial: 14, rings: 7 });
  g.cyl(0.15, 0.15, 0.025, 14, 0.004, { p: [0, h - 0.06, 0], m: M, v: Var.A });
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.085, { m: D, radial: 12, rings: 6 });
  // angular pauldron plates
  shellSide(u, [[-0.2, 0.1], [0.2, 0.08], [0.24, -0.02], [-0.16, -0.08]], 0.2, { p: [0.08, 0, 0], m: P, bevel: 0.016 });
  bladeSide(u, [[-0.1, 0.12], [0.3, 0.14], [0.1, 0.04]], 0.012, [0.1, 0, 0], false);
  u.cyl(rU * 1.0, rU * 0.9, upper * 0.76, 10, 0.012, { p: [0, -upper * 0.5, 0], m: S });
  plate(u, [0.04, upper * 0.55, rU * 2.0], 0.014, { p: [rU * 1.1, -upper * 0.42, 0], m: P, taperBot: [1, 0.7] });
  plate(u, [rU * 1.6, upper * 0.4, 0.035], 0.012, { p: [0, -upper * 0.4, rU * 1.0], m: P, taperBot: [0.8, 1] });
  u.box([0.01, upper * 0.5, 0.01], { p: [rU * 1.08, -upper * 0.45, rU * 0.8], m: E }, 0.1);
  ram(u, [0, -0.07, -rU * 0.9], [0, -upper + 0.07, -rU * 1.0], 0.02);
  // bladed elbow: spike pointing back + hinge
  servo(u, [0, -upper, 0], 0.07, 0.16, { axis: 'x', m: D, cap: M, ribs: 2 });
  bladeSide(u, [[-rU * 0.5, -upper + 0.06], [-rU * 3.2, -upper - 0.04], [-rU * 0.4, -upper - 0.1]], 0.02, [0, 0, 0], true);
  const f = new Geo();
  f.sphere(0.075, { m: D, radial: 12, rings: 6 });
  // forearm: tapered black core, crimson plates, steel blade ridge along the outside
  f.cyl(rF * 1.0, rF * 0.82, fore * 0.9, 10, 0.012, { p: [0, -fore * 0.5, 0], m: S });
  shellFront(f, [[-rF * 1.3, -0.06], [rF * 1.3, -0.06], [rF * 1.0, -fore * 0.9], [-rF * 1.0, -fore * 0.9]], rF * 0.8, { p: [0, 0, rF * 0.85], m: P, bevel: 0.014 });
  shellFront(f, [[-rF * 1.25, -fore * 0.1], [rF * 1.25, -fore * 0.1], [rF * 1.25, -fore * 0.2], [-rF * 1.25, -fore * 0.2]], rF * 0.9, { p: [0, 0, rF * 0.9], m: S, bevel: 0.006 });
  bladeSide(f, [[rF * 0.6, -0.1], [rF * 0.4, -fore * 0.98], [rF * 1.6, -fore * 0.7]].map(([a, b]) => [b * 0 + a, b]) as Array<[number, number]>, 0.01, [rF * 1.2, 0, 0], false);
  f.box([0.012, fore * 0.7, 0.012], { p: [rF * 0.2, -fore * 0.5, rF * 1.27], m: E }, 0.1);
  plate(f, [rF * 2.0, 0.045, rF * 2.0], 0.01, { p: [0, -fore + 0.03, 0], m: M, v: Var.A });
  label(f, Decal.CHEVRON, [0, -fore * 0.55, rF * 1.27], rF * 1.2, rF * 0.3, [0, 0, 1], 1, P);
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

/** serrated disc outline (XY): n teeth */
function sawPts(R: number, n: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, b = ((k + 0.5) / n) * Math.PI * 2, c = ((k + 1) / n) * Math.PI * 2;
    pts.push([Math.cos(a) * R * 0.82, Math.sin(a) * R * 0.82], [Math.cos(b) * R, Math.sin(b) * R], [Math.cos(c - 0.04) * R * 0.82, Math.sin(c - 0.04) * R * 0.82]);
  }
  return pts;
}

const talonHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.5, { m: D, radial: 10, rings: 5 });
    plate(g, [d.palmT * 0.9, d.palmLen * 0.84, d.palmW * 1.0], 0.016, { p: [0, -d.palmLen * 0.5, 0], m: S });
    shellSide(g, [[-d.palmW * 0.5, -d.palmLen * 0.04], [d.palmW * 0.5, -d.palmLen * 0.04], [d.palmW * 0.6, -d.palmLen * 0.9], [-d.palmW * 0.6, -d.palmLen * 0.9]], d.palmT * 0.36, { p: [d.palmT * 0.58, 0, 0], m: P, bevel: 0.01 });
    plate(g, [d.palmT * 1.1, 0.05, d.palmW * 1.1], 0.014, { p: [0, -d.palmLen, 0], m: M, v: Var.A });
    // knuckle blades: three steel spikes extending beyond the knuckle line
    for (let k = -1; k <= 1; k++) {
      shellSide(g, [[k * d.palmW * 0.32 - 0.012, -d.palmLen], [k * d.palmW * 0.32 + 0.012, -d.palmLen], [k * d.palmW * 0.32, -d.palmLen - 0.11]].map(([a, b]) => [b, a]) as Array<[number, number]>, 0.01, { p: [0, 0, 0], m: M, v: Var.A, bevel: 0.003 });
    }
    // BUZZSAW: serrated disc on the back of the hand at the knuckles, glowing hub
    g.plate(sawPts(d.palmW * 0.62, 14), 0.012, 0.002, { p: [d.palmT * 0.86, -d.palmLen * 0.84, 0], r: [0, Math.PI / 2, 0], m: M, v: Var.A, bevelSeg: 1 });
    g.cyl(d.palmW * 0.22, d.palmW * 0.22, 0.03, 12, 0.004, { p: [d.palmT * 0.86, -d.palmLen * 0.84, 0], r: [0, 0, Math.PI / 2], m: D });
    g.cyl(d.palmW * 0.12, d.palmW * 0.12, 0.034, 10, 0, { p: [d.palmT * 0.86, -d.palmLen * 0.84, 0], r: [0, 0, Math.PI / 2], m: E, v: 1 });
    g.cyl(0.008, 0.008, d.palmLen * 0.5, 6, 0, { p: [d.palmT * 0.78, -d.palmLen * 0.55, 0], m: M });
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    plate(g, [t, len, w * 0.92], 0.01, { p: [0, -len / 2, 0], m: seg === 0 ? S : P, b: bone });
    if (seg === 1) g.cbox([t * 0.5, len * 0.3, w * 0.8], 0.006, { p: [t * 0.6, -len * 0.82, 0], m: M, b: bone });
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, talonHand);
  const d = part.dims;
  hand.sockets.device = [d.palmT * 0.86, -d.palmLen * 0.84, 0];
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.1, { m: D, radial: 12, rings: 6 });
  t.cyl(rT * 1.0, rT * 0.85, thigh * 0.78, 10, 0.012, { p: [0, -thigh * 0.45, 0], m: S });
  shellFront(t, [[-rT * 1.4, -0.08], [rT * 1.4, -0.08], [rT * 1.1, -thigh * 0.8], [-rT * 1.1, -thigh * 0.8]], rT * 0.7, { p: [0, 0, rT * 0.95], m: P, bevel: 0.014 });
  shellSide(t, [[-rT * 0.8, -thigh * 0.1], [-rT * 1.8, -thigh * 0.35], [-rT * 0.9, -thigh * 0.7]], rT * 1.4, { m: P, bevel: 0.01 });
  t.box([0.012, thigh * 0.6, 0.012], { p: [rT * 1.2, -thigh * 0.45, rT * 0.3], m: E }, 0.1);
  ram(t, [rT * 0.9, -0.1, -rT * 0.9], [rT * 0.9, -thigh + 0.1, -rT * 0.95], 0.02);
  // chevron armour stack on the front of the thigh: black wedge plates edged in steel, glow slits between, vents on the flank
  for (let k = 0; k < 3; k++) {
    const y = -thigh * (0.2 + k * 0.19), wd = rT * (1.3 - k * 0.1);
    shellFront(t, [[-wd, y], [0, y - 0.06], [wd, y], [wd, y + 0.05], [0, y - 0.01], [-wd, y + 0.05]], 0.03, { p: [0, 0, rT * 1.36], m: S, bevel: 0.006 });
    shellFront(t, [[-wd, y + 0.05], [0, y - 0.01], [wd, y + 0.05], [wd, y + 0.062], [0, y + 0.002], [-wd, y + 0.062]], 0.034, { p: [0, 0, rT * 1.36], m: M, v: Var.A, bevel: 0.003 });
    t.box([wd * 1.3, 0.006, 0.008], { p: [0, y - 0.075, rT * 1.4], m: E }, 0.1);
  }
  louvre(t, [rT * 1.3, -thigh * 0.34, 0.0], rT * 1.0, thigh * 0.16, 3, { r: [0, Math.PI / 2, 0] });
  screws(t, [-rT * 1.0, -0.14, rT * 1.4], [rT * 1.0, -0.14, rT * 1.4], [0, 0, 1], 5, 0.008);
  // knee: black cup + forward steel blade
  servo(t, [0, -thigh, 0], 0.075, 0.18, { axis: 'x', m: D, cap: M, ribs: 2 });
  bladeSide(t, [[rT * 0.8, -thigh + 0.05], [rT * 3.4, -thigh - 0.01], [rT * 0.8, -thigh - 0.09]], 0.026, [0, 0, 0], true);
  label(t, Decal.TALON, [rT * 1.12, -thigh * 0.4, 0], rT * 1.9, rT * 0.95, [1, 0, 0], 1, P, { roll: -Math.PI / 2 });
  const s = new Geo();
  s.sphere(0.065, { m: D, radial: 12, rings: 6 });
  s.cyl(rS * 0.95, rS * 0.75, shin * 0.82, 10, 0.012, { p: [0, -shin * 0.48, 0], m: S });
  shellFront(s, [[-rS * 1.3, -0.04], [rS * 1.3, -0.04], [rS * 0.9, -shin * 0.84], [-rS * 0.9, -shin * 0.84]], rS * 0.7, { p: [0, 0, rS * 0.9], m: P, bevel: 0.012 });
  shellSide(s, [[-rS * 0.8, -shin * 0.1], [-rS * 2.2, -shin * 0.5], [-rS * 0.8, -shin * 0.6]], rS * 1.1, { m: P, bevel: 0.008 });
  s.box([0.01, shin * 0.7, 0.01], { p: [0, -shin * 0.45, rS * 1.27], m: E }, 0.1);
  // shin: steel centre keel, stepped cuff plates and side blades
  shellFront(s, [[-rS * 0.16, -shin * 0.1], [rS * 0.16, -shin * 0.1], [rS * 0.1, -shin * 0.8], [-rS * 0.1, -shin * 0.8]], 0.035, { p: [0, 0, rS * 1.33], m: M, v: Var.A, bevel: 0.008 });
  for (let k = 0; k < 3; k++) plate(s, [rS * (2.2 - k * 0.15), 0.035, 0.03], 0.01, { p: [0, -shin * (0.2 + k * 0.2), rS * 1.3], m: k % 2 ? M : S, v: k % 2 ? Var.A : 0 });
  s.both((gg, sd) => bladeSide(gg, [[-rS * 0.2, -shin * 0.15], [-rS * 1.5, -shin * 0.3], [-rS * 0.3, -shin * 0.52]], 0.016, [sd * rS * 1.0, 0, 0], false));
  plate(s, [rS * 2.0, 0.05, rS * 1.9], 0.012, { p: [0, -shin + 0.04, 0], m: M, v: Var.A });
  s.sphere(0.055, { p: [0, -shin, 0], m: D, radial: 10, rings: 5 });
  const f = new Geo();
  f.sphere(0.06, { m: D, radial: 10, rings: 5 });
  // blade boot: pointed toe, steel claws, HEEL BLADE
  shellSide(f, [[-footLen * 0.16, -footH + 0.01], [footLen * 0.84, -footH + 0.01], [footLen * 0.9, -footH * 0.5], [footLen * 0.5, footH * 0.1], [-footLen * 0.12, footH * 0.22]], footW * 0.92, { m: P, bevel: 0.012 });
  shellSide(f, [[-footLen * 0.16, -footH + 0.0], [footLen * 0.86, -footH + 0.0], [footLen * 0.9, -footH * 0.7], [-footLen * 0.16, -footH * 0.7]], footW * 0.98, { m: S, bevel: 0.008 });
  for (let k = -1; k <= 1; k++) bladeSide(f, [[footLen * 0.78, -footH * 0.7], [footLen * 1.12, -footH * 0.92], [footLen * 0.78, -footH + 0.01]], 0.012, [k * footW * 0.3, 0, 0], false);
  bladeSide(f, [[-footLen * 0.1, -footH * 0.1], [-footLen * 0.74, -footH * 0.94], [-footLen * 0.14, -footH * 0.7]], 0.026, [0, 0, 0], true);
  f.box([footW * 0.5, 0.012, footLen * 0.3], { p: [0, footH * 0.05, footLen * 0.5], m: E }, 0.1);
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62], heel: [0, -footH * 0.6, -footLen * 0.7], kneeBlade: [0, -thigh, rT * 3.0] },
  };
}

void boltRing; void cable;
