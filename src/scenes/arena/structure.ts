import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { Geo, Mat, quatFromY, Var, type LP, type V3 } from '../../bots/geo/kit';
import { Color } from 'three';
import type { TierSpec } from './crowd';
import { washOf, type ArenaTheme } from './themes';
import { Ring } from './ringMaterial';
import { STRIP_CELLS } from './signage';

/** Octagon dimensions (metres). Edges face the +/-X and +/-Z axes. */
export const ARENA = {
  /** playable floor apothem */
  floorA: 5.05,
  /** inner face of the padded wall */
  wallA: 4.95,
  wallT: 0.34,
  /** raised platform outer apothem */
  platA: 5.75,
  /** media barrier */
  barrierA: 7.7,
  tierA0: 9.4,
  tierD: 0.9,
  tierN: 8,
  /** height of one bleacher step; the cross-over aisle (extra width + height) sits in front of this row */
  riser: 0.32,
  crossRow: 4,
  crossGap: 0.55,
  crossRise: 0.8,
  /** y of the outer apron floor (platform skirt height below the ring floor) */
  apronY: -0.5,
  trussA: 6.2,
  trussY: 8.6,
  backA: 18.4,
};

export const C8 = Math.cos(Math.PI / 8);
export const T8 = Math.tan(Math.PI / 8);
const HP = Math.PI / 2;

/** whole LED panels (cells of the sponsor strip, ~4:1) that fit along one octagon edge of a ribbon ring */
export function ribbonCells(apothem: number, h: number): number {
  return Math.max(1, Math.round((2 * apothem * T8) / (h * 4)));
}

const P = Mat.PRIMARY, S = Mat.SECONDARY, M = Mat.METAL, D = Mat.DARK, E = Mat.EMISSIVE;

/** run `fn` once per octagon edge in a frame where +X runs along the edge and +Z points outwards. */
function eachEdge(g: Geo, apothem: number, fn: (g: Geo, len: number, k: number) => void): void {
  for (let k = 0; k < 8; k++) {
    const th = k * (Math.PI / 4);
    g.group({ p: [Math.cos(th) * apothem, 0, Math.sin(th) * apothem], r: [0, HP - th, 0] }, (gg) => fn(gg, 2 * apothem * T8, k));
  }
}

/** run `fn` at each octagon vertex (angle (k+.5)*45deg), frame rotated like the edges */
function eachVertex(g: Geo, apothem: number, fn: (g: Geo, k: number) => void): void {
  for (let k = 0; k < 8; k++) {
    const th = (k + 0.5) * (Math.PI / 4);
    const r = apothem / C8;
    g.group({ p: [Math.cos(th) * r, 0, Math.sin(th) * r], r: [0, HP - th, 0] }, (gg) => fn(gg, k));
  }
}

/** thin rod between two points */
function rod(g: Geo, a: V3, b: V3, r: number, m: number = D, v = 0): void {
  const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  g.cyl(r, r, len, 6, 0, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q: quatFromY(d.normalize()), m, v, capTop: false, capBot: false });
}

export interface ArenaGeometry {
  structure: BufferGeometry;
  /** the ring (wall pads, corner posts, apron skirt, polycarbonate frame): its own procedural material */
  ring: BufferGeometry;
  led: BufferGeometry;
  screens: BufferGeometry;
  cones: BufferGeometry;
  pools: BufferGeometry;
  /** sponsor LED ribbons (scrolled by the ribbon shader) */
  ribbons: BufferGeometry;
  /** faint energy barrier above the ring wall */
  barrier: BufferGeometry;
  tiers: TierSpec[];
  spots: Array<{ pos: Vector3; target: Vector3; tint: Color }>;
  /** index count of the floor pools belonging to the first n beams (pools are drawn only for beams that are drawn) */
  poolIndexCount(n: number): number;
  /** index count of one cone (to limit how many beams are drawn per tier) */
  coneIndexPerBeam: number;
  beamCount: number;
}

export function buildArenaGeometry(theme: ArenaTheme): ArenaGeometry {
  const A = ARENA;
  const g = new Geo(); // architecture (hard-surface bot shader)
  const rg = new Geo(); // the ring (bespoke ring material, see ringMaterial.ts)
  const led = new Geo(); // emissive strips (LED shader, kind in the variant)

  // ---- sponsor ribbons + energy barrier (plain quads, animated in their own shaders) ------------------------
  const rp: number[] = [], ruv: number[] = [], rinfo: number[] = [], ridx: number[] = [];
  /**
   * One ribbon quad per octagon edge. The sponsor strip is a row of equal "cells" (one logo centred in each, see signage.ts), so every
   * edge gets a whole number of cells and the quad ends (the octagon corners, hidden behind the posts) always fall in the gap between two
   * logos: u = (k * cells + fraction * cells + offset) / STRIP_CELLS. aInfo = (scroll direction, gain, edge index, fraction along the edge).
   */
  const ribbonRing = (apothem: number, yMid: number, h: number, speed: number, gain: number, seed: number): void => {
    const L = 2 * apothem * T8;
    const cells = ribbonCells(apothem, h);
    for (let k = 0; k < 8; k++) {
      const th = k * (Math.PI / 4);
      const trim = 0.07;
      const len = L * (1 - trim);
      const cx = Math.cos(th) * apothem, cz = Math.sin(th) * apothem;
      const tx = -Math.sin(th), tz = Math.cos(th);
      const base = rp.length / 3;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        rp.push(cx + tx * sx * len * 0.5, yMid + sy * h * 0.5, cz + tz * sx * len * 0.5);
        const f = 0.5 + sx * (1 - trim) * 0.5;
        ruv.push((k * cells + f * cells + seed * 3) / STRIP_CELLS, sy * 0.5 + 0.5);
        rinfo.push(speed, gain, k, f);
      }
      ridx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  const bp: number[] = [], buv: number[] = [], bidx: number[] = [];
  const barrierRing = (apothem: number, y0: number, y1: number): void => {
    for (let k = 0; k < 8; k++) {
      const th = k * (Math.PI / 4);
      const len = 2 * apothem * T8;
      const cx = Math.cos(th) * apothem, cz = Math.sin(th) * apothem;
      const tx = -Math.sin(th), tz = Math.cos(th);
      const base = bp.length / 3;
      for (const [sx, sy] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
        bp.push(cx + tx * sx * len * 0.5, y0 + sy * (y1 - y0), cz + tz * sx * len * 0.5);
        buv.push((sx * len * 0.5 + len * 0.5 + k * 1.3), sy);
      }
      bidx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };

  // ---- raised ring platform + padded walls (ring material) -------------------------------------------------------------------
  const platV = A.platA / C8;
  rg.cyl(platV, platV * 1.0, 0.5 - 0.012, 8, 0.03, { p: [0, -0.25 - 0.006, 0], r: [0, Math.PI / 8, 0], m: Ring.RUBBER, facet: true, bevelSeg: 1 });
  rg.cyl(platV * 0.99, platV * 0.99, 0.05, 8, 0.012, { p: [0, -0.04, 0], r: [0, Math.PI / 8, 0], m: Ring.STEEL, facet: true, bevelSeg: 1, e: 0.2 });
  // apron skirt: diamond-quilted vinyl panels between steel stiles, a kick plate and a lip at the top
  eachEdge(rg, A.platA + 0.01, (gg, len) => {
    gg.cbox([len * 0.985, 0.27, 0.05], 0.02, { p: [0, -0.22, 0.02], m: Ring.QUILT, v: 0 });
    gg.cbox([len * 0.99, 0.045, 0.075], 0.012, { p: [0, -0.07, 0.025], m: Ring.STEEL });
    gg.cbox([len * 0.99, 0.03, 0.07], 0.01, { p: [0, -0.36, 0.025], m: Ring.STEEL });
    for (let i = 0; i < 5; i++) {
      const x = -len * 0.45 + i * (len * 0.9) / 4;
      gg.cbox([0.06, 0.34, 0.075], 0.014, { p: [x, -0.215, 0.025], m: Ring.STEEL });
      gg.box([0.024, 0.024, 0.01], { p: [x, -0.12, 0.066], m: Ring.CHROME });
      gg.box([0.024, 0.024, 0.01], { p: [x, -0.31, 0.066], m: Ring.CHROME });
    }
  });

  const wallC = A.wallA + A.wallT / 2;
  // the wall's sponsor ribbon is cut into `wallCells` LED panels per edge; the steel stiles stand exactly on the panel boundaries (so no
  // logo is ever split by one) and the padded panels below are two per LED panel, so every stile has a pad seam under it
  const wallCells = ribbonCells(A.wallA - 0.004, 0.36);
  const wallRibL = 2 * (A.wallA - 0.004) * T8;
  eachEdge(rg, wallC, (gg, len) => {
    gg.cbox([len + 0.14, 0.16, A.wallT + 0.12], 0.025, { p: [0, 0.08, 0], m: Ring.RUBBER });
    // lower padded panels (rounded, quilted-looking, stitched in the shader)
    const n = wallCells * 2;
    const pw = (len - 0.05) / n;
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + 0.025 + pw * (i + 0.5);
      gg.rbox([pw - 0.06, 0.36, A.wallT], 0.085, 2, { p: [x, 0.35, 0], m: Ring.PAD, v: i % 2 ? 1 : 0 });
      // buckle plate on the inner face, a bolt each side
      gg.box([0.2, 0.05, 0.02], { p: [x, 0.35, -A.wallT * 0.5 - 0.006], m: Ring.CHROME });
    }
    // recessed ribbon bay (the sponsor ribbon quad floats on its inner face) + a top cap rail
    gg.cbox([len * 0.985, 0.4, A.wallT * 0.86], 0.02, { p: [0, 0.71, A.wallT * 0.03], m: Ring.RUBBER });
    gg.cbox([len, 0.06, A.wallT + 0.03], 0.015, { p: [0, 0.54, 0], m: Ring.CHROME });
    gg.cbox([len + 0.08, 0.12, A.wallT + 0.1], 0.035, { p: [0, 0.99, 0], m: Ring.STEEL });
    gg.cbox([len * 0.94, 0.04, 0.05], 0.01, { p: [0, 1.1, -A.wallT * 0.22], m: Ring.STEEL });
    // under-rail grille + bolts on every stile
    for (let i = 0; i <= n; i++) {
      if (i % 2 === 0) {
        const xs = (i / 2 / wallCells - 0.5) * wallRibL;     // LED panel boundary (the ends sit behind the corner posts)
        gg.box([0.07, 0.4, A.wallT + 0.02], { p: [xs, 0.71, 0], m: Ring.STEEL }, 0.15);
        gg.box([0.026, 0.026, 0.012], { p: [xs, 0.9, -A.wallT * 0.5 - 0.016], m: Ring.CHROME });
        gg.box([0.026, 0.026, 0.012], { p: [xs, 0.52, -A.wallT * 0.5 - 0.016], m: Ring.CHROME });
      }
    }
    // polycarbonate frame above the wall: only the low bottom rail is geometry (a solid top rail / stanchions would block the broadcast
    // cameras that look over the wall); the panel seams and the lit top bevel are drawn in the barrier shader
    gg.cbox([len, 0.05, 0.07], 0.01, { p: [0, 1.13, -0.1], m: Ring.STEEL });
  });
  const postTeam = (k: number): number => (k === 3 || k === 4 ? 2 : k === 7 || k === 0 ? 3 : 1);
  eachVertex(rg, wallC, (gg, k) => {
    // corner pad: thick padded sleeve in the team colour (red west, blue east, neutral elsewhere), ratchet straps with chrome buckles
    // and a turnbuckle bar on the ring-facing side
    gg.cyl(0.2, 0.225, 1.2, 12, 0.02, { p: [0, 0.72, 0], m: Ring.POST, v: postTeam(k) === 1 ? 0 : postTeam(k), bevelSeg: 1 });
    for (const yy of [0.34, 0.74, 1.14]) {
      gg.cyl(0.222, 0.222, 0.04, 12, 0, { p: [0, yy, 0], m: Ring.STEEL });
      gg.box([0.075, 0.09, 0.035], { p: [0, yy, -0.232], m: Ring.CHROME });
    }
    // padded dome cap (smooth lathe, stitched ring + button in the post shader) on a thin steel collar
    gg.cyl(0.236, 0.236, 0.045, 14, 0, { p: [0, 1.335, 0], m: Ring.STEEL, e: 0.2 });
    const dome: LP[] = [{ r: 0.236, y: 1.355, e: 0 }, { r: 0.232, y: 1.385, e: 0 }, { r: 0.22, y: 1.41, e: 0 }];
    for (const f of [0.17, 0.12, 0.065, 0]) dome.push({ r: 0.2 * f / 0.17 * 0.85, y: 1.41 + 0.072 * Math.sqrt(Math.max(0, 1 - (f / 0.17) ** 2)), e: 0 });
    gg.lathe(dome, 14, { p: [0, 0, 0], m: Ring.POST, v: postTeam(k) === 1 ? 0 : postTeam(k) });
    gg.cyl(0.25, 0.27, 0.16, 12, 0, { p: [0, 0.07, 0], m: Ring.RUBBER });
    // turnbuckle: a steel bar up the inner face with two chrome barrels
    gg.cyl(0.011, 0.011, 0.86, 6, 0, { p: [0, 0.74, -0.215], m: Ring.STEEL, facet: true });
    for (const yy of [0.5, 0.98]) gg.cyl(0.024, 0.024, 0.1, 6, 0, { p: [0, yy, -0.215], m: Ring.CHROME, facet: true });
    // barrier mast above the corner pad
    gg.cyl(0.07, 0.09, 0.95, 10, 0, { p: [0, 1.82, 0], m: Ring.STEEL });
    for (const yy of [1.62, 2.0]) gg.cyl(0.092, 0.092, 0.03, 12, 0, { p: [0, yy, 0], m: Ring.CHROME });
    // beacon head: chrome collar, dark cup, a domed lens (lit in the LED pass) and a small cap
    gg.cyl(0.1, 0.08, 0.05, 12, 0, { p: [0, 2.315, 0], m: Ring.CHROME });
    gg.cyl(0.105, 0.1, 0.07, 12, 0, { p: [0, 2.375, 0], m: Ring.STEEL });
    gg.cyl(0.03, 0.06, 0.04, 10, 0, { p: [0, 2.5, 0], m: Ring.CHROME });
  });
  eachVertex(led, wallC, (gg, k) => {
    // the two corners behind each fighter wear a team colour (red west, blue east): glowing bands round the padded post
    const team = k === 3 || k === 4 ? 4 : k === 7 || k === 0 ? 5 : 0;
    if (team) {
      gg.cyl(0.228, 0.228, 0.05, 12, 0, { p: [0, 0.54, 0], m: E, v: team, facet: true });
      gg.cyl(0.228, 0.228, 0.05, 12, 0, { p: [0, 0.94, 0], m: E, v: team, facet: true });
    }
    // glowing ring on the pad dome + the beacon lens (kind 7: shaded dome, hot core, fresnel rim)
    gg.torus(0.122, 0.006, { p: [0, 1.462, 0], m: E, v: team || 2, radial: 16, tube: 3 });
    gg.sphere(0.075, { p: [0, 2.435, 0], s: [1, 0.85, 1], m: E, v: 7, radial: 12, rings: 6 });
    gg.box([0.035, 0.8, 0.035], { p: [0, 1.82, -0.08], m: E, v: 2 }, 0.1);
  });
  // LED: rail chase on the wall tops, base chase around the platform, pulse on posts
  eachEdge(led, wallC, (gg, len) => {
    gg.box([len * 0.96, 0.034, 0.06], { p: [0, 1.093, -A.wallT * 0.22], m: E, v: 0 }, 0.1);
    gg.box([len * 0.95, 0.022, 0.03], { p: [0, 0.54, -A.wallT * 0.5 - 0.004], m: E, v: 1 }, 0.1);
  });
  eachEdge(led, A.platA + 0.02, (gg, len) => {
    gg.box([len * 0.97, 0.05, 0.03], { p: [0, -0.3, 0], m: E, v: 1 }, 0.1);
    gg.box([len * 0.97, 0.025, 0.03], { p: [0, -0.07, -0.02], m: E, v: 3 }, 0.1);
  });
  ribbonRing(A.wallA - 0.004, 0.72, 0.36, 0.5, 1.0, 1);
  barrierRing(A.wallA + 0.08, 1.12, 2.3);

  // ---- media barrier, apron, bleachers ----------------------------------------------------------
  g.cyl(19 / C8, 19 / C8, 0.1, 8, 0, { p: [0, A.apronY - 0.05, 0], r: [0, Math.PI / 8, 0], m: S, v: Var.C, facet: true, capBot: false });
  eachEdge(g, A.barrierA, (gg, len) => {
    gg.cbox([len + 0.2, 1.0, 0.34], 0.06, { p: [0, A.apronY + 0.5, 0], m: D, v: Var.A });
    gg.cbox([len * 0.98, 0.3, 0.4], 0.05, { p: [0, A.apronY + 0.22, 0], m: P, v: Var.C });
    gg.cbox([len + 0.2, 0.08, 0.42], 0.02, { p: [0, A.apronY + 1.04, 0], m: M, v: Var.A });
  });
  eachEdge(led, A.barrierA, (gg, len) => {
    gg.box([len * 0.96, 0.03, 0.05], { p: [0, A.apronY + 1.085, -0.05], m: E, v: 2 }, 0.1);
    // theme trim: a glowing band along the foot of the barrier and a fine line under the cap (the colour that tells the venues apart)
    gg.box([len * 0.97, 0.05, 0.03], { p: [0, A.apronY + 0.38, -0.175], m: E, v: 6 }, 0.1);
    gg.box([len * 0.97, 0.022, 0.03], { p: [0, A.apronY + 0.96, -0.175], m: E, v: 6 }, 0.1);
  });
  if (theme.id === 'sandstorm') {
    // Sandstorm identity that survives the low tier (no props there): a crenellated sandstone parapet along the media barrier and a row of
    // glowing turquoise zellige diamonds on its face
    eachEdge(g, A.barrierA, (gg, len) => {
      const n = Math.floor(len / 0.55);
      for (let i = 0; i < n; i++) {
        const x = -len / 2 + (len * (i + 0.5)) / n;
        gg.cbox([len / n * 0.56, 0.17, 0.3], 0.02, { p: [x, A.apronY + 1.17, 0.0], m: S, v: Var.C });
      }
    });
    eachEdge(led, A.barrierA, (gg, len) => {
      const n = Math.floor(len / 0.34);
      for (let i = 0; i < n; i++) {
        const x = -len / 2 + (len * (i + 0.5)) / n;
        gg.box([0.085, 0.085, 0.02], { p: [x, A.apronY + 0.78, -0.176], r: [0, 0, Math.PI / 4], m: E, v: 6 }, 0.1);
      }
    });
  }
  eachVertex(g, A.barrierA, (gg) => gg.cyl(0.2, 0.22, 1.2, 8, 0.02, { p: [0, A.apronY + 0.6, 0], m: S, v: Var.B, facet: true }));
  ribbonRing(A.barrierA - 0.186, A.apronY + 0.62, 0.34, -0.4, 0.7, 3);

  // bleacher bowl as one stepped lathe (outer -> inner so normals face up/inward): lower bowl, cross-over aisle, upper bowl
  const tiers: TierSpec[] = [];
  const N = A.tierN;
  const stepY = (i: number): number => A.apronY + A.riser * (i + 1) + (i >= A.crossRow ? A.crossRise : 0);
  const aIn = (i: number): number => A.tierA0 + i * A.tierD + (i >= A.crossRow ? A.crossGap : 0);
  const prof: LP[] = [];
  const rv = (a: number): number => a / C8;
  prof.push({ r: rv(aIn(N)), y: A.apronY });
  prof.push({ r: rv(aIn(N)), y: stepY(N - 1) });
  for (let i = N - 1; i >= 0; i--) {
    prof.push({ r: rv(aIn(i)), y: stepY(i) });
    prof.push({ r: rv(aIn(i)), y: i > 0 ? stepY(i - 1) : A.apronY });
  }
  g.lathe(prof, 8, { p: [0, 0, 0], r: [0, Math.PI / 8, 0], m: S, v: Var.C, facet: true });
  for (let i = 0; i < N; i++) {
    tiers.push({ a: aIn(i) + A.tierD * 0.55, y: stepY(i) });
    if (i > 0) eachEdge(led, aIn(i) - 0.03, (gg, len) => gg.box([len * 0.98, 0.03, 0.03], { p: [0, stepY(i - 1) + 0.08, 0], m: E, v: 2 }, 0.1));
  }
  // seat benches: a thin dark rail and a seat-back line behind each row of people
  for (let i = 0; i < N; i++) {
    eachEdge(g, aIn(i) + A.tierD * 0.14, (gg, len) => gg.cbox([len * 0.985, 0.06, 0.06], 0.012, { p: [0, stepY(i) + 0.04, 0], m: D, v: Var.A }));
    eachEdge(g, aIn(i) + A.tierD * 0.9, (gg, len) => gg.cbox([len * 0.985, 0.2, 0.05], 0.012, { p: [0, stepY(i) + 0.2, 0], m: i % 2 ? S : D, v: Var.B }));
  }
  // cross-over aisle: front wall with a coping and a sponsor ribbon, handrail along the lower bowl's back
  const cx0 = aIn(A.crossRow);
  eachEdge(g, cx0 + 0.03, (gg, len) => {
    gg.cbox([len, 0.1, 0.16], 0.02, { p: [0, stepY(A.crossRow) - 0.02, 0.02], m: M, v: Var.A });
    gg.cbox([len * 0.99, 0.07, 0.07], 0.015, { p: [0, stepY(A.crossRow - 1) + 0.92, -0.62], m: M, v: Var.A });
  });
  eachEdge(led, cx0 - 0.02, (gg, len) => gg.box([len * 0.97, 0.03, 0.03], { p: [0, stepY(A.crossRow - 1) + 0.12, 0], m: E, v: 2 }, 0.1));
  ribbonRing(cx0 - 0.015, stepY(A.crossRow - 1) + 0.56, 0.62, 0.45, 0.5, 5);
  // aisle stairs at the octagon corners: LED nosing + handrails
  for (let k = 0; k < 8; k++) {
    const th = (k + 0.5) * (Math.PI / 4);
    const cs = Math.cos(th), sn = Math.sin(th);
    const tx = -sn, tz = cs;
    for (let i = 0; i < N; i++) {
      const a = (aIn(i) + 0.05) / C8;
      led.box([0.9, 0.025, 0.04], { p: [cs * a, stepY(i) + 0.012, sn * a], r: [0, -th + HP, 0], m: E, v: 2 }, 0.1);
    }
    for (const sd of [-0.5, 0.5]) {
      const a0 = aIn(0) / C8, a1 = (aIn(N) - 0.2) / C8;
      rod(g, [cs * a0 + tx * sd, stepY(0) + 0.95, sn * a0 + tz * sd], [cs * a1 + tx * sd, stepY(N - 1) + 0.95, sn * a1 + tz * sd], 0.022, M, Var.A);
      for (const f of [0.0, 0.34, 0.68, 1.0]) {
        const a = a0 + (a1 - a0) * f;
        const y1 = stepY(0) + 0.95 + (stepY(N - 1) - stepY(0)) * f;
        const iRow = Math.min(N - 1, Math.max(0, Math.round(f * (N - 1))));
        rod(g, [cs * a + tx * sd, stepY(iRow), sn * a + tz * sd], [cs * a + tx * sd, y1, sn * a + tz * sd], 0.02, D, Var.A);
      }
    }
  }

  // broadcast camera stations between the media barrier and the stands
  for (const k of [1, 3, 5, 7]) {
    const th = k * (Math.PI / 4) + (k % 4 === 1 ? 0.12 : -0.12);
    const r = 8.75;
    const y0 = A.apronY;
    const yaw = HP - th;
    g.group({ p: [Math.cos(th) * r, y0, Math.sin(th) * r], r: [0, yaw, 0] }, (gg) => {
      for (const [lx, lz] of [[0.34, -0.2], [-0.34, -0.2], [0, 0.4]] as const) rod(gg, [lx, 0.02, lz], [0, 1.28, 0], 0.018, D, Var.A);
      gg.cbox([0.28, 0.14, 0.28], 0.02, { p: [0, 1.32, 0], m: D, v: Var.A });
      gg.cbox([0.34, 0.32, 0.6], 0.04, { p: [0, 1.56, 0.04], m: S, v: Var.A });
      gg.cbox([0.3, 0.1, 0.4], 0.02, { p: [0, 1.76, 0.18], m: D, v: Var.B });
      gg.cyl(0.115, 0.14, 0.34, 12, 0.012, { p: [0, 1.56, -0.45], r: [-HP, 0, 0], m: D, v: Var.A });
      gg.cyl(0.095, 0.095, 0.03, 12, 0, { p: [0, 1.56, -0.63], r: [-HP, 0, 0], m: Mat.GLASS });
      gg.cbox([0.42, 0.2, 0.05], 0.01, { p: [0.0, 1.55, 0.36], m: D, v: Var.A });
      rod(gg, [0.22, 1.5, 0.3], [0.55, 1.15, 0.5], 0.015, M, Var.A);
    });
    led.group({ p: [Math.cos(th) * r, y0, Math.sin(th) * r], r: [0, yaw, 0] }, (gg) => {
      gg.sphere(0.03, { p: [0, 1.72, -0.2], m: E, v: 3, radial: 8, rings: 4 });
      gg.box([0.14, 0.015, 0.012], { p: [0, 1.56, 0.36 + 0.03], m: E, v: 2 }, 0.1);
    });
  }

  // ---- ringside set dressing: corner stations, ring steps, broadcast desk, camera operators, tunnel gate ------------------
  /** a simple seated / standing person built from the kit (silhouette quality: seen across the media zone) */
  const person = (gg: Geo, p: V3, yaw: number, o: { sit?: boolean; shirt: number; skin?: number; headset?: boolean }): void => {
    gg.group({ p, r: [0, yaw, 0] }, (pg) => {
      const sit = !!o.sit;
      const hipY = sit ? 0.46 : 0.92;
      if (sit) {
        pg.cbox([0.34, 0.12, 0.46], 0.04, { p: [0, 0.46, 0.08], m: D, v: Var.B });
        for (const sx of [-1, 1]) pg.cbox([0.13, 0.12, 0.46], 0.04, { p: [sx * 0.11, 0.5, 0.3], m: D, v: Var.B });
        for (const sx of [-1, 1]) pg.cbox([0.12, 0.46, 0.12], 0.04, { p: [sx * 0.11, 0.24, 0.52], m: D, v: Var.B });
      } else {
        for (const sx of [-1, 1]) pg.cbox([0.14, 0.9, 0.16], 0.05, { p: [sx * 0.1, 0.45, 0], m: D, v: Var.B });
      }
      pg.cbox([0.4, 0.55, 0.24], 0.1, { p: [0, hipY + 0.3, 0], m: o.shirt, v: Var.C });
      pg.cbox([0.5, 0.14, 0.24], 0.06, { p: [0, hipY + 0.52, 0], m: o.shirt, v: Var.C });
      for (const sx of [-1, 1]) pg.cbox([0.11, 0.5, 0.12], 0.04, { p: [sx * 0.29, hipY + 0.3, sit ? 0.12 : 0.02], r: [sit ? -0.9 : 0, 0, sx * 0.08], m: o.shirt, v: Var.C });
      pg.cbox([0.1, 0.1, 0.1], 0.03, { p: [0, hipY + 0.66, 0], m: M, v: Var.C });
      pg.sphere(0.115, { p: [0, hipY + 0.84, 0], radial: 10, rings: 6, m: M, v: Var.C });
      if (o.headset) {
        pg.cbox([0.26, 0.03, 0.03], 0.01, { p: [0, hipY + 0.97, 0], m: D });
        pg.cbox([0.03, 0.03, 0.1], 0.01, { p: [0.1, hipY + 0.82, 0.1], m: D });
      }
    });
  };
  const atEdge = (gg: Geo, k: number, apothem: number, fn: (g2: Geo) => void, dx = 0, y0 = 0): void => {
    const th = k * (Math.PI / 4);
    const nx = Math.cos(th), nz = Math.sin(th), tx = -nz, tz = nx;
    gg.group({ p: [nx * apothem + tx * dx, y0, nz * apothem + tz * dx], r: [0, HP - th, 0] }, fn);
  };
  // corner stations at two opposite ring corners: stool, bucket, towel rack, water bottles, cornerman
  for (const k of [2, 6]) {
    const th = (k + 0.5) * (Math.PI / 4);
    const r = (A.platA + 0.85) / C8;
    const cs = Math.cos(th), sn = Math.sin(th);
    const station = k === 2 ? P : S;
    g.group({ p: [cs * r, A.apronY, sn * r], r: [0, HP - th, 0] }, (gg) => {
      gg.cbox([1.3, 0.05, 1.1], 0.02, { p: [0, 0.03, 0], m: station, v: Var.C });
      gg.cyl(0.17, 0.2, 0.7, 10, 0.012, { p: [-0.3, 0.38, 0.1], m: S, v: Var.C });
      gg.cyl(0.17, 0.17, 0.46, 10, 0.012, { p: [0.0, 0.28, -0.15], m: M, v: Var.A });
      gg.cyl(0.16, 0.19, 0.04, 10, 0.006, { p: [0.0, 0.52, -0.15], m: D, v: Var.A });
      gg.cbox([0.55, 0.03, 0.03], 0.008, { p: [0.45, 1.05, 0.25], m: M, v: Var.A });
      for (const sx of [-1, 1]) gg.cbox([0.03, 1.05, 0.03], 0.008, { p: [0.45 + sx * 0.27, 0.55, 0.25], m: M, v: Var.A });
      gg.cbox([0.18, 0.5, 0.02], 0.006, { p: [0.4, 0.78, 0.26], m: station === P ? S : P, v: Var.C });
      for (let i = 0; i < 3; i++) gg.cyl(0.03, 0.03, 0.2, 8, 0.004, { p: [0.45 + i * 0.07 - 0.35, 0.14, 0.35], m: i % 2 ? M : P });
    });
    person(g, [cs * r + sn * 0.0, A.apronY + 0.05, sn * r - cs * 0.0], HP - th + Math.PI, { sit: true, shirt: station, headset: false });
    person(g, [cs * (r - 0.6) - sn * 0.5, A.apronY + 0.05, sn * (r - 0.6) + cs * 0.5], HP - th + 2.6, { shirt: station });
  }
  // ring steps on two sides: three treads up to the platform, side rails
  for (const k of [0, 4]) atEdge(g, k, A.platA + 0.5, (gg) => {
    for (let i = 0; i < 3; i++) gg.cbox([1.1, 0.18, 0.4], 0.03, { p: [0, A.apronY + 0.09 + i * 0.18 + (i === 0 ? 0 : 0), 0.45 - i * 0.18], m: M, v: Var.A });
    for (const sx of [-1, 1]) gg.cbox([0.05, 0.55, 1.1], 0.015, { p: [sx * 0.57, A.apronY + 0.35, 0.28], r: [0.36, 0, 0], m: D, v: Var.A });
    led.box([0.9, 0.02, 0.03], { p: [0, A.apronY + 0.2, 0.62], m: E, v: 2 }, 0.1);
  }, 0, 0);
  // broadcast commentary desk with monitors, between the media barrier and the stands (south edge)
  atEdge(g, 6, 8.75, (gg) => {
    gg.cbox([3.0, 0.08, 0.9], 0.02, { p: [0, 0.78 + A.apronY, 0], m: M, v: Var.A });
    gg.cbox([3.0, 0.72, 0.1], 0.02, { p: [0, 0.4 + A.apronY, 0.4], m: D, v: Var.A });
    for (const sx of [-1.3, 0, 1.3]) gg.cbox([0.1, 0.72, 0.8], 0.02, { p: [sx, 0.4 + A.apronY, 0], m: D, v: Var.B });
    for (const sx of [-0.95, 0, 0.95]) {
      gg.cbox([0.5, 0.32, 0.03], 0.01, { p: [sx, 1.0 + A.apronY, -0.1], r: [-0.12, 0, 0], m: D, v: Var.A });
      gg.cbox([0.04, 0.2, 0.04], 0.01, { p: [sx, 0.88 + A.apronY, -0.1], m: D });
    }
    gg.cbox([0.9, 0.05, 0.3], 0.015, { p: [0, 0.83 + A.apronY, 0.05], m: D, v: Var.A });
    gg.cbox([1.2, 0.03, 0.03], 0.01, { p: [0, 0.66 + A.apronY, 0.45], m: S });
  });
  atEdge(led, 6, 8.75, (gg) => {
    for (const sx of [-0.95, 0, 0.95]) gg.box([0.44, 0.26, 0.012], { p: [sx, 1.0 + A.apronY, -0.12], r: [-0.12, 0, 0], m: E, v: 3 }, 0.1);
    gg.box([2.9, 0.025, 0.02], { p: [0, 0.68 + A.apronY, 0.46], m: E, v: 1 }, 0.1);
  });
  for (const dx of [-0.65, 0.65]) atEdge(g, 6, 8.75, (gg) => person(gg, [dx, A.apronY + 0.05, -0.55], Math.PI, { sit: true, shirt: P, headset: true }), 0, 0);
  // camera operators beside each broadcast camera
  for (const k of [1, 3, 5, 7]) {
    const th = k * (Math.PI / 4) + (k % 4 === 1 ? 0.12 : -0.12);
    const yaw = HP - th;
    const cx = Math.cos(th) * 8.75 + Math.cos(yaw) * 0.0, cz = Math.sin(th) * 8.75;
    person(g, [cx - Math.sin(th) * 0.0 + Math.cos(th) * 0.9, A.apronY + 0.05, cz + Math.sin(th) * 0.9], yaw + Math.PI, { shirt: D, headset: true });
  }
  // tunnel gate at the foot of the stands (west edge): dark portal, LED arch, entrance sign
  atEdge(g, 4, A.tierA0 + 0.1, (gg) => {
    gg.cbox([0.35, 2.5, 0.8], 0.05, { p: [-1.5, A.apronY + 1.25, 0.2], m: S, v: Var.A });
    gg.cbox([0.35, 2.5, 0.8], 0.05, { p: [1.5, A.apronY + 1.25, 0.2], m: S, v: Var.A });
    gg.cbox([3.35, 0.42, 0.85], 0.06, { p: [0, A.apronY + 2.55, 0.2], m: S, v: Var.A });
    gg.cbox([2.7, 2.2, 0.2], 0.02, { p: [0, A.apronY + 1.1, 0.55], m: D, v: Var.B });
    for (let i = 0; i < 4; i++) gg.cbox([0.1, 0.1, 0.9], 0.02, { p: [-1.5 + i * 1.0, A.apronY + 2.76, 0.2], m: M, v: Var.A });
  });
  atEdge(led, 4, A.tierA0 + 0.1, (gg) => {
    gg.box([2.7, 0.06, 0.04], { p: [0, A.apronY + 2.28, -0.18], m: E, v: 0 }, 0.1);
    for (const sx of [-1.28, 1.28]) gg.box([0.05, 2.2, 0.04], { p: [sx, A.apronY + 1.1, -0.18], m: E, v: 2 }, 0.1);
    gg.box([1.2, 0.12, 0.03], { p: [0, A.apronY + 2.58, -0.22], m: E, v: 3 }, 0.1);
  });

  // ---- hall: columns, ring beam, back screens' frames -----------------------------------------
  const beamY = 9.6;
  eachVertex(g, A.backA, (gg) => {
    gg.cyl(0.4, 0.46, beamY + 0.5 - A.apronY, 8, 0, { p: [0, (beamY + 0.5 + A.apronY) / 2, 0], m: S, v: Var.A, facet: true });
    gg.cyl(0.5, 0.5, 0.25, 8, 0.01, { p: [0, 1.7, 0], m: D, v: Var.B, facet: true });
  });
  eachVertex(led, A.backA - 0.4, (gg) => gg.box([0.07, beamY - 2.6, 0.07], { p: [0, (beamY + 2.0) / 2, 0], m: E, v: 2 }, 0.1));
  // back wall behind the screens: dark panelled concourse wall with a catwalk band
  eachEdge(g, A.backA + 0.15, (gg, len) => {
    gg.cbox([len + 0.4, beamY - A.apronY, 0.3], 0.03, { p: [0, (beamY + A.apronY) / 2, 0], m: D, v: Var.A });
    gg.cbox([len, 0.16, 0.34], 0.02, { p: [0, 3.25, -0.03], m: S, v: Var.A });
    gg.cbox([len, 0.1, 0.36], 0.02, { p: [0, 8.4, -0.04], m: M, v: Var.A });
  });
  eachEdge(led, A.backA, (gg, len) => {
    gg.box([len * 0.94, 0.03, 0.03], { p: [0, 3.15, -0.2], m: E, v: 1 }, 0.1);
  });
  ribbonRing(A.backA - 0.27, beamY + 0.02, 0.4, -0.3, 0.45, 7);
  eachEdge(g, A.backA, (gg, len) => {
    gg.cbox([len + 0.5, 0.5, 0.5], 0.05, { p: [0, beamY, 0], m: S, v: Var.A });
    gg.cbox([len + 0.5, 0.12, 0.62], 0.02, { p: [0, beamY - 0.3, 0], m: D, v: Var.B });
  });
  eachEdge(led, A.backA - 0.34, (gg, len) => gg.box([len * 0.96, 0.05, 0.05], { p: [0, beamY - 0.3, 0], m: E, v: 3 }, 0.1));

  // ---- overhead truss ring + spotlights ---------------------------------------------------------
  const spots: Array<{ pos: Vector3; target: Vector3; tint: Color; pool: boolean }> = [];
  // beams are white-ish with only a hint of the theme colour (the venue is dark: coloured spill reads as a colour cast)
  const tintA = new Color(theme.spot).lerp(new Color(washOf(theme)), 0.3), tintB = new Color(washOf(theme)).lerp(new Color(0xffffff), 0.6), tintC = new Color(theme.led2).lerp(new Color(0xffffff), 0.6);
  const trussTargets: V3[] = [[-2.3, 0, -0.9], [2.3, 0, -0.9], [2.3, 0, 0.9], [-2.3, 0, 0.9]];
  const tw = 0.56;
  eachEdge(g, A.trussA, (gg, len, k) => {
    for (const dy of [-tw / 2, tw / 2]) gg.cbox([len + 0.1, 0.09, 0.09], 0.015, { p: [0, A.trussY + dy, 0], m: M, v: Var.A });
    const n = 6;
    const s = len / n;
    for (let i = 0; i < n; i++) {
      const sign = i % 2 ? 1 : -1;
      const l = Math.hypot(s, tw);
      gg.box([l, 0.04, 0.04], { p: [-len / 2 + s * (i + 0.5), A.trussY, 0], r: [0, 0, sign * Math.atan2(tw, s)], m: M, v: Var.A }, 0.1);
    }
    void k;
  });
  eachVertex(g, A.trussA, (gg) => {
    gg.cyl(0.1, 0.1, tw + 0.14, 8, 0.01, { p: [0, A.trussY, 0], m: D, v: Var.A, facet: true });
  });
  eachEdge(led, A.trussA - 0.06, (gg, len) => gg.box([len * 0.9, 0.025, 0.025], { p: [0, A.trussY - tw / 2 - 0.07, 0], m: E, v: 3 }, 0.1));
  // 4 hanging cables + spotlight cans on the diagonal edges
  let si = 0;
  for (let k = 1; k < 8; k += 2) {
    const th = k * (Math.PI / 4);
    const lamp = new Vector3(Math.cos(th) * (A.trussA - 0.35), A.trussY - 0.78, Math.sin(th) * (A.trussA - 0.35));
    const tgt = trussTargets[si++];
    const target = new Vector3(tgt[0], 0, tgt[2]);
    const dir = target.clone().sub(lamp).normalize();
    const q = quatFromY(dir);
    // yoke + can
    g.cbox([0.07, 0.5, 0.07], 0.015, { p: [lamp.x + Math.cos(th) * 0.2, lamp.y + 0.38, lamp.z + Math.sin(th) * 0.2], m: D, v: Var.A });
    g.group({ p: [lamp.x, lamp.y, lamp.z], q }, (gg) => {
      gg.cyl(0.19, 0.13, 0.46, 12, 0.02, { p: [0, 0.0, 0], m: D, v: Var.A });
      gg.cyl(0.215, 0.215, 0.06, 12, 0.01, { p: [0, 0.24, 0], m: M, v: Var.A });
      gg.cyl(0.165, 0.165, 0.025, 12, 0, { p: [0, 0.265, 0], m: E });
      gg.grille(0.18, 0.2, 4, 0.03, { p: [0, -0.1, 0.16], r: [0, 0, 0], slatMat: M });
    });
    rod(g, [lamp.x, lamp.y + 0.6, lamp.z], [lamp.x * 0.5, 13, lamp.z * 0.5], 0.025, D, Var.B);
    spots.push({ pos: lamp.clone().addScaledVector(dir, 0.28), target, tint: tintA, pool: true });
  }
  // eight more par cans on the straight truss edges: tinted beams, half onto the floor, half sweeping the stands
  for (let k = 0; k < 8; k += 2) {
    const th = k * (Math.PI / 4);
    for (const sd of [-1, 1]) {
      const along = sd * 1.1;
      const rr = A.trussA - 0.3;
      const lamp = new Vector3(Math.cos(th) * rr - Math.sin(th) * along, A.trussY - 0.62, Math.sin(th) * rr + Math.cos(th) * along);
      const toFloor = (k / 2 + (sd > 0 ? 1 : 0)) % 2 === 0;
      const tgt = toFloor
        ? new Vector3(Math.cos(th) * 1.2 - Math.sin(th) * sd * 2.4, 0, Math.sin(th) * 1.2 + Math.cos(th) * sd * 2.4)
        : new Vector3(Math.cos(th + sd * 0.7) * 12.8, 1.8, Math.sin(th + sd * 0.7) * 12.8);
      const dir = tgt.clone().sub(lamp).normalize();
      g.cbox([0.05, 0.3, 0.05], 0.01, { p: [lamp.x, lamp.y + 0.3, lamp.z], m: D, v: Var.A });
      g.group({ p: [lamp.x, lamp.y, lamp.z], q: quatFromY(dir) }, (gg) => {
        gg.cyl(0.13, 0.095, 0.3, 10, 0.012, { p: [0, 0, 0], m: D, v: Var.A });
        gg.cyl(0.15, 0.15, 0.04, 10, 0.008, { p: [0, 0.16, 0], m: M, v: Var.A });
      });
      led.group({ p: [lamp.x, lamp.y, lamp.z], q: quatFromY(dir) }, (gg) => gg.cyl(0.1, 0.1, 0.02, 10, 0, { p: [0, 0.18, 0], m: E, v: 3 }));
      spots.push({ pos: lamp.clone().addScaledVector(dir, 0.18), target: tgt, tint: (k + (sd > 0 ? 1 : 0)) % 4 === 0 ? tintB : (k + (sd > 0 ? 1 : 0)) % 4 === 2 ? tintC : tintA, pool: toFloor });
    }
  }
  // blinder bank: warm light cards on the truss faces, flashed by the LED shader
  eachEdge(led, A.trussA - 0.12, (gg, len) => {
    for (let i = 0; i < 5; i++) gg.box([0.28, 0.2, 0.05], { p: [-len * 0.36 + i * (len * 0.72) / 4, A.trussY - 0.1, 0], m: E, v: 3 }, 0.1);
  });

  // ---- jumbotron (4 faces) ----------------------------------------------------------------------
  const jy = 7.1;
  g.cbox([3.3, 2.3, 3.3], 0.08, { p: [0, jy, 0], m: D, v: Var.A });
  g.cbox([3.5, 0.2, 3.5], 0.04, { p: [0, jy + 1.2, 0], m: S, v: Var.A });
  g.cbox([3.5, 0.22, 3.5], 0.04, { p: [0, jy - 1.22, 0], m: S, v: Var.A });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.cyl(0.12, 0.12, 2.5, 8, 0.015, { p: [sx * 1.7, jy, sz * 1.7], m: M, v: Var.A, facet: true });
    rod(g, [sx * 1.5, jy + 1.3, sz * 1.5], [0, 13, 0], 0.03, D, Var.B);
  }
  g.cbox([2.4, 0.12, 2.4], 0.02, { p: [0, jy - 1.4, 0], m: D, v: Var.B });
  led.box([3.3, 0.04, 3.3], { p: [0, jy - 1.34, 0], m: E, v: 3 }, 0.1);
  led.box([3.34, 0.04, 3.34], { p: [0, jy + 1.09, 0], m: E, v: 1 }, 0.1);
  // frames for the back screens
  const backScreens: Array<{ k: number; w: number; h: number; kind: number }> = [];
  for (let k = 0; k < 8; k++) backScreens.push({ k, w: k % 2 ? 5.6 : 8.6, h: k % 2 ? 2.4 : 3.8, kind: k % 2 ? 2 : k === 0 || k === 4 ? 1 : 0 });
  const screenY = 6.0;
  for (const b of backScreens) {
    const th = b.k * (Math.PI / 4);
    const c: V3 = [Math.cos(th) * (A.backA - 0.7), screenY, Math.sin(th) * (A.backA - 0.7)];
    g.group({ p: c, r: [0, HP - th, 0] }, (gg) => {
      gg.cbox([b.w + 0.5, b.h + 0.5, 0.22], 0.05, { p: [0, 0, 0.14], m: D, v: Var.A });
      gg.cbox([b.w + 0.7, 0.16, 0.3], 0.03, { p: [0, b.h / 2 + 0.3, 0.05], m: S, v: Var.A });
      gg.cbox([b.w + 0.7, 0.16, 0.3], 0.03, { p: [0, -b.h / 2 - 0.3, 0.05], m: S, v: Var.A });
    });
    for (const dx of [-0.35, 0.35]) {
      const px = -Math.sin(th) * (b.w * dx), pz = Math.cos(th) * (b.w * dx);
      rod(g, [c[0] + px, screenY + b.h / 2 + 0.3, c[2] + pz], [c[0] + px, beamY - 0.2, c[2] + pz], 0.05, D, Var.B);
    }
  }

  // ---- screens ----------------------------------------------------------------------------------
  const sp: number[] = [], suv: number[] = [], skind: number[] = [], sph: number[] = [], sidx: number[] = [];
  const quad = (center: V3, facing: V3, w: number, h: number, kind: number, phase: number): void => {
    const n = new Vector3(...facing).normalize();
    const R = new Vector3().crossVectors(n.clone().negate(), new Vector3(0, 1, 0)).normalize();
    const U = new Vector3().crossVectors(n, R).normalize();
    const base = sp.length / 3;
    for (const [sx, sy, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]] as const) {
      sp.push(
        center[0] + R.x * sx * w * 0.5 + U.x * sy * h * 0.5,
        center[1] + R.y * sx * w * 0.5 + U.y * sy * h * 0.5,
        center[2] + R.z * sx * w * 0.5 + U.z * sy * h * 0.5,
      );
      suv.push(u, v);
      skind.push(kind);
      sph.push(phase);
    }
    sidx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // jumbotron faces
  [0, 1, 2, 3].forEach((i) => {
    const th = i * HP;
    const nx = Math.cos(th), nz = Math.sin(th);
    quad([nx * 1.665, jy, nz * 1.665], [nx, 0, nz], 3.1, 1.9, i % 2 ? 1 : 0, i * 1.7);
  });
  for (const b of backScreens) {
    const th = b.k * (Math.PI / 4);
    const nx = -Math.cos(th), nz = -Math.sin(th);
    const c: V3 = [-nx * (A.backA - 0.7 - 0.02), screenY, -nz * (A.backA - 0.7 - 0.02)];
    quad(c, [nx, -0.12, nz], b.w, b.h, b.kind, b.k * 0.9);
  }
  const screens = new BufferGeometry();
  screens.setAttribute('position', new Float32BufferAttribute(sp, 3));
  screens.setAttribute('uv', new Float32BufferAttribute(suv, 2));
  screens.setAttribute('aKind', new Float32BufferAttribute(skind, 1));
  screens.setAttribute('aPhase', new Float32BufferAttribute(sph, 1));
  screens.setIndex(sidx);

  // ---- spot cones + pools (animated entirely in their vertex shaders) --------------------------
  const cp: number[] = [], cn: number[] = [], ca: number[] = [], ct: number[] = [], cph: number[] = [], cu: number[] = [], cidx: number[] = [];
  const pp: number[] = [], pa: number[] = [], pt: number[] = [], pph: number[] = [], pidx: number[] = [];
  const cTint: number[] = [], pTint: number[] = [];
  const RAD = 20;
  const rings = [0, 0.4, 1];
  spots.forEach((s, i) => {
    const len = s.pos.distanceTo(s.target);
    const spread = 1.7;
    const base = cp.length / 3;
    const slope = spread / len;
    for (const u of rings) {
      for (let j = 0; j <= RAD; j++) {
        const a = (j / RAD) * Math.PI * 2;
        const ca_ = Math.cos(a), sa_ = Math.sin(a);
        cp.push(ca_ * u * spread, sa_ * u * spread, u * len);
        const nl = Math.hypot(1, slope);
        cn.push(ca_ / nl, sa_ / nl, -slope / nl);
        ca.push(s.pos.x, s.pos.y, s.pos.z);
        ct.push(s.target.x, s.target.y, s.target.z);
        cph.push(i * 1.9);
        cu.push(u);
        cTint.push(s.tint.r, s.tint.g, s.tint.b);
      }
    }
    const row = RAD + 1;
    for (let r = 0; r < rings.length - 1; r++) {
      for (let j = 0; j < RAD; j++) {
        const a = base + r * row + j;
        cidx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    }
    // pool quad (only for beams that land on the floor)
    if (!s.pool) return;
    const pb = pp.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pp.push(x, y, 0);
      pa.push(s.pos.x, s.pos.y, s.pos.z);
      pt.push(s.target.x, s.target.y, s.target.z);
      pph.push(i * 1.9);
      pTint.push(tintA.r * 0.94 + s.tint.r * 0.06, tintA.g * 0.94 + s.tint.g * 0.06, tintA.b * 0.94 + s.tint.b * 0.06);
    }
    pidx.push(pb, pb + 1, pb + 2, pb, pb + 2, pb + 3);
  });
  const cones = new BufferGeometry();
  cones.setAttribute('position', new Float32BufferAttribute(cp, 3));
  cones.setAttribute('normal', new Float32BufferAttribute(cn, 3));
  cones.setAttribute('aApex', new Float32BufferAttribute(ca, 3));
  cones.setAttribute('aTarget', new Float32BufferAttribute(ct, 3));
  cones.setAttribute('aPhase', new Float32BufferAttribute(cph, 1));
  cones.setAttribute('aU', new Float32BufferAttribute(cu, 1));
  cones.setAttribute('aTint', new Float32BufferAttribute(cTint, 3));
  cones.setIndex(cidx);
  const pools = new BufferGeometry();
  pools.setAttribute('position', new Float32BufferAttribute(pp, 3));
  pools.setAttribute('aApex', new Float32BufferAttribute(pa, 3));
  pools.setAttribute('aTarget', new Float32BufferAttribute(pt, 3));
  pools.setAttribute('aPhase', new Float32BufferAttribute(pph, 1));
  pools.setAttribute('aTint', new Float32BufferAttribute(pTint, 3));
  pools.setIndex(pidx);
  for (const geo of [cones, pools, screens]) {
    geo.boundingSphere = null;
  }
  // big bounds so frustum culling never drops them (vertex shaders move the geometry)
  for (const geo of [cones, pools]) {
    geo.computeBoundingSphere();
    if (geo.boundingSphere) geo.boundingSphere.radius += 6;
  }
  screens.computeBoundingSphere();

  const ribbons = new BufferGeometry();
  ribbons.setAttribute('position', new Float32BufferAttribute(rp, 3));
  ribbons.setAttribute('uv', new Float32BufferAttribute(ruv, 2));
  ribbons.setAttribute('aInfo', new Float32BufferAttribute(rinfo, 4));
  ribbons.setIndex(ridx);
  ribbons.computeBoundingSphere();
  const barrier = new BufferGeometry();
  barrier.setAttribute('position', new Float32BufferAttribute(bp, 3));
  barrier.setAttribute('uv', new Float32BufferAttribute(buv, 2));
  barrier.setIndex(bidx);
  barrier.computeBoundingSphere();

  return {
    structure: g.toGeometry(), ring: rg.toGeometry(), led: led.toGeometry(), screens, cones, pools, ribbons, barrier, tiers,
    spots: spots.map((x) => ({ pos: x.pos, target: x.target, tint: x.tint })),
    poolIndexCount: (n: number) => spots.slice(0, n).filter((x) => x.pool).length * 6,
    coneIndexPerBeam: (rings.length - 1) * RAD * 6,
    beamCount: spots.length,
  };
}
