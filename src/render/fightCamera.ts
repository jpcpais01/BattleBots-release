import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, damp, lerp, noise1, smoothstep, hyp2 } from '../anim/curves';
import type { Rng } from '../core/rng';
import { Broadcast, type BcContext, type BcFighter, type BcOut } from './broadcast';

export type CamMode = 'intro' | 'fight' | 'ko' | 'victory' | 'stretcher' | 'closeup' | 'free';

/** half-width (rad) of the victory camera's sway across the winner's front: never swings behind the robot (+-57 deg) */
const VICTORY_ARC = 0.16;
/** azimuth offsets tried, nearest first, when a post is in the victory camera's way */
const VIC_ORDER = [0, 0.04, -0.04, 0.08, -0.08, 0.13, -0.13, 0.19, -0.19, 0.26, -0.26, 0.34, -0.34, 0.45, -0.45, 0.6, -0.6];
/** azimuth offsets tried, nearest first, when a post is in the stretcher camera's way */
const STR_ORDER = [0, 0.05, -0.05, 0.1, -0.1, 0.16, -0.16, 0.22, -0.22, 0.3, -0.3, 0.4, -0.4, 0.55, -0.55];
/** the VICTORY / DEFEAT card owns the top of the frame: the winner's head must sit below this screen fraction (NDC y) */
const TITLE_SAFE_NDC = 0.4;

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
  /** NDC y of the lower edge of the VICTORY / DEFEAT card (measured by the scene): the winner's raised hands stay below it */
  titleSafe = TITLE_SAFE_NDC;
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
  private strFx = 0;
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
        // HUD-safe headroom: the standing winner's head must stay under the scorebug and the fallen body above the bottom bar. The lens
        // fits both bodies; when that is wider than a KO close-up allows, the aim slides towards the winner first
        this.bctx.aspect = this.aspect;
        const cap = narrow ? 62 : 50;
        let f2 = this.bc.frameBoth(P, L, this.bfa, this.bfb, this.bctx, narrow ? 40 : 26);
        for (let i = 1; i <= 2 && f2 > cap; i++) {
          const wx = hyp2(this.bfa.x - this.focus.x, this.bfa.z - this.focus.z) > hyp2(this.bfb.x - this.focus.x, this.bfb.z - this.focus.z) ? this.bfa : this.bfb;
          L.x = lerp(this.focus.x, wx.x, 0.25 * i);
          L.z = lerp(this.focus.z, wx.z, 0.25 * i);
          f2 = this.bc.frameBoth(P, L, this.bfa, this.bfb, this.bctx, narrow ? 40 : 26);
        }
        fovT = Math.min(f2, 64);
        posRate = 9;
        lookRate = 12;
        break;
      }
      case 'victory': {
        // a slow push-in across the winner's FRONT (it faces +Z) from just above the barrier. The robot's stature H (arms raised) is
        // fitted to the screen span [head at the card's lower edge, feet at -F] (NDC), so the whole machine sits under the VICTORY card.
        // The azimuth sways a little and is then slid to the nearest one with a clear sight line to the winner's head, chest and hips and
        // no corner post near the lens (the posts stand 5.4 m from the centre, right where this camera lives).
        this.orbit += dt * 0.45;
        const H = this.focusH * 1.12;
        const TS = this.titleSafe;
        const span = TS + 0.86;
        const tanWide = Math.tan(((narrow ? 50 : 38) * Math.PI) / 360);
        const push = 1.08 - 0.1 * smoothstep(0, 1, clamp(this.modeT / 5, 0, 1));
        const d = clamp((H / (span * tanWide)) * push, 5.2, Math.max(5.2, 8.6 - hyp2(this.focus.x, this.focus.z) * 0.45));
        const tanV = Math.max(tanWide * 0.8, H / (span * d));
        fovT = (2 * Math.atan(tanV) * 180) / Math.PI;
        const az0 = VICTORY_ARC * Math.sin(this.orbit);
        const camY = 2.6 + 0.12 * Math.sin(this.modeT * 0.5);
        const fxw = this.focus.x;
        const fzw = this.focus.z;
        let az = az0;
        for (let i = 0; i < VIC_ORDER.length; i++) {
          const a2 = clamp(az0 + VIC_ORDER[i], -1.3, 1.3);
          const px = fxw + Math.sin(a2) * d;
          const pz = fzw + Math.cos(a2) * d;
          if (hyp2(px, pz) > 8.7 || this.bc.postClearance(px, pz) < 1.7) continue;
          // sight lines to the head, chest and hips, centre and +-0.45 m to each side
          const rx = Math.cos(a2);
          const rz = -Math.sin(a2);
          let clear = true;
          for (let j = 0; j < 3 && clear; j++) {
            const ty = H * (j === 0 ? 0.92 : j === 1 ? 0.6 : 0.34);
            for (let m = -1; m <= 1 && clear; m++) clear = this.bc.clearSight(px, camY, pz, fxw + rx * 0.45 * m, ty, fzw + rz * 0.45 * m);
          }
          if (clear) {
            az = a2;
            break;
          }
        }
        P.set(fxw + Math.sin(az) * d, camY, fzw + Math.cos(az) * d);
        L.set(fxw, H - TS * d * tanV, fzw);
        posRate = 3;
        lookRate = 4;
        break;
      }
      case 'stretcher': {
        // a tracking camera OUTSIDE the ring over the barrier on the viewer's (+Z) side, orbiting along the wall as the stretcher floats
        // out to the REPAIR BAY door. The orbit angle follows a slow-lagged stretcher x; the first azimuth (nearest the wanted one) with a
        // clear sight line to the stretcher (posts, wall, barrier: the broadcast occlusion model) wins, so it never films through a post.
        const fx = this.focus.x;
        const fy = Math.max(0.9, this.focus.y);
        const fz = this.focus.z;
        if (k > 1 || this.modeT < 0.02) this.strFx = fx;
        else this.strFx += (fx - this.strFx) * (1 - Math.exp(-1.6 * dt));
        const R = 6.9;
        const camY = 3.8;
        const sgn = fx >= 0 ? 1 : -1;
        const thWant = clamp(this.strFx / 9.6, -1, 1) * 0.85;
        let th = thWant;
        for (let i = 0; i < STR_ORDER.length; i++) {
          const t2 = clamp(thWant + STR_ORDER[i], -1.15, 1.15);
          const px = Math.sin(t2) * R;
          const pz = Math.cos(t2) * R;
          let clear = this.bc.clearSight(px, camY, pz, fx, fy + 0.9, fz);
          // (the stretcher is ~3 m long: sample along it so a thin mast cannot hide in a gap between two rays)
          for (let j = -2; j <= 2 && clear; j++) clear = this.bc.clearSight(px, camY, pz, fx + sgn * j * 0.8, fy + 0.4, fz);
          if (clear) {
            th = t2;
            break;
          }
        }
        P.set(Math.sin(th) * R, camY, Math.cos(th) * R);
        L.set(this.strFx * 0.5 + fx * 0.5 + this.travel.x * 0.5, fy - 0.2, fz * 0.9);
        const d = Math.hypot(P.x - L.x, P.y - L.y, P.z - L.z);
        const vNeed = 2 * Math.atan(2.0 / d);
        const hNeed = 2 * Math.atan(Math.tan(Math.atan((Math.abs(fx - L.x) + 2.2) / d)) / this.aspect);
        fovT = clamp((Math.max(vNeed, hNeed) * 180) / Math.PI, narrow ? 40 : 28, narrow ? 56 : 48);
        posRate = 2.4;
        lookRate = 4.5;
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
      if (this.mode === 'ko') {
        // the lens on air always holds both bodies in the HUD-safe window (the smoothed lens may lag a leaping winner)
        const need = this.bc.frameBoth(this.pos, this.look, this.bfa, this.bfb, this.bctx, 0, 1);
        if (need > this.fov) this.fov = Math.min(64, need);
      }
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
