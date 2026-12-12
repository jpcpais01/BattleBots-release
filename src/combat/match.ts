import type { BotBuild } from '../bots/data/types';
import type { StyleId } from './styles';
import type { LossMethod } from './types';
import type { GameLoop } from '../core/loop';
import type { GameRenderer } from '../render/renderer';
import { setBotTime } from '../render/materials/botMaterial';
import { FightScene } from '../scenes/fight';
import type { SceneRouter } from '../scenes/router';
import type { GameScene } from '../scenes/types';

export interface MatchOptions {
  player: BotBuild;
  enemy: BotBuild;
  playerName: string;
  enemyName: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  theme: string;
  seed?: number;
  /** fighting styles (DESIGN 7.1): the player's pick on the VS screen, and the opponent's own */
  playerStyle?: StyleId;
  enemyStyle?: StyleId;
  /** the menu VS screen already introduced the fighters: hide the in-arena name cards */
  skipVsCards?: boolean;
  /** line shown above the in-arena VS cards, e.g. the cup name and fight number */
  label?: string;
}

/** per-fighter numbers for the results screen's performance summary (knockdowns = times this fighter was put down) */
export interface FighterStats {
  thrown: number;
  landed: number;
  blocked: number;
  evaded: number;
  parried: number;
  specialUses: number;
  specialHits: number;
  knockdowns: number;
  maxCombo: number;
}

export interface MatchResult {
  winner: 'player' | 'enemy';
  method: LossMethod;
  time: number;
  detachedByPlayer: number;
  damageDealt: number;
  damageTaken: number;
  /** the player left from the pause menu (no win / loss) */
  quit?: boolean;
  /** strikes, specials, knockdowns ...; absent on a quit */
  stats?: { player: FighterStats; enemy: FighterStats };
}

/**
 * What a match needs from the app: the renderer wrapper and game loop from `main.ts`, the element the fight UI is mounted
 * in, and (optionally) the scene router. With a router the match scene is adopted and handed back afterwards; without
 * one the loop callbacks are swapped for the duration of the match.
 */
export interface MatchContext {
  gl: GameRenderer;
  loop: GameLoop;
  container: HTMLElement;
  router?: SceneRouter;
  /** called when the pause button / Escape is pressed during the match */
  onPause?: () => void;
  /** called once the match scene is built and on screen (the intro starts running) */
  onReady?: () => void;
}

/** the match currently running (dev / test hooks) */
let active: FightScene | null = null;
export const activeMatch = (): FightScene | null => active;

/** pause / resume the running match (sim time stops, the render keeps going) */
export function pauseMatch(on: boolean): void {
  active?.setPaused(on);
}

/** leave the running match: resolves startMatch with `quit: true` */
export function quitMatch(): void {
  active?.abort();
}

/**
 * Play one complete match: intro, 3-2-1-FIGHT, the fight, KO slow-mo, victory scene and the stretcher exit. Resolves after
 * the stretcher scene with the result; everything the match created (scene, DOM, listeners, GPU resources) is released.
 */
export async function startMatch(ctx: MatchContext, opts: MatchOptions): Promise<MatchResult> {
  const { gl, loop, container, router } = ctx;
  let resolve!: (r: MatchResult) => void;
  const done = new Promise<MatchResult>((r) => (resolve = r));
  const scene = new FightScene(
    { gl, quality: gl.quality, opts: {}, canvas: gl.canvas },
    { match: opts, container, loop, onFinish: (r) => resolve(r), onPause: ctx.onPause },
  );
  scene.loop = loop;
  const prevCb = loop.getCallbacks();
  let prev: GameScene | null = null;
  if (router) prev = await router.adopt(scene);
  else {
    gl.setView(scene.scene, scene.camera);
    gl.setGrade(scene.grade, scene.tone);
    gl.resize(true);
    await gl.precompile(scene.scene, scene.camera);
    loop.setCallbacks({
      update: (dt) => scene.update(dt),
      render: (alpha, dt) => {
        setBotTime(loop.simTime + alpha / 60);
        scene.render(alpha, dt);
        gl.render(dt);
      },
    });
  }
  loop.timeScale = 1;
  active = scene;
  ctx.onReady?.();
  try {
    return await done;
  } finally {
    active = null;
    if (router) router.restore(prev);
    else loop.setCallbacks(prevCb);
    scene.dispose();
    loop.timeScale = 1;
  }
}
