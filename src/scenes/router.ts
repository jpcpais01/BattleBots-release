import { bus } from '../core/events';
import type { GameRenderer } from '../render/renderer';
import { ArenaScene } from './arena';
import { GarageScene } from './garage';
import { GlobeScene } from './globe';
import type { GameScene, SceneContext } from './types';

export type SceneName = 'arena' | 'garage' | 'lab' | 'fight' | 'globe';
export const SCENE_NAMES: SceneName[] = ['arena', 'garage', 'lab', 'fight', 'globe'];

type Factory = (ctx: SceneContext) => GameScene | Promise<GameScene>;
const FACTORIES: Record<SceneName, Factory> = {
  arena: (c) => new ArenaScene(c),
  garage: (c) => new GarageScene(c),
  lab: async (c) => new (await import('./animLab')).AnimLabScene(c),
  fight: async (c) => new (await import('./fight')).FightScene(c),
  globe: (c) => new GlobeScene(c),
};

/** Temporary dev router (?scene=arena|garage). M3 replaces this with the menu flow. */
export class SceneRouter {
  current: GameScene | null = null;
  opts: Record<string, string> = {};
  /** set by main.ts so scenes can request hit-stop / slow-mo */
  loop: import('../core/loop').GameLoop | null = null;

  constructor(private gl: GameRenderer) {}

  async goto(name: string, opts: Record<string, string> = {}): Promise<GameScene> {
    const key = (name in FACTORIES ? name : 'arena') as SceneName;
    const prev = this.current;
    this.opts = opts;
    const ctx: SceneContext = { gl: this.gl, quality: this.gl.quality, opts, canvas: this.gl.canvas, loop: this.loop ?? undefined };
    const next = await FACTORIES[key](ctx);
    this.gl.setView(next.scene, next.camera);
    this.gl.setGrade(next.grade, next.tone);
    this.gl.resize(true);
    await this.gl.precompile(next.scene, next.camera);
    this.current = next;
    prev?.dispose();
    bus.emit('sceneChange', { from: prev?.id ?? null, to: next.id });
    return next;
  }

  /**
   * Make an externally built scene (a match) current without disposing the scene it replaces. Returns the previous scene so
   * the caller can hand it back with `restore()`.
   */
  async adopt(next: GameScene): Promise<GameScene | null> {
    const prev = this.current;
    this.gl.setView(next.scene, next.camera);
    this.gl.setGrade(next.grade, next.tone);
    this.gl.resize(true);
    await this.gl.precompile(next.scene, next.camera);
    this.current = next;
    bus.emit('sceneChange', { from: prev?.id ?? null, to: next.id });
    return prev;
  }

  /** put a scene returned by `adopt()` back (the adopted scene is not disposed here) */
  restore(prev: GameScene | null): void {
    if (!prev) {
      this.current = null;
      return;
    }
    const cur = this.current;
    this.gl.setView(prev.scene, prev.camera);
    this.gl.setGrade(prev.grade, prev.tone);
    this.gl.resize(true);
    this.current = prev;
    bus.emit('sceneChange', { from: cur?.id ?? null, to: prev.id });
  }

  update(dt: number): void {
    this.current?.update(dt);
  }

  render(alpha: number, dt: number): void {
    this.current?.render(alpha, dt);
  }
}
