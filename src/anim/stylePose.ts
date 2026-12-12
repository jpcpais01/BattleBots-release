/**
 * Stance profiles: how a fighter carries itself between actions, per fighting style (DESIGN 7.1b: styles must LOOK different, not only act
 * different). The animator layers these on top of the guard pose as idle life: knee bounce (and how far the heels come off the floor with it),
 * side-to-side weight shift, shoulder weave, head movement, plus fixed offsets (crouch depth, lean, hand height / width, chin tuck).
 * Heavier bots bounce slower and smaller and rock their weight more.
 */
export type StanceStyle = 'balanced' | 'aggressor' | 'counter' | 'outboxer' | 'brawler' | 'limb';

export interface StanceProfile {
  /** knee bounce amplitude (leg lengths of pelvis drop) and angular rate (rad/s) */
  bounce: number;
  bounceW: number;
  /** heel raise (rad) at the top of the bounce: 0 = flat footed, 0.3 = dancing on the toes */
  heel: number;
  /** side-to-side weight shift (leg lengths of pelvis x) and angular rate */
  sway: number;
  swayW: number;
  /** shoulder weave (rad of spine roll) and rate; head movement (rad of neck roll / yaw) */
  weave: number;
  weaveW: number;
  head: number;
  /** fixed offsets: crouch (pelvis drop), lean (spine pitch), hand height / width (arm lengths), chin tuck (neck pitch) */
  crouch: number;
  lean: number;
  hands: number;
  wide: number;
  chin: number;
}

export const STANCES: Record<StanceStyle, StanceProfile> = {
  balanced: { bounce: 0.014, bounceW: 7.0, heel: 0.12, sway: 0.02, swayW: 0.9, weave: 0.03, weaveW: 1.0, head: 0.03, crouch: 0, lean: 0, hands: 0, wide: 0, chin: 0 },
  aggressor: { bounce: 0.012, bounceW: 6.2, heel: 0.07, sway: 0.026, swayW: 1.5, weave: 0.06, weaveW: 1.7, head: 0.035, crouch: 0.03, lean: 0.07, hands: 0.06, wide: -0.04, chin: 0.06 },
  counter: { bounce: 0.012, bounceW: 5.0, heel: 0.06, sway: 0.034, swayW: 0.75, weave: 0.1, weaveW: 1.05, head: 0.07, crouch: 0.012, lean: -0.035, hands: -0.07, wide: 0.05, chin: 0 },
  outboxer: { bounce: 0.026, bounceW: 10.0, heel: 0.34, sway: 0.032, swayW: 1.5, weave: 0.04, weaveW: 1.5, head: 0.025, crouch: -0.012, lean: -0.02, hands: -0.03, wide: 0.03, chin: 0 },
  brawler: { bounce: 0.01, bounceW: 4.2, heel: 0.03, sway: 0.045, swayW: 0.62, weave: 0.05, weaveW: 0.62, head: 0.015, crouch: 0.065, lean: 0.075, hands: 0.1, wide: -0.08, chin: 0.1 },
  limb: { bounce: 0.014, bounceW: 6.0, heel: 0.14, sway: 0.022, swayW: 1.0, weave: 0.04, weaveW: 1.1, head: 0.04, crouch: 0.045, lean: 0.02, hands: -0.02, wide: 0.035, chin: 0.03 },
};
