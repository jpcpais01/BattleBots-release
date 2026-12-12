import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import type { Bot } from '../bots/assemble';
import { poseHand, type HandPoseName, type SideKey } from '../bots/rig';
import { angleDiff, clamp, damp, E, ease, noise1, hyp2 } from './curves';
import { applyLimbPole, limitPoleTwist, makeTwoBoneResult, solveTwoBone } from './ik';
import { Locomotion, type RootState } from './locomotion';
import type { MoveRunner } from './moves';
import { blendPose, CH, CHI, GUARD, makePose, NCH, type Pose } from './pose';
import { ReactionSprings, RS } from './reaction';
import { STANCES, type StanceProfile, type StanceStyle } from './stylePose';

const HAND_NAMES: HandPoseName[] = ['fist', 'open', 'point', 'thumbsUp', 'peace', 'relaxed'];

const _e = new Euler(0, 0, 0, 'YXZ');
const _qa = new Quaternion();
const _qb = new Quaternion();
const _qc = new Quaternion();
const _qp = new Quaternion();
const _qpi = new Quaternion();
const _v1 = new Vector3();
const _v2 = new Vector3();
const _v3 = new Vector3();
const _v4 = new Vector3();
const _pole = new Vector3();
const _res = makeTwoBoneResult();
const _loc = { x: 0, z: 0, yaw: 0 };
const _up = new Vector3(0, 1, 0);

const eul = (q: Quaternion, x: number, y: number, z: number): Quaternion => {
  _e.set(x, y, z, 'YXZ');
  return q.setFromEuler(_e);
};

/** joints that are interpolated between sim steps (render smoothing under hit-stop / slow-mo) */
const NJ = 17;
const _ra = new Quaternion();
const _rb = new Quaternion();
/** joint slots in `joints` / `currQ` */
const JI = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, upperArm: 5, forearm: 7, hand: 9, thigh: 11, shin: 13, foot: 15 } as const;
/** per sim step (1/60 s) rotation budget of any single joint: 36 deg. Authored moves stay below it; this is the safety net. */
export const MAX_JOINT_STEP = (36 * Math.PI) / 180;
const _ql = new Quaternion();
/** end-effector target speed limits: hands in arm lengths per second, pose-owned feet in leg lengths per second */
const HAND_SLEW = 7.6;
/** the hand direction (seen from the shoulder) may turn this fast (rad/s): a hand swept across the body passes close to the shoulder, where the arm would otherwise whip */
const HAND_TURN = 24;
const AX_REF = 0.47;
const FOOT_SLEW = 8.5;

/**
 * Per-fighter animation: composes the pose channels (guard + idle + current move, crossfaded), runs the
 * hit-reaction springs and locomotion, then solves the body: pelvis height from planted feet, two-bone IK
 * for legs (planted/stepping or kicking) and arms (pose targets blended with the attack-aim target), spine
 * / chest twist with head look-at. Results are stored for render interpolation between sim steps.
 */
export class Animator {
  readonly bot: Bot;
  readonly runner: MoveRunner;
  readonly loco: Locomotion;
  readonly react = new ReactionSprings();
  /** +1 orthodox (left lead), -1 southpaw */
  readonly m: 1 | -1;
  readonly leadKey: SideKey;
  readonly L: number;
  readonly A: number;
  /** current composed pose (after crossfade); inspected by tests/tools */
  readonly out: Pose = makePose();
  private tgt: Pose = makePose();
  private from: Pose = makePose();
  private lastSerial = -1;
  private hadMove = false;
  private blendT = 1;
  private blendDur = 0.07;
  /** root state (world); the fighter writes this each sim step */
  readonly root: RootState = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0 };
  /** world point the head tracks */
  readonly look = new Vector3(0, 1.6, 5);
  /** world wrist targets for attack aiming (arm 0/1), foot targets for kicks */
  readonly aim: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  readonly kickAim: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  aimValid: [boolean, boolean] = [false, false];
  /** the aim point is frozen in chest (arms) / root (kicks) space from the contact frame on: the limb rides with the torso instead of chasing the recoiling victim */
  readonly aimHold: [boolean, boolean] = [false, false];
  readonly kickHold: [boolean, boolean] = [false, false];
  private aimHeld = [false, false];
  private kickHeld = [false, false];
  private readonly aimLocal = [new Vector3(), new Vector3()];
  private readonly kickLocal = [new Vector3(), new Vector3()];
  /** smoothed 0..1 weight of the aim / kick-aim targets (they switch on and off without popping the limb) */
  private aimK = [0, 0];
  private kickK = [0, 0];
  kickValid: [boolean, boolean] = [false, false];
  /** limp (disabled) arms */
  readonly limp: [boolean, boolean] = [false, false];
  private limpW = [0, 0];
  /** how this fighter carries itself between actions (set from the fighting style) */
  stance: StanceProfile = STANCES.balanced;
  /** 0..1 bot mass (bounce rate, footfall weight) */
  private massK = 0.5;
  /** 0..1 idle life (breathing, bounce) */
  idle = 1;
  /** boxer bounce amount, raised while the fighter is mobile */
  bounce = 1;
  /** damage driven servo jitter amount 0..1 */
  jitter = 0;
  /** skip writing root transform (stretcher / victory staging) */
  manualRoot = false;
  time = 0;
  private phase: number;
  // pelvis / look state
  private pelvisY = 0;
  private lyaw = 0;
  private lpitch = 0;
  private armPresent: [boolean, boolean] = [true, true];
  private legPresent: [boolean, boolean] = [true, true];
  private headPresent = true;
  private handApplied = [-1, -1];
  private handBlend = [0, 0];
  private accX = 0;
  private accZ = 0;
  private lastVlx = 0;
  private lastVlz = 0;
  // interpolation storage
  private readonly joints: Object3D[];
  private readonly prevQ: Quaternion[] = [];
  private readonly currQ: Quaternion[] = [];
  private prevPelvis = new Vector3();
  private currPelvis = new Vector3();
  private prevRoot = { x: 0, z: 0, yaw: 0 };
  private currRoot = { x: 0, z: 0, yaw: 0 };
  private jointSkip: boolean[];
  /** rate limiter on (turn off to measure the raw authored velocities) */
  rateLimit = true;
  /** diagnostics: largest per-step rotation the pose asked for (rad) and how often the limiter had to step in */
  maxRequested = 0;
  limited = 0;
  private limiting = false;
  /** extra root height (m) applied to the whole body (hop / launched) */
  rootY = 0;
  /** extra pelvis lift so a lying body rests exactly on the floor (calibrated per bot) */
  lieLift = 0;
  private prevRootY = 0;
  private currRootY = 0;
  /** world positions captured at sim time, for hit-box velocity */
  readonly footX: [number, number];

  constructor(bot: Bot, runner: MoveRunner, lead: SideKey) {
    this.bot = bot;
    this.runner = runner;
    this.leadKey = lead;
    this.m = lead === 'L' ? 1 : -1;
    const r = bot.rig;
    this.L = r.thigh + r.shin;
    this.A = r.upper + r.fore;
    this.phase = bot.stance.phase;
    const mass = bot.stats.mass;
    this.loco = new Locomotion(
      {
        L: this.L,
        footX: r.hipX + 0.05 + r.legLen * 0.02,
        footZLead: 0.1 + r.legLen * 0.12,
        footZRear: -(0.08 + r.legLen * 0.1),
        yawLead: -0.08,
        yawRear: -0.5,
        massN: clamp((mass - 220) / 650, 0, 1),
      },
      this.m,
    );
    this.react.gain = 1;
    this.massK = clamp((mass - 220) / 650, 0, 1);
    const J = bot.joints;
    const S = (k: SideKey): number => (k === 'L' ? 0 : 1);
    void S;
    this.joints = [
      J.pelvis, J.spine, J.chest, J.neck, J.head,
      J.upperArm.L, J.upperArm.R, J.forearm.L, J.forearm.R, J.hand.L, J.hand.R,
      J.thigh.L, J.thigh.R, J.shin.L, J.shin.R, J.foot.L, J.foot.R,
    ];
    for (let i = 0; i < NJ; i++) {
      this.prevQ.push(new Quaternion());
      this.currQ.push(new Quaternion());
    }
    this.jointSkip = new Array<boolean>(NJ).fill(false);
    this.footX = [0, 0];
    this.pelvisY = bot.stance.pelvisHeight();
    this.refreshParts();
    this.reset(0, 0, 0);
  }

  /** side key for arm/leg index (0 lead, 1 rear) */
  sideOf(i: number): SideKey {
    return i === 0 ? this.leadKey : this.leadKey === 'L' ? 'R' : 'L';
  }
  /** index of a side key (0 lead / 1 rear) */
  idxOf(side: SideKey): number {
    return side === this.leadKey ? 0 : 1;
  }
  /** +1 left, -1 right for index i */
  signOf(i: number): number {
    return i === 0 ? this.m : -this.m;
  }

  setStyle(id: StanceStyle): void {
    this.stance = STANCES[id] ?? STANCES.balanced;
  }

  /** a foot came down: the body takes the weight (heavier bots drop more and rock toward the landing foot) */
  footfall(foot: number, heavy: number): void {
    const k = 0.22 + 0.8 * this.massK;
    this.react.kick(RS.drop, 0.75 * k * heavy);
    this.react.kick(RS.pvX, 0.1 * k * heavy * (foot === 0 ? 1 : -1) * this.m);
    this.react.kick(RS.chP, 0.35 * k * heavy);
  }

  /** re-read which parts are still attached (call after a detachment) */
  refreshParts(): void {
    const b = this.bot;
    for (let i = 0; i < 2; i++) {
      const s = this.sideOf(i);
      this.armPresent[i] = !(b.state('arms', s)?.detached);
      this.legPresent[i] = !(b.state('legs', s)?.detached);
    }
    this.headPresent = !(b.state('head', 'C')?.detached);
    const sk = this.jointSkip;
    const idx = (o: Object3D): number => this.joints.indexOf(o);
    sk.fill(false);
    for (let i = 0; i < 2; i++) {
      const s = this.sideOf(i);
      const J = b.joints;
      if (!this.armPresent[i]) for (const o of [J.upperArm[s], J.forearm[s], J.hand[s]]) sk[idx(o)] = true;
      if (!this.legPresent[i]) for (const o of [J.thigh[s], J.shin[s], J.foot[s]]) sk[idx(o)] = true;
    }
    if (!this.headPresent) sk[idx(b.joints.head)] = true;
    this.loco.setLegs(this.legPresent[0], this.legPresent[1]);
  }

  reset(x: number, z: number, yaw: number): void {
    this.root.x = x;
    this.root.z = z;
    this.root.yaw = yaw;
    this.root.vx = 0;
    this.root.vz = 0;
    this.loco.reset(this.root);
    this.react.reset();
    this.out.set(GUARD);
    this.tgt.set(GUARD);
    this.from.set(GUARD);
    this.blendT = 1;
    this.pelvisY = 0;
    this.solve(0, true);
    this.snap();
  }

  /** begin a crossfade from the current output to whatever the pose composes next */
  interrupt(dur = 0.09): void {
    this.from.set(this.out);
    this.blendT = 0;
    this.blendDur = dur;
  }

  /** advance one fixed sim step */
  update(dt: number): void {
    this.time += dt;
    this.composePose(dt);
    this.react.update(dt);
    this.solve(dt, false);
    this.record();
  }

  // ---- pose composition -----------------------------------------------------------------------------

  private composePose(dt: number): void {
    const tgt = this.tgt;
    const t = this.time + this.phase;
    tgt.set(GUARD);
    const k = this.idle;
    // idle life, per style (see stylePose.ts): knee bounce with heel lift, breathing, weight shift, shoulder weave, hand and head movement
    const P = this.stance;
    const mk = this.massK;
    const bW = P.bounceW * (1.18 - 0.36 * mk);
    const bp = Math.sin(t * bW);
    const bounce = this.bounce * k;
    tgt[CH.pDrop] += P.crouch + (P.bounce * (1.15 - 0.4 * mk) * bp) * bounce + 0.006 * Math.sin(t * 2.1) * k;
    tgt[CH.sPitch] += P.lean + 0.014 * Math.sin(t * 2.1 - 0.7) * k + 0.012 * bp * bounce;
    tgt[CH.cPitch] += 0.012 * Math.sin(t * 2.1) * k;
    tgt[CH.pX] += P.sway * (0.8 + 0.5 * mk) * Math.sin(t * P.swayW) * k;
    tgt[CH.sRoll] += P.weave * Math.sin(t * P.weaveW + 0.5) * k + 0.01 * Math.sin(t * 0.9 + 0.5) * k;
    tgt[CH.pRoll] += 0.35 * P.weave * Math.sin(t * P.weaveW + 0.5 - 0.6) * k;
    tgt[CH.nPitch] += P.chin;
    tgt[CH.nRoll] += (0.015 * Math.sin(t * 1.3) + P.head * Math.sin(t * (P.weaveW * 1.37) + 1.1)) * k;
    tgt[CH.nYaw] += P.head * 0.6 * Math.sin(t * (P.weaveW * 0.83) + 2.3) * k;
    tgt[CH.ay0] += P.hands + 0.014 * Math.sin(t * 3.6) * k;
    tgt[CH.az0] += 0.016 * Math.sin(t * 2.8 + 1.2) * k;
    tgt[CH.ay1] += P.hands + 0.012 * Math.sin(t * 3.1 + 2.0) * k;
    tgt[CH.ax0] += P.wide;
    tgt[CH.ax1] += P.wide;
    // heels: lifted at the top of the bounce (toes stay planted)
    const hl = P.heel * (0.55 - 0.45 * bp) * bounce;
    tgt[CH.hl0] += hl;
    tgt[CH.hl1] += hl * 0.9;
    const run = this.runner;
    const serial = run.serial;
    const hasMove = !!run.cm && !run.done;
    if (run.cm && !run.done) run.sample(tgt);
    else if (run.cm && run.done && run.cm.def.holdAfter === undefined) run.sample(tgt);
    if (serial !== this.lastSerial) {
      this.lastSerial = serial;
      if (run.cm) {
        this.from.set(this.out);
        this.blendT = 0;
        this.blendDur = this.transitionTime(this.out, tgt, run.cm.def.blendIn ?? 0.065, run.cm.def.freeBody === true);
      }
    } else if (!hasMove && this.hadMove) {
      this.from.set(this.out);
      this.blendT = 0;
      this.blendDur = this.transitionTime(this.out, tgt, 0.1, false);
    }
    this.hadMove = hasMove;
    if (this.blendT < this.blendDur) {
      this.blendT = Math.min(this.blendDur, this.blendT + dt);
      const w = ease(E.io2, this.blendT / this.blendDur);
      blendPose(this.out, this.from, tgt, w);
    } else this.out.set(tgt);
    // disabled arms hang limp
    const out = this.out;
    for (let i = 0; i < 2; i++) {
      this.limpW[i] = damp(this.limpW[i], this.limp[i] ? 1 : 0, 9, dt);
      const w = this.limpW[i];
      if (w > 0.002) {
        const s = Math.sin(t * 1.7 + i) * 0.03;
        out[CHI.ax[i]] += (0.36 - out[CHI.ax[i]]) * w;
        out[CHI.ay[i]] += (-0.93 + s - out[CHI.ay[i]]) * w;
        out[CHI.az[i]] += (0.1 - out[CHI.az[i]]) * w;
        out[CHI.aim[i]] *= 1 - w;
        out[CHI.awp[i]] += (0.25 - out[CHI.awp[i]]) * w;
        out[CHI.hand[i]] = w > 0.5 ? 5 : out[CHI.hand[i]];
      }
    }
    void NCH;
  }

  /**
   * How long a crossfade between two composed poses has to take so that no limb is asked to travel faster than a servo plausibly can
   * (hand / foot targets at most ~6 arm lengths per second on average, body angles ~14 rad/s). `base` is the move's own wish; the result is
   * never shorter. Free-body moves (falls) keep their own blend.
   */
  private transitionTime(a: Pose, b: Pose, base: number, freeBody: boolean): number {
    // a fall from the middle of a kick: the kicking leg needs a little longer to come down
    if (freeBody) return a[CHI.fw[0]] > 0.3 || a[CHI.fw[1]] > 0.3 ? base + 0.05 : base;
    let arm = 0;
    let ang = 0;
    for (let i = 0; i < 2; i++) {
      const ax = a[CHI.ax[i]] - b[CHI.ax[i]];
      const ay = a[CHI.ay[i]] - b[CHI.ay[i]];
      const az = a[CHI.az[i]] - b[CHI.az[i]];
      const wA = Math.max(a[CHI.aim[i]], b[CHI.aim[i]]) > 0.5 ? 1 : 0.8;
      arm = Math.max(arm, Math.sqrt(ax * ax + ay * ay + az * az) * wA);
      // a foot owned by the pose (kick) travels like a hand: in leg lengths
      const fw = Math.abs(a[CHI.fw[i]] - b[CHI.fw[i]]);
      if (fw > 0.3) {
        const fx = a[CHI.fx[i]] - b[CHI.fx[i]];
        const fy = a[CHI.fy[i]] - b[CHI.fy[i]];
        const fz = a[CHI.fz[i]] - b[CHI.fz[i]];
        arm = Math.max(arm, Math.sqrt(fx * fx + fy * fy + fz * fz) * 0.8);
      }
    }
    ang = Math.max(ang, Math.abs(a[CH.pYaw] - b[CH.pYaw]), Math.abs(a[CH.sYaw] - b[CH.sYaw]) * 1.2, Math.abs(a[CH.pPitch] - b[CH.pPitch]), Math.abs(a[CH.sPitch] - b[CH.sPitch]) * 1.2);
    // ease in/out has a peak speed 1.5x the average: allow ~6 A/s and ~14 rad/s on average
    return clamp(Math.max(base, arm / 6, ang / 14), base, 0.24);
  }

  // ---- body solve -----------------------------------------------------------------------------------

  /** clamp the rotation of joint slot `i` (towards `q`) to the per-step budget, measured against last step's output */
  private lim(q: Quaternion, i: number): void {
    if (!this.limiting || this.jointSkip[i]) return;
    const p = this.currQ[i];
    const d = Math.min(1, Math.abs(p.x * q.x + p.y * q.y + p.z * q.z + p.w * q.w));
    const ang = 2 * Math.acos(d);
    if (ang > this.maxRequested) this.maxRequested = ang;
    if (ang > MAX_JOINT_STEP) {
      this.limited++;
      q.copy(_ql.copy(p).slerp(q, MAX_JOINT_STEP / ang));
    }
  }

  private solve(dt: number, instant: boolean): void {
    this.limiting = this.rateLimit && !instant && dt > 0;
    const bot = this.bot;
    const J = bot.joints;
    const r = bot.rig;
    const out = this.out;
    const m = this.m;
    const L = this.L;
    const A = this.A;
    const root = this.root;
    const free = out[CH.free] > 0.5;
    const sp = this.react.x;
    this.time += 0; // (time advances in update)

    // acceleration lean (body leans into velocity changes)
    const c = Math.cos(root.yaw);
    const s = Math.sin(root.yaw);
    const vlx = root.vx * c - root.vz * s;
    const vlz = root.vx * s + root.vz * c;
    if (dt > 0) {
      this.accX = damp(this.accX, (vlx - this.lastVlx) / dt, 12, dt);
      this.accZ = damp(this.accZ, (vlz - this.lastVlz) / dt, 12, dt);
    }
    this.lastVlx = vlx;
    this.lastVlz = vlz;

    // root transform (sim state; interpolated at render)
    if (!this.manualRoot) {
      bot.root.position.set(root.x, this.rootY, root.z);
      bot.root.rotation.y = root.yaw;
    }

    // ---- locomotion
    this.loco.suppress[0] = !free && out[CH.fw0] > 0.02;
    this.loco.suppress[1] = !free && out[CH.fw1] > 0.02;
    const ck = this.runner.cm && !this.runner.done ? this.runner.cm.def.kind : '';
    this.loco.airAllowed = ck === 'dodge' || ck === 'strike';
    this.loco.update(dt, root, free, Math.max(2, bot.stats.speed));

    // ---- pelvis orientation
    const pYaw = out[CH.pYaw] * m + sp[RS.pvY];
    const pitchP = out[CH.pPitch];
    const rollP = out[CH.pRoll] * m;
    eul(_qp, pitchP, pYaw, rollP);
    this.lim(_qp, JI.pelvis);
    _qpi.copy(_qp).invert();

    // ---- foot ankle targets in root space
    const ankle = this.ankle;
    for (let i = 0; i < 2; i++) {
      if (!this.legPresent[i]) continue;
      const f = this.loco.feet[i];
      this.loco.local(i, root, _loc);
      const side = this.signOf(i);
      let w = Math.max(clamp(out[CHI.fw[i]], 0, 1), clamp(out[CH.free], 0, 1));
      let ax = _loc.x;
      let ay = r.footH + f.lift;
      let az = _loc.z;
      let yawR = _loc.yaw;
      let pitch = f.pitch;
      if (w <= 0.001 && !free) this.footSOk[i] = false;
      if (w > 0.001 || free) {
        const faim = out[CHI.faim[i]];
        let px = side * out[CHI.fx[i]] * L;
        let py = r.footH + out[CHI.fy[i]] * L;
        let pz = out[CHI.fz[i]] * L;
        this.kickK[i] = instant ? (this.kickValid[i] ? 1 : 0) : damp(this.kickK[i], this.kickValid[i] ? 1 : 0, 13, dt);
        const faimW = faim * this.kickK[i];
        if (faimW > 0.001) {
          // world target -> root space
          if (this.kickHold[i] && this.kickHeld[i]) _v1.copy(this.kickLocal[i]);
          else {
            _v1.copy(this.kickAim[i]);
            bot.root.worldToLocal(_v1);
            if (this.kickHold[i]) {
              this.kickLocal[i].copy(_v1);
              this.kickHeld[i] = true;
            }
          }
          if (!this.kickHold[i]) this.kickHeld[i] = false;
          px += (_v1.x - px) * faimW;
          py += (_v1.y - py) * faimW;
          pz += (_v1.z - pz) * faimW;
        }
        // the pose-owned foot target obeys a servo speed limit too (a kick chaining into a step, a pose cut)
        const fs = this.footS[i];
        if (!this.footSOk[i] || instant) {
          fs.set(px, py, pz);
          this.footSOk[i] = true;
        } else {
          const sx = px - fs.x;
          const sy = py - fs.y;
          const sz = pz - fs.z;
          const sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
          const mx = FOOT_SLEW * L * dt;
          if (sl > mx) {
            const k = mx / sl;
            fs.x += sx * k;
            fs.y += sy * k;
            fs.z += sz * k;
            this.slewed++;
          } else fs.set(px, py, pz);
          px = fs.x;
          py = fs.y;
          pz = fs.z;
        }
        ax += (px - ax) * w;
        ay += (py - ay) * w;
        az += (pz - az) * w;
        pitch += (out[CHI.fp[i]] - pitch) * w;
        yawR += (this.loco.homeYaw[i] - yawR) * w;
      }
      // pivot: the planted foot turns on the spot with the pelvis twist
      const piv = out[CHI.fv[i]];
      if (piv > 0.001 && w < 0.5) yawR += piv * (pYaw - GUARD[CH.pYaw] * m);
      // heel raise of a planted foot: it rolls up onto the toes (the toe contact point stays where it is: the ankle rises and moves forward over it)
      // (smoothed: a foot that starts a step in the middle of a strike must not drop its heel in one frame)
      const hlT = free || !f.planted ? 0 : out[CHI.hl[i]] * (1 - w);
      this.heelS[i] = instant ? hlT : damp(this.heelS[i], hlT, hlT > this.heelS[i] ? 40 : 26, dt);
      const hl = this.heelS[i];
      if (hl > 0.002) {
        const tl = r.footLen * 0.5;
        const hc = Math.cos(hl);
        const hs = Math.sin(hl);
        const fz = tl * (1 - hc) + r.footH * hs;
        ay += tl * hs - r.footH * (1 - hc);
        ax += Math.sin(yawR) * fz;
        az += Math.cos(yawR) * fz;
        pitch += hl;
      }
      ankle[i].set(ax, ay, az);
      this.footYaw[i] = yawR;
      this.footPitch[i] = pitch;
      this.footPoseW[i] = w;
    }

    // ---- pelvis position
    const px = out[CH.pX] * m * L + (free ? 0 : this.loco.sway) + sp[RS.pvX] * L;
    const pz = out[CH.pZ] * L + sp[RS.pvZ] * L;
    const drop = out[CH.pDrop] + sp[RS.drop];
    const freeW = clamp(out[CH.free], 0, 1);
    let py: number;
    if (freeW >= 0.999) {
      py = out[CH.pY] * L + r.footH + r.hipDrop + this.lieLift * freeW;
      this.pelvisY = py;
    } else {
      let target = Infinity;
      let maxY = Infinity;
      const Lb = L * 0.965;
      const Lm = L * 0.985;
      for (let i = 0; i < 2; i++) {
        if (!this.legPresent[i] || this.footPoseW[i] > 0.5) continue;
        const side = this.signOf(i);
        _v1.set(side * r.hipX, -r.hipDrop, 0).applyQuaternion(_qp);
        const dx = px + _v1.x - ankle[i].x;
        const dz = pz + _v1.z - ankle[i].z;
        const dh2 = dx * dx + dz * dz;
        const v0 = Math.sqrt(Math.max(Lb * Lb - dh2, (0.28 * L) * (0.28 * L)));
        const v1 = Math.sqrt(Math.max(Lm * Lm - dh2, (0.28 * L) * (0.28 * L)));
        target = Math.min(target, ankle[i].y + v0 - _v1.y - drop * L);
        maxY = Math.min(maxY, ankle[i].y + v1 - _v1.y);
      }
      if (target === Infinity) target = r.footH + L * 0.9 + r.hipDrop;
      target += this.loco.hopRise;
      maxY += this.loco.hopRise;
      if (instant) this.pelvisY = target;
      else {
        const lam = target < this.pelvisY ? 26 : 14;
        this.pelvisY = damp(this.pelvisY, target, lam, dt);
      }
      if (this.pelvisY > maxY) this.pelvisY = maxY;
      py = this.pelvisY;
      if (freeW > 0.001) py += (out[CH.pY] * L + r.footH + r.hipDrop + this.lieLift * freeW - py) * freeW;
    }
    J.pelvis.position.set(px, py, pz);
    J.pelvis.quaternion.copy(_qp);

    // ---- legs
    for (let i = 0; i < 2; i++) {
      if (!this.legPresent[i]) continue;
      const k = this.sideOf(i);
      const side = this.signOf(i);
      // ankle in pelvis space
      _v2.copy(ankle[i]).sub(J.pelvis.position).applyQuaternion(_qpi);
      _v1.set(side * r.hipX, -r.hipDrop, 0);
      const rel = this.footYaw[i] - pYaw;
      _pole.set(Math.sin(rel) + side * out[CHI.fk[i]], 0.05, Math.cos(rel));
      // keep the knee plane continuous: a leg at full stretch (high kicks) would otherwise flip it in one step
      if (this.legPerpOk[i] && !instant) limitPoleTwist(_v1, _v2, _pole, this.legPerp[i], 0.16);
      solveTwoBone(_v1, _v2, r.thigh, r.shin, _pole, _res, clamp((this.footPoseW[i] - 0.3) / 0.5, 0, 1));
      this.legPerp[i].copy(_res.perp);
      this.legPerpOk[i] = true;
      applyLimbPole(_res, 1, _qa, _qb);
      const lo = k === 'L' ? 0 : 1;
      this.lim(_qa, JI.thigh + lo);
      this.lim(_qb, JI.shin + lo);
      J.thigh[k].quaternion.copy(_qa);
      J.shin[k].quaternion.copy(_qb);
      // foot flat on the floor with the planted world yaw (+ pitch)
      _qc.setFromAxisAngle(_up, this.footYaw[i]);
      _qc.multiply(_qa.setFromAxisAngle(_v3.set(1, 0, 0), this.footPitch[i]));
      _qa.copy(J.thigh[k].quaternion);
      _qb.copy(J.shin[k].quaternion);
      _qa.premultiply(_qp).multiply(_qb).invert();
      J.foot[k].quaternion.copy(_qa).multiply(_qc);
      this.lim(J.foot[k].quaternion, JI.foot + lo);
    }

    // ---- spine / chest
    const sY = out[CH.sYaw] * m;
    const sR = out[CH.sRoll] * m;
    eul(J.spine.quaternion, out[CH.sPitch] * 0.5 + sp[RS.spP], sY * 0.4 + sp[RS.spY], sR * 0.4 + sp[RS.spR]);
    eul(J.chest.quaternion, out[CH.sPitch] * 0.5 + out[CH.cPitch] + sp[RS.chP] - this.accZ * 0.004, sY * 0.6 + out[CH.cYaw] * m + sp[RS.chY], sR * 0.6 + out[CH.cRoll] * m + sp[RS.chR] - this.accX * 0.004);
    this.lim(J.spine.quaternion, JI.spine);
    this.lim(J.chest.quaternion, JI.chest);
    J.chest.updateWorldMatrix(true, false);

    // ---- head: look at the opponent (counter-rotating the torso twist), plus pose offsets and the spring layer
    if (this.headPresent) {
      const hy = r.neckY + r.headNeck + r.headH * 0.45;
      _v1.copy(this.look);
      J.chest.worldToLocal(_v1);
      _v1.y -= hy;
      const ly = clamp(Math.atan2(_v1.x, _v1.z), -1.05, 1.05);
      const lp = clamp(-Math.atan2(_v1.y, hyp2(_v1.x, _v1.z)), -0.45, 0.55);
      const lw = out[CH.look];
      if (instant) {
        this.lyaw = ly;
        this.lpitch = lp;
      } else {
        this.lyaw = damp(this.lyaw, ly, 20, dt);
        this.lpitch = damp(this.lpitch, lp, 20, dt);
      }
      const jit = this.jitter;
      const jx = jit > 0.01 ? noise1(this.time * 31, 1) * 0.04 * jit : 0;
      const jy = jit > 0.01 ? noise1(this.time * 27, 2) * 0.05 * jit : 0;
      const yaw = this.lyaw * lw;
      const pitch = this.lpitch * lw + out[CH.nPitch];
      eul(J.neck.quaternion, pitch * 0.45 + sp[RS.hdP] * 0.45 + jx, yaw * 0.5 + out[CH.nYaw] * m * 0.45 + sp[RS.hdY] * 0.45 + jy, out[CH.nRoll] * m * 0.4 + sp[RS.hdR] * 0.4);
      eul(J.head.quaternion, pitch * 0.55 + sp[RS.hdP] * 0.55 + jx * 0.6, yaw * 0.5 + out[CH.nYaw] * m * 0.55 + sp[RS.hdY] * 0.55, out[CH.nRoll] * m * 0.6 + sp[RS.hdR] * 0.6);
      this.lim(J.neck.quaternion, JI.neck);
      this.lim(J.head.quaternion, JI.head);
    }

    // ---- arms
    for (let i = 0; i < 2; i++) {
      if (!this.armPresent[i]) continue;
      const k = this.sideOf(i);
      const side = this.signOf(i);
      const o = i === 0 ? RS.a0X : RS.a1X;
      // `ax` is authored against a typical shoulder (0.47 arm lengths off the midline); a broad-shouldered bot keeps the same arm shape, shifted outward
      let tx = side * (out[CHI.ax[i]] * A + r.shoulderX - AX_REF * A) + sp[o] * A;
      let ty = r.shoulderY + out[CHI.ay[i]] * A + sp[o + 1] * A;
      let tz = out[CHI.az[i]] * A + sp[o + 2] * A;
      _v2.set(side * r.shoulderX, r.shoulderY, 0);
      this.aimK[i] = instant ? (this.aimValid[i] ? 1 : 0) : damp(this.aimK[i], this.aimValid[i] ? 1 : 0, 24, dt);
      if (!this.aimHold[i]) this.aimHeld[i] = false;
      const aimW = out[CHI.aim[i]] * this.aimK[i];
      if (aimW > 0.001) {
        if (this.aimHold[i] && this.aimHeld[i]) _v1.copy(this.aimLocal[i]);
        else {
          _v1.copy(this.aim[i]);
          J.chest.worldToLocal(_v1);
          if (this.aimHold[i]) {
            this.aimLocal[i].copy(_v1);
            this.aimHeld[i] = true;
          }
        }
        _v3.subVectors(_v1, _v2);
        const d = _v3.length();
        const reach = A * 0.982;
        if (d > reach) _v3.multiplyScalar(reach / d);
        _v1.addVectors(_v2, _v3);
        const w = aimW * 0.9;
        tx += (_v1.x - tx) * w;
        ty += (_v1.y - ty) * w;
        tz += (_v1.z - tz) * w;
      }
      // servo speed limit on the hand target (chest space): a target that jumps (an aim point released, a pose cut) becomes a quick sweep
      const hs = this.handS[i];
      if (!this.handSOk[i] || instant) {
        hs.set(tx, ty, tz);
        this.handSOk[i] = true;
      } else {
        const sx = tx - hs.x;
        const sy = ty - hs.y;
        const sz = tz - hs.z;
        const sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
        const mx = HAND_SLEW * A * dt;
        if (sl > mx) {
          const k = mx / sl;
          hs.x += sx * k;
          hs.y += sy * k;
          hs.z += sz * k;
          this.slewed++;
        } else hs.set(tx, ty, tz);
      }
      _v1.copy(hs);
      // turn-rate limit on the hand direction around the shoulder (the radius is free): a straight-line hand path that crosses the shoulder would flip the arm
      _v3.subVectors(_v1, _v2);
      const hr = _v3.length();
      if (hr > 1e-4) {
        _v3.multiplyScalar(1 / hr);
        const pd = this.polarDir[i];
        if (!this.polarOk[i] || instant) {
          pd.copy(_v3);
          this.polarOk[i] = true;
        } else {
          const ang = Math.acos(clamp(pd.dot(_v3), -1, 1));
          const mxA = HAND_TURN * dt;
          if (ang > mxA) {
            if (ang > 3.05) _v4.set(0, 1, 0).cross(pd);
            else _v4.crossVectors(pd, _v3);
            if (_v4.lengthSq() < 1e-8) _v4.set(1, 0, 0);
            pd.applyAxisAngle(_v4.normalize(), mxA);
            this.slewed++;
          } else pd.copy(_v3);
        }
        _v1.copy(_v2).addScaledVector(pd, hr);
      }
      _pole.set(side * out[CHI.aex[i]], out[CHI.aey[i]], -0.15);
      if (this.armPerpOk[i] && !instant) limitPoleTwist(_v2, _v1, _pole, this.armPerp[i], 0.42);
      solveTwoBone(_v2, _v1, r.upper, r.fore, _pole, _res, 1);
      this.armPerp[i].copy(_res.perp);
      this.armPerpOk[i] = true;
      const dg = this.dbgArm[i];
      dg[0] = tx; dg[1] = ty; dg[2] = tz; dg[3] = _v1.distanceTo(_v2) / A; dg[4] = _res.flex; dg[5] = aimW; dg[6] = _res.dir1.x; dg[7] = _res.dir1.y; dg[8] = _res.dir1.z;
      applyLimbPole(_res, -1, _qa, _qb);
      const ao = k === 'L' ? 0 : 1;
      this.lim(_qa, JI.upperArm + ao);
      this.lim(_qb, JI.forearm + ao);
      J.upperArm[k].quaternion.copy(_qa);
      J.forearm[k].quaternion.copy(_qb);
      eul(J.hand[k].quaternion, out[CHI.awp[i]], out[CHI.awr[i]] * side, 0);
      this.lim(J.hand[k].quaternion, JI.hand + ao);
    }
    this.updateHands();
  }

  /** last step's elbow-plane direction per arm (limitPoleTwist keeps the plane continuous) */
  private readonly armPerp = [new Vector3(0, -1, 0), new Vector3(0, -1, 0)];
  private readonly armPerpOk = [false, false];
  private readonly handS = [new Vector3(), new Vector3()];
  private readonly handSOk = [false, false];
  private readonly polarDir = [new Vector3(0, 0, 1), new Vector3(0, 0, 1)];
  private readonly polarOk = [false, false];
  private readonly heelS = [0, 0];
  private readonly footS = [new Vector3(), new Vector3()];
  private readonly footSOk = [false, false];
  /** diagnostics: how often an end-effector target had to be slewed */
  slewed = 0;
  private readonly legPerp = [new Vector3(0, 0, 1), new Vector3(0, 0, 1)];
  private readonly legPerpOk = [false, false];
  /** per-arm IK diagnostics (target in chest space, distance / arm length, elbow flex, aim weight, upper-arm direction): read by tools/jointprobe */
  readonly dbgArm = [new Float32Array(9), new Float32Array(9)];
  private readonly ankle = [new Vector3(), new Vector3()];
  private readonly footYaw = [0, 0];
  private readonly footPitch = [0, 0];
  private readonly footPoseW = [0, 0];

  private updateHands(): void {
    const out = this.out;
    for (let i = 0; i < 2; i++) {
      if (!this.armPresent[i]) continue;
      const code = Math.round(out[CHI.hand[i]]);
      if (code !== this.handApplied[i]) {
        this.handApplied[i] = code;
        this.handBlend[i] = 6;
      }
      if (this.handBlend[i] > 0) {
        const left = this.handBlend[i];
        poseHand(this.bot.joints.fingers[this.sideOf(i)], this.sideOf(i), HAND_NAMES[clamp(code, 0, HAND_NAMES.length - 1)], 1 / left);
        this.handBlend[i]--;
      }
    }
  }

  // ---- interpolation --------------------------------------------------------------------------------

  private record(): void {
    for (let i = 0; i < NJ; i++) {
      this.prevQ[i].copy(this.currQ[i]);
      this.currQ[i].copy(this.joints[i].quaternion);
    }
    this.prevPelvis.copy(this.currPelvis);
    this.currPelvis.copy(this.bot.joints.pelvis.position);
    this.prevRoot.x = this.currRoot.x;
    this.prevRoot.z = this.currRoot.z;
    this.prevRoot.yaw = this.currRoot.yaw;
    this.currRoot.x = this.root.x;
    this.currRoot.z = this.root.z;
    this.currRoot.yaw = this.root.yaw;
    this.prevRootY = this.currRootY;
    this.currRootY = this.rootY;
  }

  /** make prev == curr (teleports, scene cuts) */
  snap(): void {
    this.record();
    this.record();
  }

  /** write the interpolated state into the scene graph for a render frame */
  applyRender(alpha: number): void {
    const bot = this.bot;
    const J = bot.joints;
    for (let i = 0; i < NJ; i++) {
      if (this.jointSkip[i]) continue;
      this.joints[i].quaternion.slerpQuaternions(this.prevQ[i], this.currQ[i], alpha);
    }
    J.pelvis.position.lerpVectors(this.prevPelvis, this.currPelvis, alpha);
    if (!this.manualRoot) {
      const a = this.prevRoot;
      const b = this.currRoot;
      bot.root.position.set(a.x + (b.x - a.x) * alpha, this.prevRootY + (this.currRootY - this.prevRootY) * alpha, a.z + (b.z - a.z) * alpha);
      bot.root.rotation.y = a.yaw + angleDiff(a.yaw, b.yaw) * alpha;
    }
    bot.root.updateMatrixWorld(true);
  }

  /** floats per captured frame (instant replays): 17 joint quaternions, the pelvis position, the root x / z / yaw / height */
  static readonly FRAME = NJ * 4 + 3 + 4;

  /** write the current sim-step pose into buf at `off` (FRAME floats) */
  capture(buf: Float32Array, off: number): void {
    for (let i = 0; i < NJ; i++) {
      const q = this.currQ[i];
      const o = off + i * 4;
      buf[o] = q.x;
      buf[o + 1] = q.y;
      buf[o + 2] = q.z;
      buf[o + 3] = q.w;
    }
    const o = off + NJ * 4;
    buf[o] = this.currPelvis.x;
    buf[o + 1] = this.currPelvis.y;
    buf[o + 2] = this.currPelvis.z;
    buf[o + 3] = this.currRoot.x;
    buf[o + 4] = this.currRoot.z;
    buf[o + 5] = this.currRoot.yaw;
    buf[o + 6] = this.currRootY;
  }

  /**
   * Pose the bot from two captured frames (interpolated by t). Joints of detached parts keep their own state unless their bit is in
   * `forceMask` (the part that is still on the body in this frame of the replay).
   */
  poseFrames(a: Float32Array, offA: number, b: Float32Array, offB: number, t: number, forceMask: number): void {
    const bot = this.bot;
    for (let i = 0; i < NJ; i++) {
      if (this.jointSkip[i] && !((forceMask >> i) & 1)) continue;
      _ra.fromArray(a, offA + i * 4);
      _rb.fromArray(b, offB + i * 4);
      this.joints[i].quaternion.slerpQuaternions(_ra, _rb, t);
    }
    const oa = offA + NJ * 4;
    const ob = offB + NJ * 4;
    bot.joints.pelvis.position.set(a[oa] + (b[ob] - a[oa]) * t, a[oa + 1] + (b[ob + 1] - a[oa + 1]) * t, a[oa + 2] + (b[ob + 2] - a[oa + 2]) * t);
    bot.root.position.set(a[oa + 3] + (b[ob + 3] - a[oa + 3]) * t, a[oa + 6] + (b[ob + 6] - a[oa + 6]) * t, a[oa + 4] + (b[ob + 4] - a[oa + 4]) * t);
    bot.root.rotation.y = a[oa + 5] + angleDiff(a[oa + 5], b[ob + 5]) * t;
    bot.root.updateMatrixWorld(true);
  }

  /** bit mask of the joints a part owns (arms: upper arm, forearm, hand; legs: thigh, shin, foot; head) */
  static jointMask(slot: string, side: string): number {
    const L = side === 'L';
    if (slot === 'head') return 1 << 4;
    if (slot === 'arms') return L ? (1 << 5) | (1 << 7) | (1 << 9) : (1 << 6) | (1 << 8) | (1 << 10);
    if (slot === 'fists') return L ? 1 << 9 : 1 << 10;
    if (slot === 'legs') return L ? (1 << 11) | (1 << 13) | (1 << 15) : (1 << 12) | (1 << 14) | (1 << 16);
    return 0;
  }

  /** put the sim-step (not interpolated) state back into the scene graph (hit tests, aiming) */
  applySim(): void {
    const J = this.bot.joints;
    for (let i = 0; i < NJ; i++) {
      if (this.jointSkip[i]) continue;
      this.joints[i].quaternion.copy(this.currQ[i]);
    }
    J.pelvis.position.copy(this.currPelvis);
    if (!this.manualRoot) {
      this.bot.root.position.set(this.currRoot.x, this.currRootY, this.currRoot.z);
      this.bot.root.rotation.y = this.currRoot.yaw;
    }
    this.bot.root.updateMatrixWorld(true);
  }
}

void _v4;
