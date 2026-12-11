import type { PerspectiveCamera, Scene } from 'three';
import type { GradeConfig } from '../render/post';
import type { QualitySettings } from '../render/quality';

/** Everything a scene needs from the app to build itself. */
export interface SceneContext {
  /** webgl renderer wrapper (env baking needs the raw renderer) */
  gl: import('../render/renderer').GameRenderer;
  quality: QualitySettings;
  /** URL / API options for the dev router */
  opts: Record<string, string>;
  canvas: HTMLCanvasElement;
  /** the game loop (hit-stop / slow-mo for scenes that need it) */
  loop?: import('../core/loop').GameLoop;
}

export interface GameScene {
  readonly id: string;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly grade: GradeConfig;
  readonly tone: 'agx' | 'aces';
  /** fixed 60 Hz simulation step */
  update(dt: number): void;
  /** per displayed frame (interpolation alpha, real dt): animation visuals, camera, FX */
  render(alpha: number, frameDt: number): void;
  getState(): Record<string, unknown>;
  dispose(): void;
}
