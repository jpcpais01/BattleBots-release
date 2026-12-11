import type { Side, Slot } from '../bots/data/types';

export type PartKey = 'head' | 'chest' | 'core' | 'armL' | 'armR' | 'fistL' | 'fistR' | 'legL' | 'legR';
export const PART_KEYS: readonly PartKey[] = ['head', 'chest', 'core', 'armL', 'armR', 'fistL', 'fistR', 'legL', 'legR'];

export function partKeyOf(slot: Slot, side: Side): PartKey {
  switch (slot) {
    case 'head': return 'head';
    case 'chest': return 'chest';
    case 'core': return 'core';
    case 'arms': return side === 'L' ? 'armL' : 'armR';
    case 'fists': return side === 'L' ? 'fistL' : 'fistR';
    default: return side === 'L' ? 'legL' : 'legR';
  }
}

export function slotOf(key: PartKey): { slot: Slot; side: Side } {
  switch (key) {
    case 'head': return { slot: 'head', side: 'C' };
    case 'chest': return { slot: 'chest', side: 'C' };
    case 'core': return { slot: 'core', side: 'C' };
    case 'armL': return { slot: 'arms', side: 'L' };
    case 'armR': return { slot: 'arms', side: 'R' };
    case 'fistL': return { slot: 'fists', side: 'L' };
    case 'fistR': return { slot: 'fists', side: 'R' };
    case 'legL': return { slot: 'legs', side: 'L' };
    default: return { slot: 'legs', side: 'R' };
  }
}

export type LossMethod = 'KO_HEAD' | 'KO_ARMS' | 'KO_LEGS' | 'CHEST_EXPLODED' | 'CORE_COLLAPSE' | 'DECISION';

/** Per-fighter control input, written by the touch/keyboard/gamepad controller or the AI. */
export interface FighterInput {
  /** -1..1, + = toward the opponent */
  fwd: number;
  /** -1..1, + = toward the fighter's left */
  side: number;
  /** -1..1, + = stick pushed toward the top of the screen (HEAVY + up = uppercut on touch / keyboard / pad) */
  up: number;
  /** held */
  block: boolean;
  /** one-shot presses (consumed by the fighter's input buffer) */
  pressJab: boolean;
  pressHeavy: boolean;
  pressKick: boolean;
  pressSpecial: boolean;
  pressDodge: boolean;
}

export const newInput = (): FighterInput => ({ fwd: 0, side: 0, up: 0, block: false, pressJab: false, pressHeavy: false, pressKick: false, pressSpecial: false, pressDodge: false });

export type FState = 'idle' | 'move' | 'stun' | 'stagger' | 'down' | 'zapped' | 'ko';

export interface HitEvent {
  attacker: number;
  defender: number;
  part: PartKey;
  /** world contact point */
  x: number;
  y: number;
  z: number;
  /** unit push direction (attacker -> defender, horizontal + up component) */
  dx: number;
  dy: number;
  dz: number;
  damage: number;
  force: number;
  crit: boolean;
  blocked: boolean;
  parried: boolean;
  moveId: string;
  /** damage fraction of the part after the hit (0..1) */
  partDamage: number;
  detached: boolean;
  knockdown: boolean;
  stagger: boolean;
}
