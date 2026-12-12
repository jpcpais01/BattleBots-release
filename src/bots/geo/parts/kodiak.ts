/**
 * KODIAK Heavy Industries: slab armor, thick chamfers, exposed hydraulics, hazard stripes, rivets.
 * Silhouette: wide boxy trapezoid torso, huge stepped pauldrons, short heavy limbs, big square fists with a hydraulic ram.
 * Identity: industrial yellow plate over gunmetal frame, hazard bands, paw stencil, "KODIAK" wordmark, tow-hook and ladder-rung details.
 */
import type { BuiltPart, HandStyle } from './common';
import { buildHand, hingeX } from './common';
import { Geo, Mat, Var } from '../kit';
import { Decal, bellows, boltRing, cable, fins, label, lens, louvre, nozzle, pin, plate, ram, screws, servo, visor, hazard, shellFront, shellSide } from '../detail';
import type { PartDef } from '../../data/types';

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE;

export function head(part: PartDef<'head'>): BuiltPart {
  const { height: h, width: w, depth: d, neck } = part.dims;
  const g = new Geo();
  // neck: dark column, bellows, collar
  g.cyl(0.08, 0.09, neck + 0.14, 12, 0, { p: [0, -neck * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, -neck * 0.5, 0], 0.095, neck + 0.04, 3);
  g.cyl(0.12, 0.12, 0.03, 14, 0.006, { p: [0, 0.0, 0], m: M, v: Var.A });
  // gunmetal skull core (jaw + back), then big yellow shells: side profile helmet with a heavy sloped brow
  shellSide(g, [[-d * 0.46, h * 0.04], [d * 0.42, h * 0.04], [d * 0.5, h * 0.28], [d * 0.5, h * 0.46], [d * 0.36, h * 0.74], [-d * 0.2, h * 0.9], [-d * 0.5, h * 0.7], [-d * 0.5, h * 0.3]], w * 0.9, { m: S, bevel: 0.02 });
  // jaw guard: front wedge with vented mouth
  shellSide(g, [[d * 0.1, h * 0.0], [d * 0.5, h * 0.02], [d * 0.56, h * 0.18], [d * 0.45, h * 0.34], [d * 0.1, h * 0.34]], w * 0.74, { m: S, bevel: 0.016 });
  g.grille(w * 0.46, h * 0.12, 4, 0.03, { p: [0, h * 0.15, d * 0.57], slatMat: M });
  // helmet shell: slanted forehead plate + side cheeks + top dome plates (yellow)
  shellSide(g, [[-d * 0.5, h * 0.62], [d * 0.28, h * 0.62], [d * 0.5, h * 0.52], [d * 0.58, h * 0.6], [d * 0.52, h * 0.78], [d * 0.1, h * 0.99], [-d * 0.34, h * 1.0], [-d * 0.52, h * 0.84]], w * 1.0, { m: P, bevel: 0.026 });
  shellSide(g, [[d * 0.5, h * 0.56], [d * 0.62, h * 0.58], [d * 0.56, h * 0.7], [d * 0.44, h * 0.62]], w * 1.06, { m: P, v: Var.A, bevel: 0.01 });
  // visor slit under the brow
  visor(g, [0, h * 0.44, d * 0.5], w * 0.8, h * 0.14, { depth: 0.05 });
  for (let k = -2; k <= 2; k++) g.box([0.012, h * 0.16, 0.014], { p: [k * w * 0.17, h * 0.44, d * 0.528], m: S }, 0.4);
  g.both((gg, s) => {
    // cheek plates + ear servo pods
    shellSide(gg, [[-d * 0.1, h * 0.1], [d * 0.34, h * 0.14], [d * 0.34, h * 0.44], [-d * 0.2, h * 0.54]], 0.05, { p: [s * (w * 0.5 + 0.015), 0, 0], m: P, bevel: 0.014 });
    servo(gg, [s * (w * 0.5 + 0.075), h * 0.32, -d * 0.1], 0.062, 0.1, { axis: 'x', m: D, ribs: 3 });
    gg.cyl(0.034, 0.034, 0.02, 10, 0, { p: [s * (w * 0.5 + 0.135), h * 0.32, -d * 0.1], r: [0, 0, Math.PI / 2], m: E, v: 1 });
    gg.rivets([s * (w * 0.5 + 0.045), h * 0.46, d * 0.22], [s * (w * 0.5 + 0.045), h * 0.46, -d * 0.0], [s, 0, 0], 3, 0.008);
    // roll cage bars + exhaust pods
    gg.box([0.028, 0.028, d * 0.78], { p: [s * w * 0.22, h * 1.0, -d * 0.04], m: S }, 0.4);
    gg.cyl(0.02, 0.02, h * 0.14, 8, 0, { p: [s * w * 0.22, h * 0.94, d * 0.32], m: S });
    gg.cyl(0.02, 0.02, h * 0.14, 8, 0, { p: [s * w * 0.22, h * 0.94, -d * 0.4], m: S });
    nozzle(gg, [s * w * 0.3, h * 0.94, -d * 0.46], [s * 0.2, 0.7, -0.7], 0.032, 0.07, { m: D });
  });
  g.box([0.032, 0.03, d * 0.56], { p: [0, h * 1.03, -d * 0.04], m: P, v: Var.A }, 0.4);
  g.cyl(0.012, 0.018, 0.14, 6, 0, { p: [w * 0.3, h + 0.07, -d * 0.2], r: [0.15, 0, -0.1], m: M });
  g.sphere(0.016, { p: [w * 0.33, h + 0.14, -d * 0.23], m: E, radial: 6, rings: 4 });
  // brow lamp pair, snorkel intake on one side, dented-plate bolt rows
  for (const x of [-1, 1]) {
    g.cyl(0.04, 0.045, 0.03, 12, 0.004, { p: [x * w * 0.36, h * 0.66, d * 0.58], r: [Math.PI / 2 - 0.25, 0, 0], m: D, bevelSeg: 1 });
    g.cyl(0.03, 0.03, 0.012, 12, 0, { p: [x * w * 0.36, h * 0.665, d * 0.6], r: [Math.PI / 2 - 0.25, 0, 0], m: E, v: 1 });
  }
  g.cyl(0.035, 0.04, h * 0.5, 8, 0, { p: [-w * 0.52, h * 0.74, -d * 0.25], r: [0, 0, 0.1], m: M, v: Var.A });
  g.cyl(0.05, 0.04, 0.05, 8, 0, { p: [-w * 0.52 - 0.02, h * 1.0, -d * 0.25], r: [0, 0, 0.1], m: D });
  g.rivets([-w * 0.4, h * 0.9, d * 0.33], [w * 0.4, h * 0.9, d * 0.33], [0, 0.3, 1], 6, 0.008, true);
  // stencils
  label(g, Decal.N07, [w * 0.5 + 0.043, h * 0.3, d * 0.08], d * 0.36, d * 0.18, [1, 0, 0], 0, P);
  label(g, Decal.PAW, [0, h * 0.8, d * 0.34], w * 0.2, w * 0.1, [0, 0.55, 1], 0, P);
  label(g, Decal.WARN, [-w * 0.5 - 0.043, h * 0.3, d * 0.08], d * 0.24, d * 0.12, [-1, 0, 0], 0, P);
  return { segments: { head: g.toGeometry() }, sockets: { visor: [0, h * 0.44, d * 0.52], top: [0, h, 0] } };
}

export function chest(part: PartDef<'chest'>): BuiltPart {
  const { width: w, height: h, depth: d, shoulderX, shoulderY, neckY } = part.dims;
  const g = new Geo();
  // ---- dark inner frame (visible through the gaps): waist skirt, ribcage, back struts
  plate(g, [w * 0.54, h * 0.26, d * 0.6], 0.03, { p: [0, h * 0.11, 0], m: D });
  g.cyl(0.18, 0.21, 0.05, 16, 0.006, { p: [0, 0.015, 0], m: M, v: Var.A });
  plate(g, [w * 0.72, h * 0.66, d * 0.62], 0.03, { p: [0, h * 0.54, 0], m: D });
  // gunmetal torso core, wide at the shoulders (side profile gives the barrel-chest wedge)
  shellSide(g, [[-d * 0.3, h * 0.08], [d * 0.28, h * 0.08], [d * 0.36, h * 0.5], [d * 0.34, h * 0.9], [-d * 0.1, h * 0.99], [-d * 0.38, h * 0.88], [-d * 0.38, h * 0.3]], w * 0.9, { m: S, bevel: 0.03 });
  // ---- FRONT ARMOUR: big yellow shells with panel gaps
  const ph = (x: number): number => x * w;
  const fz = d * 0.37 + 0.05 + 0.005;
  // left/right upper pec plates (angled wedge)
  g.both((gg, s) => {
    shellFront(gg, [[ph(0.045), h * 0.52], [ph(0.5), h * 0.58], [ph(0.52), h * 0.86], [ph(0.04), h * 0.88]], 0.1, { p: [s === 1 ? 0 : 0, 0, d * 0.37], m: P, bevel: 0.03 });
    shellFront(gg, [[ph(0.045), h * 0.28], [ph(0.34), h * 0.2], [ph(0.46), h * 0.5], [ph(0.045), h * 0.49]], 0.09, { p: [0, 0, d * 0.375], m: P, bevel: 0.026 });
    shellFront(gg, [[ph(0.05), h * 0.14], [ph(0.28), h * 0.12], [ph(0.32), h * 0.26], [ph(0.05), h * 0.27]], 0.085, { p: [0, 0, d * 0.38], m: P, v: Var.A, bevel: 0.02 });
    // side hydraulics
    ram(gg, [s * w * 0.44, h * 0.1, d * 0.28], [s * w * 0.49, h * 0.7, d * 0.22], 0.034, { hose: true });
    ram(gg, [s * w * 0.42, h * 0.12, -d * 0.26], [s * w * 0.48, h * 0.72, -d * 0.22], 0.034);
    for (let k = 0; k < 4; k++) gg.cyl(0.011, 0.011, d * 0.5, 6, 0, { p: [s * w * 0.51, h * 0.3 + k * h * 0.12, 0], r: [Math.PI / 2, 0, 0], m: M });
    // shoulder mount block + hub + bolt ring
    plate(gg, [shoulderX - w * 0.3, 0.22, d * 0.64], 0.04, { p: [s * (w * 0.3 + (shoulderX - w * 0.3) * 0.5), shoulderY, 0], m: S });
    hingeX(gg, [s * (shoulderX - 0.07), shoulderY, 0], 0.16, 0.14, D);
    gg.cyl(0.12, 0.12, 0.035, 14, 0.004, { p: [s * (shoulderX + 0.045), shoulderY, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    boltRing(gg, [s * (shoulderX + 0.065), shoulderY, 0], 0.095, 6, 0.01, [s, 0, 0]);
    // shoulder yoke slabs
    shellFront(gg, [[ph(0.3), h * 0.86], [ph(0.56), h * 0.84], [ph(0.6), h * 0.97], [ph(0.46), h * 1.02], [ph(0.3), h * 0.99]], d * 0.78, { p: [0, 0, 0], m: P, bevel: 0.03 });
    plate(gg, [0.3, 0.045, d * 0.8], 0.016, { p: [s * (shoulderX - 0.1), shoulderY + 0.2, 0], m: P, v: Var.A });
    // exhaust stacks with heat shields (back, top)
    gg.cyl(0.05, 0.055, 0.28, 10, 0.006, { p: [s * w * 0.2, h * 1.0, -d * 0.36], m: D });
    gg.cyl(0.062, 0.062, 0.1, 10, 0.006, { p: [s * w * 0.2, h * 0.9, -d * 0.36], m: S });
    nozzle(gg, [s * w * 0.2, h * 1.16, -d * 0.36], [0, 1, 0], 0.038, 0.05, { m: D });
    gg.torus(0.03, 0.007, { p: [s * w * 0.38, h * 1.0, d * 0.18], r: [Math.PI / 2, 0, 0], radial: 10, tube: 5, m: M });
  });
  // centre spine strip + reactor
  plate(g, [w * 0.14, h * 0.72, 0.1], 0.02, { p: [0, h * 0.56, d * 0.37], m: S });
  lens(g, [0, h * 0.64, fz + 0.012], 0.065, { glow: E });
  boltRing(g, [0, h * 0.64, fz + 0.005], 0.095, 6, 0.008);
  // collar yoke
  shellFront(g, [[-w * 0.3, h * 0.96], [w * 0.3, h * 0.96], [w * 0.22, h * 1.06], [-w * 0.22, h * 1.06]], d * 0.6, { m: S, bevel: 0.02 });
  hazard(g, [w * 0.88, 0.045, 0.02], [0, h * 0.895, d * 0.37 + 0.06], { m: P });
  screws(g, [-w * 0.34, h * 0.95, d * 0.42], [w * 0.34, h * 0.95, d * 0.42], [0, 0, 1], 7, 0.01);
  screws(g, [-w * 0.2, h * 0.225, d * 0.43], [w * 0.2, h * 0.225, d * 0.43], [0, 0, 1], 5, 0.01);
  label(g, Decal.KODIAK, [w * 0.27, h * 0.76, fz], w * 0.36, w * 0.18, [0, 0, 1], 0, P);
  label(g, Decal.N07, [-w * 0.27, h * 0.76, fz], w * 0.22, w * 0.11, [0, 0, 1], 0, P);
  label(g, Decal.WARN, [w * 0.2, h * 0.35, fz], w * 0.12, w * 0.06, [0, 0, 1], 0, P);
  label(g, Decal.BARCODE, [-w * 0.2, h * 0.36, fz], w * 0.18, w * 0.09, [0, 0, 1], 0, P);
  // ---- back: engine deck
  shellFront(g, [[-w * 0.4, h * 0.2], [w * 0.4, h * 0.2], [w * 0.46, h * 0.88], [-w * 0.46, h * 0.88]], 0.07, { p: [0, 0, -d * 0.36], m: S, bevel: 0.025 });
  g.grille(w * 0.34, h * 0.22, 5, 0.035, { p: [0, h * 0.4, -d * 0.4], r: [0, Math.PI, 0], slatMat: M });
  fins(g, [0, h * 0.66, -d * 0.4], w * 0.5, 0.09, 0.06, 9, M, { rot: [0, Math.PI, 0] });
  plate(g, [w * 0.84, 0.05, 0.085], 0.016, { p: [0, h * 0.28, -d * 0.375], m: P, v: Var.A });
  label(g, Decal.N07, [0, h * 0.82, -d * 0.4], w * 0.22, w * 0.11, [0, 0, -1], 0, S);
  // ---- engine deck dressing: yellow roll cage, fuel drums, radiator surround, stacks, tow hook (the back is on screen as often as the front)
  {
    const bz = -d * 0.43;
    g.both((gg, s) => {
      // roll-cage posts with gussets, foot plates and bolts
      gg.cyl(0.032, 0.032, h * 0.76, 10, 0.005, { p: [s * w * 0.41, h * 0.57, bz - 0.03], m: P });
      plate(gg, [0.1, 0.03, 0.1], 0.01, { p: [s * w * 0.41, h * 0.2, bz - 0.03], m: S });
      plate(gg, [0.1, 0.03, 0.1], 0.01, { p: [s * w * 0.41, h * 0.95, bz - 0.03], m: S });
      gg.cyl(0.02, 0.02, h * 0.5, 8, 0.003, { p: [s * w * 0.22, h * 0.6, bz - 0.03], r: [0, 0, -s * 0.32], m: M });
      // fuel drums with strap bands and filler caps
      gg.cyl(0.085, 0.085, w * 0.3, 14, 0.012, { p: [s * w * 0.2, h * 0.26, bz - 0.07], r: [0, 0, Math.PI / 2], m: P });
      for (const k of [-0.3, 0.3]) gg.cyl(0.092, 0.092, 0.028, 14, 0.004, { p: [s * (w * 0.2 + k * w * 0.3), h * 0.26, bz - 0.07], r: [0, 0, Math.PI / 2], m: S });
      gg.cyl(0.032, 0.032, 0.04, 8, 0.004, { p: [s * w * 0.2, h * 0.26 + 0.09, bz - 0.07], m: M, v: Var.A });
      // tall exhaust stack with heat shield and chrome cap
      gg.cyl(0.045, 0.05, h * 0.5, 10, 0.006, { p: [s * w * 0.28, h * 0.78, bz - 0.08], m: D });
      gg.cyl(0.062, 0.062, h * 0.2, 10, 0.006, { p: [s * w * 0.28, h * 0.68, bz - 0.08], m: S, v: Var.A });
      nozzle(gg, [s * w * 0.28, h * 1.04, bz - 0.08], [0, 1, 0], 0.045, 0.06, { m: M });
    });
    g.cyl(0.03, 0.03, w * 0.82, 10, 0.005, { p: [0, h * 0.95, bz - 0.03], r: [0, 0, Math.PI / 2], m: P });
    g.cyl(0.026, 0.026, w * 0.82, 10, 0.005, { p: [0, h * 0.46, bz - 0.03], r: [0, 0, Math.PI / 2], m: P });
    // radiator block framed in yellow, with a hazard header and a tow hook
    plate(g, [w * 0.5, h * 0.3, 0.06], 0.02, { p: [0, h * 0.7, bz - 0.01], m: D });
    plate(g, [w * 0.54, 0.035, 0.075], 0.012, { p: [0, h * 0.86, bz - 0.015], m: P, v: Var.A });
    plate(g, [w * 0.54, 0.03, 0.075], 0.012, { p: [0, h * 0.54, bz - 0.015], m: P });
    fins(g, [0, h * 0.7, bz - 0.055], w * 0.44, 0.2, 0.04, 11, M, { rot: [Math.PI / 2, 0, 0] });
    g.torus(0.045, 0.01, { p: [0, h * 0.12, bz - 0.04], r: [0, 0, 0], radial: 12, tube: 5, m: M, v: Var.A });
    plate(g, [0.12, 0.08, 0.05], 0.015, { p: [0, h * 0.16, bz - 0.03], m: S });
    ram(g, [-w * 0.12, h * 0.9, bz - 0.04], [-w * 0.12, h * 0.5, bz - 0.05], 0.024);
    ram(g, [w * 0.12, h * 0.9, bz - 0.04], [w * 0.12, h * 0.5, bz - 0.05], 0.024, { hose: true });
    label(g, Decal.KODIAK, [0, h * 0.34, bz - 0.0], w * 0.3, w * 0.15, [0, 0, -1], 1, S);
  }
  // neck socket
  g.cyl(0.13, 0.15, 0.09, 14, 0.008, { p: [0, neckY - 0.01, 0], m: D });
  g.cyl(0.135, 0.135, 0.02, 14, 0, { p: [0, neckY + 0.03, 0], m: M });
  return { segments: { chest: g.toGeometry() }, sockets: { reactor: [0, h * 0.64, d * 0.46], neck: [0, neckY, 0] } };
}

export function core(part: PartDef<'core'>): BuiltPart {
  const { height: h, pelvisW: pw, pelvisH: ph, pelvisD: pd, hipX, hipDrop } = part.dims;
  const g = new Geo();
  plate(g, [pw, ph, pd], 0.045, { m: S, taperBot: [0.82, 0.9] });
  // belt: wide plate with buckle + stencil, hazard skirt
  plate(g, [pw * 1.04, 0.055, pd * 1.04], 0.016, { p: [0, ph * 0.5, 0], m: P });
  plate(g, [pw * 0.8, ph * 0.5, 0.08], 0.02, { p: [0, ph * 0.1, pd * 0.5], m: P, v: Var.A });
  plate(g, [pw * 0.26, ph * 0.56, 0.1], 0.02, { p: [0, ph * 0.1, pd * 0.51], m: P });
  label(g, Decal.PAW, [0, ph * 0.1, pd * 0.562], pw * 0.2, pw * 0.1, [0, 0, 1], 0, P);
  plate(g, [pw * 0.4, ph * 0.5, 0.06], 0.02, { p: [0, -ph * 0.42, pd * 0.48], m: P, taperBot: [0.7, 1] });
  // waist column with bellows + spine ball
  g.cyl(0.13, 0.14, h + 0.02, 12, 0, { p: [0, ph * 0.4 + h * 0.5 - 0.02, 0], m: D });
  bellows(g, [0, ph * 0.5 + h * 0.5, 0], 0.15, h * 0.85, 5, { m: D });
  g.sphere(0.145, { p: [0, h, 0], m: D, radial: 14, rings: 7 });
  g.cyl(0.19, 0.19, 0.03, 16, 0.004, { p: [0, h - 0.07, 0], m: M, v: Var.A });
  g.both((gg, s) => {
    // hip fenders + big hubs
    plate(gg, [hipX * 0.92, 0.2, pd * 0.72], 0.035, { p: [s * hipX * 0.62, -ph * 0.25, 0], m: S });
    plate(gg, [hipX * 0.8, 0.06, pd * 0.76], 0.02, { p: [s * hipX * 0.66, -ph * 0.02, 0], m: P, v: Var.A });
    hingeX(gg, [s * hipX, -hipDrop, 0], 0.16, 0.16, D);
    gg.cyl(0.12, 0.12, 0.035, 14, 0.004, { p: [s * (hipX + 0.09), -hipDrop, 0], r: [0, 0, Math.PI / 2], m: M, v: Var.A });
    boltRing(gg, [s * (hipX + 0.11), -hipDrop, 0], 0.09, 6, 0.009, [s, 0, 0]);
    ram(gg, [s * pw * 0.44, -ph * 0.22, pd * 0.28], [s * pw * 0.46, ph * 0.5 + 0.15, pd * 0.2], 0.028);
    gg.rivets([s * pw * 0.36, ph * 0.5 + 0.03, pd * 0.4], [s * pw * 0.36, ph * 0.5 + 0.03, -pd * 0.3], [0, 1, 0], 4, 0.009);
  });
  // rear power block
  plate(g, [pw * 0.52, ph * 0.9, 0.12], 0.025, { p: [0, 0, -pd * 0.53], m: D });
  g.grille(pw * 0.3, ph * 0.5, 4, 0.03, { p: [0, 0, -pd * 0.6], r: [0, Math.PI, 0], slatMat: M });
  label(g, Decal.CAUTION, [0, ph * 0.42, -pd * 0.52], pw * 0.34, pw * 0.1, [0, 0, -1], 1, D);
  return { segments: { core: g.toGeometry() }, sockets: { spine: [0, h, 0] } };
}

export function arms(part: PartDef<'arms'>): BuiltPart {
  const { upper, fore, rU, rF } = part.dims;
  const u = new Geo();
  // shoulder hub
  u.sphere(0.12, { p: [0, 0, 0], m: D, radial: 14, rings: 7 });
  // pauldron: three stepped yellow slabs, hazard rim
  plate(u, [0.32, 0.12, 0.38], 0.04, { p: [0.09, 0.09, 0], m: P, taperBot: [0.86, 0.9] });
  plate(u, [0.34, 0.07, 0.4], 0.025, { p: [0.1, 0.17, 0], m: P });
  plate(u, [0.35, 0.04, 0.41], 0.014, { p: [0.1, 0.215, 0], m: P, v: Var.A });
  plate(u, [0.07, 0.22, 0.32], 0.02, { p: [0.265, 0.04, 0], m: S });
  u.rivets([0.04, 0.24, 0.17], [0.22, 0.24, 0.17], [0, 1, 0], 3, 0.01);
  u.rivets([0.04, 0.24, -0.17], [0.22, 0.24, -0.17], [0, 1, 0], 3, 0.01);
  label(u, Decal.N07, [0.1, 0.09, 0.2], 0.2, 0.1, [0, 0, 1], 0, P);
  // upper-arm barrel with armour shells and a pair of parallel rams
  u.cyl(rU * 1.05, rU * 0.95, upper * 0.78, 14, 0.02, { p: [0, -upper * 0.5, 0], m: S });
  plate(u, [0.075, upper * 0.6, rU * 1.9], 0.022, { p: [rU * 1.05, -upper * 0.46, 0], m: P });
  plate(u, [0.05, upper * 0.5, rU * 1.5], 0.018, { p: [-rU * 0.98, -upper * 0.46, 0], m: S });
  ram(u, [0.0, -0.07, rU * 1.0], [0.0, -upper + 0.06, rU * 1.05], 0.03, { hose: true });
  ram(u, [0.0, -0.08, -rU * 1.0], [0.0, -upper + 0.07, -rU * 1.05], 0.026);
  cable(u, [[rU * 0.9, -0.1, rU * 0.8], [rU * 1.2, -upper * 0.4, rU * 0.4], [rU * 1.0, -upper + 0.1, rU * 0.5]], 0.011);
  screws(u, [rU * 1.1, -upper * 0.22, rU * 0.95], [rU * 1.1, -upper * 0.7, rU * 0.95], [1, 0, 0], 4, 0.009);
  // elbow: hinge housing, servo, bolt ring
  hingeX(u, [0, -upper, 0], 0.12, 0.21, D);
  boltRing(u, [rU * 1.5 + 0.02, -upper, 0], 0.075, 6, 0.008, [1, 0, 0]);
  plate(u, [rU * 2.1, 0.07, rU * 2.1], 0.02, { p: [0, -upper + 0.1, 0], m: M, v: Var.A });
  const f = new Geo();
  hingeX(f, [0, 0, 0], 0.105, 0.19, D);
  f.cyl(rF * 0.85, rF * 1.0, 0.1, 12, 0, { p: [0, -0.08, 0], m: D });
  // gauntlet forearm: heavy block, taper to the wrist
  plate(f, [rF * 2.0, fore * 0.7, rF * 2.15], 0.035, { p: [0, -fore * 0.52, 0], m: S, taperBot: [1.22, 1.15] });
  plate(f, [rF * 0.6, fore * 0.62, rF * 2.35], 0.03, { p: [rF * 1.15, -fore * 0.52, 0], m: P, taperBot: [1.1, 1.1] });
  plate(f, [rF * 1.55, fore * 0.55, 0.065], 0.025, { p: [0, -fore * 0.5, rF * 1.22], m: P, taperBot: [1.15, 1] });
  plate(f, [rF * 1.55, fore * 0.1, 0.08], 0.02, { p: [0, -fore * 0.78, rF * 1.22], m: P, v: Var.A });
  plate(f, [rF * 1.1, fore * 0.45, 0.05], 0.02, { p: [-rF * 0.1, -fore * 0.5, -rF * 1.2], m: S });
  ram(f, [-rF * 0.75, -0.12, -rF * 1.05], [-rF * 0.75, -fore + 0.12, -rF * 1.12], 0.026);
  ram(f, [rF * 0.5, -0.16, rF * 1.28], [rF * 0.5, -fore * 0.7, rF * 1.34], 0.018);
  f.rivets([rF * 0.5, -fore * 0.28, rF * 1.26], [-rF * 0.5, -fore * 0.28, rF * 1.26], [0, 0, 1], 3, 0.009);
  label(f, Decal.HYDRAULIC, [rF * 1.46, -fore * 0.45, 0], rF * 2.0, rF * 0.7, [1, 0, 0], 0, P, { roll: Math.PI / 2 });
  label(f, Decal.CHEVRON, [0, -fore * 0.34, rF * 1.27], rF * 1.5, rF * 0.38, [0, 0, 1], 0, P);
  f.cyl(rF * 1.0, rF * 1.05, 0.08, 14, 0.01, { p: [0, -fore + 0.04, 0], m: S });
  f.cyl(rF * 1.08, rF * 1.08, 0.03, 14, 0, { p: [0, -fore + 0.06, 0], m: P, v: Var.A });
  return { segments: { upper: u.toGeometry(), fore: f.toGeometry() }, sockets: { elbow: [0, -upper, 0], wrist: [0, -fore, 0] } };
}

const kodiakHand: HandStyle = {
  palm(g, d) {
    g.sphere(d.palmT * 0.52, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
    plate(g, [d.palmT * 1.0, d.palmLen * 0.82, d.palmW * 1.02], 0.03, { p: [0, -d.palmLen * 0.5, 0], m: S, taperBot: [1.05, 1.05] });
    plate(g, [0.05, d.palmLen * 0.74, d.palmW * 1.1], 0.02, { p: [d.palmT * 0.6, -d.palmLen * 0.5, 0], m: P });
    plate(g, [0.052, d.palmLen * 0.18, d.palmW * 1.12], 0.012, { p: [d.palmT * 0.62, -d.palmLen * 0.22, 0], m: P, v: Var.A });
    plate(g, [d.palmT * 1.15, 0.055, d.palmW * 1.12], 0.02, { p: [0, -d.palmLen, 0], m: M, v: Var.A });
    // PISTON DEVICE: big hydraulic cylinder along the back of the hand, chrome ram ending in a knuckle pad
    g.cyl(0.042, 0.042, d.palmLen * 0.74, 12, 0.006, { p: [d.palmT * 0.9, -d.palmLen * 0.4, 0], m: D });
    g.cyl(0.05, 0.05, 0.03, 12, 0, { p: [d.palmT * 0.9, -d.palmLen * 0.12, 0], m: M });
    g.cyl(0.05, 0.05, 0.03, 12, 0, { p: [d.palmT * 0.9, -d.palmLen * 0.62, 0], m: M });
    g.cyl(0.022, 0.022, d.palmLen * 0.55, 8, 0, { p: [d.palmT * 0.9, -d.palmLen * 0.98, 0], m: M, v: Var.A });
    plate(g, [d.palmT * 1.5, 0.05, d.palmW * 1.12], 0.018, { p: [d.palmT * 0.34, -d.palmLen - 0.03, 0], m: P, v: Var.A });
    g.cyl(0.04, 0.04, 0.012, 10, 0, { p: [d.palmT * 0.9, -d.palmLen * 0.4, d.palmW * 0.0], r: [0, 0, 0], m: E, v: 1 });
    label(g, Decal.ARROWS, [d.palmT * 0.62 + 0.03, -d.palmLen * 0.5, 0], d.palmLen * 0.5, d.palmW * 0.3, [1, 0, 0], 0, P, { roll: -Math.PI / 2 });
  },
  finger(c) {
    const { g, len, w, t, seg, bone } = c;
    plate(g, [t, len, w * 0.94], 0.014, { p: [0, -len / 2, 0], m: seg === 0 ? S : P, b: bone });
    if (seg === 1) g.cbox([t * 0.4, len * 0.9, w * 0.8], 0.008, { p: [t * 0.6, -len / 2, 0], m: M, b: bone });
    else g.cbox([t * 1.06, len * 0.16, w * 0.98], 0.006, { p: [0, -len * 0.1, 0], m: D, b: bone });
  },
};

export function fists(part: PartDef<'fists'>): BuiltPart {
  const hand = buildHand(part, kodiakHand);
  const d = part.dims;
  hand.sockets.device = [d.palmT * 0.34, -d.palmLen - 0.06, 0];
  return { segments: {}, sockets: hand.sockets, hand };
}

export function legs(part: PartDef<'legs'>): BuiltPart {
  const { thigh, shin, footH, footLen, footW, rT, rS } = part.dims;
  const t = new Geo();
  t.sphere(0.15, { p: [0, 0, 0], m: D, radial: 14, rings: 7 });
  plate(t, [rT * 2.15, thigh * 0.78, rT * 2.1], 0.04, { p: [0, -thigh * 0.45, 0], m: S, taperBot: [0.78, 0.84] });
  plate(t, [rT * 0.5, thigh * 0.68, rT * 2.05], 0.03, { p: [rT * 1.08, -thigh * 0.43, 0], m: P, taperBot: [0.8, 0.9] });
  plate(t, [rT * 1.7, thigh * 0.3, 0.075], 0.03, { p: [0, -thigh * 0.3, rT * 1.06], m: P });
  plate(t, [rT * 1.5, thigh * 0.2, 0.065], 0.025, { p: [0, -thigh * 0.58, rT * 1.04], m: P, taperBot: [0.85, 1] });
  plate(t, [rT * 1.8, 0.05, 0.08], 0.015, { p: [0, -thigh * 0.12, rT * 1.07], m: P, v: Var.A });
  ram(t, [-rT * 0.7, -0.1, rT * 1.0], [-rT * 0.7, -thigh + 0.1, rT * 0.95], 0.032, { hose: true });
  ram(t, [rT * 0.7, -0.1, -rT * 1.0], [rT * 0.7, -thigh + 0.1, -rT * 0.95], 0.028);
  t.rivets([-rT * 0.6, -thigh * 0.45, rT * 1.1], [rT * 0.6, -thigh * 0.45, rT * 1.1], [0, 0, 1], 3, 0.009);
  // knee cap: big layered guard
  plate(t, [rT * 2.0, 0.16, 0.14], 0.045, { p: [0, -thigh + 0.02, rT * 0.98], m: P });
  plate(t, [rT * 1.5, 0.06, 0.15], 0.02, { p: [0, -thigh + 0.03, rT * 1.02], m: P, v: Var.A });
  hingeX(t, [0, -thigh, 0], 0.13, 0.28, D);
  boltRing(t, [rT * 1.5 + 0.02, -thigh, 0], 0.08, 6, 0.009, [1, 0, 0]);
  label(t, Decal.N07, [rT * 1.12, -thigh * 0.4, 0], rT * 1.5, rT * 0.7, [1, 0, 0], 0, P, { roll: -Math.PI / 2 });
  const s = new Geo();
  hingeX(s, [0, 0, 0], 0.11, 0.22, D);
  plate(s, [rS * 2.0, shin * 0.72, rS * 2.2], 0.035, { p: [0, -shin * 0.48, -0.01], m: S, taperBot: [0.82, 0.9] });
  plate(s, [rS * 1.55, shin * 0.65, 0.07], 0.03, { p: [0, -shin * 0.46, rS * 1.12], m: P, taperBot: [0.85, 1] });
  plate(s, [rS * 1.6, 0.05, 0.085], 0.015, { p: [0, -shin * 0.2, rS * 1.14], m: P, v: Var.A });
  plate(s, [0.06, shin * 0.55, rS * 1.9], 0.02, { p: [rS * 1.07, -shin * 0.46, 0], m: P });
  label(s, Decal.CHEVRON, [0, -shin * 0.5, rS * 1.16], rS * 1.4, rS * 0.36, [0, 0, 1], 0, P);
  ram(s, [0, -0.1, -rS * 1.15], [0, -shin + 0.12, -rS * 1.2], 0.032, { hose: true });
  // stomp piston: big ram down the back of the shin to a heel pad
  g_cyl_stomp(s, shin, rS);
  plate(s, [rS * 2.3, 0.1, rS * 2.2], 0.03, { p: [0, -shin + 0.05, 0], m: D });
  hingeX(s, [0, -shin, 0], 0.09, 0.2, D);
  const f = new Geo();
  f.sphere(0.09, { p: [0, 0, 0], m: D, radial: 10, rings: 5 });
  plate(f, [footW, footH + 0.03, footLen * 0.82], 0.035, { p: [0, -footH * 0.5 + 0.02, footLen * 0.18], m: S, taper: [0.92, 0.9] });
  plate(f, [footW * 0.92, 0.07, footLen * 0.36], 0.025, { p: [0, -footH * 0.32, footLen * 0.58], m: P, v: Var.A });
  plate(f, [footW * 1.02, 0.05, footLen * 1.02], 0.02, { p: [0, -footH + 0.025, footLen * 0.2], m: D });
  for (let k = 0; k < 6; k++) f.box([footW * 1.04, 0.012, 0.02], { p: [0, -footH + 0.0, footLen * (-0.08 + k * 0.09)], m: S }, 0.2);
  plate(f, [footW * 0.8, footH * 0.74, 0.1], 0.025, { p: [0, -footH * 0.3, -footLen * 0.24], m: P });
  plate(f, [footW * 0.62, 0.05, footLen * 0.5], 0.02, { p: [0, 0.03, footLen * 0.12], m: P });
  f.rivets([-footW * 0.3, 0.05, footLen * 0.38], [footW * 0.3, 0.05, footLen * 0.38], [0, 1, 0], 3, 0.009);
  return {
    segments: { thigh: t.toGeometry(), shin: s.toGeometry(), foot: f.toGeometry() },
    sockets: { knee: [0, -thigh, 0], ankle: [0, -shin, 0], sole: [0, -footH, footLen * 0.2], toe: [0, -footH * 0.5, footLen * 0.62] },
  };
}

function g_cyl_stomp(s: Geo, shin: number, rS: number): void {
  s.cyl(0.04, 0.04, shin * 0.4, 12, 0.006, { p: [rS * 0.8, -shin * 0.42, -rS * 1.0], m: D });
  s.cyl(0.021, 0.021, shin * 0.36, 8, 0, { p: [rS * 0.8, -shin * 0.78, -rS * 1.0], m: M, v: Var.A });
  s.cyl(0.03, 0.03, 0.02, 10, 0, { p: [rS * 0.8, -shin * 0.42, -rS * 1.0], m: E, v: 1 });
  void louvre; void pin;
}
