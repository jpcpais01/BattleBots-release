/**
 * AEGIS Defense: clean military, layered plates, shield geometry, panel lines.
 * Silhouette: broad kite-shield chest, stacked pauldron shields, segmented vambraces, plated tasset skirt, knee shields.
 * Identity: matte olive + sand over dark frame, safety-orange trim and visor, stencil numbering, webbing straps.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand } from './common';
import { Geo, Mat, Var, type Section } from '../kit';
import { Decal, bellows, boltRing, cable, label, lod, louvre, plate, ram, screws, servo, shellFront, shellSide, visor, ledRow, hazard } from '../detail';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE;

function dome(g: Geo, st: Array<[number, number, number]>, m: number, v = 0): void {
  const secs: Section[] = st.map(([y, rx, rz]) => ({ y, w: rx * 2, d: rz * 2, r: Math.min(rx, rz) * 0.55 }));
  g.loft(secs, { m, v, k: lod() >= 1 ? 3 : 2 });
}

/** webbing strap: thin dark band with stitched edge */
function strap(g: Geo, a: [number, number, number], b: [number, number, number], w: number, n: [number, number, number] = [0, 0, 1]): void {
  const mid: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const ang = Math.atan2(b[0] - a[0], b[1] - a[1]);
  g.box([w, len, 0.012], { p: mid, r: [0, 0, -ang], m: D, v: 1 }, 0.1);
  void n;
}

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  g.cyl(0.07, 0.08, neck + 0.12, 12, 0, { p: [0, -neck * 0.5 - 0.02, 0], m: D });
  g.cyl(0.1, 0.1, 0.03, 14, 0.005, { p: [0, 0, 0], m: M });
  // layered helmet: dark liner, sand lower shell, olive dome with rear neck guard
  shellSide(g, [[-d * 0.5, h * 0.05], [d * 0.44, h * 0.05], [d * 0.5, h * 0.52], [-d * 0.5, h * 0.7]], w * 0.82, { m: D, bevel: 0.012 });
  dome(g, [[h * 0.42, w * 0.44, d * 0.44], [h * 0.65, w * 0.52, d * 0.52], [h * 0.9, w * 0.46, d * 0.46], [h * 1.04, w * 0.28, d * 0.28]], P);
  shellSide(g, [[d * 0.1, h * 0.04], [d * 0.54, h * 0.1], [d * 0.54, h * 0.44], [d * 0.1, h * 0.5]], w * 0.76, { m: S, bevel: 0.014 });
  shellSide(g, [[-d * 0.46, h * 0.12], [-d * 0.58, h * 0.0], [-d * 0.58, h * 0.5], [-d * 0.46, h * 0.56]], w * 0.9, { m: P, bevel: 0.012 });
  // brim shield (kite point over the visor) + flat orange T visor
  shellFront(g, [[-w * 0.52, h * 0.7], [w * 0.52, h * 0.7], [w * 0.4, h * 0.6], [0, h * 0.5], [-w * 0.4, h * 0.6]], 0.03, { p: [0, 0, d * 0.5], m: P, bevel: 0.012 });
  visor(g, [0, h * 0.4, d * 0.52], w * 0.72, h * 0.11, { depth: 0.035 });
  visor(g, [0, h * 0.28, d * 0.52], w * 0.1, h * 0.24, { depth: 0.035 });
  g.both((gg, s) => {
    // cheek plates layered (two overlapping) + comm pod
    shellSide(gg, [[-d * 0.2, h * 0.08], [d * 0.36, h * 0.12], [d * 0.36, h * 0.5], [-d * 0.24, h * 0.56]], 0.04, { p: [s * (w * 0.46 + 0.01), 0, 0], m: P, bevel: 0.012 });
    shellSide(gg, [[-d * 0.3, h * 0.16], [d * 0.2, h * 0.2], [d * 0.2, h * 0.44], [-d * 0.34, h * 0.48]], 0.03, { p: [s * (w * 0.46 + 0.04), 0, 0], m: S, bevel: 0.01 });
    gg.rivets([s * (w * 0.46 + 0.06), h * 0.3, d * 0.08], [s * (w * 0.46 + 0.06), h * 0.3, -d * 0.2], [s, 0, 0], 3, 0.008);
    gg.cyl(0.032, 0.032, 0.05, 10, 0.004, { p: [s * (w * 0.46 + 0.08), h * 0.36, -d * 0.1], r: [0, 0, Math.PI / 2], m: M });
  });
  // monocular night-vision tube on a bracket (left), jaw strap, cheek vents, helmet-net straps
  g.box([0.05, 0.02, 0.06], { p: [-w * 0.2, h * 0.74, d * 0.52], m: D }, 0.3);
  g.cyl(0.03, 0.034, 0.1, 12, 0.004, { p: [-w * 0.2, h * 0.76, d * 0.58], r: [Math.PI / 2 - 0.2, 0, 0], m: D, bevelSeg: 1 });
  g.cyl(0.024, 0.024, 0.012, 12, 0, { p: [-w * 0.2, h * 0.785, d * 0.635], r: [Math.PI / 2 - 0.2, 0, 0], m: E, v: 1 });
  g.box([w * 0.78, 0.022, 0.01], { p: [0, h * 0.12, d * 0.555], m: D, v: 1 }, 0.1);
  g.both((gg, s) => {
    gg.grille(0.06, 0.09, 3, 0.016, { p: [s * (w * 0.5 + 0.0), h * 0.22, d * 0.12], r: [0, s * Math.PI / 2, 0], slatMat: M });
    gg.box([0.012, h * 0.5, 0.02], { p: [s * w * 0.2, h * 0.8, d * 0.3], r: [0.5, 0, s * -0.1], m: D, v: 1 }, 0.1);
  });
  // top rail and antenna mast
  g.box([0.026, 0.02, d * 0.64], { p: [0, h * 1.06, -d * 0.04], m: S }, 0.4);
  g.cyl(0.007, 0.01, 0.2, 5, 0, { p: [-w * 0.3, h + 0.1, -d * 0.3], r: [0.1, 0, 0.12], m: M });
  g.box([0.022, 0.026, 0.01], { p: [0, h * 0.7 - 0.0, d * 0.52], m: E }, 0.1);
  hazard(g, [w * 0.7, 0.014, 0.012], [0, h * 0.62, d * 0.5], { m: E });
  label(g, Decal.SHIELD, [0, h * 0.86, d * 0.34], w * 0.22, w * 0.11, [0, 0.5, 1], 0, P);
  label(g, Decal.N44, [w * 0.46 + 0.062, h * 0.32, d * 0.02], d * 0.3, d * 0.15, [1, 0, 0], 3, S);
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.4, d * 0.52], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  plate(g, [w * 0.4, h * 0.2, d * 0.5], 0.025, { p: [0, h * 0.1, 0], m: D });
  g.cyl(0.16, 0.19, 0.05, 16, 0.006, { p: [0, 0.015, 0], m: M, v: Var.A });
  shellSide(g, [[-d * 0.3, h * 0.08], [d * 0.28, h * 0.08], [d * 0.34, h * 0.5], [d * 0.3, h * 0.92], [-d * 0.34, h * 0.9], [-d * 0.36, h * 0.3]], w * 0.84, { m: D, bevel: 0.02 });
  // KITE SHIELD breastplate: wide top tapering to a point, three nested layers + orange rim
  const kite = (sx: number, top: number, bot: number): Array<[number, number]> => [[-w * 0.46 * sx, h * top], [w * 0.46 * sx, h * top], [w * 0.4 * sx, h * (top - 0.3)], [w * 0.0, h * bot], [-w * 0.4 * sx, h * (top - 0.3)]];
  shellFront(g, kite(1, 0.94, 0.1), 0.08, { p: [0, 0, d * 0.34], m: P, bevel: 0.02 });
  shellFront(g, kite(0.82, 0.86, 0.22), 0.05, { p: [0, 0, d * 0.4], m: S, bevel: 0.014 });
  shellFront(g, kite(0.6, 0.78, 0.34), 0.035, { p: [0, 0, d * 0.45], m: P, bevel: 0.012 });
  // orange chevron + central ridge
  hazard(g, [w * 0.5, 0.03, 0.012], [0, h * 0.58, d * 0.495], { m: E });
  g.box([0.022, h * 0.6, 0.03], { p: [0, h * 0.54, d * 0.485], m: M }, 0.4);
  ledRow(g, [-w * 0.1, h * 0.7, d * 0.5], [w * 0.1, h * 0.7, d * 0.5], 4, 0.014);
  label(g, Decal.SHIELD, [0, h * 0.4, d * 0.5], w * 0.22, w * 0.11, [0, 0, 1], 2, P);
  label(g, Decal.AEGIS, [-w * 0.2, h * 0.82, d * 0.5], w * 0.26, w * 0.13, [0, 0, 1], 1, P);
  label(g, Decal.N44, [w * 0.2, h * 0.82, d * 0.5], w * 0.16, w * 0.08, [0, 0, 1], 3, P);
  boltRing(g, [0, h * 0.7, d * 0.5], 0.0, 1, 0.01);
  screws(g, [-w * 0.34, h * 0.91, d * 0.5], [w * 0.34, h * 0.91, d * 0.5], [0, 0, 1], 6, 0.008);
  // webbing + pouches
  strap(g, [-w * 0.4, h * 0.9, d * 0.45], [-w * 0.16, h * 0.3, d * 0.5], 0.04);
  strap(g, [w * 0.4, h * 0.9, d * 0.45], [w * 0.16, h * 0.3, d * 0.5], 0.04);
  g.both((gg, s) => {
    plate(gg, [w * 0.1, h * 0.12, 0.05], 0.012, { p: [s * w * 0.3, h * 0.26, d * 0.5], m: S });
    // stacked pauldron shields (three overlapping curved plates) + hub
    for (let k = 0; k < 3; k++) shellSide(gg, [[-d * 0.42 + k * 0.01, shoulderY + 0.2 - k * 0.1], [d * 0.42 - k * 0.01, shoulderY + 0.2 - k * 0.1], [d * 0.46, shoulderY + 0.1 - k * 0.1], [-d * 0.46, shoulderY + 0.1 - k * 0.1]], 0.2 + k * 0.05, { p: [s * (shoulderX + 0.0 + k * 0.03), 0, 0], m: k === 1 ? S : P, bevel: 0.014 });
    gg.cyl(0.11, 0.11, 0.04, 14, 0.004, { p: [s * (shoulderX + 0.0), shoulderY - 0.02, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    plate(gg, [shoulderX - w * 0.32, 0.18, d * 0.5], 0.03, { p: [s * (w * 0.32 + (shoulderX - w * 0.32) * 0.5), shoulderY - 0.02, 0], m: S });
    louvre(gg, [s * w * 0.43, h * 0.4, d * 0.1], d * 0.3, h * 0.2, 3, { r: [0, s * Math.PI / 2, 0] });
    ram(gg, [s * w * 0.4, h * 0.12, -d * 0.24], [s * w * 0.46, h * 0.7, -d * 0.2], 0.022);
  });
  // back pack: radio box, antenna, sand shell
  shellFront(g, [[-w * 0.36, h * 0.2], [w * 0.36, h * 0.2], [w * 0.42, h * 0.9], [-w * 0.42, h * 0.9]], 0.08, { p: [0, 0, -d * 0.36], m: P, bevel: 0.02 });
  plate(g, [w * 0.4, h * 0.3, 0.1], 0.02, { p: [-w * 0.1, h * 0.5, -d * 0.45], m: S });
  g.grille(w * 0.3, h * 0.2, 4, 0.03, { p: [w * 0.18, h * 0.42, -d * 0.43], r: [0, Math.PI, 0], slatMat: M });
  g.cyl(0.008, 0.012, 0.3, 5, 0, { p: [-w * 0.28, h * 1.1, -d * 0.4], m: M });
  // slung kite shield: layered rim, boss, straps and a stencil
  {
    const kz = -d * 0.74;
    const kt = (sx: number): Array<[number, number]> => [[-w * 0.38 * sx, h * 1.04], [w * 0.38 * sx, h * 1.04], [w * 0.33 * sx, h * 0.76], [0, h * 0.34], [-w * 0.33 * sx, h * 0.76]];
    shellFront(g, kt(1), 0.04, { p: [0, 0, kz], m: S, bevel: 0.014 });
    shellFront(g, kt(0.84), 0.03, { p: [0, 0, kz - 0.012], m: P, bevel: 0.01 });
    g.cyl(0.07, 0.08, 0.05, 14, 0.008, { p: [0, h * 0.78, kz - 0.04], r: [Math.PI / 2, 0, 0], m: M, v: Var.A });
    g.cyl(0.03, 0.03, 0.03, 10, 0, { p: [0, h * 0.78, kz - 0.07], r: [Math.PI / 2, 0, 0], m: E, v: 1 });
    g.box([0.012, h * 0.5, 0.02], { p: [0, h * 0.7, kz - 0.03], m: M, v: Var.A }, 0.3);
    strap(g, [-w * 0.34, h * 0.92, kz + 0.02], [w * 0.0, h * 0.5, -d * 0.45], 0.035);
    strap(g, [w * 0.34, h * 0.92, kz + 0.02], [w * 0.0, h * 0.5, -d * 0.45], 0.035);
    label(g, Decal.AEGIS, [0, h * 0.92, kz - 0.032], w * 0.3, w * 0.15, [0, 0, -1], 1, P);
  }
  label(g, Decal.CAUTION, [0, h * 0.78, -d * 0.43], w * 0.2, w * 0.1, [0, 0, -1], 2, P);
  g.cyl(0.1, 0.12, 0.08, 14, 0.006, { p: [0, neckY - 0.02, 0], m: D });
  g.cyl(0.13, 0.13, 0.02, 16, 0, { p: [0, neckY + 0.03, 0], m: M });
  void bellows; void cable; void servo;
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.7, d * 0.5], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  shellSide(g, [[-pd * 0.46, -ph * 0.5], [pd * 0.44, -ph * 0.5], [pd * 0.5, ph * 0.5], [-pd * 0.46, ph * 0.5]], pw * 0.9, { m: D, bevel: 0.016 });
  // belt + tassets: overlapping plates in a skirt
  plate(g, [pw * 1.04, 0.07, pd * 1.04], 0.016, { p: [0, ph * 0.46, 0], m: S });
  plate(g, [pw * 0.22, 0.09, 0.03], 0.01, { p: [0, ph * 0.46, pd * 0.54], m: E });
  for (let k = 0; k < 3; k++) shellFront(g, [[-pw * (0.44 - k * 0.05), ph * 0.4 - k * ph * 0.26], [pw * (0.44 - k * 0.05), ph * 0.4 - k * ph * 0.26], [pw * (0.4 - k * 0.05), -ph * 0.1 - k * ph * 0.26], [-pw * (0.4 - k * 0.05), -ph * 0.1 - k * ph * 0.26]], 0.03, { p: [0, 0, pd * (0.5 - k * 0.02)], m: k % 2 ? S : P, bevel: 0.01 });
  g.both((gg, s) => {
    shellFront(gg, [[pw * 0.1, ph * 0.36], [pw * 0.5, ph * 0.3], [pw * 0.46, -ph * 0.7], [pw * 0.16, -ph * 0.56]], 0.03, { p: [0, 0, pd * 0.4], m: P, bevel: 0.01 });
    gg.cyl(0.1, 0.1, 0.04, 14, 0.004, { p: [s * (hipX + 0.07), -hipDrop, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    gg.rivets([s * pw * 0.4, ph * 0.52, pd * 0.4], [s * pw * 0.4, ph * 0.52, -pd * 0.3], [0, 1, 0], 3, 0.008);
  });
  g.cyl(0.11, 0.12, h + 0.02, 12, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, ph * 0.5 + h * 0.5, 0], 0.13, h * 0.8, 4, { m: S });
  g.sphere(0.12, { p: [0, h, 0], m: D, radial: 14, rings: 7 });
  g.cyl(0.16, 0.16, 0.025, 16, 0.004, { p: [0, h - 0.06, 0], m: M, v: Var.A });
  label(g, Decal.SERIAL, [0, ph * 0.0, -pd * 0.46 - 0.001], pw * 0.3, pw * 0.15, [0, 0, -1], 1, D);
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  u.sphere(0.105, { m: D, radial: 12, rings: 6 });
  // segmented vambrace rings (alternating olive / sand) around a dark core
  u.cyl(rU * 0.9, rU * 0.82, upper * 0.9, 12, 0, { p: [0, -upper * 0.5, 0], m: D });
  for (let k = 0; k < 4; k++) {
    const y = -upper * (0.16 + k * 0.18);
    u.cyl(rU * 1.25, rU * 1.2, upper * 0.15, lod() >= 1 ? 16 : 10, 0.01, { p: [0, y, 0], m: k % 2 ? S : P });
  }
  u.box([rU * 0.35, upper * 0.7, 0.03], { p: [0, -upper * 0.5, rU * 1.28], m: E }, 0.1);
  strap(u, [rU * 1.2, -upper * 0.2, 0], [rU * 1.2, -upper * 0.8, 0], 0.025);
  cable(u, [[-rU * 0.9, -0.07, -rU * 0.7], [-rU * 1.2, -upper * 0.5, -rU * 0.5], [-rU * 0.9, -upper + 0.07, -rU * 0.6]], 0.009, D);
  servo(u, [0, -upper, 0], 0.07, 0.19, { axis: 'x', m: D, cap: M, ribs: 2 });
  plate(u, [rU * 2.3, 0.1, rU * 2.3], 0.02, { p: [0, -upper + 0.08, 0], m: S });
  const f = new Geo();
  f.sphere(0.09, { m: D, radial: 12, rings: 6 });
  f.cyl(rF * 0.95, rF * 0.85, fore * 0.9, 12, 0, { p: [0, -fore * 0.5, 0], m: D });
  for (let k = 0; k < 3; k++) f.cyl(rF * (1.28 - k * 0.04), rF * (1.22 - k * 0.04), fore * 0.2, lod() >= 1 ? 16 : 10, 0.01, { p: [0, -fore * (0.2 + k * 0.22), 0], m: k % 2 ? S : P });
  // SHIELD-EDGE forearm guard (kite) on the outer side
  shellSide(f, [[-rF * 1.0, -0.06], [rF * 1.0, -0.06], [rF * 0.8, -fore * 0.7], [0, -fore * 0.96], [-rF * 0.8, -fore * 0.7]], 0.04, { p: [rF * 1.35, 0, 0], m: P, bevel: 0.012 });
  shellSide(f, [[-rF * 0.6, -fore * 0.14], [rF * 0.6, -fore * 0.14], [rF * 0.5, -fore * 0.6], [0, -fore * 0.78], [-rF * 0.5, -fore * 0.6]], 0.03, { p: [rF * 1.42, 0, 0], m: S, bevel: 0.01 });
  shellSide(f, [[-rF * 0.05, -fore * 0.2], [rF * 0.05, -fore * 0.2], [rF * 0.05, -fore * 0.62], [-rF * 0.05, -fore * 0.62]], 0.025, { p: [rF * 1.46, 0, 0], m: E, bevel: 0.002 });
  label(f, Decal.SHIELD, [rF * 1.46, -fore * 0.42, 0], rF * 0.9, rF * 0.45, [1, 0, 0], 1, S, { roll: Math.PI / 2 });
  plate(f, [rF * 2.1, 0.05, rF * 2.1], 0.012, { p: [0, -fore + 0.03, 0], m: S });
  hazard(f, [rF * 1.9, 0.02, 0.012], [0, -fore + 0.06, rF * 1.07], { m: E });
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const aegisHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.5, { m: D, radial: 10, rings: 5 });
    plate(g, [d.palmT * 0.9, d.palmLen * 0.84, d.palmW * 1.0], 0.016, { p: [0, -d.palmLen * 0.5, 0], m: D });
    // back-of-hand: layered shield plate (hex-kite) + orange stripe
    shellSide(g, [[-d.palmW * 0.5, -d.palmLen * 0.06], [d.palmW * 0.5, -d.palmLen * 0.06], [d.palmW * 0.56, -d.palmLen * 0.6], [0, -d.palmLen * 0.98], [-d.palmW * 0.56, -d.palmLen * 0.6]], d.palmT * 0.3, { p: [d.palmT * 0.6, 0, 0], m: P, bevel: 0.01 });
    shellSide(g, [[-d.palmW * 0.32, -d.palmLen * 0.16], [d.palmW * 0.32, -d.palmLen * 0.16], [d.palmW * 0.34, -d.palmLen * 0.55], [0, -d.palmLen * 0.82], [-d.palmW * 0.34, -d.palmLen * 0.55]], d.palmT * 0.3, { p: [d.palmT * 0.76, 0, 0], m: S, bevel: 0.008 });
    g.box([0.012, d.palmLen * 0.4, 0.014], { p: [d.palmT * 0.93, -d.palmLen * 0.45, 0], m: E }, 0.1);
    // a tiny shield per knuckle (overlapping kite plates on the knuckle line)
    for (let k = -1.5; k <= 1.5; k += 1) {
      shellSide(g, [[k * d.palmW * 0.26 - d.palmW * 0.16, -d.palmLen * 0.94], [k * d.palmW * 0.26 + d.palmW * 0.16, -d.palmLen * 0.94], [k * d.palmW * 0.26 + d.palmW * 0.12, -d.palmLen - 0.03], [k * d.palmW * 0.26, -d.palmLen - 0.06], [k * d.palmW * 0.26 - d.palmW * 0.12, -d.palmLen - 0.03]].map(([a, b]) => [b, a]) as Array<[number, number]>, d.palmT * 0.9, { p: [0, 0, 0], m: k % 2 ? S : P, bevel: 0.006 });
    }
    plate(g, [d.palmT * 1.05, 0.04, d.palmW * 1.1], 0.012, { p: [0, -d.palmLen, 0], m: M, v: Var.A });
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    plate(g, [t, len, w * 0.94], 0.01, { p: [0, -len / 2, 0], m: seg === 0 ? D : P, b: bone });
    if (seg === 1) plate(g, [t * 1.1, len * 0.4, w * 1.0], 0.006, { p: [0, -len * 0.7, 0], m: S, b: bone });
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, aegisHand);
  const d = part.dims;
  hand.sockets.device = [d.palmT * 0.76, -d.palmLen * 0.5, 0];
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.125, { m: D, radial: 12, rings: 6 });
  t.cyl(rT * 0.95, rT * 0.82, thigh * 0.8, 12, 0, { p: [0, -thigh * 0.45, 0], m: D });
  // layered thigh plates (stack of three) front + outer
  for (let k = 0; k < 3; k++) shellFront(t, [[-rT * (1.45 - k * 0.06), -0.1 - k * thigh * 0.22], [rT * (1.45 - k * 0.06), -0.1 - k * thigh * 0.22], [rT * (1.35 - k * 0.06), -0.2 - k * thigh * 0.22 - thigh * 0.2], [-rT * (1.35 - k * 0.06), -0.2 - k * thigh * 0.22 - thigh * 0.2]], rT * 0.5, { p: [0, 0, rT * 0.95], m: k % 2 ? S : P, bevel: 0.012 });
  shellSide(t, [[-rT * 1.0, -0.1], [rT * 1.0, -0.1], [rT * 0.9, -thigh * 0.75], [-rT * 0.9, -thigh * 0.75]], 0.04, { p: [rT * 1.2, 0, 0], m: P, bevel: 0.01 });
  t.box([0.012, thigh * 0.5, 0.012], { p: [rT * 1.24, -thigh * 0.4, rT * 0.1], m: E }, 0.1);
  servo(t, [0, -thigh, 0], 0.08, 0.22, { axis: 'x', m: D, cap: M, ribs: 2 });
  // KNEE SHIELD: round boss plate
  t.cyl(rT * 1.2, rT * 1.2, 0.05, 20, 0.008, { p: [0, -thigh + 0.02, rT * 1.0], r: [Math.PI / 2, 0, 0], m: P });
  t.cyl(rT * 0.8, rT * 0.8, 0.03, 20, 0.006, { p: [0, -thigh + 0.02, rT * 1.05], r: [Math.PI / 2, 0, 0], m: S });
  t.cyl(rT * 0.3, rT * 0.3, 0.03, 14, 0.004, { p: [0, -thigh + 0.02, rT * 1.1], r: [Math.PI / 2, 0, 0], m: E });
  label(t, Decal.N44, [rT * 1.24, -thigh * 0.4, 0], rT * 1.5, rT * 0.75, [1, 0, 0], 3, P, { roll: -Math.PI / 2 });
  // cargo pouch with flap + buckle on the outer thigh, a webbing strap over the tassets, bolt rows
  plate(t, [0.07, thigh * 0.22, rT * 1.3], 0.012, { p: [rT * 1.36, -thigh * 0.46, -rT * 0.2], m: S });
  plate(t, [0.08, thigh * 0.09, rT * 1.4], 0.01, { p: [rT * 1.38, -thigh * 0.36, -rT * 0.2], m: P });
  plate(t, [0.09, 0.04, 0.04], 0.008, { p: [rT * 1.4, -thigh * 0.36, -rT * 0.2], m: M, v: Var.A });
  strap(t, [rT * 0.55, -0.1, rT * 1.5], [rT * 0.55, -thigh * 0.72, rT * 1.5], 0.04);
  screws(t, [-rT * 1.1, -0.12, rT * 1.46], [rT * 1.1, -0.12, rT * 1.46], [0, 0, 1], 5, 0.008);
  louvre(t, [-rT * 1.5, -thigh * 0.34, 0.0], rT * 0.9, thigh * 0.16, 3, { r: [0, -Math.PI / 2, 0] });
  const s = new Geo();
  s.sphere(0.075, { m: D, radial: 12, rings: 6 });
  s.cyl(rS * 0.95, rS * 0.8, shin * 0.86, 12, 0, { p: [0, -shin * 0.48, 0], m: D });
  shellFront(s, [[-rS * 1.3, -0.04], [rS * 1.3, -0.04], [rS * 1.0, -shin * 0.82], [0, -shin * 0.9], [-rS * 1.0, -shin * 0.82]], rS * 0.7, { p: [0, 0, rS * 0.9], m: P, bevel: 0.014 });
  shellFront(s, [[-rS * 0.7, -shin * 0.18], [rS * 0.7, -shin * 0.18], [rS * 0.55, -shin * 0.66], [0, -shin * 0.74], [-rS * 0.55, -shin * 0.66]], rS * 0.4, { p: [0, 0, rS * 1.05], m: S, bevel: 0.01 });
  s.box([0.012, shin * 0.5, 0.012], { p: [0, -shin * 0.45, rS * 1.28], m: E }, 0.1);
  // greave ridge, cuff bands and side guards
  shellFront(s, [[-rS * 0.12, -shin * 0.08], [rS * 0.12, -shin * 0.08], [rS * 0.08, -shin * 0.84], [-rS * 0.08, -shin * 0.84]], 0.04, { p: [0, 0, rS * 1.3], m: M, v: Var.A, bevel: 0.008 });
  for (const y of [0.14, 0.7]) plate(s, [rS * 2.2, 0.05, rS * 2.1], 0.012, { p: [0, -shin * y, 0], m: S });
  s.both((gg, sd) => {
    plate(gg, [0.04, shin * 0.5, rS * 1.6], 0.01, { p: [sd * rS * 1.12, -shin * 0.45, 0], m: P });
    gg.rivets([sd * rS * 1.16, -shin * 0.25, rS * 0.5], [sd * rS * 1.16, -shin * 0.65, rS * 0.5], [sd, 0, 0], 3, 0.008);
  });
  plate(s, [rS * 2.1, 0.05, rS * 2.0], 0.012, { p: [0, -shin + 0.04, 0], m: S });
  s.sphere(0.058, { p: [0, -shin, 0], m: D, radial: 10, rings: 5 });
  const f = new Geo();
  f.sphere(0.065, { m: D, radial: 10, rings: 5 });
  shellSide(f, [[-footLen * 0.2, -footH + 0.0], [footLen * 0.8, -footH + 0.0], [footLen * 0.88, -footH * 0.5], [footLen * 0.5, footH * 0.15], [-footLen * 0.14, footH * 0.2]], footW * 0.94, { m: P, bevel: 0.014 });
  shellSide(f, [[-footLen * 0.2, -footH + 0.0], [footLen * 0.84, -footH + 0.0], [footLen * 0.84, -footH * 0.7], [-footLen * 0.2, -footH * 0.7]], footW * 1.0, { m: D, bevel: 0.008 });
  shellSide(f, [[footLen * 0.42, -footH * 0.2], [footLen * 0.84, -footH * 0.4], [footLen * 0.62, footH * 0.08]], footW * 0.7, { m: S, bevel: 0.008 });
  f.box([footW * 0.5, 0.012, footLen * 0.3], { p: [0, footH * 0.2, footLen * 0.2], m: E }, 0.1);
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62] },
  };
}

void ram; void visor; void screws;
