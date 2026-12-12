import {
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Uniform,
} from 'three';

/**
 * Floor decals for the fight (one instanced draw call, ring buffer, analytic in the vertex/fragment shader, zero per-frame CPU):
 *  - OIL puddles: dark glossy blobs with an irregular edge, a fake warm key-light highlight and an amber rim; they spread out when born
 *    and stay for the rest of the round (fading late).
 *  - SCORCH scuffs: an elongated soot mark with a glowing hot core that cools from white-orange to nothing in about a second.
 *  - POOL: a brief additive light pool, lit by an impact or a blast, that lights the floor under it.
 *  - CRACK: a spider-web of tapering fissures around a dark crater (the Earthquake stomp); the cracks glow dull orange for a moment, then stay as dark scars.
 * A decal can be born in the future (`birth`), so a falling drop leaves its puddle exactly when it lands without any CPU timer.
 */
export const DECAL = { oil: 0, scorch: 1, pool: 2, crack: 3 } as const;
export type DecalKind = (typeof DECAL)[keyof typeof DECAL];

const VERT = /* glsl */ `
uniform float uTime;
uniform float uFloor;
attribute vec4 aA;   // x, z, birth, life
attribute vec4 aB;   // size, kind, rot, seed
attribute vec4 aC;   // r, g, b, strength
varying vec2 vP;
varying vec4 vB;
varying vec4 vC;
varying float vAge;
varying float vK;
void main(){
  float age = uTime - aA.z;
  float k = age / aA.w;
  if (age < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vec2(0.0); vB = vec4(0.0); vC = vec4(0.0); vAge = 0.0; vK = 1.0; return; }
  float kind = aB.y;
  float s = aB.x;
  vec2 q = position.xy * 2.0;
  if (kind < 0.5) {
    // puddle: spreads fast at first, then creeps
    s *= 0.25 + 0.75 * (1.0 - exp(-age * 2.6)) + 0.12 * min(age * 0.08, 1.0);
  } else if (kind < 1.5) {
    q.y *= 0.42;
  } else if (kind < 2.5) {
    s *= 0.65 + 0.5 * k;
  } else {
    // fissures race outwards in the first tenth of a second, then settle
    s *= 0.3 + 0.7 * (1.0 - exp(-age * 11.0));
  }
  float c = cos(aB.z), sn = sin(aB.z);
  vec2 r = vec2(c * q.x - sn * q.y, sn * q.x + c * q.y) * s;
  vec3 wp = vec3(aA.x + r.x, uFloor, aA.y + r.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  vP = q;
  vB = aB;
  vC = aC;
  vAge = age;
  vK = k;
}`;

const FRAG = /* glsl */ `
varying vec2 vP;
varying vec4 vB;
varying vec4 vC;
varying float vAge;
varying float vK;
void main(){
  float d = length(vP);
  if (d > 1.0) discard;
  float kind = vB.y;
  float seed = vB.w;
  if (kind < 0.5) {
    float th = atan(vP.y, vP.x);
    float edge = 0.72 + 0.1 * sin(th * 3.0 + seed * 6.283) + 0.06 * sin(th * 5.0 + seed * 17.0) + 0.03 * sin(th * 9.0 + seed * 31.0);
    float m = smoothstep(edge, edge - 0.09, d);
    float a = m * 0.93 * (1.0 - smoothstep(0.72, 1.0, vK)) * vC.a;
    if (a < 0.004) discard;
    // glossy film: warm key light reflection and a cool sky reflection, amber where the film is thin at the rim
    vec2 hl = vec2(-0.24 + 0.2 * sin(seed * 9.0), 0.26 + 0.12 * cos(seed * 7.0));
    float spec = smoothstep(0.6, 0.0, length(vP - hl));
    float spec2 = smoothstep(0.35, 0.0, length(vP - hl * -0.8 - vec2(0.05, 0.0)));
    float rim = smoothstep(edge - 0.2, edge - 0.02, d) * m;
    // a thin crisp glint along the upper edge sells the wet surface
    float glint = smoothstep(0.05, 0.0, abs(d - (edge - 0.16))) * smoothstep(-0.2, 0.7, dot(normalize(vP + 1e-4), normalize(hl)));
    vec3 col = vec3(0.012, 0.011, 0.012) + spec * spec * vec3(0.9, 0.68, 0.42) * 0.9 + spec2 * vec3(0.14, 0.24, 0.38) * 0.7 + glint * vec3(1.1, 0.95, 0.8) * 0.8 + rim * vec3(0.2, 0.1, 0.02);
    gl_FragColor = vec4(col * a, a);
  } else if (kind < 1.5) {
    float soot = smoothstep(1.0, 0.15, d);
    float a = soot * 0.62 * (1.0 - smoothstep(0.45, 1.0, vK));
    float hot = exp(-vAge * 2.6) * soot * soot;
    float hot2 = exp(-vAge * 7.0) * smoothstep(0.55, 0.0, d);
    vec3 glow = vC.rgb * hot * 2.2 + vec3(2.2, 1.7, 1.0) * hot2;
    if (a < 0.004 && hot < 0.01) discard;
    gl_FragColor = vec4(glow, a);
  } else if (kind < 2.5) {
    float f = smoothstep(1.0, 0.0, d);
    f *= f;
    float life = (1.0 - vK);
    gl_FragColor = vec4(vC.rgb * f * life * life * vC.a * 1.8, 0.0);
  } else {
    // crack web: 11 jagged spokes of random length that taper outwards, one broken ring, a dark crater in the middle
    float th = atan(vP.y, vP.x);
    float line = 0.0;
    for (int i = 0; i < 11; i++) {
      float fi = float(i);
      float h = fract(sin((fi + seed * 13.0) * 78.233) * 43758.5);
      float h2 = fract(sin((fi + seed * 7.0) * 12.9898) * 24634.6);
      float a0 = (fi + 0.6 * h) * 0.5712;
      float da = th - a0 - 0.1 * sin(d * (18.0 + 10.0 * h2) + fi * 3.1);
      da = mod(da + 3.14159, 6.28318) - 3.14159;
      float len = 0.45 + 0.55 * h2;
      float w = (0.018 + 0.034 * (1.0 - d / len));
      float l = smoothstep(w, w * 0.25, abs(da) * d) * (1.0 - smoothstep(len * 0.75, len, d));
      // a short side branch halfway out
      float db = th - a0 - (h > 0.5 ? 0.5 : -0.5) - 0.08 * sin(d * 30.0);
      db = mod(db + 3.14159, 6.28318) - 3.14159;
      float lb = smoothstep(0.012, 0.003, abs(db) * d) * step(len * 0.35, d) * (1.0 - smoothstep(len * 0.45, len * 0.62, d));
      line = max(line, max(l, lb * 0.8));
    }
    float rg = smoothstep(0.02, 0.004, abs(d - 0.34 - 0.03 * sin(th * 7.0 + seed * 9.0))) * step(0.5, fract(th * 1.7 + seed * 3.0 + 0.3 * sin(th * 11.0)));
    line = max(line, rg * 0.7);
    float crater = smoothstep(0.26, 0.0, d);
    float a = max(line * 0.92, crater * 0.45) * (1.0 - smoothstep(0.6, 1.0, vK)) * vC.a;
    if (a < 0.004) discard;
    float hot = exp(-vAge * 4.0) * (line * 0.9 + crater * 0.6) * smoothstep(1.0, 0.25, d);
    vec3 glow = vC.rgb * hot * 0.75;
    gl_FragColor = vec4(vec3(0.012, 0.010, 0.010) * a + glow, a);
  }
}`;

export class FloorDecals {
  readonly mesh: Mesh;
  private readonly geo: InstancedBufferGeometry;
  private readonly mat: ShaderMaterial;
  private readonly aA: InstancedBufferAttribute;
  private readonly aB: InstancedBufferAttribute;
  private readonly aC: InstancedBufferAttribute;
  private head = 0;
  private total = 0;
  private dirty = false;
  /** puddles live on their own ring so a burst of scuffs and light pools cannot wipe the oil */
  private readonly capacity: number;
  private readonly oilCap: number;
  private oilHead = 0;
  private seed = 987654;

  constructor(capacity = 40, floorY = 0.02) {
    this.capacity = capacity;
    this.oilCap = Math.max(4, Math.round(capacity * 0.4));
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    const mk = (): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.geo = geo;
    this.aA = mk();
    this.aB = mk();
    this.aC = mk();
    for (let i = 0; i < capacity; i++) this.aA.array[i * 4 + 3] = 1e-3;
    geo.setAttribute('aA', this.aA);
    geo.setAttribute('aB', this.aB);
    geo.setAttribute('aC', this.aC);
    geo.instanceCount = 0;
    this.mat = new ShaderMaterial({
      uniforms: { uTime: new Uniform(0), uFloor: new Uniform(floorY + 0.004) },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
      fog: false,
    });
    this.mesh = new Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    // after the floor and contact shadows, before the bots' transparent parts and the particles
    this.mesh.renderOrder = 4;
    this.mesh.name = 'floorDecals';
  }

  setTime(t: number): void {
    this.mat.uniforms.uTime.value = t;
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  add(kind: DecalKind, x: number, z: number, size: number, birth: number, life: number, r = 1, g = 1, b = 1, strength = 1): void {
    let i: number;
    if (kind === DECAL.oil) {
      // oil gets the first `oilCap` slots, the rest is shared by scuffs and light pools
      i = this.oilHead;
      this.oilHead = (this.oilHead + 1) % this.oilCap;
    } else {
      const n = this.capacity - this.oilCap;
      i = this.oilCap + (this.head % n);
      this.head++;
    }
    this.total = Math.min(this.capacity, this.total + 1);
    const A = this.aA.array as Float32Array;
    const B = this.aB.array as Float32Array;
    const C = this.aC.array as Float32Array;
    A[i * 4] = x; A[i * 4 + 1] = z; A[i * 4 + 2] = birth; A[i * 4 + 3] = life;
    B[i * 4] = size; B[i * 4 + 1] = kind; B[i * 4 + 2] = this.rnd() * 6.2832; B[i * 4 + 3] = this.rnd();
    C[i * 4] = r; C[i * 4 + 1] = g; C[i * 4 + 2] = b; C[i * 4 + 3] = strength;
    this.dirty = true;
  }

  /** a scuff mark along a heading */
  addDirected(kind: DecalKind, x: number, z: number, size: number, birth: number, life: number, rot: number, r: number, g: number, b: number): void {
    this.add(kind, x, z, size, birth, life, r, g, b);
    // the add() above wrote a random rotation: overwrite it for the slot just used
    const slot = kind === DECAL.oil ? (this.oilHead + this.oilCap - 1) % this.oilCap : this.oilCap + ((this.head - 1) % (this.capacity - this.oilCap));
    (this.aB.array as Float32Array)[slot * 4 + 2] = rot;
  }

  flush(): void {
    if (this.dirty) {
      this.aA.needsUpdate = this.aB.needsUpdate = this.aC.needsUpdate = true;
      this.dirty = false;
    }
    this.geo.instanceCount = this.total > 0 ? this.capacity : 0;
  }

  clear(): void {
    this.aA.array.fill(0);
    for (let i = 0; i < this.capacity; i++) this.aA.array[i * 4 + 3] = 1e-3;
    this.total = 0;
    this.head = 0;
    this.oilHead = 0;
    this.dirty = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
