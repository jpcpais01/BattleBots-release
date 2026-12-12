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
 *   0 rail chase around the ring, 1 reverse base chase, 2 slow pulse, 3 alternating A/B blink, 6 theme trim colour (4 / 5 are the red / blue corners).
 */
export function createLedMaterial(theme: ArenaTheme, u: ArenaUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: u.uTime,
      uColA: new Uniform(new Color(theme.led)),
      uColB: new Uniform(new Color(theme.led2)),
      uColT: new Uniform(new Color(theme.trim)),
      uGain: new Uniform(1.55),
    },
    vertexShader: /* glsl */ `
      attribute float aMat;
      varying vec3 vW;
      varying vec3 vN;
      varying float vKind;
      void main(){
        vKind = floor((aMat - 4.05) / 0.15 + 0.5);
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uColT; uniform float uGain;
      varying vec3 vW; varying vec3 vN; varying float vKind;
      void main(){
        float a = atan(vW.z, vW.x) * 0.15915494; // -0.5 .. 0.5 turns
        vec3 col; float k;
        if (vKind > 6.5) {
          // beacon lens (corner mast heads, usually seen close): a lit dome, not a flat fill. Hot core facing the viewer, deeper saturated
          // rim, a soft specular glint from the key light and a slow breathing pulse
          vec3 n = normalize(vN);
          vec3 v = normalize(cameraPosition - vW);
          float nv = clamp(dot(n, v), 0.0, 1.0);
          float pulse = 0.82 + 0.18 * sin(uTime * 2.2 + a * 20.0);
          vec3 base = uColA * vec3(1.0, 0.8, 0.55) * 1.1;
          float core = pow(nv, 1.6);
          float top = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 c = base * (0.18 + 0.82 * core) * (0.75 + 0.5 * top) * pulse;
          vec3 h = normalize(normalize(vec3(-0.35, 0.8, 0.45)) + v);
          c += vec3(1.0, 0.96, 0.9) * pow(clamp(dot(n, h), 0.0, 1.0), 48.0) * 0.9;
          c += base * pow(1.0 - nv, 3.0) * 0.12;
          gl_FragColor = vec4(c * 1.1, 1.0);
          return;
        }
        if (vKind < 0.5) {
          float ph = fract(a * 12.0 - uTime * 0.55);
          k = 0.18 + 0.82 * pow(1.0 - ph, 3.0);
          col = mix(uColA, uColB, smoothstep(0.55, 1.0, ph));
        } else if (vKind < 1.5) {
          float ph = fract(a * 8.0 + uTime * 0.4);
          k = 0.3 + 0.7 * smoothstep(0.5, 0.0, abs(ph - 0.5) * 2.0 - 0.1);
          col = mix(uColB, uColA, 0.35);
        } else if (vKind < 2.5) {
          k = (0.62 + 0.38 * sin(uTime * 1.6 + a * 18.0 + vW.y * 0.6)) * 0.72;
          col = uColA;
        } else if (vKind < 3.5) {
          float s = step(0.5, fract(uTime * 0.5 + a * 4.0 + vW.y * 0.1));
          k = 0.55 + 0.45 * s;
          col = mix(uColA, uColB, s);
        } else if (vKind > 5.5) {
          // theme trim: a steady glow in the theme's own colour with a slow travelling highlight
          k = 0.8 + 0.35 * sin(uTime * 0.9 + a * 24.0);
          col = uColT;
        } else {
          // corner colours: red and blue, a slow breathing glow
          k = 0.7 + 0.3 * sin(uTime * 1.3 + vW.y * 2.0);
          col = vKind < 4.5 ? vec3(1.0, 0.07, 0.04) : vec3(0.05, 0.28, 1.0);
        }
        // dark venue: the ring's own LEDs and the overhead rig stay bright, the stands' and hall's trim sits back
        float rr = length(vW.xz);
        float dim = mix(1.0, 0.3, smoothstep(6.4, 9.2, rr));
        dim = mix(dim, 0.75, smoothstep(5.0, 8.0, vW.y) * step(rr, 8.0));
        gl_FragColor = vec4(col * k * uGain * dim, 1.0);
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
    uniforms: { uTime: u.uTime, uCol: new Uniform(new Color(0xffffff)), uGain: new Uniform(0.3) },
    vertexShader: /* glsl */ `
      attribute vec3 aApex; attribute vec3 aTarget; attribute float aPhase; attribute float aU; attribute vec3 aTint;
      uniform float uTime;
      varying float vU; varying vec3 vN; varying vec3 vV; varying float vA; varying vec3 vTint; varying float vWy;
      vec3 sway(float t, float ph){ return vec3(sin(t * 0.55 + ph) * 1.5 + sin(t * 1.3 + ph * 2.0) * 0.35, 0.0, cos(t * 0.47 + ph * 1.7) * 1.2); }
      void main(){
        vec3 f = normalize(aTarget + sway(uTime, aPhase) - aApex);
        vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
        vec3 up = cross(f, r);
        vec3 wp = aApex + r * position.x + up * position.y + f * position.z;
        vN = normalize(r * normal.x + up * normal.y + f * normal.z);
        vWy = wp.y;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        vV = normalize(-(mv.xyz));
        vN = normalize((viewMatrix * vec4(vN, 0.0)).xyz);
        vU = aU;
        vTint = aTint;
        vA = atan(position.y, position.x);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol; uniform float uGain; uniform float uTime;
      varying float vU; varying vec3 vN; varying vec3 vV; varying float vA; varying vec3 vTint; varying float vWy;
      void main(){
        float fres = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);
        float along = pow(1.0 - vU, 1.3) * smoothstep(1.0, 0.8, vU);
        float streak = 0.82 + 0.18 * sin(vA * 7.0 + uTime * 0.7 + vU * 3.0);
        // the beams live up in the truss air: they fade out near the floor so the bots and the crowd behind them stay clean
        float a = fres * along * streak * smoothstep(1.0, 5.2, vWy);
        gl_FragColor = vec4(uCol * vTint * a * uGain, a);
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
    uniforms: { uTime: u.uTime, uCol: new Uniform(new Color(0xffffff)), uGain: new Uniform(0.07), uRadius: new Uniform(1.45) },
    vertexShader: /* glsl */ `
      attribute vec3 aApex; attribute vec3 aTarget; attribute float aPhase; attribute vec3 aTint;
      uniform float uTime; uniform float uRadius;
      varying vec2 vQ; varying vec3 vTint;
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
        vQ = position.xy; vTint = aTint;
        gl_Position = projectionMatrix * viewMatrix * vec4(c.x + off.x, 0.012, c.z + off.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol; uniform float uGain;
      varying vec2 vQ; varying vec3 vTint;
      void main(){
        float r = length(vQ);
        // a hard-edged gobo pool: bright flat disc, a thin crisp rim, a quick falloff
        float a = smoothstep(1.0, 0.82, r) * (0.62 + 0.38 * smoothstep(0.8, 0.0, r));
        gl_FragColor = vec4(uCol * vTint * a * uGain, a);
      }`,
  });
}

/** Emissive screens (jumbotron faces + back screens): animated, scanlined, theme-coloured. */
export function createScreenMaterial(theme: ArenaTheme, u: ArenaUniforms, atlas: Texture, card: Texture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: u.uTime,
      tAtlas: new Uniform(atlas),
      tCard: new Uniform(card),
      uColA: new Uniform(new Color(theme.screenA)),
      uColB: new Uniform(new Color(theme.screenB)),
      uGain: new Uniform(0.85),
    },
    vertexShader: /* glsl */ `
      attribute float aKind; attribute float aPhase;
      varying vec2 vUv; varying float vKind; varying float vPh;
      void main(){ vUv = uv; vKind = aKind; vPh = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform sampler2D tAtlas; uniform sampler2D tCard; uniform vec3 uColA; uniform vec3 uColB; uniform float uGain;
      varying vec2 vUv; varying float vKind; varying float vPh;
      float h11(float p){ return fract(sin(p * 127.1) * 43758.5453); }
      vec3 eqPanel(vec2 uv, float t){
        float n = 28.0;
        float bx = floor(uv.x * n);
        float hgt = 0.18 + 0.6 * abs(sin(t * (1.1 + h11(bx) * 1.6) + bx * 1.7)) * (0.5 + 0.5 * h11(bx + 3.0));
        float on = step(uv.y, hgt) * step(0.12, fract(uv.x * n)) * step(fract(uv.y * 22.0), 0.7);
        return mix(uColA, uColB, uv.y) * on * 1.1;
      }
      vec3 chevPanel(vec2 uv, float t){
        float c = fract((uv.x * 3.0 + abs(uv.y - 0.5) * 2.0 - t * 0.35) * 2.0);
        float on = smoothstep(0.55, 0.5, c) * smoothstep(0.1, 0.15, c);
        return mix(uColA, uColB, uv.x) * on * 0.85 + 0.03;
      }
      vec3 slotPanel(float k, vec2 uv, float t){
        if (k < 0.5 || (k > 2.5 && k < 3.5)) return texture2D(tCard, uv).rgb;
        if (k < 1.5) return texture2D(tAtlas, vec2(uv.x, uv.y * 0.5 + 0.5)).rgb;
        if (k < 2.5) return eqPanel(uv, t);
        if (k < 4.5) return texture2D(tAtlas, vec2(uv.x, uv.y * 0.5)).rgb;
        return chevPanel(uv, t);
      }
      void main(){
        vec2 uv = vUv;
        float t = uTime + vPh;
        // horizontal glitch bands
        float band = floor(uv.y * 14.0 + floor(t * 3.0));
        float gl = step(0.965, h11(band + floor(t * 6.0))) * 0.03;
        uv.x += gl;
        vec3 col = vec3(0.012, 0.016, 0.03);
        vec3 grad = mix(uColA, uColB, clamp(uv.x + 0.25 * sin(t * 0.5 + uv.y * 2.0), 0.0, 1.0));
        col += grad * (0.08 + 0.05 * sin(t * 0.8 + uv.y * 4.0));
        // panel cycle: 5 s per slot (crossfaded); kind picks where in the cycle a screen starts and how often the match card shows
        float cyc = t * 0.2 + vKind * 2.0;
        float idx = mod(floor(cyc), 6.0);
        float nxt = mod(idx + 1.0, 6.0);
        float fd = smoothstep(0.9, 1.0, fract(cyc));
        col += mix(slotPanel(idx, uv, t), slotPanel(nxt, uv, t), fd) * (1.0 + 0.1 * sin(t * 6.0));
        float sw = smoothstep(0.06, 0.0, abs(uv.x - fract(t * 0.2)) - 0.015);
        col += grad * sw * 0.3;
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
        c += cHor * 0.6 * exp(-((y * 4.0)*(y * 4.0)));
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

/** LED sponsor ribbons: one scrolling strip texture, per-quad speed/gain/phase in `aInfo`. */
export function createRibbonMaterial(theme: ArenaTheme, u: ArenaUniforms, strip: Texture): ShaderMaterial {
  return new ShaderMaterial({
    // single-sided: every ribbon faces the ring, so seen from behind (over the wall, from the stands) it is culled instead of mirrored
    uniforms: { uTime: u.uTime, tStrip: new Uniform(strip), uGain: new Uniform(1.55), uColA: new Uniform(new Color(theme.led)), uBleach: new Uniform(theme.id === 'sandstorm' ? 1 : 0) },
    vertexShader: /* glsl */ `
      attribute vec4 aInfo; varying vec2 vUv; varying vec4 vInfo;
      void main(){ vUv = uv; vInfo = aInfo; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform sampler2D tStrip; uniform float uGain; uniform vec3 uColA; uniform float uBleach;
      varying vec2 vUv; varying vec4 vInfo;
      void main(){
        vec2 uv = vUv;
        // every LED panel (one strip cell) swaps its logo on its own staggered 9 s clock: a quick dip to black, the content changes while dark
        // and fades back in. Content only ever moves by whole cells and never slides, so no name crosses a panel boundary
        float cell = floor(vUv.x * 8.0);
        float ph = uTime / 9.0 - cell * 0.043;
        float fp = fract(ph);
        uv.x += sign(vInfo.x) * floor(ph) / 8.0;
        float dip = smoothstep(0.0, 0.03, fp) * (1.0 - smoothstep(0.965, 1.0, fp));
        vec3 c = texture2D(tStrip, uv).rgb;
        // gentle breathing + a bright sweep that passes now and then
        float sweep = smoothstep(0.1, 0.0, abs(fract(uTime * 0.07) - (vInfo.z + vInfo.w) * 0.125) - 0.02);
        c *= dip * uGain * vInfo.y * (0.92 + 0.08 * sin(uTime * 2.1 + vInfo.z)) * (1.0 + 0.5 * sweep);
        c += uColA * 0.025;
        c *= 0.7 + 0.3 * smoothstep(0.0, 0.14, min(vUv.y, 1.0 - vUv.y));
        if (uBleach > 0.5) {
          // sun-bleached boards: the print has faded to pastel, a chalky sand film lies over it, and the dust streaks it vertically
          float l = dot(c, vec3(0.3, 0.55, 0.15));
          c = mix(c, vec3(l), 0.55);
          float streak = fract(sin(floor(vUv.x * 90.0) * 12.9898) * 43758.5453);
          c = mix(c, vec3(0.78, 0.66, 0.5) * (0.55 + 0.45 * l), 0.3 + 0.12 * streak * (1.0 - vUv.y));
          c *= 0.8;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

/**
 * Glossy polycarbonate panels above the ring walls (additive, so no sorting trouble): a faint hex energy grid, soft light-bar
 * reflections that slide across the panels as the camera moves, a fresnel sheen at grazing angles, tiny scratches and a lit
 * bevel along the top. Fades out with distance to the camera so the nearest sheet never washes out the frame.
 */
export function createBarrierMaterial(theme: ArenaTheme, u: ArenaUniforms): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: u.uTime, uColA: new Uniform(new Color(theme.led).lerp(new Color(0xdfe8f6), 0.8)), uColB: new Uniform(new Color(theme.led2).lerp(new Color(0xdfe8f6), 0.75)), uGain: new Uniform(0.4), uFrost: new Uniform(theme.glass?.haze ?? 0), uFrostCol: new Uniform(new Color(theme.glass?.tint ?? 0xffffff)) },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColA; uniform vec3 uColB; uniform float uGain; uniform float uFrost; uniform vec3 uFrostCol;
      varying vec2 vUv; varying vec3 vW;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float hexd(vec2 p){ p = abs(p); return max(dot(p, vec2(0.8660254, 0.5)), p.y); }
      void main(){
        vec2 p = vec2(vUv.x * 4.6, vUv.y * 4.6 * 1.2);
        vec2 r = vec2(1.0, 1.7320508); vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h; vec2 b = mod(p - h, r) - h;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        vec2 id = p - g;
        float edge = smoothstep(0.455, 0.495, hexd(g));
        float tw = pow(0.5 + 0.5 * sin(uTime * 1.3 + h21(floor(id * 2.0)) * 6.28), 8.0);
        float ang = atan(vW.z, vW.x);
        float travel = pow(0.5 + 0.5 * sin(ang * 5.0 - uTime * 1.1), 6.0);
        float top = smoothstep(0.93, 1.0, vUv.y) * 0.6 + smoothstep(0.08, 0.0, vUv.y) * 0.4;
        float dCam = distance(cameraPosition, vW);
        // the hex grid is a faint energy hint only: about a third of its old strength, and it dies out with distance so the crowd behind reads clean
        float gridFade = 1.0 - smoothstep(6.0, 15.0, dCam);
        float v = (edge * (0.02 + 0.1 * travel) * 0.7 + tw * edge * 0.035) * 0.3 * gridFade + top * 0.2;
        v *= 0.55 + 0.45 * smoothstep(0.0, 0.25, vUv.y);

        // polycarbonate: panel-local coordinates from the octagon edge this fragment is on
        float kk = floor(ang * 1.2732395 + 0.5);
        float thc = kk * 0.7853982;
        vec2 tn = vec2(cos(thc), sin(thc)); vec2 tt = vec2(-tn.y, tn.x);
        float uAlong = dot(vW.xz, tt);
        float panel = 5.09 * 0.8284271 / 3.0;                         // panel width (metres): one third of an edge
        float pf = fract((uAlong + panel * 1.5) / panel);
        float pEdge = smoothstep(0.0, 0.05, min(pf, 1.0 - pf));       // 0 at the stanchions
        vec3 V = normalize(cameraPosition - vW);
        float facing = abs(dot(V.xz, tn)) / max(length(V.xz), 1e-3);
        float fres = pow(1.0 - clamp(abs(dot(normalize(vec3(tn.x, 0.0, tn.y)), V)), 0.0, 1.0), 2.2);
        // light-bar reflections: bands in view-dependent coordinates (the truss rows mirrored in the glass), two sizes
        float vp = (dot(V.xz, tt) / max(abs(dot(V.xz, tn)), 0.2)) * 0.5 + vW.y * 0.1;
        float bar1 = smoothstep(0.1, 0.0, abs(fract(uAlong * 0.31 + vp * 1.7 + vW.y * 0.42) - 0.5) - 0.06);
        float bar2 = smoothstep(0.05, 0.0, abs(fract(uAlong * 0.7 - vp * 2.3 - vW.y * 0.9 + 0.3) - 0.5) - 0.015);
        float sheen = (0.5 * bar1 + 0.9 * bar2) * (0.3 + 0.7 * smoothstep(1.2, 2.3, vW.y)) * pEdge;
        // fine scratches
        float scr = smoothstep(0.985, 1.0, h21(floor(vec2(uAlong * 80.0 + vW.y * 11.0, vW.y * 60.0))));
        float rim = (1.0 - smoothstep(0.0, 0.018, min(pf, 1.0 - pf))) * 0.9;   // thin lit seam at the panel joints
        // glass details are strongest at grazing angles / close up and fade out looking straight through at far panels
        float glass = mix(0.45, 1.0, fres) * (0.5 + 0.5 * gridFade);
        v += (sheen * 0.1 + fres * 0.07 + scr * 0.04) * glass + rim * 0.1 * (0.5 + 0.5 * gridFade);
        // frost / dust film on the panels (theme glass.haze): a soft tinted veil, thicker towards the bottom and at the seams, with a little crystalline grain
        float frost = uFrost * (0.05 + 0.05 * (1.0 - vUv.y) + 0.05 * (1.0 - pEdge) + 0.05 * h21(floor(vec2(uAlong * 14.0, vW.y * 14.0))) + 0.04 * fres);
        v += frost;
        v *= smoothstep(2.5, 8.0, dCam);
        vec3 col = mix(uColA, uColB, 0.5 + 0.5 * sin(ang * 3.0 + uTime * 0.4)) * uGain;
        col = mix(col, uFrostCol * uGain * 1.5, clamp(uFrost * 0.6 * frost / max(v, 0.02), 0.0, 0.85));
        col = mix(col, vec3(0.78, 0.86, 1.0) * uGain, clamp(sheen * 0.8 + rim, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(v, 0.0, 1.0));
      }`,
  });
}
