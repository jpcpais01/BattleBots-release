/**
 * TALON Combat Systems: angular, blade-like plates, forward-raked, mean visor.
 * Silhouette: raked V torso, sweeping blade pauldrons, bladed elbows, claw fists, spiked heels.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var, type V2 } from '../kit';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;
const HP = Math.PI / 2;

/** sawblade outline */
function gear(r1: number, r2: number, teeth: number): V2[] {
  const pts: V2[] = [];
  for (let k = 0; k < teeth; k++) {
    const a = (k / teeth) * Math.PI * 2;
    const b = ((k + 0.5) / teeth) * Math.PI * 2;
    const c = ((k + 0.85) / teeth) * Math.PI * 2;
    pts.push([Math.cos(a) * r1, Math.sin(a) * r1], [Math.cos(b) * r2, Math.sin(b) * r2], [Math.cos(c) * r1, Math.sin(c) * r1]);
  }
  return pts;
}

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.cyl(0.05, 0.06, neck + 0.08, 6, 0, { p: [0, -neck / 2 + 0.01, 0], m: D, facet: true });
  // raked skull prism (side profile extruded across the width)
  g.plate([[-d * 0.42, 0.02], [-d * 0.47, h * 0.72], [-d * 0.12, h * 0.98], [d * 0.34, h * 0.9], [d * 0.56, h * 0.62], [d * 0.5, h * 0.38], [d * 0.62, h * 0.08], [d * 0.08, 0.0]], w * 0.78, 0.02, { r: [0, -HP, 0], m: P, crease: 30 });
  // dark visor recess + angled red slit
  g.plate([[-w * 0.4, -0.02], [w * 0.4, 0.02], [w * 0.34, h * 0.1], [-w * 0.34, h * 0.07]], 0.04, 0.006, { p: [0, h * 0.5, d * 0.5], r: [-0.45, 0, 0], m: D });
  g.plate([[-w * 0.36, -0.012], [w * 0.36, 0.012], [w * 0.3, h * 0.04], [-w * 0.3, h * 0.025]], 0.02, 0.003, { p: [0, h * 0.54, d * 0.545], r: [-0.45, 0, 0], m: E });
  g.plate([[-w * 0.3, -0.01], [w * 0.3, -0.01], [0, h * 0.06]], 0.03, 0.005, { p: [0, h * 0.31, d * 0.545], r: [-0.2, 0, 0], m: GL });
  // mandible spikes
  g.both((gg, s) => {
    gg.plate([[0, 0], [0.08, -0.02], [0.02, -0.1]], 0.018, 0.004, { p: [s * w * 0.18, h * 0.2, d * 0.58], r: [0, 0, 0], m: M, v: Var.A });
    // flared cheek / wing blades
    gg.plate([[0, 0], [0.16, 0.0], [0.24, 0.12], [0.1, 0.16], [0.0, 0.08]], 0.014, 0.004, { p: [s * (w * 0.4), h * 0.48, -d * 0.1], r: [0, HP * 0.85, s * 0.5], m: S });
    gg.plate([[0, 0], [0.12, 0.02], [0.2, 0.1], [0.04, 0.08]], 0.012, 0.003, { p: [s * (w * 0.4), h * 0.62, -d * 0.12], r: [0, HP * 0.85, s * 0.6], m: M, v: Var.A });
    // horn blades
    gg.plate([[0, 0], [0.03, 0.0], [0.0, 0.22]], 0.012, 0.003, { p: [s * w * 0.26, h * 0.88, -d * 0.18], r: [-0.7, 0, s * 0.2], m: S });
  });
  // dorsal crest
  g.plate([[0, 0], [0.24, 0.0], [0.3, 0.07], [0.05, 0.08]], 0.014, 0.004, { p: [0, h * 0.95, -d * 0.12], r: [0, HP, 0], m: M, v: Var.A });
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.54, d * 0.55], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  g.cbox([w * 0.6, h * 0.22, d * 0.6], 0.03, { p: [0, h * 0.11, 0], m: D });
  g.cyl(0.14, 0.17, 0.05, 6, 0, { p: [0, 0.015, 0], m: M, facet: true });
  // raked V torso
  g.cbox([w * 0.9, h * 0.68, d * 0.78], 0.07, { p: [0, h * 0.58, 0], m: S, taperBot: [0.6, 0.72], shear: [0, d * 0.1] });
  // diamond chest plate
  g.plate([[-w * 0.2, -h * 0.28], [w * 0.2, -h * 0.28], [w * 0.31, h * 0.06], [0, h * 0.3], [-w * 0.31, h * 0.06]], 0.07, 0.014, { p: [0, h * 0.6, d * 0.44], r: [-0.2, 0, 0], m: P, crease: 30 });
  g.plate([[-w * 0.07, -h * 0.2], [w * 0.07, -h * 0.2], [w * 0.1, h * 0.04], [0, h * 0.15], [-w * 0.1, h * 0.04]], 0.04, 0.008, { p: [0, h * 0.6, d * 0.5], r: [-0.2, 0, 0], m: S });
  g.box([0.012, h * 0.34, 0.02], { p: [0, h * 0.59, d * 0.525], r: [-0.2, 0, 0], m: E }, 0.1);
  g.both((gg, s) => {
    // pec blades + steel trim
    gg.plate([[0, 0], [w * 0.3, 0], [w * 0.36, h * 0.16], [w * 0.04, h * 0.2]], 0.045, 0.01, { p: [s * w * 0.02, h * 0.58, d * 0.34], r: [-0.14, 0, 0], m: P, crease: 30, ...(s < 0 ? { s: [-1, 1, 1] as [number, number, number] } : {}) });
    gg.cbox([0.03, h * 0.5, d * 0.6], 0.01, { p: [s * w * 0.47, h * 0.58, 0], m: M, v: Var.A });
    // shoulder mount + clavicle blade
    gg.cbox([shoulderX - w * 0.3, 0.17, d * 0.52], 0.03, { p: [s * (w * 0.3 + (shoulderX - w * 0.3) * 0.5), shoulderY, 0], m: S });
    gg.cyl(0.13, 0.13, 0.12, 8, 0.008, { p: [s * (shoulderX - 0.06), shoulderY, 0], r: [0, 0, HP], m: D, facet: true });
    gg.plate([[0, 0], [0.3, 0.02], [0.36, 0.1], [0.12, 0.13]], 0.014, 0.004, { p: [s * (w * 0.32), h * 0.97, -d * 0.1], r: [0, HP, s * 0.35], m: M, v: Var.A });
    // flank blades
    gg.plate([[0, 0], [0.28, 0.04], [0.34, 0.2], [0.1, 0.22]], 0.014, 0.004, { p: [s * w * 0.3, h * 0.2, -d * 0.3], r: [0, HP, 0], m: P });
  });
  // dorsal spine blades
  for (let k = 0; k < 4; k++) g.cyl(0.0, 0.03 - k * 0.003, 0.14 - k * 0.012, 5, 0, { p: [0, h * (0.38 + k * 0.14), -d * 0.46], r: [-0.8, 0, 0], m: M, v: Var.A, facet: true });
  g.cyl(0.1, 0.13, 0.09, 6, 0, { p: [0, neckY - 0.01, 0], m: D, facet: true });
  g.cyl(0.115, 0.115, 0.02, 6, 0, { p: [0, neckY + 0.03, 0], m: M, facet: true });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.6, d * 0.52], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  g.cbox([pw, ph, pd], 0.045, { p: [0, 0, 0], m: S, taperBot: [0.8, 0.85] });
  g.plate([[-pw * 0.46, 0], [pw * 0.46, 0], [pw * 0.2, -ph * 1.05], [-pw * 0.2, -ph * 1.05]], 0.04, 0.01, { p: [0, ph * 0.28, pd * 0.5], r: [0.12, 0, 0], m: P, crease: 30 });
  g.box([0.012, ph * 0.7, 0.01], { p: [0, ph * -0.05, pd * 0.54], r: [0.12, 0, 0], m: E }, 0.1);
  g.cyl(0.1, 0.11, h + 0.03, 6, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D, facet: true });
  for (let k = 0; k < 3; k++) g.cyl(0.12, 0.12, 0.02, 6, 0, { p: [0, ph * 0.5 + 0.04 + k * (h - 0.08) / 2.3, 0], m: M, v: Var.A, facet: true });
  g.sphere(0.12, { p: [0, h, 0], m: D, radial: 10, rings: 5 });
  g.both((gg, s) => {
    gg.cyl(0.1, 0.1, 0.12, 8, 0.008, { p: [s * hipX, -hipDrop, 0], r: [0, 0, HP], m: D, facet: true });
    gg.cbox([hipX * 0.8, 0.14, pd * 0.7], 0.03, { p: [s * hipX * 0.6, -ph * 0.2, 0], m: S });
    gg.plate([[0, 0], [0.18, -0.04], [0.04, -0.2]], 0.016, 0.004, { p: [s * (pw * 0.5), ph * 0.15, pd * 0.1], m: M, v: Var.A, r: [0, HP, 0] });
    gg.plate([[0, 0], [0.14, 0.02], [0.2, 0.1], [0.05, 0.12]], 0.012, 0.003, { p: [s * pw * 0.5, ph * 0.3, -pd * 0.3], r: [0, HP, 0], m: P });
  });
  g.cbox([pw * 0.5, ph * 0.8, 0.1], 0.025, { p: [0, 0, -pd * 0.52], m: D });
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.1, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
  // sweeping blade pauldron
  u.plate([[0, 0], [0.34, 0.03], [0.42, -0.07], [0.22, -0.2], [-0.02, -0.12]], 0.02, 0.006, { p: [0.0, 0.13, 0.0], r: [HP * 0.96, 0.0, -0.15], m: P, crease: 30 });
  u.plate([[0, 0], [0.3, 0.02], [0.36, -0.04], [0.2, -0.13], [0.0, -0.08]], 0.014, 0.004, { p: [0.0, 0.17, 0.0], r: [HP * 0.96, 0.0, -0.15], m: M, v: Var.A });
  u.plate([[0, 0], [0.18, -0.03], [0.34, -0.17]], 0.014, 0.004, { p: [0.0, 0.1, -0.04], r: [HP * 0.96, 0.0, -0.15], m: S });
  // faceted upper arm
  u.cbox([rU * 1.9, upper * 0.76, rU * 1.9], 0.03, { p: [0, -upper * 0.5, 0], m: S, taperBot: [0.8, 0.85] });
  u.cbox([0.04, upper * 0.55, rU * 1.6], 0.012, { p: [rU * 1.05, -upper * 0.45, 0], m: P });
  u.box([0.012, upper * 0.4, 0.012], { p: [rU * 1.15, -upper * 0.45, rU * 0.5], m: E }, 0.1);
  u.cyl(0.075, 0.075, 0.12, 8, 0.006, { p: [0, -upper, 0], r: [0, 0, HP], m: D, facet: true });
  const f = new Geo();
  f.cyl(0.07, 0.07, 0.11, 8, 0.006, { p: [0, 0, 0], r: [0, 0, HP], m: D, facet: true });
  f.cbox([rF * 1.7, fore * 0.7, rF * 1.9], 0.03, { p: [0, -fore * 0.52, 0], m: S, taperBot: [1.25, 1.2] });
  f.cbox([0.04, fore * 0.62, rF * 2.1], 0.012, { p: [rF * 1.1, -fore * 0.52, 0], m: P, taperBot: [1.1, 1.15] });
  f.cbox([rF * 1.3, fore * 0.5, 0.04], 0.012, { p: [0, -fore * 0.5, rF * 1.1], m: M, v: Var.A, taperBot: [1.2, 1] });
  // elbow blade
  f.plate([[0, 0], [0.15, -0.015], [0.03, 0.09]], 0.02, 0.005, { p: [0, 0.03, -rF * 0.85], r: [0, HP, 0], m: P });
  f.plate([[0, 0], [0.12, 0.0], [0.0, 0.06]], 0.014, 0.003, { p: [0, 0.03, -rF * 0.85], r: [0, HP, 0], m: M, v: Var.A });
  f.cyl(rF * 1.0, rF * 1.05, 0.07, 6, 0, { p: [0, -fore + 0.035, 0], m: D, facet: true });
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const talonHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.5, { p: [0, 0, 0], m: D, radial: 8, rings: 4 });
    g.cbox([d.palmT, d.palmLen * 0.82, d.palmW * 1.0], 0.025, { p: [0, -d.palmLen * 0.5, 0], m: S, taperBot: [1.05, 1.1] });
    g.cbox([0.035, d.palmLen * 0.74, d.palmW * 1.05], 0.014, { p: [d.palmT * 0.55, -d.palmLen * 0.5, 0], m: P });
    g.cbox([d.palmT * 1.1, 0.045, d.palmW * 1.1], 0.015, { p: [0, -d.palmLen, 0], m: M, v: Var.A });
    // buzzsaw wheel across the knuckles, axis along Z
    g.plate(gear(d.palmW * 0.62, d.palmW * 0.8, 14), 0.016, 0.004, { p: [d.palmT * 0.62, -d.palmLen * 0.82, 0], m: M, v: Var.A });
    g.cyl(d.palmW * 0.18, d.palmW * 0.18, 0.03, 8, 0, { p: [d.palmT * 0.62, -d.palmLen * 0.82, 0], r: [HP, 0, 0], m: E });
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    if (seg === 0) g.cbox([t, len, w * 0.9], 0.012, { p: [0, -len / 2, 0], m: S, b: bone, taperBot: [0.9, 0.95] });
    else {
      g.cbox([t * 0.9, len * 0.7, w * 0.86], 0.01, { p: [0, -len * 0.35, 0], m: P, b: bone });
      // claw tip
      g.plate([[-w * 0.4, 0], [w * 0.4, 0], [0, -len * 0.55]], t * 0.5, 0.004, { p: [0, -len * 0.62, 0], r: [0, HP, 0], m: M, v: Var.A, b: bone });
    }
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, talonHand);
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.cyl(0.1, 0.1, 0.13, 8, 0.008, { p: [0, 0, 0], r: [0, 0, HP], m: D, facet: true });
  t.cbox([rT * 2.0, thigh * 0.8, rT * 2.1], 0.04, { p: [0, -thigh * 0.45, 0], m: S, taperBot: [0.72, 0.8] });
  t.plate([[-rT * 0.95, 0], [rT * 0.95, 0], [rT * 0.7, -thigh * 0.62], [-rT * 0.7, -thigh * 0.62]], 0.04, 0.01, { p: [0, -thigh * 0.1, rT * 1.05], r: [0.08, 0, 0], m: P, crease: 30 });
  t.box([0.01, thigh * 0.4, 0.012], { p: [0, -thigh * 0.32, rT * 1.18], r: [0.08, 0, 0], m: E }, 0.1);
  t.cbox([0.03, thigh * 0.5, rT * 1.6], 0.01, { p: [rT * 1.0, -thigh * 0.42, 0], m: M, v: Var.A });
  t.cyl(0.08, 0.08, 0.15, 8, 0.006, { p: [0, -thigh, 0], r: [0, 0, HP], m: D, facet: true });
  const s = new Geo();
  s.cyl(0.075, 0.075, 0.13, 8, 0.006, { p: [0, 0, 0], r: [0, 0, HP], m: D, facet: true });
  // forward knee blade
  s.plate([[0, 0], [0.13, -0.03], [0, -0.12]], 0.026, 0.006, { p: [0, 0.03, rS * 0.9], r: [0, HP, 0], m: M, v: Var.A });
  s.cbox([rS * 1.9, shin * 0.74, rS * 2.0], 0.03, { p: [0, -shin * 0.48, 0], m: S, taperBot: [0.75, 0.8] });
  s.plate([[-rS * 0.8, 0], [rS * 0.8, 0], [rS * 0.5, -shin * 0.6], [-rS * 0.5, -shin * 0.6]], 0.035, 0.008, { p: [0, -shin * 0.12, rS * 1.0], r: [0.06, 0, 0], m: P, crease: 30 });
  s.cbox([0.03, shin * 0.5, rS * 1.5], 0.01, { p: [rS * 0.95, -shin * 0.42, 0], m: M, v: Var.A });
  s.cyl(0.07, 0.07, 0.12, 8, 0.006, { p: [0, -shin, 0], r: [0, 0, HP], m: D, facet: true });
  const f = new Geo();
  f.sphere(0.07, { p: [0, 0, 0], m: D, radial: 8, rings: 4 });
  f.plate([[-footLen * 0.22, -footH], [footLen * 0.62, -footH], [footLen * 0.55, -footH * 0.35], [footLen * 0.1, footH * 0.1], [-footLen * 0.2, footH * 0.05]], footW * 0.9, 0.012, { r: [0, -HP, 0], m: S });
  f.plate([[footLen * 0.2, -footH + 0.01], [footLen * 0.64, -footH + 0.01], [footLen * 0.6, -footH * 0.4], [footLen * 0.25, -footH * 0.05]], footW * 0.7, 0.01, { r: [0, -HP, 0], m: P, p: [0, 0.012, 0] });
  // claw toes
  for (const z of [-footW * 0.3, 0, footW * 0.3]) f.cbox([0.025, 0.035, 0.1], 0.006, { p: [z, -footH + 0.02, footLen * 0.66], m: M, v: Var.A, taper: [0.6, 1] });
  // heel spike
  f.plate([[0, 0], [-0.13, 0.0], [0, 0.07]], 0.02, 0.005, { p: [0, -footH + 0.02, -footLen * 0.22], r: [0, -HP, 0], m: M, v: Var.A });
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62] },
  };
}
