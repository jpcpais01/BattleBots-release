import { param } from '../core/params';

export type QualityTier = 'low' | 'med' | 'high';

/** Anti-aliasing strategy: none, SMAA (cheap post), or MSAA on the HDR scene buffer (tile GPUs and desktop only). */
export type AaMode = 'none' | 'smaa' | 'msaa';

export interface QualitySettings {
  tier: QualityTier;
  /** upper bound of the device-pixel-ratio the tier will render at (the Resolution mode narrows it further) */
  dprCap: number;
  /** shadow map edge in px (0 = shadows off) */
  shadowMap: number;
  /** bloom enabled / mip levels */
  bloom: boolean;
  bloomLevels: number;
  /** anti-aliasing */
  aa: AaMode;
  /** MSAA sample count when aa === 'msaa' */
  msaaSamples: number;
  /**
   * anti-aliasing on the menu / stage scenes (title, home, garage, VS). Static, close-up frames show jaggies far more than the
   * fight does, and the stage is cheap, so every tier gets the SMAA LOW preset there; the fight scene keeps `aa`.
   */
  menuAa: AaMode;
  /** SMAA kept for backwards compatibility: true when aa === 'smaa' */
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
  /** dynamic-resolution bounds (fraction of the dpr-capped size); the real floor comes from the Resolution mode */
  minScale: number;
  maxScale: number;
  /** target frame time ms for the dynamic-res governor */
  targetMs: number;
  /** tessellation scale for bots and arena geometry (1 = full) */
  geoDetail: number;
  /** which bot parts cast shadows: everything, or only the torso block (head, chest, core) */
  shadowCasters: 'all' | 'torso';
  /** particle ring-buffer capacity of the fight scene */
  particles: number;
  /** volumetric spot beams / haze layers in the arena */
  beams: boolean;
  haze: boolean;
  /** crowd animation detail: 2 = full bodies with arms, 1 = reduced rows, 0 = flat impostor rows only */
  crowdLod: 0 | 1 | 2;
}

export const QUALITY: Record<QualityTier, QualitySettings> = {
  low: {
    tier: 'low', dprCap: 2, shadowMap: 1024, bloom: true, bloomLevels: 3, aa: 'none', menuAa: 'smaa', msaaSamples: 0, smaa: false, chroma: false,
    crowd: 760, envSize: 128, texSize: 512, hdr: true, minScale: 0.7, maxScale: 1, targetMs: 20, geoDetail: 0.6, shadowCasters: 'torso',
    particles: 700, beams: true, haze: false, crowdLod: 1,
  },
  med: {
    tier: 'med', dprCap: 2, shadowMap: 1024, bloom: true, bloomLevels: 4, aa: 'smaa', menuAa: 'smaa', msaaSamples: 0, smaa: true, chroma: true,
    crowd: 900, envSize: 192, texSize: 1024, hdr: true, minScale: 0.7, maxScale: 1, targetMs: 17.5, geoDetail: 0.8, shadowCasters: 'all',
    particles: 1000, beams: true, haze: true, crowdLod: 2,
  },
  high: {
    tier: 'high', dprCap: 2, shadowMap: 2048, bloom: true, bloomLevels: 5, aa: 'smaa', menuAa: 'smaa', msaaSamples: 0, smaa: true, chroma: true,
    crowd: 1500, envSize: 256, texSize: 1024, hdr: true, minScale: 0.7, maxScale: 1, targetMs: 17.5, geoDetail: 1, shadowCasters: 'all',
    particles: 1400, beams: true, haze: true, crowdLod: 2,
  },
};

// ---- Resolution modes ----------------------------------------------------------------------------------

/**
 * Player-facing render-resolution setting (Settings screen, DESIGN section 11).
 *  - auto:        picked from the detected GPU tier
 *  - performance: ~1.25 effective DPR, may drop to 1.0
 *  - balanced:    ~1.75 effective DPR, floor 1.4
 *  - sharp:       up to native DPR (capped at 3), floor 1.75
 * The governor cuts expensive effects first and only then lowers the render scale, never below the mode's floor.
 */
export type ResolutionMode = 'auto' | 'performance' | 'balanced' | 'sharp';

export const RESOLUTION_MODES: Array<{ id: ResolutionMode; label: string; hint: string }> = [
  { id: 'auto', label: 'AUTO', hint: 'Best for this device' },
  { id: 'performance', label: 'PERFORMANCE', hint: 'Smoothest, softer image' },
  { id: 'balanced', label: 'BALANCED', hint: 'Sharp with steady frame rate' },
  { id: 'sharp', label: 'SHARP', hint: 'Native resolution, heaviest' },
];

export function isResolutionMode(v: unknown): v is ResolutionMode {
  return v === 'auto' || v === 'performance' || v === 'balanced' || v === 'sharp';
}

export interface ResolutionSpec {
  /** the highest device-pixel-ratio rendered at (clamped to the real devicePixelRatio) */
  dpr: number;
  /** the lowest effective DPR the governor may reach */
  floor: number;
}

export function resolutionSpec(mode: ResolutionMode, tier: QualityTier): ResolutionSpec {
  switch (mode) {
    case 'performance': return { dpr: 1.25, floor: 1.0 };
    case 'balanced': return { dpr: 1.75, floor: 1.4 };
    case 'sharp': return { dpr: 3, floor: 1.75 };
    default:
      // auto: a phone should be near-native; tiers differ in what is spent on effects, not on blur
      if (tier === 'high') return { dpr: 2.0, floor: 1.6 };
      if (tier === 'med') return { dpr: 2.0, floor: 1.5 };
      return { dpr: 1.75, floor: 1.4 };
  }
}

// ---- Detection ---------------------------------------------------------------------------------------

export interface TierDetection {
  tier: QualityTier;
  reason: string;
  gpu: string;
  /** milliseconds of the synthetic GPU benchmark (0 = not run) */
  benchMs: number;
  mobile: boolean;
  software: boolean;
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

const TIER_RANK: Record<QualityTier, number> = { low: 0, med: 1, high: 2 };
const RANK_TIER: QualityTier[] = ['low', 'med', 'high'];

/** tier from the GPU renderer string alone (null when the string says nothing useful) */
export function tierFromGpuString(gpu: string, mobile: boolean): { tier: QualityTier; reason: string } | null {
  const g = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render|softpipe/.test(g)) return { tier: 'low', reason: 'software renderer' };
  // Qualcomm Adreno: 6xx budget (610-620) low/med, 630-650 med, 660+ and 7xx/8xx high
  const adreno = /adreno[^0-9]{0,8}(\d{3})/.exec(g);
  if (adreno) {
    const n = Number(adreno[1]);
    if (n >= 730) return { tier: 'high', reason: 'adreno ' + n };
    if (n >= 660) return { tier: 'high', reason: 'adreno ' + n };
    if (n >= 618) return { tier: 'med', reason: 'adreno ' + n };
    return { tier: 'low', reason: 'adreno ' + n };
  }
  // ARM Mali / Immortalis: G7x and G6xx/G7xx class, plus the older G5x
  const imm = /immortalis-g(\d+)/.exec(g);
  if (imm) return { tier: 'high', reason: 'immortalis-g' + imm[1] };
  const mali = /mali-g(\d+)/.exec(g);
  if (mali) {
    const n = Number(mali[1]);
    if (n >= 710) return { tier: 'high', reason: 'mali-g' + n };
    if (n >= 76) return { tier: 'med', reason: 'mali-g' + n };
    return { tier: 'low', reason: 'mali-g' + n };
  }
  if (/mali-t|powervr|sgx|videocore|vivante/.test(g)) return { tier: 'low', reason: 'legacy mobile gpu' };
  // Samsung Xclipse (RDNA based) and Apple
  if (/xclipse/.test(g)) return { tier: 'high', reason: 'xclipse' };
  if (/apple/.test(g)) return { tier: 'high', reason: 'apple gpu' };
  if (/nvidia|geforce|rtx|gtx|radeon rx|radeon pro|arc a|iris xe|apple m\d/.test(g)) return { tier: 'high', reason: 'discrete / modern gpu' };
  if (/intel/.test(g)) return { tier: 'med', reason: 'intel igpu' };
  return null;
}

/** Combines the (cheap) renderer-string guess with the benchmark. `?quality=low|med|high` always wins. */
export function detectTier(gpu: string, benchMs: number): TierDetection {
  const forced = param('quality');
  const mobile = typeof navigator !== 'undefined' && /android|iphone|ipad|mobile/i.test(navigator.userAgent);
  const software = /swiftshader|llvmpipe|software|basic render|softpipe/i.test(gpu);
  const base = { gpu, benchMs, mobile, software };
  if (forced === 'low' || forced === 'med' || forced === 'high') return { tier: forced, reason: 'url override', ...base };
  if (forced === 'medium') return { tier: 'med', reason: 'url override', ...base };
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency || 4;

  const fromStr = tierFromGpuString(gpu, mobile);
  const benchTier: QualityTier | null = benchMs > 0 ? (benchMs <= 2.5 ? 'high' : benchMs <= 6 ? 'med' : 'low') : null;
  if (fromStr) {
    let r = TIER_RANK[fromStr.tier];
    let why = fromStr.reason;
    // a clearly slow benchmark pulls a string-based guess down one step (driver clocks, thermal state, throttled phones)
    if (benchTier === 'low' && r > 0) {
      r -= 1;
      why += ' (benchmark slow)';
    }
    return { tier: RANK_TIER[r], reason: why, ...base };
  }
  // GPU string is masked or unknown: trust the benchmark, be careful on phones
  if (benchTier) {
    let t = benchTier;
    if (mobile && t === 'high' && benchMs > 1.5) t = 'med';
    if (mobile && mem < 4) t = 'low';
    return { tier: t, reason: `benchmark ${benchMs.toFixed(1)} ms`, ...base };
  }
  if (mobile) return { tier: mem >= 6 && cores >= 8 ? 'med' : 'low', reason: 'mobile fallback', ...base };
  return { tier: 'high', reason: 'desktop gpu', ...base };
}

// ---- Dynamic resolution + effect governor ---------------------------------------------------------------------

/**
 * Governor: holds the frame time by first cutting expensive effects (`fxLevel` 0..2), then lowering the render scale
 * in small steps down to a high floor set by the Resolution mode. It reacts slowly on purpose (a hitch is not a
 * trend), never flip-flops, and reports sustained slowness so the app may drop a whole tier.
 */
export const FX_LEVELS = 2;

export class PerfGovernor {
  /** render scale: fraction of the mode's DPR */
  scale = 1;
  /** 0 = everything on, 1 = cut crowd/particles/beam cost, 2 = cut again (haze off, crowd rows) */
  fxLevel = 0;
  enabled = true;
  /** smoothed frame time (ms) */
  avgMs = 16.7;
  /** lowest scale allowed (set by the Resolution mode floor) */
  floorScale = 0.7;
  private cool = 3;
  /** seconds of consecutive "too slow" / "comfortably fast" evidence */
  private bad = 0;
  private good = 0;
  /** after a step up is immediately followed by a step down, refuse to go up again for a while */
  private upBlock = 0;
  private sinceUp = 99;
  private slowSeconds = 0;
  private scaleIdx = 0;
  private steps: number[] = [1];

  constructor(private q: QualitySettings) {
    this.buildSteps();
  }

  private buildSteps(): void {
    const n = 4;
    const f = Math.min(1, Math.max(0.5, this.floorScale));
    this.steps = [];
    for (let i = 0; i <= n; i++) this.steps.push(1 - ((1 - f) * i) / n);
  }

  setQuality(q: QualitySettings): void {
    this.q = q;
    this.reset();
  }

  setFloor(floorScale: number): void {
    this.floorScale = floorScale;
    this.buildSteps();
    this.reset();
  }

  reset(): void {
    this.scaleIdx = 0;
    this.fxLevel = 0;
    this.scale = 1;
    this.bad = this.good = this.slowSeconds = 0;
    this.cool = 3;
    this.buildSteps();
  }

  /** returns true when the scale or fx level changed */
  update(frameMs: number, realDt: number): boolean {
    // clamp single hitches out of the average (a shader compile or GC pause is not a trend)
    const ms = Math.min(frameMs, 60);
    this.avgMs += (ms - this.avgMs) * 0.04;
    if (!this.enabled) return false;
    this.cool -= realDt;
    this.upBlock -= realDt;
    this.sinceUp += realDt;
    const t = this.q.targetMs;
    const slow = this.avgMs > t * 1.2;
    const fast = this.avgMs < t * 0.68;
    this.bad = slow ? this.bad + realDt : Math.max(0, this.bad - realDt * 2);
    this.good = fast ? this.good + realDt : 0;
    const atBottom = this.fxLevel >= FX_LEVELS && this.scaleIdx >= this.steps.length - 1;
    if (this.avgMs > t * 1.4 && atBottom) this.slowSeconds += realDt;
    else this.slowSeconds = Math.max(0, this.slowSeconds - realDt);
    if (this.cool > 0) return false;

    if (this.bad > 1.6 && !atBottom) {
      // effects first, resolution second
      if (this.fxLevel < FX_LEVELS) this.fxLevel++;
      else this.scaleIdx++;
      this.scale = this.steps[this.scaleIdx];
      this.cool = 3.5;
      this.bad = 0;
      if (this.sinceUp < 10) this.upBlock = 40;
      return true;
    }
    if (this.good > 7 && this.upBlock <= 0 && (this.scaleIdx > 0 || this.fxLevel > 0)) {
      // resolution comes back first, effects last
      if (this.scaleIdx > 0) this.scaleIdx--;
      else this.fxLevel--;
      this.scale = this.steps[this.scaleIdx];
      this.cool = 6;
      this.good = 0;
      this.sinceUp = 0;
      return true;
    }
    return false;
  }

  /** true after several seconds stuck at the bottom of the ladder and still slow */
  get wantsLowerTier(): boolean {
    return this.slowSeconds > 8;
  }

  force(scale: number): void {
    this.scale = scale;
    this.enabled = false;
  }
}
