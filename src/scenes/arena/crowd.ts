import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Object3D,
  ShaderMaterial,
  Uniform,
  Vector3,
} from 'three';
import { Rng } from '../../core/rng';
import type { ArenaTheme } from './themes';
import type { ArenaUniforms } from './shaders';

export interface TierSpec {
  /** apothem (m) where people stand, tread height */
  a: number;
  y: number;
}

/**
 * Low-poly person (~33 tris): tapered prism body, octahedron head, two flat arms, a phone cross.
 * aPart: 0 body, 1 head, 2 phone (rides the right hand), 3 left arm, 4 right arm.
 */
function personGeometry(): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const part: number[] = [];
  const idx: number[] = [];
  const tri = (a: number[], b: number[], c: number[], p: number): void => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const base = pos.length / 3;
    for (const v of [a, b, c]) {
      pos.push(v[0], v[1], v[2]);
      nor.push(nx, ny, nz);
      part.push(p);
    }
    idx.push(base, base + 1, base + 2);
  };
  // body: 5-sided prism, feet at y=0
  const n = 5;
  const ring = (y: number, r: number): number[][] =>
    Array.from({ length: n }, (_, k) => {
      const a = (k / n) * Math.PI * 2 + 0.3;
      return [Math.cos(a) * r * 1.15, y, Math.sin(a) * r * 0.8];
    });
  const bot = ring(0, 0.19), top = ring(1.4, 0.23);
  for (let k = 0; k < n; k++) {
    const k2 = (k + 1) % n;
    tri(bot[k], bot[k2], top[k2], 0);
    tri(bot[k], top[k2], top[k], 0);
  }
  const ctr = [0, 1.4, 0];
  for (let k = 0; k < n; k++) tri(top[k2of(k, n)], top[k], ctr, 0);
  // head: small box with a flat top (reads as a head from the stands, 12 tris)
  const hw = 0.105, hh = 0.125, hy = 1.42, hz = 0.0;
  const hb = [[-hw, hy, hz - hw], [hw, hy, hz - hw], [hw, hy, hz + hw], [-hw, hy, hz + hw]];
  const ht = hb.map((v) => [v[0] * 0.92, v[1] + hh * 2, v[2] * 0.92]);
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) % 4;
    tri(hb[k], hb[k2], ht[k2], 1);
    tri(hb[k], ht[k2], ht[k], 1);
  }
  tri(ht[0], ht[3], ht[2], 1);
  tri(ht[0], ht[2], ht[1], 1);
  // arms: flat planks (front+back), shoulder at y=1.38
  for (const side of [-1, 1]) {
    const x0 = side * 0.27, x1 = side * 0.3;
    const quad = (z: number, flip: boolean): void => {
      const a = [x0 - 0.05, 1.36, z], b = [x0 + 0.05, 1.36, z], c = [x1 + 0.04, 0.98, z], d = [x1 - 0.04, 0.98, z];
      if (flip) { tri(a, c, b, side < 0 ? 3 : 4); tri(a, d, c, side < 0 ? 3 : 4); } else { tri(a, b, c, side < 0 ? 3 : 4); tri(a, c, d, side < 0 ? 3 : 4); }
    };
    quad(0.01, false);
    quad(0.01, true);
  }
  // phone: crossed quads at the right hand
  const ph = (rot: boolean): void => {
    const w = 0.055, h = 0.095;
    const x = 0.3, y = 0.95;
    const a = rot ? [x, y - h, -w] : [x - w, y - h, 0], b = rot ? [x, y - h, w] : [x + w, y - h, 0];
    const c = rot ? [x, y + h, w] : [x + w, y + h, 0], d = rot ? [x, y + h, -w] : [x - w, y + h, 0];
    tri(a, b, c, 2);
    tri(a, c, d, 2);
  };
  ph(false);
  ph(true);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}
const k2of = (k: number, n: number): number => (k + 1) % n;

export interface Crowd {
  mesh: InstancedMesh;
  material: ShaderMaterial;
  count: number;
  triangles: number;
  setCheer(v: number): void;
  dispose(): void;
}

/** Octagon perimeter point at apothem `a`: edge e in 0..7, s in [-1,1] along the edge. */
function perimeterPoint(a: number, e: number, s: number, out: Vector3): Vector3 {
  const th = e * (Math.PI / 4);
  const half = a * Math.tan(Math.PI / 8);
  const nx = Math.cos(th), nz = Math.sin(th);
  const tx = -nz, tz = nx;
  return out.set(nx * a + tx * s * half, 0, nz * a + tz * s * half);
}

/**
 * Instanced crowd: one draw call. People stand on the bleacher treads around the octagon (aisles at the
 * corners), face the ring, bob, do a travelling wave and some hold up blinking phones. All motion is in the
 * vertex shader; JS only sets a couple of uniforms.
 */
export function createCrowd(theme: ArenaTheme, u: ArenaUniforms, tiers: TierSpec[], count: number, seed = 5): Crowd {
  const rng = new Rng(seed);
  const geo = personGeometry();

  // weight people by tier perimeter
  const weights = tiers.map((t) => t.a);
  const wsum = weights.reduce((a, b) => a + b, 0);
  const placements: Array<{ x: number; y: number; z: number; yaw: number; sc: number }> = [];
  const v = new Vector3();
  tiers.forEach((t, ti) => {
    const want = Math.round((count * 1.12 * weights[ti]) / wsum);
    const perEdge = Math.max(2, Math.round(want / 8));
    for (let e = 0; e < 8; e++) {
      for (let j = 0; j < perEdge; j++) {
        // keep aisles at the corners
        const s = -0.86 + (1.72 * (j + 0.5)) / perEdge;
        if (rng.next() < 0.07) continue;
        perimeterPoint(t.a + rng.range(-0.22, 0.22), e, s + rng.range(-0.02, 0.02), v);
        const yaw = Math.atan2(-v.x, -v.z) + rng.range(-0.18, 0.18);
        placements.push({ x: v.x, y: t.y, z: v.z, yaw, sc: rng.range(0.88, 1.12) });
      }
    }
  });
  // trim / pad to the requested count deterministically
  while (placements.length > count) placements.splice(rng.int(0, placements.length), 1);
  const n = placements.length;

  const mesh = new InstancedMesh(geo, undefined, n);
  const seeds = new Float32Array(n * 4);
  const o = new Object3D();
  placements.forEach((p, i) => {
    o.position.set(p.x, p.y, p.z);
    o.rotation.set(0, p.yaw, 0);
    o.scale.set(p.sc, p.sc * rng.range(0.94, 1.08), p.sc);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    seeds[i * 4] = rng.next();
    seeds[i * 4 + 1] = rng.next();
    seeds[i * 4 + 2] = rng.next();
    seeds[i * 4 + 3] = rng.next();
  });
  geo.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;

  const material = new ShaderMaterial({
    fog: false,
    uniforms: {
      uTime: u.uTime,
      uCheer: new Uniform(0.15),
      uTint: new Uniform(new Color(theme.crowdTint)),
      uKey: new Uniform(new Color(theme.screenB).multiplyScalar(0.85)),
      uRim: new Uniform(new Color(theme.led)),
      uFog: new Uniform(new Color(theme.fog)),
      uFogD: new Uniform(theme.fogDensity),
      uPhone: new Uniform(new Color(0xcfe6ff)),
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; attribute float aPart;
      uniform float uTime; uniform float uCheer;
      varying vec3 vN; varying vec4 vS; varying float vPart; varying vec3 vW; varying float vDist; varying float vHeight; varying float vWave;
      mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
      void main(){
        vec3 p = position;
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float ang = atan(ip.z, ip.x);
        // travelling wave around the bowl
        float wave = pow(0.5 + 0.5 * sin(ang * 3.0 - uTime * 1.1 + ip.y * 0.7), 10.0);
        float bob = 0.5 + 0.5 * sin(uTime * (2.2 + aSeed.x * 2.4) + aSeed.x * 60.0);
        float hop = bob * (0.03 + 0.10 * uCheer) + wave * 0.16;
        // arms: left raised by wave / cheer, right by phone holders or wave
        float holder = step(0.72, aSeed.z);
        float raiseL = clamp(wave * 1.3 + uCheer * bob * 0.55 * step(0.55, aSeed.y), 0.0, 1.0);
        float raiseR = clamp(wave * 1.3 + holder * smoothstep(0.35, 0.55, 0.5 + 0.5 * sin(uTime * 0.31 + aSeed.y * 40.0)) + uCheer * bob * 0.55 * step(0.55, aSeed.w), 0.0, 1.0);
        if (aPart > 2.5 || (aPart > 1.5 && aPart < 2.5)) {
          float side = (aPart > 3.5 || aPart < 2.5) ? 1.0 : -1.0;
          float r = side > 0.0 ? raiseR : raiseL;
          vec2 sh = vec2(side * 0.27, 1.4);
          vec2 d = p.xy - sh;
          d = rot(-side * r * 2.7) * d;
          p.xy = sh + d;
        }
        p.y += hop * smoothstep(0.0, 1.2, position.y + 0.15);
        vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vS = aSeed; vPart = aPart; vHeight = position.y; vWave = wave;
        vec4 mv = viewMatrix * wp;
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uTint; uniform vec3 uKey; uniform vec3 uRim; uniform vec3 uFog; uniform float uFogD; uniform vec3 uPhone;
      varying vec3 vN; varying vec4 vS; varying float vPart; varying vec3 vW; varying float vDist; varying float vHeight; varying float vWave;
      void main(){
        vec3 N = normalize(vN);
        vec3 toC = normalize(vec3(-vW.x, 0.0, -vW.z));
        float front = max(dot(N, toC), 0.0);
        // clothes: dark with a little colour variety (some brighter jackets); skin on heads
        float pick = vS.x;
        vec3 jacket = pick < 0.5 ? vec3(0.9, 0.9, 0.95) : (pick < 0.7 ? uKey : (pick < 0.85 ? uRim : vec3(0.55, 0.62, 0.7)));
        vec3 cloth = mix(uTint * 1.3, jacket * 0.32, step(0.66, vS.w) * 0.5) * (0.3 + 0.8 * vS.y);
        vec3 base = (vPart > 0.5 && vPart < 1.5) ? vec3(0.16, 0.11, 0.09) * (0.5 + vS.w) : cloth;
        float hemi = 0.35 + 0.65 * (N.y * 0.5 + 0.5);
        vec3 col = base * (0.08 + 0.38 * hemi);
        col += base * uKey * front * 0.42;                    // lit by the ring / screens
        col += uRim * pow(1.0 - abs(N.y), 2.0) * front * 0.03;
        col *= 0.5 + 0.5 * smoothstep(0.0, 1.4, vHeight + 0.3);
        col += uRim * vWave * 0.03;
        if (vPart > 1.5 && vPart < 2.5) {
          float holder = step(0.72, vS.z);
          float blink = 0.5 + 0.5 * step(0.45, fract(uTime * 0.37 + vS.y * 9.0));
          col = mix(col, uPhone * 3.2, holder * blink);
        }
        float fogF = 1.0 - exp(-pow(vDist * uFogD, 2.0));
        col = mix(col, uFog, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  mesh.material = material;

  return {
    mesh,
    material,
    count: n,
    triangles: (geo.getIndex()!.count / 3) * n,
    setCheer(c: number): void {
      (material.uniforms.uCheer as Uniform<number>).value = c;
    },
    dispose(): void {
      geo.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
