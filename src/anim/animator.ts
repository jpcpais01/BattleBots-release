import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { Bot } from '../bots/assemble';
import { poseHand, type HandPoseName, type SideKey } from '../bots/rig';
import { angleDiff, clamp, damp, E, ease, noise1, hyp2 } from './curves';
import { applyLimbPole, limitPoleTwist, makeTwoBoneResult, solveTwoBone } from './ik';
import { Locomotion, type RootState } from './locomotion';
import type { MoveRunner } from './moves';
import { blendPose, CH, CH_REGION, CHI, GUARD, HAND_CH, makePose, NCH, REGION, type Pose } from './pose';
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
const _qinvChest = new Matrix4();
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
/** lowest world height of a wrist (the fist shell rests on the floor) */
const HAND_FLOOR = 0.11;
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
const TWO_PI = Math.PI * 2;
const WRAP_CH = [CH.pYaw, CH.pPitch, CH.pRoll];
const FOOT_SLEW = 8.5;

/**
 * Per-fighter animation: composes the pose channels (guard + idle + current move, crossfaded), runs the
 * hit-reaction springs and locomotion, then solves the body: pelvis height from planted feet, two-bone IK
 * for legs (planted/stepping or kicking) and arms (pose targets blended with the attack-aim target), spine
 * / chest twist with head look-at. Results are stored for render interpolation between sim steps.
 */
/** slerp `q` back toward `p` so it is at most MAX_JOINT_STEP away */
function capStep(q: Quaternion, p: Quaternion): void {
  const d = Math.min(1, Math.abs(p.x * q.x + p.y * q.y + p.z * q.z + p.w * q.w));
  const ang = 2 * Math.acos(d);
  if (ang > MAX_JOINT_STEP) q.copy(_ql.copy(p).slerp(q, MAX_JOINT_STEP / ang));
}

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
  // inertialization: a transition does not cross-fade two poses (which stops the old motion dead and starts the new one from rest); the
  // difference between where the body is and where the new target is becomes an offset that decays as a critically damped spring that
  // starts with the body's current velocity, so every channel keeps moving smoothly through the cut
  private readonly off = new Float32Array(NCH);
  private readonly offV = new Float32Array(NCH);
  private readonly prevOut = new Float32Array(NCH);
  private readonly outVel = new Float32Array(NCH);
  private inertOn = false;
  private inertT = 0;
  private inertW = 20;
  private pendingInert = 0;
  private prevOutOk = false;
  // idle oscillators: phase accumulators with slowly modulated rates (a bounce that never repeats exactly)
  private phB = 0;
  private phS = 0;
  private phW = 0;
  private phH = 0;
  private readonly idleSnap = new Float32Array(NCH);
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
  /** fist rebound after contact (arm lengths): a held strike aim is drawn back toward the shoulder by this much, so the fist bounces off
   * the surface it hit instead of staying sunk in it. Set by the world on contact, eased in over 2-3 frames, cleared with the hold */
  readonly reboundT: [number, number] = [0, 0];
  private readonly rebound: [number, number] = [0, 0];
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
  /** legs at 0 HP (still attached): the bot limps, the hips drop hard each time the weight lands on one */
  readonly deadLeg: [boolean, boolean] = [false, false];
  private limpW = [0, 0];
  /** how this fighter carries itself between actions (set from the fighting style) */
  stance: StanceProfile = STANCES.balanced;
  /** 0..1 bot mass (bounce rate, footfall weight) */
  private massK = 0.5;
  /** 0..1 idle life (breathing, bounce) */
  idle = 1;
  /** boxer bounce amount, raised while the fighter is mobile */
  bounce = 1;
  /** 0..1 fatigue (low energy) and 0..1 accumulated damage: breathing, hand height and posture follow */
  tired = 0;
  hurtK = 0;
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
    // the upper body walks too: the shoulders counter-turn against the landing foot, the guard pumps with the step (the lead hand
    // pushes out a little as the rear one draws in), the head nods with the weight
    const sg = foot === 0 ? 1 : -1;
    const lk = Math.min(1.4, heavy) * (0.7 + 0.3 * this.idle);
    if (this.deadLeg[foot]) {
      // a dead leg buckles under the weight: the hips sag toward it and the torso lurches over it
      this.react.kick(RS.drop, 2.6);
      this.react.kick(RS.pvX, 0.5 * sg * this.m);
      this.react.kick(RS.chR, -1.8 * sg * this.m);
      this.react.kick(RS.hdR, 1.2 * sg * this.m);
    }
    this.react.kick(RS.chY, -0.9 * sg * this.m * lk);
    this.react.kick(RS.a0Y, -0.55 * lk);
    this.react.kick(RS.a1Y, -0.55 * lk);
    this.react.kick(sg > 0 ? RS.a0Z : RS.a1Z, 0.45 * lk);
    this.react.kick(RS.hdP, 0.7 * lk);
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
    this.inertOn = false;
    this.prevOutOk = false;
    this.pendingInert = 0;
    this.outVel.fill(0);
    this.pelvisY = 0;
    this.solve(0, true);
    this.snap();
  }

  /** begin a crossfade from the current output to whatever the pose composes next */
  interrupt(dur = 0.09): void {
    this.pendingInert = Math.max(this.pendingInert, dur);
  }

  /** advance one fixed sim step */
  update(dt: number): void {
    this.time += dt;
    this.composePose(dt);
    this.react.update(dt);
    this.solve(dt, false);
    this.record();
  }

  /** legacy cross-fade (free-body moves): from the current output to `tgt`, the pelvis angles taking the short way round */
  private beginCross(dur: number, tgt: Pose): void {
    this.from.set(this.out);
    for (const c of WRAP_CH) this.from[c] -= TWO_PI * Math.round((this.from[c] - tgt[c]) / TWO_PI);
    this.blendT = 0;
    this.blendDur = dur;
    this.inertOn = false;
  }

  // ---- pose composition -----------------------------------------------------------------------------

  /** countdown to the next idle stance shift */
  private shiftT = 1;

  private composePose(dt: number): void {
    const tgt = this.tgt;
    const t = this.time + this.phase;
    tgt.set(GUARD);
    const k = this.idle;
    // idle life, per style (see stylePose.ts): knee bounce with heel lift, breathing, weight shift, shoulder weave, hand and head movement.
    // The oscillators are phase accumulators whose rate drifts (a bounce that never repeats exactly), layered with slow smooth noise so the
    // two hands, the shoulders, the hips and the head never move in lock-step; fatigue and damage change the posture and the breathing.
    const P = this.stance;
    const mk = this.massK;
    const tired = this.tired;
    const hurtK = this.hurtK;
    const bW = P.bounceW * (1.18 - 0.36 * mk) * (1 - 0.18 * tired);
    this.phB += dt * bW * (1 + 0.14 * noise1(t * 0.41, 1.3));
    this.phS += dt * P.swayW * (1 + 0.25 * noise1(t * 0.33, 2.1));
    this.phW += dt * P.weaveW * (1 + 0.22 * noise1(t * 0.29, 3.7));
    this.phH += dt * (2.1 + 1.6 * tired + 0.8 * hurtK) * (1 + 0.08 * noise1(t * 0.5, 4.4));
    const bp = Math.sin(this.phB);
    const bounce = this.bounce * k;
    const br = Math.sin(this.phH);
    const n1 = noise1(t * 0.55, 5.1), n2 = noise1(t * 0.47, 6.6), n3 = noise1(t * 0.83, 7.9), n4 = noise1(t * 0.71, 9.2), n5 = noise1(t * 0.36, 11.3), n6 = noise1(t * 1.1, 12.7);
    const swayAmp = P.sway * (0.8 + 0.5 * mk) * (0.75 + 0.45 * n5);
    tgt[CH.pDrop] += P.crouch + 0.045 * hurtK + 0.02 * tired + (P.bounce * (1.15 - 0.4 * mk) * bp) * bounce + (0.006 + 0.004 * tired) * br * k;
    tgt[CH.sPitch] += P.lean + 0.06 * hurtK + 0.02 * tired + (0.014 + 0.006 * tired) * Math.sin(this.phH - 0.7) * k + 0.012 * bp * bounce;
    tgt[CH.cPitch] += (0.014 + 0.012 * tired) * br * k;
    tgt[CH.pX] += swayAmp * Math.sin(this.phS) * k + 0.012 * n1 * k;
    tgt[CH.pYaw] += 0.05 * n2 * k;
    tgt[CH.sYaw] += 0.035 * n3 * k;
    tgt[CH.sRoll] += P.weave * Math.sin(this.phW + 0.5) * k + 0.012 * Math.sin(t * 0.9 + 0.5) * k + 0.025 * n4 * k;
    tgt[CH.pRoll] += 0.35 * P.weave * Math.sin(this.phW + 0.5 - 0.6) * k + 0.012 * n1 * k;
    tgt[CH.nPitch] += P.chin + 0.03 * hurtK + 0.03 * n6 * k;
    tgt[CH.nRoll] += (0.015 * Math.sin(t * 1.3) + P.head * Math.sin(this.phW * 1.37 + 1.1)) * k + 0.03 * n3 * k;
    tgt[CH.nYaw] += P.head * 0.6 * Math.sin(this.phW * 0.83 + 2.3) * k + 0.05 * n2 * k;
    // the two hands drift independently (guard height, reach, width), and a tired / hurt bot lets them sag
    tgt[CH.ay0] += P.hands - 0.06 * tired - 0.05 * hurtK + (0.025 * Math.sin(t * 3.6) + 0.05 * n2 + 0.01 * br) * k;
    tgt[CH.az0] += (0.035 * Math.sin(t * 2.8 + 1.2) + 0.05 * n4) * k;
    tgt[CH.ay1] += P.hands - 0.07 * tired - 0.05 * hurtK + (0.02 * Math.sin(t * 3.1 + 2.0) + 0.045 * n6 + 0.01 * br) * k;
    tgt[CH.az1] += (0.025 * Math.sin(t * 2.3 + 0.4) + 0.04 * n1) * k;
    tgt[CH.ax0] += P.wide + 0.02 * n5 * k;
    tgt[CH.ax1] += P.wide + 0.02 * n3 * k;
    // rhythm: the weight rocks forward and back on a slow drift (in-and-out like a fighter measuring range), and every second or two a
    // small "stance shift" (a shoulder feint, a hand pump, a head dip) fires through the reaction springs, so a waiting bot is never a statue
    tgt[CH.pZ] += 0.03 * Math.sin(this.phS * 0.63 + 1.7) * k * (1 - 0.4 * tired);
    if (k > 0.5 && dt > 0 && (!this.runner.cm || this.runner.done)) {
      this.shiftT -= dt;
      if (this.shiftT <= 0) {
        const h = Math.sin(t * 12.9898 + this.phase * 78.233) * 43758.5453;
        const r = h - Math.floor(h);
        this.shiftT = 0.6 + 0.9 * r;
        const sg = r < 0.5 ? -1 : 1;
        const rs = this.react;
        // shoulder feint with a lead-hand pump, a head dip, a rear-hand pump with a torso turn, a hip shift
        if (r < 0.3) { rs.kick(RS.chY, sg * 1.8); rs.kick(RS.a0Z, 1.5); rs.kick(RS.chP, 0.8); }
        else if (r < 0.55) { rs.kick(RS.hdP, 2.0); rs.kick(RS.drop, 0.8); rs.kick(RS.chP, 0.6); }
        else if (r < 0.8) { rs.kick(RS.spY, sg * 1.4); rs.kick(RS.a1Y, 1.0); rs.kick(RS.a1Z, 0.9); }
        else { rs.kick(RS.chR, sg * 1.2); rs.kick(RS.pvX, sg * 0.4); }
      }
    }
    // heels: lifted at the top of the bounce (toes stay planted)
    const hl = P.heel * (0.55 - 0.45 * bp) * bounce;
    tgt[CH.hl0] += hl;
    tgt[CH.hl1] += hl * 0.9;
    const run = this.runner;
    const serial = run.serial;
    const hasMove = !!run.cm && !run.done;
    // the idle life of every channel the move takes over is kept at a fraction (nobody freezes mid-strike); the move's body motion is scaled per play
    const idleSnap = this.idleSnap;
    const cmv = run.cm && (hasMove || (run.done && run.cm.def.holdAfter === undefined)) ? run.cm : null;
    if (cmv) idleSnap.set(tgt);
    if (hasMove) run.sample(tgt);
    else if (run.cm && run.done && run.cm.def.holdAfter === undefined) run.sample(tgt);
    if (cmv) {
      const tc = cmv.trackCh;
      const amp = run.amp;
      const lifeK = cmv.def.kind === 'strike' || cmv.def.kind === 'special' ? 0.55 : 0.4;
      for (let i = 0; i < tc.length; i++) {
        const c = tc[i];
        const rg = CH_REGION[c];
        if (c === CH.free || c === CH.look || (rg & REGION.LEGS) || (rg & REGION.ARMS)) {
          if (rg & REGION.ARMS) tgt[c] += (idleSnap[c] - GUARD[c]) * lifeK * 0.6;
          continue;
        }
        tgt[c] = GUARD[c] + (tgt[c] - GUARD[c]) * amp + (idleSnap[c] - GUARD[c]) * lifeK;
      }
    }
    let startedInert = 0;
    if (serial !== this.lastSerial) {
      this.lastSerial = serial;
      if (run.cm) {
        const fb = run.cm.def.freeBody === true;
        const dur = this.transitionTime(this.out, tgt, run.cm.def.blendIn ?? 0.065, fb);
        if (fb || this.out[CH.free] > 0.02 || tgt[CH.free] > 0.02) {
          this.beginCross(dur, tgt);
        } else startedInert = dur;
      }
    } else if (!hasMove && this.hadMove) {
      const dur = this.transitionTime(this.out, tgt, 0.1, false);
      if (this.out[CH.free] > 0.02 || tgt[CH.free] > 0.02) {
        this.beginCross(dur, tgt);
      } else startedInert = dur;
    }
    if (this.pendingInert > 0) {
      if (!startedInert && this.out[CH.free] < 0.02 && tgt[CH.free] < 0.02) startedInert = Math.max(this.pendingInert, this.transitionTime(this.out, tgt, 0.06, false));
      else if (!startedInert) {
        this.beginCross(this.pendingInert, tgt);
      }
      this.pendingInert = 0;
    }
    this.hadMove = hasMove;
    if (startedInert > 0 && this.prevOutOk) {
      // heavy machines take longer to settle into the next action, light ones snap into it
      const w = (4.2 / startedInert) * (1.12 - 0.34 * this.massK);
      this.inertW = w;
      this.inertT = 0;
      this.inertOn = true;
      for (let i = 0; i < NCH; i++) {
        this.off[i] = this.out[i] - tgt[i];
        this.offV[i] = this.outVel[i];
      }
      for (const hi of HAND_CH) this.off[hi] = 0;
      // a throw spins the pelvis through more than half a turn: the offset takes the short way round
      for (const c of WRAP_CH) this.off[c] -= TWO_PI * Math.round(this.off[c] / TWO_PI);
      this.blendT = this.blendDur; // legacy crossfade off
    }
    if (this.blendT < this.blendDur) {
      this.blendT = Math.min(this.blendDur, this.blendT + dt);
      const w = ease(E.io2, this.blendT / this.blendDur);
      blendPose(this.out, this.from, tgt, w);
    } else if (this.inertOn) {
      this.inertT += dt;
      const w = this.inertW;
      const e = Math.exp(-w * this.inertT);
      const tau = this.inertT;
      let big = 0;
      for (let i = 0; i < NCH; i++) {
        const x0 = this.off[i];
        const o = (x0 + (this.offV[i] + w * x0) * tau) * e;
        this.out[i] = tgt[i] + o;
        const a = o < 0 ? -o : o;
        if (a > big) big = a;
      }
      for (const hi of HAND_CH) this.out[hi] = tgt[hi];
      if (this.inertT > 0.6 || (this.inertT > 0.12 && big < 0.0015)) this.inertOn = false;
    } else this.out.set(tgt);
    // channel velocities (per second) for the next transition: a short low-pass so one stray frame cannot throw the body
    if (this.prevOutOk && dt > 0) {
      const iv = 1 / dt;
      for (let i = 0; i < NCH; i++) {
        let v = (this.out[i] - this.prevOut[i]) * iv;
        if (v > 12) v = 12;
        else if (v < -12) v = -12;
        this.outVel[i] += (v - this.outVel[i]) * 0.6;
      }
    }
    this.prevOut.set(this.out);
    this.prevOutOk = true;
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
    this.solveArms(dt, instant);
    this.updateHands();
  }

  /**
   * The arms: pose targets blended with the aim / hold targets, servo speed limits, two-bone IK. `direct` (a grapple contact pass) skips the
   * speed limits so a hand pinned to a moving point of the partner's body lands exactly on it. Callable twice per step (World re-solves the
   * held arms after both bodies have been posed).
   */
  private solveArms(dt: number, instant: boolean, direct = false): void {
    const bot = this.bot;
    const J = bot.joints;
    const r = bot.rig;
    const out = this.out;
    const A = this.A;
    const sp = this.react.x;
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
      // a grapple hold lets the hand in and out slowly (about 120 ms): the anchor can be far from where the pose's own hand is
      if (this.holdHand[i]) this.aimSlow[i] = true;
      else if (this.aimK[i] < 0.01) this.aimSlow[i] = false;
      this.aimK[i] = instant ? (this.aimValid[i] ? 1 : 0) : damp(this.aimK[i], this.aimValid[i] ? 1 : 0, this.aimSlow[i] ? 8 : 24, dt);
      if (!this.aimHold[i]) this.aimHeld[i] = false;
      // the rebound lives as long as the strike's aim does (it fades out with it through the recovery)
      if (!this.aimValid[i] && this.aimK[i] < 0.02) this.reboundT[i] = 0;
      this.rebound[i] = instant ? this.reboundT[i] : damp(this.rebound[i], this.reboundT[i], 45, dt);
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
        let d = _v3.length();
        if (this.rebound[i] > 0.001 && d > 1e-4) {
          const nd = Math.max(0.35 * A, d - this.rebound[i] * A);
          _v3.multiplyScalar(nd / d);
          d = nd;
        }
        // the aim may ask a little past the reach: the IK's soft saturation turns that into a fist still easing out, not a frozen arm
        // never further than the pose's own extension (+ a little): in the recovery the pose pulls the fist back at once even while the
        // aim weight is still fading, instead of the arm hanging locked out toward a target that is out of range
        const pdx = tx - _v2.x, pdy = ty - _v2.y, pdz = tz - _v2.z;
        const reach = Math.min(A * 1.12, Math.sqrt(pdx * pdx + pdy * pdy + pdz * pdz) + 0.08 * A);
        if (d > reach) _v3.multiplyScalar(reach / d);
        _v1.addVectors(_v2, _v3);
        // a held hand (grapple) is pinned all the way to its anchor; a strike keeps a little of the pose so the fist never locks onto a moving target
        const w = aimW * (direct && this.holdHand[i] ? 1 : 0.9);
        tx += (_v1.x - tx) * w;
        ty += (_v1.y - ty) * w;
        tz += (_v1.z - tz) * w;
      }
      // servo speed limit on the hand target (chest space): a target that jumps (an aim point released, a pose cut) becomes a quick sweep
      const hs = this.handS[i];
      if (!this.handSOk[i] || instant || direct) {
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
        if (!this.polarOk[i] || instant || direct) {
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
      // the floor is solid: a hand reaching down while lying (or thrown) rests on the mat instead of sinking through it
      _v4.copy(_v1).applyMatrix4(J.chest.matrixWorld);
      if (_v4.y < HAND_FLOOR) {
        _v4.y = HAND_FLOOR;
        J.chest.worldToLocal(_v4);
        _v1.copy(_v4);
      }
      _pole.set(side * out[CHI.aex[i]], out[CHI.aey[i]], -0.15);
      if (this.armPerpOk[i] && !instant) limitPoleTwist(_v2, _v1, _pole, this.armPerp[i], 0.42);
      this.armT[i].copy(_v1);
      this.armPole[i].copy(_pole);
      this.armTOk[i] = true;
      // nor does an elbow sink into the floor: while it is near the mat the elbow plane eases toward world up (with hysteresis, so it
      // never flips back and forth frame to frame)
      const eu = this.elbowUp[i];
      if (eu > 0.001) {
        _v4.set(0, 1, 0).transformDirection(_qinvChest.copy(J.chest.matrixWorld).invert());
        const pl = _pole.length();
        _pole.multiplyScalar(1 - eu).addScaledVector(_v4, pl * eu);
      }
      solveTwoBone(_v2, _v1, r.upper, r.fore, _pole, _res, 1);
      _v4.copy(_v2).addScaledVector(_res.dir1, r.upper).applyMatrix4(J.chest.matrixWorld);
      const ew = _v4.y < HAND_FLOOR + 0.04 ? 1 : _v4.y > HAND_FLOOR + 0.2 ? 0 : eu;
      this.elbowUp[i] = instant ? ew : damp(eu, ew, 6, dt);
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
  }

  /** final IK target and pole of each arm this step (chest space): the contact pass re-solves from here */
  readonly armT = [new Vector3(), new Vector3()];
  /** 0..1: how far each elbow plane is turned toward world up (an elbow that came near the floor) */
  private readonly elbowUp = [0, 0];
  readonly armPole = [new Vector3(), new Vector3()];
  readonly armTOk = [false, false];

  /**
   * Contact pass (World, after both bodies are posed): arm `i` is re-solved with its hand target moved by `off` (chest space), so a fist or
   * forearm that would sink into the other bot rests on its surface instead. The hand keeps its wrist pose. Callable repeatedly: it always
   * starts from the step's own target, `off` is the total correction.
   */
  contactArm(i: number, off: Vector3): void {
    if (!this.armPresent[i] || !this.armTOk[i]) return;
    const r = this.bot.rig;
    const J = this.bot.joints;
    const k = this.sideOf(i);
    _v2.set(this.signOf(i) * r.shoulderX, r.shoulderY, 0);
    _v1.copy(this.armT[i]).add(off);
    _v3.subVectors(_v1, _v2);
    const d = _v3.length();
    const reach = this.A * 0.982;
    if (d > reach) _v1.copy(_v2).addScaledVector(_v3, reach / d);
    _pole.copy(this.armPole[i]);
    limitPoleTwist(_v2, _v1, _pole, this.armPerp[i], 0.42);
    solveTwoBone(_v2, _v1, r.upper, r.fore, _pole, _res, 1);
    this.armPerp[i].copy(_res.perp);
    applyLimbPole(_res, -1, _qa, _qb);
    const ao = k === 'L' ? 0 : 1;
    // the correction never turns a joint faster than the servo budget (a hand shoved across the shoulder would whip the arm)
    capStep(_qa, this.prevQ[JI.upperArm + ao]);
    capStep(_qb, this.prevQ[JI.forearm + ao]);
    J.upperArm[k].quaternion.copy(_qa);
    J.forearm[k].quaternion.copy(_qb);
    this.currQ[JI.upperArm + ao].copy(_qa);
    this.currQ[JI.forearm + ao].copy(_qb);
    J.upperArm[k].updateMatrixWorld(true);
  }

  /** hands flagged here are re-solved by `resolveArms` */
  readonly holdHand: [boolean, boolean] = [false, false];
  private readonly aimSlow: [boolean, boolean] = [false, false];

  /** second arm pass of a step with the (now final) partner pose: the held hands are pinned exactly to their anchors */
  resolveArms(): void {
    if (!this.holdHand[0] && !this.holdHand[1]) return;
    this.solveArms(0, false, true);
    const J = this.bot.joints;
    for (let i = 0; i < 2; i++) {
      if (!this.armPresent[i]) continue;
      const k = this.sideOf(i);
      const ao = k === 'L' ? 0 : 1;
      // the re-solve is a second pass in the same step: it may not add a second full joint step on top of the first (a 2x snap)
      capStep(J.upperArm[k].quaternion, this.prevQ[JI.upperArm + ao]);
      capStep(J.forearm[k].quaternion, this.prevQ[JI.forearm + ao]);
      this.currQ[JI.upperArm + ao].copy(J.upperArm[k].quaternion);
      this.currQ[JI.forearm + ao].copy(J.forearm[k].quaternion);
      this.currQ[JI.hand + ao].copy(J.hand[k].quaternion);
    }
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
