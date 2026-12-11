import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { Geo, Mat, quatFromY, Var, type LP, type V3 } from '../../bots/geo/kit';
import type { TierSpec } from './crowd';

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
  tierD: 1.9,
  tierN: 4,
  /** y of the outer apron floor (platform skirt height below the ring floor) */
  apronY: -0.5,
  trussA: 6.2,
  trussY: 8.6,
  backA: 17.6,
};

export const C8 = Math.cos(Math.PI / 8);
export const T8 = Math.tan(Math.PI / 8);
const HP = Math.PI / 2;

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
  led: BufferGeometry;
  screens: BufferGeometry;
  cones: BufferGeometry;
  pools: BufferGeometry;
  tiers: TierSpec[];
  spots: Array<{ pos: Vector3; target: Vector3 }>;
}

export function buildArenaGeometry(): ArenaGeometry {
  const A = ARENA;
  const g = new Geo(); // architecture (hard-surface bot shader)
  const led = new Geo(); // emissive strips (LED shader, kind in the variant)

  // ---- raised ring platform + padded walls ---------------------------------------------------
  const platV = A.platA / C8;
  g.cyl(platV, platV * 1.0, 0.5 - 0.012, 8, 0.03, { p: [0, -0.25 - 0.006, 0], r: [0, Math.PI / 8, 0], m: D, v: Var.B, facet: true, bevelSeg: 1 });
  g.cyl(platV * 0.99, platV * 0.99, 0.05, 8, 0.012, { p: [0, -0.04, 0], r: [0, Math.PI / 8, 0], m: S, v: Var.A, facet: true, bevelSeg: 1, e: 0.2 });

  const wallC = A.wallA + A.wallT / 2;
  eachEdge(g, wallC, (gg, len) => {
    gg.cbox([len + 0.14, 0.16, A.wallT + 0.12], 0.025, { p: [0, 0.08, 0], m: D, v: Var.B });
    // padded panels
    const n = 4;
    const pw = (len - 0.05) / n;
    for (let i = 0; i < n; i++) gg.cbox([pw - 0.07, 0.8, A.wallT], 0.085, { p: [-len / 2 + 0.025 + pw * (i + 0.5), 0.16 + 0.4, 0], m: i % 2 ? S : P, v: Var.C });
    // hazard kick band + top rail
    gg.cbox([len, 0.1, A.wallT + 0.03], 0.02, { p: [0, 0.22, 0], m: P, v: Var.A });
    gg.cbox([len + 0.08, 0.11, A.wallT + 0.1], 0.03, { p: [0, 1.03, 0], m: M, v: Var.A });
    gg.cbox([len * 0.94, 0.04, 0.05], 0.01, { p: [0, 1.1, -A.wallT * 0.22], m: S });
  });
  eachVertex(g, wallC, (gg) => {
    gg.cyl(0.22, 0.24, 1.3, 8, 0.02, { p: [0, 0.65, 0], m: D, v: Var.A, facet: true });
    gg.cyl(0.26, 0.26, 0.14, 8, 0.012, { p: [0, 1.26, 0], m: M, v: Var.A, facet: true });
    gg.cyl(0.24, 0.26, 0.2, 8, 0.012, { p: [0, 0.1, 0], m: S, v: Var.B, facet: true });
  });
  eachVertex(led, wallC, (gg) => gg.sphere(0.085, { p: [0, 1.4, 0], m: E, v: 2, radial: 10, rings: 5 }));
  // LED: rail chase on the wall tops, base chase around the platform, pulse on posts
  eachEdge(led, wallC, (gg, len) => gg.box([len * 0.96, 0.034, 0.06], { p: [0, 1.093, -A.wallT * 0.22], m: E, v: 0 }, 0.1));
  eachEdge(led, A.platA + 0.02, (gg, len) => {
    gg.box([len * 0.97, 0.05, 0.03], { p: [0, -0.3, 0], m: E, v: 1 }, 0.1);
    gg.box([len * 0.97, 0.025, 0.03], { p: [0, -0.07, -0.02], m: E, v: 3 }, 0.1);
  });

  // ---- media barrier, apron, bleachers ----------------------------------------------------------
  g.cyl(19 / C8, 19 / C8, 0.1, 8, 0, { p: [0, A.apronY - 0.05, 0], r: [0, Math.PI / 8, 0], m: S, v: Var.C, facet: true, capBot: false });
  eachEdge(g, A.barrierA, (gg, len) => {
    gg.cbox([len + 0.2, 1.0, 0.34], 0.06, { p: [0, A.apronY + 0.5, 0], m: D, v: Var.A });
    gg.cbox([len * 0.98, 0.34, 0.4], 0.05, { p: [0, A.apronY + 0.42, 0], m: P, v: Var.C });
    gg.cbox([len + 0.2, 0.08, 0.42], 0.02, { p: [0, A.apronY + 1.04, 0], m: M, v: Var.A });
  });
  eachEdge(led, A.barrierA, (gg, len) => gg.box([len * 0.96, 0.03, 0.05], { p: [0, A.apronY + 1.085, -0.05], m: E, v: 2 }, 0.1));
  eachVertex(g, A.barrierA, (gg) => gg.cyl(0.2, 0.22, 1.2, 8, 0.02, { p: [0, A.apronY + 0.6, 0], m: S, v: Var.B, facet: true }));

  // bleacher bowl as one stepped lathe (outer -> inner so normals face up/inward)
  const tiers: TierSpec[] = [];
  const stepY = (i: number): number => A.apronY + 0.55 * (i + 1);
  const aIn = (i: number): number => A.tierA0 + i * A.tierD;
  const prof: LP[] = [];
  const rv = (a: number): number => a / C8;
  prof.push({ r: rv(aIn(A.tierN)), y: A.apronY });
  prof.push({ r: rv(aIn(A.tierN)), y: stepY(A.tierN - 1) });
  for (let i = A.tierN - 1; i >= 0; i--) {
    prof.push({ r: rv(aIn(i)), y: stepY(i) });
    prof.push({ r: rv(aIn(i)), y: i > 0 ? stepY(i - 1) : A.apronY });
  }
  g.lathe(prof, 8, { p: [0, 0, 0], r: [0, Math.PI / 8, 0], m: S, v: Var.C, facet: true });
  for (let i = 0; i < A.tierN; i++) {
    tiers.push({ a: aIn(i) + A.tierD * 0.55, y: stepY(i) });
    if (i > 0) eachEdge(led, aIn(i) - 0.03, (gg, len) => gg.box([len * 0.98, 0.035, 0.03], { p: [0, stepY(i - 1) + 0.1, 0], m: E, v: 2 }, 0.1));
  }
  // seat-row ridges (cheap detail): thin dark rails mid-tread
  for (let i = 0; i < A.tierN; i++) {
    eachEdge(g, aIn(i) + A.tierD * 0.18, (gg, len) => gg.cbox([len * 0.98, 0.07, 0.07], 0.015, { p: [0, stepY(i) + 0.035, 0], m: D, v: Var.A }));
  }

  // ---- hall: columns, ring beam, back screens' frames -----------------------------------------
  const beamY = 9.6;
  eachVertex(g, A.backA, (gg) => {
    gg.cyl(0.4, 0.46, beamY + 0.5 - A.apronY, 8, 0, { p: [0, (beamY + 0.5 + A.apronY) / 2, 0], m: S, v: Var.A, facet: true });
    gg.cyl(0.5, 0.5, 0.25, 8, 0.01, { p: [0, 1.7, 0], m: D, v: Var.B, facet: true });
  });
  eachVertex(led, A.backA - 0.4, (gg) => gg.box([0.07, beamY - 2.6, 0.07], { p: [0, (beamY + 2.0) / 2, 0], m: E, v: 2 }, 0.1));
  eachEdge(g, A.backA, (gg, len) => {
    gg.cbox([len + 0.5, 0.5, 0.5], 0.05, { p: [0, beamY, 0], m: S, v: Var.A });
    gg.cbox([len + 0.5, 0.12, 0.62], 0.02, { p: [0, beamY - 0.3, 0], m: D, v: Var.B });
  });
  eachEdge(led, A.backA - 0.34, (gg, len) => gg.box([len * 0.96, 0.05, 0.05], { p: [0, beamY - 0.3, 0], m: E, v: 3 }, 0.1));

  // ---- overhead truss ring + spotlights ---------------------------------------------------------
  const spots: Array<{ pos: Vector3; target: Vector3 }> = [];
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
    spots.push({ pos: lamp.clone().addScaledVector(dir, 0.28), target });
  }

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
  const screenY = 4.9;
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
      }
    }
    const row = RAD + 1;
    for (let r = 0; r < rings.length - 1; r++) {
      for (let j = 0; j < RAD; j++) {
        const a = base + r * row + j;
        cidx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    }
    // pool quad
    const pb = pp.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pp.push(x, y, 0);
      pa.push(s.pos.x, s.pos.y, s.pos.z);
      pt.push(s.target.x, s.target.y, s.target.z);
      pph.push(i * 1.9);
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
  cones.setIndex(cidx);
  const pools = new BufferGeometry();
  pools.setAttribute('position', new Float32BufferAttribute(pp, 3));
  pools.setAttribute('aApex', new Float32BufferAttribute(pa, 3));
  pools.setAttribute('aTarget', new Float32BufferAttribute(pt, 3));
  pools.setAttribute('aPhase', new Float32BufferAttribute(pph, 1));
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

  return { structure: g.toGeometry(), led: led.toGeometry(), screens, cones, pools, tiers, spots };
}
