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

export type LossMethod = 'KO_HEAD' | 'KO_ARMS' | 'KO_LEGS' | 'CHEST_EXPLODED' | 'CORE_COLLAPSE' | 'KO_COUNT' | 'DECISION';

/**
 * Per-fighter motor commands, written by the fighter's Brain (the player never drives a bot: fights are AI vs AI, DESIGN 7.1).
 * Movement is continuous; actions are one-shot move ids that the fighter resolves like a combo cancel (idle, or inside the playing
 * move's cancel window).
 */
export interface FighterInput {
  /** -1..1, + = toward the opponent */
  fwd: number;
  /** -1..1, + = toward the fighter's left */
  side: number;
  /** held: guard up */
  block: boolean;
  /** held: high cover-up (corner defence) */
  cover: boolean;
  /** one-shot: id of the move to start (consumed by the fighter's command buffer) */
  move: string;
}

export const newInput = (): FighterInput => ({ fwd: 0, side: 0, block: false, cover: false, move: '' });

export type FState = 'idle' | 'move' | 'stun' | 'stagger' | 'down' | 'zapped' | 'ko' | 'clinch';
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
