import { Color, MeshStandardMaterial, Uniform, Vector4, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { ArenaTheme } from './themes';

/**
 * Bespoke material of the ring (padded wall, corner pads, apron skirt, steel frame, chrome fittings). It is a MeshStandardMaterial
 * (so shadows, the environment map and the key light work as everywhere else) whose albedo / roughness / metalness / normal are
 * evaluated procedurally in the fragment shader from world position, not from textures:
 *
 *   PAD    wall panels: pebbled vinyl, puffy bevel, groove between panels, a dashed thread stitched round each panel, grime near the floor
 *   QUILT  apron skirt: diamond-quilted vinyl with buttoned crossings
 *   POST   corner pads: vinyl with vertical seams and pin-stripe grooves
 *   STEEL  gunmetal painted frame: brushed streaks, edge chips down to bare metal, dirt in the cavities
 *   CHROME bright fittings: buckles, rail caps, bolts
 *   RUBBER base plinth
 *
 * The id is packed in `aMat` like the kit does (`id + 0.05 + variant * 0.15`); for the vinyl kinds the variant picks the colour
 * (0 charcoal, 1 theme tint, 2 red corner, 3 blue corner).
 */
export const Ring = { PAD: 0, QUILT: 1, POST: 2, STEEL: 3, CHROME: 4, RUBBER: 5 } as const;

const VERT_PARS = /* glsl */ `
attribute float aMat;
attribute float aEdge;
varying float vRM;
varying float vRV;
varying float vRE;
varying vec3 vRP;
varying vec3 vRN;
`;
const VERT_BEGIN = /* glsl */ `
#include <begin_vertex>
vRM = floor(aMat + 1e-3);
vRV = floor((aMat - vRM - 0.05) / 0.15 + 0.5);
vRE = aEdge;
vRP = (modelMatrix * vec4(position, 1.0)).xyz;
vRN = normalize(mat3(modelMatrix) * normal);
`;

const FRAG_PARS = /* glsl */ `
uniform vec3 uVin[4];
uniform vec3 uAccent;
uniform vec3 uSteel;
uniform float uWallLen;
uniform float uPlatLen;
uniform float uWallC;
uniform vec4 uPad;
uniform vec3 uPadTint;
varying float vRM; varying float vRV; varying float vRE; varying vec3 vRP; varying vec3 vRN;
float rh21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rvn(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rh21(i), rh21(i + vec2(1.0, 0.0)), f.x), mix(rh21(i + vec2(0.0, 1.0)), rh21(i + vec2(1.0, 1.0)), f.x), f.y);
}
// dash mask along a coordinate (period in metres)
float rdash(float c, float period, float duty, float far){ return mix(duty, step(fract(c / period), duty), 1.0 - far); }
`;

const FRAG_COLOR = /* glsl */ `
#include <color_fragment>
float rId = vRM;
float rVar = vRV;
float rRough = 0.5; float rMetal = 0.0; float rH = 0.0; float rAO = 1.0; vec3 rEm = vec3(0.0);
{
  vec3 P = vRP;
  float ang = atan(P.z, P.x);
  float kk = floor(ang * 1.2732395 + 0.5);
  float thc = kk * 0.7853982;
  vec2 tn = vec2(cos(thc), sin(thc));
  vec2 tt = vec2(-tn.y, tn.x);
  float u = dot(P.xz, tt);
  float face = abs(dot(vRN.xz, tn));
  float fw = fwidth(P.x + P.y + P.z) + 1e-5;
  float far = smoothstep(0.0025, 0.009, fw);           // fine detail fades with distance (no shimmer)
  float grime = smoothstep(0.34, 0.0, P.y) * 0.5;
  vec3 vc = uVin[int(clamp(rVar, 0.0, 3.0))];
  float padSel = (rId < 1.5 && rVar < 1.5) ? 1.0 : 0.0;
  vc = mix(vc, uPadTint * (0.55 + 0.45 * length(vc)), uPad.x * padSel);
#ifdef RING_LITE
  float grainN = 0.5;
#else
  float grainN = rvn(P.xy * 130.0 + P.zz * 70.0) * 0.5 + rvn(P.xz * 90.0 + P.yy * 60.0) * 0.5;
#endif
  if (rId < 0.5) {
    // ---- wall panel pad ----
    float pw = (uWallLen - 0.05) / 5.0;
    float cu = (u + uWallLen * 0.5 - 0.025) / pw;
    float f = fract(cu);
    float dx = min(f, 1.0 - f) * pw;
    float dy = min(P.y - 0.17, 0.53 - P.y);
    float d = min(dx, dy);
    float front = smoothstep(0.55, 0.85, face);
    float puff = smoothstep(0.0, 0.085, d);
    float stitchLine = smoothstep(0.0045, 0.0015, abs(d - 0.046));
    float coord = dx < dy ? P.y : u;
    float st = stitchLine * rdash(coord, 0.02, 0.58, far) * front;
    float groove = smoothstep(0.03, 0.0, d);
    // shallow creases where the vinyl is stretched, a slow wobble
    float crease = (rvn(vec2(u * 7.0, P.y * 3.0) + kk) - 0.5);
    rH = puff * 0.012 + (grainN - 0.5) * 0.0007 * (1.0 - far) - st * 0.0012 * (1.0 - far) + crease * 0.003 * front;
    vec3 base = vc * (0.78 + 0.5 * puff) * (1.0 - 0.45 * groove);
    base *= 0.9 + 0.2 * grainN;
    base = mix(base, uAccent * 0.55 + vec3(0.1), st * 0.85);
    base *= 1.0 - grime * 0.55;
    diffuseColor.rgb = base;
    rRough = 0.34 + 0.2 * grainN + 0.25 * grime + 0.1 * far;
    rRough += uPad.y * padSel; rMetal = uPad.z * padSel;
    rAO = 1.0 - 0.45 * groove;
  } else if (rId < 1.5) {
    // ---- apron skirt: diamond-quilted vinyl ----
    float outward = step(0.6, face);
    vec2 q = vec2(u + P.y, u - P.y) / 0.13;
    vec2 fq = fract(q);
    float dd = min(min(fq.x, 1.0 - fq.x), min(fq.y, 1.0 - fq.y));
    float puff = smoothstep(0.0, 0.3, dd);
    float stitchQ = smoothstep(0.05, 0.02, abs(dd - 0.09)) * rdash(dd < 0.2 ? (fq.x < 0.5 ? q.y : q.x) : q.x, 0.14, 0.6, far) * outward;
    vec2 cr = abs(fq - 0.5);
    float button = smoothstep(0.1, 0.05, length(min(fq, 1.0 - fq)));
    rH = (puff * 0.018 - button * 0.01) * outward + (grainN - 0.5) * 0.0009 * (1.0 - far);
    vec3 base = vc * (0.7 + 0.55 * puff) * (1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.14, dd)) * outward);
    base *= 0.9 + 0.2 * grainN;
    base = mix(base, vec3(0.6, 0.62, 0.66) * 0.4, stitchQ * 0.7);
    base = mix(base, vec3(0.03), button * 0.8 * outward);
    base *= 1.0 - smoothstep(-0.1, -0.5, P.y) * 0.5;
    diffuseColor.rgb = base;
    rRough = 0.36 + 0.2 * grainN + 0.1 * far;
    rRough += uPad.y * padSel; rMetal = uPad.z * padSel;
    rAO = 0.7 + 0.3 * puff;
  } else if (rId < 2.5) {
    // ---- corner post pad: vertical seams every 90 deg, pinstripe grooves, team colour ----
    float th = (floor(ang * 1.2732395) + 0.5) * 0.7853982;
    vec2 c = vec2(cos(th), sin(th)) * uWallC / 0.9238795;
    float phi = atan(P.z - c.y, P.x - c.x);
    float seam = smoothstep(0.045, 0.0, abs(sin(phi * 2.0 - 0.35)) * 0.2 - 0.0);
    float sd = abs(sin(phi * 2.0 - 0.35));
    float seamG = smoothstep(0.12, 0.0, sd);
    float band = smoothstep(0.012, 0.0, abs(fract(P.y * 2.6) - 0.5) - 0.47);
    float puff = 0.55 + 0.45 * smoothstep(0.0, 0.5, sd);
    float stitchP = smoothstep(0.05, 0.015, abs(sd - 0.22)) * rdash(P.y, 0.02, 0.58, far);
    rH = puff * 0.01 + (grainN - 0.5) * 0.0006 * (1.0 - far) - stitchP * 0.001 * (1.0 - far);
    vec3 base = vc * (0.8 + 0.4 * puff) * (1.0 - 0.5 * seamG) * (1.0 - 0.25 * band);
    base = mix(base, uAccent * 0.5 + vec3(0.1), stitchP * 0.45 * (1.0 - far));
    // dome cap: four radial seams, a dashed stitch ring and a sunk button at the crown
    float rc = length(P.xz - c);
    float cap = smoothstep(0.25, 0.65, vRN.y) * step(1.34, P.y);
    float capG = smoothstep(0.014, 0.0, abs(sin(phi * 2.0)) * rc) * smoothstep(0.03, 0.06, rc);
    float capSt = smoothstep(0.006, 0.0018, abs(rc - 0.168)) * rdash(phi * 0.168, 0.02, 0.58, far);
    float btn = smoothstep(0.03, 0.018, rc);
    rH += cap * (-capG * 0.004 - btn * 0.009 - capSt * 0.0008 * (1.0 - far));
    base *= 1.0 - cap * (0.5 * capG + 0.15);
    base = mix(base, uAccent * 0.5 + vec3(0.1), capSt * cap * 0.7);
    base = mix(base, vec3(0.02), btn * cap * 0.8);
    base *= 0.9 + 0.2 * grainN;
    base *= 1.0 - grime * 0.5;
    diffuseColor.rgb = base;
    rRough = 0.32 + 0.2 * grainN + 0.2 * grime - 0.08 * cap;
    rAO = (1.0 - 0.4 * seamG) * (1.0 - 0.4 * cap * capG);
  } else if (rId < 3.5) {
    // ---- painted steel frame ----
    float brush = rvn(vec2(u * 2.0 + P.x * 0.5, P.y * 140.0 + P.z * 8.0)) * (1.0 - far);
    float chip = smoothstep(0.62, 0.95, vRE + (grainN - 0.5) * 0.2);
    vec3 paint = uSteel * (0.9 + 0.2 * brush);
    vec3 bare = vec3(0.5, 0.52, 0.56);
    diffuseColor.rgb = mix(paint, bare, chip * 0.6);
    diffuseColor.rgb *= 1.0 - smoothstep(0.0, -0.6, vRE) * 0.6;
    diffuseColor.rgb *= 1.0 - grime * 0.5;
    rRough = mix(0.5 + 0.1 * brush, 0.34, chip);
    rMetal = mix(0.5, 0.9, chip);
    rH = (brush - 0.5) * 0.0002;
  } else if (rId < 4.5) {
    // ---- chrome / bright steel fittings ----
    float brush = rvn(vec2(u * 4.0, P.y * 300.0)) * (1.0 - far);
    diffuseColor.rgb = vec3(0.34, 0.35, 0.38) * (0.85 + 0.25 * brush);
    rRough = 0.3 + 0.18 * brush;
    rMetal = 1.0;
    rH = (brush - 0.5) * 0.0004;
  } else {
    // ---- rubber ----
    diffuseColor.rgb = vec3(0.05, 0.052, 0.058) * (0.8 + 0.5 * grainN);
    diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.0, -0.4, vRE);
    rRough = 0.82;
    rH = (grainN - 0.5) * 0.0008 * (1.0 - far);
  }
}
`;

const FRAG_ROUGH = /* glsl */ `
float roughnessFactor = clamp(rRough, 0.05, 1.0);
`;
const FRAG_METAL = /* glsl */ `
float metalnessFactor = rMetal;
`;
const FRAG_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
#ifndef RING_LITE
{
  vec3 vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition);
  float hx = dFdx(rH), hy = dFdy(rH);
  vec3 r1 = cross(vy, normal); vec3 r2 = cross(normal, vx);
  float det = dot(vx, r1);
  vec3 gr = sign(det) * (hx * r1 + hy * r2);
  normal = normalize(abs(det) * normal - gr);
}
#endif
`;
const FRAG_AO = /* glsl */ `
#include <lights_fragment_end>
reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * rAO + diffuseColor.rgb * 0.045 * rAO * (1.0 - rMetal);
reflectedLight.directDiffuse *= mix(1.0, rAO, 0.5);
`;

export interface RingMaterial {
  material: MeshStandardMaterial;
  dispose(): void;
}

/** Build the ring material for a theme. `wallC` is the apothem of the wall centre line, `platA` the platform apothem (used for panel layout). */
export function createRingMaterial(theme: ArenaTheme, env: Texture, wallC: number, platA: number, T8: number, lite = false): RingMaterial {
  const lift = (c: number, k: number, tint = 0): Color => new Color(c).multiplyScalar(k).lerp(new Color(theme.accent), tint);
  const uniforms = {
    uVin: new Uniform([
      lift(theme.wall, 1.4, 0.0).lerp(new Color(0x4a4d56), 0.4),
      lift(theme.wall, 1.2, 0.0).lerp(new Color(0x2c2f38), 0.5),
      new Color(0.42, 0.035, 0.03),
      new Color(0.03, 0.11, 0.42),
    ]),
    uAccent: new Uniform(new Color(theme.accent)),
    uPad: new Uniform(new Vector4(theme.pad?.mix ?? 0, theme.pad?.rough ?? 0, theme.pad?.metal ?? 0, 0)),
    uPadTint: new Uniform(new Color(theme.pad?.tint ?? 0x808080)),
    uSteel: new Uniform(new Color(theme.steel).lerp(new Color(0x484c55), 0.5)),
    uWallLen: new Uniform(2 * wallC * T8),
    uPlatLen: new Uniform(2 * platA * T8),
    uWallC: new Uniform(wallC),
  };
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, envMap: env, envMapIntensity: 0.55 });
  m.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms): void => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', VERT_BEGIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <metalnessmap_fragment>', FRAG_METAL)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <lights_fragment_end>', FRAG_AO);
  };
  if (lite) m.defines = { RING_LITE: '' };
  m.customProgramCacheKey = (): string => (lite ? 'ring-v3-lite' : 'ring-v3');
  return { material: m, dispose: () => m.dispose() };
}
