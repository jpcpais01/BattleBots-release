import { Euler, Quaternion, Vector3 } from 'three';
import type { Bot } from '../bots/assemble';
import { poseHand, type HandPoseName } from '../bots/rig';
import { applyLimbRotations, makeTwoBoneResult, solveTwoBone } from './ik';

/**
 * Neutral fight stance + idle life (breathing, weight shift, servo micro-motion).
 * Legs are solved with two-bone IK against feet planted in world (root) space, so idle sway of the
 * pelvis never slides the feet. Arms are solved to a boxing guard. Allocation-free per frame.
 *
 * This is the M1 baseline pose; M2's pose blender layers on top of / replaces it.
 */
const _v1 = new Vector3();
const _v2 = new Vector3();
const _v3 = new Vector3();
const _pole = new Vector3();
const _fwd = new Vector3(0, 0, 1);
const _qa = new Quaternion();
const _qb = new Quaternion();
const _qc = new Quaternion();
const _qd = new Quaternion();
const _e = new Euler();
const _res = makeTwoBoneResult();

export interface StanceParams {
  /** lead foot side: 'L' = orthodox (left foot forward) */
  lead: 'L' | 'R';
  /** feet half width (m), fore/aft offsets */
  footX: number;
  footZLead: number;
  footZRear: number;
  /** leg extension fraction at neutral (<1 = knees bent) */
  extension: number;
  pelvisYaw: number;
  chestYaw: number;
  lean: number;
}

export class Stance {
  params: StanceParams;
  time = 0;
  phase: number;
  /** 0 = frozen pose, 1 = full idle motion */
  idleAmount = 1;
  /** fist/open etc. applied to both hands */
  handsL: HandPoseName = 'fist';
  handsR: HandPoseName = 'fist';
  private appliedL = '';
  private appliedR = '';

  /** both hands at once */
  set hands(p: HandPoseName) {
    this.handsL = p;
    this.handsR = p;
  }
  get hands(): HandPoseName {
    return this.handsL;
  }

  constructor(private bot: Bot, phase = 0) {
    const r = bot.rig;
    this.phase = phase;
    this.params = {
      lead: 'L',
      footX: r.hipX + 0.1 + r.legLen * 0.03,
      footZLead: 0.1 + r.legLen * 0.12,
      footZRear: -(0.08 + r.legLen * 0.1),
      extension: 0.9,
      pelvisYaw: -0.22,
      chestYaw: -0.4,
      lean: 0.1,
    };
  }

  /** Height of the pelvis joint that puts both soles on y = 0 with the configured knee bend. */
  pelvisHeight(): number {
    const r = this.bot.rig;
    const p = this.params;
    const L = (r.thigh + r.shin) * p.extension;
    const dx = p.footX - r.hipX;
    const dz = (Math.abs(p.footZLead) + Math.abs(p.footZRear)) * 0.5;
    const vertical = Math.sqrt(Math.max(0.04, L * L - dx * dx - dz * dz));
    return r.footH + vertical + r.hipDrop;
  }

  update(dt: number): void {
    this.time += dt;
    this.apply(this.time + this.phase);
  }

  apply(t: number): void {
    const bot = this.bot;
    const J = bot.joints;
    const r = bot.rig;
    const p = this.params;
    const k = this.idleAmount;
    const breath = Math.sin(t * 2.1);
    const breath2 = Math.sin(t * 2.1 - 0.7);
    const sway = Math.sin(t * 0.8) * 0.5 + Math.sin(t * 1.37 + 1.3) * 0.5;
    const servo = Math.sin(t * 9.0) * Math.sin(t * 3.3) * 0.5;

    // ----- pelvis
    const py = this.pelvisHeight() + breath * 0.006 * k - Math.abs(sway) * 0.006 * k;
    const px = sway * 0.012 * k;
    J.pelvis.position.set(px, py, 0);
    const pYaw = p.pelvisYaw + sway * 0.03 * k;
    J.pelvis.quaternion.setFromAxisAngle(_v1.set(0, 1, 0), pYaw);

    // ----- legs (IK to planted feet)
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 'L' : 'R';
      const sgn = i === 0 ? 1 : -1;
      const isLead = side === p.lead;
      const fz = isLead ? p.footZLead : p.footZRear;
      // ankle target in root space -> pelvis space (pelvis only translated + yawed)
      _v1.set(sgn * p.footX - px, r.footH - py, fz);
      _v1.applyAxisAngle(_v2.set(0, 1, 0), -pYaw);
      _v2.set(sgn * r.hipX, -r.hipDrop, 0);
      _pole.set(sgn * 0.12, 0.0, 1).applyAxisAngle(_v3.set(0, 1, 0), 0);
      solveTwoBone(_v2, _v1, r.thigh, r.shin, _pole, _res);
      applyLimbRotations(_res, _fwd, _qa, _qb);
      J.thigh[side].quaternion.copy(_qa);
      J.shin[side].quaternion.copy(_qb);
      // foot flat on the ground with a world yaw (lead toe slightly in, rear toe out)
      const footYaw = isLead ? -0.08 * sgn : -0.5 * sgn * 0 - 0.5;
      _qc.setFromAxisAngle(_v3.set(0, 1, 0), footYaw - pYaw);
      _qd.copy(_qa).multiply(_qb).invert();
      J.foot[side].quaternion.copy(_qd).multiply(_qc);
      // heel lift on the rear foot
      if (!isLead) J.foot[side].quaternion.multiply(_qa.setFromAxisAngle(_v3.set(1, 0, 0), -0.0));
    }

    // ----- spine / chest / head
    J.spine.quaternion.setFromEuler(_e.set(p.lean * 0.5 + breath2 * 0.008 * k, (p.chestYaw - p.pelvisYaw) * 0.5, 0));
    J.chest.quaternion.setFromEuler(_e.set(p.lean * 0.5 + breath * 0.012 * k, (p.chestYaw - p.pelvisYaw) * 0.5 - sway * 0.02 * k, sway * 0.015 * k));
    // head looks at the (imaginary) opponent: counter the chest yaw, tuck the chin
    J.neck.quaternion.setFromEuler(_e.set(-p.lean * 0.45 + 0.1 + breath2 * 0.006 * k, -(p.chestYaw) * 0.55 + servo * 0.025 * k, -sway * 0.01 * k));
    J.head.quaternion.setFromEuler(_e.set(-0.06, -(p.chestYaw) * 0.25 + servo * 0.01 * k, 0));

    // ----- arms: boxing guard (targets in chest space)
    J.chest.updateMatrix();
    const La = r.upper + r.fore;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 'L' : 'R';
      const sgn = i === 0 ? 1 : -1;
      const isLead = side === p.lead;
      const sx = sgn * r.shoulderX;
      const idle = breath * 0.008 * k;
      if (isLead) _v1.set(sx - sgn * 0.1 * La, r.shoulderY + 0.07 * La + idle, 0.42 * La);
      else _v1.set(sx - sgn * (r.shoulderX * 0.6 + 0.02), r.shoulderY + 0.1 * La + idle, 0.26 * La);
      _v2.set(sx, r.shoulderY, 0);
      _pole.set(sgn * 0.35, -1, -0.15);
      solveTwoBone(_v2, _v1, r.upper, r.fore, _pole, _res);
      applyLimbRotations(_res, _fwd, _qa, _qb);
      J.upperArm[side].quaternion.copy(_qa);
      J.forearm[side].quaternion.copy(_qb);
      // wrist: slight flex so knuckles lead
      J.hand[side].quaternion.setFromEuler(_e.set(isLead ? 0.05 : 0.12, 0, sgn * (isLead ? 0.1 : 0.2)));
      J.clav[side].quaternion.setFromEuler(_e.set(0, 0, -sgn * 0.0));
    }
    if (this.appliedL !== this.handsL) {
      poseHand(J.fingers.L, 'L', this.handsL);
      this.appliedL = this.handsL;
    }
    if (this.appliedR !== this.handsR) {
      poseHand(J.fingers.R, 'R', this.handsR);
      this.appliedR = this.handsR;
    }
  }
}
