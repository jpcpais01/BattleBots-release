import { PerspectiveCamera, Scene } from 'three';
import { DEFAULT_GRADE } from '../render/post';
import type { GameScene, SceneContext } from './types';

export class ArenaScene implements GameScene {
  readonly id = 'arena';
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 16 / 9, 0.1, 200);
  readonly grade = DEFAULT_GRADE;
  readonly tone = 'agx' as const;
  constructor(_ctx: SceneContext) {}
  update(): void {}
  render(): void {}
  getState(): Record<string, unknown> { return {}; }
  dispose(): void {}
}
