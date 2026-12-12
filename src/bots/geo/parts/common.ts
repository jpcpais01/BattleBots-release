import type { BufferGeometry } from 'three';
import type { FistDims, PartDef } from '../../data/types';
import { Geo, Mat, mv, roundProfile, type V3, Var } from '../kit';

/** Output of every part builder. Geometries are in joint-local space, LEFT side (+X outward). */
export interface BuiltPart {
  /** rigid segments by name (one merged mesh each): head | chest | core | upper,fore | thigh,shin,foot */
  segments: Record<string, BufferGeometry>;
  /** named attach points (segment-local) */
  sockets: Record<string, V3>;
  /** fists only: skinned hand + bone layout */
  hand?: HandOut;
}

export interface BoneDef {
  name: string;
  /** index into the bone list, -1 = the hand joint itself (palm) */
  parent: number;
  /** rest position relative to parent (hand local space, left hand) */
  pos: V3;
}

export interface HandOut {
  geometry: BufferGeometry;
  /** index 0 is the palm (== hand joint); bones are [palm, thumb0, thumb1, index0, index1, middle0, middle1, ring0, ring1] */
  bones: BoneDef[];
  sockets: Record<string, V3>;
}

export type PartBuilder<S extends PartDef['slot']> = (part: PartDef<S>) => BuiltPart;

export const DIGITS = ['thumb', 'index', 'middle', 'ring'] as const;
export type Digit = (typeof DIGITS)[number];

export interface FingerCtx {
  g: Geo;
  d: FistDims;
  digit: Digit;
  seg: 0 | 1;
  /** bone index for this segment */
  bone: number;
  len: number;
  /** finger width (x depth `t`, z width `w`) */
  w: number;
  t: number;
}

export interface HandStyle {
  /** build palm + back-of-hand decoration into bone 0 */
  palm(g: Geo, d: FistDims): void;
  /** build one finger segment centered at origin, extending -Y by ctx.len (already inside the bone frame) */
  finger(c: FingerCtx): void;
  /** where the strike point is (hand local) */
  strike?: V3;
}

/**
 * Shared articulated-hand builder. Digits: thumb, index, middle, ring (= ring+pinky group); two
 * segments each. All finger bones rest straight along -Y; the rig poses them (fist/open/point/...).
 * One SkinnedMesh per hand => one draw call, rigid single-bone weights.
 */
export function buildHand(part: PartDef<'fists'>, style: HandStyle): HandOut {
  const d = part.dims;
  const g = new Geo(true);
  style.palm(g, d);

  const bones: BoneDef[] = [{ name: 'palm', parent: -1, pos: [0, 0, 0] }];
  const layout: Array<{ digit: Digit; base: V3; len: number; w: number; t: number }> = [
    { digit: 'thumb', base: [-d.palmT * 0.34, -d.palmLen * 0.34, d.palmW * 0.5], len: d.finger * 0.8, w: d.palmW * 0.27, t: d.palmT * 0.62 },
    { digit: 'index', base: [0, -d.palmLen, d.palmW * 0.36], len: d.finger, w: d.palmW * 0.235, t: d.palmT * 0.62 },
    { digit: 'middle', base: [0, -d.palmLen, d.palmW * 0.115], len: d.finger * 1.07, w: d.palmW * 0.245, t: d.palmT * 0.62 },
    { digit: 'ring', base: [0, -d.palmLen, -d.palmW * 0.235], len: d.finger * 0.9, w: d.palmW * 0.46, t: d.palmT * 0.62 },
  ];
  const sockets: Record<string, V3> = { strike: style.strike ?? [d.palmT * -0.3, -d.palmLen - d.finger * 0.35, 0.05], wrist: [0, 0, 0] };
  for (const L of layout) {
    const l0 = L.len * 0.56, l1 = L.len * 0.44;
    const b0 = bones.length;
    bones.push({ name: `${L.digit}0`, parent: 0, pos: L.base });
    bones.push({ name: `${L.digit}1`, parent: b0, pos: [0, -l0, 0] });
    g.group({ p: L.base }, (gg) => {
      gg.group({ p: [0, 0, 0] }, (g0) => style.finger({ g: g0, d, digit: L.digit, seg: 0, bone: b0, len: l0, w: L.w, t: L.t }));
      gg.group({ p: [0, -l0, 0] }, (g1) => style.finger({ g: g1, d, digit: L.digit, seg: 1, bone: b0 + 1, len: l1, w: L.w * 0.94, t: L.t * 0.94 }));
    });
  }
  return { geometry: g.toGeometry(), bones, sockets };
}

// ---------- small shared decorations ------------------------------------------------------------

/** Joint housing along X (hinge axis): cylinder + end caps. */
export function hingeX(g: Geo, p: V3, r: number, len: number, mat = Mat.DARK): void {
  g.cyl(r, r, len, 16, r * 0.12, { p, r: [0, 0, Math.PI / 2], m: mat, bevelSeg: 1 });
  for (const s of [-1, 1]) g.cyl(r * 0.62, r * 0.62, len * 0.1, 14, 0.004, { p: [p[0] + s * len * 0.52, p[1], p[2]], r: [0, 0, Math.PI / 2], m: Mat.METAL, v: Var.A });
}

/** Ball joint sphere with a collar ring. */
export function ballJoint(g: Geo, p: V3, r: number, mat = Mat.DARK): void {
  g.sphere(r, { p, m: mat, radial: 16, rings: 8 });
}

/** A ring (torus-ish band) around the Y axis at height y. */
export function band(g: Geo, y: number, r: number, h: number, mat: number = Mat.METAL, v = 0): void {
  g.cyl(r, r, h, 20, Math.min(h * 0.3, 0.006), { p: [0, y, 0], m: mat, v, bevelSeg: 1 });
}

/** Turned part from a filleted profile (nozzles, lamps, caps, cones). */
export function turned(g: Geo, pts: Array<[number, number, number?]>, rad: number, radial: number, o: Parameters<Geo['lathe']>[2] = {}): void {
  g.lathe(roundProfile(pts, rad, 3), radial, o);
}

export const mat = mv;
