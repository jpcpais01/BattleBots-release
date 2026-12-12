import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, damp, lerp, noise1, smoothstep, hyp2 } from '../anim/curves';
import type { Rng } from '../core/rng';
import { Broadcast, type BcContext, type BcFighter, type BcOut } from './broadcast';

export type CamMode = 'intro' | 'fight' | 'ko' | 'victory' | 'stretcher' | 'closeup' | 'free';

/** half-width (rad) of the victory camera's sway across the winner's front: never swings behind the robot (+-57 deg) */
const VICTORY_ARC = 1.0;
/** the VICTORY / DEFEAT card owns the top of the frame: the winner's head must sit below this screen fraction (NDC y) */
const TITLE_SAFE_NDC = 0.5;

/**
 * Dynamic fight camera (DESIGN 6.5): frames both fighters from the ring's +Z side (the player's bot on the left), low and
 * dramatic, follows the fight axis with heavy smoothing, punches in on big hits, shakes with trauma, and has scripted modes
 * for the intro fly-by, the KO replay angle, the victory orbit and the stretcher exit.
 */
export class FightCamera {
  readonly cam: PerspectiveCamera;
  mode: CamMode = 'intro';
  modeT = 0;
  /** 0..1 camera shake; the visible amount is trauma squared */
  trauma = 0;
  /** extra push-in (0..1) on big hits, decays fast */
  punch = 0;
  /** roll kick (rad) from the last hit */
  rollKick = 0;
  // fighters (render positions)
  readonly a = new Vector3();
  readonly b = new Vector3();
  /** focus point for scripted modes (victory winner, KO loser, stretcher) */
  readonly focus = new Vector3(0, 1.1, 0);
  /** stature (m) of the victory winner, so the orbit can fit the whole robot under the title card */
  focusH = 2.4;
  /** scripted close-up (the stretcher gag): the stage writes the camera position, target and lens every frame */
  readonly closeP = new Vector3();
  readonly closeL = new Vector3();
  closeFov = 34;
  /** direction of travel for the stretcher camera (unit xz) */
  readonly travel = new Vector3(0, 0, -1);
  /** which side the KO replay favours (+1/-1) */
  koSide = 1;
  /** horizontal radius of the subject in the KO shot (m) */
  focusR = 1;
  aspect = 16 / 9;

  private pos = new Vector3(0, 1.4, 8);
  private look = new Vector3(0, 1.2, 0);
  private az = 0;
  private fov = 34;
  private orbit = 0;
  private seed = Math.random() * 100;
  private tmpP = new Vector3();
  private tmpL = new Vector3();
  /** the live-fight shot director (DESIGN 7.1c) and the data it frames */
  readonly bc: Broadcast;
  readonly bfa: BcFighter = { x: 0, z: 0, h: 2.4, r: 0.5, hx: 0, hy: 2, hz: 0, state: 'idle', attacking: false };
  readonly bfb: BcFighter = { x: 0, z: 0, h: 2.4, r: 0.5, hx: 0, hy: 2, hz: 0, state: 'idle', attacking: false };
  readonly bctx: BcContext = { phase: 'fight', dir: 'feel', momentum: 0, attacker: -1, aspect: 16 / 9, hudTop: 0.7, hudBot: -0.76 };
  private readonly bcOut: BcOut = { pos: new Vector3(), look: new Vector3(), fov: 34, cut: false };

  constructor(cam: PerspectiveCamera, rng: Rng) {
    this.cam = cam;
    this.bc = new Broadcast(rng);
  }

  get shot(): string {
    return this.bc.shot;
  }

  get azimuth(): number {
    return this.az;
  }

  /** keep a scripted camera position inside the ring walls (radius r) */
  private inside(p: Vector3, r: number): void {
    const l = hyp2(p.x, p.z);
    if (l > r) {
      p.x *= r / l;
      p.z *= r / l;
    }
  }

  setMode(m: CamMode, snap = false): void {
    if (this.mode === m) return;
    this.mode = m;
    this.modeT = 0;
    if (m === 'victory') {
      // start the front-arc sway where the camera already is (clamped to the winner's front, which faces +Z)
      // (always from the camera's side of the winner: the sweep passes straight in front of it, then on to the other flank)
      const az0 = Math.atan2(this.pos.x - this.focus.x, this.pos.z - this.focus.z);
      this.orbit = Math.asin(clamp(clamp(az0, -0.9, 0.9) / VICTORY_ARC, -1, 1)) - 0.35;
    }
    if (snap) this.snapNext = true;
    else if (m === 'fight') {
      // glide from wherever the previous mode left the camera into the first broadcast shot
      this.blendFrom.copy(this.pos);
      this.blendLook.copy(this.look);
      this.blendFov = this.fov;
      this.blendT = 1;
    }
  }
  private readonly blendFrom = new Vector3();
  private readonly blendLook = new Vector3();
  private blendFov = 34;
  private blendT = 0;
  private snapNext = false;

  addTrauma(t: number): void {
    this.trauma = Math.min(1, this.trauma + t);
  }

  hitPunch(force: number, dirX = 0): void {
    this.punch = Math.min(1, Math.max(this.punch, 0.35 + force * 0.45));
    this.rollKick += (0.012 + 0.018 * force) * (dirX >= 0 ? 1 : -1);
  }

  /**
   * Directional camera kick on a heavy hit or a special: the picture jolts along the blow (a pan, a small drop and a zoom punch) and
   * rings back through an underdamped spring, so it also plays through the hit-stop freeze. `dx, dz` is the blow direction in the world,
   * `force` 0..1.5. Pure lens rotation / zoom: the camera never moves, so it cannot be pushed behind anything, and the image only ever
   * drops (never rises into the HUD band).
   */
  kick(dx: number, dz: number, force: number, dy = 0): void {
    const l = Math.hypot(dx, dz);
    this.cam.updateMatrixWorld();
    this.cam.getWorldDirection(this.tmpP);
    const fl = Math.hypot(this.tmpP.x, this.tmpP.z) || 1;
    const fx = this.tmpP.x / fl;
    const fz = this.tmpP.z / fl;
    // camera right on the ground plane = forward rotated -90 degrees about Y
    const rx = -fz;
    const rz = fx;
    const f = clamp(force, 0, 1.6);
    const amp = Math.min(0.1, 0.02 + 0.055 * f);
    const sx = l > 1e-4 ? (dx * rx + dz * rz) / l : 0;
    const sf = l > 1e-4 ? (dx * fx + dz * fz) / l : 0;
    this.kx += sx * amp * 0.9;
    // the picture drops a little with the blow; a blow along the lens (towards / away) kicks the zoom harder than the pan
    this.ky -= amp * (0.3 + 0.25 * Math.abs(sf)) - Math.max(0, dy) * amp * 0.1;
    this.kz = Math.min(0.08, this.kz + amp * (0.45 + 0.35 * Math.abs(sf)));
  }
  /** kick state: image shift (NDC, x / y), zoom (fraction of the lens narrowed) and their velocities */
  private kx = 0;
  private ky = 0;
  private kz = 0;
  private kvx = 0;
  private kvy = 0;
  private kvz = 0;

  private stepKick(dt: number): void {
    const w = 34;
    const z = 0.3;
    const n = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.kvx += (-w * w * this.kx - 2 * z * w * this.kvx) * h;
      this.kvy += (-w * w * this.ky - 2 * z * w * this.kvy) * h;
      this.kvz += (-w * w * this.kz - 2 * z * w * this.kvz) * h;
      this.kx += this.kvx * h;
      this.ky += this.kvy * h;
      this.kz += this.kvz * h;
    }
    // the zoom never opens wider than the framing (a negative zoom would break the headroom), and the image never rises into the HUD
    if (this.kz < 0) {
      this.kz = 0;
      this.kvz = Math.max(0, this.kvz);
    }
    if (this.ky > 0) {
      this.ky = 0;
      this.kvy = Math.min(0, this.kvy);
    }
  }

  /** place the camera immediately at the current mode's framing (no smoothing) */
  snap(): void {
    this.snapNext = true;
    this.update(0.0001);
  }

  update(dt: number): void {
    this.modeT += dt;
    let k = this.snapNext ? 1000 : 1;
    this.snapNext = false;
    const narrow = this.aspect < 1.25;
    let fovT = narrow ? 50 : 32;
    const P = this.tmpP;
    const L = this.tmpL;
    let posRate = 4;
    let lookRate = 7;
    let direct = false;

    switch (this.mode) {
      case 'intro': {
        // fly-by: swing from a high wide corner angle down into the fight framing
        const u = smoothstep(0, 1, clamp(this.modeT / 3.0, 0, 1));
        const az = lerp(-1.25, 0, u);
        const dist = lerp(10.2, 7.4, u);
        const h = lerp(4.6, 1.2, u);
        P.set(Math.sin(az) * dist, h, Math.cos(az) * dist);
        L.set(0, lerp(1.0, 1.25, u), 0);
        posRate = 30;
        lookRate = 30;
        fovT = narrow ? 52 : lerp(40, 34, u);
        break;
      }
      case 'ko': {
        // the viewer's side of the ring, a little off-axis, backed off until the whole body fits the frame width, slow push-in
        const u = clamp(this.modeT / 2.6, 0, 1);
        const base = this.koSide * 0.45;
        const tanH = Math.tan((((narrow ? 44 : 32) * Math.PI) / 360)) * Math.min(this.aspect, 2.4);
        const fit = clamp((this.focusR * 1.1) / tanH, 3.4, 8);
        const dist = lerp(fit * 1.12, fit, smoothstep(0, 1, u));
        P.set(this.focus.x + Math.sin(base) * dist, 0.9 + u * 0.25, this.focus.z + Math.cos(base) * dist);
        this.inside(P, 4.3);
        L.set(this.focus.x, Math.max(0.35, this.focus.y * 0.9 + 0.15), this.focus.z);
        fovT = narrow ? 44 : 32;
        posRate = 9;
        lookRate = 12;
        break;
      }
      case 'victory': {
        // slow sway across the winner's FRONT (it faces +Z), low and heroic. The robot's stature H is fitted to the screen span
        // [head at +T, feet at -F] (NDC), so the whole machine sits under the VICTORY title card: the distance is chosen first,
        // and when the arena clamps it the lens narrows/widens to compensate.
        this.orbit += dt * 0.5;
        const az = VICTORY_ARC * Math.sin(this.orbit);
        const H = this.focusH;
        const span = TITLE_SAFE_NDC + 0.86;
        const tanWide = Math.tan(((narrow ? 50 : 38) * Math.PI) / 360);
        const d = clamp(H / (span * tanWide), 5.2, Math.max(5.2, 8.6 - hyp2(this.focus.x, this.focus.z) * 0.45));
        const tanV = Math.max(tanWide * 0.8, H / (span * d));
        fovT = (2 * Math.atan(tanV) * 180) / Math.PI;
        P.set(this.focus.x + Math.sin(az) * d, 1.75 + 0.15 * Math.sin(this.modeT * 0.5), this.focus.z + Math.cos(az) * d);
        L.set(this.focus.x, H - TITLE_SAFE_NDC * d * tanV, this.focus.z);
        posRate = 3;
        lookRate = 4;
        break;
      }
      case 'stretcher': {
        // side-on three-quarter, ahead of the stretcher, tracking it
        // stays inside the ring on the camera side, panning along with the stretcher
        const fx = this.focus.x;
        const fy = Math.max(0.9, this.focus.y);
        P.set(clamp(fx * 0.6, -4.4, 4.4), fy + 0.5, 4.4);
        L.set(fx * 0.97, fy - 0.3, this.focus.z * 0.9);
        fovT = narrow ? 54 : 40;
        posRate = 2.6;
        lookRate = 5;
        break;
      }
      case 'closeup': {
        P.copy(this.closeP);
        L.copy(this.closeL);
        fovT = this.closeFov;
        posRate = 40;
        lookRate = 40;
        break;
      }
      case 'free':
        return;
      default: {
        // fight: the broadcast director picks the shot, the cuts and the framing, and hands back an already smoothed camera
        this.bctx.aspect = this.aspect;
        const out = this.bcOut;
        this.bc.compute(dt, this.bfa, this.bfb, this.bctx, out);
        direct = true;
        this.pos.copy(out.pos);
        this.look.copy(out.look);
        this.fov = out.fov * (1 - Math.min(0.09, this.kz + this.punch * 0.03));
        if (this.blendT > 0) {
          const u = smoothstep(0, 1, 1 - this.blendT);
          this.blendT = Math.max(0, this.blendT - dt / 1.1);
          this.pos.lerpVectors(this.blendFrom, this.pos, u);
          this.look.lerpVectors(this.blendLook, this.look, u);
          this.fov = lerp(this.blendFov, this.fov, u);
        }
        break;
      }
    }
    if (!direct) {
      // keep the camera inside the ring surroundings
      const rr = hyp2(P.x, P.z);
      if (rr > 8.8) {
        P.x *= 8.8 / rr;
        P.z *= 8.8 / rr;
      }
      const pk = k > 1 ? 1 : 1 - Math.exp(-posRate * dt);
      const lk = k > 1 ? 1 : 1 - Math.exp(-lookRate * dt);
      this.pos.lerp(P, pk);
      this.look.lerp(L, lk);
      this.fov = k > 1 ? fovT : damp(this.fov, fovT, 4, dt);
    }

    // trauma shake (noise, not random: smooth). The live broadcast camera shakes like a long lens on a tripod: a few arc-minutes of
    // yaw / pitch, no roll and no translation; the scripted modes keep their (small) positional shake
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.punch = Math.max(0, this.punch - dt * 2.4);
    this.rollKick *= Math.exp(-dt * 7);
    const s = this.trauma * this.trauma;
    const t = this.modeT * 26 + this.seed;
    if (direct) {
      this.cam.position.copy(this.pos);
      this.cam.lookAt(this.look);
      const amp = s * 0.011 * Math.min(1, this.fov / 34 + 0.3);
      if (amp > 1e-5) {
        this.cam.rotateY(noise1(t) * amp);
        this.cam.rotateX(noise1(t + 17.3) * amp * 0.8);
      }
      // the directional kick: image shift in NDC units turned into lens rotation for the current lens
      this.stepKick(Math.min(dt, 0.1));
      if (Math.abs(this.kx) + Math.abs(this.ky) > 1e-5) {
        const th = Math.tan((this.fov * Math.PI) / 360);
        this.cam.rotateY(Math.atan(this.kx * th * this.aspect));
        this.cam.rotateX(-Math.atan(this.ky * th));
      }
    } else {
      this.cam.position.set(
        this.pos.x + noise1(t) * 0.16 * s,
        this.pos.y + noise1(t + 17.3) * 0.12 * s,
        this.pos.z + noise1(t + 41.1) * 0.16 * s,
      );
      this.cam.lookAt(this.look);
      this.cam.rotateZ(noise1(t + 77.7) * 0.03 * s + this.rollKick);
    }
    if (Math.abs(this.cam.fov - this.fov) > 0.01) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
  }
}
