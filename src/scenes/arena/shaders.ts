import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  ShaderMaterial,
  Uniform,
  type Texture,
} from 'three';
import type { ArenaTheme } from './themes';

/** Shared per-arena animation clock + colour uniforms. */
export interface ArenaUniforms {
  uTime: Uniform<number>;
}

/**
 * LED strips: one material for every strip in the arena. The strip "kind" is encoded in the Geo variant
 * (aMat = id + 0.05 + variant * 0.15 with id 4 = emissive):
 *   0 rail chase around the ring, 1 reverse base chase, 2 slow pulse, 3 alternating A/B blink.
 */
export function createLedMaterial(theme: ArenaTheme, u: ArenaUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: u.uTime,
      uColA: new Uniform(new Color(theme.led)),
      uColB: new Uniform(new Color(theme.led2)),
      uGain: new Uniform(1.9),
    },
    vertexShader: /* glsl */ `
      attribute float aMat;
      varying vec3 vW;
      varying float vKind;
      void main(){
        vKind = floor((aMat - 4.05) / 0.15 + 0.5);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColA; uniform vec3 uColB; uniform float uGain;
      varying vec3 vW; varying float vKind;
      void main(){
        float a = atan(vW.z, vW.x) * 0.15915494; // -0.5 .. 0.5 turns
        vec3 col; float k;
        if (vKind < 0.5) {
          float ph = fract(a * 12.0 - uTime * 0.55);
          k = 0.18 + 0.82 * pow(1.0 - ph, 3.0);
          col = mix(uColA, uColB, smoothstep(0.55, 1.0, ph));
        } else if (vKind < 1.5) {
          float ph = fract(a * 8.0 + uTime * 0.4);
          k = 0.3 + 0.7 * smoothstep(0.5, 0.0, abs(ph - 0.5) * 2.0 - 0.1);
          col = mix(uColB, uColA, 0.35);
        } else if (vKind < 2.5) {
          k = 0.62 + 0.38 * sin(uTime * 1.6 + a * 18.0 + vW.y * 0.6);
          col = uColA;
        } else {
          float s = step(0.5, fract(uTime * 0.5 + a * 4.0 + vW.y * 0.1));
          k = 0.55 + 0.45 * s;
          col = mix(uColA, uColB, s);
        }
        gl_FragColor = vec4(col * k * uGain, 1.0);
      }`,
  });
}

/** Spotlight cones with a fake volumetric look: additive, fresnel soft edge, fading towards the floor. */
export function createConeMaterial(theme: ArenaTheme, u: ArenaUniforms): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: { uTime: u.uTime, uCol: new Uniform(new Color(theme.spot)), uGain: new Uniform(0.34) },
    vertexShader: /* glsl */ `
      attribute vec3 aApex; attribute vec3 aTarget; attribute float aPhase; attribute float aU;
      uniform float uTime;
      varying float vU; varying vec3 vN; varying vec3 vV; varying float vA;
      vec3 sway(float t, float ph){ return vec3(sin(t * 0.55 + ph) * 1.5 + sin(t * 1.3 + ph * 2.0) * 0.35, 0.0, cos(t * 0.47 + ph * 1.7) * 1.2); }
      void main(){
        vec3 f = normalize(aTarget + sway(uTime, aPhase) - aApex);
        vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
        vec3 up = cross(f, r);
        vec3 wp = aApex + r * position.x + up * position.y + f * position.z;
        vN = normalize(r * normal.x + up * normal.y + f * normal.z);
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        vV = normalize(-(mv.xyz));
        vN = normalize((viewMatrix * vec4(vN, 0.0)).xyz);
        vU = aU;
        vA = atan(position.y, position.x);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol; uniform float uGain; uniform float uTime;
      varying float vU; varying vec3 vN; varying vec3 vV; varying float vA;
      void main(){
        float fres = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);
        float along = pow(1.0 - vU, 1.3) * smoothstep(1.0, 0.8, vU);
        float streak = 0.82 + 0.18 * sin(vA * 7.0 + uTime * 0.7 + vU * 3.0);
        float a = fres * along * streak;
        gl_FragColor = vec4(uCol * a * uGain, a);
      }`,
  });
}

/** Light pools where the spot cones hit the floor. */
export function createPoolMaterial(theme: ArenaTheme, u: ArenaUniforms): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: { uTime: u.uTime, uCol: new Uniform(new Color(theme.spot)), uGain: new Uniform(0.3), uRadius: new Uniform(1.55) },
    vertexShader: /* glsl */ `
      attribute vec3 aApex; attribute vec3 aTarget; attribute float aPhase;
      uniform float uTime; uniform float uRadius;
      varying vec2 vQ;
      vec3 sway(float t, float ph){ return vec3(sin(t * 0.55 + ph) * 1.5 + sin(t * 1.3 + ph * 2.0) * 0.35, 0.0, cos(t * 0.47 + ph * 1.7) * 1.2); }
      void main(){
        vec3 tgt = aTarget + sway(uTime, aPhase);
        vec3 f = normalize(tgt - aApex);
        float t = -aApex.y / f.y;
        vec3 c = aApex + f * t;
        vec2 d = normalize(f.xz + 1e-5);
        vec2 p = vec2(-d.y, d.x);
        float stretch = 1.0 / max(-f.y, 0.35);
        vec2 off = d * position.y * uRadius * stretch + p * position.x * uRadius;
        vQ = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(c.x + off.x, 0.012, c.z + off.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol; uniform float uGain;
      varying vec2 vQ;
      void main(){
        float r = length(vQ);
        float a = smoothstep(1.0, 0.15, r);
        a *= a;
        gl_FragColor = vec4(uCol * a * uGain, a);
      }`,
  });
}

/** Emissive screens (jumbotron faces + back screens): animated, scanlined, theme-coloured. */
export function createScreenMaterial(theme: ArenaTheme, u: ArenaUniforms, atlas: Texture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: u.uTime,
      tAtlas: new Uniform(atlas),
      uColA: new Uniform(new Color(theme.screenA)),
      uColB: new Uniform(new Color(theme.screenB)),
      uGain: new Uniform(1.5),
    },
    vertexShader: /* glsl */ `
      attribute float aKind; attribute float aPhase;
      varying vec2 vUv; varying float vKind; varying float vPh;
      void main(){ vUv = uv; vKind = aKind; vPh = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform sampler2D tAtlas; uniform vec3 uColA; uniform vec3 uColB; uniform float uGain;
      varying vec2 vUv; varying float vKind; varying float vPh;
      float h11(float p){ return fract(sin(p * 127.1) * 43758.5453); }
      void main(){
        vec2 uv = vUv;
        float t = uTime + vPh;
        // horizontal glitch bands
        float band = floor(uv.y * 14.0 + floor(t * 3.0));
        float gl = step(0.965, h11(band + floor(t * 6.0))) * 0.03;
        uv.x += gl;
        vec3 col = vec3(0.012, 0.016, 0.03);
        vec3 grad = mix(uColA, uColB, clamp(uv.x + 0.25 * sin(t * 0.5 + uv.y * 2.0), 0.0, 1.0));
        col += grad * (0.10 + 0.07 * sin(t * 0.8 + uv.y * 4.0));
        if (vKind < 0.5) {
          float ph = step(0.5, fract(t * 0.16));
          vec2 auv = vec2(uv.x, uv.y * 0.5 + 0.5 * (1.0 - ph));
          vec4 at = texture2D(tAtlas, auv);
          col += at.rgb * (1.0 + 0.25 * sin(t * 6.0) * ph);
          // sweeping highlight bar
          float sw = smoothstep(0.06, 0.0, abs(uv.x - fract(t * 0.2)) - 0.015);
          col += grad * sw * 0.4;
        } else if (vKind < 1.5) {
          // equalizer bars
          float n = 28.0;
          float bx = floor(uv.x * n);
          float hgt = 0.18 + 0.6 * abs(sin(t * (1.1 + h11(bx) * 1.6) + bx * 1.7)) * (0.5 + 0.5 * h11(bx + 3.0));
          float on = step(uv.y, hgt) * step(0.12, fract(uv.x * n)) * step(fract(uv.y * 22.0), 0.7);
          col += mix(uColA, uColB, uv.y) * on * 1.3;
        } else {
          // diagonal chevrons marching
          float c = fract((uv.x * 3.0 + abs(uv.y - 0.5) * 2.0 - t * 0.35) * 2.0);
          float on = smoothstep(0.55, 0.5, c) * smoothstep(0.1, 0.15, c);
          col += mix(uColA, uColB, uv.x) * on * 0.9 + 0.04;
        }
        // scanlines + vignette
        col *= 0.88 + 0.12 * sin(uv.y * 260.0);
        col *= 0.7 + 0.3 * smoothstep(0.0, 0.18, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)) * 3.0);
        gl_FragColor = vec4(col * uGain, 1.0);
      }`,
  });
}

/** Backdrop dome: dark gradient, theme-coloured horizon haze and distant stadium bokeh. */
export function createBackdropMaterial(theme: ArenaTheme, u: ArenaUniforms): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: u.uTime,
      cTop: new Uniform(new Color(theme.backTop)),
      cHor: new Uniform(new Color(theme.backHorizon)),
      cA: new Uniform(new Color(theme.led)),
      cB: new Uniform(new Color(theme.led2)),
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 cTop; uniform vec3 cHor; uniform vec3 cA; uniform vec3 cB;
      varying vec3 vDir;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        float y = vDir.y;
        vec3 c = mix(cHor, cTop, smoothstep(0.0, 0.7, y));
        c += cHor * 0.6 * exp(-pow(y * 4.0, 2.0));
        if (y < 0.0) c = mix(cHor * 0.5, vec3(0.01), smoothstep(0.0, -0.4, y));
        // distant stadium lights (bokeh)
        float ang = atan(vDir.z, vDir.x);
        vec2 g = vec2(ang * 48.0, y * 30.0);
        vec2 id = floor(g); vec2 f = fract(g) - 0.5;
        float rnd = h21(id);
        float on = step(0.86, rnd) * step(0.02, y) * step(y, 0.42);
        float tw = 0.65 + 0.35 * sin(uTime * (0.8 + rnd * 2.0) + rnd * 40.0);
        float d = smoothstep(0.34, 0.05, length(f + (vec2(h21(id + 3.0), h21(id + 7.0)) - 0.5) * 0.4));
        c += mix(cA, cB, h21(id + 11.0)) * on * d * tw * 0.55;
        c += (h21(gl_FragCoord.xy) - 0.5) * 0.012;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
