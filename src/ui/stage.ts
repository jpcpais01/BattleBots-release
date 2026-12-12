import type { BotBuild, Slot } from '../bots/data/types';
import type { GameLoop } from '../core/loop';
import type { GameRenderer } from '../render/renderer';
import { GarageScene } from '../scenes/garage';
import { GlobeScene } from '../scenes/globe';
import type { SceneRouter } from '../scenes/router';
import type { GameScene } from '../scenes/types';
import { accentOf } from './kit';

export type StageKind = 'garage' | 'globe';

export interface FrameSpec {
  /** vertical focus as a fraction of bot height */
  focusY?: number;
  /** camera distance as a multiple of bot height (+ base) */
  dist?: number;
  pitch?: number;
  spin?: number;
  /** screen shift of the subject, fraction of the width (+ right) */
  shift?: number;
  yaw?: number;
}

export type StagePreset = 'title' | 'home' | 'garage' | 'shop' | 'cup' | 'results' | 'settings';

const FRAMES: Record<StagePreset, FrameSpec> = {
  title: { focusY: 0.5, dist: 2.3, pitch: -0.02, spin: 0.32, shift: 0.2, yaw: 0.3 },
  home: { focusY: 0.5, dist: 2.45, pitch: 0.0, spin: 0.22, shift: 0.0, yaw: 0.3 },
  garage: { focusY: 0.5, dist: 2.6, pitch: 0.1, spin: 0.16, shift: -0.1, yaw: 0.35 },
  shop: { focusY: 0.5, dist: 2.6, pitch: 0.1, spin: 0.2, shift: -0.1, yaw: 0.35 },
  cup: { focusY: 0.5, dist: 2.7, pitch: 0.09, spin: 0.18, shift: 0.0, yaw: 0.3 },
  results: { focusY: 0.5, dist: 2.8, pitch: 0.08, spin: 0.2, shift: -0.31, yaw: 0.3 },
  settings: { focusY: 0.5, dist: 2.9, pitch: 0.1, spin: 0.14, shift: -0.33, yaw: 0.35 },
};

/**
 * Owns the 3D backdrops used by the menus (the garage studio and the world-map globe), switches between them without
 * disposing, and throttles rendering for screens that do not need a full 60 fps backdrop.
 */
export class Stage {
  garage: GarageScene | null = null;
  globe: GlobeScene | null = null;
  kind: StageKind | null = null;
  /** render every Nth frame (1 = every frame, 0 = frozen) */
  budget = 1;
  private n = 0;
  private cur: GameScene | null = null;
  /** true while a fight owns the renderer */
  suspended = false;

  constructor(private gl: GameRenderer, private router: SceneRouter, private loop: GameLoop, private getBuild: () => BotBuild) {}

  private ctx(opts: Record<string, string> = {}): ConstructorParameters<typeof GarageScene>[0] {
    return { gl: this.gl, quality: this.gl.quality, opts, canvas: this.gl.canvas, loop: this.loop };
  }

  async use(kind: StageKind): Promise<GarageScene | GlobeScene> {
    let scene: GameScene;
    if (kind === 'garage') {
      if (!this.garage) {
        const b = this.getBuild();
        this.garage = new GarageScene(this.ctx({ build: JSON.stringify(b), spin: '1' }));
        this.garage.setAccent(accentOf(b));
      }
      scene = this.garage;
    } else {
      this.globe ??= new GlobeScene(this.ctx());
      scene = this.globe;
    }
    if (this.cur !== scene || this.router.current !== scene) {
      // a match may have swapped the router's scene: always re-adopt if the router is not showing our scene
      await this.router.adopt(scene);
      this.cur = scene;
    }
    this.kind = kind;
    return kind === 'garage' ? this.garage! : this.globe!;
  }

  /** frame the garage bot for a screen */
  frame(preset: StagePreset, snap = false): void {
    const g = this.garage;
    if (!g) return;
    const f = FRAMES[preset];
    const H = g.bot.height;
    const r = g.rig;
    r.minDist = H * 0.8;
    r.autoSpin = f.spin ?? 0.2;
    g.spinBase = r.autoSpin;
    g.heroYaw = f.yaw ?? 0.5;
    g.setWallLogo(preset === 'title' || preset === 'settings' || preset === 'home' ? 0 : 0.06);
    r.pitchTarget = f.pitch ?? 0.1;
    // title / home hero: low camera, bot large in frame (the lockup sits beside the bot on the title, the menus flank it on home)
    const wide = this.gl.size.width / Math.max(1, this.gl.size.height) > 1.9;
    r.focusTarget.set(0, H * ((f.focusY ?? 0.5) + (wide && preset === 'title' ? 0.03 : 0)) + 0.07, 0);
    r.distTarget = H * (f.dist ?? 2.3) + 0.4;
    if (f.yaw !== undefined && snap) r.yaw = r.yawTarget = f.yaw;
    // phone landscape: the bot sits in the gap between the (wider, lower) build panel and the part list
    const shortGarage = (preset === 'garage' || preset === 'shop') && this.gl.size.width / Math.max(1, this.gl.size.height) > 2 && this.gl.size.height < 460;
    g.viewShiftTarget = preset === 'title' && !wide ? 0.08 : (f.shift ?? 0);
    void shortGarage;
    if (snap) {
      g.viewShift = g.viewShiftTarget;
      r.focus.copy(r.focusTarget);
      r.distance = r.distTarget;
      r.pitch = r.pitchTarget;
    }
  }

  /**
   * Fight-night poster framing for the pre-fight VS screen: a low, close camera that looks up at the two bots facing each
   * other, so they tower over the tale-of-the-tape panels. Snaps (the screen fades in over it).
   */
  frameVersus(): void {
    const g = this.garage;
    if (!g) return;
    const r = g.rig;
    const H = Math.max(g.bot.height, 2.3);
    const wide = this.gl.size.width / Math.max(1, this.gl.size.height) > 1.9;
    r.autoSpin = 0;
    g.spinBase = 0;
    g.viewShiftTarget = g.viewShift = 0;
    r.pitchTarget = r.pitch = -0.1;
    r.yawTarget = r.yaw = 0;
    r.focusTarget.set(0, H * 0.5, 0);
    r.focus.copy(r.focusTarget);
    r.distTarget = H * (wide ? 1.12 : 1.25) + 2.9;
    r.distance = r.distTarget * 1.06;
  }

  /** zoom the garage camera towards a slot */
  focusSlot(slot: Slot | null): void {
    this.garage?.focusSlot(slot);
  }

  /** whether the 3D backdrop should render this frame */
  shouldRender(): boolean {
    if (this.suspended) return true;
    if (this.budget === 0) return false;
    this.n++;
    return this.budget === 1 || this.n % this.budget === 0;
  }

  /** is a menu scene the one being rendered */
  get active(): GameScene | null {
    return this.cur;
  }
}
