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
  SRGBColorSpace,
  Vector3,
  type Scene,
} from 'three';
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

function sawTexture(): CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, S, S);
  const cx = S / 2;
  g.fillStyle = '#c9ccd2';
  g.beginPath();
  const teeth = 16;
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? cx * 0.99 : cx * 0.8;
    const x = cx + Math.cos(a) * r;
    const y = cx + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  // hub and slots
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.arc(cx, cx, cx * 0.2, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    g.beginPath();
    g.arc(cx + Math.cos(a) * cx * 0.5, cx + Math.sin(a) * cx * 0.5, cx * 0.13, 0, Math.PI * 2);
    g.fill();
  }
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
  /** quality: 1 = full rate; the scene passes `gl.fxLevel` mapped to a rate multiplier */
  rate = 1;
  /** seeds the little randomness (own xorshift: nothing here may touch the sim rng) */
  private seed = 987654321;
  /** victims whose body is arcing (tesla / arc sweep) until particle time */
  private readonly elec = [0, 0];
  private readonly elecNext = [0, 0];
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
    for (let i = 0; i < RINGS; i++) this.rings.push(mkRing(t0));
    this.crack = mkRing(t1);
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
    const rg = new CylinderGeometry(0.07, 0.085, 1, 14);
    rg.translate(0, 0.5, 0);
    rg.rotateX(Math.PI / 2);
    const rm = new MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.22, metalness: 0.95, emissive: 0x4a2200, emissiveIntensity: 1.0 });
    this.disposables.push(rg, rm);
    // the saw blade: a toothed disc cut out by its alpha, facing sideways so the teeth run into the target
    const dg = new CircleGeometry(0.17, 28);
    const dt = sawTexture();
    const dm = new MeshStandardMaterial({ map: dt, alphaTest: 0.5, roughness: 0.3, metalness: 0.9, emissive: 0x7a2a00, emissiveIntensity: 1.2, side: DoubleSide });
    this.disposables.push(dg, dt, dm);
    for (let i = 0; i < 2; i++) {
      const rod = new Mesh(rg, rm);
      rod.position.set(0, PARK, 0);
      rod.name = 'pistonRod';
      scene.add(rod);
      this.rods.push(rod);
      const disc = new Mesh(dg, dm);
      disc.position.set(0, PARK, 0);
      disc.name = 'sawDisc';
      scene.add(disc);
      this.discs.push(disc);
    }
  }

  dispose(): void {
    for (const m of this.rods) this.scene.remove(m);
    for (const m of this.discs) this.scene.remove(m);
    for (const r of this.rings) this.scene.remove(r.mesh);
    this.scene.remove(this.crack.mesh);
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
    this.P.emit(x, y, z, 0, 0, 0, life, size, size * 1.5, r, g, b, 1, r * 0.7, g * 0.5, b * 0.4, 0, 0, 0, 0, 0, TILE.flare, 1);
  }
  private ringBb(x: number, y: number, z: number, s0: number, s1: number, r: number, g: number, b: number, life = 0.3): void {
    this.P.emit(x, y, z, 0, 0, 0, life, s0, s1, r, g, b, 0.9, r * 0.5, g * 0.5, b * 0.5, 0, 0, 0, 0, 0, TILE.ring, 1);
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
  /** flame / thruster particles */
  private flames(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, speed: number, spread: number, size: number, cold: boolean, life = 0.36): void {
    for (let i = 0; i < n; i++) {
      const s = speed * this.rr(0.6, 1.15);
      const r0 = cold ? 0.8 : 2.6;
      const g0 = cold ? 1.5 : 1.45;
      const b0 = cold ? 2.8 : 0.4;
      this.P.emit(
        x + this.rr(-0.02, 0.02), y + this.rr(-0.02, 0.02), z + this.rr(-0.02, 0.02),
        dx * s + this.rr(-1, 1) * spread, dy * s + this.rr(-1, 1) * spread + (cold ? 0 : 0.5), dz * s + this.rr(-1, 1) * spread,
        life * this.rr(0.7, 1.2), size * 0.7, size * (cold ? 0.5 : 1.7), r0, g0, b0, 0.95, cold ? 0.25 : 0.9, cold ? 0.45 : 0.18, cold ? 1.6 : 0.05, 0,
        cold ? 0 : -0.6, 1.4, this.rr(-3, 3), 0, TILE.flame, 1,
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
        const life = 0.07;
        // glow underlay and white core
        this.P.emit(mx, my, mz, vx, vy, vz, life, w * 1.5, w * 1.2, r, g, b, 0.8, r * 0.5, g * 0.5, b * 0.6, 0, 0, 2, 0, (L * 1.25) / (w * 1.5 * 0.35), TILE.streak, 1);
        this.P.emit(mx, my, mz, vx, vy, vz, life, w * 0.7, w * 0.5, 2.6, 2.6, 2.8, 1, 1.2, 1.4, 2.0, 0, 0, 2, 0, (L * 1.2) / (w * 0.7 * 0.35), TILE.streak, 1);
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
        if (stage === 'charge') {
          if (this.sock(f, `fist.${this.fistSide(f)}.device`, _a)) this.P.steam(_a.x, _a.y, _a.z, 0, 0.6, 0, this.n(6), 1.4, 0.2);
        } else if (stage === 'fire' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 0.9, 2.6, 1.7, 0.7, 0.18);
          this.streaks(_a.x, _a.y, _a.z, fx, 0, fz, this.n(12), 10, 0.7, 2.6, 1.6, 0.5, 0.3, 0.14);
          this.P.steam(_a.x, _a.y, _a.z, fx * 0.4, 0.2, fz * 0.4, this.n(6), 2.6, 0.24);
        }
        break;
      case 'jet':
        if (stage === 'charge') {
          for (const s of ['L', 'R']) if (this.sock(f, `fist.${s}.thruster`, _a)) this.flare(_a.x, _a.y, _a.z, 0.5, 0.9, 1.6, 2.8, 0.2);
        } else if (stage === 'fire' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 0.8, 1.2, 1.8, 2.8, 0.18);
          this.ringBb(_a.x, _a.y, _a.z, 0.2, 1.4, 0.6, 1.2, 2.6, 0.3);
        }
        break;
      case 'saw':
        if (stage === 'charge' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) this.P.sparks(_a.x, _a.y, _a.z, 0, 0.5, 0, this.n(10), 2.4);
        break;
      case 'tesla':
        if (stage === 'fire' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 1.0, 1.0, 1.8, 2.8, 0.2);
          // the arc leaps ahead of the fist
          for (let i = 0; i < 3; i++) this.bolt(_a.x, _a.y, _a.z, _a.x + fx * 1.4 + this.rr(-0.3, 0.3), _a.y + this.rr(-0.25, 0.3), _a.z + fz * 1.4 + this.rr(-0.3, 0.3), 7, 0.16, 0.5, 1.2, 2.6, 0.2);
        }
        break;
      case 'wreck':
        if (stage === 'fire' && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          this.flare(_a.x, _a.y, _a.z, 0.8, 2.0, 1.2, 0.5, 0.16);
          this.smoke(_a.x, _a.y, _a.z, this.n(3), 0.3, 0.3, 0.3);
        }
        break;
      case 'knee':
        if (stage === 'boost') {
          for (const sd of ['L', 'R']) if (this.legSock(f, sd, 'booster', _a)) this.flare(_a.x, _a.y, _a.z, 0.7, 0.9, 1.7, 2.8, 0.2);
          this.dustRing(f.x, f.z, this.n(10), 2.2, 0.4);
        }
        break;
      case 'quake':
        if (stage === 'fire') this.dustRing(f.x + fx * 0.3, f.z + fz * 0.3, this.n(8), 1.4, 0.35);
        break;
      case 'flame':
        if (stage === 'cone' && this.sock(f, `foot.${this.legSide(f)}.sole`, _a)) this.flare(_a.x, _a.y, _a.z, 0.8, 2.6, 1.3, 0.4, 0.2);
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
        // Earthquake: expanding flat rings, a cracked disc, a radial wall of dust, debris
        this.startRing(0, e.x, e.z, 0.4, 3.4, 0.55, 2.4, 1.5, 0.6, 1);
        this.startRing(0, e.x, e.z, 0.3, 2.2, 0.4, 2.4, 2.2, 1.6, 0.7);
        this.startRing(-1, e.x, e.z, 3.2, 3.5, 1.5, 1.4, 1.0, 0.6, 0.65, 0.04);
        this.dustRing(e.x, e.z, this.n(30), 5.6, 0.55);
        this.dustRing(e.x, e.z, this.n(16), 3.0, 0.4);
        this.P.chips(e.x, 0.15, e.z, this.n(16), 3.6, 0.5, 0.45, 0.4);
        this.P.sparks(e.x, 0.1, e.z, 0, 0.7, 0, this.n(26), 4.8, 2.4, 1.3, 0.4);
        this.flare(e.x, 0.25, e.z, 1.3, 2.6, 1.8, 0.8, 0.2);
        this.ringBb(e.x, 0.4, e.z, 0.4, 2.2, 2.0, 1.4, 0.7, 0.35);
        break;
      }
      case 'wall': {
        this.startRing(0, e.x, e.z, 0.3, 2.4, 0.45, 1.0, 1.9, 2.6, 0.9, 0.5);
        this.flare(e.x, e.y, e.z, 1.6, 1.2, 1.9, 2.8, 0.22);
        this.ringBb(e.x, e.y, e.z, 0.3, 2.6, 0.6, 1.4, 2.6, 0.4);
        this.P.sparks(e.x, e.y, e.z, -dx, 0.3, -dz, this.n(34), 5.2, 1.2, 1.9, 2.8);
        this.P.chips(e.x, e.y, e.z, this.n(14), 3.4, 0.5, 0.5, 0.52);
        this.dustRing(e.x, e.z, this.n(14), 2.8, 0.5);
        break;
      }
      case 'ignite':
        this.P.impactFlash(e.x, e.y, e.z, 0.9, 2.6, 1.3, 0.4);
        this.flames(e.x, e.y, e.z, 0, 1, 0, this.n(10), 2.2, 0.8, 0.45, false, 0.5);
        break;
      case 'trip': {
        this.P.arcs(e.x, 0.2, e.z, this.n(14), 3.4);
        this.startRing(0, e.x, e.z, 0.2, 1.8, 0.4, 0.5, 1.3, 2.6, 0.9);
        this.elec[e.def!.idx] = this.P.time + 0.7;
        break;
      }
      case 'chain':
        this.elec[e.def!.idx] = this.P.time + 1.0;
        this.flare(e.x, e.y, e.z, 1.3, 1.0, 1.8, 2.8, 0.22);
        this.P.arcs(e.x, e.y, e.z, this.n(18), 4);
        this.chainBolts(e.def!, 5);
        break;
      case 'parry':
        this.flare(e.x, e.y, e.z, 1.2, 0.9, 2.0, 2.8, 0.2);
        this.ringBb(e.x, e.y, e.z, 0.25, 1.9, 0.5, 1.6, 2.6, 0.38);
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
        this.flare(x, y, z, 1.0, 2.6, 1.8, 0.8, 0.14);
        this.ringBb(x, y, z, 0.2, 2.6, 2.4, 1.4, 0.5, 0.42);
        this.streaks(x, y, z, dx, 0.15, dz, this.n(18), 11, 0.9, 2.6, 1.5, 0.5, 0.34, 0.15);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(24), 6);
        this.P.chips(x, y, z, this.n(8), 3.4);
        this.P.steam(x, y, z, dx * 0.5, 0.3, dz * 0.5, this.n(8), 3, 0.28);
        break;
      case 'jet':
        this.flare(x, y, z, 0.9, 1.0, 1.8, 2.8, 0.14);
        this.ringBb(x, y, z, 0.2, 1.9, 0.6, 1.3, 2.8, 0.38);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(22), 6.2, 0.7, 1.6, 2.8);
        this.streaks(x, y, z, dx, 0.1, dz, this.n(10), 9, 0.7, 0.8, 1.6, 2.8, 0.26, 0.12);
        break;
      case 'saw':
        this.P.sparks(x, y, z, dx * 0.4 + this.rr(-0.5, 0.5), 0.5, dz * 0.4 + this.rr(-0.5, 0.5), this.n(9), 4.6);
        this.glow(x, y, z, 0.5, 2.6, 0.8, 0.2, 0.12);
        if (this.rnd() < 0.5) this.P.chips(x, y, z, 1, 2.8);
        if (this.rnd() < 0.3) this.P.oil(x, y, z, -dx * 0.3, 0.4, -dz * 0.3, this.n(2));
        break;
      case 'tesla':
        this.flare(x, y, z, 0.9, 1.0, 1.8, 2.8, 0.14);
        this.P.arcs(x, y, z, this.n(16), 4);
        break;
      case 'bash':
        this.flare(x, y, z, 1.0, 1.0, 2.0, 2.8, 0.14);
        this.ringBb(x, y, z, 0.2, 2.2, 0.6, 1.6, 2.8, 0.4);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(26), 6.4, 1.2, 2.0, 2.8);
        this.P.chips(x, y, z, this.n(6), 3);
        break;
      case 'wreck':
        this.flare(x, y, z, 1.0, 2.4, 1.5, 0.6, 0.14);
        this.ringBb(x, y, z, 0.3, 2.6, 2.0, 1.2, 0.5, 0.46);
        this.dustRing(x, z, this.n(18), 3.6, 0.5);
        this.P.chips(x, y, z, this.n(22), 4.4, 0.42, 0.34, 0.28);
        this.smoke(x, y, z, this.n(6), 0.45, 0.28, 0.6);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(24), 6.4);
        break;
      case 'knee':
        this.flare(x, y, z, 1.0, 1.0, 1.8, 2.8, 0.14);
        this.ringBb(x, y, z, 0.2, 2.2, 0.6, 1.3, 2.8, 0.4);
        this.P.sparks(x, y, z, dx, 0.35, dz, this.n(26), 6.4, 0.8, 1.7, 2.8);
        this.streaks(x, y, z, dx, 0.1, dz, this.n(12), 10, 0.7, 0.9, 1.7, 2.8, 0.28, 0.13);
        break;
      case 'blade':
        this.flare(x, y, z, 0.8, 2.6, 0.6, 0.35, 0.14);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(22), 6, 2.6, 0.6, 0.3);
        this.P.oil(x, y, z, dx * 0.4, 0.5, dz * 0.4, this.n(6));
        break;
      case 'sweep':
        this.flare(x, y, z, 0.8, 1.0, 1.8, 2.8, 0.14);
        this.P.arcs(x, y, z, this.n(14), 4);
        break;
      case 'ram':
        this.flare(x, y, z, 0.8, 1.2, 1.9, 2.8, 0.14);
        this.P.sparks(x, y, z, dx, 0.3, dz, this.n(14), 4.4, 1.2, 1.9, 2.8);
        this.dustRing(x, z, this.n(8), 2.4, 0.4);
        break;
      case 'flame':
        this.flare(x, y, z, 0.8, 2.6, 1.3, 0.4, 0.14);
        this.flames(x, y, z, dx * 0.3, 0.6, dz * 0.3, this.n(10), 3, 1.2, 0.45, false, 0.5);
        this.P.sparks(x, y, z, dx, 0.5, dz, this.n(12), 4.2);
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
          const tp = this.tip[f.idx];
          this.glow(tp.x, tp.y, tp.z, 0.35, 2.6, 1.5, 0.4, 0.08);
          if (this.rnd() < dt * 40 * rate) this.P.steam(tp.x, tp.y, tp.z, 0, 0.5, 0, 1, 1.6, 0.14);
        }
        if (t > 0.1 && t < 0.46 && this.sock(f, `fist.${this.fistSide(f)}.device`, _a)) {
          const u = clamp((t - 0.1) / 0.3, 0, 1);
          this.glow(_a.x, _a.y, _a.z, 0.18 + 0.3 * u, 2.4, 0.9 + 0.5 * u, 0.25, 0.1);
          if (this.rnd() < dt * 22 * rate) this.P.steam(_a.x, _a.y, _a.z, -fx * 0.3, 0.6, -fz * 0.3, 1, 1.6, 0.16);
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
          }
          this.body(f, _b);
          const n2 = acc(26);
          for (let q = 0; q < n2; q++) this.streaks(_b.x + this.rr(-0.4, 0.4), _b.y + this.rr(-0.5, 0.4), _b.z + this.rr(-0.4, 0.4), -fx, 0, -fz, 1, 6, 0.1, 0.7, 1.4, 2.6, 0.22, 0.1);
        }
        break;
      }
      case 'saw': {
        if (t > 0.1 && t < cm.actEnd + 0.1 && this.sock(f, `fist.${this.fistSide(f)}.strike`, _a)) {
          const spin = t > cm.actStart - 0.05;
          const n = acc(spin ? 80 : 30);
          if (n > 0) this.P.sparks(_a.x, _a.y, _a.z, fx * 0.7, 0.2, fz * 0.7, n, spin ? 4.2 : 2.2);
          if (spin) this.glow(_a.x, _a.y, _a.z, 0.4, 2.6, 0.7, 0.18, 0.08);
        }
        break;
      }
      case 'tesla': {
        if (t > 0.04 && t < 0.56) {
          const u = clamp(t / 0.5, 0, 1);
          for (const s of ['L', 'R']) {
            if (!this.sock(f, `fist.${s}.strike`, _a)) continue;
            this.glow(_a.x, _a.y, _a.z, 0.2 + 0.35 * u, 0.5, 1.2, 2.8, 0.1);
            if (this.rnd() < dt * (14 + 30 * u) * rate) this.bolt(_a.x, _a.y, _a.z, _a.x + this.rr(-0.4, 0.4), _a.y + this.rr(-0.35, 0.4), _a.z + this.rr(-0.4, 0.4), 3, 0.07, 0.5, 1.2, 2.6, 0.16);
          }
        }
        break;
      }
      case 'wreck': {
        // the ball is a prop (updateProps); dust kicks off the ground on the haul
        if (t > 0.3 && t < 0.52 && this.rnd() < dt * 14 * rate) this.dustRing(f.x, f.z, 3, 1.0, 0.3);
        break;
      }
      case 'bash': {
        this.shieldUntil[f.idx] = this.P.time + 0.1;
        break;
      }
      case 'quake': {
        if (t < 0.6 && this.sock(f, `foot.${this.legSide(f)}.sole`, _a)) {
          const u = clamp(t / 0.5, 0, 1);
          this.glow(_a.x, _a.y, _a.z, 0.2 + 0.4 * u, 2.4, 1.0, 0.3, 0.1);
          if (this.rnd() < dt * 20 * rate) this.P.steam(_a.x, _a.y + 0.1, _a.z, 0, 0.5, 0, 1, 1.6, 0.16);
        }
        break;
      }
      case 'knee': {
        if (t > 0.18 && t < 0.78) {
          for (const sd of ['L', 'R']) {
            if (!this.legSock(f, sd, 'booster', _a)) continue;
            const n = acc(80);
            this.flames(_a.x, _a.y, _a.z, -fx * 0.5, -0.8, -fz * 0.5, n, 4.8, 0.4, 0.24, true, 0.32);
            this.glow(_a.x, _a.y, _a.z, 0.45, 0.6, 1.3, 2.8, 0.1);
          }
          this.body(f, _b);
          const n2 = acc(36);
          for (let q = 0; q < n2; q++) this.streaks(_b.x + this.rr(-0.35, 0.35), _b.y + this.rr(-0.9, 0.2), _b.z + this.rr(-0.35, 0.35), -fx, 0, -fz, 1, 6.5, 0.1, 0.7, 1.5, 2.8, 0.24, 0.1);
        }
        break;
      }
      case 'blade': {
        if (t > cm.actStart - 0.12 && t < cm.actEnd + 0.16 && this.legSock(f, this.legSide(f), 'heel', _a)) this.slash(f.idx, _a, dt, 2.6, 0.55, 0.3, 0.34);
        else this.prevOk[f.idx] = false;
        break;
      }
      case 'sweep': {
        if (t > cm.actStart - 0.1 && t < cm.actEnd + 0.18 && this.legSock(f, this.legSide(f), 'arc', _a)) {
          this.slash(f.idx, _a, dt, 0.7, 1.5, 2.8, 0.28);
          if (this.rnd() < dt * 40 * rate) this.bolt(_a.x, 0.06, _a.z, _a.x + fx * this.rr(0.2, 0.9) + this.rr(-0.4, 0.4), 0.06, _a.z + fz * this.rr(0.2, 0.9) + this.rr(-0.4, 0.4), 4, 0.07, 0.5, 1.2, 2.6, 0.16);
        } else this.prevOk[f.idx] = false;
        break;
      }
      case 'ram': {
        if (t > 0.3 && t < 1.0) {
          // speed lines and the dust the feet kick up
          this.body(f, _b);
          const n = acc(40);
          for (let q = 0; q < n; q++) this.streaks(_b.x + this.rr(-0.6, 0.6), _b.y + this.rr(-0.7, 0.5), _b.z + this.rr(-0.6, 0.6), -fx, 0, -fz, 1, 7, 0.12, 1.0, 1.7, 2.8, 0.22, 0.1);
          if (this.rnd() < dt * 26 * rate) this.dustRing(f.x - fx * 0.2, f.z - fz * 0.2, 2, 1.4, 0.3);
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
        }
        if (t > cm.actStart - 0.04 && t < cm.actEnd + 0.1 && this.sock(f, `foot.${this.legSide(f)}.sole`, _a)) {
          const n = acc(150);
          this.flames(_a.x, _a.y, _a.z, fx, 0.15, fz, n, 6.2, 0.55, 0.3, false, 0.42);
          if (this.rnd() < dt * 30 * rate) this.smoke(_a.x + fx * 0.8, _a.y + 0.2, _a.z + fz * 0.8, 1, 0.3, 0.2, 0.8);
          this.glow(_a.x + fx * 0.3, _a.y, _a.z + fz * 0.3, 0.6, 2.6, 1.0, 0.25, 0.1);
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
          disc.position.set(_a.x + fx * 0.06, _a.y, _a.z + fz * 0.06);
          _b.set(fz, 0, -fx);
          disc.quaternion.setFromUnitVectors(Z_AXIS, _b);
          disc.rotateZ(r.t * 80);
          disc.scale.setScalar(k);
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
