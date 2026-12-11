import { bus } from '../core/events';
import type { GameRenderer } from '../render/renderer';
import { ArenaScene } from './arena';
import { AnimLabScene } from './animLab';
import { GarageScene } from './garage';
import type { GameScene, SceneContext } from './types';

export type SceneName = 'arena' | 'garage' | 'lab';
export const SCENE_NAMES: SceneName[] = ['arena', 'garage', 'lab'];

type Factory = (ctx: SceneContext) => GameScene;
const FACTORIES: Record<SceneName, Factory> = {
  arena: (c) => new ArenaScene(c),
  garage: (c) => new GarageScene(c),
  lab: (c) => new AnimLabScene(c),
};

/** Temporary dev router (?scene=arena|garage). M3 replaces this with the menu flow. */
export class SceneRouter {
  current: GameScene | null = null;
  opts: Record<string, string> = {};

  constructor(private gl: GameRenderer) {}

  async goto(name: string, opts: Record<string, string> = {}): Promise<GameScene> {
    const key = (name in FACTORIES ? name : 'arena') as SceneName;
    const prev = this.current;
    this.opts = opts;
    const ctx: SceneContext = { gl: this.gl, quality: this.gl.quality, opts, canvas: this.gl.canvas };
    const next = FACTORIES[key](ctx);
    this.gl.setView(next.scene, next.camera);
    this.gl.setGrade(next.grade, next.tone);
    this.gl.resize(true);
    await this.gl.precompile(next.scene, next.camera);
    this.current = next;
    prev?.dispose();
    bus.emit('sceneChange', { from: prev?.id ?? null, to: next.id });
    return next;
  }

  update(dt: number): void {
    this.current?.update(dt);
  }

  render(alpha: number, dt: number): void {
    this.current?.render(alpha, dt);
  }
}
