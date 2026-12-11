/**
 * ZEPHYR Motion: slim, aerodynamic, swept fins, thin limbs, carbon fiber, cyan light strips.
 * Silhouette: narrow V torso, tall long limbs, backswept head fins and shoulder fins, blade feet.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand, turned } from './common';
import { Geo, Mat, Var, type V2 } from '../kit';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;
const HP = Math.PI / 2;

/** swept fin outline (x = sweep distance backwards, y = height) */
const fin = (len: number, h: number, tip = 0.4): V2[] => [[0, 0], [len * 0.55, h * 0.1], [len, h * tip], [len * 0.7, h], [len * 0.1, h * 0.7]];

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.cyl(0.034, 0.04, neck + 0.08, 8, 0, { p: [0, -neck / 2 + 0.01, 0], m: S, v: Var.B });
  g.cyl(0.05, 0.05, 0.02, 10, 0, { p: [0, -neck * 0.25, 0], m: E });
  // aero helmet shell
  g.loft([
    { y: 0.01, w: w * 0.5, d: d * 0.55, r: 0.025 },
    { y: h * 0.22, w: w * 0.88, d: d * 0.92, r: 0.045 },
    { y: h * 0.58, w: w, d: d, r: 0.06 },
    { y: h * 0.86, w: w * 0.76, d: d * 0.84, r: 0.055 },
    { y: h * 0.99, w: w * 0.36, d: d * 0.5, r: 0.03, e: 0.4 },
  ], { m: P, k: 3 });
  // carbon crown stripe
  g.loft([
    { y: h * 0.72, w: w * 0.16, d: d * 0.86, r: 0.02, cz: -d * 0.04 },
    { y: h * 0.93, w: w * 0.14, d: d * 0.7, r: 0.02, cz: -d * 0.04 },
    { y: h * 1.0, w: w * 0.1, d: d * 0.4, r: 0.02, cz: -d * 0.06, e: 0.5 },
  ], { m: S, v: Var.B, k: 2 });
  // visor
  g.plate([[-w * 0.43, -h * 0.07], [w * 0.43, -h * 0.07], [w * 0.38, h * 0.08], [0, h * 0.12], [-w * 0.38, h * 0.08]], 0.03, 0.008, { p: [0, h * 0.54, d * 0.435], r: [-0.12, 0, 0], m: GL });
  g.box([w * 0.72, 0.011, 0.014], { p: [0, h * 0.4, d * 0.5], m: E }, 0.1);
  g.both((gg, s) => {
    // backswept head fins
    gg.plate(fin(0.2, 0.1, 0.35), 0.012, 0.004, { p: [s * (w * 0.5), h * 0.52, -d * 0.12], r: [0, HP, 0], m: P });
    gg.box([0.006, 0.014, 0.17], { p: [s * (w * 0.51 + 0.002), h * 0.58, -d * 0.2], m: E }, 0.1);
    // cheek vent
    gg.cyl(0.026, 0.026, 0.02, 8, 0, { p: [s * (w * 0.49), h * 0.3, d * 0.1], r: [0, 0, HP], m: S, v: Var.B });
  });
  // antenna blades
  g.plate([[0, 0], [0.012, 0.01], [0.03, 0.17], [0, 0.02]], 0.006, 0.002, { p: [w * 0.2, h * 0.96, -d * 0.22], r: [-0.5, 0, 0], m: S });
  g.plate([[0, 0], [-0.012, 0.01], [-0.03, 0.17], [0, 0.02]], 0.006, 0.002, { p: [-w * 0.2, h * 0.96, -d * 0.22], r: [-0.5, 0, 0], m: S });
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.54, d * 0.48], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  // V-shaped torso shell
  g.loft([
    { y: 0.0, w: w * 0.5, d: d * 0.6, r: 0.05 },
    { y: h * 0.06, w: w * 0.56, d: d * 0.66, r: 0.06, e: 0.2 },
    { y: h * 0.38, w: w * 0.8, d: d * 0.88, r: 0.1 },
    { y: h * 0.7, w: w * 0.98, d: d * 1.0, r: 0.11 },
    { y: h * 0.9, w: w * 0.86, d: d * 0.86, r: 0.09 },
    { y: h * 0.98, w: w * 0.5, d: d * 0.6, r: 0.06, e: 0.3 },
  ], { m: P, k: 3 });
  // carbon back plate and sternum plate
  g.loft([
    { y: h * 0.12, w: w * 0.36, d: 0.05, r: 0.02, cz: -d * 0.46 },
    { y: h * 0.7, w: w * 0.6, d: 0.05, r: 0.02, cz: -d * 0.5 },
  ], { m: S, v: Var.B, k: 2 });
  g.plate([[-w * 0.2, -h * 0.2], [w * 0.2, -h * 0.2], [w * 0.28, h * 0.12], [0, h * 0.2], [-w * 0.28, h * 0.12]], 0.035, 0.01, { p: [0, h * 0.58, d * 0.46], r: [-0.12, 0, 0], m: S, v: Var.B });
  // cyan accent strips
  g.both((gg, s) => {
    gg.box([0.012, h * 0.46, 0.014], { p: [s * w * 0.19, h * 0.54, d * 0.495], r: [-0.12, 0, s * -0.18], m: E }, 0.1);
    // shoulder mount sphere + swept shoulder fin
    gg.sphere(0.085, { p: [s * (shoulderX - 0.03), shoulderY, 0], m: D, radial: 10, rings: 5 });
    gg.plate(fin(0.26, 0.09, 0.3), 0.012, 0.004, { p: [s * (shoulderX + 0.0), shoulderY + 0.09, d * 0.14], r: [HP, -HP * s, 0], m: P });
    // rear fins
    gg.plate(fin(0.34, 0.2, 0.25), 0.012, 0.004, { p: [s * w * 0.18, h * 0.88, -d * 0.4], r: [0, HP, 0], m: P });
    gg.box([0.012, 0.012, 0.3], { p: [s * w * 0.19, h * 0.9, -d * 0.55], m: E }, 0.1);
  });
  g.cyl(0.07, 0.085, 0.07, 10, 0, { p: [0, neckY - 0.02, 0], m: D });
  g.cyl(0.06, 0.06, 0.02, 10, 0, { p: [0, neckY + 0.015, 0], m: E });
  g.cyl(0.11, 0.13, 0.05, 12, 0, { p: [0, 0.01, 0], m: M });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.58, d * 0.5], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  g.loft([
    { y: -ph * 0.5, w: pw * 0.7, d: pd * 0.75, r: 0.04 },
    { y: -ph * 0.2, w: pw * 1.0, d: pd * 1.0, r: 0.06 },
    { y: ph * 0.4, w: pw * 0.85, d: pd * 0.9, r: 0.055 },
    { y: ph * 0.52, w: pw * 0.6, d: pd * 0.7, r: 0.04, e: 0.3 },
  ], { m: P, k: 3 });
  // carbon waist column with stacked ribs
  g.cyl(0.05, 0.055, h + 0.05, 10, 0, { p: [0, ph * 0.4 + h * 0.5, 0], m: D });
  for (let k = 0; k < 5; k++) g.cyl(0.075, 0.075, 0.016, 12, 0, { p: [0, ph * 0.52 + 0.03 + k * (h - 0.06) / 4.3, 0], m: S, v: Var.B });
  g.sphere(0.075, { p: [0, h, 0], m: D, radial: 10, rings: 5 });
  g.cyl(0.1, 0.1, 0.02, 12, 0, { p: [0, h - 0.05, 0], m: E });
  g.both((gg, s) => {
    gg.sphere(0.07, { p: [s * hipX, -hipDrop, 0], m: D, radial: 10, rings: 5 });
    gg.cbox([hipX * 0.8, 0.07, pd * 0.7], 0.012, { p: [s * hipX * 0.55, -ph * 0.28, 0], m: S, v: Var.B });
    gg.plate(fin(0.2, 0.08, 0.3), 0.012, 0.004, { p: [s * pw * 0.5, ph * 0.1, -pd * 0.1], r: [0, HP, 0], m: P });
    gg.box([0.01, 0.012, pd * 0.7], { p: [s * pw * 0.495, ph * 0.0, 0], m: E }, 0.1);
  });
  g.box([pw * 0.4, 0.01, 0.012], { p: [0, ph * 0.1, pd * 0.5], m: E }, 0.1);
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.07, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
  // slim tapered upper arm fairing
  u.loft([
    { y: -0.02, w: rU * 2.2, d: rU * 2.2, r: rU * 0.9 },
    { y: -upper * 0.3, w: rU * 2.5, d: rU * 2.5, r: rU * 1.1 },
    { y: -upper * 0.85, w: rU * 1.7, d: rU * 1.8, r: rU * 0.8 },
    { y: -upper + 0.02, w: rU * 1.4, d: rU * 1.4, r: rU * 0.65 },
  ], { m: P, k: 3 });
  u.loft([{ y: -upper * 0.2, w: 0.016, d: rU * 2.7, r: 0.006, cx: rU * 1.25 }, { y: -upper * 0.75, w: 0.016, d: rU * 2.0, r: 0.006, cx: rU * 0.95 }], { m: S, v: Var.B, k: 2 });
  u.box([0.008, upper * 0.5, 0.012], { p: [rU * 1.3, -upper * 0.46, rU * 0.4], m: E }, 0.1);
  u.sphere(0.052, { p: [0, -upper, 0], m: D, radial: 10, rings: 5 });
  const f = new Geo();
  f.sphere(0.048, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
  f.loft([
    { y: -0.02, w: rF * 2.0, d: rF * 2.0, r: rF * 0.8 },
    { y: -fore * 0.35, w: rF * 2.5, d: rF * 2.7, r: rF * 1.0 },
    { y: -fore * 0.9, w: rF * 1.7, d: rF * 1.8, r: rF * 0.8 },
    { y: -fore + 0.01, w: rF * 1.5, d: rF * 1.5, r: rF * 0.7 },
  ], { m: P, k: 3 });
  f.grille(0.034, fore * 0.3, 3, 0.012, { p: [rF * 1.2, -fore * 0.5, 0], r: [0, HP, 0], slatMat: E });
  f.loft([{ y: -fore * 0.15, w: rF * 1.5, d: 0.02, r: 0.008, cz: -rF * 1.25 }, { y: -fore * 0.85, w: rF * 1.2, d: 0.02, r: 0.008, cz: -rF * 1.05 }], { m: S, v: Var.B, k: 2 });
  // wrist thruster cuff
  turned(f, [[rF * 0.6, -fore + 0.03], [rF * 1.0, -fore + 0.01], [rF * 1.05, -fore - 0.01], [rF * 0.8, -fore - 0.03]], 0.01, 12, { m: S });
  f.cyl(rF * 1.05, rF * 1.05, 0.012, 12, 0, { p: [0, -fore + 0.01, 0], m: E });
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const zephyrHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.5, { p: [0, 0, 0], m: D, radial: 8, rings: 4 });
    g.loft([
      { y: -d.palmLen * 0.05, w: d.palmT * 0.9, d: d.palmW * 0.8, r: d.palmT * 0.35 },
      { y: -d.palmLen * 0.5, w: d.palmT * 1.05, d: d.palmW * 1.05, r: d.palmT * 0.4 },
      { y: -d.palmLen, w: d.palmT * 0.95, d: d.palmW * 1.05, r: d.palmT * 0.35 },
    ], { m: P, k: 2, capTop: true, capBot: true });
    // wrist jet nozzles on the back of the hand
    for (const z of [-0.025, 0.025]) {
      turned(g, [[0.01, 0], [0.022, 0.02], [0.03, 0.06], [0.022, 0.07]], 0.005, 8, { p: [d.palmT * 0.55, -d.palmLen * 0.25, z], r: [0, 0, -HP], m: S });
      g.cyl(0.016, 0.016, 0.008, 8, 0, { p: [d.palmT * 0.55 + 0.062, -d.palmLen * 0.25, z], r: [0, 0, HP], m: E });
    }
    g.box([d.palmT * 0.2, 0.012, d.palmW * 0.9], { p: [d.palmT * 0.52, -d.palmLen * 0.9, 0], m: E }, 0.1);
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    g.capsule(Math.min(t, w) * 0.42, Math.max(0.001, len - Math.min(t, w) * 0.84), { p: [0, -len / 2, 0], m: seg === 0 ? P : S, v: seg === 0 ? 0 : Var.B, b: bone, radial: 6, rings: 2 });
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, zephyrHand);
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.085, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
  t.loft([
    { y: -0.02, w: rT * 2.5, d: rT * 2.6, r: rT * 1.0 },
    { y: -thigh * 0.3, w: rT * 2.7, d: rT * 3.0, r: rT * 1.2 },
    { y: -thigh * 0.8, w: rT * 1.7, d: rT * 2.0, r: rT * 0.8 },
    { y: -thigh + 0.02, w: rT * 1.5, d: rT * 1.6, r: rT * 0.7 },
  ], { m: P, k: 3 });
  t.loft([{ y: -thigh * 0.15, w: 0.02, d: rT * 2.2, r: 0.008, cx: -rT * 1.2 }, { y: -thigh * 0.8, w: 0.02, d: rT * 1.6, r: 0.008, cx: -rT * 0.85 }], { m: S, v: Var.B, k: 2 });
  t.box([0.008, thigh * 0.55, 0.012], { p: [rT * 1.28, -thigh * 0.45, rT * 0.8], m: E }, 0.1);
  t.sphere(0.06, { p: [0, -thigh, 0], m: D, radial: 10, rings: 5 });
  const s = new Geo();
  s.sphere(0.055, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
  s.loft([
    { y: -0.02, w: rS * 2.2, d: rS * 2.4, r: rS * 0.9 },
    { y: -shin * 0.25, w: rS * 2.6, d: rS * 3.0, r: rS * 1.1 },
    { y: -shin * 0.85, w: rS * 1.6, d: rS * 1.8, r: rS * 0.75 },
    { y: -shin + 0.02, w: rS * 1.5, d: rS * 1.5, r: rS * 0.7 },
  ], { m: P, k: 3 });
  // calf fairing fin sweeping back
  s.plate([[0, 0], [0.12, 0.05], [0.19, shin * 0.25], [0.1, shin * 0.62], [0.01, shin * 0.5]], 0.012, 0.004, { p: [0, -shin * 0.8, -rS * 0.6], r: [0, HP, Math.PI], m: S, v: Var.B });
  s.box([0.008, shin * 0.5, 0.012], { p: [rS * 1.3, -shin * 0.45, rS * 0.9], m: E }, 0.1);
  s.sphere(0.05, { p: [0, -shin, 0], m: D, radial: 8, rings: 4 });
  const f = new Geo();
  // blade foot: long, low, pointed toe
  f.loft([
    { y: -footH + 0.012, w: footW * 0.8, d: footLen * 0.95, r: 0.025, cz: footLen * 0.22 },
    { y: -footH * 0.45, w: footW * 1.0, d: footLen * 0.82, r: 0.03, cz: footLen * 0.17 },
    { y: footH * 0.1, w: footW * 0.7, d: footLen * 0.45, r: 0.03, cz: footLen * 0.02 },
  ], { m: P, k: 2 });
  f.cbox([footW * 0.7, 0.03, footLen * 0.8], 0.01, { p: [0, -footH + 0.015, footLen * 0.2], m: S, v: Var.B });
  f.box([footW * 0.6, 0.01, 0.012], { p: [0, -footH * 0.35, footLen * 0.64], m: E }, 0.1);
  f.plate([[0, 0], [-0.16, 0.0], [-0.02, 0.07]], 0.014, 0.004, { p: [0, -footH + 0.02, -footLen * 0.15], r: [0, -HP, 0], m: S, v: Var.B });
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62] },
  };
}
