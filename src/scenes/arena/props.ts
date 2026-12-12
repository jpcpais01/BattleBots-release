import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { Rng } from '../../core/rng';
import type { ArenaTheme } from './themes';

/**
 * Per-theme set dressing: a few dozen cheap props hung from the ceiling / over the stands, merged into ONE vertex-coloured solid mesh
 * (unlit, fogged, shading baked into the vertex colours) plus ONE additive mesh for light shafts / holograms. Nothing sits inside the
 * ring or on the apron: every prop is either above y 5.6 or beyond r 11, clear of the broadcast cameras (max y about 5.2, r about 10).
 */
export interface ThemeProps {
  /** meshes to add to the scene (1-3) */
  objects: Object3D[];
  dispose(): void;
}

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(), _p = new Vector3(), _s = new Vector3(), _n = new Vector3();
const C = (hex: number): Color => new Color(hex);

/** merged builder: transformed primitives + a colour (HDR allowed) per vertex; `lit` bakes a cheap top-down shading into it */
class Builder {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  constructor(private alpha = false) {}
  add(g: BufferGeometry, p: [number, number, number], r: [number, number, number], s: [number, number, number] | number, c: Color, lit = true, a = 1): void {
    const sc = typeof s === 'number' ? [s, s, s] : s;
    // r = [yaw about Y, tilt about X, roll about Z]
    _q.setFromEuler(_e.set(r[1], r[0], r[2], 'YXZ'));
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(sc[0], sc[1], sc[2]));
    const base = this.pos.length / 3;
    const pa = g.getAttribute('position'), na = g.getAttribute('normal');
    for (let i = 0; i < pa.count; i++) {
      _p.fromBufferAttribute(pa, i).applyMatrix4(_m);
      this.pos.push(_p.x, _p.y, _p.z);
      let k = 1;
      if (lit && na) {
        _n.fromBufferAttribute(na, i).transformDirection(_m);
        k = 0.34 + 0.5 * (0.5 + 0.5 * _n.y) + 0.16 * Math.abs(_n.x * 0.6 + _n.z * 0.3);
      }
      this.col.push(c.r * k, c.g * k, c.b * k);
      if (this.alpha) this.col.push(a);
    }
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    else for (let i = 0; i < pa.count; i++) this.idx.push(base + i);
  }
  /** free quad / triangle (world corners), flat colour per corner (alpha only for the additive builder) */
  poly(pts: Array<[number, number, number]>, cols: Color[], alphas?: number[], dbl = true): void {
    const base = this.pos.length / 3;
    pts.forEach((q, i) => {
      this.pos.push(q[0], q[1], q[2]);
      this.col.push(cols[i % cols.length].r, cols[i % cols.length].g, cols[i % cols.length].b);
      if (this.alpha) this.col.push(alphas ? alphas[i % alphas.length] : 1);
    });
    for (let i = 1; i < pts.length - 1; i++) this.idx.push(base, base + i, base + i + 1);
    void dbl;
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, this.alpha ? 4 : 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
  get empty(): boolean {
    return this.idx.length === 0;
  }
}

const BOX = new BoxGeometry(1, 1, 1);
const CYL6 = new CylinderGeometry(1, 1, 1, 6, 1);
const CYL8 = new CylinderGeometry(1, 1, 1, 8, 1);
const CONE6 = new ConeGeometry(1, 1, 6, 1);
const OCTA = new OctahedronGeometry(1, 0);
const ICO1 = new IcosahedronGeometry(1, 1);

const polar = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
/** rotation (YXZ) that points a box's local +X along the horizontal direction from a to b, tilted to match the height difference */
function span(b: Builder, a: Vector3, z: Vector3, w: number, h: number, c: Color, lit = true): void {
  const d = z.clone().sub(a);
  const len = d.length();
  const yaw = Math.atan2(-d.z, d.x);
  const pitch = Math.asin(d.y / len);
  b.add(BOX, [(a.x + z.x) / 2, (a.y + z.y) / 2, (a.z + z.z) / 2], [yaw, 0, pitch], [len, h, w], c, lit);
}

function rustbelt(s: Builder, g: Builder, lite: boolean): void {
  const rng = new Rng(5);
  const steel = C(0x4a2f22), rust = C(0x6a3a22), dark = C(0x22252b), warm = C(0xffa04a);
  // I-beam grid above the stands (y 8.9)
  const y = 8.9;
  for (const off of lite ? [-13, 13] : [-16, -12.5, 12.5, 16]) {
    const half = Math.sqrt(Math.max(1, 17.6 * 17.6 - off * off)) * 0.98;
    for (const ax of [0, 1]) {
      const [cx, cz] = ax ? [off, 0] : [0, off];
      const yaw = ax ? Math.PI / 2 : 0;
      s.add(BOX, [cx, y + 0.3, cz], [yaw, 0, 0], [half * 2, 0.07, 0.55], steel);
      s.add(BOX, [cx, y - 0.3, cz], [yaw, 0, 0], [half * 2, 0.07, 0.55], steel);
      s.add(BOX, [cx, y, cz], [yaw, 0, 0], [half * 2, 0.55, 0.07], rust);
      for (let t = -half + 1; t < half; t += lite ? 3.4 : 1.7) {
        const px = ax ? cx : t, pz = ax ? t : cz;
        s.add(BOX, [px, y, pz + (ax ? 0 : 0.06)], [yaw, 0, 0], [0.05, 0.5, 0.2], steel);
      }
    }
  }
  // chains with a hook and a work lamp
  const n = lite ? 8 : 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.2;
    const [x, z] = polar(11.8 + (i % 3) * 1.8, a);
    const len = 1.2 + rng.next() * 1.6;
    const links = Math.round(len / 0.16);
    for (let k = 0; k < links; k++) s.add(BOX, [x, y - 0.35 - k * 0.16, z], [k % 2 ? Math.PI / 2 : 0, 0, 0], [0.04, 0.17, 0.03], dark);
    const yb = y - 0.35 - links * 0.16;
    if (i % 2 === 0) {
      s.add(CONE6, [x, yb - 0.22, z], [0, 0, Math.PI], [0.34, 0.3, 0.34], dark);
      g.add(CYL6, [x, yb - 0.4, z], [0, 0, 0], [0.2, 0.04, 0.2], warm.clone().multiplyScalar(3), false);
    } else {
      s.add(BOX, [x, yb - 0.1, z], [0, 0, 0], [0.12, 0.2, 0.12], rust);
      s.add(CYL6, [x, yb - 0.3, z], [0, 0, 0], [0.09, 0.22, 0.09], dark);
    }
  }
}

function neon(s: Builder, g: Builder, lite: boolean): void {
  const mag = C(0xff2d9a), cy = C(0x20e6ff);
  // neon halos hanging over the stands, and floating holographic billboards (additive panels with data bars)
  const TOR = new TorusGeometry(1, 0.025, 6, lite ? 24 : 40);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const [x, z] = polar(14.2, a);
    const rot = -a + Math.PI / 2;
    s.add(CYL6, [x, 9.4, z], [0, 0, 0], [0.02, 1.8, 0.02], C(0x14151f));
    g.add(TOR, [x, 7.6, z], [rot, 0, 0], 2.1, mag.clone().multiplyScalar(2.6), false);
    g.add(TOR, [x, 7.6, z], [rot, 0, 0], 1.45, cy.clone().multiplyScalar(2.6), false);
    g.add(TOR, [x, 7.6, z], [rot, 0, 0], 0.8, mag.clone().multiplyScalar(2), false);
  }
  const rng = new Rng(9);
  const panels = lite ? 4 : 8;
  for (let i = 0; i < panels; i++) {
    const a = ((i + 0.5) / panels) * Math.PI * 2;
    const [x, z] = polar(16.4, a);
    const tx = -Math.sin(a), tz = Math.cos(a);
    const w = 4.4, h = 2.6, y0 = 5.6 + (i % 2) * 0.7;
    const col = i % 2 ? cy : mag;
    const P = (u: number, v: number): [number, number, number] => [x + tx * u * w * 0.5, y0 + v * h * 0.5, z + tz * u * w * 0.5];
    g.poly([P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], [col.clone().multiplyScalar(0.5)], [0.1, 0.1, 0.22, 0.22]);
    // frame (4 thin bars), HDR so it blooms
    const fr = col.clone().multiplyScalar(2.4);
    for (const [u0, v0, u1, v1] of [[-1, -1, 1, -1], [-1, 1, 1, 1], [-1, -1, -1, 1], [1, -1, 1, 1]] as const) {
      const e = 0.04;
      g.poly([P(u0 - e * (u1 === u0 ? 1 : 0), v0 - e * (v1 === v0 ? 1 : 0)), P(u1 + e * (u1 === u0 ? 1 : 0), v1 - e * (v1 === v0 ? 1 : 0)), P(u1 + e * (u1 === u0 ? 1 : 0), v1 + e * (v1 === v0 ? 1 : 0)), P(u0 - e * (u1 === u0 ? 1 : 0), v0 + e * (v1 === v0 ? 1 : 0))], [fr], [0.9]);
    }
    // data bars: a few left-aligned lines of random length plus one tall glyph block
    for (let r = 0; r < 5; r++) {
      const l = 0.35 + rng.next() * 1.1;
      const v = 0.62 - r * 0.28;
      g.poly([P(-0.86, v - 0.06), P(-0.86 + l, v - 0.06), P(-0.86 + l, v + 0.06), P(-0.86, v + 0.06)], [col.clone().multiplyScalar(1.5)], [0.55]);
    }
    g.poly([P(0.35, -0.5), P(0.85, -0.5), P(0.85, 0.5), P(0.35, 0.5)], [col.clone().multiplyScalar(1.1)], [0.25]);
    s.add(CYL6, [x, 9.5, z], [0, 0, 0], [0.015, (9.5 - y0 - h * 0.5) * 2, 0.015], C(0x14151f));
  }
}

function sandstorm(s: Builder, g: Builder, lite: boolean): void {
  const rng = new Rng(7);
  const stone = C(0x5a4630), brass = C(0x6a5226), gold = C(0xffc24a);
  // sun shafts from the high windows of the back wall, slanting down over the stands
  const shafts = lite ? 4 : 8;
  for (let i = 0; i < shafts; i++) {
    const a = ((i + 0.5) / shafts) * Math.PI * 2 + 0.3;
    const top = polar(17.6, a), bot = polar(9.6 + (i % 2) * 1.5, a + 0.12);
    const tx = -Math.sin(a), tz = Math.cos(a);
    const w0 = 0.9 + rng.next() * 0.5, w1 = w0 * 2.6;
    const T = (u: number): [number, number, number] => [top[0] + tx * u * w0, 9.0, top[1] + tz * u * w0];
    const B = (u: number): [number, number, number] => [bot[0] + tx * u * w1, 1.6, bot[1] + tz * u * w1];
    const c = gold.clone().multiplyScalar(0.95);
    g.poly([T(-1), T(0), B(0), B(-1)], [c], [0, 0.3, 0.07, 0]);
    g.poly([T(0), T(1), B(1), B(0)], [c], [0.3, 0, 0, 0.07]);
  }
  // soft dust sheets drifting over the stands
  if (!lite) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.5;
    const [x, z] = polar(13.5 + (i % 3), a);
    const tx = -Math.sin(a), tz = Math.cos(a);
    const w = 4.5, h = 2.4, y0 = 4.4 + (i % 3) * 0.8;
    const c = C(0xd9a45e).multiplyScalar(0.6);
    const P = (u: number, v: number): [number, number, number] => [x + tx * u * w, y0 + v * h, z + tz * u * w];
    g.poly([P(0, 0), P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), P(-1, -1)], [c], [0.2, 0, 0, 0, 0, 0]);
  }
  // hanging canvas banners over the stands (crimson / teal / ochre with a gold border, swallow tail and a sun emblem), low enough to hang in the
  // upper edge of the master shot, strung from a rope ring; plus brass lanterns on cables
  const nb = lite ? 8 : 16;
  const RB = 12.6, topY = 7.0;
  for (let k = 0; k < 8; k++) {
    const th = k * (Math.PI / 4);
    const L = 2 * RB * Math.tan(Math.PI / 8);
    s.add(CYL6, [Math.cos(th) * RB, topY + 0.02, Math.sin(th) * RB], [Math.PI / 2 - th, 0, Math.PI / 2], [0.025, L, 0.025], C(0x2a2016));
  }
  const cols = [0x8a2218, 0x1c6a76, 0xb07a24];
  for (let i = 0; i < nb; i++) {
    const a = ((i + 0.5) / nb) * Math.PI * 2;
    // sit exactly on the rope octagon (apothem RB)
    const kk = Math.floor(((a / (Math.PI / 4)) + 0.5) % 8), tk = kk * (Math.PI / 4);
    const off = a - tk;
    const rr = RB / Math.cos(off);
    const [x, z] = polar(rr, a);
    const nx = Math.cos(tk), nz = Math.sin(tk);
    const tx = -nz, tz = nx;
    const w = 0.55 + (i % 2) * 0.08, top = topY, bot = 3.3 + (i % 3) * 0.3;
    const body = C(cols[i % 3]), tipy = bot - 0.55;
    const P = (u: number, y: number, o = 0): [number, number, number] => [x + tx * u * w - nx * o, y, z + tz * u * w - nz * o];
    for (const side of [0, 1]) {
      const o = side ? 0.02 : -0.02;
      s.poly([P(-1, top, o), P(1, top, o), P(1, bot, o), P(0, tipy, o), P(-1, bot, o)], [body.clone().multiplyScalar(side ? 0.55 : 0.8)]);
    }
    // lighter centre panel with a darker stripe pair (woven canvas look)
    s.poly([P(-0.6, top - 0.1, -0.025), P(0.6, top - 0.1, -0.025), P(0.6, bot + 0.1, -0.025), P(0, tipy + 0.3, -0.025), P(-0.6, bot + 0.1, -0.025)], [body.clone().multiplyScalar(1.1)]);
    for (const sd of [-0.78, 0.78]) s.poly([P(sd - 0.08, top - 0.1, -0.03), P(sd + 0.08, top - 0.1, -0.03), P(sd + 0.08, bot + 0.05, -0.03), P(sd - 0.08, bot + 0.05, -0.03)], [body.clone().multiplyScalar(0.45)]);
    // gold border strip, a glowing sun disc and the pointed hem
    g.poly([P(-1, top - 0.02, -0.03), P(1, top - 0.02, -0.03), P(1, top - 0.2, -0.03), P(-1, top - 0.2, -0.03)], [gold.clone().multiplyScalar(1.1)], [1]);
    const sy = (top + bot) * 0.5 + 0.1;
    g.poly([P(0, sy + 0.3, -0.035), P(0.3, sy, -0.035), P(0, sy - 0.3, -0.035), P(-0.3, sy, -0.035)], [gold.clone().multiplyScalar(1.5)], [1]);
    g.poly([P(-0.95, bot + 0.02, -0.03), P(0, tipy + 0.03, -0.03), P(0.95, bot + 0.02, -0.03), P(0.95, bot + 0.1, -0.03), P(0, tipy + 0.12, -0.03), P(-0.95, bot + 0.1, -0.03)], [gold.clone().multiplyScalar(0.9)], [0.9]);
    // brass finials where the banner meets the rope
    s.add(OCTA, [x + tx * w, top + 0.05, z + tz * w], [0, 0, 0], 0.05, brass);
    s.add(OCTA, [x - tx * w, top + 0.05, z - tz * w], [0, 0, 0], 0.05, brass);
    if (i % 2 === 0) {
      const [lx, lz] = polar(11.0, a + 0.13);
      s.add(CYL6, [lx, 9.6 - 1.4, lz], [0, 0, 0], [0.012, 2.8, 0.012], C(0x222222));
      s.add(CYL8, [lx, 7.5, lz], [0, 0, 0], [0.17, 0.42, 0.17], brass);
      s.add(CONE6, [lx, 7.82, lz], [0, 0, 0], [0.22, 0.2, 0.22], stone);
      g.add(CYL8, [lx, 7.5, lz], [0, 0, 0], [0.12, 0.3, 0.12], gold.clone().multiplyScalar(2.4), false);
    }
  }
}

function ice(s: Builder, g: Builder, lite: boolean): void {
  const rng = new Rng(3);
  const cold = C(0x9fc8dc), tip = C(0xe6f6ff);
  // frost beam ring at r 13 and the truss / back wall beams: icicles hang from all of them
  const A = 13.2;
  const rim = (apo: number, y: number, w: number): void => {
    for (let k = 0; k < 8; k++) {
      const th = k * (Math.PI / 4);
      const L = 2 * apo * Math.tan(Math.PI / 8);
      s.add(BOX, [Math.cos(th) * apo, y, Math.sin(th) * apo], [Math.PI / 2 - th, 0, 0], [L, w * 0.5, w], C(0x2a3a4a));
    }
  };
  rim(A, 8.9, 0.34);
  const icicles = (apo: number, y: number, perEdge: number, size: number): void => {
    for (let k = 0; k < 8; k++) {
      const th = k * (Math.PI / 4);
      const L = 2 * apo * Math.tan(Math.PI / 8);
      const tx = -Math.sin(th), tz = Math.cos(th);
      for (let i = 0; i < perEdge; i++) {
        const t = ((i + 0.3 + rng.next() * 0.4) / perEdge - 0.5) * L;
        const len = (0.4 + rng.next() * rng.next() * 1.8) * size, rad = (0.05 + rng.next() * 0.07) * size;
        const cx = Math.cos(th) * apo + tx * t, cz = Math.sin(th) * apo + tz * t;
        s.add(CONE6, [cx, y - len * 0.5, cz], [0, 0, Math.PI], [rad, len, rad], cold);
        g.add(CONE6, [cx, y - len * 0.8, cz], [0, 0, Math.PI], [rad * 0.35, len * 0.4, rad * 0.35], tip.clone().multiplyScalar(1.5), false);
      }
    }
  };
  // icicle fringe along the lip of the cross-over aisle wall (stand fascia, hangs into the master shot) and a frosted rim cap on it
  const stepYc = -0.5 + 0.32 * 5 + 0.8, aisleA = 13.55 + 0.02;
  {
    const apo = aisleA;
    for (let k = 0; k < 8; k++) {
      const th = k * (Math.PI / 4);
      const L = 2 * apo * Math.tan(Math.PI / 8);
      const tx = -Math.sin(th), tz = Math.cos(th);
      const nx = Math.cos(th), nz = Math.sin(th);
      s.add(BOX, [nx * (apo + 0.03), stepYc + 0.01, nz * (apo + 0.03)], [Math.PI / 2 - th, 0, 0], [L, 0.07, 0.24], C(0xcfe6f4));
      const n = lite ? 16 : 34;
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.2 + rng.next() * 0.6) / n - 0.5) * L;
        const len = 0.18 + rng.next() * rng.next() * 0.85, rad = 0.035 + rng.next() * 0.04;
        const cx = nx * (apo - 0.04) + tx * t, cz = nz * (apo - 0.04) + tz * t;
        s.add(CONE6, [cx, stepYc - len * 0.5, cz], [0, 0, Math.PI], [rad, len, rad], i % 3 ? cold : C(0xdff2ff));
        if (i % 2 === 0) g.add(CONE6, [cx, stepYc - len * 0.78, cz], [0, 0, Math.PI], [rad * 0.35, len * 0.42, rad * 0.35], tip.clone().multiplyScalar(1.7), false);
      }
    }
  }
  // frost cap and a fine icicle fringe on the inner face of the media barrier (seen across the ring in every master shot)
  {
    const apo = 7.7 - 0.02, y = -0.5 + 1.04;
    for (let k = 0; k < 8; k++) {
      const th = k * (Math.PI / 4);
      const L = 2 * apo * Math.tan(Math.PI / 8);
      const tx = -Math.sin(th), tz = Math.cos(th), nx = Math.cos(th), nz = Math.sin(th);
      s.add(BOX, [nx * apo, y + 0.045, nz * apo], [Math.PI / 2 - th, 0, 0], [L * 0.97, 0.05, 0.44], C(0xd6ecf8));
      const n = lite ? 22 : 46;
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.2 + rng.next() * 0.6) / n - 0.5) * L * 0.96;
        const len = 0.06 + rng.next() * rng.next() * 0.3, rad = 0.018 + rng.next() * 0.02;
        s.add(CONE6, [nx * (apo - 0.2) + tx * t, y - len * 0.5, nz * (apo - 0.2) + tz * t], [0, 0, Math.PI], [rad, len, rad], i % 3 ? cold : C(0xe4f4ff));
      }
    }
  }
  icicles(A, 8.75, lite ? 5 : 9, 1);
  icicles(6.2, 8.3, lite ? 3 : 6, 0.7);
  icicles(18.1, 9.35, lite ? 4 : 7, 1.1);
  // ice crystal clusters at the stair corners behind the last row
  const R = 17.55 / Math.cos(Math.PI / 8);
  const PRISM = new CylinderGeometry(1, 1, 1, 6, 1);
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * (Math.PI / 4);
    const [x, z] = polar(R + 0.2, a);
    const n = lite ? 3 : 6;
    for (let i = 0; i < n; i++) {
      const h = 1.2 + rng.next() * 2.6, r = 0.14 + rng.next() * 0.16;
      const ox = (rng.next() - 0.5) * 1.1, oz = (rng.next() - 0.5) * 1.1;
      const lean = [(rng.next() - 0.5) * 0.5, 0, (rng.next() - 0.5) * 0.5] as [number, number, number];
      const lr: [number, number, number] = [0, lean[0], lean[2]];
      const y0 = 3.0;
      g.add(PRISM, [x + ox, y0 + h * 0.5, z + oz], lr, [r, h, r], C(0x66c8ff).multiplyScalar(0.7 + rng.next() * 0.5), false);
      g.add(CONE6, [x + ox + lean[2] * -h * 0.5, y0 + h + r * 0.9, z + oz + lean[0] * h * 0.5], lr, [r, r * 1.8, r], tip.clone().multiplyScalar(1.4), false);
    }
  }
}

function canal(s: Builder, g: Builder, lite: boolean): void {
  const orange = C(0x8a4a22), teal = C(0x1d5662), dark = C(0x1a2128), rust = C(0x7a3226);
  // bowstring bridge girders over the stands, and shipping containers hanging from them
  const arches = lite ? [-13.5, 13.5] : [-15, -12, 12, 15];
  for (const off of arches) {
    const half = Math.sqrt(Math.max(1, 17.4 * 17.4 - off * off)) * 0.97;
    const N = 14;
    const pt = (i: number): Vector3 => {
      const u = (i / N) * 2 - 1;
      return new Vector3(u * half, 8.1 + 1.25 * (1 - u * u), off);
    };
    for (const ax of [0, 1]) {
      const T = (v: Vector3): Vector3 => (ax ? new Vector3(v.z, v.y, v.x) : v);
      for (let i = 0; i < N; i++) span(s, T(pt(i)), T(pt(i + 1)), 0.34, 0.3, orange);
      s.add(BOX, ax ? [off, 7.95, 0] : [0, 7.95, off], [ax ? Math.PI / 2 : 0, 0, 0], [half * 2, 0.26, 0.4], teal);
      for (let i = 1; i < N; i += 1) {
        const a = pt(i);
        const top = T(a), bot = T(new Vector3(a.x, 7.95, off));
        span(s, bot, top, 0.07, 0.07, dark);
      }
    }
  }
  const cols = [teal, C(0x9a3a22), C(0x7a6a22), C(0x2a4a7a)];
  for (let i = 0; i < 3; i++) {
    const a = 0.4 + i * 2.1;
    const [x, z] = polar(12.6, a);
    const col = cols[i % cols.length];
    const yaw = -a + Math.PI / 2, ax = Math.cos(a + Math.PI / 2), az = Math.sin(a + Math.PI / 2);
    s.add(BOX, [x, 6.4, z], [yaw, 0, 0], [5.6, 2.2, 2.2], col);
    for (let k = -9; k <= 9; k++) s.add(BOX, [x + ax * k * 0.29, 6.4, z + az * k * 0.29], [yaw, 0, 0], [0.1, 2.26, 2.26], col.clone().multiplyScalar(0.62));
    for (const sx of [-1, 1]) s.add(BOX, [x + ax * sx * 2.8, 6.4, z + az * sx * 2.8], [yaw, 0, 0], [0.12, 2.3, 2.3], dark);
    s.add(CYL6, [x, 8.25, z], [0, 0, 0], [0.03, 3.6, 0.03], dark);
    s.add(BOX, [x, 7.55, z], [yaw, 0, 0], [5.8, 0.1, 0.1], rust);
  }
  // mooring lanterns (orange) on the girders
  for (let i = 0; i < (lite ? 4 : 8); i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    const [x, z] = polar(15.6, a);
    s.add(CYL6, [x, 8.3, z], [0, 0, 0], [0.012, 1.4, 0.012], dark);
    g.add(CYL8, [x, 7.5, z], [0, 0, 0], [0.13, 0.22, 0.13], C(0xff8a3c).multiplyScalar(2.4), false);
  }
}

function carnival(s: Builder, g: Builder, lite: boolean): void {
  const hues = [0xffd23a, 0xff3da0, 0x2ee86a, 0xff8a2a, 0x35d8ff];
  // striped canopy: eight sloping skirts over the back of the stands with a scalloped lip
  const aIn = 13.0, aOut = 17.6, yIn = 7.7, yOut = 9.3;
  const stripes = lite ? 6 : 10;
  const col = [C(0x1f8a47), C(0xe0b020), C(0xc4286a)];
  for (let k = 0; k < 8; k++) {
    const th = k * (Math.PI / 4);
    const nx = Math.cos(th), nz = Math.sin(th), tx = -nz, tz = nx;
    const Li = 2 * aIn * Math.tan(Math.PI / 8), Lo = 2 * aOut * Math.tan(Math.PI / 8);
    for (let i = 0; i < stripes; i++) {
      const u0 = i / stripes - 0.5, u1 = (i + 1) / stripes - 0.5, um = (u0 + u1) / 2;
      const c = col[(i + k) % col.length];
      const I = (u: number, d = 0): [number, number, number] => [nx * (aIn - d) + tx * u * Li, yIn - d * 0.3, nz * (aIn - d) + tz * u * Li];
      const O = (u: number): [number, number, number] => [nx * aOut + tx * u * Lo, yOut, nz * aOut + tz * u * Lo];
      const cc = c.clone().multiplyScalar(0.62);
      s.poly([I(u0), I(u1), O(u1), O(u0)], [cc]);
      // scallop (a little down-hanging triangle fan) at the lip
      s.poly([I(u0), I(u1), I(um, 0.35)], [c.clone().multiplyScalar(0.8)]);
    }
  }
  // bulb festoons on two rings, hung from the canopy lip
  const rng = new Rng(11);
  const rings = lite ? [12.2] : [12.2, 14.6];
  for (const R of rings) {
    const sections = 16, per = lite ? 6 : 9;
    for (let sct = 0; sct < sections; sct++) {
      const a0 = (sct / sections) * Math.PI * 2, a1 = ((sct + 1) / sections) * Math.PI * 2;
      for (let b = 0; b < per; b++) {
        const t = (b + 0.5) / per;
        const a = a0 + (a1 - a0) * t;
        const sag = Math.sin(t * Math.PI) * 0.7;
        const [x, z] = polar(R + (R > 13 ? 1 : 0), a);
        const y = (R > 13 ? 8.45 : 7.65) - sag;
        g.add(OCTA, [x, y, z], [0, 0, 0], 0.075, C(hues[Math.floor(rng.next() * hues.length)]).multiplyScalar(2.6), false);
      }
      const [x0, z0] = polar(R + (R > 13 ? 1 : 0), a0);
      s.add(CYL6, [x0, (R > 13 ? 8.45 : 7.65) + 0.45, z0], [0, 0, 0], [0.015, 0.9, 0.015], C(0x202020));
    }
  }
  // paper lanterns
  for (let i = 0; i < (lite ? 6 : 12); i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    const [x, z] = polar(15.2, a);
    s.add(CYL6, [x, 8.6, z], [0, 0, 0], [0.01, 1.3, 0.01], C(0x202020));
    g.add(ICO1, [x, 7.5, z], [0, 0, 0], [0.34, 0.42, 0.34], C(hues[i % hues.length]).multiplyScalar(1.5), false);
  }
}

function orbital(s: Builder, g: Builder, lite: boolean): void {
  const rib = C(0x9aa0b8), vio = C(0xb77bff);
  // geodesic dome ribs spanning the hall: spherical cap through the wall top (r 19, y 10) and an apex at y 19
  const R0 = 19.0, y0 = 10.0, h = 9.0;
  const Rs = (R0 * R0 + h * h) / (2 * h), yc = y0 + h - Rs;
  const phiMax = Math.asin(R0 / Rs);
  const pt = (a: number, phi: number): Vector3 => new Vector3(Math.cos(a) * Rs * Math.sin(phi), yc + Rs * Math.cos(phi), Math.sin(a) * Rs * Math.sin(phi));
  const nR = lite ? 8 : 16, seg = lite ? 7 : 11;
  for (let r = 0; r < nR; r++) {
    const a = (r / nR) * Math.PI * 2;
    for (let i = 0; i < seg; i++) {
      const p0 = pt(a, (i / seg) * phiMax), p1 = pt(a, ((i + 1) / seg) * phiMax);
      span(s, p0, p1, 0.26, 0.34, rib);
      if (i > 0) span(g, p0.clone().multiplyScalar(0.996), p1.clone().multiplyScalar(0.996), 0.06, 0.06, vio.clone().multiplyScalar(1.8), false);
    }
  }
  // low lattice arches: 16 rib arcs spring from the back of the stands (y 3.6, r 15.5) and curve over the hall, so they sweep through the
  // top of the master / ringside frame; Earth-light fills the panes between them and a glowing spring ring runs along their feet
  {
    const nA = lite ? 8 : 16;
    const q = (a: number, t: number): [number, number, number] => {
      const r = (1 - t) * (1 - t) * 15.5 + 2 * t * (1 - t) * 14.6 + t * t * 6;
      const y = (1 - t) * (1 - t) * 3.6 + 2 * t * (1 - t) * 9.5 + t * t * 13;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    };
    const earthGlow = C(0x4a9cff);
    const ts = [0, 0.1, 0.2, 0.3, 0.4, 0.5];
    for (let k = 0; k < nA; k++) {
      const a0 = (k / nA) * Math.PI * 2, a1 = ((k + 1) / nA) * Math.PI * 2;
      for (let i = 0; i < ts.length - 1; i++) {
        const p0 = new Vector3(...q(a0, ts[i])), p1 = new Vector3(...q(a0, ts[i + 1]));
        span(s, p0, p1, 0.2, 0.22, rib);
        if (i > 0) span(g, p0.clone().add(new Vector3(0, 0, 0)), p1, 0.04, 0.04, vio.clone().multiplyScalar(2.0), false);
        // Earth-light pane between this rib and the next
        const fade = 0.2 * (1 - ts[i] / 0.5);
        const fade1 = 0.2 * (1 - ts[i + 1] / 0.5);
        g.poly([q(a0, ts[i]), q(a0, ts[i + 1]), q(a1, ts[i + 1]), q(a1, ts[i])], [earthGlow, earthGlow, earthGlow, earthGlow], [fade * 0.45, fade1 * 0.45, fade1 * 0.45, fade * 0.45]);
      }
      // brace between neighbouring ribs at two heights
      for (const t of [0.12, 0.3]) span(s, new Vector3(...q(a0, t)), new Vector3(...q(a1, t)), 0.1, 0.12, rib);
    }
    for (let k = 0; k < nA * 2; k++) {
      const p0 = new Vector3(...q((k / (nA * 2)) * Math.PI * 2, 0.0)), p1 = new Vector3(...q(((k + 1) / (nA * 2)) * Math.PI * 2, 0.0));
      span(g, p0.clone().setY(3.75), p1.setY(3.75), 0.07, 0.07, C(0x7ad8ff).multiplyScalar(2.2), false);
    }
  }
  const rings = lite ? [0.5] : [0.33, 0.66, 0.95];
  for (const f of rings) {
    const n = 32;
    for (let i = 0; i < n; i++) span(s, pt((i / n) * Math.PI * 2, f * phiMax), pt(((i + 1) / n) * Math.PI * 2, f * phiMax), 0.28, 0.26, rib);
  }
}

const BUILD: Record<string, (s: Builder, g: Builder, lite: boolean) => void> = { rustbelt, neon, sandstorm, ice, canal, carnival, orbital };

/** Earth for the orbital hall: a vertex-coloured sphere (oceans, continents, cloud streaks, a night side) high in the sky behind the dome */
function earth(): Mesh {
  const g = new SphereGeometry(1, 28, 18);
  const pa = g.getAttribute('position');
  const cols: number[] = [];
  const rng = new Rng(21);
  const blobs = Array.from({ length: 16 }, () => ({ a: rng.range(0, Math.PI * 2), b: rng.range(-1.1, 1.1), r: rng.range(0.25, 0.6) }));
  const sun = new Vector3(0.7, 0.25, 0.65).normalize();
  for (let i = 0; i < pa.count; i++) {
    _p.fromBufferAttribute(pa, i);
    const lat = Math.asin(_p.y), lon = Math.atan2(_p.z, _p.x);
    let land = 0;
    for (const b of blobs) {
      const dl = Math.abs(((lon - b.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      land = Math.max(land, 1 - Math.hypot(dl, (lat - b.b) * 1.3) / b.r);
    }
    land = Math.max(0, Math.min(1, land * 3));
    const cloud = 0.5 + 0.5 * Math.sin(lon * 5 + Math.sin(lat * 7) * 2) * Math.sin(lat * 9 + lon * 2);
    const c = new Color(0x1a4c9a).lerp(new Color(0x3a7a3a), land).lerp(new Color(0xf0f4ff), Math.max(0, cloud - 0.55) * 1.6 + (Math.abs(lat) > 1.25 ? 0.8 : 0));
    const d = Math.max(0, _p.dot(sun));
    const k = 0.04 + 0.9 * Math.pow(d, 0.8);
    cols.push(c.r * k, c.g * k, c.b * k);
  }
  g.setAttribute('color', new Float32BufferAttribute(cols, 3));
  const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, fog: false }));
  m.position.set(-32, 38, -46);
  m.scale.setScalar(11);
  m.frustumCulled = false;
  return m;
}

export function buildThemeProps(theme: ArenaTheme, lite: boolean): ThemeProps {
  const solid = new Builder(false), glow = new Builder(true);
  BUILD[theme.id]?.(solid, new GlowAdapter(glow) as unknown as Builder, lite);
  const objects: Object3D[] = [];
  const geos: BufferGeometry[] = [];
  const mats: Material[] = [];
  if (!solid.empty) {
    const g = solid.geometry();
    const mat = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
    const m = new Mesh(g, mat);
    m.frustumCulled = false;
    objects.push(m);
    geos.push(g);
    mats.push(mat);
  }
  if (!glow.empty) {
    const g = glow.geometry();
    const mat = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const m = new Mesh(g, mat);
    m.frustumCulled = false;
    m.renderOrder = 8;
    objects.push(m);
    geos.push(g);
    mats.push(mat);
  }
  if (theme.id === 'orbital') {
    const e = earth();
    objects.push(e);
    geos.push(e.geometry);
    mats.push(e.material as Material);
  }
  return {
    objects,
    dispose(): void {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

/**
 * The glow builder takes the same calls as the solid one; solid HDR primitives (`add`) become opaque-looking additive ones with alpha 1,
 * and `poly` carries explicit alphas. Everything in it is unlit.
 */
class GlowAdapter {
  constructor(private b: Builder) {}
  add(g: BufferGeometry, p: [number, number, number], r: [number, number, number], s: [number, number, number] | number, c: Color, lit = false, a = 1): void {
    this.b.add(g, p, r, s, c, lit, a);
  }
  poly(pts: Array<[number, number, number]>, cols: Color[], alphas?: number[]): void {
    this.b.poly(pts, cols, alphas);
  }
}
