/**
 * AEGIS Defense: clean military, layered plates, shield geometry, panel lines, matte olive/sand with orange accents.
 * Silhouette: broad kite-shield chest, stacked-lame pauldrons, plate skirt (tassets), shielded knuckles, greaves.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var, type V2 } from '../kit';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE;
const HP = Math.PI / 2;

/** kite shield outline (point down), centered x, top at y=0 */
const kite = (w: number, h: number, shoulder = 0.18, tipW = 0.04): V2[] => [
  [-w / 2, 0], [w / 2, 0], [w / 2, -h * shoulder], [w * 0.36, -h * 0.55], [tipW, -h], [-tipW, -h], [-w * 0.36, -h * 0.55], [-w / 2, -h * shoulder],
];

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.cyl(0.06, 0.07, neck + 0.06, 10, 0, { p: [0, -neck / 2 + 0.01, 0], m: D, v: Var.A });
  // gorget collar
  g.cbox([w * 0.9, 0.05, d * 0.9], 0.012, { p: [0, 0.01, 0], m: S, taper: [1.06, 1.06] });
  // helmet: boxy shell
  g.cbox([w, h * 0.86, d], 0.045, { p: [0, h * 0.5, 0], m: P, taper: [0.94, 0.92] });
  // brow plate overhang (layered)
  g.cbox([w * 1.04, h * 0.14, d * 0.62], 0.02, { p: [0, h * 0.8, d * 0.24], m: S, shear: [0, 0.03] });
  g.cbox([w * 0.96, 0.03, d * 0.8], 0.01, { p: [0, h * 0.9, d * 0.05], m: M, v: Var.A });
  // flat visor slit + recess
  g.cbox([w * 0.8, h * 0.2, 0.05], 0.01, { p: [0, h * 0.54, d * 0.45], m: D, v: Var.A, e: -0.4 });
  g.box([w * 0.68, h * 0.07, 0.016], { p: [0, h * 0.54, d * 0.48], m: E }, 0.1);
  // cheek plates + ear guards
  g.both((gg, s) => {
    gg.cbox([0.04, h * 0.5, d * 0.74], 0.012, { p: [s * (w * 0.5 + 0.005), h * 0.42, -d * 0.02], m: S });
    gg.cbox([0.026, h * 0.22, d * 0.34], 0.008, { p: [s * (w * 0.5 + 0.03), h * 0.48, -d * 0.02], m: M, v: Var.A });
    gg.cbox([0.07, h * 0.16, 0.1], 0.015, { p: [s * w * 0.26, h * 0.18, d * 0.44], m: S });
  });
  // crest ridge fore-aft
  g.cbox([0.04, 0.045, d * 0.7], 0.012, { p: [0, h * 0.95, -d * 0.04], m: S });
  // rear comms antenna
  g.cyl(0.008, 0.008, 0.14, 6, 0, { p: [w * 0.34, h * 1.0, -d * 0.34], m: M });
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.54, d * 0.5], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  // under-armor frame
  g.cbox([w * 0.7, h * 0.24, d * 0.7], 0.035, { p: [0, h * 0.12, 0], m: D, v: Var.A });
  g.cyl(0.13, 0.16, 0.05, 12, 0, { p: [0, 0.012, 0], m: M, v: Var.A });
  // main torso box, slightly tapered
  g.cbox([w * 0.92, h * 0.72, d * 0.86], 0.07, { p: [0, h * 0.6, 0], m: P, taperBot: [0.74, 0.8] });
  // layered kite shield on the front: sand backing, olive plate, rim, orange chevron
  g.plate(kite(w * 0.86, h * 0.86, 0.2), 0.05, 0.012, { p: [0, h * 0.97, d * 0.38], r: [-0.08, 0, 0], m: S, crease: 30 });
  g.plate(kite(w * 0.74, h * 0.74, 0.2), 0.05, 0.012, { p: [0, h * 0.91, d * 0.415], r: [-0.08, 0, 0], m: P, crease: 30 });
  g.plate(kite(w * 0.44, h * 0.44, 0.22, 0.02), 0.03, 0.008, { p: [0, h * 0.82, d * 0.46], r: [-0.08, 0, 0], m: S, crease: 30 });
  g.plate([[-w * 0.18, 0], [0, -h * 0.1], [w * 0.18, 0], [w * 0.18, -h * 0.045], [0, -h * 0.145], [-w * 0.18, -h * 0.045]], 0.012, 0.003, { p: [0, h * 0.78, d * 0.485], r: [-0.08, 0, 0], m: E });
  g.rivets([-w * 0.3, h * 0.88, d * 0.465], [w * 0.3, h * 0.88, d * 0.465], [0, 0.1, 0.99], 5, 0.01);
  // panel seams and vents
  g.both((gg, s) => {
    gg.cbox([0.04, h * 0.5, d * 0.64], 0.012, { p: [s * w * 0.46, h * 0.58, 0], m: M, v: Var.A });
    // stacked-lame pauldron (3 overlapping plates)
    for (let k = 0; k < 3; k++) {
      gg.cbox([0.2 - k * 0.012, 0.045, d * 0.62 - k * 0.04], 0.012, { p: [s * (shoulderX - 0.02 + k * 0.016), shoulderY + 0.1 - k * 0.05, 0], r: [0, 0, s * (-0.22 - k * 0.07)], m: k === 1 ? S : P });
    }
    gg.cyl(0.13, 0.13, 0.12, 12, 0.008, { p: [s * (shoulderX - 0.06), shoulderY - 0.02, 0], r: [0, 0, HP], m: D, v: Var.A });
    gg.cbox([shoulderX - w * 0.36, 0.16, d * 0.5], 0.03, { p: [s * (w * 0.36 + (shoulderX - w * 0.36) * 0.5), shoulderY - 0.02, 0], m: S });
  });
  // back pack with vents
  g.cbox([w * 0.62, h * 0.52, 0.1], 0.025, { p: [0, h * 0.58, -d * 0.5], m: S });
  g.grille(w * 0.36, h * 0.24, 5, 0.02, { p: [0, h * 0.6, -d * 0.56], r: [0, Math.PI, 0], slatMat: D });
  g.cyl(0.1, 0.13, 0.08, 12, 0.006, { p: [0, neckY - 0.02, 0], m: D, v: Var.A });
  g.cyl(0.12, 0.12, 0.02, 12, 0, { p: [0, neckY + 0.025, 0], m: M, v: Var.A });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.6, d * 0.5], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  g.cbox([pw, ph, pd], 0.05, { p: [0, 0, 0], m: P, taperBot: [0.82, 0.86] });
  // belt + buckle
  g.cbox([pw * 1.03, ph * 0.2, pd * 1.03], 0.012, { p: [0, ph * 0.24, 0], m: D, v: Var.A });
  g.cbox([0.1, ph * 0.28, 0.05], 0.012, { p: [0, ph * 0.24, pd * 0.52], m: M, v: Var.A });
  g.box([0.04, ph * 0.12, 0.012], { p: [0, ph * 0.24, pd * 0.555], m: E }, 0.1);
  // tassets: hanging layered plates front and back
  for (const [z, tilt] of [[pd * 0.5, 0.14], [-pd * 0.5, -0.14]] as const) {
    g.plate([[-pw * 0.34, 0], [pw * 0.34, 0], [pw * 0.24, -ph * 1.05], [0, -ph * 1.3], [-pw * 0.24, -ph * 1.05]], 0.035, 0.01, { p: [0, -ph * 0.05, z], r: [tilt, 0, 0], m: z > 0 ? S : P, crease: 30 });
    g.plate([[-pw * 0.26, 0], [pw * 0.26, 0], [pw * 0.17, -ph * 0.7], [-pw * 0.17, -ph * 0.7]], 0.03, 0.008, { p: [0, ph * 0.18, z + Math.sign(z) * 0.025], r: [tilt, 0, 0], m: P, crease: 30 });
  }
  g.cyl(0.09, 0.1, h + 0.03, 10, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D, v: Var.A });
  for (let k = 0; k < 3; k++) g.cbox([0.2, 0.02, 0.18], 0.006, { p: [0, ph * 0.5 + 0.05 + (k * (h - 0.08)) / 2.3, 0], m: S });
  g.sphere(0.115, { p: [0, h, 0], m: D, v: Var.A, radial: 12, rings: 6 });
  g.both((gg, s) => {
    gg.cyl(0.1, 0.1, 0.13, 12, 0.008, { p: [s * hipX, -hipDrop, 0], r: [0, 0, HP], m: D, v: Var.A });
    gg.cbox([hipX * 0.9, 0.15, pd * 0.78], 0.03, { p: [s * hipX * 0.62, -ph * 0.2, 0], m: S });
    // side tasset
    gg.plate([[-0.08, 0], [0.08, 0], [0.06, -0.26], [-0.06, -0.26]], 0.025, 0.008, { p: [s * (pw * 0.52), ph * 0.12, 0], r: [0, HP, s * 0.12], m: P, crease: 30 });
  });
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.1, { p: [0, 0, 0], m: D, v: Var.A, radial: 12, rings: 6 });
  // vambrace-style upper arm: dark core + stacked lames
  u.cyl(rU * 0.95, rU * 0.85, upper * 0.9, 10, 0.006, { p: [0, -upper * 0.5, 0], m: D, v: Var.A });
  const n = 4;
  for (let k = 0; k < n; k++) {
    const y = -upper * 0.2 - (k * upper * 0.6) / (n - 1);
    u.cbox([rU * 2.15 - k * 0.006, upper * 0.2, rU * 2.1 - k * 0.006], 0.022, { p: [0, y, 0], m: k % 2 ? S : P, taperBot: [0.92, 0.92] });
  }
  u.box([0.012, upper * 0.5, 0.012], { p: [rU * 1.12, -upper * 0.5, rU * 0.5], m: E }, 0.1);
  u.sphere(0.078, { p: [0, -upper, 0], m: D, v: Var.A, radial: 10, rings: 5 });
  const f = new Geo();
  f.cyl(0.07, 0.07, 0.12, 10, 0.006, { p: [0, 0, 0], r: [0, 0, HP], m: D, v: Var.A });
  f.cbox([rF * 1.9, fore * 0.72, rF * 1.95], 0.035, { p: [0, -fore * 0.52, 0], m: P, taperBot: [1.12, 1.1] });
  // shield-edge plate on the outer face: kite outline pointing at the wrist
  f.plate(kite(rF * 1.6, fore * 0.7, 0.16, 0.05), 0.035, 0.01, { p: [rF * 1.0, -fore * 0.14, 0], r: [0, HP, 0], m: S, crease: 30 });
  f.plate(kite(rF * 1.1, fore * 0.48, 0.16, 0.03), 0.02, 0.006, { p: [rF * 1.1, -fore * 0.2, 0], r: [0, HP, 0], m: P, crease: 30 });
  f.box([0.012, fore * 0.3, 0.014], { p: [rF * 1.16, -fore * 0.36, 0], m: E }, 0.1);
  // inner forearm panel + cuff
  f.cbox([0.03, fore * 0.5, rF * 1.4], 0.01, { p: [-rF * 1.0, -fore * 0.5, 0], m: M, v: Var.A });
  f.cbox([rF * 2.3, 0.07, rF * 2.3], 0.02, { p: [0, -fore + 0.04, 0], m: S, taperBot: [0.9, 0.9] });
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const aegisHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.52, { p: [0, 0, 0], m: D, v: Var.A, radial: 10, rings: 5 });
    g.cbox([d.palmT, d.palmLen * 0.84, d.palmW * 1.04], 0.03, { p: [0, -d.palmLen * 0.5, 0], m: P, taperBot: [1.04, 1.08] });
    // gauntlet shield plate across the back of the hand
    g.plate(kite(d.palmW * 0.96, d.palmLen * 0.86, 0.2, 0.04), 0.026, 0.008, { p: [d.palmT * 0.52, -d.palmLen * 0.08, 0], r: [0, HP, 0], m: S, crease: 30 });
    g.cbox([d.palmT * 1.1, 0.04, d.palmW * 1.1], 0.012, { p: [0, -d.palmLen, 0], m: M, v: Var.A });
    g.box([0.012, d.palmLen * 0.3, 0.012], { p: [d.palmT * 0.56, -d.palmLen * 0.55, 0], m: E }, 0.1);
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    if (seg === 0) g.cbox([t * 1.02, len, w * 0.92], 0.014, { p: [0, -len / 2, 0], m: P, b: bone, taperBot: [0.92, 0.95] });
    else {
      g.cbox([t * 0.9, len, w * 0.88], 0.012, { p: [0, -len / 2, 0], m: S, b: bone });
      // tiny shield on the knuckle side of the fingertip
      g.plate([[-w * 0.4, 0], [w * 0.4, 0], [w * 0.34, -len * 0.45], [0, -len * 0.85], [-w * 0.34, -len * 0.45]], 0.014, 0.004, { p: [t * 0.5, 0, 0], r: [0, HP, 0], m: M, v: Var.A, b: bone, crease: 30 });
    }
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, aegisHand);
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.cyl(0.1, 0.1, 0.14, 10, 0.008, { p: [0, 0, 0], r: [0, 0, HP], m: D, v: Var.A });
  t.cyl(rT * 0.9, rT * 0.8, thigh * 0.9, 10, 0.006, { p: [0, -thigh * 0.5, 0], m: D, v: Var.A });
  for (let k = 0; k < 3; k++) {
    const y = -thigh * 0.16 - (k * thigh * 0.52) / 2;
    t.cbox([rT * 2.15 - k * 0.012, thigh * 0.3, rT * 2.2 - k * 0.012], 0.028, { p: [0, y - thigh * 0.1, 0], m: k % 2 ? S : P, taperBot: [0.9, 0.92] });
  }
  t.box([0.012, thigh * 0.4, 0.012], { p: [rT * 1.12, -thigh * 0.44, rT * 0.55], m: E }, 0.1);
  t.cyl(0.082, 0.082, 0.16, 10, 0.006, { p: [0, -thigh, 0], r: [0, 0, HP], m: D, v: Var.A });
  const s = new Geo();
  s.cyl(0.075, 0.075, 0.14, 10, 0.006, { p: [0, 0, 0], r: [0, 0, HP], m: D, v: Var.A });
  // knee cop
  s.cbox([rS * 1.8, 0.14, 0.09], 0.03, { p: [0, 0.01, rS * 0.95], m: S, shear: [0, 0.03] });
  // greave with a shield on the shin
  s.cbox([rS * 1.95, shin * 0.76, rS * 2.0], 0.035, { p: [0, -shin * 0.5, 0], m: P, taperBot: [0.76, 0.84] });
  s.plate(kite(rS * 1.4, shin * 0.62, 0.18, 0.05), 0.04, 0.01, { p: [0, -shin * 0.1, rS * 1.0], r: [0.06, 0, 0], m: S, crease: 30 });
  s.box([0.012, shin * 0.32, 0.012], { p: [0, -shin * 0.36, rS * 1.04 + 0.03], r: [0.06, 0, 0], m: E }, 0.1);
  s.cyl(0.07, 0.07, 0.12, 10, 0.006, { p: [0, -shin, 0], r: [0, 0, HP], m: D, v: Var.A });
  const f = new Geo();
  f.sphere(0.07, { p: [0, 0, 0], m: D, v: Var.A, radial: 8, rings: 4 });
  f.cbox([footW * 1.0, footH * 1.05, footLen * 0.82], 0.03, { p: [0, -footH * 0.45, footLen * 0.2], m: P, taperBot: [1.02, 1.0], taper: [0.88, 0.62] });
  f.cbox([footW * 1.04, 0.03, footLen * 0.9], 0.01, { p: [0, -footH + 0.015, footLen * 0.18], m: D, v: Var.A });
  // toe cap + heel plate
  f.cbox([footW * 0.96, footH * 0.5, 0.1], 0.02, { p: [0, -footH * 0.58, footLen * 0.62], m: S });
  f.cbox([footW * 0.82, footH * 0.7, 0.05], 0.015, { p: [0, -footH * 0.5, -footLen * 0.2], m: M, v: Var.A });
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62] },
  };
}

