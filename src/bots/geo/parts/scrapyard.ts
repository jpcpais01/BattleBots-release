/**
 * SCRAPYARD Surplus: bolted-together, mismatched, rusted. Barrels, pipes, patch plates, hoses, springs.
 * Silhouette: bucket head with one lamp eye, boiler torso with gauge and stack, pipe limbs, pogo-spring shins.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var, type V3 } from '../kit';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE, GL = Mat.GLASS;
const HP = Math.PI / 2;
const RUST = Var.C;

/** coil spring along Y */
function spring(g: Geo, y0: number, y1: number, R: number, turns: number, r: number, p: V3 = [0, 0, 0], m: number = M, v = 0): void {
  const n = Math.max(8, Math.round(turns * 9));
  const path: V3[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const a = t * turns * Math.PI * 2;
    path.push([p[0] + Math.cos(a) * R, p[1] + y0 + (y1 - y0) * t, p[2] + Math.sin(a) * R]);
  }
  g.tube(path, r, 5, { m, v });
}

/** hose with a sag between two points */
function hose(g: Geo, a: V3, b: V3, sag: number, r: number, side: V3 = [0, 0, 0], m: number = D, v = Var.A): void {
  const path: V3[] = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    const s = Math.sin(t * Math.PI);
    path.push([a[0] + (b[0] - a[0]) * t + side[0] * s, a[1] + (b[1] - a[1]) * t - sag * s + side[1] * s, a[2] + (b[2] - a[2]) * t + side[2] * s]);
  }
  g.tube(path, r, 6, { m, v });
}

/** bolted repair patch: slightly irregular plate + 4 hex bolts */
function patch(g: Geo, p: V3, w: number, h: number, r: V3, m: number = S, v = 0): void {
  g.plate([[-w / 2, -h / 2], [w / 2, -h / 2 + 0.012], [w / 2 - 0.01, h / 2], [-w / 2 + 0.012, h / 2 - 0.008]], 0.014, 0.004, { p, r, m, v, crease: 30 });
  const k = 0.42;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) g.bolt([p[0] + sx * w * k * Math.cos(r[1]), p[1] + sy * h * k, p[2] + sx * w * k * -Math.sin(r[1]) + 0.012], [Math.sin(r[1]), 0, Math.cos(r[1])], 0.011, 0.01);
}

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  // neck: bundle of pipe + hose
  g.cyl(0.045, 0.05, neck + 0.08, 8, 0, { p: [0, -neck / 2 + 0.01, 0], m: M, v: RUST });
  hose(g, [0.05, -neck * 0.8, 0.02], [0.06, 0.0, 0.03], 0.02, 0.011, [0.02, 0, 0.02]);
  // bucket: tapered drum, rolled rim, welded seam
  g.cyl(w * 0.54, w * 0.42, h * 0.92, 20, 0.012, { p: [0, h * 0.5, 0], m: P, v: RUST, capBot: true, s: [1, 1, d / w] });
  g.torus(w * 0.55, 0.014, { p: [0, h * 0.96, 0], r: [HP, 0, 0], m: M, v: RUST, radial: 22, tube: 5, s: [1, d / w, 1] });
  g.torus(w * 0.46, 0.012, { p: [0, h * 0.2, 0], r: [HP, 0, 0], m: M, v: RUST, radial: 22, tube: 5, s: [1, d / w, 1] });
  // carry handle over the top, bent wire
  g.tube([[-w * 0.5, h * 0.96, 0], [-w * 0.45, h * 1.16, 0], [0, h * 1.26, 0], [w * 0.45, h * 1.16, 0], [w * 0.5, h * 0.96, 0]], 0.011, 6, { m: M, v: RUST });
  // one lamp eye (offset), one patched-over eye
  g.cyl(w * 0.2, w * 0.2, 0.06, 16, 0.006, { p: [w * 0.17, h * 0.58, d * 0.42], r: [HP, 0, 0], m: D, v: Var.A });
  g.cyl(w * 0.15, w * 0.15, 0.02, 16, 0, { p: [w * 0.17, h * 0.58, d * 0.46], r: [HP, 0, 0], m: E });
  g.sphere(w * 0.075, { p: [w * 0.17, h * 0.58, d * 0.47], m: GL, v: Var.A, radial: 10, rings: 5 });
  patch(g, [-w * 0.2, h * 0.58, d * 0.455], w * 0.34, h * 0.26, [0, 0.08, 0.1], S);
  // mouth grille and dents
  g.grille(w * 0.5, h * 0.14, 5, 0.02, { p: [0, h * 0.24, d * 0.43], m: D, slatMat: M });
  // side bolts / ear pipes
  g.both((gg, s) => {
    gg.cyl(0.03, 0.03, 0.08, 8, 0, { p: [s * (w * 0.55), h * 0.5, 0], r: [0, 0, HP], m: M, v: RUST });
    gg.cyl(0.045, 0.045, 0.03, 8, 0.004, { p: [s * (w * 0.6), h * 0.5, 0], r: [0, 0, HP], m: D, v: Var.B });
  });
  spring(g, h * 1.0, h * 1.22, 0.016, 4, 0.004, [w * 0.25, 0, -d * 0.2]);
  g.sphere(0.02, { p: [w * 0.25, h * 1.24, -d * 0.2], m: E, v: Var.A, radial: 6, rings: 3 });
  return { segments: { head: g.toGeometry() }, sockets: { visor: [w * 0.17, h * 0.58, d * 0.5], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  g.cyl(w * 0.3, w * 0.34, h * 0.2, 14, 0.01, { p: [0, h * 0.1, 0], m: D, v: Var.B, s: [1, 1, d / w] });
  // boiler: fat tank with rolled bands
  g.cyl(w * 0.46, w * 0.48, h * 0.78, 24, 0.03, { p: [0, h * 0.58, 0], m: P, v: RUST, s: [1, 1, d / w * 1.04] });
  for (const y of [0.24, 0.5, 0.78]) g.torus(w * 0.485, 0.016, { p: [0, h * y + 0.05, 0], r: [HP, 0, 0], m: M, v: RUST, radial: 26, tube: 5, s: [1, d / w * 1.04, 1] });
  // riveted front hatch with a gauge
  g.plate([[-w * 0.22, -h * 0.24], [w * 0.22, -h * 0.24], [w * 0.22, h * 0.2], [-w * 0.22, h * 0.2]], 0.03, 0.01, { p: [0, h * 0.5, d * 0.495], m: S, crease: 30 });
  g.rivets([-w * 0.19, h * 0.67, d * 0.52], [w * 0.19, h * 0.67, d * 0.52], [0, 0, 1], 5, 0.01, true);
  g.rivets([-w * 0.19, h * 0.34, d * 0.52], [w * 0.19, h * 0.34, d * 0.52], [0, 0, 1], 5, 0.01, true);
  g.cyl(0.07, 0.07, 0.04, 16, 0.006, { p: [-w * 0.1, h * 0.52, d * 0.52], r: [HP, 0, 0], m: M, v: Var.A });
  g.cyl(0.055, 0.055, 0.02, 16, 0, { p: [-w * 0.1, h * 0.52, d * 0.54], r: [HP, 0, 0], m: GL, v: Var.A });
  g.box([0.01, 0.045, 0.006], { p: [-w * 0.1, h * 0.535, d * 0.552], r: [0, 0, -0.7], m: E }, 0.1);
  g.cyl(0.026, 0.026, 0.05, 8, 0, { p: [w * 0.1, h * 0.52, d * 0.53], r: [HP, 0, 0], m: E });
  // welded patches on the sides + back
  patch(g, [w * 0.42, h * 0.62, d * 0.22], w * 0.26, h * 0.22, [0, HP * 0.7, 0], S);
  patch(g, [-w * 0.42, h * 0.4, d * 0.2], w * 0.22, h * 0.26, [0, -HP * 0.7, 0], S);
  patch(g, [0.12, h * 0.55, -d * 0.52], w * 0.3, h * 0.3, [0, Math.PI, 0.05], S);
  // exhaust stack + hoses
  g.cyl(0.05, 0.055, h * 0.5, 10, 0.006, { p: [-w * 0.24, h * 1.0, -d * 0.36], m: M, v: RUST });
  g.cyl(0.07, 0.05, 0.05, 10, 0.006, { p: [-w * 0.24, h * 1.27, -d * 0.36], m: D, v: Var.B });
  g.cyl(0.07, 0.07, 0.02, 10, 0, { p: [-w * 0.24, h * 1.3, -d * 0.36], m: E, v: Var.A });
  hose(g, [w * 0.2, h * 0.9, d * 0.25], [-w * 0.2, h * 0.9, -d * 0.2], h * 0.05, 0.016, [0, 0.12, 0]);
  g.both((gg, s) => {
    // shoulder yoke made of pipe with flange
    gg.cyl(0.055, 0.055, shoulderX - w * 0.38, 10, 0.004, { p: [s * (w * 0.38 + (shoulderX - w * 0.38) * 0.5), shoulderY, 0], r: [0, 0, HP], m: M, v: RUST });
    gg.cyl(0.11, 0.11, 0.14, 12, 0.008, { p: [s * (shoulderX - 0.06), shoulderY, 0], r: [0, 0, HP], m: S, v: RUST });
    gg.cyl(0.13, 0.13, 0.03, 12, 0.004, { p: [s * (shoulderX - 0.15), shoulderY, 0], r: [0, 0, HP], m: M, v: Var.A });
    gg.rivets([s * (shoulderX - 0.15), shoulderY + 0.095, 0.04], [s * (shoulderX - 0.15), shoulderY + 0.095, -0.04], [0, 1, 0], 3, 0.01, true);
  });
  g.cyl(0.09, 0.12, 0.08, 10, 0.006, { p: [0, neckY - 0.02, 0], m: D, v: Var.B });
  g.cyl(0.11, 0.13, 0.05, 12, 0, { p: [0, 0.012, 0], m: M, v: RUST });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.5, d * 0.52], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  // pelvis: welded box + oil-drum stub
  g.cbox([pw * 0.9, ph * 0.9, pd * 0.9], 0.03, { p: [0, 0, 0], m: S, v: RUST, taperBot: [0.86, 0.9] });
  g.cyl(pw * 0.28, pw * 0.28, pd * 1.05, 14, 0.008, { p: [0, 0.02, 0], r: [HP, 0, 0], m: P, v: RUST });
  // gyro ring: tilted flat ring with spokes around the waist
  g.torus(pw * 0.62, 0.02, { p: [0, ph * 0.55, 0], r: [HP, 0, 0.0], m: M, v: Var.B, radial: 26, tube: 6 });
  g.torus(pw * 0.5, 0.014, { p: [0, ph * 0.55, 0], r: [HP * 0.2, 0, HP], m: M, v: RUST, radial: 22, tube: 5 });
  for (const a of [0, HP, Math.PI, -HP]) g.cyl(0.012, 0.012, pw * 0.5, 5, 0, { p: [Math.sin(a) * pw * 0.28, ph * 0.55, Math.cos(a) * pw * 0.28], r: [HP, 0, -a + HP], m: M });
  g.cyl(0.045, 0.05, h + 0.03, 8, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D, v: Var.B });
  spring(g, ph * 0.5 + 0.02, h - 0.04, 0.07, 5, 0.008, [0, 0, 0], M, RUST);
  g.sphere(0.075, { p: [0, h, 0], m: M, v: RUST, radial: 10, rings: 5 });
  patch(g, [pw * 0.1, 0.02, pd * 0.46], pw * 0.32, ph * 0.6, [0, 0.1, -0.06], P);
  g.cyl(0.03, 0.03, 0.06, 8, 0, { p: [-pw * 0.18, ph * 0.1, pd * 0.47], r: [HP, 0, 0], m: E });
  g.both((gg, s) => {
    gg.sphere(0.1, { p: [s * hipX, -hipDrop, 0], m: D, v: Var.B, radial: 10, rings: 5 });
    gg.cyl(0.07, 0.07, hipX * 0.9, 10, 0.004, { p: [s * hipX * 0.5, -ph * 0.2, 0], r: [0, 0, HP], m: M, v: RUST });
    gg.cyl(0.1, 0.1, 0.03, 10, 0.004, { p: [s * hipX * 0.95, -ph * 0.2, 0], r: [0, 0, HP], m: S, v: RUST });
  });
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.085, { p: [0, 0, 0], m: D, v: Var.B, radial: 10, rings: 5 });
  // upper arm: plumbing pipe with flange couplings
  u.cyl(rU * 1.1, rU * 1.1, upper * 0.82, 14, 0.008, { p: [0, -upper * 0.5, 0], m: P, v: RUST });
  for (const y of [0.1, 0.5, 0.9]) u.cyl(rU * 1.45, rU * 1.45, 0.04, 12, 0.006, { p: [0, -upper * y, 0], m: M, v: RUST });
  u.rivets([-rU * 1.3, -upper * 0.1, rU * 0.5], [rU * 1.3, -upper * 0.1, rU * 0.5], [0, 0, 1], 4, 0.009, true);
  hose(u, [rU * 1.2, -upper * 0.12, 0.02], [rU * 1.2, -upper * 0.86, 0.02], 0.0, 0.012, [0.07, 0, 0.0]);
  patch(u, [-rU * 1.05, -upper * 0.5, 0.02], rU * 1.4, upper * 0.28, [0, -HP, 0], S);
  u.sphere(0.07, { p: [0, -upper, 0], m: M, v: RUST, radial: 10, rings: 5 });
  const f = new Geo();
  f.cyl(0.065, 0.065, 0.12, 10, 0.006, { p: [0, 0, 0], r: [0, 0, HP], m: M, v: RUST });
  f.cyl(rF * 1.15, rF * 1.2, fore * 0.78, 14, 0.008, { p: [0, -fore * 0.52, 0], m: S, v: RUST });
  for (const y of [0.2, 0.6]) f.cyl(rF * 1.5, rF * 1.5, 0.035, 12, 0.006, { p: [0, -fore * y, 0], m: M, v: Var.B });
  // pressure piston along the forearm
  f.piston([rF * 1.4, -fore * 0.1, 0], [rF * 1.4, -fore * 0.82, 0.0], 0.026, 0.013);
  patch(f, [0, -fore * 0.5, rF * 1.25], rF * 1.5, fore * 0.3, [0, 0, 0.05], P);
  f.cyl(rF * 1.4, rF * 1.2, 0.07, 12, 0.006, { p: [0, -fore + 0.035, 0], m: D, v: Var.B });
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const scrapHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.52, { p: [0, 0, 0], m: D, v: Var.B, radial: 10, rings: 5 });
    // sheet-metal mitt
    g.cbox([d.palmT, d.palmLen * 0.84, d.palmW * 1.05], 0.025, { p: [0, -d.palmLen * 0.5, 0], m: P, v: RUST });
    g.cbox([d.palmT * 0.5, d.palmLen * 0.7, d.palmW * 0.96], 0.014, { p: [d.palmT * 0.62, -d.palmLen * 0.45, 0], m: S, v: RUST });
    g.rivets([d.palmT * 0.9, -d.palmLen * 0.15, -d.palmW * 0.38], [d.palmT * 0.9, -d.palmLen * 0.15, d.palmW * 0.38], [1, 0, 0], 4, 0.009, true);
    g.cbox([d.palmT * 1.1, 0.04, d.palmW * 1.1], 0.012, { p: [0, -d.palmLen, 0], m: M, v: RUST });
    // spring wrist cuff
    spring(g, -0.01, -d.palmLen * 0.3, d.palmT * 0.62, 3, 0.007, [0, 0, 0], M, RUST);
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    if (seg === 0) g.cbox([t * 1.05, len, w * 0.94], 0.012, { p: [0, -len / 2, 0], m: S, v: RUST, b: bone });
    else {
      g.cbox([t * 0.94, len, w * 0.9], 0.01, { p: [0, -len / 2, 0], m: P, v: RUST, b: bone });
      g.cbox([t * 1.0, 0.012, w * 0.94], 0.004, { p: [0, -len * 0.4, 0], m: M, v: Var.B, b: bone });
    }
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, scrapHand);
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.cyl(0.09, 0.09, 0.14, 10, 0.008, { p: [0, 0, 0], r: [0, 0, HP], m: M, v: RUST });
  t.cyl(rT * 1.2, rT * 1.1, thigh * 0.84, 14, 0.008, { p: [0, -thigh * 0.52, 0], m: S, v: RUST });
  for (const y of [0.18, 0.84]) t.cyl(rT * 1.5, rT * 1.5, 0.04, 12, 0.006, { p: [0, -thigh * y, 0], m: M, v: RUST });
  patch(t, [0, -thigh * 0.5, rT * 1.2], rT * 1.5, thigh * 0.28, [0, 0, -0.05], P);
  hose(t, [-rT * 1.2, -thigh * 0.15, 0.0], [-rT * 1.2, -thigh * 0.85, 0.0], 0.0, 0.012, [-0.05, 0, 0]);
  t.cyl(0.075, 0.075, 0.15, 10, 0.006, { p: [0, -thigh, 0], r: [0, 0, HP], m: D, v: Var.B });
  const s = new Geo();
  s.cyl(0.07, 0.07, 0.13, 10, 0.006, { p: [0, 0, 0], r: [0, 0, HP], m: M, v: RUST });
  // pogo shin: upper sleeve, big coil spring, lower foot post
  s.cyl(rS * 1.4, rS * 1.4, shin * 0.28, 14, 0.008, { p: [0, -shin * 0.16, 0], m: P, v: RUST });
  spring(s, -shin * 0.74, -shin * 0.28, rS * 1.0, 5.5, 0.014, [0, 0, 0], M, Var.B);
  s.cyl(rS * 0.5, rS * 0.5, shin * 0.5, 10, 0.004, { p: [0, -shin * 0.6, 0], m: D, v: Var.A });
  s.cyl(rS * 1.35, rS * 1.35, 0.05, 12, 0.006, { p: [0, -shin * 0.75, 0], m: S, v: RUST });
  s.cyl(rS * 0.9, rS * 0.9, shin * 0.18, 12, 0.006, { p: [0, -shin * 0.9, 0], m: M, v: RUST });
  s.cyl(0.065, 0.065, 0.12, 10, 0.006, { p: [0, -shin, 0], r: [0, 0, HP], m: D, v: Var.B });
  const f = new Geo();
  f.sphere(0.065, { p: [0, 0, 0], m: D, v: Var.B, radial: 8, rings: 4 });
  // flat bolted slab foot with a rubber sole
  f.cbox([footW * 1.0, footH * 0.9, footLen * 0.8], 0.03, { p: [0, -footH * 0.5, footLen * 0.2], m: S, v: RUST, taper: [0.9, 0.7] });
  f.cbox([footW * 1.08, 0.035, footLen * 0.92], 0.012, { p: [0, -footH + 0.018, footLen * 0.2], m: D, v: Var.A });
  f.rivets([-footW * 0.35, -footH * 0.2, footLen * 0.58], [footW * 0.35, -footH * 0.2, footLen * 0.58], [0, 0.4, 1], 3, 0.012, true);
  patch(f, [footW * 0.52, -footH * 0.45, footLen * 0.2], footLen * 0.4, footH * 0.5, [0, HP, 0], P);
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62] },
  };
}

