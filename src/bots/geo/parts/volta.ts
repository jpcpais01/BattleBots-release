/**
 * VOLTA Electrodynamics: rounded capsules, glowing induction coils, transparent energy cells.
 * Silhouette: soft capsule limbs ringed with violet coils, round reactor drum torso with visible glass cells,
 * halo ring floating behind a visor orb, tall arc-stilt legs.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var } from '../kit';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;
const HP = Math.PI / 2;

/** coil winding: a stack of thin emissive tori around a Y axis limb */
function coil(g: Geo, y0: number, y1: number, R: number, n: number, r = 0.0105, p: [number, number, number] = [0, 0, 0]): void {
  for (let k = 0; k < n; k++) {
    const y = y0 + ((y1 - y0) * k) / Math.max(1, n - 1);
    g.torus(R, r, { p: [p[0], p[1] + y, p[2]], r: [HP, 0, 0], m: E, radial: 16, tube: 5 });
  }
}

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.capsule(0.04, neck + 0.02, { p: [0, -neck / 2 + 0.02, 0], m: D, v: Var.A, radial: 10, rings: 3 });
  g.torus(0.05, 0.012, { p: [0, -neck * 0.2, 0], r: [HP, 0, 0], m: E, radial: 14, tube: 5 });
  // rounded dome skull
  g.loft([
    { y: 0.0, w: w * 0.62, d: d * 0.62, r: 0.04 },
    { y: h * 0.18, w: w * 0.92, d: d * 0.94, r: 0.07 },
    { y: h * 0.52, w: w, d: d, r: 0.12 },
    { y: h * 0.82, w: w * 0.82, d: d * 0.82, r: 0.1 },
    { y: h * 0.97, w: w * 0.42, d: d * 0.42, r: 0.06, e: 0.2 },
  ], { m: P, k: 3 });
  // visor recess + glowing sensor orb
  g.cyl(w * 0.36, w * 0.4, 0.05, 20, 0.004, { p: [0, h * 0.5, d * 0.47], r: [HP * 0.97, 0, 0], m: D, v: Var.A, e: -0.5 });
  g.sphere(w * 0.25, { p: [0, h * 0.5, d * 0.44], m: GL, v: Var.A, radial: 18, rings: 9 });
  g.sphere(w * 0.12, { p: [0, h * 0.5, d * 0.47], m: E, v: Var.A, radial: 12, rings: 6 });
  // lower jaw vents
  g.cbox([w * 0.5, h * 0.12, 0.03], 0.008, { p: [0, h * 0.13, d * 0.47], m: S });
  g.box([w * 0.34, 0.008, 0.012], { p: [0, h * 0.13, d * 0.495], m: E }, 0.1);
  // floating halo ring behind the head (support spokes + emissive inner band)
  const HR = w * 0.62;
  g.torus(HR, 0.014, { p: [0, h * 0.58, -d * 0.2], r: [HP * 0.92, 0, 0], m: M, v: Var.A, radial: 28, tube: 6 });
  g.torus(HR - 0.014, 0.008, { p: [0, h * 0.58, -d * 0.2], r: [HP * 0.92, 0, 0], m: E, radial: 28, tube: 5 });
  g.both((gg, s) => {
    gg.capsule(0.015, 0.1, { p: [s * w * 0.46, h * 0.56, -d * 0.1], r: [0, 0, HP * 0.2 * s - HP * 0.0], m: M, radial: 6, rings: 2 });
    // ear coil pods
    gg.capsule(0.034, 0.06, { p: [s * (w * 0.52), h * 0.46, 0], m: S, radial: 10, rings: 3 });
    gg.torus(0.04, 0.008, { p: [s * (w * 0.52), h * 0.46, 0], r: [0, HP, 0], m: E, radial: 12, tube: 5 });
  });
  // crown electrode
  g.capsule(0.012, 0.07, { p: [0, h * 1.03, -d * 0.04], m: M, radial: 6, rings: 2 });
  g.sphere(0.022, { p: [0, h * 1.03 + 0.07, -d * 0.04], m: E, v: Var.A, radial: 8, rings: 4 });
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.5, d * 0.5], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  // reactor drum: rounded shell with a big front window
  g.loft([
    { y: 0.0, w: w * 0.56, d: d * 0.66, r: 0.1 },
    { y: h * 0.06, w: w * 0.64, d: d * 0.74, r: 0.12, e: 0.2 },
    { y: h * 0.4, w: w * 0.9, d: d * 0.96, r: 0.2 },
    { y: h * 0.72, w: w * 1.0, d: d * 1.0, r: 0.22 },
    { y: h * 0.93, w: w * 0.74, d: d * 0.8, r: 0.14 },
    { y: h * 0.99, w: w * 0.44, d: d * 0.54, r: 0.08, e: 0.3 },
  ], { m: P, k: 4 });
  // dark back panel + radiator fins
  g.loft([
    { y: h * 0.14, w: w * 0.46, d: 0.05, r: 0.02, cz: -d * 0.48 },
    { y: h * 0.84, w: w * 0.66, d: 0.05, r: 0.02, cz: -d * 0.5 },
  ], { m: D, v: Var.A, k: 2 });
  for (let k = 0; k < 4; k++) g.cbox([w * 0.5, 0.02, 0.06], 0.006, { p: [0, h * (0.28 + k * 0.17), -d * 0.56], m: M, v: Var.A });
  // central energy window: metal bezel, glass cell, glowing core column, charge ladder
  g.cyl(w * 0.27, w * 0.27, 0.06, 24, 0.008, { p: [0, h * 0.56, d * 0.455], r: [HP * 0.92, 0, 0], m: M, v: Var.A, bevelSeg: 1 });
  g.cyl(w * 0.215, w * 0.215, 0.08, 24, 0.004, { p: [0, h * 0.56, d * 0.455], r: [HP * 0.92, 0, 0], m: D, e: -0.5 });
  g.capsule(w * 0.15, h * 0.2, { p: [0, h * 0.56, d * 0.44], m: GL, v: Var.A, radial: 16, rings: 5 });
  g.capsule(w * 0.045, h * 0.28, { p: [0, h * 0.56, d * 0.435], m: E, v: Var.A, radial: 10, rings: 3 });
  g.torus(w * 0.24, 0.012, { p: [0, h * 0.56, d * 0.445], r: [-0.25, 0, 0], m: E, radial: 28, tube: 5 });
  // side energy cells (visible tubes in brackets)
  g.both((gg, s) => {
    gg.capsule(0.045, h * 0.36, { p: [s * w * 0.405, h * 0.52, d * 0.3], r: [0, 0, 0], m: GL, v: Var.A, radial: 12, rings: 4 });
    for (const y of [0.3, 0.76]) gg.cyl(0.058, 0.058, 0.03, 12, 0.005, { p: [s * w * 0.405, h * y, d * 0.3], m: M, v: Var.A });
    // shoulder pod: socket sphere + coil ring
    gg.sphere(0.13, { p: [s * (shoulderX - 0.04), shoulderY, 0], m: S, radial: 14, rings: 7 });
    gg.torus(0.135, 0.013, { p: [s * (shoulderX - 0.04), shoulderY, 0], r: [0, HP, 0], m: E, radial: 20, tube: 5 });
    gg.torus(0.135, 0.013, { p: [s * (shoulderX - 0.04), shoulderY, 0], r: [HP * 0.4, HP, 0], m: M, v: Var.A, radial: 20, tube: 5 });
    // collar yoke linking shoulder pod and drum
    gg.capsule(0.05, shoulderX - w * 0.44, { p: [s * (w * 0.44 + (shoulderX - w * 0.44) * 0.5), shoulderY + 0.02, 0], r: [0, 0, HP], m: P, radial: 12, rings: 3 });
  });
  // neck dock
  g.cyl(0.085, 0.11, 0.07, 16, 0.006, { p: [0, neckY - 0.015, 0], m: D, v: Var.A });
  g.torus(0.09, 0.012, { p: [0, neckY + 0.02, 0], r: [HP, 0, 0], m: E, radial: 18, tube: 5 });
  g.cyl(0.11, 0.13, 0.05, 16, 0, { p: [0, 0.012, 0], m: M, v: Var.A });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.56, d * 0.5], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  // rounded belt
  g.loft([
    { y: -ph * 0.5, w: pw * 0.74, d: pd * 0.8, r: 0.07 },
    { y: -ph * 0.2, w: pw, d: pd, r: 0.11 },
    { y: ph * 0.38, w: pw * 0.9, d: pd * 0.92, r: 0.1 },
    { y: ph * 0.52, w: pw * 0.62, d: pd * 0.7, r: 0.06, e: 0.3 },
  ], { m: P, k: 3 });
  // capacitor bank: a ring of capsules around the front half of the belt
  for (let k = -3; k <= 3; k++) {
    const a = k * 0.36;
    const x = Math.sin(a) * pw * 0.5, z = Math.cos(a) * pd * 0.5;
    g.capsule(0.03, ph * 0.5, { p: [x, ph * 0.02, z], m: k % 2 ? GL : S, v: k % 2 ? Var.A : 0, radial: 8, rings: 3 });
    g.cyl(0.036, 0.036, 0.016, 8, 0, { p: [x, ph * 0.02 + ph * 0.33, z], m: M, v: Var.A });
    g.cyl(0.036, 0.036, 0.016, 8, 0, { p: [x, ph * 0.02 - ph * 0.33, z], m: M, v: Var.A });
  }
  // waist: braided cable column with coil rings
  g.capsule(0.055, h * 0.9, { p: [0, ph * 0.4 + h * 0.5, 0], m: D, v: Var.A, radial: 12, rings: 3 });
  coil(g, ph * 0.5 + 0.04, h - 0.04, 0.072, 4, 0.01);
  g.sphere(0.09, { p: [0, h, 0], m: S, radial: 12, rings: 6 });
  g.both((gg, s) => {
    gg.sphere(0.095, { p: [s * hipX, -hipDrop, 0], m: S, radial: 12, rings: 6 });
    gg.torus(0.1, 0.011, { p: [s * hipX, -hipDrop, 0], r: [0, HP, 0], m: E, radial: 16, tube: 5 });
    gg.capsule(0.05, hipX * 0.5, { p: [s * hipX * 0.5, -ph * 0.28, 0], r: [0, 0, HP], m: P, radial: 10, rings: 3 });
  });
  g.cbox([pw * 0.4, ph * 0.7, 0.07], 0.02, { p: [0, 0, -pd * 0.5], m: D, v: Var.A });
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.1, { p: [0, 0, 0], m: D, v: Var.A, radial: 12, rings: 6 });
  u.capsule(rU * 1.12, upper * 0.62, { p: [0, -upper * 0.5, 0], m: P, radial: 16, rings: 5 });
  coil(u, -upper * 0.82, -upper * 0.18, rU * 1.2, 5, 0.011);
  for (const y of [-upper * 0.14, -upper * 0.86]) u.cyl(rU * 1.2, rU * 1.2, 0.025, 16, 0.005, { p: [0, y, 0], m: M, v: Var.A });
  // glass cell strip on the outer side
  u.capsule(rU * 0.3, upper * 0.34, { p: [rU * 1.18, -upper * 0.5, 0], m: GL, v: Var.A, radial: 8, rings: 3 });
  u.sphere(0.064, { p: [0, -upper, 0], m: D, v: Var.A, radial: 10, rings: 5 });
  const f = new Geo();
  f.sphere(0.058, { p: [0, 0, 0], m: D, v: Var.A, radial: 10, rings: 5 });
  f.capsule(rF * 1.08, fore * 0.62, { p: [0, -fore * 0.5, 0], m: P, radial: 16, rings: 5, s: [1, 1, 1.02] });
  coil(f, -fore * 0.88, -fore * 0.3, rF * 1.16, 4, 0.011);
  f.capsule(rF * 0.28, fore * 0.3, { p: [rF * 1.08, -fore * 0.5, 0], m: GL, v: Var.A, radial: 8, rings: 3 });
  f.cyl(rF * 0.92, rF * 1.0, 0.07, 16, 0.005, { p: [0, -fore + 0.035, 0], m: S });
  f.torus(rF * 0.96, 0.011, { p: [0, -fore + 0.07, 0], r: [HP, 0, 0], m: E, radial: 16, tube: 5 });
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const voltaHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.5, { p: [0, 0, 0], m: D, v: Var.A, radial: 10, rings: 5 });
    g.capsule(d.palmT * 0.56, d.palmLen * 0.62, { p: [0, -d.palmLen * 0.5, 0], m: P, radial: 12, rings: 4, s: [1, 1, d.palmW / d.palmT * 0.9] });
    g.torus(d.palmT * 0.62, 0.01, { p: [0, -d.palmLen * 0.14, 0], r: [HP, 0, 0], m: E, radial: 14, tube: 5 });
    // knuckle bar with four arc electrodes
    g.cbox([d.palmT * 0.9, 0.034, d.palmW * 1.04], 0.01, { p: [d.palmT * 0.2, -d.palmLen * 1.0, 0], m: M, v: Var.A });
    for (const z of [-0.055, -0.018, 0.018, 0.055]) {
      g.cyl(0.006, 0.01, 0.045, 6, 0, { p: [d.palmT * 0.5, -d.palmLen * 1.0 - 0.01, z * d.palmW / 0.15], r: [0, 0, -HP], m: M });
      g.sphere(0.011, { p: [d.palmT * 0.5 + 0.03, -d.palmLen * 1.0 - 0.01, z * d.palmW / 0.15], m: E, v: Var.A, radial: 6, rings: 3 });
    }
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    const r = Math.min(t, w) * 0.46;
    g.capsule(r, Math.max(0.001, len - r * 2), { p: [0, -len / 2, 0], m: seg === 0 ? P : S, b: bone, radial: 8, rings: 3 });
    if (seg === 0) g.torus(r * 1.05, 0.006, { p: [0, -len * 0.5, 0], r: [HP, 0, 0], m: E, b: bone, radial: 8, tube: 4 });
    else g.sphere(r * 0.55, { p: [0, -len + r * 0.2, 0], m: E, b: bone, radial: 6, rings: 3 });
  },
  strike: [0.06, -0.22, 0],
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, voltaHand);
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.1, { p: [0, 0, 0], m: D, v: Var.A, radial: 12, rings: 6 });
  t.capsule(rT * 1.12, thigh * 0.62, { p: [0, -thigh * 0.5, 0], m: P, radial: 16, rings: 5 });
  coil(t, -thigh * 0.78, -thigh * 0.22, rT * 1.2, 4, 0.011);
  t.capsule(rT * 0.28, thigh * 0.34, { p: [rT * 1.14, -thigh * 0.5, 0], m: GL, v: Var.A, radial: 8, rings: 3 });
  t.sphere(0.07, { p: [0, -thigh, 0], m: D, v: Var.A, radial: 10, rings: 5 });
  const s = new Geo();
  s.sphere(0.064, { p: [0, 0, 0], m: D, v: Var.A, radial: 10, rings: 5 });
  s.capsule(rS * 1.15, shin * 0.6, { p: [0, -shin * 0.5, 0], m: P, radial: 16, rings: 5 });
  // shin energy cell window
  s.cbox([rS * 1.5, shin * 0.46, 0.05], 0.012, { p: [0, -shin * 0.5, rS * 1.0], m: M, v: Var.A });
  s.capsule(rS * 0.4, shin * 0.34, { p: [0, -shin * 0.5, rS * 1.04], m: GL, v: Var.A, radial: 10, rings: 4 });
  s.capsule(rS * 0.14, shin * 0.34, { p: [0, -shin * 0.5, rS * 1.04], m: E, v: Var.A, radial: 6, rings: 3 });
  coil(s, -shin * 0.9, -shin * 0.72, rS * 1.2, 2, 0.01);
  s.sphere(0.056, { p: [0, -shin, 0], m: D, v: Var.A, radial: 10, rings: 5 });
  const f = new Geo();
  f.sphere(0.07, { p: [0, 0, 0], m: D, v: Var.A, radial: 10, rings: 5 });
  f.loft([
    { y: -footH + 0.012, w: footW * 0.84, d: footLen * 0.96, r: 0.05, cz: footLen * 0.2 },
    { y: -footH * 0.45, w: footW * 1.0, d: footLen * 0.84, r: 0.06, cz: footLen * 0.15 },
    { y: footH * 0.1, w: footW * 0.7, d: footLen * 0.46, r: 0.05, cz: footLen * 0.0 },
  ], { m: P, k: 3 });
  f.cbox([footW * 0.74, 0.024, footLen * 0.84], 0.008, { p: [0, -footH + 0.012, footLen * 0.2], m: D, v: Var.A });
  f.torus(footW * 0.5, 0.01, { p: [0, -footH * 0.3, footLen * 0.26], r: [HP, 0, 0], m: E, radial: 16, tube: 5 });
  f.capsule(0.022, footW * 0.5, { p: [0, -footH * 0.6, footLen * 0.66], r: [0, 0, HP], m: S, radial: 8, rings: 2 });
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62] },
  };
}

