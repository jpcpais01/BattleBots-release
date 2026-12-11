/**
 * KODIAK Heavy Industries: slab armor, thick chamfers, exposed hydraulics, hazard stripes, rivets.
 * Silhouette: wide boxy trapezoid torso, huge shoulders, short heavy limbs, big square fists.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand, hingeX } from './common';
import { Mat, Var } from '../kit';
import { Geo } from '../kit';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  // neck column
  g.cyl(0.075, 0.085, neck + 0.1, 10, 0, { p: [0, -neck / 2 + 0.01, 0], m: D });
  g.cyl(0.1, 0.1, 0.035, 12, 0, { p: [0, -neck * 0.2, 0], m: M });
  // jaw block (gunmetal) and upper helmet slab (yellow)
  g.cbox([w * 0.94, h * 0.4, d * 0.98], 0.03, { p: [0, h * 0.2, 0], m: S, taperBot: [0.86, 0.9] });
  g.cbox([w, h * 0.6, d * 0.94], 0.045, { p: [0, h * 0.7, -d * 0.01], m: P, taper: [0.9, 0.94] });
  // brow ridge with hazard stripes
  g.cbox([w * 1.04, h * 0.1, d * 0.98], 0.02, { p: [0, h * 0.64, d * 0.035], m: P, v: Var.A });
  // visor slit (dark recess, glass, amber emitter)
  g.cbox([w * 0.8, h * 0.13, 0.05], 0.012, { p: [0, h * 0.5, d * 0.46], m: D });
  g.cbox([w * 0.74, h * 0.085, 0.03], 0.01, { p: [0, h * 0.5, d * 0.485], m: GL });
  g.box([w * 0.68, h * 0.03, 0.02], { p: [0, h * 0.5, d * 0.478], m: E }, 0.1);
  // mouth grille
  g.grille(w * 0.42, h * 0.17, 3, 0.03, { p: [0, h * 0.2, d * 0.5], slatMat: M });
  g.both((gg, s) => {
    // ear hydraulic pods
    gg.cyl(0.062, 0.062, 0.085, 10, 0.006, { p: [s * (w * 0.5 + 0.015), h * 0.38, 0], r: [0, 0, Math.PI / 2], m: D });
    gg.cyl(0.04, 0.04, 0.02, 10, 0, { p: [s * (w * 0.5 + 0.06), h * 0.38, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    gg.rivets([s * w * 0.46, h * 0.88, d * 0.3], [s * w * 0.46, h * 0.88, -d * 0.2], [0, 1, 0], 3, 0.009);
    gg.cbox([0.03, h * 0.35, d * 0.3], 0.008, { p: [s * (w * 0.48), h * 0.62, -d * 0.1], m: S });
  });
  // antenna stub + emissive tip, top plate
  g.cyl(0.012, 0.016, 0.1, 6, 0, { p: [w * 0.25, h + 0.04, -d * 0.1], m: M });
  g.sphere(0.014, { p: [w * 0.25, h + 0.095, -d * 0.1], m: E, radial: 6, rings: 4 });
  g.cbox([w * 0.5, 0.025, d * 0.5], 0.008, { p: [0, h * 1.0, 0], m: S });
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.5, d * 0.5], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  // dark waist skirt + lip that receives the spine ball
  g.cbox([w * 0.52, h * 0.24, d * 0.58], 0.03, { p: [0, h * 0.11, 0], m: D });
  g.cyl(0.17, 0.2, 0.05, 14, 0, { p: [0, 0.015, 0], m: M });
  // main trapezoid slab, wide at the shoulders
  g.cbox([w * 0.96, h * 0.62, d * 0.7], 0.06, { p: [0, h * 0.56, 0], m: S, taperBot: [0.68, 0.84] });
  // front breastplate + hazard band
  g.cbox([w * 0.76, h * 0.46, 0.1], 0.035, { p: [0, h * 0.56, d * 0.39], m: P, taperBot: [0.8, 1] });
  g.cbox([w * 0.17, h * 0.44, 0.11], 0.018, { p: [0, h * 0.56, d * 0.4], m: P, v: Var.A });
  // upper chest yoke
  g.cbox([w * 1.02, h * 0.2, d * 0.82], 0.045, { p: [0, h * 0.86, 0], m: P });
  g.cbox([w * 0.5, h * 0.1, d * 0.6], 0.03, { p: [0, h * 0.98, -d * 0.02], m: S });
  // reactor port
  g.torus(0.1, 0.018, { p: [0, h * 0.54, d * 0.45], r: [Math.PI / 2, 0, 0], radial: 16, tube: 6, m: M });
  g.cyl(0.092, 0.092, 0.03, 16, 0, { p: [0, h * 0.54, d * 0.435], r: [Math.PI / 2, 0, 0], m: D });
  g.cyl(0.074, 0.074, 0.02, 16, 0, { p: [0, h * 0.54, d * 0.448], r: [Math.PI / 2, 0, 0], m: E });
  g.cyl(0.082, 0.082, 0.012, 16, 0, { p: [0, h * 0.54, d * 0.458], r: [Math.PI / 2, 0, 0], m: GL });
  g.rivets([-w * 0.32, h * 0.78, d * 0.45], [w * 0.32, h * 0.78, d * 0.45], [0, 0, 1], 7, 0.011);
  g.rivets([-w * 0.26, h * 0.32, d * 0.45], [w * 0.26, h * 0.32, d * 0.45], [0, 0, 1], 5, 0.011);
  g.both((gg, s) => {
    // side hydraulics
    gg.piston([s * w * 0.4, h * 0.12, d * 0.2], [s * w * 0.47, h * 0.7, d * 0.16], 0.03, 0.016);
    gg.piston([s * w * 0.4, h * 0.12, -d * 0.2], [s * w * 0.47, h * 0.7, -d * 0.16], 0.03, 0.016);
    // shoulder mount: connecting block + socket housing
    gg.cbox([shoulderX - w * 0.3, 0.2, d * 0.62], 0.035, { p: [s * (w * 0.3 + (shoulderX - w * 0.3) * 0.5), shoulderY, 0], m: S });
    hingeX(gg, [s * (shoulderX - 0.07), shoulderY, 0], 0.15, 0.14, D);
    gg.cyl(0.11, 0.11, 0.03, 12, 0, { p: [s * (shoulderX + 0.04), shoulderY, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    gg.cbox([0.26, 0.05, d * 0.7], 0.02, { p: [s * (shoulderX - 0.12), shoulderY + 0.15, 0], m: P });
    // exhaust stacks
    gg.cyl(0.04, 0.045, 0.2, 8, 0, { p: [s * w * 0.2, h * 0.96, -d * 0.36], m: D });
    gg.cyl(0.032, 0.032, 0.02, 8, 0, { p: [s * w * 0.2, h * 1.07, -d * 0.36], m: E });
  });
  // back plate + vent
  g.cbox([w * 0.82, h * 0.5, 0.06], 0.025, { p: [0, h * 0.54, -d * 0.35], m: S });
  g.grille(w * 0.3, h * 0.2, 4, 0.03, { p: [0, h * 0.42, -d * 0.385], r: [0, Math.PI, 0], slatMat: M });
  // neck socket
  g.cyl(0.12, 0.14, 0.09, 12, 0, { p: [0, neckY - 0.01, 0], m: D });
  g.cyl(0.125, 0.125, 0.02, 12, 0, { p: [0, neckY + 0.03, 0], m: M });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.54, d * 0.46], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  g.cbox([pw, ph, pd], 0.045, { p: [0, 0, 0], m: S, taperBot: [0.82, 0.9] });
  g.cbox([pw * 0.76, ph * 0.5, 0.07], 0.02, { p: [0, ph * 0.12, pd * 0.5], m: P, v: Var.A });
  g.cbox([pw * 1.02, 0.045, pd * 1.02], 0.016, { p: [0, ph * 0.5, 0], m: P });
  g.cbox([pw * 0.36, ph * 0.5, 0.06], 0.02, { p: [0, -ph * 0.4, pd * 0.48], m: P, taperBot: [0.7, 1] });
  // waist column with bellows rings
  g.cyl(0.13, 0.14, h + 0.02, 12, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D });
  for (let k = 0; k < 4; k++) g.cyl(0.152, 0.152, 0.02, 14, 0, { p: [0, ph * 0.5 + 0.04 + k * (h - 0.08) / 3.2, 0], m: k % 2 ? M : D, v: Var.A });
  g.sphere(0.145, { p: [0, h, 0], m: D, radial: 14, rings: 7 });
  g.cyl(0.19, 0.19, 0.03, 14, 0, { p: [0, h - 0.07, 0], m: M });
  g.both((gg, s) => {
    gg.cbox([hipX * 0.9, 0.2, pd * 0.7], 0.035, { p: [s * hipX * 0.62, -ph * 0.25, 0], m: S });
    hingeX(gg, [s * hipX, -hipDrop, 0], 0.15, 0.15, D);
    gg.cyl(0.11, 0.11, 0.03, 12, 0, { p: [s * (hipX + 0.08), -hipDrop, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    gg.piston([s * pw * 0.42, -ph * 0.2, pd * 0.28], [s * pw * 0.44, ph * 0.5 + 0.15, pd * 0.2], 0.026, 0.014);
    gg.rivets([s * pw * 0.36, ph * 0.5 + 0.03, pd * 0.4], [s * pw * 0.36, ph * 0.5 + 0.03, -pd * 0.3], [0, 1, 0], 3, 0.009);
  });
  g.cbox([pw * 0.5, ph * 0.9, 0.12], 0.025, { p: [0, 0, -pd * 0.53], m: D });
  g.grille(pw * 0.3, ph * 0.5, 3, 0.03, { p: [0, 0, -pd * 0.6], r: [0, Math.PI, 0], slatMat: M });
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.115, { p: [0, 0, 0], m: D, radial: 12, rings: 6 });
  // pauldron: big yellow slab capping the shoulder
  u.cbox([0.3, 0.2, 0.36], 0.04, { p: [0.09, 0.07, 0], m: P, taperBot: [0.82, 0.9] });
  u.cbox([0.31, 0.045, 0.37], 0.016, { p: [0.09, 0.14, 0], m: P, v: Var.A });
  u.cbox([0.06, 0.2, 0.3], 0.02, { p: [0.255, 0.04, 0], m: S });
  u.rivets([0.04, 0.17, 0.15], [0.2, 0.17, 0.15], [0, 1, 0], 3, 0.01);
  u.rivets([0.04, 0.17, -0.15], [0.2, 0.17, -0.15], [0, 1, 0], 3, 0.01);
  // upper arm barrel + armor shells
  u.cyl(rU * 1.05, rU * 0.95, upper * 0.78, 12, 0.02, { p: [0, -upper * 0.5, 0], m: S });
  u.cbox([0.07, upper * 0.6, rU * 1.8], 0.022, { p: [rU * 1.0, -upper * 0.46, 0], m: P });
  u.cbox([0.05, upper * 0.5, rU * 1.5], 0.018, { p: [-rU * 0.95, -upper * 0.46, 0], m: S });
  u.piston([0.0, -0.06, rU * 1.0], [0.0, -upper + 0.06, rU * 1.05], 0.03, 0.016);
  hingeX(u, [0, -upper, 0], 0.115, 0.2, D);
  u.cbox([rU * 2.1, 0.07, rU * 2.1], 0.02, { p: [0, -upper + 0.1, 0], m: M });
  const f = new Geo();
  hingeX(f, [0, 0, 0], 0.1, 0.18, D);
  f.cyl(rF * 0.85, rF * 1.0, 0.1, 10, 0, { p: [0, -0.08, 0], m: D });
  // big gauntlet-style forearm block
  f.cbox([rF * 2.0, fore * 0.7, rF * 2.15], 0.035, { p: [0, -fore * 0.52, 0], m: S, taperBot: [1.22, 1.15] });
  f.cbox([rF * 0.6, fore * 0.6, rF * 2.3], 0.03, { p: [rF * 1.15, -fore * 0.52, 0], m: P, taperBot: [1.1, 1.1] });
  f.cbox([rF * 1.5, fore * 0.55, 0.06], 0.025, { p: [0, -fore * 0.5, rF * 1.2], m: P, taperBot: [1.15, 1] });
  f.cbox([rF * 1.5, fore * 0.1, 0.075], 0.02, { p: [0, -fore * 0.77, rF * 1.2], m: P, v: Var.A });
  f.piston([-rF * 0.7, -0.12, -rF * 1.05], [-rF * 0.7, -fore + 0.12, -rF * 1.12], 0.026, 0.014);
  f.rivets([rF * 0.5, -fore * 0.28, rF * 1.25], [-rF * 0.5, -fore * 0.28, rF * 1.25], [0, 0, 1], 3, 0.009);
  f.cyl(rF * 1.0, rF * 1.05, 0.08, 12, 0.01, { p: [0, -fore + 0.04, 0], m: S });
  f.cyl(rF * 1.06, rF * 1.06, 0.03, 12, 0, { p: [0, -fore + 0.06, 0], m: P, v: Var.A });
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const kodiakHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.52, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
    g.cbox([d.palmT * 1.0, d.palmLen * 0.82, d.palmW * 1.02], 0.03, { p: [0, -d.palmLen * 0.5, 0], m: S, taperBot: [1.05, 1.05] });
    g.cbox([0.05, d.palmLen * 0.74, d.palmW * 1.1], 0.02, { p: [d.palmT * 0.58, -d.palmLen * 0.5, 0], m: P });
    g.cbox([0.052, d.palmLen * 0.18, d.palmW * 1.12], 0.012, { p: [d.palmT * 0.6, -d.palmLen * 0.22, 0], m: P, v: Var.A });
    g.cbox([d.palmT * 1.15, 0.055, d.palmW * 1.12], 0.02, { p: [0, -d.palmLen, 0], m: M });
    // piston device riding on the back of the hand
    g.cyl(0.036, 0.036, d.palmLen * 0.7, 8, 0, { p: [d.palmT * 0.86, -d.palmLen * 0.44, 0], m: D });
    g.cyl(0.02, 0.02, d.palmLen * 0.4, 8, 0, { p: [d.palmT * 0.86, -d.palmLen * 0.95, 0], m: M });
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    g.cbox([t, len, w * 0.94], Math.min(0.016, t * 0.3), { p: [0, -len / 2, 0], m: seg === 0 ? S : P, b: bone });
    if (seg === 1) g.cbox([t * 0.4, len * 0.9, w * 0.8], 0.008, { p: [t * 0.6, -len / 2, 0], m: M, b: bone });
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, kodiakHand);
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.145, { p: [0, 0, 0], m: D, radial: 12, rings: 6 });
  t.cbox([rT * 2.15, thigh * 0.78, rT * 2.1], 0.04, { p: [0, -thigh * 0.45, 0], m: S, taperBot: [0.78, 0.84] });
  t.cbox([rT * 0.5, thigh * 0.68, rT * 2.0], 0.03, { p: [rT * 1.05, -thigh * 0.43, 0], m: P, taperBot: [0.8, 0.9] });
  t.cbox([rT * 1.6, thigh * 0.55, 0.07], 0.03, { p: [0, -thigh * 0.4, rT * 1.05], m: P, taperBot: [0.8, 1] });
  t.cbox([rT * 1.7, 0.05, 0.075], 0.015, { p: [0, -thigh * 0.18, rT * 1.06], m: P, v: Var.A });
  t.piston([-rT * 0.7, -0.1, rT * 1.0], [-rT * 0.7, -thigh + 0.1, rT * 0.95], 0.03, 0.016);
  t.rivets([-rT * 0.6, -thigh * 0.62, rT * 1.1], [rT * 0.6, -thigh * 0.62, rT * 1.1], [0, 0, 1], 3, 0.009);
  t.cbox([rT * 1.9, 0.14, 0.13], 0.04, { p: [0, -thigh + 0.02, rT * 0.95], m: P });
  hingeX(t, [0, -thigh, 0], 0.12, 0.28, D);
  const s = new Geo();
  hingeX(s, [0, 0, 0], 0.105, 0.22, D);
  s.cbox([rS * 2.0, shin * 0.72, rS * 2.2], 0.035, { p: [0, -shin * 0.48, -0.01], m: S, taperBot: [0.82, 0.9] });
  s.cbox([rS * 1.55, shin * 0.65, 0.07], 0.03, { p: [0, -shin * 0.46, rS * 1.12], m: P, taperBot: [0.85, 1] });
  s.cbox([rS * 1.6, 0.05, 0.08], 0.015, { p: [0, -shin * 0.2, rS * 1.13], m: P, v: Var.A });
  s.cbox([0.06, shin * 0.55, rS * 1.9], 0.02, { p: [rS * 1.05, -shin * 0.46, 0], m: P });
  s.piston([0, -0.1, -rS * 1.15], [0, -shin + 0.12, -rS * 1.2], 0.03, 0.016);
  s.cbox([rS * 2.3, 0.1, rS * 2.2], 0.03, { p: [0, -shin + 0.05, 0], m: D });
  hingeX(s, [0, -shin, 0], 0.09, 0.2, D);
  const f = new Geo();
  f.sphere(0.09, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
  f.cbox([footW, footH + 0.03, footLen * 0.82], 0.035, { p: [0, -footH * 0.5 + 0.02, footLen * 0.18], m: S, taper: [0.92, 0.9] });
  f.cbox([footW * 0.9, 0.06, footLen * 0.36], 0.025, { p: [0, -footH * 0.35, footLen * 0.58], m: P, v: Var.A });
  f.cbox([footW * 1.02, 0.045, footLen * 1.0], 0.02, { p: [0, -footH + 0.0225, footLen * 0.2], m: D });
  f.cbox([footW * 0.78, footH * 0.7, 0.09], 0.025, { p: [0, -footH * 0.3, -footLen * 0.22], m: P });
  f.cbox([footW * 0.6, 0.05, footLen * 0.5], 0.02, { p: [0, 0.03, footLen * 0.12], m: P });
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62] },
  };
}
