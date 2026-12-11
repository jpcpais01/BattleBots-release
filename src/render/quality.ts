import { param } from '../core/params';

export type QualityTier = 'low' | 'med' | 'high';

export interface QualitySettings {
  tier: QualityTier;
  /** device-pixel-ratio cap */
  dprCap: number;
  /** shadow map edge in px (0 = shadows off) */
  shadowMap: number;
  /** bloom enabled / mip levels */
  bloom: boolean;
  bloomLevels: number;
  /** SMAA (high only) */
  smaa: boolean;
  /** chromatic aberration pulse available */
  chroma: boolean;
  /** crowd instance count */
  crowd: number;
  /** PMREM cube size for the procedural environment */
  envSize: number;
  /** floor / logo texture resolution */
  texSize: number;
  /** half-float post buffers */
  hdr: boolean;
  /** dynamic-resolution bounds (fraction of the dpr-capped size) */
  minScale: number;
  maxScale: number;
  /** target frame time ms for the dynamic-res governor */
  targetMs: number;
  /** tessellation scale for bots and arena geometry (1 = full) */
  geoDetail: number;
  /** which bot parts cast shadows: everything, or only the torso block (head, chest, core) */
  shadowCasters: 'all' | 'torso';
}

export const QUALITY: Record<QualityTier, QualitySettings> = {
  low: {
    tier: 'low', dprCap: 1.25, shadowMap: 512, bloom: true, bloomLevels: 3, smaa: false, chroma: false,
    crowd: 110, envSize: 128, texSize: 512, hdr: true, minScale: 0.6, maxScale: 1, targetMs: 20, geoDetail: 0.5, shadowCasters: 'torso',
  },
  med: {
    tier: 'med', dprCap: 1.5, shadowMap: 1024, bloom: true, bloomLevels: 4, smaa: false, chroma: true,
    crowd: 320, envSize: 192, texSize: 1024, hdr: true, minScale: 0.6, maxScale: 1, targetMs: 17.5, geoDetail: 0.78, shadowCasters: 'all',
  },
  high: {
    tier: 'high', dprCap: 2, shadowMap: 2048, bloom: true, bloomLevels: 5, smaa: true, chroma: true,
    crowd: 600, envSize: 256, texSize: 1024, hdr: true, minScale: 0.7, maxScale: 1, targetMs: 17.5, geoDetail: 1, shadowCasters: 'all',
  },
};

export interface TierDetection {
  tier: QualityTier;
  reason: string;
  gpu: string;
}

/** Reads the unmasked GPU string (when exposed) from a throwaway context. */
export function readGpuString(gl?: WebGL2RenderingContext | WebGLRenderingContext | null): string {
  let ctx = gl ?? null;
  let tmp: HTMLCanvasElement | null = null;
  try {
    if (!ctx) {
      tmp = document.createElement('canvas');
      ctx = tmp.getContext('webgl2') ?? tmp.getContext('webgl');
    }
    if (!ctx) return 'unknown';
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    const s = ext ? String(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(ctx.getParameter(ctx.RENDERER));
    return s;
  } catch {
    return 'unknown';
  }
}

/** Heuristic tier from GPU string + device hints. `?quality=low|med|high` always wins. */
export function detectTier(gl?: WebGL2RenderingContext | null): TierDetection {
  const gpu = readGpuString(gl);
  const forced = param('quality');
  if (forced === 'low' || forced === 'med' || forced === 'high') {
    return { tier: forced, reason: 'url override', gpu };
  }
  if (forced === 'medium') return { tier: 'med', reason: 'url override', gpu };
  const g = gpu.toLowerCase();
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency || 4;
  const mobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent);

  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return { tier: 'low', reason: 'software renderer', gpu };
  const adreno = /adreno \(?tm\)? ?(\d{3})/.exec(g);
  if (adreno) {
    const n = Number(adreno[1]);
    if (n >= 730) return { tier: 'high', reason: 'adreno ' + n, gpu };
    if (n >= 640) return { tier: 'med', reason: 'adreno ' + n, gpu };
    return { tier: 'low', reason: 'adreno ' + n, gpu };
  }
  const mali = /mali-g(\d+)/.exec(g);
  if (mali) {
    const n = Number(mali[1]);
    if (n >= 710) return { tier: 'high', reason: 'mali-g' + n, gpu };
    if (n >= 76) return { tier: 'med', reason: 'mali-g' + n, gpu };
    return { tier: 'low', reason: 'mali-g' + n, gpu };
  }
  if (/mali-t|powervr|sgx|videocore|vivante/.test(g)) return { tier: 'low', reason: 'legacy mobile gpu', gpu };
  if (/apple (a1[5-9]|m\d|gpu)/.test(g) || /apple/.test(g)) return { tier: mobile ? 'med' : 'high', reason: 'apple gpu', gpu };
  if (mobile) return { tier: mem >= 6 && cores >= 8 ? 'med' : 'low', reason: 'mobile fallback', gpu };
  if (/intel/.test(g) && !/arc|iris xe/.test(g)) return { tier: 'med', reason: 'intel igpu', gpu };
  return { tier: 'high', reason: 'desktop gpu', gpu };
}

/**
 * Dynamic resolution governor: nudges the render scale (fraction of the dpr-capped size) toward
 * holding `targetMs`. Steps are discrete and rate limited so render targets are not reallocated
 * every frame. Also reports sustained slowness so the app may drop a whole tier.
 */
export class PerfGovernor {
  scale = 1;
  enabled = true;
  /** smoothed frame time (ms) */
  avgMs = 16.7;
  private cool = 0;
  /** after a scale increase is immediately followed by a decrease, refuse to go up again for a while (no flip-flopping render targets) */
  private upBlock = 0;
  private sinceUp = 99;
  private slowSeconds = 0;
  private readonly steps = [1, 0.9, 0.8, 0.7, 0.6];
  private stepIdx = 0;

  constructor(private q: QualitySettings) {}

  setQuality(q: QualitySettings): void {
    this.q = q;
    this.stepIdx = 0;
    this.scale = Math.min(q.maxScale, 1);
  }

  /** returns true when the scale changed */
  update(frameMs: number, realDt: number): boolean {
    this.avgMs += (frameMs - this.avgMs) * 0.06;
    if (!this.enabled) return false;
    this.cool -= realDt;
    this.upBlock -= realDt;
    this.sinceUp += realDt;
    if (this.cool > 0) return false;
    const t = this.q.targetMs;
    let changed = false;
    if (this.avgMs > t * 1.18 && this.stepIdx < this.steps.length - 1 && this.steps[this.stepIdx + 1] >= this.q.minScale - 1e-3) {
      this.stepIdx++;
      changed = true;
      this.cool = 1.2;
      if (this.sinceUp < 8) this.upBlock = 30;
    } else if (this.avgMs < t * 0.65 && this.stepIdx > 0 && this.upBlock <= 0) {
      this.stepIdx--;
      changed = true;
      this.cool = 4;
      this.sinceUp = 0;
    }
    if (this.avgMs > t * 1.35 && this.scale <= this.q.minScale + 0.001) this.slowSeconds += realDt;
    else this.slowSeconds = Math.max(0, this.slowSeconds - realDt);
    if (changed) this.scale = Math.min(this.q.maxScale, this.steps[this.stepIdx]);
    return changed;
  }

  /** true after several seconds stuck at the minimum scale and still slow */
  get wantsLowerTier(): boolean {
    return this.slowSeconds > 4;
  }

  force(scale: number): void {
    this.scale = scale;
    this.enabled = false;
  }
}
