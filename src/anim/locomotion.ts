import { angleDiff, clamp, damp, hyp2 } from './curves';

/**
 * Velocity driven procedural stepping (DESIGN 6.2.4). Each foot is either PLANTED at a fixed world
 * position/yaw (it can never slide, by construction) or SWINGING along an arc to a predicted landing spot.
 * A step starts when the planted foot drifts too far from its ideal place under the (moving) root; feet
 * alternate; step time scales with speed and mass. One-leg bots switch to a hop gait.
 */
export interface FootState {
  present: boolean;
  planted: boolean;
  /** world position / yaw of the ankle projection */
  x: number;
  z: number;
  yaw: number;
  /** height of the sole above the floor (m) while swinging */
  lift: number;
  /** foot pitch (rad, + toes down) */
  pitch: number;
  /** 0..1 how high the foot is relative to the full step arc */
  liftN: number;
  sx: number;
  sz: number;
  syaw: number;
  tx: number;
  tz: number;
  tyaw: number;
  t: number;
  T: number;
}

export interface RootState {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}

export interface LocoParams {
  /** leg length thigh+shin (m) */
  L: number;
  /** foot half separation (m) */
  footX: number;
  footZLead: number;
  footZRear: number;
  yawLead: number;
  yawRear: number;
  /** 0..1 */
  massN: number;
}

const mkFoot = (): FootState => ({
  present: true, planted: true, x: 0, z: 0, yaw: 0, lift: 0, pitch: 0, liftN: 0, sx: 0, sz: 0, syaw: 0, tx: 0, tz: 0, tyaw: 0, t: 0, T: 0.2,
});

export class Locomotion {
  readonly feet: [FootState, FootState] = [mkFoot(), mkFoot()];
  /** root-local home placement of each foot (mirrored for the stance) */
  readonly homeX = new Float32Array(2);
  readonly homeZ = new Float32Array(2);
  readonly homeYaw = new Float32Array(2);
  /** pose owns this foot (kick / free body); stepping is suspended */
  readonly suppress = [false, false];
  /** extra pelvis height gained during a hop (m) */
  hopRise = 0;
  /** weight transfer: lateral pelvis target in root-local metres */
  sway = 0;
  /** 0..1 current horizontal speed relative to the fighter's top speed */
  speedN = 0;
  hop = false;
  hopFoot = 0;
  /** swing progress of the foot that is currently stepping (-1 none) */
  stepPhase = -1;
  /** 0..1 airborne amount: a dodge / lunge that moves the root faster than any run is a hop, both feet leave the floor and re-land under the body */
  air = 0;
  /** the animator allows a hop only while a dodge / strike move runs (a hit shunt is a stumble, not a jump) */
  airAllowed = false;
  onStep: ((foot: number, heavy: number) => void) | null = null;
  /** 0..1 locked in a clinch: the feet square up and step back under hips that sit back (set by the fighter) */
  clinchK = 0;
  /** set by the fighter: idle between exchanges (re-plant steps allowed) */
  fidget = false;
  private fidgetT = 0.8;
  private fidgetSeed = 12345;
  /** the other bot's feet (world x,z pairs): a landing spot is never chosen on top of them */
  readonly avoid = new Float32Array(20);
  avoidN = 0;
  avoidR = 0.3;
  private readonly _ip = { x: 0, z: 0 };
  private homeAdjX(i: number): number {
    return this.homeX[i] * (1 + 0.3 * this.clinchK);
  }
  private homeAdjZ(i: number): number {
    return this.homeZ[i] * (1 - 0.65 * this.clinchK) - this.clinchK * 0.22 * this.p.L;
  }
  /** push an ideal foot spot (world) out of the other bot's feet */
  private clear(x: number, z: number): { x: number; z: number } {
    const o = this._ip;
    o.x = x;
    o.z = z;
    for (let k = 0; k < this.avoidN; k++) {
      const dx = o.x - this.avoid[k * 2];
      const dz = o.z - this.avoid[k * 2 + 1];
      const d = hyp2(dx, dz);
      if (d >= this.avoidR || d < 1e-5) continue;
      o.x += (dx / d) * (this.avoidR - d);
      o.z += (dz / d) * (this.avoidR - d);
    }
    return o;
  }
  private stepH: number;
  private baseT: number;
  private thr: number;
  private p: LocoParams;
  private lastMoveSpeed = 0;
  /** low-passed local velocity used for the step lead: a one-frame root jolt (collision shove, hit shunt) must not teleport the landing spots */
  private svx = 0;
  private svz = 0;

  constructor(p: LocoParams, public mirror: 1 | -1) {
    this.p = p;
    this.stepH = p.L * 0.085 + 0.02;
    this.baseT = 0.15 + 0.13 * p.massN;
    this.thr = p.L * 0.17;
    this.homeX[0] = mirror * p.footX;
    this.homeX[1] = -mirror * p.footX;
    this.homeZ[0] = p.footZLead;
    this.homeZ[1] = p.footZRear;
    this.homeYaw[0] = -0.08 * mirror;
    this.homeYaw[1] = -0.5 * mirror;
  }

  /** plant both feet at their homes under the given root */
  reset(r: RootState): void {
    this.svx = this.svz = 0;
    for (let i = 0; i < 2; i++) this.reseat(i, r);
  }

  reseat(i: number, r: RootState): void {
    const f = this.feet[i];
    const c = Math.cos(r.yaw);
    const s = Math.sin(r.yaw);
    const hx = this.hop && i === this.hopFoot ? 0 : this.homeX[i];
    f.x = r.x + hx * c + this.homeZ[i] * s;
    f.z = r.z - hx * s + this.homeZ[i] * c;
    f.yaw = r.yaw + this.homeYaw[i];
    f.planted = true;
    f.lift = 0;
    f.liftN = 0;
    f.pitch = 0;
  }

  setLegs(present0: boolean, present1: boolean): void {
    this.feet[0].present = present0;
    this.feet[1].present = present1;
    this.hop = present0 !== present1;
    this.hopFoot = present0 ? 0 : 1;
  }

  update(dt: number, r: RootState, free: boolean, moveSpeedMax: number): void {
    const c = Math.cos(r.yaw);
    const s = Math.sin(r.yaw);
    const speed = hyp2(r.vx, r.vz);
    this.speedN = clamp(speed / Math.max(0.5, moveSpeedMax), 0, 1.3);
    this.lastMoveSpeed = speed;
    // local velocity
    const rvx = r.vx * c - r.vz * s;
    const rvz = r.vx * s + r.vz * c;
    this.svx = damp(this.svx, rvx, dt > 0 ? 11 : 0, dt);
    this.svz = damp(this.svz, rvz, dt > 0 ? 11 : 0, dt);
    const vlx = this.svx;
    const vlz = this.svz;
    const L = this.p.L;
    const stepT = (this.baseT * (1 - 0.32 * clamp(this.speedN, 0, 1))) * (this.hop ? 1.5 : 1);
    const stepH = (this.stepH * (0.55 + 0.7 * clamp(this.speedN, 0, 1))) * (this.hop ? 1.7 : 1);
    const leadT = 0.1 + stepT * 0.5;

    // airborne hop: far faster than any run, so the feet cannot step (they would be dragged); they leave the floor together, stay under the body
    // and touch down with a landing thump when the speed dies away
    const airThr = Math.max(moveSpeedMax * 1.7, 3.8);
    const wasAir = this.air;
    this.air = damp(this.air, !free && this.airAllowed && speed > airThr ? 1 : 0, this.airAllowed && speed > airThr ? 22 : 20, dt);
    if (wasAir > 0.12 && this.air <= 0.12) {
      for (let i = 0; i < 2; i++) if (this.feet[i].present) this.onStep?.(i, 0.55 + 0.45 * this.p.massN);
    }
    if (this.air > 0.02) {
      for (let i = 0; i < 2; i++) {
        const f = this.feet[i];
        if (!f.present) continue;
        const hxLocal = this.hop && i === this.hopFoot ? 0 : this.homeX[i];
        const ilx = hxLocal + clamp(vlx * leadT * 0.5, -0.3 * L, 0.3 * L);
        const ilz = this.homeZ[i] + clamp(vlz * leadT * 0.5, -0.35 * L, 0.35 * L);
        // the feet glide to their under-the-body spots (no snap when the hop starts)
        const tx = r.x + ilx * c + ilz * s;
        const tz = r.z - ilx * s + ilz * c;
        const mD = 10 * dt;
        f.x += clamp(tx - f.x, -mD, mD);
        f.z += clamp(tz - f.z, -mD, mD);
        const mY = 14 * dt;
        f.yaw += clamp(angleDiff(f.yaw, r.yaw + this.homeYaw[i]), -mY, mY);
        f.planted = true;
        f.lift = L * (0.07 + 0.03 * i) * this.air;
        f.liftN = clamp(f.lift / Math.max(0.01, this.stepH * 1.2), 0, 1);
        f.pitch = 0.3 * this.air;
      }
      this.hopRise = damp(this.hopRise, this.air * L * 0.05, 30, dt);
      this.sway = damp(this.sway, 0, 18, dt);
      return;
    }

    // advance swings
    let swingingCount = 0;
    this.stepPhase = -1;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      if (!f.present) continue;
      const hxLocal = this.hop && i === this.hopFoot ? 0 : this.homeAdjX(i);
      const ilx = hxLocal + clamp(vlx * leadT, -0.4 * L, 0.4 * L);
      const ilz = this.homeAdjZ(i) + clamp(vlz * leadT, -0.45 * L, 0.45 * L);
      const cl = this.clear(r.x + ilx * c + ilz * s, r.z - ilx * s + ilz * c);
      const ix = cl.x;
      const iz = cl.z;
      const iyaw = r.yaw + this.homeYaw[i];
      if (free || this.suppress[i]) {
        // pose owned: keep the foot where the ideal spot is so it re-plants without a corrective step
        if (!f.planted || this.suppress[i] || free) {
          // glide to the ideal spot (a foot caught mid-step must not teleport when a kick or a fall takes the leg over)
          const mD = 10 * dt;
          const ddx = ix - f.x;
          const ddz = iz - f.z;
          const dl = hyp2(ddx, ddz);
          if (dt <= 0 || dl <= mD) {
            f.x = ix;
            f.z = iz;
          } else {
            f.x += (ddx / dl) * mD;
            f.z += (ddz / dl) * mD;
          }
          const mY = 14 * dt;
          f.yaw = dt <= 0 ? iyaw : f.yaw + clamp(angleDiff(f.yaw, iyaw), -mY, mY);
          f.planted = true;
          f.lift = damp(f.lift, 0, 28, dt);
          f.liftN = damp(f.liftN, 0, 28, dt);
          f.pitch = damp(f.pitch, 0, 28, dt);
        }
        continue;
      }
      if (!f.planted) {
        swingingCount++;
        f.t += dt;
        // re-aim at the predicted landing spot while in flight
        const maxD = 7 * dt;
        f.tx += clamp(ix - f.tx, -maxD, maxD);
        f.tz += clamp(iz - f.tz, -maxD, maxD);
        f.tyaw = iyaw;
        const u = clamp(f.t / f.T, 0, 1);
        this.stepPhase = u;
        const e = u * u * (3 - 2 * u);
        const e2 = 1 - (1 - u) * (1 - u); // lead in a little faster: foot gets there early, then settles
        const k = e * 0.55 + e2 * 0.45;
        f.x = f.sx + (f.tx - f.sx) * k;
        f.z = f.sz + (f.tz - f.sz) * k;
        f.yaw = f.syaw + angleDiff(f.syaw, f.tyaw) * k;
        const arc = Math.sin(u * Math.PI);
        f.lift = stepH * Math.pow(arc, 0.8);
        f.liftN = clamp(f.lift / Math.max(0.01, this.stepH * 1.2), 0, 1);
        f.pitch = 0.5 * (1 - 2 * u) * arc;
        if (u >= 1) {
          f.planted = true;
          f.x = f.tx;
          f.z = f.tz;
          f.yaw = f.tyaw;
          f.lift = 0;
          f.liftN = 0;
          f.pitch = 0;
          this.onStep?.(i, 0.4 + 0.6 * this.p.massN);
        }
      }
    }

    if (free) return;

    // trigger new steps
    const still = speed < 0.25;
    const thr = this.thr * (still ? 1.5 : 1);
    let best = -1;
    let bestScore = 0;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      if (!f.present || !f.planted || this.suppress[i]) continue;
      if (this.hop && i !== this.hopFoot) continue;
      const hxLocal = this.hop && i === this.hopFoot ? 0 : this.homeAdjX(i);
      const ilx = hxLocal + clamp(vlx * leadT, -0.4 * L, 0.4 * L);
      const ilz = this.homeAdjZ(i) + clamp(vlz * leadT, -0.45 * L, 0.45 * L);
      const cl = this.clear(r.x + ilx * c + ilz * s, r.z - ilx * s + ilz * c);
      const ix = cl.x;
      const iz = cl.z;
      const err = hyp2(f.x - ix, f.z - iz);
      const yawErr = Math.abs(angleDiff(f.yaw, r.yaw + this.homeYaw[i]));
      const score = Math.max(err / thr, yawErr / 0.75);
      if (score > 1 && score > bestScore) {
        // the other foot must be down (or nearly landed) unless the error is large (lunge / knockback)
        const o = this.feet[1 - i];
        const otherOk = !o.present || o.planted || o.t / o.T > 0.65 || score > 2.1 || this.hop;
        if (swingingCount === 0 || otherOk) {
          best = i;
          bestScore = score;
        }
      }
    }
    // standing in range a fighter keeps re-setting its feet (a half step to re-square, a shift of weight): when no step is due for a
    // while, the foot furthest from its spot (if it is off at all) takes a small re-plant step
    if (best < 0 && still && swingingCount === 0 && this.fidget) {
      this.fidgetT -= dt;
      if (this.fidgetT <= 0) {
        this.fidgetSeed = (this.fidgetSeed * 1103515245 + 12345) & 0x7fffffff;
        this.fidgetT = 0.6 + (this.fidgetSeed / 0x7fffffff) * 0.8;
        let fb = -1;
        let fs = 0.22;
        for (let i = 0; i < 2; i++) {
          const f = this.feet[i];
          if (!f.present || !f.planted || this.suppress[i]) continue;
          const ix = r.x + this.homeAdjX(i) * c + this.homeAdjZ(i) * s;
          const iz = r.z - this.homeAdjX(i) * s + this.homeAdjZ(i) * c;
          const sc = hyp2(f.x - ix, f.z - iz) / thr + Math.abs(angleDiff(f.yaw, r.yaw + this.homeYaw[i])) / 0.75;
          if (sc > fs) {
            fs = sc;
            fb = i;
          }
        }
        if (fb < 0 && !this.hop) fb = this.fidgetSeed & 1 ? 1 : 0;
        if (fb >= 0 && this.feet[fb].present && this.feet[fb].planted && !this.suppress[fb]) {
          best = fb;
          bestScore = 1;
        }
      }
    } else this.fidgetT = Math.max(this.fidgetT, 0.35);
    if (best >= 0) {
      const f = this.feet[best];
      f.planted = false;
      f.sx = f.x;
      f.sz = f.z;
      f.syaw = f.yaw;
      f.t = 0;
      f.T = clamp(stepT * (bestScore > 2.5 ? 0.75 : 1), 0.11, 0.5);
      f.tx = f.x;
      f.tz = f.z;
      f.tyaw = f.yaw;
    }

    // hop rise (single leg): pelvis climbs during the flight
    let rise = 0;
    if (this.hop) {
      const f = this.feet[this.hopFoot];
      if (!f.planted) rise = Math.sin(clamp(f.t / f.T, 0, 1) * Math.PI) * this.p.L * 0.11;
    }
    this.hopRise = damp(this.hopRise, rise, 30, dt);

    // weight transfer: pelvis moves over the supporting foot
    let wsum = 0;
    let xsum = 0;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      if (!f.present) continue;
      const w = 1 - f.liftN * 0.9;
      const dx = f.x - r.x;
      const dz = f.z - r.z;
      const lx = dx * c - dz * s;
      wsum += w;
      xsum += w * lx;
    }
    const target = wsum > 0 ? xsum / wsum : 0;
    this.sway = damp(this.sway, this.hop ? target : target * 0.55, 18, dt);
  }

  /** root-local coordinates of foot i: [x, z] written to out */
  local(i: number, r: RootState, out: { x: number; z: number; yaw: number }): void {
    const f = this.feet[i];
    const c = Math.cos(r.yaw);
    const s = Math.sin(r.yaw);
    const dx = f.x - r.x;
    const dz = f.z - r.z;
    out.x = dx * c - dz * s;
    out.z = dx * s + dz * c;
    out.yaw = angleDiff(r.yaw, f.yaw);
  }

  get currentSpeed(): number {
    return this.lastMoveSpeed;
  }
}
