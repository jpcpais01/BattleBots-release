/**
 * Move library part 4: the mirrored punches. A bot that has lost (or killed) one arm fights with the other one: every punch and fist special
 * exists in a version thrown by the OTHER arm (`<id>~`), with the arm channels swapped and the body twist rescaled (a rear-hand jab turns the
 * hips less than a lead hook; a lead-hand hook turns them more than a rear hook). Without them the missing arm's punch used to turn into a
 * shoulder bump that could not reach anything: the arm "did not stretch".
 */
import { MOVES, registerMove } from './moveLib';
import type { MoveDef, SegDef } from './moves';
import { ch, GUARD, type SparsePose } from './pose';

const SWAP = /^(ax|ay|az|aex|aey|awp|awr|aim|hand|aw|hl|fv)([01])$/;
const TWIST = ['pYaw', 'sYaw', 'cYaw', 'sRoll', 'pRoll'];

function mirrorPose(p: SparsePose, k: number): SparsePose {
  const o: SparsePose = {};
  for (const key of Object.keys(p)) {
    const m = SWAP.exec(key);
    if (m) o[`${m[1]}${m[2] === '0' ? 1 : 0}`] = p[key];
    else if (TWIST.includes(key)) {
      const g = GUARD[ch(key)];
      // roll flips with the side, yaw only scales
      o[key] = key === 'sRoll' || key === 'pRoll' ? g + (p[key] - g) * -k : g + (p[key] - g) * k;
    } else o[key] = p[key];
  }
  return o;
}

const SRC_SWAP: Record<string, string> = { fist0: 'fist1', fist1: 'fist0' };

export function mirrorMove(d: MoveDef): MoveDef {
  const arm = d.arm ?? 0;
  const k = arm === 0 ? 1.4 : 0.72;
  const segs: SegDef[] = d.segs.map((s) => ({ ...s, pose: mirrorPose(s.pose, k) }));
  const out: MoveDef = { ...d, id: `${d.id}~`, arm: (1 - arm) as 0 | 1, segs, start: d.start ? mirrorPose(d.start, k) : undefined };
  if (d.hit) out.hit = { ...d.hit, src: (SRC_SWAP[d.hit.src] ?? d.hit.src) as MoveDef['hit'] extends infer H ? (H extends { src: infer S } ? S : never) : never };
  return out;
}

for (const id of ['jab', 'cross', 'hook', 'uppercut', 'haymaker', 'piston', 'jet', 'buzzsaw', 'tesla']) {
  const cm = MOVES[id];
  if (cm) registerMove(mirrorMove(cm.def));
}
