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
import { createPostStack, type GradeConfig, type PostStack } from './post';
import { detectTier, PerfGovernor, QUALITY, readGpuString, type QualitySettings, type QualityTier } from './quality';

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
  readonly detection: { tier: QualityTier; reason: string };
  quality: QualitySettings;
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
    const det = detectTier(renderer.getContext() as WebGL2RenderingContext);
    this.detection = det;
    this.quality = { ...QUALITY[det.tier] };
    this.governor = new PerfGovernor(this.quality);
    const dyn = param('dynres');
    if (dyn === '0' || dyn === 'off') this.governor.enabled = false;
    const fixedScale = paramNum('scale', 0);
    if (fixedScale > 0) this.governor.force(fixedScale);
    const dprOverride = paramNum('dpr', 0);
    if (dprOverride > 0) this.quality.dprCap = dprOverride;

    this.applyShadowQuality();
    this.post = createPostStack(renderer, scene, camera, this.quality);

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

    // scene-pass counters (shadow + scene inside RenderPass)
    const rp = this.post.renderPass;
    const origRP = rp.render.bind(rp);
    rp.render = (r, inB, outB, dt, mask): void => {
      origRP(r, inB, outB, dt, mask);
      this.stats.shadowCalls = this.shadowCallsAcc;
      this.stats.sceneCalls = renderer.info.render.calls - this.shadowCallsAcc;
      this.stats.sceneTriangles = renderer.info.render.triangles - this.shadowTrisAcc;
      this.stats.shadowTriangles = this.shadowTrisAcc;
    };

    if (paramBool('debug', false)) this.createOverlay(parent);
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    this.resize(true);
  }

  private applyShadowQuality(): void {
    this.renderer.shadowMap.enabled = this.quality.shadowMap > 0;
    setBotLite(this.quality.tier === 'low');
    setGeoDetail(this.quality.geoDetail);
    setShadowCasters(this.quality.shadowCasters);
  }

  /** Switch tier at runtime (settings screen / governor fallback). */
  setTier(tier: QualityTier): void {
    const keepDpr = param('dpr') ? this.quality.dprCap : undefined;
    this.quality = { ...QUALITY[tier] };
    if (keepDpr) this.quality.dprCap = keepDpr;
    this.governor.setQuality(this.quality);
    this.applyShadowQuality();
    this.post.composer.dispose();
    this.post = createPostStack(this.renderer, this.scene, this.camera, this.quality);
    this.resize(true);
    bus.emit('qualityChange', { tier, scale: this.governor.scale });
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
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.dprCap);
    return dpr * this.governor.scale;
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
    this.overlay!.textContent =
      `FPS ${s.fps.toFixed(0).padStart(3)}   ${s.frameMs.toFixed(1)} ms\n` +
      `calls ${s.sceneCalls} scene + ${s.shadowCalls} shadow  (${s.calls} total)\n` +
      `tris  ${(s.sceneTriangles / 1000).toFixed(1)}k scene + ${(s.shadowTriangles / 1000).toFixed(1)}k shadow\n` +
      `geo ${s.geometries}  tex ${s.textures}  prog ${s.programs}\n` +
      `tier ${this.quality.tier}  scale ${this.governor.scale.toFixed(2)}  dpr ${this.pixelRatio.toFixed(2)}\n` +
      `${this.cssW}x${this.cssH}  ${this.gpu.slice(0, 38)}`;
  }
}
