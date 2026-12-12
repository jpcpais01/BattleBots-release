import {
  BlendFunction,
  BloomEffect,
  ChromaticAberrationEffect,
  Effect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { Color, HalfFloatType, type Camera, type Scene, UnsignedByteType, Uniform, Vector2, type WebGLRenderer } from 'three';
import type { QualitySettings } from './quality';

const GRADE_FRAG = /* glsl */ `
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform float uSat;
uniform float uContrast;
uniform float uExposure;
uniform float uLift;
uniform float uGrain;

float gradeHash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb * uExposure;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  // split toning: cool/warm tints weighted by luminance
  float w = smoothstep(0.02, 1.2, l);
  c *= mix(uShadowTint, uHighTint, w);
  // contrast pivot around mid grey (linear) + gentle shadow lift
  c = max((c - 0.18) * uContrast + 0.18, 0.0);
  c += uLift * (1.0 - w) * 0.02;
  // fine film grain, strongest in the mid tones (animated at 24 fps)
  float gn = gradeHash(vec3(uv * 1280.0, floor(time * 24.0)));
  c += (gn - 0.5) * uGrain * 0.05 * (0.35 + 0.65 * smoothstep(0.02, 0.4, l));
  outputColor = vec4(c, inputColor.a);
}
`;

export interface GradeConfig {
  shadowTint: [number, number, number];
  highTint: [number, number, number];
  saturation: number;
  contrast: number;
  exposure: number;
  lift: number;
  /** bloom intensity multiplier (1 = base), vignette darkness multiplier, film grain 0..1 */
  bloom?: number;
  vignette?: number;
  grain?: number;
}

export const DEFAULT_GRADE: GradeConfig = {
  shadowTint: [0.93, 0.98, 1.1],
  highTint: [1.06, 1.0, 0.94],
  saturation: 1.12,
  contrast: 1.08,
  exposure: 1.0,
  lift: 0.4,
};

/** Light split-tone / saturation / contrast grade, merged into the single EffectPass. */
export class GradeEffect extends Effect {
  constructor(cfg: GradeConfig = DEFAULT_GRADE) {
    super('GradeEffect', GRADE_FRAG, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['uShadowTint', new Uniform(new Color(...cfg.shadowTint))],
        ['uHighTint', new Uniform(new Color(...cfg.highTint))],
        ['uSat', new Uniform(cfg.saturation)],
        ['uContrast', new Uniform(cfg.contrast)],
        ['uExposure', new Uniform(cfg.exposure)],
        ['uLift', new Uniform(cfg.lift)],
        ['uGrain', new Uniform(cfg.grain ?? 0.35)],
      ]),
    });
  }

  apply(cfg: GradeConfig): void {
    (this.uniforms.get('uShadowTint')!.value as Color).setRGB(...cfg.shadowTint);
    (this.uniforms.get('uHighTint')!.value as Color).setRGB(...cfg.highTint);
    this.uniforms.get('uSat')!.value = cfg.saturation;
    this.uniforms.get('uContrast')!.value = cfg.contrast;
    this.uniforms.get('uExposure')!.value = cfg.exposure;
    this.uniforms.get('uLift')!.value = cfg.lift;
    this.uniforms.get('uGrain')!.value = cfg.grain ?? 0.35;
  }
}

/** the largest chromatic-aberration offset in UV units (a 1.0 pulse) */
const CHROMA_MAX_UV = 0.0014;

export interface PostStack {
  composer: EffectComposer;
  renderPass: RenderPass;
  /** the one merged pass: bloom + chroma + grade + tonemap + vignette */
  effectPass: EffectPass;
  smaaPass: EffectPass | null;
  bloom: BloomEffect;
  chroma: ChromaticAberrationEffect | null;
  grade: GradeEffect;
  tone: ToneMappingEffect;
  vignette: VignetteEffect;
  /** draw calls spent inside RenderPass during the last frame (shadow + scene) */
  setScene(scene: Scene, camera: Camera): void;
  setGrade(cfg: GradeConfig): void;
  setToneMode(mode: 'agx' | 'aces'): void;
  /** brief edge-only chromatic-aberration kick, amount 0..1 (1 = the visible maximum, ~0.14 % of the frame at the corners); decays automatically via update() */
  pulseChroma(amount: number): void;
  update(dt: number): void;
}

/** base bloom intensity; lower than before (3-5 mip levels stack, so a bright coil went pure white) */
const BLOOM_BASE = 0.62;

export function createPostStack(renderer: WebGLRenderer, scene: Scene, camera: Camera, q: QualitySettings, msaaSamples = 0): PostStack {
  const composer = new EffectComposer(renderer, {
    frameBufferType: q.hdr ? HalfFloatType : UnsignedByteType,
    multisampling: msaaSamples,
    depthBuffer: true,
    stencilBuffer: false,
  });
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // fewer mip levels concentrate the glow, so the cheaper tiers get a lower intensity
  const bloomK = q.tier === 'low' ? 0.7 : q.tier === 'med' ? 0.88 : 1;
  const bloom = new BloomEffect({
    blendFunction: BlendFunction.ADD,
    mipmapBlur: true,
    levels: q.bloomLevels,
    luminanceThreshold: 1.15,
    luminanceSmoothing: 0.65,
    intensity: BLOOM_BASE * bloomK,
    radius: 0.72,
  });
  if (!q.bloom) bloom.blendMode.setBlendFunction(BlendFunction.SKIP);

  const chroma = q.chroma
    ? new ChromaticAberrationEffect({ offset: new Vector2(0, 0), radialModulation: true, modulationOffset: 0.62 })
    : null;

  const grade = new GradeEffect(DEFAULT_GRADE);
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  const vignette = new VignetteEffect({ offset: 0.26, darkness: 0.78 });

  const effects: Effect[] = [bloom];
  if (chroma) effects.push(chroma);
  effects.push(grade, tone, vignette);
  const effectPass = new EffectPass(camera, ...effects);
  composer.addPass(effectPass);

  let smaaPass: EffectPass | null = null;
  if (q.aa === 'smaa') {
    smaaPass = new EffectPass(camera, new SMAAEffect({ preset: q.tier === 'high' ? SMAAPreset.MEDIUM : SMAAPreset.LOW }));
    composer.addPass(smaaPass);
  }

  let chromaAmt = 0;
  const post: PostStack = {
    composer,
    renderPass,
    effectPass,
    smaaPass,
    bloom,
    chroma,
    grade,
    tone,
    vignette,
    setScene(s: Scene, c: Camera): void {
      renderPass.mainScene = s;
      renderPass.mainCamera = c;
      effectPass.mainCamera = c;
      if (smaaPass) smaaPass.mainCamera = c;
    },
    setGrade(cfg: GradeConfig): void {
      grade.apply(cfg);
      bloom.intensity = BLOOM_BASE * bloomK * (cfg.bloom ?? 1);
      vignette.darkness = 0.78 * Math.min(cfg.vignette ?? 1, 1.15);
    },
    setToneMode(mode: 'agx' | 'aces'): void {
      tone.mode = mode === 'agx' ? ToneMappingMode.AGX : ToneMappingMode.ACES_FILMIC;
    },
    pulseChroma(amount: number): void {
      chromaAmt = Math.max(chromaAmt, Math.min(1, Math.max(0, amount)));
    },
    update(dt: number): void {
      if (!chroma) return;
      // UV-space offsets: ~0.0014 at the very edge (radial modulation keeps the centre of the frame clean); gone in ~3 frames (50 ms)
      chromaAmt -= dt * 20;
      if (chromaAmt < 0.02) chromaAmt = 0;
      const o = chromaAmt * CHROMA_MAX_UV;
      chroma.offset.set(o, o * 0.6);
    },
  };
  return post;
}
