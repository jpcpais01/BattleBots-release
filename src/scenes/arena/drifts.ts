import { BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial, Uniform } from 'three';
import type { ArenaTheme } from './themes';
import type { ArenaUniforms } from './shaders';
import { ARENA, T8 } from './structure';

/**
 * Sandstorm only: wind-blown sand piled against the foot of the ring apron and the media barrier. One merged mesh (a handful of
 * heightfield strips, one per octagon edge and wall), one draw call, a small sandy shader (soft ripples, dune crest highlight, grain,
 * ring spill, the arena fog). Visual only: it sits below the ring floor and never reaches the camera lanes.
 */
export interface Drifts {
  mesh: Mesh;
  dispose(): void;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createSandDrifts(theme: ArenaTheme, u: ArenaUniforms): Drifts {
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [], idx: number[] = [];
  const A = ARENA;
  /**
   * one strip against a wall at apothem `a0`: `dir` +1 grows outward (away from the ring centre), -1 inward. `w` is the spread, `hMax`
   * the crest height at the wall, `seed` decorrelates strips. Heights come from a sum of sines along the wall with a few gaps, and a
   * profile that rises steeply at the wall and tails off like a real lee drift.
   */
  const strip = (a0: number, dir: 1 | -1, w: number, hMax: number, y0: number, seed: number): void => {
    const NX = 28, ND = 6;
    const half = a0 * T8;
    for (let k = 0; k < 8; k++) {
      const th = k * (Math.PI / 4);
      const nx = Math.cos(th), nz = Math.sin(th), tx = -nz, tz = nx;
      const base = pos.length / 3;
      const hAt = (i: number): number => {
        const f = i / NX;
        const n = 0.55 + 0.3 * Math.sin(f * 17.0 + seed + k * 2.1) + 0.22 * Math.sin(f * 41.0 + seed * 3.0 + k) + 0.12 * Math.sin(f * 83.0 + k * 5.0);
        const gap = 0.5 + 0.5 * Math.sin(f * 6.3 + seed * 1.7 + k * 1.3);   // wide low spots between piles
        return hMax * Math.max(0.25, n) * (0.5 + 0.5 * gap);
      };
      for (let i = 0; i <= NX; i++) {
        const f = i / NX;
        const along = (f * 2 - 1) * half * 1.02;
        const H = hAt(i);
        const wv = w * (0.7 + 0.5 * hash(i * 1.31 + k * 7.0 + seed));
        for (let j = 0; j <= ND; j++) {
          const d = j / ND;                                   // 0 at the wall .. 1 at the outer edge
          const off = dir * (-0.06 + d * wv);                 // starts just inside the wall so there is no gap
          const prof = Math.pow(1.0 - d, 1.7);
          const ripple = 0.012 * Math.sin(d * 14.0 + f * 40.0 + seed) * (1.0 - d);
          const y = y0 + H * prof + ripple;
          const r = a0 + off;
          pos.push(nx * r + tx * along, y, nz * r + tz * along);
          nor.push(0, 1, 0);
          uvs.push(f * 12.0, d);
        }
      }
      for (let i = 0; i < NX; i++) {
        for (let j = 0; j < ND; j++) {
          const a = base + i * (ND + 1) + j, b = a + 1, c = a + (ND + 1), d2 = c + 1;
          if (dir > 0) idx.push(a, c, b, b, c, d2);
          else idx.push(a, b, c, b, d2, c);
        }
      }
    }
  };
  // against the media barrier (ring side and stands side), against the platform apron, and a low wash round the broadcast desk side
  strip(A.barrierA - 0.17, -1, 1.5, 0.66, A.apronY, 1.0);
  strip(A.barrierA + 0.17, 1, 0.9, 0.34, A.apronY, 2.0);
  strip(A.platA + 0.05, 1, 1.6, 0.44, A.apronY, 3.0);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new ShaderMaterial({
    fog: false,
    uniforms: {
      uTime: u.uTime,
      uFog: new Uniform(new Color(theme.fog)),
      uFogD: new Uniform(theme.fogDensity),
      uKey: new Uniform(new Color(theme.key)),
      uRim: new Uniform(new Color(theme.rimA)),
    },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vW; varying vec2 vUv; varying float vDist;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv;
        vec4 mv = viewMatrix * wp; vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFog; uniform float uFogD; uniform vec3 uKey; uniform vec3 uRim;
      varying vec3 vN; varying vec3 vW; varying vec2 vUv; varying float vDist;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main(){
        vec3 N = normalize(vN);
        // wind ripples: fine ridges running along the drift, wobbled by noise, plus a coarse mottling
        float rip = sin(vUv.y * 38.0 + vn(vec2(vUv.x * 1.4, vUv.y * 5.0)) * 9.0);
        float mott = vn(vW.xz * 2.3) * 0.6 + vn(vW.xz * 9.0) * 0.4;
        vec3 sand = mix(vec3(0.5, 0.37, 0.21), vec3(0.8, 0.64, 0.4), mott);
        sand *= 0.82 + 0.18 * rip;
        // grain
        sand *= 0.94 + 0.12 * h21(floor(vW.xz * 90.0));
        float rad = length(vW.xz);
        float spill = exp(-max(rad - 6.0, 0.0) * 0.12);
        vec3 L = normalize(vec3(-0.3, 0.8, 0.5));
        float dif = max(dot(N, L), 0.0);
        vec3 col = sand * (uKey * (0.12 + 0.85 * dif) * (0.5 + 0.7 * spill) + uRim * 0.05 + 0.05);
        // crest: slopes facing up pick up a brighter, paler rim
        col += vec3(0.5, 0.4, 0.25) * pow(N.y, 6.0) * 0.07 * spill;
        float fogF = 1.0 - exp(-((vDist * uFogD)*(vDist * uFogD)));
        col = mix(col, uFog, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    dispose(): void {
      g.dispose();
      mat.dispose();
    },
  };
}
