import { Vector3 } from 'three';
import type { Fighter } from '../combat/fighter';
import { sfx } from '../combat/sfxEvents';
import type { FightScene } from './fight';

const WIN_MOVE: Record<string, string> = {
  kodiak: 'winKodiak', zephyr: 'winZephyr', talon: 'winTalon', volta: 'winVolta', aegis: 'winAegis', scrapyard: 'winScrap',
};

const PYRO: Array<[number, number]> = [[-3.7, -3.2], [3.7, -3.2], [-3.7, 3.2], [3.7, 3.2]];
const _v = new Vector3();

/**
 * Victory scene (DESIGN 8.2): the winner plays a maker-specific victory pose under confetti and pyro while the camera orbits
 * low around it; the loser lies where it fell; a VICTORY / DEFEAT card shows from the player's point of view.
 */
export class VictoryStage {
  private winner: Fighter | null = null;
  private t = 0;
  private nextBurst = 0;
  private moveId = '';
  private confettiT = 0;

  constructor(private host: FightScene) {}

  begin(winner: Fighter, _loser: Fighter, playerWon: boolean): void {
    this.winner = winner;
    this.t = 0;
    this.nextBurst = 0;
    this.confettiT = 0;
    winner.locked = true;
    winner.walkTo = null;
    winner.input.block = false;
    winner.faceYaw = 0;
    winner.runner.stop();
    this.moveId = WIN_MOVE[winner.dominantMaker()] ?? 'winScrap';
    winner.startMove(this.moveId, 1);
    winner.energy = winner.energyMax;
    const o = this.host.world.outcome!;
    const sub = o.method === 'DECISION' ? 'BY DECISION' : o.method === 'KO_HEAD' ? 'HEAD KNOCKED OFF' : o.method === 'KO_COUNT' ? 'COUNTED OUT' : o.method === 'KO_ARMS' ? 'ARMS DISARMED' : o.method === 'KO_LEGS' ? 'LEGS TAKEN OUT' : o.method === 'CHEST_EXPLODED' ? 'REACTOR OVERLOAD' : 'CORE COLLAPSE';
    this.host.hud.showResult(playerWon, sub);
    this.host.cam.focusH = winner.bot.height;
    this.host.cam.focus.set(winner.x, 1.4, winner.z);
  }

  update(dt: number): void {
    const w = this.winner;
    if (!w) return;
    this.t += dt;
    // keep posing: restart the pose move if it ended (non-looping moves)
    if (w.state === 'idle' && this.t > 0.3) w.startMove(this.moveId, 1);
    const P = this.host.particles;
    if (this.t >= this.nextBurst) {
      const k = (this.nextBurst === 0 ? 0 : 1);
      this.nextBurst = this.t + (k === 0 ? 0.9 : 1.15);
      for (const [x, z] of PYRO) {
        P.jet(x, 0.1, z, 0, 1, 0, 12, 8.5);
        P.sparks(x, 0.3, z, 0, 1, 0, 14, 5.5, 1.6, 1.1, 0.4);
      }
      P.confetti(w.x, 6.2, w.z, 70, 3.8, 3);
      sfx('sfx:confetti', {});
      this.host.cam.addTrauma(0.22);
    }
    this.confettiT -= dt;
    if (this.confettiT <= 0) {
      this.confettiT = 0.28;
      P.confetti(w.x, 6.0, w.z, 14, 3.4, 2);
    }
    // the key light follows the winner (spotlight feel)
    const key = this.host.arena.keyLightRef;
    key.target.position.lerp(_v.set(w.x * 0.8, 0, w.z * 0.8), 0.04);
  }

  render(dt: number): void {
    const w = this.winner;
    if (!w) return;
    void dt;
    const r = w.bot.root.position;
    this.host.cam.focus.set(r.x, 1.4, r.z);
  }

  end(): void {
    this.host.arena.keyLightRef.target.position.set(0, 0, 0);
  }

  dispose(): void {
    this.winner = null;
  }
}
