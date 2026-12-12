import { Euler, Quaternion, Vector3 } from 'three';
import type { Bot } from '../bots/assemble';
import { poseHand } from '../bots/rig';
import { applyLimbRotations, makeTwoBoneResult, solveTwoBone } from '../anim/ik';

/**
 * Garage "showroom" pose: a relaxed, open champion stance (feet apart, arms away from the torso, fists low and forward) so every
 * part, the chest front, the forearms and fists are visible from the turntable camera. Allocation-free per frame.
 */
const _v1 = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _pole = new Vector3(), _fwd = new Vector3(0, 0, 1);
const _qa = new Quaternion(), _qb = new Quaternion(), _qc = new Quaternion(), _qd = new Quaternion();
const _e = new Euler();
const _res = makeTwoBoneResult();
const _up = new Vector3(0, 1, 0);

export function applyShowroomPose(bot: Bot, t: number): void {
  const J = bot.joints, r = bot.rig;
  const breath = Math.sin(t * 1.7), breath2 = Math.sin(t * 1.7 - 0.6);
  const footX = r.hipX + 0.1 + r.legLen * 0.045;
  const ext = 0.955;
  const L = (r.thigh + r.shin) * ext;
  const dx = footX - r.hipX;
  const py = r.footH + Math.sqrt(Math.max(0.04, L * L - dx * dx - 0.002)) + r.hipDrop + breath * 0.004;
  J.pelvis.position.set(0, py, 0);
  J.pelvis.quaternion.setFromAxisAngle(_v1.set(0, 1, 0), 0.04);
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 'L' : 'R';
    const sgn = i === 0 ? 1 : -1;
    _v1.set(sgn * footX, r.footH - py, sgn > 0 ? 0.05 : -0.03).applyAxisAngle(_up, -0.04);
    _v2.set(sgn * r.hipX, -r.hipDrop, 0);
    _pole.set(sgn * 0.08, 0, 1);
    solveTwoBone(_v2, _v1, r.thigh, r.shin, _pole, _res);
    applyLimbRotations(_res, _fwd, _qa, _qb);
    J.thigh[side].quaternion.copy(_qa);
    J.shin[side].quaternion.copy(_qb);
    _qc.setFromAxisAngle(_v3.set(0, 1, 0), -sgn * 0.16 - 0.04);
    _qd.copy(_qa).multiply(_qb).invert();
    J.foot[side].quaternion.copy(_qd).multiply(_qc);
  }
  J.spine.quaternion.setFromEuler(_e.set(0.03 + breath2 * 0.006, -0.04, 0));
  J.chest.quaternion.setFromEuler(_e.set(0.02 + breath * 0.01, 0.0, 0));
  J.neck.quaternion.setFromEuler(_e.set(0.04, 0.12, 0));
  J.head.quaternion.setFromEuler(_e.set(-0.04, 0.0, 0));
  const La = r.upper + r.fore;
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 'L' : 'R';
    const sgn = i === 0 ? 1 : -1;
    const sx = sgn * r.shoulderX;
    _v1.set(sx + sgn * 0.2 * La, r.shoulderY - 0.62 * La, 0.46 * La + (sgn > 0 ? 0.04 : 0));
    _v2.set(sx, r.shoulderY, 0);
    _pole.set(sgn * 0.45, -1, -0.25);
    solveTwoBone(_v2, _v1, r.upper, r.fore, _pole, _res);
    applyLimbRotations(_res, _fwd, _qa, _qb);
    J.upperArm[side].quaternion.copy(_qa);
    J.forearm[side].quaternion.copy(_qb);
    J.hand[side].quaternion.setFromEuler(_e.set(0.5, 0, sgn * 0.1));
    J.clav[side].quaternion.setFromEuler(_e.set(0, 0, 0));
  }
  // hand poses requested through Bot.setHandPose (the stance would normally apply them)
  const st = bot.stance;
  const key = st.handsL + '|' + st.handsR;
  if ((bot as unknown as { _showHand?: string })._showHand !== key) {
    (bot as unknown as { _showHand?: string })._showHand = key;
    poseHand(J.fingers.L, 'L', st.handsL);
    poseHand(J.fingers.R, 'R', st.handsR);
  }
}
