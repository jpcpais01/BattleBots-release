import {
  type Camera,
  NoToneMapping,
  PCFShadowMap,
  type Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { bus } from '../core/events';
import { param, paramBool, paramNum } from '../core/params';
import { setShadowCasters } from '../bots/assemble';
import { setGeoDetail } from '../bots/geo/kit';
import { setBotLite } from './materials/botMaterial';
import { runGpuBenchmark } from './benchmark';
import { createPostStack, type GradeConfig, type PostStack } from './post';
import {
  detectTier,
  isResolutionMode,
  PerfGovernor,
  QUALITY,
  readGpuString,
  resolutionSpec,
  type QualitySettings,
  type QualityTier,
  type ResolutionMode,
  type TierDetection,
} from './quality';

const RES_KEY = 'bb.resolution';

/** What the render target actually is right now (Settings screen / debug overlay). */
export interface ResolutionInfo {
  mode: ResolutionMode;
  tier: QualityTier;
  /** pixel ratio the canvas is rendered at, after the governor */
  effectiveDpr: number;
  /** the mode's highest pixel ratio (clamped to the device) */
  targetDpr: number;
  deviceDpr: number;
  renderWidth: number;
  renderHeight: number;
  nativeWidth: number;
  nativeHeight: number;
  /** governor render scale 0..1 and effect-cut level 0..2 */
  scale: number;
  fxLevel: number;
  aa: string;
  /** e.g. "1688x780 (2.0x)" */
  label: string;
}

export interface FrameStats {
  fps: number;
  frameMs: number;
  /** all draw calls in the frame (shadow + scene + post) */
  calls: number;
  /** triangles in the frame (shadow + scene + post) */
  triangles: number;
  /** draw calls spent in the shadow-map pass */
  shadowCalls: number;
  /** draw calls of the visible scene pass only (what DESIGN §11 budgets: < 120) */
  sceneCalls: number;
  sceneTriangles: number;
  /** triangles rendered into the shadow map */
  shadowTriangles: number;
  geometries: number;
  textures: number;
  programs: number;
}

/**
 * Owns the WebGLRenderer, the post stack, quality tier and dynamic resolution.
 * The renderer outputs linear HDR into the composer; tone mapping / sRGB happen once in the
 * merged EffectPass.
 */
export class GameRenderer {
  readonly renderer: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly gpu: string;
  readonly detection: TierDetection;
  quality: QualitySettings;
  /** render-resolution mode (Auto / Performance / Balanced / Sharp); change with setResolutionMode() */
  resolutionMode: ResolutionMode = 'auto';
  governor: PerfGovernor;
  post: PostStack;
  stats: FrameStats = {
    fps: 0, frameMs: 0, calls: 0, triangles: 0, shadowCalls: 0, sceneCalls: 0, sceneTriangles: 0, shadowTriangles: 0,
    geometries: 0, textures: 0, programs: 0,
  };

  private scene: Scene;
  private camera: Camera;
  private cssW = 1;
  private cssH = 1;
  private appliedPR = 0;
  private lastT = 0;
  private fpsAcc = 0;
  private fpsN = 0;
  private shadowCallsAcc = 0;
  private shadowTrisAcc = 0;
  private overlay: HTMLElement | null = null;
  private overlayT = 0;
  /** the governor changed the render scale: apply it at the START of the next frame (resizing after composer.render clears the canvas = one black frame) */
  private pendingResize = false;

  constructor(parent: HTMLElement, scene: Scene, camera: Camera) {
    this.scene = scene;
    this.camera = camera;
    const canvas = document.createElement('canvas');
    this.canvas = canvas;
    parent.appendChild(canvas);

    const renderer = new WebGLRenderer({
      canvas,
      antialias: false, // MSAA is off on mobile; SMAA on High
      alpha: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: paramBool('preserve', false),
    });
    this.renderer = renderer;
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = NoToneMapping; // done in post
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = true;
    renderer.info.autoReset = false;
    renderer.setClearColor(0x05060a, 1);

    this.gpu = readGpuString(renderer.getContext());
    // tier = renderer string + a quick synthetic GPU benchmark (skipped on software renderers and when a tier is forced)
    const software = /swiftshader|llvmpipe|software|basic render|softpipe/i.test(this.gpu);
    const bench = param('quality') || software ? 0 : runGpuBenchmark(renderer);
    const det = detectTier(this.gpu, bench);
    this.detection = det;
    this.quality = { ...QUALITY[det.tier] };
    this.governor = new PerfGovernor(this.quality);
    const dyn = param('dynres');
    if (dyn === '0' || dyn === 'off') this.governor.enabled = false;
    const fixedScale = paramNum('scale', 0);
    if (fixedScale > 0) this.governor.force(fixedScale);
    this.resolutionMode = this.loadResolutionMode();
    this.applyResolution();

    this.applyShadowQuality();
    this.post = createPostStack(renderer, scene, camera, this.quality, this.aaSamplesFor());

    // wrap the shadow pass so we can report its draw calls separately
    const sm = renderer.shadowMap;
    const origShadow = sm.render.bind(sm);
    sm.render = (lights, s, c): void => {
      const c0 = renderer.info.render.calls;
      const t0 = renderer.info.render.triangles;
      origShadow(lights, s, c);
      this.shadowCallsAcc = renderer.info.render.calls - c0;
      this.shadowTrisAcc = renderer.info.render.triangles - t0;
    };

    this.rewrapRenderPass();

    if (paramBool('debug', false)) this.createOverlay(parent);
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    this.resize(true);
  }

  /** scene-pass counters (shadow + scene inside RenderPass); redone whenever the post stack is rebuilt */
  private rewrapRenderPass(): void {
    const renderer = this.renderer;
    const rp = this.post.renderPass;
    const origRP = rp.render.bind(rp);
    rp.render = (r, inB, outB, dt, mask): void => {
      origRP(r, inB, outB, dt, mask);
      this.stats.shadowCalls = this.shadowCallsAcc;
      this.stats.sceneCalls = renderer.info.render.calls - this.shadowCallsAcc;
      this.stats.sceneTriangles = renderer.info.render.triangles - this.shadowTrisAcc;
      this.stats.shadowTriangles = this.shadowTrisAcc;
    };
  }

  private applyShadowQuality(): void {
    this.renderer.shadowMap.enabled = this.quality.shadowMap > 0;
    setBotLite(this.quality.tier === 'low');
    setGeoDetail(this.quality.geoDetail);
    setShadowCasters(this.quality.shadowCasters);
  }

  /** Switch tier at runtime (settings screen / governor fallback). */
  setTier(tier: QualityTier): void {
    this.quality = { ...QUALITY[tier] };
    this.governor.setQuality(this.quality);
    this.applyResolution();
    this.applyShadowQuality();
    this.rebuildPost();
    this.resize(true);
    bus.emit('qualityChange', { tier, scale: this.governor.scale });
  }

  private rebuildPost(): void {
    this.post.composer.dispose();
    this.post = createPostStack(this.renderer, this.scene, this.camera, this.quality, this.aaSamplesFor());
    this.rewrapRenderPass();
  }

  /** MSAA is only worth its bandwidth on tile GPUs at moderate pixel ratios; at near-native DPR the pixel density hides aliasing */
  private aaSamplesFor(): number {
    return this.quality.aa === 'msaa' ? this.quality.msaaSamples : 0;
  }

  // ---- resolution --------------------------------------------------------------------------------------

  private loadResolutionMode(): ResolutionMode {
    const q = param('res');
    if (isResolutionMode(q)) return q;
    try {
      const v = localStorage.getItem(RES_KEY);
      if (isResolutionMode(v)) return v;
    } catch {
      /* storage unavailable */
    }
    return 'auto';
  }

  /**
   * Public API for the Settings screen: choose Auto / Performance / Balanced / Sharp. Applies at once (one render-target
   * resize, no shader work) and is remembered (localStorage key `bb.resolution`).
   */
  setResolutionMode(mode: ResolutionMode): void {
    if (!isResolutionMode(mode)) return;
    this.resolutionMode = mode;
    try {
      localStorage.setItem(RES_KEY, mode);
    } catch {
      /* storage unavailable */
    }
    this.applyResolution();
    this.resize(true);
    bus.emit('qualityChange', { tier: this.quality.tier, scale: this.governor.scale });
  }

  /** the highest pixel ratio for the current mode + tier, clamped to the device */
  private targetDpr(): number {
    const dev = window.devicePixelRatio || 1;
    const spec = resolutionSpec(this.resolutionMode, this.quality.tier);
    const o = paramNum('dpr', 0);
    return Math.max(0.5, Math.min(dev, o > 0 ? o : spec.dpr));
  }

  private applyResolution(): void {
    const spec = resolutionSpec(this.resolutionMode, this.quality.tier);
    const base = this.targetDpr();
    this.quality.dprCap = base;
    const o = paramNum('dpr', 0);
    const floor = o > 0 ? Math.min(o, spec.floor) : spec.floor;
    // the governor may lower the render scale only down to the mode's floor (never below 50 % of the target either)
    this.governor.setFloor(Math.min(1, Math.max(0.5, Math.min(floor, base) / base)));
  }

  /** current effective render resolution (for Settings readouts and the debug overlay) */
  getResolutionInfo(): ResolutionInfo {
    const dev = window.devicePixelRatio || 1;
    const pr = this.appliedPR || this.pixelRatio;
    const rw = Math.round(this.cssW * pr), rh = Math.round(this.cssH * pr);
    return {
      mode: this.resolutionMode,
      tier: this.quality.tier,
      effectiveDpr: +pr.toFixed(2),
      targetDpr: +this.targetDpr().toFixed(2),
      deviceDpr: +dev.toFixed(2),
      renderWidth: rw,
      renderHeight: rh,
      nativeWidth: Math.round(this.cssW * dev),
      nativeHeight: Math.round(this.cssH * dev),
      scale: +this.governor.scale.toFixed(2),
      fxLevel: this.governor.fxLevel,
      aa: this.quality.aa,
      label: `${rw}x${rh} (${pr.toFixed(2)}x)`,
    };
  }

  /** effect-cut level from the governor: scenes shrink crowd / particle / beam cost with it (0 = full) */
  get fxLevel(): number {
    return this.governor.fxLevel;
  }

  setView(scene: Scene, camera: Camera): void {
    this.scene = scene;
    this.camera = camera;
    this.post.setScene(scene, camera);
  }

  setGrade(g: GradeConfig, tone: 'agx' | 'aces' = 'agx'): void {
    this.post.setGrade(g);
    this.post.setToneMode(tone);
  }

  get pixelRatio(): number {
    return this.targetDpr() * this.governor.scale;
  }

  get size(): { width: number; height: number } {
    return { width: this.cssW, height: this.cssH };
  }

  resize(force = false): void {
    const parent = this.canvas.parentElement;
    const w = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
    const h = Math.max(1, parent ? parent.clientHeight : window.innerHeight);
    const pr = this.pixelRatio;
    if (!force && w === this.cssW && h === this.cssH && Math.abs(pr - this.appliedPR) < 1e-3) return;
    this.cssW = w;
    this.cssH = h;
    this.appliedPR = pr;
    this.renderer.setPixelRatio(pr);
    this.post.composer.setSize(w, h, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    const cam = this.camera as Camera & { isPerspectiveCamera?: boolean; aspect?: number; updateProjectionMatrix?(): void };
    if (cam.isPerspectiveCamera) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix?.();
    }
    bus.emit('resize', { width: w, height: h, pixelRatio: pr });
  }

  /** Pre-compile every material variant in the scene (call once while the loading screen is up). */
  async precompile(scene: Scene = this.scene, camera: Camera = this.camera): Promise<void> {
    const r = this.renderer as WebGLRenderer & { compileAsync?: (s: Scene, c: Camera) => Promise<unknown> };
    // compileAsync polls KHR_parallel_shader_compile; without it three warns, so use the sync path
    // the scene renders into the composer's linear HDR buffer, and the output colour space is part of the program key:
    // compiling against the canvas would build every program twice (once here, once on the first real frame)
    const rt = this.post.composer.inputBuffer;
    r.setRenderTarget(rt);
    try {
      if (r.compileAsync && r.getContext().getExtension('KHR_parallel_shader_compile')) await r.compileAsync(scene, camera);
      else r.compile(scene, camera);
    } finally {
      r.setRenderTarget(null);
    }
  }

  /** Render one frame through the post stack. `dt` = real seconds (for post-FX decay). */
  render(dt: number): void {
    const now = performance.now();
    const frameMs = this.lastT ? now - this.lastT : 16.7;
    this.lastT = now;

    if (this.pendingResize) {
      this.pendingResize = false;
      this.resize();
    }
    this.renderer.info.reset();
    this.post.update(dt);
    this.post.composer.render(dt);

    const info = this.renderer.info;
    const s = this.stats;
    s.frameMs += (frameMs - s.frameMs) * 0.1;
    s.calls = info.render.calls;
    s.triangles = info.render.triangles;
    s.geometries = info.memory.geometries;
    s.textures = info.memory.textures;
    s.programs = info.programs?.length ?? 0;
    this.fpsAcc += frameMs;
    this.fpsN++;
    if (this.fpsAcc >= 500) {
      s.fps = (this.fpsN * 1000) / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsN = 0;
    }

    if (this.governor.update(frameMs, dt)) this.pendingResize = true;
    if (this.governor.wantsLowerTier && this.quality.tier !== 'low' && !param('quality')) {
      this.setTier(this.quality.tier === 'high' ? 'med' : 'low');
    }
    if (this.overlay) this.updateOverlay(now);
  }

  /**
   * Dev helper: renders a diagnostic frame with the shadow pass skipped to split draw calls.
   * Not for gameplay use.
   */
  measureDrawCalls(): { scene: number; shadow: number; total: number; sceneTris: number } {
    this.renderer.info.reset();
    this.post.composer.render(0);
    return {
      scene: this.stats.sceneCalls,
      shadow: this.stats.shadowCalls,
      total: this.renderer.info.render.calls,
      sceneTris: this.stats.sceneTriangles,
    };
  }

  private createOverlay(parent: HTMLElement): void {
    const el = document.createElement('pre');
    el.id = 'bb-debug';
    el.style.cssText =
      'position:fixed;left:8px;top:8px;margin:0;padding:6px 9px;z-index:60;pointer-events:none;' +
      'font:600 11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#9fffc7;background:rgba(5,8,12,.72);' +
      'border:1px solid rgba(120,255,190,.25);border-radius:4px;white-space:pre;';
    parent.appendChild(el);
    this.overlay = el;
  }

  private updateOverlay(now: number): void {
    if (now - this.overlayT < 250) return;
    this.overlayT = now;
    const s = this.stats;
    const r = this.getResolutionInfo();
    this.overlay!.textContent =
      `FPS ${s.fps.toFixed(0).padStart(3)}   ${s.frameMs.toFixed(1)} ms\n` +
      `calls ${s.sceneCalls} scene + ${s.shadowCalls} shadow  (${s.calls} total)\n` +
      `tris  ${(s.sceneTriangles / 1000).toFixed(1)}k scene + ${(s.shadowTriangles / 1000).toFixed(1)}k shadow\n` +
      `geo ${s.geometries}  tex ${s.textures}  prog ${s.programs}\n` +
      `tier ${this.quality.tier} (${this.detection.reason})  aa ${this.quality.aa}  fx ${this.governor.fxLevel}\n` +
      `res ${r.renderWidth}x${r.renderHeight}  eff.dpr ${r.effectiveDpr} / native ${r.deviceDpr}  scale ${r.scale}\n` +
      `mode ${r.mode}  target ${r.targetDpr}  bench ${this.detection.benchMs ? this.detection.benchMs.toFixed(1) + 'ms' : 'n/a'}\n` +
      `css ${this.cssW}x${this.cssH}  ${this.gpu.slice(0, 40)}`;
  }
}
