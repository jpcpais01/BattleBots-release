import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, Uniform, Vector3 } from 'three';
import type { ArenaUniforms } from './shaders';

/**
 * Floating dust in the key light: one Points draw call. Positions are computed in the vertex shader (slow drift + wrap), brightness
 * comes from how deep each mote sits inside the key spot's cone, so the dust only shows where the light is. No per-frame JS work
 * beyond one uniform.
 */
export interface Motes {
  points: Points;
  /** viewport height in drawing-buffer pixels (for the point size) */
  setViewHeight(px: number): void;
  dispose(): void;
}

export function createMotes(u: ArenaUniforms, count: number, keyPos: Vector3, keyTarget: Vector3, coneAngle: number, sand = false): Motes {
  const g = new BufferGeometry();
  const seed = new Float32Array(count * 4);
  const pos = new Float32Array(count * 3);
  let s = 12345;
  const rnd = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count * 4; i++) seed[i] = rnd();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new Float32BufferAttribute(seed, 4));
  const viewH = new Uniform(600);
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: u.uTime,
      uViewH: viewH,
      uKeyPos: new Uniform(keyPos.clone()),
      uKeyDir: new Uniform(keyTarget.clone().sub(keyPos).normalize()),
      uTan: new Uniform(Math.tan(coneAngle)),
      uSand: new Uniform(sand ? 1 : 0),
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime; uniform float uViewH; uniform vec3 uKeyPos; uniform vec3 uKeyDir; uniform float uTan; uniform float uSand;
      varying float vI; varying float vSand;
      void main(){
        float t = uTime;
        vec3 p = vec3((aSeed.x - 0.5) * 13.0, 0.0, (aSeed.z - 0.5) * 13.0);
        p.x += sin(t * 0.17 + aSeed.w * 40.0) * 0.9 + sin(t * 0.43 + aSeed.x * 20.0) * 0.25;
        p.z += cos(t * 0.13 + aSeed.y * 40.0) * 0.9;
        p.y = 0.3 + mod(aSeed.y * 10.5 - t * (0.03 + 0.05 * aSeed.w), 10.5) + sin(t * 0.7 + aSeed.z * 30.0) * 0.12;
        vec3 d = p - uKeyPos;
        float along = dot(d, uKeyDir);
        float rad = length(d - uKeyDir * along);
        float cone = along > 0.0 ? 1.0 - smoothstep(0.55, 1.0, rad / (along * uTan)) : 0.0;
        // fade at the ends of the column so nothing pops
        float colm = smoothstep(0.3, 1.5, p.y) * smoothstep(10.8, 8.0, p.y);
        float tw = 0.55 + 0.45 * sin(t * (1.0 + aSeed.w * 2.5) + aSeed.x * 50.0);
        vI = cone * colm * tw;
        vSand = uSand;
        if (uSand > 0.5) {
          // blown dust: the whole column drifts sideways on the wind (a slow gust that comes and goes), low and streaming, lit everywhere
          // a little (the key just brightens it), fading at both ends of its run so nothing pops
          float run = mod(aSeed.x * 34.0 + t * (1.1 + 1.6 * aSeed.w) * (0.8 + 0.4 * sin(t * 0.21)), 34.0);
          p.x = run - 17.0;
          p.z = (aSeed.z - 0.5) * 24.0 + sin(t * 0.5 + aSeed.y * 30.0) * 0.6;
          p.y = 0.15 + aSeed.y * aSeed.y * 5.2 + sin(t * 1.3 + aSeed.x * 50.0) * 0.18;
          float ends = smoothstep(0.0, 3.0, run) * smoothstep(34.0, 29.0, run);
          vI = (0.16 + 0.9 * cone) * ends * (0.6 + 0.4 * sin(t * (1.5 + aSeed.w * 2.0) + aSeed.x * 40.0));
        }
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vI *= smoothstep(uSand > 0.5 ? 1.2 : 2.5, uSand > 0.5 ? 3.5 : 6.0, -mv.z);
        gl_PointSize = clamp((0.01 + 0.01 * aSeed.z) * (1.0 + 0.5 * uSand) * uViewH * projectionMatrix[1][1] * 0.5 / max(-mv.z, 0.5), 1.0, 4.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vI; varying float vSand;
      void main(){
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.1, r) * vI;
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(1.0, 0.96, 0.88) * 0.9, vec3(0.95, 0.74, 0.44) * 0.8, vSand) * a, 1.0);
      }`,
  });
  const points = new Points(g, mat);
  points.frustumCulled = false;
  points.renderOrder = 7;
  return {
    points,
    setViewHeight(px: number): void {
      viewH.value = px;
    },
    dispose(): void {
      g.dispose();
      mat.dispose();
    },
  };
}
