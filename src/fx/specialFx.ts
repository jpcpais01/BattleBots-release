import {
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  BoxGeometry,
  BufferGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../anim/curves';
import { SPECIALS, specialOfMove, type SpecialId } from '../bots/data/specials';
import type { Fighter } from '../combat/fighter';
import type { SpecialEvent, SpecialsSystem } from '../combat/specials';
import { TILE, type Particles } from './particles';

/**
 * Visuals of the twelve part specials (bots/data/specials.ts). Built on the shared particle system (billboards, additive, one draw call) plus
 * four tiny pooled meshes that particles cannot do: flat ground rings (the Earthquake, the Arc Sweep, the wall slam), the wrecking ball and its
 * chain, and the Shield Bash hex plane. Every mesh is added to the scene at construction and parked far below the floor while idle, so the
 * scene's one-time precompile sees every material and nothing compiles mid-fight; all rates scale with the quality tier (`level`).
 *
 * Discrete moments come from the authored cues (`sp:<id>:<stage>`) and from the gameplay events (`SpecialsSystem.onEvent`); continuous effects
 * (thruster flames, charge arcs, saw sparks, the flame cone, burning parts) poll the move runner once per render frame.
 */

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _d = new Vector3();
const Y_AXIS = new Vector3(0, 1, 0);
const PARK = -200;
const Z_AXIS = new Vector3(0, 0, 1);

interface Ring {
  mesh: Mesh;
  mat: MeshBasicMaterial;
  t: number;
  life: number;
  r0: number;
  r1: number;
  a: number;
  active: boolean;
}

const RINGS = 4;
/** Buzzsaw blade: outer (blur ring) radius in metres, how far ahead of the fist its centre rides, tilt of its plane toward the strike direction, spin (rad/s) */
const SAW_R = 0.6;
const SAW_LEAD = 0.2;
const SAW_TILT = 0.35;
const SAW_SPIN = 9;

function ringTexture(cracks: boolean): CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, S, S);
  const cx = S / 2;
  const grad = g.createRadialGradient(cx, cx, S * 0.34, cx, cx, S * 0.5);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.8, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  if (cracks) {
    // radial cracks over a dim disc: the floor splits
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    let s = 11;
    const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * 6.283 + rnd() * 0.2;
      let x = cx;
      let y = cx;
      g.lineWidth = 1.5 + rnd() * 2;
      g.beginPath();
      g.moveTo(x, y);
      const len = S * (0.2 + rnd() * 0.28);
      for (let k = 1; k <= 6; k++) {
        const d = (len * k) / 6;
        const aa = a + (rnd() - 0.5) * 0.35;
        x = cx + Math.cos(aa) * d;
        y = cx + Math.sin(aa) * d;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** a crisp shock ring (hard bright rim, thin faint inner disc, a few spokes) for the oriented impact rings */
function shockTexture(): CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const cx = S / 2;
  const grad = g.createRadialGradient(cx, cx, 0, cx, cx, S * 0.5);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  grad.addColorStop(0.78, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.88, 'rgba(255,255,255,1)');
  grad.addColorStop(0.925, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.97, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 6.283 + (i % 3) * 0.05;
    const r0 = S * (0.5 * 0.62), r1 = S * 0.5 * (0.8 + (i % 2) * 0.1);
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cx + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1);
    g.stroke();
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/**
 * chrome look of the piston ram, painted over the cylinder uv: v 0..0.45 polished chrome (a studio-reflection gradient round the circumference:
 * dark horizon, soft white band, dark core, hard specular), 0.45..0.55 dark steel collars, 0.55..1 the hot amber band. The emissive map lights the hot band and adds a faint self-lit chrome sheen.
 */
function pistonTextures(): { map: CanvasTexture; glow: CanvasTexture } {
  const W = 64, H = 64;
  const mk = (paint: (u: number, v: number) => [number, number, number]): CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const [r, gg, b] = paint((x + 0.5) / W, 1 - (y + 0.5) / H);
        const o = (y * W + x) * 4;
        img.data[o] = r;
        img.data[o + 1] = gg;
        img.data[o + 2] = b;
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping;
    return t;
  };
  const prof = (u: number): number => {
    // piecewise reflection profile, wraps at u=1
    const k: Array<[number, number]> = [[0, 0.22], [0.12, 0.62], [0.2, 0.98], [0.3, 0.5], [0.45, 0.1], [0.58, 0.38], [0.72, 0.8], [0.8, 1.0], [0.9, 0.55], [1, 0.22]];
    for (let i = 1; i < k.length; i++) if (u <= k[i][0]) { const a = k[i - 1], b = k[i]; const t = (u - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t); }
    return 0.22;
  };
  const map = mk((u, v) => {
    if (v < 0.45) { const l = 255 * Math.min(1, (0.3 + 0.7 * prof(u)) * (0.92 + 0.08 * Math.sin(v * 90)) * 1.15); return [l * 0.97, l, l * 1.05 > 255 ? 255 : l * 1.05]; }
    if (v < 0.55) { const l = 255 * (0.2 + 0.14 * prof(u)); return [l, l, l * 1.05]; }
    const l = 0.75 + 0.25 * prof(u);
    return [255 * l, 190 * l, 90 * l];
  });
  const glow = mk((u, v) => (v < 0.45 ? [105 * (0.1 + 0.9 * prof(u)), 112 * (0.1 + 0.9 * prof(u)), 124 * (0.1 + 0.9 * prof(u))] : v < 0.55 ? [0, 0, 0] : [255 * (0.8 + 0.2 * prof(u)), 120 * (0.8 + 0.2 * prof(u)), 25]));
  return { map, glow };
}

/** the telescoping ram along +Z (unit length, scaled in z by the extension): housing, three nested stages with collars, a hot-banded head */
function pistonGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  // [z0, z1, radius at z0, radius at z1, uv band start]
  const spec: Array<[number, number, number, number, number]> = [
    [0.0, 0.12, 0.108, 0.1, 0.5], // housing collar (dark steel)
    [0.12, 0.42, 0.082, 0.08, 0.0], // stage 1
    [0.42, 0.46, 0.1, 0.1, 0.5], // collar
    [0.46, 0.72, 0.064, 0.062, 0.0], // stage 2
    [0.72, 0.755, 0.08, 0.08, 0.5], // collar
    [0.755, 0.93, 0.05, 0.048, 0.0], // stage 3
    [0.93, 1.0, 0.072, 0.075, 0.55], // head with the hot band
  ];
  for (const [z0, z1, r0, r1, band] of spec) {
    const g = new CylinderGeometry(r1, r0, z1 - z0, 14, 1, false);
    g.translate(0, (z0 + z1) / 2, 0);
    g.rotateX(Math.PI / 2);
    const uv = g.getAttribute('uv');
    // remap the side's v (0..1) into the texture band, the caps into the dark-steel band
    const span = band === 0 ? 0.45 : band === 0.5 ? 0.1 : 0.45;
    for (let i = 0; i < uv.count; i++) uv.setY(i, band + 0.02 + (uv.getY(i) * 0.96 * span));
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

function hexTexture(): CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const rad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rad.addColorStop(0, 'rgba(120,230,255,0.35)');
  rad.addColorStop(0.75, 'rgba(120,230,255,0.22)');
  rad.addColorStop(1, 'rgba(120,230,255,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(200,250,255,0.9)';
  g.lineWidth = 3;
  const R = 26;
  for (let row = -1; row < 9; row++) {
    for (let col = -1; col < 9; col++) {
      const x = col * R * 1.73 + (row & 1 ? R * 0.865 : 0);
      const y = row * R * 1.5;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * 6.283 + 0.5236;
        const px = x + Math.cos(a) * R * 0.94;
        const py = y + Math.sin(a) * R * 0.94;
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.stroke();
    }
  }
  // fade the rim
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S / 2);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(0.7, 'rgba(0,0,0,0.9)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, S, S);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/**
 * the Buzzsaw blade, drawn for broadcast distance: a crisp 14-tooth steel disc (hooked teeth, slots, hub hole, hot orange rim) inside a pale
 * radial motion-blur ring of swept arcs. The disc is ~1.0 m across (blade 0.76 of the radius, blur out to the edge); normal alpha blending.
 */
function sawTexture(): CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, S, S);
  const cx = S / 2;
  // motion-blur ring: a soft orange-white halo plus swept arcs of different lengths
  const halo = g.createRadialGradient(cx, cx, cx * 0.7, cx, cx, cx);
  halo.addColorStop(0, 'rgba(255,200,120,0.385)');
  halo.addColorStop(0.45, 'rgba(255,170,80,0.224)');
  halo.addColorStop(1, 'rgba(255,140,50,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a0 = (i / 26) * Math.PI * 2 + ((i * 37) % 11) * 0.03;
    const len = 0.25 + ((i * 53) % 7) * 0.09;
    g.strokeStyle = `rgba(255,${225 - ((i * 29) % 60)},${170 - ((i * 17) % 70)},${(0.35 + ((i * 13) % 5) * 0.1) * 0.75})`;
    g.lineWidth = cx * (0.025 + ((i * 7) % 4) * 0.012);
    g.beginPath();
    g.arc(cx, cx, cx * (0.8 + ((i * 19) % 9) * 0.02), a0, a0 + len);
    g.stroke();
  }
  // the blade: toothed silhouette
  const N = 14;
  const rb = cx * 0.7;
  const rt = cx * 0.8;
  g.beginPath();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const w = (Math.PI * 2) / N;
    if (i === 0) g.moveTo(cx + Math.cos(a) * rb, cx + Math.sin(a) * rb);
    else g.lineTo(cx + Math.cos(a) * rb, cx + Math.sin(a) * rb);
    g.lineTo(cx + Math.cos(a + w * 0.2) * rt, cx + Math.sin(a + w * 0.2) * rt);
    g.lineTo(cx + Math.cos(a + w * 0.55) * rb, cx + Math.sin(a + w * 0.55) * rb);
  }
  g.closePath();
  const steel = g.createRadialGradient(cx, cx, cx * 0.1, cx, cx, rt);
  steel.addColorStop(0, 'rgba(120,126,140,1)');
  steel.addColorStop(0.55, 'rgba(176,182,196,1)');
  steel.addColorStop(0.88, 'rgba(215,200,180,1)');
  steel.addColorStop(1, 'rgba(255,180,90,1)');
  g.fillStyle = steel;
  g.fill();
  g.lineWidth = cx * 0.02;
  g.strokeStyle = 'rgba(70,52,40,0.9)';
  g.stroke();
  // inner groove, slots and the hub
  g.strokeStyle = 'rgba(90,96,110,0.85)';
  g.lineWidth = cx * 0.035;
  g.beginPath();
  g.arc(cx, cx, cx * 0.5, 0, Math.PI * 2);
  g.stroke();
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,0.9)';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.2;
    g.beginPath();
    g.ellipse(cx + Math.cos(a) * cx * 0.36, cx + Math.sin(a) * cx * 0.36, cx * 0.09, cx * 0.035, a + Math.PI / 2, 0, Math.PI * 2);
    g.fill();
  }
  g.beginPath();
  g.arc(cx, cx, cx * 0.14, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = cx * 0.04;
  g.beginPath();
  g.arc(cx, cx, cx * 0.19, 0, Math.PI * 2);
  g.stroke();
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export class SpecialFx {
  private readonly P: Particles;
  private readonly sp: SpecialsSystem;
  private readonly f: [Fighter, Fighter];
  private readonly rings: Ring[] = [];
  private readonly crack: Ring;
  /** crisp oriented shock ring of the Piston Punch impact */
  private readonly shock: Ring;
  private readonly ball: Mesh;
  private readonly links: Mesh[] = [];
  private readonly shield: Mesh[] = [];
  /** the hydraulic ram of the Piston Punch (one per fighter) and the spinning blades of the Buzzsaw (one per fighter) */
  private readonly rods: Mesh[] = [];
  private readonly tip: Vector3[] = [new Vector3(), new Vector3()];
  private readonly tipOn = [0, 0];
  private readonly discs: Mesh[] = [];
  private readonly shieldMat: MeshBasicMaterial[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly warmTex: CanvasTexture[] = [];
  /** quality: 1 = full rate; the scene passes `gl.fxLevel` mapped to a rate multiplier */
  rate = 1;
  /** seeds the little randomness (own xorshift: nothing here may touch the sim rng) */
  private seed = 987654321;
  /** victims whose body is arcing (tesla / arc sweep) until particle time */
  private readonly elec = [0, 0];
  private readonly elecNext = [0, 0];
  private readonly arcNext = [0, 0];
  private readonly prev: Vector3[] = [new Vector3(), new Vector3()];
  private readonly prevOk = [false, false];
  private readonly shieldUntil = [0, 0];
  private readonly scene: Scene;

  constructor(scene: Scene, particles: Particles, specials: SpecialsSystem, fighters: [Fighter, Fighter]) {
    this.scene = scene;
    this.P = particles;
    this.sp = specials;
    this.f = fighters;
    const planeG = new PlaneGeometry(2, 2);
    planeG.rotateX(-Math.PI / 2);
    this.disposables.push(planeG);
    const mkRing = (tex: CanvasTexture): Ring => {
      const mat = new MeshBasicMaterial({ map: tex, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false, color: 0xffffff });
      const mesh = new Mesh(planeG, mat);
      mesh.position.set(0, PARK, 0);
      mesh.renderOrder = 18;
      mesh.name = 'specialRing';
      scene.add(mesh);
      this.disposables.push(mat);
      return { mesh, mat, t: 0, life: 1, r0: 0.2, r1: 3, a: 1, active: false };
    };
    const t0 = ringTexture(false);
    const t1 = ringTexture(true);
    this.disposables.push(t0, t1);
    this.warmTex.push(t0, t1);
    for (let i = 0; i < RINGS; i++) this.rings.push(mkRing(t0));
    this.crack = mkRing(t1);
    const ts = shockTexture();
    this.disposables.push(ts);
    this.warmTex.push(ts);
    this.shock = mkRing(ts);
    // the wrecking ball: a scrap iron sphere on a short chain
    const bm = new MeshStandardMaterial({ color: 0x4a4038, roughness: 0.55, metalness: 0.85 });
    const bg = new SphereGeometry(0.2, 18, 12);
    this.ball = new Mesh(bg, bm);
    this.ball.position.set(0, PARK, 0);
    this.ball.name = 'wreckBall';
    scene.add(this.ball);
    const lg = new BoxGeometry(0.07, 0.035, 0.11);
    for (let i = 0; i < 6; i++) {
      const l = new Mesh(lg, bm);
      l.position.set(0, PARK, 0);
      scene.add(l);
      this.links.push(l);
    }
    this.disposables.push(bm, bg, lg);
    // the shield bash hex plane (one per fighter)
    const hx = hexTexture();
    const sg = new PlaneGeometry(0.9, 0.9);
    this.disposables.push(hx, sg);
    this.warmTex.push(hx);
    for (let i = 0; i < 2; i++) {
      const m = new MeshBasicMaterial({ map: hx, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false, opacity: 0 });
      const mesh = new Mesh(sg, m);
      mesh.position.set(0, PARK, 0);
      mesh.renderOrder = 19;
      mesh.name = 'bashShield';
      scene.add(mesh);
      this.shield.push(mesh);
      this.shieldMat.push(m);
      this.disposables.push(m);
    }
    // the piston ram: a chrome rod along +Z with a hot tip
    const rg = pistonGeometry();
    const pt = pistonTextures();
    const rm = new MeshStandardMaterial({ color: 0xffffff, map: pt.map, roughness: 0.3, metalness: 0.4, emissive: 0xffffff, emissiveMap: pt.glow, emissiveIntensity: 1.4 });
    this.disposables.push(rg, rm, pt.map, pt.glow);
    this.warmTex.push(pt.map, pt.glow);
    // the saw blade: a toothed disc cut out by its alpha, facing sideways so the teeth run into the target
    const dg = new CircleGeometry(SAW_R, 40);
    const dt = sawTexture();
    this.disposables.push(dg, dt);
    this.warmTex.push(dt);
    for (let i = 0; i < 2; i++) {
      const rod = new Mesh(rg, rm);
      rod.position.set(0, PARK, 0);
      rod.name = 'pistonRod';
      scene.add(rod);
      this.rods.push(rod);
      // depth-tested against the attacker's forearm (pulled toward the camera by a polygon offset so it still wins against the fist it rides on);
      // while buried in the target the update drops the depth test for a few frames so the disc stays readable. One material per fighter, same program.
      const dm = new MeshBasicMaterial({ map: dt, transparent: true, depthWrite: false, depthTest: true, side: DoubleSide, fog: false, color: 0xffffff });
      dm.color.setRGB(1.0, 0.95, 0.9);
      dm.opacity = 0.82;
      dm.polygonOffset = true;
      dm.polygonOffsetFactor = -3;
      dm.polygonOffsetUnits = -6;
      this.disposables.push(dm);
      const disc = new Mesh(dg, dm);
      disc.position.set(0, PARK, 0);
      disc.name = 'sawDisc';
      disc.renderOrder = 19;
      scene.add(disc);
      this.discs.push(disc);
    }
  }

  /**
   * Optional warm-up (call once while the loading screen is up, e.g. `spfx.warm(gl.renderer)`): every special program is already compiled by the
   * scene precompile (all pooled meshes live in the scene, parked), but their canvas textures would only be uploaded to the GPU at the first
   * special of the fight; this uploads them up front so that first move does not hitch.
   */
  warm(renderer: { initTexture(t: CanvasTexture): void }): void {
    for (const t of this.warmTex) renderer.initTexture(t);
  }

  dispose(): void {
    for (const m of this.rods) this.scene.remove(m);
    for (const m of this.discs) this.scene.remove(m);
    for (const r of this.rings) this.scene.remove(r.mesh);
    this.scene.remove(this.crack.mesh);
    this.scene.remove(this.shock.mesh);
    this.scene.remove(this.ball);
    for (const l of this.links) this.scene.remove(l);
    for (const s of this.shield) this.scene.remove(s);
    for (const d of this.disposables) d.dispose();
  }

  // ---- helpers -----------------------------------------------------------------------------------------------------------------

  private rnd(): number {
    this.seed ^= this.seed << 13;
    this.seed ^= this.seed >>> 17;
    this.seed ^= this.seed << 5;
    return ((this.seed >>> 0) % 100000) / 100000;
  }
  private rr(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }
  /** a count scaled by the effect budget */
  private n(k: number): number {
    return Math.max(1, Math.round(k * this.rate));
  }

  private glow(x: number, y: number, z: number, size: number, r: number, g: number, b: number, life = 0.14, a = 0.9): void {
    this.P.emit(x, y, z, 0, 0, 0, life, size * 0.8, size, r, g, b, a, r * 0.5, g * 0.4, b * 0.5, 0, 0, 0, 0, 0, TILE.glow, 1);
  }
  private flare(x: number, y: number, z: number, size: number, r: number, g: number, b: number, life = 0.16): void {
    this.P.emit(x, y, z, 0, 0, 0, life, size, size * 1.5, r, g, b, 0.8, r * 0.7, g * 0.5, b * 0.4, 0, 0, 0, 0, 0, TILE.flare, 1);
  }
  private ringBb(x: number, y: number, z: number, s0: number, s1: number, r: number, g: number, b: number, life = 0.3, a = 0.9): void {
    this.P.emit(x, y, z, 0, 0, 0, life, s0, s1, r, g, b, a, r * 0.5, g * 0.5, b * 0.5, 0, 0, 0, 0, 0, TILE.ring, 1);
  }
  /** fast streaks along a direction (speed lines, thrust bursts) */
  private streaks(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, speed: number, spread: number, r: number, g: number, b: number, life = 0.28, size = 0.12): void {
    for (let i = 0; i < n; i++) {
      const s = speed * this.rr(0.55, 1.2);
      this.P.emit(
        x, y, z, dx * s + this.rr(-1, 1) * spread, dy * s + this.rr(-1, 1) * spread, dz * s + this.rr(-1, 1) * spread,
        life * this.rr(0.7, 1.2), size, size * 0.4, r, g, b, 1, r * 0.4, g * 0.3, b * 0.3, 0, 0, 0.8, 0, 3.4, TILE.streak, 1,
      );
    }
  }
  /**
   * flame / thruster particles: stretched, noise-eroded tongues. Hot fire runs orange -> deep red and goes partly opaque (additive 0.55) so that
   * dozens of overlapping tongues stay orange instead of summing to white; thrusters (`cold`) are a cyan-blue tongue with a violet-blue tail.
   */
  private flames(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, speed: number, spread: number, size: number, cold: boolean, life = 0.36): void {
    for (let i = 0; i < n; i++) {
      const s = speed * this.rr(0.6, 1.15);
      const h = this.rr(0.85, 1.1);
      this.P.emit(
        x + this.rr(-0.02, 0.02), y + this.rr(-0.02, 0.02), z + this.rr(-0.02, 0.02),
        dx * s + this.rr(-1, 1) * spread, dy * s + this.rr(-1, 1) * spread + (cold ? 0 : 0.5), dz * s + this.rr(-1, 1) * spread,
        life * this.rr(0.7, 1.2), size * 0.55, size * (cold ? 0.5 : 1.15),
        cold ? 0.45 * h : 1.7 * h, cold ? 1.05 * h : 0.8 * h, cold ? 1.9 * h : 0.14 * h, 0.8,
        cold ? 0.3 : 0.62, cold ? 0.18 : 0.07, cold ? 1.1 : 0.015, 0.45,
        cold ? 0 : -0.6, 1.4, 0, 3.2, TILE.lick, 0.55,
      );
    }
  }
  private smoke(x: number, y: number, z: number, n: number, size: number, dark = 0.2, rise = 0.8): void {
    this.P.smoke(x, y, z, n, size, 1.3, rise, dark);
  }
  private dustRing(x: number, z: number, n: number, speed: number, size: number): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + this.rr(-0.1, 0.1);
      const s = speed * this.rr(0.75, 1.2);
      this.P.emit(x + Math.cos(a) * 0.2, 0.06, z + Math.sin(a) * 0.2, Math.cos(a) * s, this.rr(0.15, 0.6), Math.sin(a) * s, this.rr(0.6, 1.0), size * 0.5, size * 1.7, 0.62, 0.55, 0.46, 0.5, 0.42, 0.38, 0.33, 0, -0.1, 2.6, this.rr(-1, 1), 0, TILE.dust, 0);
    }
  }
  /** a ring of streaks in the plane perpendicular to the horizontal direction (dx,dz): a shock disc that reads from every camera angle */
  private discBurst(x: number, y: number, z: number, dx: number, dz: number, n: number, speed: number, r: number, g: number, b: number, life = 0.3, size = 0.14): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + this.rr(-0.14, 0.14);
      const cu = Math.cos(a) * speed * this.rr(0.8, 1.15);
      const sv = Math.sin(a) * speed * this.rr(0.8, 1.15);
      this.P.emit(
        x, y, z, -dz * sv + dx * speed * 0.12, cu, dx * sv + dz * speed * 0.12, life * this.rr(0.8, 1.15), size, size * 0.35, r, g, b, 1, r * 0.35, g * 0.3, b * 0.3, 0,
        0, 2.6, 0, 3.8, TILE.streak, 1,
      );
    }
  }
  /** slow glowing embers that drift up and cool from orange to dull red */
  private embers(x: number, y: number, z: number, n: number, spread: number, rise: number): void {
    for (let i = 0; i < n; i++) {
      this.P.emit(
        x + this.rr(-0.06, 0.06), y, z + this.rr(-0.06, 0.06), this.rr(-1, 1) * spread, rise * this.rr(0.5, 1.4), this.rr(-1, 1) * spread,
        this.rr(0.8, 1.7), 0.1, 0.03, 2.8, 1.25, 0.3, 1, 0.8, 0.1, 0.02, 0.2, -1.4, 0.8, 0, 2.2, TILE.streak, 1,
      );
    }
  }
  /** soft pale vapour that stays where it was born (contrails, condensation) */
  private vapor(x: number, y: number, z: number, n: number, size: number, r: number, g: number, b: number, life = 0.9, a = 0.4): void {
    for (let i = 0; i < n; i++) {
      this.P.emit(
        x + this.rr(-0.05, 0.05), y + this.rr(-0.05, 0.05), z + this.rr(-0.05, 0.05), this.rr(-0.3, 0.3), this.rr(0, 0.3), this.rr(-0.3, 0.3),
        life * this.rr(0.8, 1.2), size * 0.5, size * 2.0, r, g, b, a, r * 0.6, g * 0.65, b * 0.7, 0, -0.1, 1.4, this.rr(-1, 1), 0, this.rnd() < 0.5 ? TILE.smoke : TILE.smoke2, 0,
      );
    }
  }
  /**
   * the Tesla discharge: `n` separate jagged arcs from the fist to different points of the target's body (chest, head, hips, hands), each a
   * 7-segment polyline with a cyan fringe and a blue-violet core. Wide enough (about 0.2 m) to read at broadcast distance on a phone.
   */
  private teslaArcs(f: Fighter, from: Vector3, n: number, w = 0.3): void {
    const J = f.opp.bot.joints;
    const pts = [J.chest, J.head, J.pelvis, J.hand.L, J.hand.R, J.chest];
    const far = Math.hypot(f.opp.x - f.x, f.opp.z - f.z);
    const fx = Math.sin(f.yaw);
    const fz = Math.cos(f.yaw);
    const o = (this.rnd() * pts.length) | 0;
    for (let i = 0; i < n; i++) {
      if (far < 3.4) {
        pts[(o + i) % pts.length].getWorldPosition(_c);
        _c.x -= fx * 0.12;
        _c.z -= fz * 0.12;
      } else {
        // no target in reach: the arcs fan out in front of the fist
        _c.set(from.x + fx * 1.3 + this.rr(-0.5, 0.5), from.y + this.rr(-0.4, 0.5), from.z + fz * 1.3 + this.rr(-0.5, 0.5));
      }
      const len = Math.hypot(_c.x - from.x, _c.y - from.y, _c.z - from.z);
      this.bolt(from.x, from.y, from.z, _c.x, _c.y, _c.z, 7, 0.1 + len * 0.12, 0.5, 1.2, 2.6, w * this.rr(0.8, 1.15));
    }
  }
  /** three long crossing streaks in the plane facing (dx,dz): the gash of a blade */
  private gash(x: number, y: number, z: number, dx: number, dz: number, r: number, g: number, b: number): void {
    for (let i = 0; i < 3; i++) {
      const a = -0.7 + i * 0.7 + this.rr(-0.12, 0.12);
      const s = 12 * this.rr(0.9, 1.2);
      const ux = -dz;
      const uz = dx;
      this.P.emit(x - ux * Math.cos(a) * 0.2, y - Math.sin(a) * 0.2, z - uz * Math.cos(a) * 0.2, ux * Math.cos(a) * s, Math.sin(a) * s, uz * Math.cos(a) * s, 0.2, 0.26, 0.05, 2.6, 2.2, 2.2, 1, r, g, b, 0, 0, 3.2, 0, 5.5, TILE.streak, 1);
    }
  }
  /** a jagged bolt of stretched streaks: bright white core with a coloured glow, lives one flicker */
  private bolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, segs: number, amp: number, r: number, g: number, b: number, w = 0.22): void {
    let px = ax;
    let py = ay;
    let pz = az;
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    for (let i = 1; i <= segs; i++) {
      const k = i / segs;
      const last = i === segs;
      const jx = last ? 0 : this.rr(-amp, amp);
      const jy = last ? 0 : this.rr(-amp, amp);
      const jz = last ? 0 : this.rr(-amp, amp);
      const x = ax + dx * k + jx;
      const y = ay + dy * k + jy;
      const z = az + dz * k + jz;
      const sx = x - px;
      const sy = y - py;
      const sz = z - pz;
      const L = Math.hypot(sx, sy, sz);
      if (L > 1e-4) {
        const mx = (x + px) * 0.5;
        const my = (y + py) * 0.5;
        const mz = (z + pz) * 0.5;
        const vx = (sx / L) * 0.03;
        const vy = (sy / L) * 0.03;
        const vz = (sz / L) * 0.03;
        const life = 0.1;
        // cyan fringe (wide, soft) under a blue-violet body; no white core, so the arc stays a readable coloured line
        this.P.emit(mx, my, mz, vx, vy, vz, life, w * 3.4, w * 2.6, r * 0.45, g * 0.95, b * 0.7, 0.8, r * 0.2, g * 0.5, b * 0.4, 0, 0, 2, 0, (L * 1.3) / (w * 3.4 * 0.35), TILE.streak, 1);
        this.P.emit(mx, my, mz, vx, vy, vz, life, w * 1.5, w * 1.1, 1.1, 0.75, 2.2, 1, 0.5, 0.4, 1.4, 0, 0, 2, 0, (L * 1.25) / (w * 1.5 * 0.35), TILE.streak, 1);
      }
      px = x;
      py = y;
      pz = z;
    }
  }

  private startRing(idx: number, x: number, z: number, r0: number, r1: number, life: number, r: number, g: number, b: number, a = 1, y = 0.06): void {
    const ring = idx < 0 ? this.crack : this.rings.find((q) => !q.active) ?? this.rings[0];
    ring.active = true;
    ring.t = 0;
    ring.life = life;
    ring.r0 = r0;
    ring.r1 = r1;
    ring.a = a;
    ring.mat.color.setRGB(r, g, b);
    ring.mesh.position.set(x, y, z);
    ring.mesh.scale.setScalar(r0);
  }

  /**
   * a crisp shock ring standing at the contact point, its plane perpendicular to the strike direction (dx,dz) but tilted 37 degrees about the
   * vertical so it still reads as an ellipse from a side or an end-on camera
   */
  private startShock(x: number, y: number, z: number, dx: number, dz: number, r0: number, r1: number, life: number, r: number, g: number, b: number): void {
    const ring = this.shock;
    ring.active = true;
    ring.t = 0;
    ring.life = life;
    ring.r0 = r0;
    ring.r1 = r1;
    ring.a = 1;
    ring.mat.color.setRGB(r, g, b);
    ring.mesh.position.set(x, y, z);
    ring.mesh.scale.setScalar(r0);
    _d.set(dx * 0.8 + dz * 0.6, 0.04, dz * 0.8 - dx * 0.6).normalize();
    ring.mesh.quaternion.setFromUnitVectors(Y_AXIS, _d);
  }
  /** dust thrown off the target along the strike: soft brown-grey blobs kicked forward and up */
  private impactDust(x: number, y: number, z: number, dx: number, dz: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const s = this.rr(0.8, 2.6);
      this.P.emit(
        x + this.rr(-0.08, 0.08), y + this.rr(-0.15, 0.1), z + this.rr(-0.08, 0.08), dx * s + this.rr(-0.8, 0.8), this.rr(0.1, 0.9), dz * s + this.rr(-0.8, 0.8),
        this.rr(0.6, 1.0), 0.2, 0.7, 0.5, 0.45, 0.4, 0.55, 0.32, 0.3, 0.28, 0, -0.1, 2.2, this.rr(-1, 1), 0, TILE.dust, 0,
      );
    }
  }

  private sock(f: Fighter, key: string, out: Vector3): boolean {
    const s = f.bot.sockets[key];
    if (!s) return false;
    s.getWorldPosition(out);
    return true;
  }
  /** a device socket of the leg model (`leg.<side>.<name>`), falling back to the sole of the foot */
  private legSock(f: Fighter, side: string, name: string, out: Vector3): boolean {
    return this.sock(f, `leg.${side}.${name}`, out) || this.sock(f, `foot.${side}.sole`, out);
  }
  private fistSide(f: Fighter): string {
    return f.anim.sideOf(f.runner.cm?.def.arm ?? 0);
  }
  private legSide(f: Fighter): string {
    return f.anim.sideOf(f.runner.cm?.def.leg ?? 0);
  }
  private body(f: Fighter, out: Vector3): void {
    f.bot.joints.chest.getWorldPosition(out);
  }

  // ---- discrete moments ---------------------------------------------------------------------------------------------------------

  /** authored cue `sp:<id>:<stage>` */
  onCue(f: Fighter, name: string): void {
    const parts = name.split(':');
    const id = parts[1] as SpecialId;
    const stage = parts[2];
    const fx = Math.sin(f.yaw);
    const fz = Math.cos(f.yaw);
    switch (id) {
      case 'piston':
        // Kodiak: amber / steel / white steam. The ram vents pressure, then fires.
        if (stage === 'charge') {
          if (this.sock(f, `fist.${this.fistSide(f)}.device`, _a)) {
            this.P.steam(_a.x, _a.y, _a.z, -fz * 0.8, 0.7, fx * 0.8, this.n(5), 1.9, 0.24);
            this.P.steam(_a.x, _a.y, _a.z, fz * 0.8, 0.7, -fx * 0.8, this.n(5), 1.9, 0.24);
            this.glow(_a.x, _a.y, _a.z, 0.3, 2.4, 1.2, 0.3, 0.2);
          }
        } else if (stage === 'fire' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 0.45, 2.6, 1.7, 0.7, 0.1);
          this.discBurst(_a.x, _a.y, _a.z, fx, fz, this.n(12), 7.5, 2.6, 1.7, 0.6, 0.3, 0.15);
          this.streaks(_a.x, _a.y, _a.z, fx, 0, fz, this.n(10), 11, 0.6, 2.6, 1.6, 0.5, 0.3, 0.14);
          this.P.steam(_a.x, _a.y, _a.z, fx * 0.5, 0.2, fz * 0.5, this.n(6), 3.2, 0.3);
          // the pressure valve blows: hard steam jets out of both sides and up from the housing
          if (this.sock(f, `fist.${this.fistSide(f)}.device`, _c)) {
            this.P.steam(_c.x, _c.y, _c.z, -fz, 0.35, fx, this.n(8), 3.4, 0.3);
            this.P.steam(_c.x, _c.y, _c.z, fz, 0.35, -fx, this.n(8), 3.4, 0.3);
            this.P.steam(_c.x, _c.y, _c.z, -fx * 0.4, 1, -fz * 0.4, this.n(5), 2.4, 0.32);
            this.glow(_c.x, _c.y, _c.z, 0.35, 2.4, 1.3, 0.4, 0.12);
          }
        }
        break;
      case 'jet':
        // Zephyr: ion-blue thrusters
        if (stage === 'charge') {
          for (const s of ['L', 'R']) {
            if (!this.sock(f, `fist.${s}.thruster`, _a)) continue;
            this.flare(_a.x, _a.y, _a.z, 0.55, 0.9, 1.6, 2.8, 0.2);
            this.discBurst(_a.x, _a.y, _a.z, -fx, -fz, this.n(8), 4.5, 0.6, 1.3, 2.6, 0.22, 0.1);
          }
        } else if (stage === 'fire' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 0.9, 1.2, 1.8, 2.8, 0.18);
          this.ringBb(_a.x, _a.y, _a.z, 0.2, 1.5, 0.6, 1.2, 2.6, 0.3);
          this.discBurst(_a.x, _a.y, _a.z, fx, fz, this.n(16), 8.5, 0.7, 1.5, 2.8, 0.3, 0.14);
          this.vapor(_a.x, _a.y, _a.z, this.n(3), 0.3, 0.75, 0.9, 1.0, 0.7, 0.35);
        }
        break;
      case 'saw':
        // Talon: red-hot steel, a shower of orange sparks
        if (stage === 'charge' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.P.sparks(_a.x, _a.y, _a.z, 0, 0.5, 0, this.n(12), 2.6, 2.6, 0.9, 0.3);
          this.glow(_a.x, _a.y, _a.z, 0.4, 2.6, 0.5, 0.15, 0.18);
          this.ringBb(_a.x, _a.y, _a.z, 0.1, 0.7, 2.2, 0.5, 0.2, 0.22);
        }
        break;
      case 'tesla':
        // Volta: blue-white lightning; a forked bolt leaps off the knuckles
        if (stage === 'fire' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 0.6, 0.9, 0.9, 2.2, 0.16);
          this.teslaArcs(f, _a, this.n(5));
          this.P.sparks(_a.x, _a.y, _a.z, fx, 0.2, fz, this.n(10), 3.4, 0.5, 1.2, 2.4);
        }
        break;
      case 'wreck':
        // Scrapyard: rust, soot, heavy dust
        if (stage === 'fire' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 0.7, 2.0, 1.2, 0.5, 0.16);
          this.smoke(_a.x, _a.y, _a.z, this.n(4), 0.3, 0.3, 0.3);
          this.P.sparks(_a.x, _a.y, _a.z, fx, 0.1, fz, this.n(10), 3.4, 2.2, 1.0, 0.35);
        }
        break;
      case 'knee':
        // Zephyr legs: a hot orange rocket, soot trail, ignition flash
        if (stage === 'boost') {
          for (const sd of ['L', 'R']) {
            if (!this.legSock(f, sd, 'booster', _a)) continue;
            this.flare(_a.x, _a.y, _a.z, 1.0, 2.8, 2.0, 1.0, 0.2);
            // ignition: a hot exhaust cone puff out of the nozzle (no hoop)
            this.flames(_a.x, _a.y, _a.z, -fx * 0.6, -0.5, -fz * 0.6, this.n(10), 5.5, 0.3, 0.3, false, 0.3);
            this.glow(_a.x - fx * 0.2, _a.y - 0.1, _a.z - fz * 0.2, 0.7, 2.6, 1.5, 0.5, 0.2, 0.7);
            this.smoke(_a.x - fx * 0.2, _a.y, _a.z - fz * 0.2, this.n(3), 0.3, 0.32, 0.25);
            this.embers(_a.x, _a.y, _a.z, this.n(5), 1.0, 1.0);
          }
          this.dustRing(f.x, f.z, this.n(12), 2.4, 0.4);
          this.P.floorLight(f.x, f.z, 1.6, 0.5, 2.2, 1.2, 0.5, 0.3);
        }
        break;
      case 'quake':
        // Kodiak legs: the stomp lands, grit sprays (the big moment is the 'shock' event)
        if (stage === 'fire') {
          this.dustRing(f.x + fx * 0.3, f.z + fz * 0.3, this.n(8), 1.4, 0.35);
          this.P.chips(f.x + fx * 0.35, 0.1, f.z + fz * 0.35, this.n(6), 2.4, 0.45, 0.4, 0.36);
        }
        break;
      case 'flame':
        if (stage === 'cone' && this.sock(f, `foot.${this.legSide(f)}.sole`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 0.9, 2.6, 1.3, 0.4, 0.2);
          this.embers(_a.x, _a.y, _a.z, this.n(8), 1.6, 1.2);
          this.smoke(_a.x, _a.y + 0.1, _a.z, this.n(3), 0.3, 0.2, 0.7);
        }
        break;
      default:
        break;
    }
  }

  /** gameplay moments (from SpecialsSystem.onEvent) */
  onEvent(e: SpecialEvent): void {
    const dx = e.dx;
    const dz = e.dz;
    switch (e.type) {
      case 'hit':
        this.hit(e);
        break;
      case 'shock': {
        // Earthquake: the floor splits (crack decal + a dim dusty pressure ring), a wall of dust, flying rubble. No bright flash on purpose:
        // the old floor flash whited out half the screen.
        this.startRing(0, e.x, e.z, 0.4, 3.6, 0.6, 1.05, 0.72, 0.42, 0.5);
        this.startRing(0, e.x, e.z, 0.3, 2.3, 0.42, 0.85, 0.7, 0.5, 0.32);
        this.P.crack(e.x, e.z, 2.9, 11, 2.0, 0.7, 0.2);
        this.dustRing(e.x, e.z, this.n(30), 5.6, 0.55);
        this.dustRing(e.x, e.z, this.n(16), 3.0, 0.4);
        this.P.chips(e.x, 0.15, e.z, this.n(22), 4.2, 0.42, 0.38, 0.34);
        this.P.sparks(e.x, 0.1, e.z, 0, 0.7, 0, this.n(9), 3.4, 1.9, 0.9, 0.35);
        this.flare(e.x, 0.25, e.z, 0.55, 1.2, 0.85, 0.45, 0.12);
        this.ringBb(e.x, 0.4, e.z, 0.3, 1.9, 0.8, 0.62, 0.42, 0.3);
        this.smoke(e.x, 0.15, e.z, this.n(6), 0.5, 0.3, 0.5);
        break;
      }
      case 'wall': {
        this.startRing(0, e.x, e.z, 0.3, 2.4, 0.45, 0.8, 1.5, 2.2, 0.7, 0.5);
        this.flare(e.x, e.y, e.z, 1.4, 1.2, 1.9, 2.8, 0.22);
        this.ringBb(e.x, e.y, e.z, 0.3, 2.6, 0.6, 1.4, 2.6, 0.4);
        this.discBurst(e.x, e.y, e.z, dx, dz, this.n(18), 6, 0.7, 1.5, 2.8, 0.3, 0.14);
        this.P.sparks(e.x, e.y, e.z, -dx, 0.3, -dz, this.n(34), 5.2, 1.2, 1.9, 2.8);
        this.P.chips(e.x, e.y, e.z, this.n(18), 3.8, 0.5, 0.5, 0.52);
        this.dustRing(e.x, e.z, this.n(14), 2.8, 0.5);
        this.smoke(e.x, e.y, e.z, this.n(4), 0.4, 0.4, 0.3);
        break;
      }
      case 'ignite':
        this.P.impactFlash(e.x, e.y, e.z, 0.9, 2.6, 1.3, 0.4);
        this.flames(e.x, e.y, e.z, 0, 1, 0, this.n(10), 2.2, 0.8, 0.45, false, 0.5);
        this.embers(e.x, e.y, e.z, this.n(8), 1.2, 1.4);
        this.smoke(e.x, e.y + 0.2, e.z, this.n(3), 0.3, 0.14, 0.9);
        this.P.scuff(e.x, e.z, 0.55, this.rr(0, 6.28), 0, 2.2, 0.8, 0.2);
        break;
      case 'trip': {
        this.P.arcs(e.x, 0.2, e.z, this.n(14), 3.4);
        this.startRing(0, e.x, e.z, 0.2, 1.8, 0.4, 0.5, 1.3, 2.6, 0.9);
        this.P.floorLight(e.x, e.z, 1.5, 0.7, 0.5, 1.0, 2.4, 0.3);
        this.P.scuff(e.x, e.z, 0.45, this.rr(0, 6.28), 0, 0.5, 1.1, 2.6);
        this.elec[e.def!.idx] = this.P.time + 0.7;
        break;
      }
      case 'chain':
        this.elec[e.def!.idx] = this.P.time + 1.0;
        this.flare(e.x, e.y, e.z, 1.3, 1.0, 1.8, 2.8, 0.22);
        this.P.arcs(e.x, e.y, e.z, this.n(18), 4);
        this.chainBolts(e.def!, 5);
        this.P.floorLight(e.def!.x, e.def!.z, 1.6, 0.6, 0.5, 1.0, 2.4, 0.3);
        this.P.scuff(e.def!.x, e.def!.z, 0.4, this.rr(0, 6.28), 0, 0.5, 1.1, 2.6);
        break;
      case 'parry':
        this.flare(e.x, e.y, e.z, 1.2, 0.9, 2.0, 2.8, 0.2);
        this.ringBb(e.x, e.y, e.z, 0.25, 1.9, 0.5, 1.6, 2.6, 0.38);
        this.discBurst(e.x, e.y, e.z, dx, dz, this.n(14), 5.5, 0.6, 1.6, 2.8, 0.28, 0.12);
        this.P.sparks(e.x, e.y, e.z, -dx, 0.3, -dz, this.n(24), 5, 0.8, 2.0, 2.8);
        this.shieldUntil[e.def!.idx] = this.P.time + 0.5;
        break;
      default:
        break;
    }
  }

  private hit(e: SpecialEvent): void {
    const dx = e.dx;
    const dz = e.dz;
    const { x, y, z } = e;
    if (e.blocked) {
      this.ringBb(x, y, z, 0.15, 0.9, 1.6, 1.4, 1.0, 0.25);
      this.P.sparks(x, y, z, -dx, 0.3, -dz, this.n(14), 4, 1.8, 1.6, 1.0);
      return;
    }
    switch (e.id) {
      case 'piston':
        // a telescoping blast: an expanding disc of streaks, a billboard ring, steam venting back, dust shockwave on the floor
        this.flare(x, y, z, 0.5, 2.8, 2.0, 1.0, 0.09);
        this.startShock(x, y, z, dx, dz, 0.12, 1.3, 0.34, 2.4, 1.9, 1.3);
        this.impactDust(x, y, z, dx, dz, this.n(7));
        this.discBurst(x, y, z, dx, dz, this.n(18), 8, 2.6, 1.6, 0.5, 0.34, 0.16);
        this.streaks(x, y, z, dx, 0.15, dz, this.n(14), 11, 0.9, 2.6, 1.5, 0.5, 0.34, 0.15);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(22), 6);
        this.P.chips(x, y, z, this.n(8), 3.4);
        this.P.steam(x, y, z, -dx * 0.6, 0.3, -dz * 0.6, this.n(8), 3, 0.3);
        this.dustRing(x, z, this.n(12), 3.4, 0.45);
        this.startRing(0, x, z, 0.2, 2.0, 0.4, 0.9, 0.7, 0.45, 0.35);
        this.smoke(x, y, z, this.n(3), 0.35, 0.4, 0.4);
        break;
      case 'jet':
        // a sonic boom: blue disc and white vapour
        this.flare(x, y, z, 0.9, 1.0, 1.8, 2.8, 0.14);
        this.ringBb(x, y, z, 0.2, 2.0, 0.6, 1.3, 2.8, 0.38);
        this.discBurst(x, y, z, dx, dz, this.n(22), 9, 0.7, 1.5, 2.8, 0.32, 0.14);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(16), 6.2, 0.7, 1.6, 2.8);
        this.streaks(x, y, z, dx, 0.1, dz, this.n(10), 9, 0.7, 0.8, 1.6, 2.8, 0.26, 0.12);
        this.vapor(x, y, z, this.n(4), 0.4, 0.85, 0.95, 1.05, 0.7, 0.4);
        break;
      case 'saw':
        // a string of hits: orange sparks, a red-hot glow, shavings, a scorched floor mark
        // a 2-3 frame, ~1 m white-orange flash on the target so the hit reads at broadcast distance
        this.flare(x, y, z, 0.8, 2.8, 2.1, 1.2, 0.05);
        this.P.sparks(x, y, z, dx * 0.4 + this.rr(-0.5, 0.5), 0.5, dz * 0.4 + this.rr(-0.5, 0.5), this.n(11), 4.8);
        this.glow(x, y, z, 0.55, 2.6, 0.6, 0.15, 0.14);
        this.P.chips(x, y, z, this.n(2), 3.2, 0.7, 0.7, 0.74);
        if (this.rnd() < 0.5) this.P.scuff(x + this.rr(-0.2, 0.2), z + this.rr(-0.2, 0.2), 0.14, this.rr(0, 6.28), 0.2, 2.6, 0.6, 0.15);
        if (this.rnd() < 0.3) this.P.oil(x, y, z, -dx * 0.3, 0.4, -dz * 0.3, this.n(2));
        break;
      case 'tesla':
        // lightning: a violet flash, a fan of arcs crawling off the contact point, a scorch and light pool under the victim (the 'chain' event adds the body arcs)
        this.flare(x, y, z, 0.7, 0.9, 0.9, 2.2, 0.14);
        this.P.arcs(x, y, z, this.n(12), 4);
        this.discBurst(x, y, z, dx, dz, this.n(12), 6, 0.4, 1.0, 2.4, 0.26, 0.1);
        for (let q = 0; q < this.n(3); q++) this.bolt(x, y, z, x + this.rr(-0.7, 0.7) - dx * 0.3, y + this.rr(-0.6, 0.6), z + this.rr(-0.7, 0.7) - dz * 0.3, 6, 0.1, 0.5, 1.2, 2.6, 0.18);
        this.P.floorLight(x, z, 1.4, 0.45, 0.35, 0.8, 2.2, 0.28);
        break;
      case 'bash':
        this.flare(x, y, z, 1.0, 1.0, 2.0, 2.8, 0.14);
        this.ringBb(x, y, z, 0.2, 2.2, 0.6, 1.6, 2.8, 0.4);
        this.discBurst(x, y, z, dx, dz, this.n(18), 7, 0.6, 1.6, 2.8, 0.3, 0.14);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(22), 6.4, 1.2, 2.0, 2.8);
        this.P.chips(x, y, z, this.n(6), 3);
        this.startRing(0, x, z, 0.2, 1.9, 0.38, 0.35, 0.9, 1.5, 0.5);
        break;
      case 'wreck':
        // a mountain of dust, rubble and soot, a crater scar under the victim
        this.flare(x, y, z, 1.0, 2.4, 1.5, 0.6, 0.14);
        this.ringBb(x, y, z, 0.3, 2.6, 2.0, 1.2, 0.5, 0.46);
        this.dustRing(x, z, this.n(20), 3.8, 0.55);
        this.P.chips(x, y, z, this.n(26), 4.6, 0.42, 0.34, 0.28);
        this.smoke(x, y, z, this.n(7), 0.5, 0.28, 0.6);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(22), 6.4, 2.4, 1.0, 0.3);
        this.startRing(0, x, z, 0.3, 2.6, 0.5, 0.85, 0.6, 0.38, 0.4);
        this.P.crack(x, z, 1.3, 9, 2.0, 0.6, 0.15);
        break;
      case 'knee':
        // rocket knee: a hot white-orange burst with a long blast of streaks
        this.flare(x, y, z, 1.1, 2.8, 2.0, 0.9, 0.14);
        this.ringBb(x, y, z, 0.15, 1.05, 2.4, 1.3, 0.6, 0.28, 0.3);
        this.glow(x, y, z, 0.9, 2.8, 1.6, 0.6, 0.2, 0.8);
        this.discBurst(x, y, z, dx, dz, this.n(20), 8, 2.6, 1.6, 0.6, 0.3, 0.14);
        this.P.sparks(x, y, z, dx, 0.35, dz, this.n(26), 6.4, 2.6, 1.3, 0.4);
        this.streaks(x, y, z, dx, 0.1, dz, this.n(12), 10, 0.7, 2.6, 1.5, 0.5, 0.28, 0.13);
        this.smoke(x, y, z, this.n(3), 0.35, 0.3, 0.4);
        break;
      case 'blade':
        // a red gash and a cloud of sparks, the wound keeps bleeding
        this.flare(x, y, z, 0.8, 2.6, 0.6, 0.35, 0.14);
        this.gash(x, y, z, dx, dz, 2.0, 0.25, 0.2);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(22), 6, 2.6, 0.6, 0.3);
        this.P.oil(x, y, z, dx * 0.4, 0.5, dz * 0.4, this.n(6));
        break;
      case 'sweep':
        // low blue arc along the floor
        this.flare(x, y, z, 0.8, 1.0, 1.8, 2.8, 0.14);
        this.P.arcs(x, y, z, this.n(14), 4);
        this.P.floorLight(x, z, 1.3, 0.5, 0.45, 1.0, 2.6, 0.26);
        break;
      case 'ram':
        this.flare(x, y, z, 0.8, 1.2, 1.9, 2.8, 0.14);
        this.discBurst(x, y, z, dx, dz, this.n(14), 5.5, 0.7, 1.6, 2.8, 0.28, 0.13);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(14), 4.4, 1.2, 1.9, 2.8);
        this.dustRing(x, z, this.n(8), 2.4, 0.4);
        break;
      case 'flame':
        // the target is engulfed: flame burst, embers and a scorch
        this.flare(x, y, z, 0.9, 2.6, 1.3, 0.4, 0.14);
        this.flames(x, y, z, dx * 0.3, 0.6, dz * 0.3, this.n(12), 3, 1.2, 0.45, false, 0.5);
        this.embers(x, y, z, this.n(8), 1.4, 1.2);
        this.P.sparks(x, y, z, dx, 0.5, dz, this.n(12), 4.2);
        this.smoke(x, y + 0.2, z, this.n(2), 0.3, 0.14, 0.9);
        this.P.floorLight(x, z, 1.3, 0.5, 2.4, 1.0, 0.3, 0.3);
        break;
      default:
        break;
    }
  }

  /** bolts leaping across the victim's body: head - chest - hands - feet */
  private chainBolts(v: Fighter, n: number): void {
    const J = v.bot.joints;
    const pts = [J.head, J.chest, J.hand.L, J.hand.R, J.foot.L, J.foot.R, J.pelvis];
    for (let i = 0; i < n; i++) {
      const a = pts[(this.rnd() * pts.length) | 0];
      let b = pts[(this.rnd() * pts.length) | 0];
      if (b === a) b = J.chest;
      a.getWorldPosition(_b);
      b.getWorldPosition(_c);
      this.bolt(_b.x, _b.y, _b.z, _c.x, _c.y, _c.z, 6, 0.12, 0.5, 1.2, 2.6, 0.2);
    }
  }

  // ---- per frame ----------------------------------------------------------------------------------------------------------------

  update(dt: number): void {
    if (dt <= 0) return;
    const now = this.P.time;
    const k = Math.min(dt, 0.05);
    for (let i = 0; i < 2; i++) {
      const f = this.f[i];
      const r = f.runner;
      const cm = r.cm;
      const id = cm && f.state === 'move' && !r.done ? specialOfMove(cm.id)?.id : undefined;
      if (id) this.cont(f, id, r.t, k);
      else this.prevOk[i] = false;
      // an electrified victim arcs over its own body
      if (this.elec[i] > now && now >= this.elecNext[i]) {
        this.elecNext[i] = now + 0.06;
        this.chainBolts(f, 2);
        f.bot.joints.chest.getWorldPosition(_a);
        if (this.rnd() < 0.5) this.P.arcs(_a.x + this.rr(-0.3, 0.3), _a.y + this.rr(-0.5, 0.4), _a.z + this.rr(-0.3, 0.3), 2, 2.4);
      }
      this.burn(i, k);
    }
    this.updateRings(k);
    this.updateProps();
  }

  /** the playing special's continuous effects at move time `t` */
  private cont(f: Fighter, id: SpecialId, t: number, dt: number): void {
    const cm = f.runner.cm!;
    const fx = Math.sin(f.yaw);
    const fz = Math.cos(f.yaw);
    const rate = this.rate;
    const acc = (per: number): number => {
      // stochastic count for a per-second rate
      const x = per * dt * rate;
      return Math.floor(x) + (this.rnd() < x - Math.floor(x) ? 1 : 0);
    };
    switch (id) {
      case 'piston': {
        if (this.tipOn[f.idx] > 0.05) {
          // the ram is out: hot tip, steam blowing back along the rod
          const tp = this.tip[f.idx];
          this.glow(tp.x, tp.y, tp.z, 0.35, 2.6, 1.5, 0.4, 0.08);
          if (this.rnd() < dt * 40 * rate) this.P.steam(tp.x, tp.y, tp.z, 0, 0.5, 0, 1, 1.6, 0.14);
          if (this.sock(f, `fist.${this.fistSide(f)}.device`, _a) && this.rnd() < dt * 50 * rate) this.P.steam(_a.x, _a.y, _a.z, -fx * 0.5, 0.35, -fz * 0.5, 1, 2.2, 0.2);
        }
        if (t > 0.1 && t < 0.46 && this.sock(f, `fist.${this.fistSide(f)}.device`, _a)) {
          // pressure building: the ram housing glows amber and vents steam from both sides, faster as it nears the shot
          const u = clamp((t - 0.1) / 0.3, 0, 1);
          this.glow(_a.x, _a.y, _a.z, 0.18 + 0.3 * u, 2.4, 0.9 + 0.5 * u, 0.25, 0.1);
          const n = acc(24 + 50 * u);
          for (let q = 0; q < n; q++) {
            const s = q & 1 ? 1 : -1;
            this.P.steam(_a.x, _a.y, _a.z, -fz * 0.9 * s - fx * 0.2, 0.6, fx * 0.9 * s - fz * 0.2, 1, 1.7, 0.17);
          }
          if (this.rnd() < dt * 10 * rate) this.P.sparks(_a.x, _a.y, _a.z, 0, 0.4, 0, 1, 1.8, 2.6, 1.5, 0.5);
        }
        break;
      }
      case 'jet': {
        if (t > 0.05 && t < 0.5) {
          for (const s of ['L', 'R']) {
            if (!this.sock(f, `fist.${s}.thruster`, _a)) continue;
            const n = acc(90);
            this.flames(_a.x, _a.y, _a.z, -fx, 0.1, -fz, n, 5.5, 0.35, 0.24, true, 0.3);
            if (this.rnd() < dt * 40) this.glow(_a.x, _a.y, _a.z, 0.45, 0.6, 1.3, 2.8, 0.1);
            // a pale contrail stays hanging where the thrusters passed
            if (this.rnd() < dt * 36 * rate) this.vapor(_a.x - fx * 0.15, _a.y, _a.z - fz * 0.15, 1, 0.22, 0.8, 0.92, 1.0, 0.8, 0.32);
          }
          this.body(f, _b);
          const n2 = acc(26);
          for (let q = 0; q < n2; q++) this.streaks(_b.x + this.rr(-0.4, 0.4), _b.y + this.rr(-0.5, 0.4), _b.z + this.rr(-0.4, 0.4), -fx, 0, -fz, 1, 6, 0.1, 0.7, 1.4, 2.6, 0.22, 0.1);
          // the dash kicks dust off the floor behind the feet
          if (this.rnd() < dt * 30 * rate) this.dustRing(f.x - fx * 0.2, f.z - fz * 0.2, 2, 1.8, 0.3);
        }
        break;
      }
      case 'saw': {
        if (t > 0.1 && t < cm.actEnd + 0.1 && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          const spin = t > cm.actStart - 0.05;
          // in contact when the target's body is within reach of the blade: then the whole cut throws a sustained fountain of sparks
          f.opp.bot.joints.chest.getWorldPosition(_b);
          const touch = spin && Math.hypot(_b.x - _a.x, _b.z - _a.z) < 0.95;
          const n = acc(spin ? (touch ? 60 : 80) : 30);
          if (n > 0) this.P.sparks(_a.x, _a.y, _a.z, fx * 0.7, 0.2, fz * 0.7, n, spin ? 4.2 : 2.2);
          if (touch) {
            const nf = acc(150);
            if (nf > 0) this.P.sparks(_a.x + fx * 0.12, _a.y, _a.z + fz * 0.12, -fx * 0.35, 1, -fz * 0.35, nf, 5.6, 2.6, 1.15, 0.3);
            this.glow(_a.x + fx * 0.1, _a.y, _a.z + fz * 0.1, 0.55, 2.4, 0.6, 0.12, 0.08);
            if (this.rnd() < dt * 18 * rate) this.P.scuff(_a.x + fx * 0.1, _a.z + fz * 0.1, 0.16, this.rr(0, 6.28), 0.1, 2.6, 0.6, 0.15);
          }
          if (spin) {
            this.glow(_a.x, _a.y, _a.z, 0.4, 2.2, 0.55, 0.14, 0.08);
            // a curved fan of sparks thrown tangentially off the rim of the blade (the top of the rim runs toward the target), arcing down under gravity
            const na = acc(170);
            if (na > 0) {
              const ct = Math.cos(SAW_TILT);
              const st = Math.sin(SAW_TILT);
              const ux = fx * ct - fz * st;
              const uz = fz * ct + fx * st;
              const cx = _a.x + fx * SAW_LEAD;
              const cz = _a.z + fz * SAW_LEAD;
              for (let q = 0; q < na; q++) {
                const th = this.rr(0.15, 1.9);
                const cs = Math.cos(th);
                const sn = Math.sin(th);
                const R = 0.47;
                const sp = this.rr(5.5, 8.5);
                this.P.emit(
                  cx + ux * cs * R, _a.y + sn * R, cz + uz * cs * R, (ux * sn) * sp, -cs * sp * 0.9 + 0.8, (uz * sn) * sp,
                  this.rr(0.35, 0.55), 0.3, 0.07, 3.2, 2.0, 0.6, 1, 1.3, 0.4, 0.1, 0, 9.8, 0.6, 0, 4.4, TILE.streak, 1,
                );
              }
            }
            // bright tangential spark spray off the blade and the odd metal shaving
            if (this.rnd() < dt * 40 * rate) this.streaks(_a.x, _a.y, _a.z, -fz, 0.5, fx, 1, 6, 0.8, 2.6, 1.3, 0.4, 0.22, 0.1);
            if (this.rnd() < dt * 12 * rate) this.P.chips(_a.x, _a.y, _a.z, 1, 2.6, 0.7, 0.7, 0.74);
          }
        }
        break;
      }
      case 'tesla': {
        if (t > 0.04 && t < 0.56) {
          const u = clamp(t / 0.5, 0, 1);
          for (const sd of ['L', 'R']) {
            if (!this.sock(f, `fist.${sd}.strike`, _a)) continue;
            // a flickering plasma ball on the knuckles and arcs crawling over the whole forearm
            const fl = 0.7 + 0.5 * this.rnd();
            this.glow(_a.x, _a.y, _a.z, (0.18 + 0.3 * u) * fl, 0.45, 0.7, 2.2, 0.1);
            if (this.rnd() < dt * (24 + 40 * u) * rate) this.bolt(_a.x, _a.y, _a.z, _a.x + this.rr(-0.45, 0.45), _a.y + this.rr(-0.4, 0.45), _a.z + this.rr(-0.45, 0.45), 3, 0.08, 0.5, 1.2, 2.6, 0.14);
            f.bot.joints.hand[sd as 'L' | 'R'].getWorldPosition(_c);
            if (this.rnd() < dt * (12 + 24 * u) * rate) this.bolt(_a.x, _a.y, _a.z, _c.x + this.rr(-0.1, 0.1), _c.y + this.rr(-0.1, 0.25), _c.z + this.rr(-0.1, 0.1), 4, 0.09, 0.5, 1.2, 2.6, 0.12);
            if (this.rnd() < dt * 30 * rate) this.P.sparks(_a.x, _a.y, _a.z, 0, 0.2, 0, 1, 2.4, 0.5, 1.2, 2.4);
          }
        }
        // the discharge: while the fist is out, 3-5 arcs re-roll to the target at ~22 Hz so the lightning crackles and reads on every frame
        if (t > cm.actStart - 0.06 && t < cm.actEnd + 0.12 && this.P.time >= this.arcNext[f.idx] && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.arcNext[f.idx] = this.P.time + 0.045;
          this.teslaArcs(f, _a, this.n(4), 0.26);
        }
        break;
      }
      case 'wreck': {
        // dust kicks off the ground on the haul; the ball leaves a streak of rust sparks and a grey smoke trail as it swings
        if (t > 0.3 && t < 0.52 && this.rnd() < dt * 14 * rate) this.dustRing(f.x, f.z, 3, 1.0, 0.3);
        const bp = this.ball.position;
        if (bp.y > 0 && t > 0.12 && t < 0.85) {
          this.slash(f.idx, bp, dt, 1.8, 0.9, 0.4, 0.3);
          if (this.rnd() < dt * 24 * rate) this.smoke(bp.x, bp.y, bp.z, 1, 0.22, 0.25, 0.1);
          if (this.rnd() < dt * 20 * rate) this.P.sparks(bp.x, bp.y, bp.z, 0, 0.1, 0, 1, 1.8, 2.2, 1.0, 0.35);
        } else this.prevOk[f.idx] = false;
        break;
      }
      case 'bash': {
        this.shieldUntil[f.idx] = this.P.time + 0.1;
        break;
      }
      case 'quake': {
        if (t < 0.6 && this.sock(f, `foot.${this.legSide(f)}.sole`, _a)) {
          // the raised foot: hydraulic steam off the knee, grit shaking loose, a warm glow under the sole
          const u = clamp(t / 0.5, 0, 1);
          this.glow(_a.x, _a.y, _a.z, 0.2 + 0.4 * u, 1.8, 0.9, 0.3, 0.1);
          if (this.rnd() < dt * 26 * rate) this.P.steam(_a.x, _a.y + 0.1, _a.z, 0, 0.5, 0, 1, 1.6, 0.16);
          if (this.rnd() < dt * 18 * rate) this.P.chips(_a.x, _a.y, _a.z, 1, 0.8, 0.45, 0.4, 0.36);
        }
        if (t < 0.5 && this.rnd() < dt * 12 * rate) this.dustRing(f.x, f.z, 2, 0.8 + t, 0.25);
        break;
      }
      case 'knee': {
        if (t > 0.18 && t < 0.78) {
          for (const sd of ['L', 'R']) {
            if (!this.legSock(f, sd, 'booster', _a)) continue;
            // a hot rocket: orange-white exhaust, a bright nozzle, a sooty trail that hangs in the air, heat shimmer
            const n = acc(90);
            this.flames(_a.x, _a.y, _a.z, -fx * 0.5, -0.8, -fz * 0.5, n, 5.0, 0.4, 0.26, false, 0.34);
            this.glow(_a.x, _a.y, _a.z, 0.5, 2.8, 1.7, 0.7, 0.1);
            if (this.rnd() < dt * 40 * rate) this.smoke(_a.x - fx * 0.2, _a.y - 0.1, _a.z - fz * 0.2, 1, 0.26, 0.3, 0.1);
            if (this.rnd() < dt * 24 * rate) this.vapor(_a.x - fx * 0.4, _a.y - 0.15, _a.z - fz * 0.4, 1, 0.4, 0.5, 0.42, 0.38, 0.7, 0.1);
            if (this.rnd() < dt * 20 * rate) this.embers(_a.x, _a.y, _a.z, 1, 0.8, 0.6);
          }
          this.body(f, _b);
          const n2 = acc(36);
          for (let q = 0; q < n2; q++) this.streaks(_b.x + this.rr(-0.35, 0.35), _b.y + this.rr(-0.9, 0.2), _b.z + this.rr(-0.35, 0.35), -fx, 0, -fz, 1, 6.5, 0.1, 2.0, 1.2, 0.5, 0.24, 0.1);
        }
        break;
      }
      case 'blade': {
        if (t > cm.actStart - 0.12 && t < cm.actEnd + 0.16 && this.legSock(f, this.legSide(f), 'heel', _a)) {
          this.slash(f.idx, _a, dt, 2.8, 0.4, 0.25, 0.5);
          this.glow(_a.x, _a.y, _a.z, 0.45, 2.6, 0.35, 0.2, 0.08);
          if (this.rnd() < dt * 30 * rate) this.P.sparks(_a.x, _a.y, _a.z, 0, 0.2, 0, 1, 2.4, 2.6, 0.6, 0.25);
        } else this.prevOk[f.idx] = false;
        break;
      }
      case 'sweep': {
        if (t > cm.actStart - 0.1 && t < cm.actEnd + 0.18 && this.legSock(f, this.legSide(f), 'arc', _a)) {
          this.slash(f.idx, _a, dt, 0.7, 1.5, 2.8, 0.28);
          if (this.rnd() < dt * 40 * rate) this.bolt(_a.x, 0.06, _a.z, _a.x + fx * this.rr(0.2, 0.9) + this.rr(-0.4, 0.4), 0.06, _a.z + fz * this.rr(0.2, 0.9) + this.rr(-0.4, 0.4), 4, 0.07, 0.5, 1.2, 2.6, 0.16);
          if (this.rnd() < dt * 20 * rate) this.P.floorLight(_a.x, _a.z, 0.9, 0.4, 0.45, 1.0, 2.6, 0.2);
        } else this.prevOk[f.idx] = false;
        break;
      }
      case 'ram': {
        if (t > 0.3 && t < 1.0) {
          // speed lines, a condensation cone off the shoulder, dust and a spray of skid sparks off the feet
          this.body(f, _b);
          const n = acc(40);
          for (let q = 0; q < n; q++) this.streaks(_b.x + this.rr(-0.6, 0.6), _b.y + this.rr(-0.7, 0.5), _b.z + this.rr(-0.6, 0.6), -fx, 0, -fz, 1, 7, 0.12, 1.0, 1.7, 2.8, 0.22, 0.1);
          if (this.rnd() < dt * 26 * rate) this.dustRing(f.x - fx * 0.2, f.z - fz * 0.2, 2, 1.4, 0.3);
          if (this.rnd() < dt * 16 * rate) this.vapor(_b.x + fx * 0.5, _b.y + this.rr(-0.2, 0.3), _b.z + fz * 0.5, 1, 0.3, 0.85, 0.95, 1.05, 0.5, 0.25);
          if (this.rnd() < dt * 30 * rate) this.P.sparks(f.x - fx * 0.1, 0.05, f.z - fz * 0.1, -fx, 0.15, -fz, 1, 2.8, 1.2, 1.9, 2.8);
          this.shieldUntil[f.idx] = this.P.time + 0.1;
        }
        break;
      }
      case 'flame': {
        // the exhaust pipe on the calf lights first and breathes flame while the leg is out
        if (t > 0.06 && t < cm.actEnd + 0.2 && this.legSock(f, this.legSide(f), 'exhaust', _b)) {
          const n = acc(60);
          this.flames(_b.x, _b.y, _b.z, -fx * 0.3, 0.25, -fz * 0.3, n, 2.6, 0.5, 0.2, false, 0.3);
          this.glow(_b.x, _b.y, _b.z, 0.35, 2.6, 1.0, 0.25, 0.1);
          if (this.rnd() < dt * 14 * rate) this.smoke(_b.x, _b.y + 0.1, _b.z, 1, 0.22, 0.16, 0.9);
        }
        if (t > cm.actStart - 0.04 && t < cm.actEnd + 0.1 && this.sock(f, `foot.${this.legSide(f)}.sole`, _a)) {
          // the flame jet: a cone of stretched, eroded tongues (orange at the foot -> deep red mid-way) that trails off into dark smoke wisps
          this.flames(_a.x, _a.y, _a.z, fx, 0.12, fz, acc(130), 6.6, 0.8, 0.62, false, 0.5);
          const wn = acc(34);
          for (let q = 0; q < wn; q++) {
            const sp = this.rr(4.2, 6.2);
            this.P.emit(
              _a.x + fx * 0.5, _a.y + this.rr(-0.05, 0.1), _a.z + fz * 0.5, fx * sp + this.rr(-0.6, 0.6), this.rr(0.2, 0.9), fz * sp + this.rr(-0.6, 0.6),
              this.rr(0.55, 0.95), 0.22, 0.6, 0.55, 0.13, 0.04, 0.75, 0.06, 0.05, 0.045, 0.5,
              -0.5, 1.3, 0, 2.6, TILE.wisp, 0,
            );
          }
          this.glow(_a.x + fx * 0.25, _a.y, _a.z + fz * 0.25, 0.4, 1.7, 0.55, 0.1, 0.1);
          const ne = acc(30);
          if (ne > 0) this.embers(_a.x + fx * 0.6, _a.y, _a.z + fz * 0.6, ne, 1.4, 1.0);
          if (this.rnd() < dt * 8 * rate) this.P.scuff(_a.x + fx * this.rr(0.6, 1.6), _a.z + fz * this.rr(0.6, 1.6), 0.3, this.rr(0, 6.28), 0, 2.2, 0.8, 0.2);
        }
        break;
      }
      default:
        break;
    }
  }

  /** a trail of velocity-aligned streaks behind a fast limb: the swish of a blade / sweep */
  private slash(i: number, p: Vector3, dt: number, r: number, g: number, b: number, size: number): void {
    if (this.prevOk[i]) {
      const vx = (p.x - this.prev[i].x) / dt;
      const vy = (p.y - this.prev[i].y) / dt;
      const vz = (p.z - this.prev[i].z) / dt;
      const sp = Math.hypot(vx, vy, vz);
      if (sp > 2.2) {
        this.P.emit(p.x, p.y, p.z, vx * 0.18, vy * 0.18, vz * 0.18, 0.26, size, size * 0.35, r, g, b, 1, r * 0.4, g * 0.3, b * 0.35, 0, 0, 2.2, 0, 4.2, TILE.streak, 1);
        this.P.emit(p.x, p.y, p.z, vx * 0.1, vy * 0.1, vz * 0.1, 0.12, size * 0.5, size * 0.2, 2.6, 2.4, 2.4, 0.9, 1.2, 1, 1, 0, 0, 2.2, 0, 3.2, TILE.streak, 1);
      }
    }
    this.prev[i].copy(p);
    this.prevOk[i] = true;
  }

  /** burning parts: flames, embers and smoke from the parts that the specials system says are on fire */
  private burn(i: number, dt: number): void {
    const burns = this.sp.burning[i];
    if (burns.length === 0) return;
    const f = this.f[i];
    for (const b of burns) {
      const w = f.hurt.find((h) => h.part === b.part);
      if (!w || !w.alive) continue;
      const cx = (w.ax + w.bx) * 0.5;
      const cy = (w.ay + w.by) * 0.5;
      const cz = (w.az + w.bz) * 0.5;
      const x = 60 * dt * this.rate;
      const n = Math.floor(x) + (this.rnd() < x - Math.floor(x) ? 1 : 0);
      if (n > 0) this.flames(cx, cy, cz, 0, 1, 0, n, 1.6, 0.5, 0.3, false, 0.45);
      if (this.rnd() < dt * 9 * this.rate) this.smoke(cx, cy + 0.15, cz, 1, 0.25, 0.14, 0.9);
      if (this.rnd() < dt * 7 * this.rate) this.P.sparks(cx, cy, cz, 0, 0.8, 0, 2, 2.4);
    }
  }

  private updateRings(dt: number): void {
    const upd = (r: Ring): void => {
      if (!r.active) return;
      r.t += dt;
      const u = r.t / r.life;
      if (u >= 1) {
        r.active = false;
        r.mesh.position.y = PARK;
        return;
      }
      const e = 1 - (1 - u) * (1 - u);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.mat.opacity = r.a * (1 - u) * (1 - u) * 1.4;
    };
    for (const r of this.rings) upd(r);
    upd(this.crack);
    upd(this.shock);
  }

  /** the wrecking ball, the chain and the hex shields follow the fighters' moves */
  private updateProps(): void {
    let ballOn = false;
    for (let i = 0; i < 2; i++) {
      const f = this.f[i];
      const cm = f.runner.cm;
      const r = f.runner;
      const mid = cm && f.state === 'move' && !r.done ? cm.id.replace('~', '') : '';
      if (mid === 'sp_wreck' && !ballOn) {
        const side = this.fistSide(f);
        if (this.sock(f, `fist.${side}.strike`, _a) && this.sock(f, `fist.${side}.device`, _b)) {
          const u = clamp((r.t - 0.08) / 0.3, 0, 1);
          const fade = 1 - clamp((r.t - 0.78) / 0.2, 0, 1);
          const s = u * fade;
          if (s > 0.02) {
            ballOn = true;
            // the ball sits on the knuckles, a touch ahead of the fist
            const fx = Math.sin(f.yaw);
            const fz = Math.cos(f.yaw);
            _a.x += fx * 0.12 * s;
            _a.z += fz * 0.12 * s;
            _a.y += 0.05;
            this.ball.position.copy(_a);
            this.ball.scale.setScalar(s * 1.05);
            this.ball.rotation.y = r.t * 4;
            // chain: from the wrist (device socket) to the ball
            f.bot.joints.hand[side as 'L' | 'R'].getWorldPosition(_c);
            for (let q = 0; q < this.links.length; q++) {
              const k = (q + 1) / (this.links.length + 1);
              const l = this.links[q];
              l.position.set(_c.x + (_a.x - _c.x) * k, _c.y + (_a.y - _c.y) * k + Math.sin(k * 3.14) * 0.05, _c.z + (_a.z - _c.z) * k);
              l.scale.setScalar(s);
              l.rotation.set(q * 0.9, q * 1.3, q * 0.5);
            }
          }
        }
      }
    }
    if (!ballOn) {
      this.ball.position.y = PARK;
      for (const l of this.links) l.position.y = PARK;
    }
    // piston ram and saw blades follow the playing move
    for (let i = 0; i < 2; i++) {
      const f = this.f[i];
      const r = f.runner;
      const cm = r.cm;
      const mid = cm && f.state === 'move' && !r.done ? cm.id.replace('~', '') : '';
      const rod = this.rods[i];
      const disc = this.discs[i];
      let rodOn = false;
      let discOn = false;
      if (cm && mid === 'sp_piston' && this.sock(f, `fist.${this.fistSide(f)}.device`, _a)) {
        const out = clamp((r.t - (cm.actStart - 0.04)) / 0.07, 0, 1);
        const back = clamp((r.t - (cm.actEnd + 0.05)) / 0.28, 0, 1);
        const e = out * (1 - back * back);
        if (e > 0.01) {
          rodOn = true;
          f.opp.bot.joints.chest.getWorldPosition(_c);
          _b.set(_c.x - _a.x, (_c.y - _a.y) * 0.5, _c.z - _a.z).normalize();
          rod.position.copy(_a);
          rod.lookAt(_a.x + _b.x, _a.y + _b.y, _a.z + _b.z);
          rod.scale.set(1, 1, 0.04 + 0.78 * e);
          this.tip[i].set(_a.x + _b.x * 0.8 * e, _a.y + _b.y * 0.8 * e, _a.z + _b.z * 0.8 * e);
          this.tipOn[i] = e;
        }
      }
      if (!rodOn) {
        rod.position.y = PARK;
        this.tipOn[i] = 0;
      }
      if (cm && mid === 'sp_saw' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
        const k = clamp((r.t - 0.08) / 0.1, 0, 1) * (1 - clamp((r.t - (cm.actEnd + 0.05)) / 0.15, 0, 1));
        if (k > 0.02) {
          discOn = true;
          const fx = Math.sin(f.yaw);
          const fz = Math.cos(f.yaw);
          // the blade rides just ahead of the fist, its plane running along the strike (a real cut) but turned ~20 degrees toward the target so
          // a camera standing at the end of the line still sees it; the rim carries a baked motion-blur ring
          const ct = Math.cos(SAW_TILT);
          const st = Math.sin(SAW_TILT);
          disc.position.set(_a.x + fx * SAW_LEAD, _a.y, _a.z + fz * SAW_LEAD);
          _b.set(fz * ct + fx * st, 0, -fx * ct + fz * st);
          disc.quaternion.setFromUnitVectors(Z_AXIS, _b);
          disc.rotateZ(r.t * SAW_SPIN);
          disc.scale.setScalar(k);
          // buried in the target (its chest within reach of the rim): draw through it for those frames, otherwise keep the arm/target occlusion
          f.opp.bot.joints.chest.getWorldPosition(_c);
          const buried = Math.hypot(_c.x - disc.position.x, _c.z - disc.position.z) < 0.55 && k > 0.9;
          const dmat = disc.material as MeshBasicMaterial;
          dmat.depthTest = !buried;
          dmat.opacity = buried ? 0.7 : 0.82;
        }
      }
      if (!discOn) disc.position.y = PARK;
    }
    const now = this.P.time;
    for (let i = 0; i < 2; i++) {
      const f = this.f[i];
      const on = this.shieldUntil[i] > now;
      const m = this.shield[i];
      if (!on) {
        m.position.y = PARK;
        continue;
      }
      // the hex plane stands in front of the bot (the forearm for the bash, the shoulder for the ram)
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      const cm = f.runner.cm;
      const ram = cm?.id.replace('~', '') === 'sp_ram';
      if (ram) {
        f.bot.joints.chest.getWorldPosition(_a);
        m.position.set(_a.x + fx * 0.55, _a.y - 0.05, _a.z + fz * 0.55);
        m.scale.setScalar(1.5);
      } else {
        f.bot.joints.hand[(this.fistSide(f) as 'L' | 'R')].getWorldPosition(_a);
        m.position.set(_a.x + fx * 0.12, _a.y + 0.02, _a.z + fz * 0.12);
        m.scale.setScalar(1.0);
      }
      m.rotation.set(0, Math.atan2(fx, fz), 0);
      const flick = 0.75 + 0.25 * Math.sin(now * 40);
      this.shieldMat[i].opacity = clamp((this.shieldUntil[i] - now) / 0.12, 0, 1) * flick;
    }
  }
}

export { SPECIALS };
